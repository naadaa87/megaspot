import { isDate, kstToday, str } from './_lib.js';
import { hhmm, line, text } from './_invites.js';
import { cleanRenter, contractSettings, validId } from './_contracts.js';
import { NEEDS, PLACES, ROLES, safe } from './_talent.js';
import { foodCancellationTerms } from './_food_cancellation_terms.js';
import { foodPricingData, readFoodPricing } from './_food_pricing.js';
import { bookingHourSql } from './_booking_availability.js';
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
      deadline: date(s.deadline), extra: details(s.extra),
      ...(/^[a-zA-Z][\w-]{0,30}$/.test(s.course || '') ? { course: s.course } : {})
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
  const quotes = (results || []).map(row => {
    const data = safe(row.data), extras = foodExtras(data);
    return extras.length ? { ref: row.quote_no, name: row.customer || row.name, date: row.event_date,
      detail: (data.input?.foodOnly ? '식음료 단독 · ' : '대관 포함 견적 · ') + [...new Set(extras.map(row => FOOD[row.kind]))].join(' · ') } : null;
  }).filter(Boolean).slice(0, 35);
  return [...await orderSources(env, q), ...quotes];
}

// 출장뷔페 진행 건(CO-…)과, 아직 출장뷔페를 저장하지 않은 확정 예약. 예약은 먼저 출장뷔페 화면에서 코스·인원을 저장해야 계약서를 만들 수 있습니다.
async function orderSources(env, q) {
  const today = kstToday(), digits = q.replace(/\D/g, ''), tel = digits.length >= 4 ? '%' + digits + '%' : '';
  const { results: orders } = await env.DB.prepare(`SELECT ref, customer, event_date, people, status, data FROM catering_orders
    WHERE status<>'cancelled' AND ((?='' AND (NULLIF(event_date,'') IS NULL OR event_date>=?)) OR (?<>'' AND (instr(lower(ref),?) OR instr(lower(coalesce(customer,'')),?)
      OR instr(lower(coalesce(booking_code,'')),?) OR instr(lower(coalesce(inquiry_ref,'')),?) OR (?<>'' AND REPLACE(coalesce(phone,''),'-','') LIKE ?))))
    ORDER BY event_date, id DESC LIMIT 35`).bind(q, today, q, q, q, q, q, tel, tel).all();
  const { results: bookings } = await env.DB.prepare(`SELECT b.booking_code, b.customer_name, b.date, b.headcount FROM bookings b
    WHERE b.status='confirmed' AND b.date>=? AND b.space_id IN ('megaspot-gundae','megaspot-gundae-2')
      AND (?='' OR instr(lower(b.booking_code),?) OR instr(lower(coalesce(b.customer_name,'')),?) OR instr(lower(coalesce(b.inquiry_ref,'')),?) OR (?<>'' AND REPLACE(coalesce(b.phone,''),'-','') LIKE ?))
      AND NOT EXISTS (SELECT 1 FROM catering_orders co WHERE co.status<>'cancelled' AND (co.booking_code=b.booking_code OR (NULLIF(b.inquiry_ref,'') IS NOT NULL AND co.inquiry_ref=b.inquiry_ref)))
    ORDER BY b.date LIMIT 20`).bind(today, q, q, q, q, tel, tel).all();
  return [
    ...(orders || []).map(row => ({ ref: row.ref, name: row.customer, date: row.event_date, kind: 'order',
      detail: ['출장뷔페 ' + (row.status === 'confirmed' ? '확정' : '대기'), safe(row.data).course_name, row.people ? row.people + '명' : ''].filter(Boolean).join(' · ') })),
    ...(bookings || []).map(row => ({ ref: row.booking_code, name: row.customer_name, date: row.date, kind: 'booking', detail: (row.headcount ? row.headcount + '명 · ' : '') + '출장뷔페 구성을 먼저 저장해 주세요' }))
  ];
}

