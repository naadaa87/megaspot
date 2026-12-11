// Supplier payouts are operational records of transfers already made. Customer receipts
// and deposit refunds keep their existing ledgers and completion workflows.
import { err, isDate, json, kstToday, now, readJson, sha256, str } from './_lib.js';
import { refundWorkItems } from './_deposit_refunds.js';
import { payoutPrices, suggestedPayout } from './_payout_pricing.js';
import F from '../../assets/js/food-services.js';

const kinds = { reception: '케이터링', catering: '출장뷔페', cocktail: '칵테일' };
const phases = { advance: '예약금', balance: '잔금', full: '업체 대금' };
const fullRecordLabel = '전체 금액';
const laneOrder = ['overdue', 'today', 'review', 'payable', 'upcoming', 'completed'];
const requiredCutover = '2026-12-03';
const accountSettingsKey = 'vendor_payout_accounts';
const accountKinds = ['catering', 'reception'];

const sourceSql = `WITH buffet AS (
  SELECT co.*, ROW_NUMBER() OVER (
    PARTITION BY COALESCE(NULLIF(co.inquiry_ref,''),NULLIF(co.booking_code,''),co.ref)
    ORDER BY co.id DESC
  ) AS latest
  FROM catering_orders co
), food AS (
  SELECT 'catering:' || CASE WHEN co.inquiry_ref IS NOT NULL AND EXISTS (
    SELECT 1 FROM vendor_payout_events v WHERE v.source_key='catering:'||co.inquiry_ref
  ) THEN co.inquiry_ref ELSE co.ref END AS key,
    'catering' AS kind, co.inquiry_ref AS inquiry, co.booking_code AS direct_booking,
    co.event_date AS event_date, co.space_id AS space, co.customer AS customer,
    co.status AS food_status, co.created_at AS created, co.data AS details, co.total AS saved_total
  FROM buffet co WHERE co.latest=1
  UNION ALL
  SELECT f.key||':'||i.ref, f.key, i.ref, NULL, i.event_date, i.space_id, i.name,
    json_extract(f.value,'$.status'), i.created_at, f.value, json_extract(f.value,'$.total')
  FROM inquiries i, json_each(CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END) f
  WHERE f.key IN ('catering','reception','cocktail') AND f.type='object'
    AND (f.key<>'catering' OR NOT EXISTS (SELECT 1 FROM buffet co WHERE co.inquiry_ref=i.ref))
), payout_sources AS (
  SELECT f.key,f.kind,f.inquiry,f.created,f.details,f.saved_total,
    COALESCE(b.date,f.event_date,'') AS event_date, COALESCE(b.space_id,f.space,'') AS space,
    COALESCE(f.customer,b.customer_name,i.name,'') AS customer, COALESCE(b.booking_code,'') AS booking,
    CASE WHEN b.status='cancelled' OR i.status IN ('취소·환불','대기 취소','삭제됨')
      OR f.food_status='cancelled'
      OR (json_valid(f.details) AND json_extract(f.details,'$.removed')) THEN 'cancelled'
      ELSE f.food_status END AS source_status,
    json_array(f.details,f.saved_total,f.event_date,f.space,f.food_status,
               b.booking_code,b.date,b.status,b.space_id,i.status) AS stamp
  FROM food f LEFT JOIN inquiries i ON i.ref=f.inquiry
  LEFT JOIN bookings b ON b.booking_code=COALESCE(NULLIF(f.direct_booking,''),(
    SELECT CASE WHEN COUNT(*)=1 THEN MAX(link.booking_code)
      WHEN SUM(CASE WHEN link.date=f.event_date AND link.space_id=f.space THEN 1 ELSE 0 END)=1
      THEN MAX(CASE WHEN link.date=f.event_date AND link.space_id=f.space THEN link.booking_code END) END
    FROM bookings link WHERE link.inquiry_ref=f.inquiry AND link.status IN ('confirmed','completed')
  ))
)`;

const parse = (text) => {
  try { return JSON.parse(text || '{}') || {}; } catch { return {}; }
};
const intMoney = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1000000000;
const storedAmount = value => {
  const amount = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
  return intMoney(amount) ? amount : null;
};
const validKey = /^(?:catering|reception|cocktail):[A-Z0-9-]{1,50}$/;

