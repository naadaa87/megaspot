// 연속 대관(박람회·전시) 견적 저장 — 관리자 전용 (2026-12-15, 1단계)
// - 견적 1건을 quotes 에 저장하고, 문의(새로 만들거나 기존 문의)에 연결합니다. 문의 금액은 최신 견적 합계를 따릅니다.
// - 이용 기간의 모든 날짜를 달력 가예약(calendar_blocks state=hold)으로 막습니다. 메모는 '연속 대관 가예약 · 문의번호'.
// - DB 구조는 바꾸지 않습니다. 날짜 목록은 inquiries.data.multiday 와 quotes.data 에 JSON 으로 둡니다.
// - 예약 확정·결제·보증금·안내는 아직 하루 단위 흐름(첫날 기준)을 그대로 씁니다.
import { json, err, readJson, str, isDate, now, uniqueRef, log, spaceOk } from './_lib.js';
import { batch, bookingClashes } from './_admin_booking.js';

const MAX_DAYS = 14;
const CLOSED = ['삭제됨', '대기 취소', '취소·환불', '이용 완료'];
export const HOLD_PREFIX = '연속 대관 가예약 · ';
const hh = h => (h >= 24 ? '다음 날 ' : '') + String(h % 24).padStart(2, '0') + ':00';
const nextDate = d => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
const int = v => (typeof v === 'number' && Number.isSafeInteger(v) ? v : null);

// 날짜·시간·금액 검증. 성공하면 정리한 값을, 실패하면 { error } 를 돌려줍니다.
export function cleanMultiday(d) {
  const days = Array.isArray(d?.days) ? d.days : [];
  if (days.length < 2 || days.length > MAX_DAYS) return { error: '연속 대관은 2–' + MAX_DAYS + '일만 저장할 수 있습니다.' };
  const clean = [];
  for (let i = 0; i < days.length; i++) {
    const date = str(days[i]?.date, 10), start = int(days[i]?.start), end = int(days[i]?.end), fee = int(days[i]?.fee);
    if (!isDate(date)) return { error: (i + 1) + '일째 날짜를 확인해 주세요.' };
    if (i && date !== nextDate(clean[i - 1].date)) return { error: '날짜는 하루씩 이어져야 합니다.' };
    if (start == null || end == null || start < 0 || start > 23 || end <= start || end > 47) return { error: date + ' 운영 시간을 확인해 주세요.' };
    const people = int(days[i]?.people);
    clean.push({ date, start, end, fee: fee != null && fee >= 0 ? fee : null, col: str(days[i]?.colLabel, 40), people: people != null && people >= 1 ? people : null });
  }
  const total = int(d.total), people = int(d.people), deposit = int(d.deposit);
  if (total == null || total < 0) return { error: '견적 합계를 확인해 주세요.' };
  if (people == null || people < 1) return { error: '인원을 확인해 주세요.' };
  return { days: clean, total, people, deposit: deposit != null && deposit >= 0 ? deposit : null, from: clean[0].date, to: clean[clean.length - 1].date };
}

export { multidayOf, multidayLabel } from './_multiday.js';

// 연속 대관 예약 확정: 가예약을 풀고 모든 날짜를 그 예약의 마감(memo '예약 코드')으로 바꿉니다.
// 예약 취소 때 기존 코드가 memo '예약 코드' 인 칸을 모두 지우므로 해제는 따로 할 필요가 없습니다.
export function multidayConfirmStatements(env, space_id, ref, code, m) {
  const out = [env.DB.prepare("DELETE FROM calendar_blocks WHERE space_id = ? AND state = 'hold' AND memo = ? AND EXISTS(SELECT 1 FROM bookings WHERE booking_code = ?)").bind(space_id, HOLD_PREFIX + ref, code)];
  for (const day of m.days) out.push(env.DB.prepare("INSERT INTO calendar_blocks (space_id, date, state, memo) SELECT ?,?,'full',? WHERE EXISTS(SELECT 1 FROM bookings WHERE booking_code = ?) ON CONFLICT(space_id, date) DO NOTHING").bind(space_id, day.date, '예약 ' + code, code));
  return out;
}

