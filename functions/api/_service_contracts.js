import { isDate, str } from './_lib.js';
import { hhmm, line, text } from './_invites.js';
import { cleanRenter, validId } from './_contracts.js';
import { NEEDS, PLACES, ROLES, safe } from './_talent.js';
import { foodCancellationTerms } from './_food_cancellation_terms.js';
import CD from '../../assets/js/kit/contract-doc.js';
import Overview from '../../assets/js/inquiry-overview.js';

const FOOD = { catering: '출장뷔페', reception: '케이터링', cocktail: '출장 칵테일' };
const foodKinds = Object.keys(FOOD);
const money = value => Number.isSafeInteger(value) && value >= 0 && value <= 9e9 ? value : null;
const date = value => isDate(str(value, 10)) ? str(value, 10) : '';
const details = (value, max = 1000) => text(value, max, 25);
const quantity = value => Number.isSafeInteger(value) && value > 0 && value <= 20000 ? value : null;
export const serviceType = value => value === 'food' || value === 'mc' ? value : '';

function cleanPrice(raw) {
  const p = raw || {};
  return {
    items: (Array.isArray(p.items) ? p.items : []).slice(0, 40).map(row => ({
      label: line(row?.label, 90), detail: details(row?.detail, 180), amount: money(row?.amount)
    })).filter(row => row.label || row.amount !== null || row.detail),
    vat: money(p.vat),
    expected: money(p.expected)
  };
}

export function cleanService(raw) {
  const d = raw || {}, type = serviceType(d.type), s = d.service || {};
  return {
    type, renter: cleanRenter(d.renter), date: date(d.date), start: hhmm(d.start), end: hhmm(d.end),
    overnight: d.overnight === true, event: line(d.event, 80), headcount: quantity(d.headcount),
    location: line(d.location, 200), after: details(d.after), change: details(d.change),
    payment: details(d.payment), special: details(d.special),
    price: cleanPrice(d.price), billing: ['separate', 'included'].includes(d.billing) ? d.billing : '',
    parent: validId(d.parent) ? d.parent : '',
    service: type === 'food' ? {
      kinds: foodKinds.filter(k => Array.isArray(s.kinds) && s.kinds.includes(k)),
      scope: details(s.scope, 1800), schedule: details(s.schedule), dietary: details(s.dietary),
      deadline: date(s.deadline), extra: details(s.extra)
    } : {
      host: line(s.host, 120), start: hhmm(s.start), end: hhmm(s.end), overnight: s.overnight === true,
      rehearsal: details(s.rehearsal), scope: details(s.scope, 1800), prep: details(s.prep), extra: details(s.extra), replacement: details(s.replacement)
    }
  };
}

export function serviceError(c) {
  if (!c.operator?.company) return '계약서에 표시할 공급 사업자를 선택해 주세요.';
  if (!c.renter.name || !c.renter.rep || c.renter.phone.replace(/\D/g, '').length < 9) return '고객의 상호·성명, 담당자, 연락처를 확인해 주세요.';
  if (c.renter.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.renter.email)) return '고객 이메일 주소를 확인해 주세요.';
  if (!c.event || !c.date || !c.location || !c.headcount) return '행사명, 날짜, 장소, 인원을 확인해 주세요.';
  if (!periodOk(c.start, c.end, c.overnight)) return '행사 시작·종료 시각과 다음 날 종료 여부를 확인해 주세요.';
  const s = c.service, p = c.price;
  if (!s.scope) return '제공 범위와 포함 항목을 적어 주세요.';
  if (c.type === 'food' && (!s.kinds.length || !s.schedule || !s.deadline || s.deadline > c.date || !s.extra)) return '식음료 종류, 제공 일정, 최종 확정일, 추가 주문 조건을 확인해 주세요.';
  if (c.type === 'mc' && (!s.host || !periodOk(s.start, s.end, s.overnight) || !s.rehearsal || !s.prep || !s.extra || !s.replacement)) return '확정 진행자, 진행 시간, 리허설, 준비물, 시간 초과 및 대체 조건을 확인해 주세요.';
  if (!p.items.length || p.items.some(row => !row.label || row.amount === null) || p.vat === null) return '항목별 금액과 부가세를 확인해 주세요. 부가세가 없으면 0을 입력하세요.';
  const total = CD.serviceTotals(c).total;
  if (!(total > 0) || total > 9e9) return '계약 금액 합계를 확인해 주세요.';
  if (p.expected !== null && p.expected !== total) return '항목별 금액과 부가세의 합이 저장 견적과 일치해야 합니다.';
  if (!c.billing || (c.billing === 'included' && !c.parent)) return '청구 방식을 선택해 주세요. 기존 계약에 포함된 경우 대관 계약번호가 필요합니다.';
  if (c.billing === 'separate' && !c.payment) return '결제 방법과 기한을 적어 주세요.';
  if (!c.after || !c.change) return '취소·환불 조건과 일정·구성 변경 조건을 적어 주세요.';
  return '';
}