function sourceDetails(row) {
  const details = parse(row.details);
  const summary = str(details.summary || details.courseName || details.course_name, 140);
  return {
    kind: row.kind, inquiry: row.inquiry || '', booking: row.booking, name: row.customer,
    space: row.space, event_date: row.event_date, created: row.created, summary,
    customer_total: storedAmount(row.saved_total) ?? storedAmount(details.total),
    source_status: row.source_status || 'not_confirmed',
    confirmation: isDate(details.confirmed_on) ? details.confirmed_on : '',
  };
}

// Keep the original token for concurrent writes and for matching saved agreements from older versions.
const sourceTerms = ['course','format','people','bill_people','unit_price','fee','total','bbq','beer','soju','cups','price',
  'bartender_fee','meal_time','provider','menu_ids','budget_per_person','menuNames','menus','nonalcohol'];
const saleTerms = new Set(['unit_price', 'total', 'price', 'budget_per_person']);
const supplierTerms = [...sourceTerms.filter(key => !saleTerms.has(key)), 'tier_people', 'requires_consultation', 'vendor'];

function sourceToken(source, details, terms = sourceTerms) {
  const values = terms.map(key => details[key]);
  if (source.kind === 'catering') {
    if (details.canned_beer) values.push({canned_beer:details.canned_beer});
    if (details.ice) values.push(details.ice);
    const extras = F.bbqExtras(details);
    if (Object.keys(extras).length) values.push(extras);
  }
  return sha256(JSON.stringify([source.kind, source.event_date, source.space, source.source_status, ...values]));
}

async function agreementMatches(config, source, details, token, agreementToken) {
  if (!config) return false;
  if (config.agreement_token) return config.agreement_token === agreementToken;
  if (config.token === token) return true;
  // For older agreements, the saved sales total can prove a total-only edit without guessing earlier fields.
  const priorTotal = config.source?.customer_total;
  return intMoney(priorTotal) &&
    config.token === await sourceToken(source, { ...details, total: typeof details.total === 'string' ? String(priorTotal) : priorTotal });
}

function paymentHistory(events) {
  const voids = new Map(events.filter(event => event.action === 'void')
    .map(event => [event.payload.payment, event]));
  return events.filter(event => event.action === 'record').map(event => {
    const correction = voids.get(event.revision);
    return { id: event.revision, ...event.payload, operator: event.operator, created_at: event.created_at,
      correction: correction ? { reason: correction.payload.reason, operator: correction.operator, created_at: correction.created_at } : null };
  });
}

function paidPerStage(history) {
  const paid = { advance: 0, balance: 0, full: 0 };
  for (const payment of history) {
    if (payment.correction) continue;
    if (payment.phase === 'full' && payment.allocation) {
      paid.advance += payment.allocation.advance;
      paid.balance += payment.allocation.balance;
    } else paid[payment.phase] += payment.amount;
  }
  return paid;
}

function recordStages(item) {
  const options = item.stages.map(stage => ({
    phase: stage.phase, label: stage.phase === 'full' ? fullRecordLabel : stage.label,
    remaining: stage.request_amount ?? stage.remaining,
  })).filter(stage => stage.remaining > 0);
  if (item.kind === 'reception' && item.remaining > 0) {
    options.push({ phase: 'full', label: fullRecordLabel, remaining: item.remaining });
  }
  return options;
}

function supplierStage(phase, amount, eligible, due, paid, today) {
  const remaining = Math.max(0, amount - paid);
  let lane = 'completed';
  if (remaining > 0) {
    if (due && due < today) lane = 'overdue';
    else if (due === today || eligible === today) lane = 'today';
    else if (!eligible || eligible > today) lane = 'upcoming';
    else lane = 'payable';
  }
  return { phase, label: phases[phase], amount, paid, remaining, eligible, due, lane };
}

