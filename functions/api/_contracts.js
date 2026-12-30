// 공간대관 계약서 (2026-11-24)
//  · 관리자가 예약·문의 정보를 불러와 계약서를 채우고, 대관자에게 링크(/contract/#id=&k=)를 보냅니다.
//  · 대관자는 링크에서 대관자 정보를 확인·입력하고 동의한 뒤 '확인'을 누르면 계약이 완료됩니다(서명 그림은 선택, 없으면 이름으로 전자 서명).
//    완료하면 내용이 잠기고 PDF·이미지로 내려받을 수 있습니다.
//  · 링크 열쇠는 계약 번호와 링크 차수로 만든 서명값이라 저장하지 않습니다. '링크 다시 만들기'를 하면 예전 링크는 열리지 않습니다.
//  · 서명 기록: 서명한 사람, 서명 시각, 접속 IP·브라우저, 서명 시점 계약 내용의 SHA-256(문서 확인값), 서명 그림(그린 경우)
//  · 보관: 2026-11-24부터 기간이 지나도 지우지 않습니다(_retention.js). 예전 기준은 서명 5년 · 서명 전·취소 1년.
import { purgeEnabled } from './_retention.js';
import { str, num, isDate, now, kstToday, sha256 } from './_lib.js';
import { hmacToken, tokenEq } from './_confirm.js';
import { line, text, hhmm, shiftDate } from './_invites.js';
import { makeKakao } from './_custom_alimtalk.js';
import CD from '../../assets/js/kit/contract-doc.js';
import F from '../../assets/js/food-services.js';
import Overview from '../../assets/js/inquiry-overview.js';

export const CONTRACT_SETTINGS = 'rental_contract';
const SEAL_KEY = 'rental_contract:seal';
export const STATUS = { draft: '초안', ready: '확인 대기', signed: '계약 완료', void: '취소' };
const ID_RE = /^RC-\d{4}-[A-Z2-9]{4}$/;
export const validId = id => ID_RE.test(String(id || ''));

// ---------- 링크 ----------
export const linkKey = (env, id, ver) => hmacToken(env, 'contract:' + id + ':' + (ver || 1));
export async function keyOk(env, row, k) { if (!row || !k) return false; const want = await linkKey(env, row.id, row.link_ver); return !!want && tokenEq(String(k), want); }
export async function linkOf(env, row) { return '/contract/#id=' + row.id + '&k=' + await linkKey(env, row.id, row.link_ver); }