// 비어 있는 약속 문구만 기본 조건으로 채웁니다
function withFoodTerms(data, terms) {
  if (!terms) return data;
  const s = data.service;
  return { ...data, after: data.after || terms.after, change: data.change || terms.change, payment: data.payment || terms.payment, special: data.special || terms.special,
    service: { ...s, deadline: s.deadline || terms.deadline, extra: s.extra || terms.extra, schedule: s.schedule || terms.schedule } };
}

const clock = hours => quoteTime(Number(hours));
function menuText(course, labels, people) {
  if (!course?.menu) return '';
  const lines = Object.entries(course.menu).map(([key, items]) => (labels[key] || key) + ': ' + items.join(', '));
  if (course.live && course.liveMin && people >= course.liveMin) lines.push('즉석 코너: ' + course.live);
  return lines.join('\n');
}

async function orderSource(env, ref) {
  const row = await env.DB.prepare(`SELECT co.*, b.space_id AS b_space, b.headcount AS b_people, ${bookingHourSql('b', 'i', 'start_h')} AS start_h, ${bookingHourSql('b', 'i', 'end_h')} AS end_h,
      i.email, i.data AS inquiry_data FROM catering_orders co LEFT JOIN bookings b ON b.booking_code=co.booking_code LEFT JOIN inquiries i ON i.ref=co.inquiry_ref
    WHERE co.ref=? AND co.status<>'cancelled'`).bind(ref).first();
  if (!row) return null;
  const order = safe(row.data), iq = safe(row.inquiry_data), settings = await contractSettings(env);
  // 같은 예약의 대관 계약서가 있으면 고객 정보와 계약자·입금 계좌를 그대로 이어 씁니다
  const rental = await env.DB.prepare(`SELECT data, renter FROM rental_contracts WHERE status IN ('signed','ready')
      AND COALESCE(json_extract(CASE WHEN json_valid(data) THEN data ELSE '{}' END,'$.type'),'')=''
      AND ((?<>'' AND booking_code=?) OR (?<>'' AND inquiry_ref=?)) ORDER BY status='signed' DESC, rowid DESC LIMIT 1`)
    .bind(row.booking_code || '', row.booking_code || '', row.inquiry_ref || '', row.inquiry_ref || '').first();
  const lease = rental ? safe(rental.data) : null, signedRenter = rental?.renter ? safe(rental.renter) : lease?.renter;
  const total = money(row.total), breakdown = Overview.quoteFoodBreakdown('catering', order, total);
  const items = breakdown ? breakdown.items.map(item => ({ label: '출장뷔페 · ' + item.label, detail: item.detail, amount: item.amount })) : [{ label: '출장뷔페', detail: '', amount: null }];
  const vat = breakdown?.vat ?? null;
  const lockedPrice = total > 0 && vat !== null && items.every(item => item.amount !== null) && items.reduce((sum, item) => sum + item.amount, vat) === total;
  const catalog = foodPricingData('catering', await readFoodPricing(env, 'catering'));
  const course = catalog.courses.find(item => item.id === order.course), people = quantity(row.people) || quantity(order.bill_people) || quantity(row.b_people);
  const unitLine = (order.lines || []).find(line => line.key === 'course' && line.unitPrice > 0);
  const others = (order.lines || []).filter(line => !['course', 'delivery'].includes(line.key)).map(line => line.label + (line.qty ? ' ' + line.qty : ''));
  const start = row.start_h == null ? hhmm(iq.t_start) : clock(row.start_h), end = row.end_h == null ? hhmm(iq.t_end) : clock(row.end_h), meal = hhmm(row.meal_time);
  const renter = signedRenter?.name ? signedRenter : { name: iq.org || row.customer, rep: row.customer, phone: row.phone, email: row.email };
  const terms = CD.foodTerms({ date: row.event_date, meal_time: meal, kinds: ['catering'], unit: unitLine ? Math.round(unitLine.unitPrice * (1 + catalog.vat)) : null },
    { terms: settings.food_terms, bank: lease?.fee?.bank || settings.bank, today: kstToday() });
  const notices = [];
  if (!meal) notices.push('식사 시작 시각이 저장되어 있지 않습니다. 고객과 정한 시각을 ‘세팅·식사·철수’에 적어 주세요.');
  // 세팅은 식사 2시간 전부터라 대관 시작보다 빠르면 미리 알려 줍니다
  const minutes = value => value ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : null;
  if (row.start_h != null && Number(row.start_h) < 24) {
    if (meal && minutes(meal) >= minutes(start) && minutes(meal) - 120 < minutes(start)) notices.push(`대관은 ${start}부터인데 세팅은 식사 2시간 전부터 시작합니다. 대관 시간을 늘리거나 식사 시각을 다시 정해 주세요.`);
    if (!meal) notices.push(`대관은 ${start}부터입니다. 세팅에 2시간이 걸리므로 식사 시각을 정할 때 확인해 주세요.`);
  }
  return {
    ref, type: 'food', lockedPrice, combined: true, inquiryRef: row.inquiry_ref || '', notices, operatorKey: lease ? CD.operatorKey(lease.operator) : CD.operatorKey(settings.operator),
    data: withFoodTerms(cleanService({
      type: 'food', renter, date: row.event_date, start, end, overnight: !!(start && end && end <= start), headcount: people,
      event: lease?.event || iq.theme || line((renter.name || '') + ' 행사', 80), location: venue(row.b_space || row.space_id), billing: 'separate',
      service: { kinds: ['catering'], course: order.course, dietary: order.note,
        scope: [[order.course_name ? order.course_name + ' 코스' : '', people ? people + '명' : '', course?.dishes ? '요리 ' + course.dishes + '종' : ''].filter(Boolean).join(' · '),
          menuText(course, catalog.menuLabels, people || 0), others.length ? '추가: ' + others.join(', ') : '', '접시·그릇·수저 등 식기와 뷔페 세팅, 식사 후 철수 포함'].filter(Boolean).join('\n') },
      price: { items, vat, expected: total }
    }), terms)
  };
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
  const settings = await contractSettings(env), when = row.event_date || input.date;
  const defaults = CD.foodTerms({ date: when, kinds: extras.map(e => e.kind) }, { terms: settings.food_terms, bank: settings.bank, today: kstToday() });
  return {
    ref, type: 'food', lockedPrice, combined: !input.foodOnly, inquiryRef: row.inquiry_ref || iq.ref || '',
    ...(extras.some(e => e[e.kind].price_basis === 'budget') ? { estimate: true } : {}),
    data: withFoodTerms(cleanService({
      type: 'food', renter: { name: iq.org || row.customer || input.customer || row.name, rep: row.name, phone: row.phone || input.phone, email: row.email || input.email },
      date: row.event_date || input.date, start, end, overnight: !!(start && end && end <= start),
      headcount: input.people || servicePeople,
      event: iq.theme || input.event, location: input.location || venue(input.space || data.space),
      service: { kinds: extras.map(e => e.kind), scope, schedule: extras.map(({ kind, [kind]: v }) => hhmm(v.meal_time) ? FOOD[kind] + ' 제공 ' + hhmm(v.meal_time) : '').filter(Boolean).join('\n') },
      price: { items, vat, expected },
      billing: input.foodOnly ? 'separate' : '',
      after: terms && [terms.cancellation, terms.fee != null ? '전체 취소 수수료 ' + CD.won(terms.fee) : ''].filter(Boolean).join('\n'), change: terms?.change
    }), defaults)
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
  if (type === 'food' && /^CO-\d{4}-[A-Z0-9]{4}$/.test(ref)) return orderSource(env, ref);
  if (type === 'food' && /^Q-\d{4}-[A-Z0-9]{4}$/.test(ref)) return foodSource(env, ref);
  if (type === 'mc' && /^TR-\d{4}-[A-Z0-9]{4}$/.test(ref)) return mcSource(env, ref);
  return null;
}