async function supplierItem(key, row, events, today, prices, detail = false) {
  const latest = events.at(-1), config = events.findLast(event => event.action === 'configure')?.payload;
  const source = row ? sourceDetails(row) : { ...config?.source, source_status: 'unavailable' };
  const details = parse(row?.details);
  const [token, agreementToken] = await Promise.all([
    sourceToken(source, details),
    detail || config?.agreement_token ? sourceToken(source, details, supplierTerms) : '',
  ]);
  const agreed = await agreementMatches(config, source, details, token, agreementToken);
  const history = paymentHistory(events);
  const paid = paidPerStage(history);
  const totalPaid = paid.advance + paid.balance + paid.full;
  const estimate = row?.source_status === 'confirmed' && !agreed ? suggestedPayout(row.kind, details, prices) : null;
  const item = { ...source, customer_total: source.customer_total ?? null, suggested_amount: estimate,
    key, kind: source.kind || key.split(':')[0], revision: latest?.revision || 0,
    token, vendor: config?.vendor || '', amount: config?.amount ?? null, paid: totalPaid,
    remaining: config ? Math.max(0, config.amount - totalPaid) : null, stages: [],
    lane: 'review', reason: '', can_record: false };
  if (detail) {
    item.history = history;
    item.agreement_token = agreementToken;
    item.record_stages = [];
    item.plan = config ? { advance_due: config.advance_due, due: config.due, note: config.note, advance: config.advance } : null;
  }

  if (!config) {
    if (source.kind === 'cocktail') item.reason = '지급 조건 미정';
    else if ((source.confirmation || source.created?.slice(0, 10)) < requiredCutover
      || (source.kind === 'reception' && !source.confirmation)
      || (isDate(source.event_date) && source.event_date < today)) item.reason = '기존 지급 내역 확인 필요';
    else item.reason = '업체·지급액 확인 필요';
    return item;
  }
  if (!agreed) {
    item.needs_recheck = true;
    item.reason = source.source_status === 'cancelled' ? '취소 후 업체 정산 확인 필요' : '일정·구성이 변경되어 업체 지급액 확인 필요';
    return item;
  }
  if (source.kind === 'reception') {
    const advanceEligible = isDate(source.confirmation) ? source.confirmation : config.recorded_on;
    // Keep the scheduled split for deadlines, and let actual transfers settle the total agreed amount.
    const advanceAmount = Math.min(Math.max(config.advance, paid.advance), Math.max(0, config.amount - paid.balance));
    const balance = supplierStage('balance', config.amount - advanceAmount, source.event_date, config.due, paid.balance, today);
    if (totalPaid > 0) balance.request_amount = item.remaining;
    item.stages.push(supplierStage('advance', advanceAmount, advanceEligible, config.advance_due, paid.advance, today), balance);
  } else {
    const eligible = source.kind === 'cocktail' || source.source_status !== 'confirmed' ? (config.due || config.recorded_on) : source.event_date;
    item.stages.push(supplierStage('full', config.amount, eligible, config.due, paid.full, today));
  }
  if (totalPaid > config.amount) {
    item.reason = '업체 합의액을 넘긴 지급 내역 확인 필요';
  } else {
    item.lane = laneOrder.find(lane => item.stages.some(stage => stage.lane === lane)) || 'completed';
    const pending = item.stages.filter(stage => stage.remaining > 0);
    if (source.kind !== 'cocktail' && source.source_status === 'confirmed' && !source.event_date
        && pending.some(stage => stage.phase !== 'advance')) {
      item.lane = 'review';
      item.reason = '행사일 확인 필요';
    }
    item.can_record = pending.length > 0;
  }
  if (detail && item.can_record) item.record_stages = recordStages(item);
  if (item.lane === 'completed') item.status_label = item.paid > 0 ? '지급 완료' : '0원 정산 완료';
  if (item.can_record && source.kind === 'reception' && item.stages[0].paid > 0
      && item.stages[0].remaining === 0 && item.stages[1].remaining > 0) {
    item.status_label = '예약금 지급 완료 · 잔금 대기';
  }
  return item;
}

function refundItem(item, today) {
  let lane = 'upcoming', reason = '환급 예정';
  if (item.state === 'completed' || item.legacy_returned) {
    lane = 'completed';
    reason = item.state !== 'completed' ? '기존 반환 완료 기록'
      : item.method === 'card' ? '카드 취소 완료' : item.amount === 0 ? '0원 정산 완료' : '환급 완료';
  } else {
    if (item.state === 'hold') reason = '보류 · 확인 필요';
    else if (item.state === 'processing') reason = item.method === 'card' ? '카드 처리 중' : '송금 처리 중';
    else if (item.card_cancellation_received) reason = '카드 취소 결과 확인 필요';
    else if (!item.paid) reason = '보증금 입금 확인 필요';
    else if (item.method !== 'card' && item.amount > 0 && !item.registered) reason = '계좌 등록 요청 필요';
    else if (item.ended && !item.inspected) reason = '시설 확인 필요';
    else if (item.ended && item.due && item.due <= today) reason = item.method === 'card' ? '카드 취소 확인' : '환급 처리 필요';

    if (item.due && item.due < today) lane = 'overdue';
    else if (item.due === today) lane = 'today';
    else if (!item.due || !['환급 예정', '환급 처리 필요'].includes(reason)) lane = 'review';
  }
  return { key: 'refund:' + item.booking, kind: 'refund', booking: item.booking, space: item.space,
    event_date: item.event_date, name: item.name, lane, reason, amount: item.amount, due: item.due,
    status_label: lane === 'completed' ? '환급 완료' : '',
    completed_on: item.completed_on, stages: [] };
}