// ---------- 설정 (운영자 정보·입금 계좌·도장) ----------
const parse = raw => { try { const o = JSON.parse(raw || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
async function getSetting(env, key) { const r = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first(); return r ? r.value : null; }
const putSetting = (env, key, value) => env.DB.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').bind(key, value, now()).run();
function cleanOperator(o) {
  o = o || {}; const d = CD.OPERATOR, old = CD.OLD_OPERATOR;
  // 예전 기본값(주식회사 블랭크)과 같은 칸은 지금 기본값(주식회사 지유공간개발)으로 읽습니다 (2026-12-01)
  o = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, old[k] && String(v || '').trim() === old[k] ? d[k] : v]));
  return { name: line(o.name, 60) || d.name, company: line(o.company, 40) || d.company, rep: line(o.rep, 40) || d.rep, rep_name: line(o.rep_name, 20) || d.rep_name,
    bizno: line(o.bizno, 20) || d.bizno, address: line(o.address, 120) || d.address, phone: line(o.phone, 20) || d.phone, email: line(o.email, 80) || d.email };
}
function cleanBank(b) { b = b || {}; return { bank: line(b.bank, 20) || CD.BANK.bank, number: line(b.number, 30) || CD.BANK.number, holder: line(b.holder, 40) || CD.BANK.holder }; }
export async function contractSettings(env) {
  const s = parse(await getSetting(env, CONTRACT_SETTINGS));
  return { operator: cleanOperator(s.operator), bank: cleanBank(s.bank), balance_days: clampInt(s.balance_days, 0, 90, 15), methods: subset(s.methods, CD.METHODS), food_terms: CD.cleanFoodTerms(s.food_terms) };
}
export async function saveSettings(env, d) {
  // 예전 화면은 식음료 기본 조건을 보내지 않으므로 저장된 값을 그대로 둡니다
  const food = d.food_terms === undefined ? (await contractSettings(env)).food_terms : CD.cleanFoodTerms(d.food_terms);
  const next = { operator: cleanOperator(d.operator), bank: cleanBank(d.bank), balance_days: clampInt(d.balance_days, 0, 90, 15), methods: subset(d.methods, CD.METHODS), food_terms: food };
  await putSetting(env, CONTRACT_SETTINGS, JSON.stringify(next)); return next;
}
// 운영자 도장 (2026-12-01 회사별) — 계약자(지유공간개발·블랭크)마다 법인 도장을 따로 둡니다.
//  · 공통 도장(SEAL_KEY)은 예전 방식(손글씨 서명·PNG). 회사 도장이 없을 때 블랭크 계약서와 회사를 알 수 없는 계약서에만 씁니다
//    (12-01 이전 계약서는 모두 블랭크였고 그때의 도장이 이 공통 도장이라 예전 계약서 모습이 그대로 유지됩니다)
//  · 서명을 마친 계약서는 서명 순간의 도장을 rental_contracts.operator_seal 에 남겨, 나중에 도장을 바꿔도 그대로 보입니다
const isPng = v => /^data:image\/png;base64,/.test(v || '');
const companyKey = k => CD.COMPANIES.some(x => x[0] === k) ? k : '';
export async function sealImage(env, company) {
  const key = companyKey(company);
  if (key) { const v = await getSetting(env, SEAL_KEY + ':' + key); if (isPng(v)) return v; if (key !== 'blank') return ''; }
  const v = await getSetting(env, SEAL_KEY); return isPng(v) ? v : '';
}
export async function sealImages(env) {
  const out = { common: await sealImage(env) };
  for (const [k] of CD.COMPANIES) { const v = await getSetting(env, SEAL_KEY + ':' + k); out[k] = isPng(v) ? v : ''; }
  return out;
}
// 계약서 한 장에 찍을 도장: 서명을 마쳤으면 그때 남긴 도장, 아니면 계약자 회사의 지금 도장
export async function contractSeal(env, row) {
  const data = parse(row.data);
  if (row.status === 'signed' && (isPng(row.operator_seal) || (CD.isService(data) && row.operator_seal === ''))) return row.operator_seal;
  return sealImage(env, CD.operatorKey(data.operator));
}
export async function saveSeal(env, img, company) {
  const key = company ? companyKey(company) : '';
  if (company && !key) return { error: '도장을 넣을 회사를 다시 골라 주세요.' };
  const at = key ? SEAL_KEY + ':' + key : SEAL_KEY;
  if (!img) { await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(at).run(); return { ok: true }; }
  const bad = pngError(img, 200000); if (bad) return { error: bad.replace('서명 그림', '도장 그림') };
  await putSetting(env, at, img); return { ok: true };
}
// PNG data URL 확인 (서명·도장 그림)
export function pngError(img, max) {
  const s = String(img || '');
  if (!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(s)) return '서명 그림을 다시 그려 주세요.';
  if (s.length > max) return '서명 그림이 너무 큽니다. 지우고 다시 그려 주세요.';
  try { const b = atob(s.slice(22, 22 + 16)); if (b.charCodeAt(1) !== 0x50 || b.charCodeAt(2) !== 0x4E || b.charCodeAt(3) !== 0x47) return '서명 그림을 다시 그려 주세요.'; } catch { return '서명 그림을 다시 그려 주세요.'; }
  return '';
}

