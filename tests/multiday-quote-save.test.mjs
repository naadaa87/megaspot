// Run with Node 22.13+ (node:sqlite): node --test tests/multiday-quote-save.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { onRequest } from '../functions/api/admin/[[path]].js';

const SPACE = 'megaspot-gundae-2';
function engine() {
  const ctx = vm.createContext({ window: {} });
  for (const file of ['data/holidays-kr.js', 'data/pricing-gundae.js', 'data/pricing-gundae2.js', 'pricing-engine-v3.2.js', 'multiday-quote.js'])
    vm.runInContext(readFileSync(new URL('../assets/js/' + file, import.meta.url), 'utf8'), ctx);
  const E = ctx.window.MEGASPOT_PRICE.forSpace(SPACE), MD = ctx.window.MEGASPOT_MULTIDAY;
  return (from, to, people = 250, dayPeople = {}) => {
    const r = MD.quote(E, { days: MD.dateRange(E, from, to).map(date => ({ date, start: 10, end: 19, people: dayPeople[date] })), people });
    return JSON.parse(JSON.stringify({ result: r, text: MD.text(E, r, '테스트') }));
  };
}
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const env = { ADMIN_KEY: 'test-only', DB: {
    prepare(sql) {
      const stmt = db.prepare(sql); let args = [];
      return { bind(...values) { args = values; return this; },
        async first() { return stmt.get(...args) ?? null; },
        async all() { return { results: stmt.all(...args) }; },
        async run() { return stmt.run(...args); } };
    },
    async batch(stmts) {
      db.exec('BEGIN');
      try { const out = []; for (const stmt of stmts) out.push(await stmt.run()); db.exec('COMMIT'); return out; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  } };
  async function api(path, method = 'GET', body, expectedStatus = 200) {
    const response = await onRequest({ env, params: { path: path.split('?')[0].split('/') }, request: new Request('https://megaspot.test/api/admin/' + path, {
      method, headers: { 'x-admin-key': env.ADMIN_KEY, origin: 'https://megaspot.test', 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    }) });
    const result = await response.json();
    assert.equal(response.status, expectedStatus, JSON.stringify(result));
    return result;
  }
  const holds = () => db.prepare("SELECT date, state, memo FROM calendar_blocks WHERE space_id=? ORDER BY date").all(SPACE).map(r => ({ ...r }));
  return { db, api, holds, env };
}
const body = (q, extra = {}) => ({ space_id: SPACE, customer: { name: '입주박람회 테스트', phone: '010-0000-0000', email: '' }, result: q.result, text: q.text, input: { 'md-from': q.result.from }, ...extra });

test('새 문의를 만들고 견적·달력 가예약을 함께 저장', async () => {
  const quote = engine(), { db, api, holds } = fixture();
  const q = quote('2027-02-11', '2027-02-14');
  const r = await api('multiday-quotes', 'POST', body(q));
  assert.equal(r.ok, true); assert.equal(r.created, true); assert.deepEqual(r.holds, ['2027-02-11', '2027-02-12', '2027-02-13', '2027-02-14']);
  const inquiry = db.prepare('SELECT * FROM inquiries WHERE ref=?').get(r.ref);
  assert.equal(inquiry.status, '견적 발송'); assert.equal(inquiry.event_date, '2027-02-11'); assert.equal(inquiry.headcount, 250);
  const data = JSON.parse(inquiry.data);
  assert.equal(data.multiday.to, '2027-02-14'); assert.equal(data.multiday.days.length, 4); assert.equal(data.quote_no, r.quote_no);
  assert.equal(db.prepare('SELECT total FROM quotes WHERE quote_no=?').get(r.quote_no).total, 13850000);
  assert.equal((await api('inquiries/' + r.ref)).item.effective_amount, 13850000, '문의 금액은 최신 견적 합계');
  assert.deepEqual(holds().map(h => [h.date, h.state, h.memo]), ['11', '12', '13', '14'].map(d => ['2027-02-' + d, 'hold', '연속 대관 가예약 · ' + r.ref]));
});

test('같은 문의에 다시 저장하면 이전 가예약을 새 기간으로 옮기고 견적이 하나 더 남음', async () => {
  const quote = engine(), { db, api, holds } = fixture();
  const first = await api('multiday-quotes', 'POST', body(quote('2027-02-11', '2027-02-14')));
  const again = await api('multiday-quotes', 'POST', body(quote('2027-02-15', '2027-02-17', 120), { inquiry_ref: first.ref }));
  assert.equal(again.ref, first.ref); assert.equal(again.created, false);
  assert.deepEqual(holds().map(h => h.date), ['2027-02-15', '2027-02-16', '2027-02-17']);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM quotes WHERE inquiry_ref=?').get(first.ref).n, 2);
  assert.equal(db.prepare('SELECT event_date FROM inquiries WHERE ref=?').get(first.ref).event_date, '2027-02-15');
});

test('다른 마감·가예약은 확인 없이 덮어쓰지 않고, 확인하면 그 날만 빼고 저장', async () => {
  const quote = engine(), { db, api, holds } = fixture();
  db.prepare("INSERT INTO calendar_blocks (space_id,date,state,memo) VALUES (?,?,?,?)").run(SPACE, '2027-02-13', 'full', '다른 행사');
  const blocked = await api('multiday-quotes', 'POST', body(quote('2027-02-11', '2027-02-14')), 409);
  assert.equal(blocked.code, 'DATE_BLOCKED');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM inquiries').get().n, 0, '막히면 문의를 만들지 않음');
  const forced = await api('multiday-quotes', 'POST', body(quote('2027-02-11', '2027-02-14'), { force: true }));
  assert.deepEqual(forced.skipped, ['2027-02-13']);
  assert.deepEqual(holds().map(h => [h.date, h.state]), [['2027-02-11', 'hold'], ['2027-02-12', 'hold'], ['2027-02-13', 'full'], ['2027-02-14', 'hold']]);
});

test('확정 예약과 겹치면 저장하지 않음', async () => {
  const quote = engine(), { db, api } = fixture();
  db.prepare("INSERT INTO bookings (booking_code,space_id,customer_name,phone,phone_last4,date,status,start_h,end_h,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run('BK-X', SPACE, '다른 손님', '010', '0000', '2027-02-12', 'confirmed', 18, 22, '2026-12-15');
  const r = await api('multiday-quotes', 'POST', body(quote('2027-02-11', '2027-02-14')), 409);
  assert.equal(r.code, 'DATE_HAS_BOOKING');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM calendar_blocks').get().n, 0);
});

test('문의를 삭제하거나 취소하면 연속 대관 가예약이 풀림', async () => {
  const quote = engine(), { api, holds } = fixture();
  const a = await api('multiday-quotes', 'POST', body(quote('2027-02-11', '2027-02-12')));
  await api('inquiries/' + a.ref, 'DELETE');
  assert.equal(holds().length, 0);
  const b = await api('multiday-quotes', 'POST', body(quote('2027-03-02', '2027-03-03')));
  assert.equal(holds().length, 2);
  await api('inquiries/' + b.ref, 'PATCH', { status: '취소·환불' });
  assert.equal(holds().length, 0);
});

test('잘못된 기간·금액은 거절', async () => {
  const quote = engine(), { api } = fixture();
  const q = quote('2027-02-11', '2027-02-14');
  const gap = JSON.parse(JSON.stringify(q)); gap.result.days.splice(1, 1);
  assert.equal((await api('multiday-quotes', 'POST', body(gap), 400)).ok, false);
  const bad = JSON.parse(JSON.stringify(q)); bad.result.total = -1;
  assert.equal((await api('multiday-quotes', 'POST', body(bad), 400)).ok, false);
  assert.equal((await api('multiday-quotes', 'POST', body(q, { inquiry_ref: 'MS-NONE' }), 404)).code, 'NOT_FOUND');
});

test('2단계: 연속 대관 문의를 확정하면 첫날 예약 1건이 생기고 기간 전체가 그 예약의 마감으로 바뀜', async () => {
  const quote = engine(), { db, api, holds } = fixture();
  const saved = await api('multiday-quotes', 'POST', body(quote('2027-02-11', '2027-02-14')));
  const r = await api('inquiries/' + saved.ref + '/confirm', 'POST', { amount: 13850000 });
  assert.equal(r.ok, true); assert.equal(r.date, '2027-02-11');
  const b = db.prepare('SELECT * FROM bookings WHERE booking_code=?').get(r.booking_code);
  assert.equal(b.start_h, 10); assert.equal(b.end_h, 19); assert.match(b.memo, /연속 대관 2월 11일\(목\) ~ 2월 14일\(일\) \(4일\)/);
  assert.deepEqual(holds().map(h => [h.date, h.state, h.memo]), ['11', '12', '13', '14'].map(d => ['2027-02-' + d, 'full', '예약 ' + r.booking_code]));
  // 다른 날짜로 확정하려 하면 거절
  const other = await api('multiday-quotes', 'POST', body(quote('2027-03-02', '2027-03-03')));
  assert.equal((await api('inquiries/' + other.ref + '/confirm', 'POST', { date: '2027-03-03' }, 409)).code, 'MULTIDAY_DATE');
});

test('2단계: 둘째 날 이후에 확정 예약이 있으면 확정하지 않음', async () => {
  const quote = engine(), { db, api } = fixture();
  const saved = await api('multiday-quotes', 'POST', body(quote('2027-02-11', '2027-02-14')));
  db.prepare("INSERT INTO bookings (booking_code,space_id,customer_name,phone,phone_last4,date,status,start_h,end_h,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run('BK-LATE', SPACE, '나중 손님', '010', '0000', '2027-02-13', 'confirmed', 12, 15, '2026-12-15');
  const r = await api('inquiries/' + saved.ref + '/confirm', 'POST', {}, 409);
  assert.equal(r.ok, false);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM bookings WHERE inquiry_ref=?").get(saved.ref).n, 0);
});

test('2단계: 확정한 연속 대관을 취소하면 기간 전체 마감이 풀리고, 날짜 변경은 막힘', async () => {
  const quote = engine(), { db, api, holds } = fixture();
  const saved = await api('multiday-quotes', 'POST', body(quote('2027-02-11', '2027-02-13')));
  const r = await api('inquiries/' + saved.ref + '/confirm', 'POST', { amount: 9000000 });
  assert.equal(holds().length, 3);
  const moved = await api('inquiries/' + saved.ref, 'PATCH', { edit: true, name: '입주박람회 테스트', phone: '010-0000-0000', date: '2027-02-12', start_h: 10, end_h: 19 }, 409);
  assert.equal(moved.code, 'MULTIDAY_DATE');
  await api('inquiries/' + saved.ref, 'PATCH', { status: '취소·환불' });
  assert.equal(db.prepare('SELECT status FROM bookings WHERE booking_code=?').get(r.booking_code).status, 'cancelled');
  assert.equal(holds().length, 0);
});

test('2단계: 연속 대관 예약의 둘째 날 이후에 하루 예약을 확정하려 하면 겹침으로 막고, 보증금 기준 종료일은 마지막 날', async () => {
  const quote = engine(), { db, api, env } = fixture();
  const saved = await api('multiday-quotes', 'POST', body(quote('2027-02-11', '2027-02-14')));
  const r = await api('inquiries/' + saved.ref + '/confirm', 'POST', { amount: 13850000 });
  const { bookingClashes } = await import('../functions/api/_admin_booking.js');
  assert.deepEqual(Array.from(await bookingClashes(env, SPACE, '2027-02-13', 12, 15), b => b.booking_code), [r.booking_code]);
  assert.equal((await bookingClashes(env, SPACE, '2027-02-15', 12, 15)).length, 0);
  const { eventTime, refundDate } = await import('../functions/api/_deposit_refunds.js');
  const { multidaySql } = await import('../functions/api/_multiday.js');
  const row = db.prepare(`SELECT b.*,${multidaySql('b')} AS multiday FROM bookings b WHERE booking_code=?`).get(r.booking_code);
  assert.equal(eventTime(row).end_date, '2027-02-14');
  assert.deepEqual(Array.from(eventTime(row).hours), [10, 19]);
  assert.equal(refundDate(row), '2027-02-17');
});

test('연속 대관은 마지막 날 이용이 끝나기 전에는 이용 완료로 바꿀 수 없음', async () => {
  const quote = engine(), { db, api } = fixture();
  const saved = await api('multiday-quotes', 'POST', body(quote('2027-02-11', '2027-02-14')));
  const r = await api('inquiries/' + saved.ref + '/confirm', 'POST', { amount: 13850000 });
  const realNow = Date.now;
  try {
    Date.now = () => Date.parse('2027-02-12T12:00:00+09:00');
    assert.equal((await api('bookings/' + r.booking_code, 'PATCH', { status: 'completed' }, 409)).code, 'MULTIDAY_NOT_ENDED');
    assert.equal((await api('inquiries/' + saved.ref, 'PATCH', { status: '이용 완료' }, 409)).code, 'MULTIDAY_NOT_ENDED');
    const list = await api('reservations?range=all');
    assert.equal(list.items.find(x => x.code === r.booking_code)?.multiday_to, '2027-02-14');
    Date.now = () => Date.parse('2027-02-14T19:30:00+09:00');
    await api('bookings/' + r.booking_code, 'PATCH', { status: 'completed' });
    assert.equal(db.prepare('SELECT status FROM bookings WHERE booking_code=?').get(r.booking_code).status, 'completed');
  } finally { Date.now = realNow; }
});

test('공개 예약 달력은 연속 대관을 첫날 시작부터 마지막 날 종료까지 한 구간으로 보여 줌', async () => {
  const quote = engine(), { api, env } = fixture();
  const saved = await api('multiday-quotes', 'POST', body(quote('2027-02-11', '2027-02-14')));
  await api('inquiries/' + saved.ref + '/confirm', 'POST', { amount: 13850000 });
  const { onRequestGet } = await import('../functions/api/reservation-calendar.js');
  for (const [from, to] of [['2027-02-01', '2027-02-28'], ['2027-02-13', '2027-02-20']]) {
    const res = await (await onRequestGet({ env, request: new Request(`https://megaspot.test/api/reservation-calendar?from=${from}&to=${to}`) })).json();
    assert.equal(res.ok, true);
    const mine = res.intervals.filter(x => x.space === SPACE);
    assert.equal(mine.length, 1, JSON.stringify(res.intervals));
    assert.equal(mine[0].start, '2027-02-11T10:00:00+09:00');
    assert.equal(mine[0].end, '2027-02-14T19:00:00+09:00');
    assert.ok(!JSON.stringify(res).includes(saved.ref));
  }
});

test('관리자 달력 조회: 첫날이 앞 달인 연속 대관 문의·예약도 다음 달 조회에 함께 나오고, 예약 현황에는 마지막 날이 실림', async () => {
  const quote = engine(), { api } = fixture();
  const saved = await api('multiday-quotes', 'POST', body(quote('2027-03-30', '2027-04-02')));
  const april = 'from=2027-04-01&to=2027-04-30';
  assert.deepEqual((await api('inquiries?' + april)).items.map(i => i.ref), [saved.ref]);
  assert.deepEqual((await api('inquiries?from=2027-04-03&to=2027-04-30')).items, []);
  const r = await api('inquiries/' + saved.ref + '/confirm', 'POST', { amount: 1000000 });
  const april2 = (await api('bookings?' + april)).items;
  assert.deepEqual(april2.map(b => [b.booking_code, b.date, b.multiday_to]), [[r.booking_code, '2027-03-30', '2027-04-02']]);
  assert.deepEqual((await api('bookings?from=2027-04-03&to=2027-04-30')).items, []);
  const march = (await api('reservations?from=2027-03-01&to=2027-03-31')).items.filter(x => x.kind === 'booking');
  assert.equal(march[0].multiday_to, '2027-04-02');
});

test('예약 현황: 앞서 시작해 조회 기간에 이어지는 연속 대관도 나오고, 매출 구성은 대관료·인원으로 나뉨', async () => {
  const quote = engine(), { db, api } = fixture();
  const q = quote('2027-01-30', '2027-02-02');
  const saved = await api('multiday-quotes', 'POST', body(q));
  const booked = await api('bookings', 'POST', { inquiry_ref: saved.ref, date: '2027-01-30', start_h: 10, end_h: 19, headcount: 250, amount: q.result.total });
  const code = booked.booking_code || booked.code;
  const mid = await api('reservations?from=2027-01-31&to=2027-02-06');
  assert.deepEqual(mid.items.filter(x => x.kind === 'booking').map(x => [x.code, x.date, x.multiday_to]), [[code, '2027-01-30', '2027-02-02']]);
  assert.equal((await api('reservations?from=2027-02-03&to=2027-02-06')).items.length, 0, '끝난 뒤 날짜에는 없음');
  db.prepare("INSERT INTO booking_payment_entries(booking_code,request_id,kind,amount,created_at) VALUES(?,'md','receipt',?,'2026-12-16 02:00:00')").run(code, q.result.total);
  const rev = await api('revenue?from=2027-01-01&to=2027-02-28&space=' + SPACE);
  const parts = Object.fromEntries(rev.components.filter(c => c.received).map(c => [c.id, c.received]));
  assert.deepEqual(parts, { rental: q.result.operating + q.result.baseFee + q.result.storage, people: q.result.peopleFee });
  assert.equal(rev.items[0].allocation_basis, '견적 비례 배분');
});

test('금액을 직접 고친 하루 문의를 연속 대관으로 바꾸면 문의 금액이 연속 대관 합계를 따름', async () => {
  const quote = engine(), { db, api } = fixture();
  const one = await api('inquiries', 'POST', { space_id: SPACE, name: '하루 문의 테스트', phone: '010-0000-0000', date: '2027-02-11', headcount: 10, total: 800000 });
  db.prepare("UPDATE inquiries SET data=json_set(data,'$.total',800000,'$.amount_override',json('true'),'$.amount_mode','auto') WHERE ref=?").run(one.ref);
  assert.equal((await api('inquiries/' + one.ref)).item.effective_amount, 800000);
  const q = quote('2027-02-11', '2027-02-14');
  q.result.discount = 1000000; q.result.discountReason = '기존 일별 금액 유지'; q.result.total -= 1000000;
  const r = await api('multiday-quotes', 'POST', body(q, { inquiry_ref: one.ref }));
  assert.equal(r.ref, one.ref);
  const item = (await api('inquiries/' + one.ref)).item;
  assert.equal(item.effective_amount, 12850000, '예전 하루 금액(80만 원)이 남으면 안 됨');
  assert.equal(item.data.total, 12850000); assert.equal(item.data.amount_mode, 'quote'); assert.equal(item.data.amount_note, '기존 일별 금액 유지');
});

test('연속 대관 문의는 문의 수정으로 이용일·시간을 바꾸거나 하루 요금표로 다시 계산할 수 없고, 연락처 등은 그대로 고칠 수 있음', async () => {
  const quote = engine(), { db, api, holds } = fixture();
  const r = await api('multiday-quotes', 'POST', body(quote('2027-02-11', '2027-02-14')));
  const base = { edit: true, name: '입주박람회 테스트', phone: '010-0000-0000', headcount: 250, date: '2027-02-11', start_h: 10, end_h: 19, amount_mode: 'keep' };
  const moved = await api('inquiries/' + r.ref, 'PATCH', { ...base, date: '2027-02-19', amount_mode: 'auto', total: 3580000 }, 409);
  assert.equal(moved.code, 'MULTIDAY_DATE');
  assert.equal((await api('inquiries/' + r.ref, 'PATCH', { ...base, start_h: 9 }, 409)).code, 'MULTIDAY_DATE');
  assert.equal((await api('inquiries/' + r.ref, 'PATCH', { ...base, amount_mode: 'auto', total: 3580000 }, 409)).code, 'MULTIDAY_AMOUNT');
  const row = db.prepare('SELECT event_date, data FROM inquiries WHERE ref=?').get(r.ref);
  assert.equal(row.event_date, '2027-02-11'); assert.equal(JSON.parse(row.data).total, 13850000);
  await api('inquiries/' + r.ref, 'PATCH', { ...base, phone: '010-1111-2222' });
  const after = db.prepare('SELECT phone, event_date, data FROM inquiries WHERE ref=?').get(r.ref), d = JSON.parse(after.data);
  assert.equal(after.phone, '010-1111-2222'); assert.equal(after.event_date, '2027-02-11');
  assert.equal(d.multiday.from, '2027-02-11'); assert.equal(d.start_h, 10); assert.equal(d.end_h, 19); assert.equal(d.total, 13850000);
  assert.equal(holds().length, 4);
});

test('날짜별 인원이 다른 견적은 문의 기간 정보에 날마다 인원을 남기고, 대표 인원은 가장 붐비는 날', async () => {
  const quote = engine(), { db, api } = fixture();
  const q = quote('2027-02-11', '2027-02-14', 250, { '2027-02-11': 50 });
  assert.equal(q.result.total, 12350000);
  const r = await api('multiday-quotes', 'POST', body(q));
  const inquiry = db.prepare('SELECT * FROM inquiries WHERE ref=?').get(r.ref), md = JSON.parse(inquiry.data).multiday;
  assert.equal(inquiry.headcount, 250); assert.equal(md.total, 12350000); assert.equal(md.tier, '날짜별 구간');
  assert.deepEqual(md.days.map(x => x.people), [50, 250, 250, 250]);
  // 모든 날이 같으면 예전처럼 날짜별 인원을 남기지 않음
  const r2 = await api('multiday-quotes', 'POST', body(quote('2027-03-11', '2027-03-12')));
  const md2 = JSON.parse(db.prepare('SELECT data FROM inquiries WHERE ref=?').get(r2.ref).data).multiday;
  assert.equal(md2.tier, '201–300명'); assert.equal(md2.days[0].people, undefined);
});