function savedEvent(row) { return { ...row, payload: parse(row.payload) }; }

async function findSupplier(env, key, today) {
  const [row, log] = await Promise.all([
    env.DB.prepare(sourceSql + ' SELECT * FROM payout_sources WHERE key=?').bind(key).first(),
    env.DB.prepare('SELECT * FROM vendor_payout_events WHERE source_key=? ORDER BY revision').bind(key).all()
  ]);
  const events = (log.results || []).map(savedEvent);
  if (row?.source_status !== 'confirmed' && !events.length) return null;
  const prices = row?.source_status === 'confirmed' ? await payoutPrices(env, [row.kind]) : {};
  return { row, events, item: await supplierItem(key, row, events, today, prices, true) };
}

function compareRows(a, b) {
  const date = row => row.due || row.stages.filter(stage => stage.remaining > 0)
    .map(stage => stage.due || stage.eligible).filter(Boolean).sort()[0] || row.event_date || '9999';
  const lane = laneOrder.indexOf(a.lane) - laneOrder.indexOf(b.lane);
  const dates = a.lane === 'completed' ? date(b).localeCompare(date(a)) : date(a).localeCompare(date(b));
  return lane || dates || a.key.localeCompare(b.key);
}

async function workList(env, url, today) {
  const get = key => url.searchParams.get(key) || '';
  const booking = str(get('booking'), 50), space = get('space'), kind = get('kind'), from = get('from'), to = get('to');
  const q = str(get('q'), 90).toLowerCase();
  const [source, log, refunds] = await Promise.all([
    env.DB.prepare(sourceSql + ` SELECT * FROM payout_sources
       WHERE source_status='confirmed' OR key IN (SELECT source_key FROM vendor_payout_events)`).all(),
    env.DB.prepare('SELECT * FROM vendor_payout_events ORDER BY source_key, revision').all(),
    refundWorkItems(env, booking),
  ]);
  const sources = new Map((source.results || []).map(row => [row.key, row]));
  const events = new Map();
  for (const row of log.results || []) {
    if (!events.has(row.source_key)) events.set(row.source_key, []);
    events.get(row.source_key).push(savedEvent(row));
  }
  const keys = new Set([...sources.keys(), ...events.keys()]);
  const prices = get('summary') === '1' ? {} : await payoutPrices(env, [...sources.values()].filter(row => row.source_status === 'confirmed').map(row => row.kind));
  const suppliers = await Promise.all([...keys].map(key => supplierItem(key, sources.get(key), events.get(key) || [], today, prices)));
  const all = [...suppliers, ...refunds.map(row => refundItem(row, today))].filter(item =>
    (!booking || item.booking === booking) && (!space || item.space === space) && (!kind || item.kind === kind) &&
    (!isDate(from) || item.event_date >= from) && (!isDate(to) || (item.event_date && item.event_date <= to)) &&
    (!q || [item.name, item.vendor, item.booking, item.inquiry, item.key, item.summary].some(value =>
      String(value || '').toLowerCase().includes(q))));
  const counts = Object.fromEntries(laneOrder.map(lane => [lane, all.filter(item => item.lane === lane).length]));
  const status = get('status') || 'open';
  const selected = all.filter(item => status === 'all' || (status === 'open' ? item.lane !== 'completed' : item.lane === status));
  const service_totals = {};
  if (get('summary') !== '1') {
    for (const item of selected) {
      if (!Object.hasOwn(kinds, item.kind)) continue;
      const total = service_totals[item.kind] ||= { amount: 0, priced: 0, missing: 0 };
      if (item.customer_total == null) total.missing++;
      else { total.amount += item.customer_total; total.priced++; }
    }
  }
  const page = Math.min(100000, Math.max(1, Number.parseInt(get('page'), 10) || 1)), pageSize = 40;
  return json({ ok: true, today, counts, total: selected.length, page, pageSize, service_totals,
    items: get('summary') === '1' ? [] : selected.sort(compareRows).slice((page - 1) * pageSize, page * pageSize) });
}