// ---------- 계약 내용 정리 ----------
function clampInt(v, lo, hi, d) { const x = num(v); return x == null ? d : Math.max(lo, Math.min(hi, x)); }
const money = v => { const x = Math.round(Number(String(v ?? '').replace(/[^\d.-]/g, ''))); return Number.isFinite(x) && x > 0 ? Math.min(x, 9e9) : 0; };
function subset(v, list) { const ids = list.map(x => x[0]); return [...new Set((Array.isArray(v) ? v : []).filter(x => ids.includes(x)))]; }
export function cleanRenter(r) {
  r = r || {};
  return { name: line(r.name, 60), rep: line(r.rep, 40), bizno: line(r.bizno, 20), address: line(r.address, 120), phone: line(r.phone, 20), email: line(r.email, 80) };
}
// 부가 옵션 항목 (여러 줄 · 2026-11-25). 항목이 있으면 그 합계가 부가 옵션 금액입니다.
const MAX_FEE_ITEMS = 20;
function cleanFeeItems(values, defaultLabel) {
  return (Array.isArray(values) ? values : []).slice(0, MAX_FEE_ITEMS).map(item => {
    const label = line(item?.label, 80), amount = money(item?.amount);
    const detail = typeof item?.detail === 'string' ? text(item.detail, 600, 16) : '';
    return {label,amount,...(detail?{detail}:{})};
  }).filter(item=>item.label || item.amount).map(item=>({...item,label:item.label || defaultLabel}));
}
export function cleanOptionItems(values) {
  return cleanFeeItems(values,'부가 옵션');
}
function cleanSpaceItems(values, space) {
  if (!Array.isArray(values) || values.length > MAX_FEE_ITEMS) return [];
  const items = cleanFeeItems(values,'공간 이용료').filter(item=>item.amount>0);
  return items.reduce((sum,item)=>sum+item.amount,0)===space ? items : [];
}
// 연속 대관 기간 (2026-12-28): 날짜가 서로 다르고 2일 이상일 때만 저장합니다. 날짜 순으로 정렬하고 최대 14일.
const MAX_PERIOD_DAYS = 14;
export function cleanPeriod(p) {
  const raw = p && Array.isArray(p.days) ? p.days : [], seen = new Set(), days = [];
  for (const x of raw) {
    const date = x && isDate(str(x.date, 10)) ? str(x.date, 10) : '';
    if (!date || seen.has(date)) continue;
    seen.add(date); days.push({ date, start: hhmm(x.start), end: hhmm(x.end) });
  }
  days.sort((a, b) => a.date < b.date ? -1 : 1);
  return days.length >= 2 ? { days: days.slice(0, MAX_PERIOD_DAYS) } : null;
}
export function cleanContract(d) {
  d = d && typeof d === 'object' ? d : {}; const f = d.fee && typeof d.fee === 'object' ? d.fee : {};
  const items = cleanOptionItems(f.option_items);
  const space = money(f.space), spaceItems = cleanSpaceItems(f.space_items,space);
  // 잔금 결제일·시점·메모 (2026-12-01) — 이용일 뒤 결제도 받음. 비어 있으면 저장하지 않아 기존 계약서와 같은 모양
  const bDate = isDate(str(f.balance_date, 10)) ? str(f.balance_date, 10) : '';
  const bWhen = CD.BALANCE_WHEN.some(x => x[0] === f.balance_when) ? f.balance_when : '';
  const bNote = line(f.balance_note, 60);
  const period = cleanPeriod(d.period), first = period && period.days[0];
  return {
    renter: cleanRenter(d.renter),
    space: Object.prototype.hasOwnProperty.call(CD.SPACES, d.space) ? d.space : '',
    date: first ? first.date : isDate(str(d.date, 10)) ? str(d.date, 10) : '', start: first ? first.start : hhmm(d.start), end: first ? first.end : hhmm(d.end),
    ...(period ? { period } : {}),
    event: line(d.event, 80), headcount: clampInt(d.headcount, 0, 5000, 0), booking_code: line(d.booking_code, 20).toUpperCase(),
    fee: {
      space, ...(spaceItems.length?{space_items:spaceItems}:{}), type: f.type === 'package' ? 'package' : 'hourly', pkg: line(f.pkg, 40),
      base_people: clampInt(f.base_people, 0, 5000, 0), extra_people: clampInt(f.extra_people, 0, 5000, 0),
      options_amount: items.length ? items.reduce((a, x) => a + x.amount, 0) : money(f.options_amount), ...(items.length ? { option_items: items } : {}), options: subset(f.options, CD.OPTIONS), options_etc: line(f.options_etc, 40),
      discount: money(f.discount), deposit: money(f.deposit), deposit_date: isDate(str(f.deposit_date, 10)) ? str(f.deposit_date, 10) : '',
      balance_days: clampInt(f.balance_days, 0, 90, 0), ...(bDate ? { balance_date: bDate } : {}), ...(bWhen ? { balance_when: bWhen } : {}), ...(bNote ? { balance_note: bNote } : {}), security: f.security == null || f.security === '' ? CD.SECURITY : money(f.security),
      methods: subset(f.methods, CD.METHODS), bank: cleanBank(f.bank)
    },
    special: text(d.special, 1000, 30)
  };
}
export function contractError(c) {
  if (!c.renter.name) return '대관자 상호·성명을 적어 주세요.';
  if (!c.space) return '대관 공간을 골라 주세요.';
  if (!c.date) return '이용일을 적어 주세요.';
  if (!c.start || !c.end) return '이용 시간을 적어 주세요.';
  if (c.period && c.period.days.some(x => !x.start || !x.end)) return '연속 대관의 날짜별 시작·종료 시각을 모두 적어 주세요.';
  return '';
}