const periodOk = (start, end, overnight) => start && end && (overnight ? end <= start : end > start);
const quoteJson = "(CASE WHEN json_valid(q.data) THEN q.data ELSE '{}' END)";
const quoteSelect = 'SELECT q.quote_no,COALESCE(q.inquiry_ref,l.inquiry_ref) AS inquiry_ref,q.customer,q.event_date,q.data,i.name,i.phone,i.email,i.data AS inquiry_data FROM quotes q LEFT JOIN food_quote_links l ON l.quote_no=q.quote_no LEFT JOIN inquiries i ON i.ref=COALESCE(q.inquiry_ref,l.inquiry_ref)';
const foodExtras = data => (Array.isArray(data.extras) ? data.extras : []).filter(row => foodKinds.includes(row?.kind) && row[row.kind] &&
  !row[row.kind].removed && row[row.kind].status !== 'cancelled');
const venue = key => CD.SPACES[key] ? CD.SPACES[key] + ' · ' + CD.SPACE_ADDRESS : '';

export async function serviceSources(env, type, query) {
  const q = str(query, 60).toLowerCase();
  if (type === 'mc') {
    const { results } = await env.DB.prepare(`SELECT ref, name, event_date, status, data FROM talent_requests
      WHERE status<>'cancelled' AND (?='' OR instr(lower(ref),?) OR instr(lower(coalesce(name,'')),?) OR instr(lower(data),?))
      ORDER BY created_at DESC, id DESC LIMIT 35`).bind(q, q, q, q).all();
    return (results || []).map(row => ({ ref: row.ref, name: row.name, date: row.event_date, detail: safe(row.data).event_name || '' }));
  }
  const { results } = await env.DB.prepare(`${quoteSelect}
    WHERE (?='' OR instr(lower(q.quote_no),?) OR instr(lower(coalesce(q.customer,i.name,'')),?) OR instr(lower(coalesce(i.ref,'')),?))
      AND EXISTS (SELECT 1 FROM json_each(${quoteJson},'$.extras') x WHERE json_extract(CASE WHEN x.type='object' THEN x.value ELSE '{}' END,'$.kind') IN ('catering','reception','cocktail'))
    ORDER BY q.id DESC LIMIT 60`).bind(q, q, q, q).all();
  return (results || []).map(row => {
    const data = safe(row.data), extras = foodExtras(data);
    return extras.length ? { ref: row.quote_no, name: row.customer || row.name, date: row.event_date,
      detail: (data.input?.foodOnly ? '식음료 단독 · ' : '대관 포함 견적 · ') + [...new Set(extras.map(row => FOOD[row.kind]))].join(' · ') } : null;
  }).filter(Boolean).slice(0, 35);
}

function quoteTime(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '';
  const minutes = ((Math.round(value * 60) % 1440) + 1440) % 1440;
  return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
}