function buildPayload(d, item, today) {
  const note = str(d.note, 240);
  if (d.action === 'configure') {
    const vendor = str(d.vendor, 100), amount = d.amount, advanceDue = str(d.advance_due, 10), due = str(d.due, 10);
    if (d.confirmed !== true || !vendor || !intMoney(amount) || (!amount && !note)) {
      return { error: '업체명과 실제 합의 금액, 이체 이력 확인을 입력해 주세요. 0원 정산은 사유를 적어 주세요.' };
    }
    if ((due && !isDate(due)) || (advanceDue && !isDate(advanceDue))) return { error: '지급 마감일을 확인해 주세요.' };
    if (item.kind !== 'cocktail' && item.source_status === 'confirmed' && isDate(item.event_date) && due && due < item.event_date) {
      return { error: '잔금 또는 출장뷔페 마감일은 행사일 이후 날짜를 선택해 주세요.' };
    }
    const advancePaid = paidPerStage(item.history).advance;
    let advance = 0;
    if (item.kind === 'reception') {
      const previous = item.plan?.advance;
      advance = item.source_status !== 'confirmed' ? Math.min(amount, advancePaid)
        : previous > 0 && advancePaid >= previous ? Math.min(amount, previous) : Math.round(amount / 2);
    }
    return { payload: { vendor, amount, advance, advance_due: item.kind === 'reception' ? advanceDue : '', due, note,
      token: item.token, agreement_token: item.agreement_token, recorded_on: today, source: { kind: item.kind, inquiry: item.inquiry, booking: item.booking,
        name: item.name, space: item.space, event_date: item.event_date, created: item.created, summary: item.summary,
        confirmation: item.confirmation, customer_total: item.customer_total } } };
  }
  if (d.action === 'record') {
    const stage = item.record_stages.find(stage => stage.phase === d.phase);
    if (!item.can_record || !stage || !stage.remaining) return { error: '먼저 최신 지급 조건과 해당 단계의 남은 금액을 확인해 주세요.' };
    if (!isDate(d.paid_on) || d.paid_on > today || !intMoney(d.amount) || d.amount === 0 || d.confirmed !== true) {
      return { error: '실제 이체를 확인하고 지급일과 지급액을 입력해 주세요.' };
    }
    if (d.amount > item.remaining && (d.confirm_excess !== true || !note)) {
      return { error: '남은 금액을 넘긴 실제 지급은 초과 지급 확인과 사유가 필요합니다.' };
    }
    const payload = { phase: stage.phase, paid_on: d.paid_on, amount: d.amount, note };
    if (item.kind === 'reception' && stage.phase === 'full') {
      // Store the split at transfer time so later plan changes or corrections keep their audit trail.
      const advance = Math.min(item.stages[0].remaining, d.amount);
      payload.allocation = { advance, balance: d.amount - advance };
    }
    return { payload };
  }
  if (d.action === 'void') {
    if (!note || !item.history.some(payment => payment.id === d.payment && !payment.correction)) {
      return { error: '정정할 지급 기록과 정정 사유를 확인해 주세요.' };
    }
    return { payload: { payment: d.payment, reason: note } };
  }
  return { error: '지원하지 않는 작업입니다.' };
}

function cleanAccountProfile(value) {
  const vendor = str(value?.vendor, 100), bank = str(value?.bank, 40);
  const number = str(value?.number, 24), type = str(value?.type, 20);
  if (!vendor || !bank || !/^\d+(?:-\d+)*$/.test(number) || !/^\d{7,20}$/.test(number.replaceAll('-', ''))) return null;
  return { vendor, bank, number, type };
}

async function accountProfiles(env) {
  const row = await env.DB.prepare('SELECT value FROM settings WHERE key=?').bind(accountSettingsKey).first();
  const raw = row?.value ?? null, saved = parse(raw);
  return { raw, version: await sha256(raw ?? ''), accounts: Object.fromEntries(
    accountKinds.map(kind => [kind, cleanAccountProfile(saved[kind])])
  ) };
}