// ---------- 예약·문의에서 불러오기 ----------
const hh = h => { h = Number(h); if (!Number.isFinite(h)) return ''; const x = ((h % 24) + 24) % 24; return String(Math.floor(x)).padStart(2, '0') + ':' + String(Math.round((x % 1) * 60)).padStart(2, '0'); };
const fmtPhone = p => { const d = String(p || '').replace(/\D/g, ''); return d.length === 11 ? d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7) : d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : String(p || ''); };
const OPTION_MAP = { manager: 'manager', cleaning: 'cleaning', disposable: 'disposable', banner: 'banner', xbanner: 'banner' };
const FOOD_LABELS = {catering:'출장뷔페', reception:'케이터링', cocktail:'출장 칵테일'};
const FOOD_KINDS = Object.keys(FOOD_LABELS);
const hasFood = value => value && !value.removed && value.status !== 'cancelled';
function optionsFrom(inq, addedFood) {
  const out = new Set();
  for (const [k, v] of Object.entries(inq.options || {})) if (v && OPTION_MAP[k]) out.add(OPTION_MAP[k]);
  if (addedFood || FOOD_KINDS.some(kind => hasFood(inq[kind]) && inq[kind].total === undefined && inq[kind+'_in_quote'] !== false)) out.add('catering');
  return [...out];
}
const sumRows = rows => rows.reduce((sum, row) => sum + row.amount, 0);
const savedAmount = value => (typeof value === 'number' || typeof value === 'string' && value.trim()) &&
  Number.isSafeInteger(Number(value)) ? Number(value) : null;
const feeAmount = value => { const amount = savedAmount(value); return amount != null && amount >= 0 ? amount : null; };

// These are the public calculation fields used by the inquiry estimate. Keep
// quotes, contact details, notes and supplier costs out of the contract import.
const FOOD_DETAIL_FIELDS = {
  catering:['course','course_name','people','bill_people','tier_people','bbq','bbq_name','bbq_extras','beer','soju','canned_beer','ice','ice_name','custom_items','fee','supply','vat','total','lines','meal_time'],
  reception:['courseName','people','formatName','food','fee','feeName','unitPrice','unit_price','supply','vat','total','vat_excluded','meal_time'],
  cocktail:['cups','price','bartender_fee','custom_items','subtotal','vat','total','vat_excluded','unit','meal_time']
};
function foodCalculation(kind, value, amount) {
  if (feeAmount(value?.total) !== amount) return '';
  const publicValue = Object.fromEntries(FOOD_DETAIL_FIELDS[kind].filter(key=>Object.hasOwn(value,key)).map(key=>[key,value[key]]));
  const row = Overview.build({data:{[kind]:publicValue}},{includeRoom:false}).rows[0];
  if (row?.amount !== amount || row.breakdown?.tax !== '부가세 포함') return '';
  return text(row.breakdown.lines.filter(Boolean).join('\n'),600,16);
}

function foodOption(kind, value, amount) {
  const people = feeAmount(kind === 'catering' ? value?.people || value?.bill_people : value?.people);
  const cups = feeAmount(value?.cups);
  const label = [FOOD_LABELS[kind],
    kind === 'reception' ? line(value?.courseName, 30) : line(value?.course_name, 30),
    kind === 'cocktail' ? (cups > 0 ? cups.toLocaleString('ko-KR')+'잔' : '') : (people > 0 ? people.toLocaleString('ko-KR')+'명' : ''),
    kind === 'reception' ? line(value?.formatName, 24) : '',
    /^\d{2}:\d{2}$/.test(value?.meal_time || '') ? value.meal_time : ''
  ].filter(Boolean).join(' · ');
  const detail = foodCalculation(kind,value,amount);
  return {kind, label, amount, ...(detail?{detail}:{})};
}

function optionSummary(rows) {
  let visible = rows;
  if (rows.length > MAX_FEE_ITEMS) {
    const food = rows.filter(row=>row.kind);
    const misc = rows.filter(row=>!row.kind);
    const free = MAX_FEE_ITEMS-food.length-1;
    visible = [...food,...misc.slice(0,free),{label:'기타 옵션 합계',amount:sumRows(misc.slice(free))}];
  }
  const items = cleanOptionItems(visible);
  return {options_amount:sumRows(items), ...(items.length ? {option_items:items} : {})};
}

function foodKind(row) {
  return FOOD_KINDS.find(kind => row.kind === kind || row[kind] || F.isRow(kind,row));
}

function billedPeople(row) {
  if (!/^(?:인원(?: 추가)?|추가 인원)$/.test(row.label || '')) return null;
  const desc = row.desc || '';
  const base = /(?:기준|기본)\s*([\d,]+)\s*명\s*포함/.exec(desc);
  if (!base) return null;
  const extra = /(?:추가|초과)\s*([\d,]+)\s*명\s*[×x]\s*([\d,]+)\s*원/i.exec(desc);
  const basePeople = Number(base[1].replace(/,/g,''));
  const extraPeople = extra ? Number(extra[1].replace(/,/g,'')) : 0;
  const unit = extra ? Number(extra[2].replace(/,/g,'')) : CD.EXTRA_PERSON;
  return basePeople <= 5000 && extraPeople <= 5000 && unit === CD.EXTRA_PERSON &&
    extraPeople * unit === row.amount ? {base_people:basePeople,extra_people:extraPeople} : null;
}

