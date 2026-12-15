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
  return (from, to, people = 250) => {
    const r = MD.quote(E, { days: MD.dateRange(E, from, to).map(date => ({ date, start: 10, end: 19 })), people });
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
  return { db, api, holds };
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
  assert.equal(db.prepare('SELECT total FROM quotes WHERE quote_no=?').get(r.quote_no).total, 12960000);
  assert.equal((await api('inquiries/' + r.ref)).item.effective_amount, 12960000, '문의 금액은 최신 견적 합계');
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