async function accountsAdmin(env, request, method) {
  const current = await accountProfiles(env);
  if (method === 'GET') return json({ ok: true, accounts: current.accounts, version: current.version });
  if (method !== 'PUT') return err('허용되지 않은 요청입니다.', 405);
  let data;
  try { data = await readJson(request, 4096); } catch (error) { return err(error.message); }
  const changed = () => err('입금처 정보가 변경됐습니다. 다시 열어 확인해 주세요.', 409, 'STALE');
  if (current.version !== data?.version) return changed();
  const kind = data.kind;
  if (!accountKinds.includes(kind)) return err('입금처를 등록할 식음료 서비스를 선택해 주세요.');
  const profile = cleanAccountProfile(data.account);
  if (!profile) return err('예금주, 은행과 계좌번호를 확인해 주세요.');
  const accounts = { ...current.accounts, [kind]: profile };
  const raw = JSON.stringify(accounts);
  const result = await env.DB.prepare(`INSERT INTO settings(key,value,updated_at) VALUES(?,?,?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at
    WHERE settings.value IS ?`).bind(accountSettingsKey, raw, now(), current.raw).run();
  if (!Number(result.meta?.changes ?? result.changes)) return changed();
  return json({ ok: true, accounts, version: await sha256(raw) });
}

const vendorKey = name => name.normalize('NFKC').replace(/\(\s*주\s*\)|주식회사|\s/g, '').toLowerCase();

async function supplierResponse(env, item, today, duplicate = false) {
  if (accountKinds.includes(item.kind)) {
    const { accounts } = await accountProfiles(env);
    const profile = accounts[item.kind];
    if (!item.vendor && profile) item.suggested_vendor = profile.vendor;
    if (item.can_record && profile && vendorKey(item.vendor) === vendorKey(profile.vendor)) item.payout_account = profile;
  }
  return json({ ok: true, today, item, ...(duplicate ? { duplicate: true } : {}) });
}

export async function payoutTasksAdmin({ env, request, url, path, method }) {
  const today = kstToday();
  if (path === 'payout-tasks') return method === 'GET' ? workList(env, url, today) : err('허용되지 않은 요청입니다.', 405);
  if (path === 'payout-tasks/accounts') return accountsAdmin(env, request, method);
  let key;
  try { key = decodeURIComponent(path.slice('payout-tasks/'.length)); } catch { return err('업체 지급 건을 찾을 수 없습니다.', 404); }
  if (!validKey.test(key)) return err('업체 지급 건을 찾을 수 없습니다.', 404);

  const current = await findSupplier(env, key, today);
  if (!current) return err('확정된 식음료 지급 건을 찾을 수 없습니다.', 404);
  if (method === 'GET') return supplierResponse(env, current.item, today);
  if (method !== 'POST') return err('허용되지 않은 요청입니다.', 405);

  let d;
  try { d = await readJson(request, 4096); } catch (e) { return err(e.message); }
  const operator = str(d?.operator, 60);
  if (!d || !/^[a-zA-Z0-9-]{20,50}$/.test(d.request_id || '') || !operator || !Number.isInteger(d.revision)) {
    return err('처리 담당자와 저장 요청을 확인해 주세요.');
  }
  const signature = await sha256(JSON.stringify(d));
  const duplicate = current.events.find(event => event.request_id === d.request_id);
  const stale = () => err('다른 화면에서 내용이 변경됐습니다. 은행 이체 여부를 확인하고 새로고침해 주세요.', 409, 'STALE');
  if (duplicate) return duplicate.request_hash === signature ? supplierResponse(env, current.item, today, true) : stale();
  if (d.revision !== current.item.revision || d.token !== current.item.token) return stale();

  const result = buildPayload(d, current.item, today);
  if (result.error) return err(result.error);
  // Check the source and revision in the same statement that records the change.
  const saved = await env.DB.prepare(sourceSql + `
    INSERT INTO vendor_payout_events (source_key, revision, request_id, action, payload, request_hash, operator, created_at)
    SELECT ?,?,?,?,?,?,?,?
    WHERE COALESCE((SELECT MAX(revision) FROM vendor_payout_events WHERE source_key=?),0)=?
      AND (SELECT stamp FROM payout_sources WHERE key=?) IS ?
  `).bind(key, d.revision + 1, d.request_id, d.action, JSON.stringify(result.payload), signature, operator, now(),
    key, d.revision, key, current.row?.stamp ?? null).run();
  const updated = await findSupplier(env, key, today);
  if (Number(saved.meta?.changes ?? saved.changes) !== 1) {
    const retry = updated?.events.find(event => event.request_id === d.request_id);
    if (retry?.request_hash !== signature) return stale();
    return supplierResponse(env, updated.item, today, true);
  }
  return supplierResponse(env, updated.item, today);
}