const savedNumber = value => Number(value.replace(/,/g,''));
const timeToken = '(?:다음 날 )?\\d{1,2}(?::[0-5]\\d|시)';
const timeRange = timeToken+'\\s*[~–-]\\s*'+timeToken;
const hourlyDetail = new RegExp('^'+timeRange+' · (\\d+(?:\\.\\d+)?)시간 × ([\\d,]+)원$');
const packageDetail = new RegExp('^'+timeRange+' · (\\d+)시간(?: \\(시간 요금 ([\\d,]+)원 → (\\d+)% 할인\\))?$');
const negotiatedDetail = new RegExp('^'+timeRange+'(?: \\(\\d+(?:\\.\\d+)?시간\\))? · [\\d,]+명$');
function savedLineDetail(row) {
  const desc = line(row.desc,200);
  const hourly = hourlyDetail.exec(desc);
  if (hourly) return Number(hourly[1])*savedNumber(hourly[2])===row.amount ? desc : '';
  const pack = packageDetail.exec(desc);
  if (pack && /패키지|종일 대관/.test(row.label || '')) {
    const normal = pack[2] ? savedNumber(pack[2]) : null;
    return normal === null || normal > row.amount && Math.round((1-row.amount/normal)*100)===Number(pack[3]) ? desc : '';
  }
  if (/^공간 이용료 \(협의 금액\)$/.test(row.label || '') && negotiatedDetail.test(desc)) return desc;
  if (/^(?:성수기 포함 인원 가산|기본 인원 가산액)/.test(row.label || '')) {
    return /기준 [\d,]+명 포함 · 1건당$/.exec(desc)?.[0] || '';
  }
  const heads = /^(?:[\d,]+명 \()?(?:기준|기본) [\d,]+명 포함 · (?:추가|초과) ([\d,]+)명 × ([\d,]+)원\)?$/.exec(desc);
  if (heads && /^(?:인원(?: 추가)?|추가 인원)$/.test(row.label || '')) {
    return savedNumber(heads[1])*savedNumber(heads[2])===row.amount ? desc : '';
  }
  const option = /^([\d,]+)[명회장개](?: × ([\d,]+)시간)? · ([\d,]+)원 \/ 1(?:인 · 1시간|인당|인|명|회|장|개)$/.exec(desc);
  return option && savedNumber(option[1])*(option[2]?savedNumber(option[2]):1)*savedNumber(option[3])===row.amount ? desc : '';
}
function quoteFeeItem(row) {
  const detail = savedLineDetail(row);
  return {label:row.label,amount:row.amount,...(detail?{detail}:{})};
}