// 문의가 삭제·취소되면 그 문의의 연속 대관 가예약을 풉니다. statementOnly 면 batch 에 넣을 문장만 돌려줍니다.
export function releaseMultidayHolds(env, ref, statementOnly) {
  const stmt = env.DB.prepare("DELETE FROM calendar_blocks WHERE state = 'hold' AND memo = ?").bind(HOLD_PREFIX + ref);
  return statementOnly ? stmt : stmt.run();
}

export async function multidayQuotesAdmin({ request, env, path, method }) {
  if (path !== 'multiday-quotes' || method !== 'POST') return null;
  const d = await readJson(request, 128 * 1024);
  const m = cleanMultiday(d.result);
  if (m.error) return err(m.error);
  const space_id = spaceOk(d.space_id);
  const name = str(d.customer?.name, 80), phone = str(d.customer?.phone, 30).replace(/[^0-9-+]/g, ''), email = str(d.customer?.email, 120);
  const ref0 = str(d.inquiry_ref, 20).toUpperCase();
  const inquiry = ref0 ? await env.DB.prepare('SELECT * FROM inquiries WHERE ref = ?').bind(ref0).first() : null;
  if (ref0 && !inquiry) return err('연결할 문의번호를 찾을 수 없습니다.', 404, 'NOT_FOUND');
  if (inquiry && CLOSED.includes(inquiry.status)) return err('삭제·취소·완료된 문의에는 연속 대관 견적을 저장할 수 없습니다.', 409, 'INQUIRY_CLOSED');
  if (inquiry && inquiry.space_id !== space_id) return err('문의의 공간과 견적의 공간이 다릅니다. 공간을 확인해 주세요.', 409, 'SPACE_MISMATCH');
  if (!inquiry && !name) return err('고객 이름을 적어 주세요.');
  if (inquiry) {
    const booked = await env.DB.prepare("SELECT 1 FROM bookings WHERE inquiry_ref = ? AND status <> 'cancelled' LIMIT 1").bind(inquiry.ref).first();
    if (booked) return err('이미 예약이 확정된 문의입니다. 연속 대관 견적은 확정 전 문의에만 저장할 수 있습니다.', 409, 'INQUIRY_BOOKED');
  }
  const ref = inquiry ? inquiry.ref : await uniqueRef(env, 'inquiries', 'ref', 'MS');
  const memo = HOLD_PREFIX + ref;

  // 확정 예약과 시간이 겹치는 날은 저장하지 않습니다.
  const clashes = [];
  for (const day of m.days) for (const b of await bookingClashes(env, space_id, day.date, day.start, day.end)) clashes.push({ date: day.date, booking_code: b.booking_code, customer_name: b.customer_name });
  if (clashes.length) return json({ ok: false, code: 'DATE_HAS_BOOKING', error: '확정 예약과 겹치는 날짜가 있습니다: ' + [...new Set(clashes.map(c => c.date))].join(', '), bookings: clashes }, 409);
  // 다른 마감·가예약이 있는 날은 덮어쓰지 않고, 확인을 받은 뒤(force)에만 그 날을 빼고 저장합니다.
  const dates = m.days.map(x => x.date);
  const { results: blocks } = await env.DB.prepare(`SELECT date, state, memo FROM calendar_blocks WHERE space_id = ? AND date IN (${dates.map(() => '?').join(',')})`).bind(space_id, ...dates).all();
  const taken = (blocks || []).filter(b => (b.memo || '') !== memo);
  if (taken.length && d.force !== true) return json({ ok: false, code: 'DATE_BLOCKED', error: '이미 마감·가예약된 날짜가 있습니다: ' + taken.map(b => b.date + (b.memo ? ' (' + b.memo + ')' : '')).join(', '), blocks: taken }, 409);
  const free = dates.filter(x => !taken.some(b => b.date === x));

  const stamp = now(), quote_no = await uniqueRef(env, 'quotes', 'quote_no', 'Q');
  const first = m.days[0], text = str(d.text, 4000);
  // 날짜별 인원 구간이 다르면 날마다 인원을 남깁니다(설치일처럼 인원이 적은 날, 2026-12-18).
  const mixed = d.result?.peopleMixed === true && m.days.every(x => x.people);
  const multiday = { quote_no, from: m.from, to: m.to, days: m.days.map(x => ({ date: x.date, start: x.start, end: x.end, ...(mixed ? { people: x.people } : {}) })), people: m.people, total: m.total, tier: mixed ? '날짜별 구간' : str(d.result?.peopleTier?.label, 40) };
  const quoteData = { multiday: true, input: d.input && typeof d.input === 'object' ? d.input : {}, result: d.result, text, phone, email, deposit: m.deposit, holds: free };
  const serialized = JSON.stringify(quoteData);
  if (serialized.length > 100000) return err('견적 내용이 너무 깁니다.');
  const fields = { date: first.date, start_h: first.start, end_h: first.end, t_start: hh(first.start).replace('다음 날 ', ''), t_end: hh(first.end).replace('다음 날 ', ''), slot: 'custom', headcount: m.people,
    multiday, estimate: text, estimate_admin: true, estimate_quote_no: quote_no, quote_no, pkg: '',
    // 하루 견적 저장과 같이 문의 금액을 이 견적 합계로 맞춥니다. 전에 금액을 직접 고친 문의도 연속 대관 합계를 따릅니다.
    total: m.total, amount_override: true, amount_mode: 'quote', amount_note: str(d.result?.discountReason, 200), price_adjustment: null };
  const statements = [];
  if (inquiry) {
    let data = {}; try { data = JSON.parse(inquiry.data || '{}'); } catch {}
    const status = ['문의 접수', '조건 확인'].includes(inquiry.status) ? '견적 발송' : inquiry.status;
    statements.push(env.DB.prepare('UPDATE inquiries SET status = ?, event_date = ?, headcount = ?, data = ?, updated_at = ? WHERE ref = ?')
      .bind(status, first.date, m.people, JSON.stringify({ ...data, ...fields }), stamp, ref));
  } else {
    const data = { inquiry_type: 'event', space_id, channel: 'other', channel_note: '연속 대관 견적', purpose: str(d.purpose, 40), name, phone, email, org: '', message: '', source: 'admin',
      regular: false, options: {}, total: null, amount_mode: '', ...fields,
      summary: '연속 대관 ' + m.from + ' – ' + m.to + ' (' + m.days.length + '일) · ' + m.people + '명' };
    statements.push(env.DB.prepare('INSERT INTO inquiries (ref, space_id, status, name, phone, email, event_date, headcount, data, memo, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .bind(ref, space_id, '견적 발송', name, phone, email, first.date, m.people, JSON.stringify(data), '', stamp));
  }
  statements.push(env.DB.prepare('INSERT INTO quotes (quote_no, inquiry_ref, customer, event_date, total, data, created_at) VALUES (?,?,?,?,?,?,?)')
    .bind(quote_no, ref, name || inquiry?.name || '', first.date, m.total, serialized, stamp));
  // 이 문의의 이전 가예약을 지우고 새 기간으로 다시 겁니다.
  statements.push(env.DB.prepare("DELETE FROM calendar_blocks WHERE space_id = ? AND memo = ? AND state = 'hold'").bind(space_id, memo));
  for (const date of free) statements.push(env.DB.prepare("INSERT INTO calendar_blocks (space_id, date, state, memo) VALUES (?,?,'hold',?) ON CONFLICT(space_id, date) DO NOTHING").bind(space_id, date, memo));
  await batch(env, statements);
  await log(env, 'quote.multiday_saved', ref, 'admin', { quote_no, total: m.total, from: m.from, to: m.to, days: m.days.length, holds: free.length, created: !inquiry });
  return json({ ok: true, ref, quote_no, created: !inquiry, holds: free, skipped: taken.map(b => b.date) });
}