async function foodSource(env, ref) {
  const row = await env.DB.prepare(quoteSelect + ' WHERE q.quote_no=?').bind(ref).first();
  if (!row) return null;
  const data = safe(row.data), input = data.input || {}, iq = safe(row.inquiry_data), extras = foodExtras(data);
  if (!extras.length) return null;
  const start = input.foodOnly ? hhmm(input.foodStartTime) : quoteTime(input.start);
  const end = input.foodOnly ? hhmm(input.foodEndTime) : quoteTime(input.end);
  const servicePeople = extras.map(e => e[e.kind].people || e[e.kind].bill_people).find(quantity);
  const amounts = extras.map(e => money(e.amount));
  const breakdowns = extras.map((e, index) => Overview.quoteFoodBreakdown(e.kind, e[e.kind], amounts[index]));
  const items = breakdowns.flatMap((b, index) => b ? b.items.map(item => ({
    label: FOOD[extras[index].kind] + ' · ' + item.label, detail: item.detail, amount: item.amount
  })) : [{ label: FOOD[extras[index].kind], detail: '', amount: null }]);
  const taxKnown = breakdowns.every(b => b?.vat != null);
  const vat = taxKnown ? breakdowns.reduce((sum, b) => sum + b.vat, 0) : null;
  const expected = amounts.every(a => a > 0) ? amounts.reduce((sum, a) => sum + a, 0) : null;
  const lockedPrice = expected !== null && vat !== null && items.length > 0 && items.every(item => item.amount !== null)
    && items.reduce((sum, item) => sum + item.amount, vat) === expected;
  const terms = foodCancellationTerms(input.cancellationTerms || iq.food_event?.cancellation_terms);
  const scope = extras.map(({ kind, [kind]: v }) => {
    const title = [v.courseName || v.course_name, v.formatName, v.cups ? v.cups + '잔' : v.people ? v.people + '명' : ''].filter(Boolean).join(' · ');
    const menus = v.menuNames || v.menu_names;
    return [FOOD[kind] + (title ? ' · ' + title : ''), Array.isArray(menus) && menus.length ? menus.join(', ') : ''].filter(Boolean).join('\n');
  }).join('\n\n');
  return {
    ref, type: 'food', lockedPrice, combined: !input.foodOnly, inquiryRef: row.inquiry_ref || iq.ref || '',
    ...(extras.some(e => e[e.kind].price_basis === 'budget') ? { estimate: true } : {}),
    data: cleanService({
      type: 'food', renter: { name: iq.org || row.customer || input.customer || row.name, rep: row.name, phone: row.phone || input.phone, email: row.email || input.email },
      date: row.event_date || input.date, start, end, overnight: !!(start && end && end <= start),
      headcount: input.people || servicePeople,
      event: iq.theme || input.event, location: input.location || venue(input.space || data.space),
      service: { kinds: extras.map(e => e.kind), scope, schedule: extras.map(({ kind, [kind]: v }) => hhmm(v.meal_time) ? FOOD[kind] + ' 제공 ' + hhmm(v.meal_time) : '').filter(Boolean).join('\n') },
      price: { items, vat, expected },
      after: terms && [terms.cancellation, terms.fee != null ? '전체 취소 수수료 ' + CD.won(terms.fee) : ''].filter(Boolean).join('\n'), change: terms?.change
    })
  };
}

async function mcSource(env, ref) {
  const row = await env.DB.prepare('SELECT ref, name, phone, email, event_date, status, data, admin FROM talent_requests WHERE ref=?').bind(ref).first();
  if (!row || row.status === 'cancelled') return null;
  const d = safe(row.data), a = safe(row.admin);
  const assigned = (Array.isArray(a.assigned) ? a.assigned : []).slice(0, 5);
  const { results } = assigned.length ? await env.DB.prepare(`SELECT slug,data FROM talents WHERE slug IN (${assigned.map(() => '?').join(',')})`).bind(...assigned).all() : {};
  const names = new Map((results || []).map(item => [item.slug, safe(item.data).name]));
  const amount = money(a.quote_amount);
  const supply = amount === null ? null : a.vat === 'incl' ? Math.round(amount / 1.1) : amount;
  const vat = amount === null ? null : a.vat === 'incl' ? amount - supply : a.vat === 'none' ? 0 : Math.round(amount * 0.1);
  return {
    ref, type: 'mc', lockedPrice: false, combined: false,
    requested: { names: (Array.isArray(d.picks) ? d.picks : []).slice(0, 5).map(p => line(p?.name || names.get(p?.slug), 40)).filter(Boolean), message: details(d.message, 1500) },
    data: cleanService({
      type: 'mc', renter: { name: d.org || row.name, rep: row.name, phone: row.phone, email: row.email },
      date: row.event_date, start: d.start_t, end: d.end_t, overnight: !!(d.start_t && d.end_t && d.end_t <= d.start_t),
      event: d.event_name, headcount: d.headcount, location: d.place === 'other' ? d.place_detail : venue(d.place),
      service: { host: assigned.map(slug => names.get(slug)).filter(Boolean).join(', '),
        scope: (Array.isArray(d.roles) ? d.roles : []).map(key => ROLES[key]).filter(Boolean).join(', '),
        prep: (Array.isArray(d.needs) ? d.needs : []).map(key => NEEDS[key]).filter(Boolean).join(', ') },
      price: { items: [{ label: '행사 진행비', amount: supply }], vat }
    })
  };
}

export function serviceSource(env, type, ref) {
  if (type === 'food' && /^Q-\d{4}-[A-Z0-9]{4}$/.test(ref)) return foodSource(env, ref);
  if (type === 'mc' && /^TR-\d{4}-[A-Z0-9]{4}$/.test(ref)) return mcSource(env, ref);
  return null;
}