function knownQuoteFees(saved, inq, gross) {
  if (!saved || inq.amount_override && ['manual','auto'].includes(inq.amount_mode)) return null;
  const quote = parse(saved.data);
  const rows = value => Array.isArray(value) ? value.map(row=>({...row,amount:savedAmount(row?.amount)})) : [];
  const lines = rows(quote.lines), original = rows(quote.extras);
  const discount = quote.discount == null ? 0 : feeAmount(quote.discount);
  if (!lines.length || discount == null || [...lines,...original].some(row=>row.amount==null || Math.abs(row.amount)>9e9) ||
    Math.max(0,sumRows(lines)+sumRows(original)-discount)!==feeAmount(saved.total)) return null;
  const drafted = saved.quote_no === inq.quote_no && Array.isArray(inq.quote_input?.extras) ? rows(inq.quote_input.extras) : null;
  const extras = drafted && drafted.every(row=>row.amount!=null && Math.abs(row.amount)<=9e9) &&
    Math.max(0,sumRows(lines)+sumRows(drafted)-discount)===gross ? drafted : original;
  if (Math.max(0,sumRows(lines)+sumRows(extras)-discount)!==gross) return null;
  let space = 0, additionalDiscount = 0, people = null, pkg = '';
  const options = [], spaceRows = [], paidFood = new Set();
  for (const row of [...lines,...extras]) {
    const kind = foodKind(row), extraPeople = !kind && lines.includes(row) ? billedPeople(row) : null;
    if (kind) {
      const selected = row[kind] || inq[kind];
      if (row.amount <= 0) continue;
      const included = feeAmount(inq['included_'+kind+'_amount']);
      if ((selected && !hasFood(selected)) || (inq[kind] && !hasFood(inq[kind])) || inq[kind+'_in_quote'] === false ||
        (included != null && included !== row.amount) || paidFood.has(kind)) return null;
      paidFood.add(kind);
      options.push(foodOption(kind,selected,row.amount));
    } else if (row.amount < 0) {
      additionalDiscount -= row.amount;
    } else if (extraPeople && !people) {
      people = extraPeople;
    } else if (row.amount > 0 && lines.includes(row) && /^(?:공간료|공간 이용료|대관료|대관 요금|시간 요금|성수기 포함 인원 가산|기본 인원 가산액)(?:\s|[·:(]|$)/.test(row.label || '')) {
      space += row.amount;
      spaceRows.push(quoteFeeItem(row));
      if (/패키지|종일 대관/.test(row.label || '')) pkg = line(row.label.replace(/^공간료\s*·\s*/,''),40);
    } else if (row.amount > 0) {
      options.push(quoteFeeItem(row));
    }
  }
  if (FOOD_KINDS.some(kind => !paidFood.has(kind) && feeAmount(inq['included_'+kind+'_amount']) > 0 &&
    inq[kind+'_in_quote'] !== false && (!inq[kind] || hasFood(inq[kind])))) return null;
  const spaceItems = cleanSpaceItems(spaceRows,space);
  const fee = {space,...(spaceItems.length?{space_items:spaceItems}:{}),
    ...(people || {base_people:0,extra_people:0}),...optionSummary(options),discount:discount+additionalDiscount};
  if (CD.totals(fee).total !== gross) return null;
  return {fee, addedFood:paidFood.size>0, pkg};
}

function includedFood(inq, doc, buffet, gross) {
  const snapshot = !doc?.food_needs_reissue && feeAmount(doc?.amount) === gross ? doc : null;
  return FOOD_KINDS.flatMap(kind=>{
    const current = inq[kind], include = feeAmount(inq['included_'+kind+'_amount']);
    if (current && !hasFood(current) || include === 0 || inq[kind+'_in_quote'] === false) return [];
    if (include > 0) return [foodOption(kind,current,include)];
    if (kind === 'catering' && hasFood(buffet) && buffet.included_amount > 0) return [foodOption(kind,buffet,buffet.included_amount)];
    const prior = kind === 'reception' ? snapshot?.reception :
      Array.isArray(snapshot?.food_services) ? snapshot.food_services.find(row=>row?.kind===kind) : null;
    const priorAmount = feeAmount(prior?.amount ?? prior?.total);
    return hasFood(prior) && prior.included === true && priorAmount > 0 ? [foodOption(kind,prior,priorAmount)] : [];
  });
}

function fallbackFees(inq, doc, buffet, gross) {
  const food = includedFood(inq,doc,buffet,gross);
  const hasNewRoomOverride = inq.amount_mode === 'manual' && inq.amount_override && !inq.price_adjustment;
  const extras = hasNewRoomOverride ? [] : cleanOptionItems(inq.option_extras).filter(row=>row.amount>0)
    .map(({label,amount})=>({label,amount}));
  const known = [...extras,...food], knownAmount = sumRows(known);
  const options = knownAmount <= gross ? known : sumRows(food) <= gross ? food : [];
  const optionsAmount = sumRows(options), adjustment = inq.price_adjustment;
  const discount = feeAmount(adjustment?.discount) || 0, base = feeAmount(adjustment?.base_total);
  const toAdd = base != null && base-discount === feeAmount(adjustment?.total) && base-discount+optionsAmount === gross ? discount : 0;
  return {
    fee:{space:gross-optionsAmount+toAdd,base_people:0,extra_people:0,...optionSummary(options),discount:toAdd},
    addedFood:options.some(row=>row.kind),
    pkg:''
  };
}

export function prefillFrom({ booking: b, inquiry: q, settings, quote, buffet, settlement, inquiryPricing = true }) {
  const inq = q ? parse(q.data) : {}, doc = b && b.confirm_doc ? parse(b.confirm_doc) : null;
  const priceInquiry = inquiryPricing ? inq : {};
  let date = (b && b.date) || inq.date || (q && q.event_date) || '';
  let s = b ? b.start_h : inq.start_h, e = b ? b.end_h : inq.end_h;
  s = s == null || s === '' ? null : Number(s); e = e == null || e === '' ? null : Number(e);
  if (s != null && s >= 24 && isDate(date)) { date = shiftDate(date, 1); s -= 24; if (e != null) e -= 24; }
  const start = s != null ? hh(s) : hhmm(inq.t_start), end = e != null ? hh(e) : hhmm(inq.t_end);
  const name = (b && b.customer_name) || inq.name || (q && q.name) || '', org = line(inq.org, 60);
  const override = inquiryPricing && (q?.amount_override || inq.amount_override);
  const fresh = override || quote || doc?.settlement || priceInquiry.amount_mode === 'quote' ||
    (hasFood(buffet) && feeAmount(buffet.included_amount) > 0);
  const current = b ? (inquiryPricing ? b.effective_amount : b.amount) : q?.effective_amount;
  const legacy = doc?.amount ?? b?.amount ?? priceInquiry.total;
  const gross = money(fresh ? (override && current === null ? 0 : current ?? b?.amount ?? quote?.total ?? priceInquiry.total ?? legacy) : (b ? legacy : current ?? legacy));
  const fees = knownQuoteFees(quote,priceInquiry,gross)||fallbackFees(priceInquiry,doc,buffet,gross);
  const pkg = fees.pkg;
  // 연속 대관 문의면 기간 날짜별 운영 시간을 그대로 옮깁니다 (첫날이 이용일)
  const md = inq.multiday && Array.isArray(inq.multiday.days) ? cleanPeriod({ days: inq.multiday.days.map(x => ({ date: x && x.date, start: x && x.start != null ? hh(x.start) : '', end: x && x.end != null ? hh(x.end) : '' })) }) : null;
  return {
    renter: { name: org || name, rep: name, bizno: '', address: '', phone: fmtPhone((b && b.phone) || (q && q.phone) || inq.phone || ''), email: line((q && q.email) || inq.email || '', 80) },
    space: Object.prototype.hasOwnProperty.call(CD.SPACES, b ? b.space_id : (q && q.space_id)) ? (b ? b.space_id : q.space_id) : '',
    date: md ? md.days[0].date : isDate(date) ? date : '', start: md ? md.days[0].start : start, end: md ? md.days[0].end : end,
    ...(md ? { period: md } : {}),
    event: line((doc && doc.event) || inq.theme || '', 80), purpose: line(inq.purpose, 20),
    headcount: (b && b.headcount) || inq.headcount || (q && q.headcount) || 0,
    booking_code: (b && b.booking_code) || '',
    fee: { ...fees.fee, type: pkg || priceInquiry.pkg ? 'package' : 'hourly', pkg, options: optionsFrom(priceInquiry, fees.addedFood), options_etc: '',
      deposit: money(settlement?.net ?? doc?.paid), deposit_date: '', balance_days: settings.balance_days, security: CD.SECURITY, methods: settings.methods, bank: settings.bank },
    special: ''
  };
}

// ---------- 화면에 보내는 값 ----------
export function publicContract(row, opts = {}) {
  const { source, ...data } = parse(row.data), renter = row.renter ? parse(row.renter) : data.renter || {};
  return { id: row.id, status: row.status, status_label: STATUS[row.status] || row.status, terms_version: row.terms_version || CD.TERMS_VERSION,
    data: { ...data, id: row.id, renter }, totals: CD.isService(data) ? CD.serviceTotals(data) : CD.totals(data.fee),
    signed: row.status === 'signed' ? { at: kstTime(row.signed_at), signer: row.signer || '', hash: row.doc_hash || '' } : null,
    signature: row.status === 'signed' && !opts.noSignature ? row.signature || '' : '', viewed_at: row.viewed_at || null, sent_at: row.sent_at || null, created_at: row.created_at, updated_at: row.updated_at };
}
export function kstTime(ts) { const t = Date.parse(String(ts || '').replace(' ', 'T') + 'Z'); return Number.isFinite(t) ? new Date(t + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') : ''; }
// 서명 시점의 계약 내용을 고정하는 확인값
export async function docHash(row, renter, signer, signedAt, signature, seal) {
  const data = parse(row.data);
  const terms = CD.isService(data) ? [row.terms_version || CD.SERVICE_TERMS_VERSION] : [CD.TERMS_VERSION, CD.INTRO, CD.CLAUSES, CD.REFUND, CD.SIGN_TEXT];
  const termsHash = await sha256(JSON.stringify(terms));
  return sha256(JSON.stringify({ id: row.id, terms: termsHash, data, renter, signer, signed_at: signedAt, signature: signature ? await sha256(signature) : 'typed',
    ...(CD.isService(data) ? { operator_seal: seal ? await sha256(seal) : 'none' } : {}) }));
}

// 보관 기간이 지난 계약서를 지웁니다 (서명 완료 5년 · 서명 전·취소 1년, 이용일 기준)
// 2026-11-24부터 기본은 보관(삭제 안 함) — CUSTOMER_DATA_PURGE='on' 일 때만 지웁니다.
export async function purgeContracts(env, today = kstToday()) {
  if (!purgeEnabled(env)) return;
  const y1 = shiftDate(today, -365), y5 = shiftDate(today, -365 * 5 - 1);
  await env.DB.prepare("DELETE FROM contract_messages WHERE contract_id IN (SELECT id FROM rental_contracts WHERE (status <> 'signed' AND event_date < ?) OR (status = 'signed' AND event_date < ?))").bind(y1, y5).run();
  await env.DB.prepare("DELETE FROM rental_contracts WHERE (status <> 'signed' AND event_date < ?) OR (status = 'signed' AND event_date < ?)").bind(y1, y5).run();
}

// ---------- 카카오톡(알림톡) ----------
const LINK = 'https://megaspot.kr/contract/#id=#{계약번호}&k=#{확인키}';
export const CONTRACT_TEMPLATE = {
  name: '메가스팟_공간대관계약서_v1',
  content: `[메가스팟 공간대관 계약서]

#{고객명}님, 메가스팟 공간대관 계약서를 보내드립니다.

예약 공간: #{공간명}
이용 날짜: #{이용일}
계약 번호: #{계약번호}

아래 '계약서 확인'에서 내용과 대관자 정보를 확인하고 '확인하고 계약 완료'를 눌러 주세요.
완료하면 같은 화면에서 계약서 PDF와 이미지를 내려받을 수 있습니다.`,
  buttons: [{ name: '계약서 확인', linkType: 'WL', linkMo: LINK, linkPc: LINK }]
};
export const CONTRACT_SUBJECT = '메가스팟 공간대관 계약서';
export const contractKakao = makeKakao({ key: 'contract_alimtalk', tag: 'contract-alimtalk-v1', template: CONTRACT_TEMPLATE, subject: CONTRACT_SUBJECT, table: 'contract_messages', idCol: 'contract_id', noun: '계약서', hashTag: 'contract-receiver:' });
export function contractVars(row, data, key) {
  const c = data || parse(row.data), r = c.renter || {};
  return { 고객명: line(r.rep || r.name, 20) || '대관자', 공간명: CD.SPACES[c.space] || '메가스팟', 이용일: CD.periodText(c) || '협의', 계약번호: row.id, 확인키: key };
}
export function sampleContractVars() { return { 고객명: '운영자 시험', 공간명: '메가스팟 건대 1호점', 이용일: CD.dateText(kstToday(14)), 계약번호: 'RC-0000-SAMP', 확인키: 'sample' }; }

// ---------- 이메일 (Resend) ----------
export const emailReady = env => !!(env.RESEND_API_KEY && /@/.test(env.MAIL_FROM || ''));
export function contractEmail(row, data, url) {
  const c = data, r = c.renter || {}, service = CD.isService(c), who = r.rep || r.name || (service ? '고객' : '대관자');
  const title = CD.title(c), subject = '[메가스팟] ' + title + ' 확인 안내 (' + row.id + ')';
  const lines = [who + '님, 메가스팟 ' + title + '를 보내드립니다.', '', (service ? '행사 장소: ' + c.location : '예약 공간: ' + (CD.SPACES[c.space] || '메가스팟')), (!service && CD.period(c) ? '이용 기간: ' + CD.periodText(c) : '이용 날짜: ' + (CD.dateText(c.date) || '협의')), '계약 번호: ' + row.id, '',
    '아래 링크에서 계약 내용과 ' + (service ? '고객' : '대관자') + ' 정보를 확인하고 ‘확인하고 계약 완료’를 눌러 주세요. 완료하면 같은 화면에서 계약서 PDF와 이미지를 내려받을 수 있습니다.', url, '', '문의: 메가스팟 카카오톡 https://pf.kakao.com/_LnxbmX/chat · 010-2384-9580'];
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const html = '<div style="font-family:Apple SD Gothic Neo,Malgun Gothic,sans-serif;font-size:15px;line-height:1.7;color:#1E2225;max-width:560px">' +
    '<p style="font-weight:800;color:#1F53D5;letter-spacing:.1em;margin:0 0 12px">MEGASPOT</p>' + lines.slice(0, 7).map(l => l ? '<p style="margin:0">' + esc(l) + '</p>' : '<p style="margin:0">&nbsp;</p>').join('') +
    '<p style="margin:16px 0">' + esc(lines[7]) + '</p><p style="margin:20px 0"><a href="' + esc(url) + '" style="display:inline-block;background:#1F53D5;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px">계약서 확인</a></p>' +
    '<p style="margin:0;color:#5B6168;font-size:13px">' + esc(lines[10]) + '</p></div>';
  return { subject, text: lines.join('\n'), html };
}
export async function sendEmail(env, to, mail) {
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject: mail.subject, html: mail.html, text: mail.text }), signal: AbortSignal.timeout(10000), redirect: 'manual' });
  if (r.status === 200 || r.status === 201) return { status: 'accepted' };
  if (r.status >= 400 && r.status < 500) return { status: 'failed', error: '이메일 발송 거절 (' + r.status + ')' };
  return { status: 'unknown', error: '이메일 응답을 확인할 수 없습니다 (' + r.status + ').' };
}
