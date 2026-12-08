import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers/admin-fixture.mjs';
import { kstToday, now } from '../functions/api/_lib.js';
import { refundDate } from '../functions/api/_deposit_refunds.js';

const listPath = 'payout-tasks';
const receptionKey = 'reception:MS-TEST';
const receptionPath = listPath + '/' + encodeURIComponent(receptionKey);
const basePlan = { action: 'configure', vendor: '케이터링 공급사', amount: 800001,
  operator: '운영팀', confirmed: true };

function food(f, kind, details) {
  f.db.prepare(`UPDATE inquiries SET data=json_set(data,?,json(?)) WHERE ref='MS-TEST'`)
    .run('$.' + kind, JSON.stringify({ status: 'confirmed', ...details }));
}
function bill(body, detail, requestId = crypto.randomUUID()) {
  return { ...body, revision: detail.revision, token: detail.token, request_id: requestId };
}
function payment(phase, amount) {
  return { action: 'record', phase, amount, paid_on: kstToday(), operator: '운영팀', confirmed: true };
}
async function plan(f, overrides = {}, path = receptionPath) {
  const { item } = await f.api(path);
  return (await f.api(path, 'POST', bill({ ...basePlan, ...overrides }, item))).item;
}

test('confirmed catering, buffet and cocktail appear separately; unapplied legacy totals stay unclassified', async () => {
  const f = fixture({ booking: true, date: kstToday(-1) });
  food(f, 'reception', { total: 1200000, summary: '테이블 케이터링' });
  food(f, 'catering', { total: 1500000 });
  food(f, 'cocktail', { total: 2000000 });
  f.db.prepare('INSERT INTO catering_orders (ref,inquiry_ref,booking_code,space_id,event_date,customer,status,total,data,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run('CO-TEST', 'MS-TEST', 'BK-TEST', 'megaspot-gundae', kstToday(-1), '검증 고객', 'confirmed', 1500000, '{}', now());
  const data = await f.api(listPath + '?booking=BK-TEST');
  assert.equal(data.total, 3);
  const byKind = Object.fromEntries(data.items.map(item => [item.kind, item]));
  assert.equal(byKind.reception.reason, '기존 지급 내역 확인 필요');
  assert.equal(byKind.catering.key, 'catering:CO-TEST');
  assert.equal(byKind.cocktail.reason, '지급 조건 미정');
  for (const item of data.items) {
    assert.equal(item.amount, null);
    assert.equal(item.lane, 'review');
  }

  const buffet = await plan(f, { vendor: '출장뷔페 공급사', amount: 1500000 }, listPath + '/catering:CO-TEST');
  assert.equal(buffet.lane, 'payable');
  assert.equal(buffet.stages[0].eligible, kstToday(-1));
  assert.equal(buffet.stages[0].due, '');
  assert.equal((await f.api(listPath + '?status=overdue')).total, 0);
});

test('new catering confirmation sets the advance payment date on the actual confirmation day', async () => {
  const f = fixture({ booking: true, date: kstToday(7) });
  f.db.prepare("UPDATE inquiries SET created_at=? WHERE ref='MS-TEST'").run('2026-11-20');
  const reception = { course: 'light', format: 'table', people: 50, status: 'confirmed' };
  await f.api('inquiries/MS-TEST', 'PATCH', { reception });
  const original = (await f.api(receptionPath)).item;
  assert.equal(original.confirmation, kstToday());
  await f.api('inquiries/MS-TEST', 'PATCH', { reception: { ...reception, note: '추가 확인' } });
  const item = await plan(f);
  assert.equal(item.stages[0].eligible, original.confirmation);
  assert.equal(item.stages[1].eligible, kstToday(7));
});

test('supplier payment rounds the 50% split, applies partials, and never records the same transfer twice', async () => {
  const f = fixture({ booking: true, date: kstToday(2) });
  food(f, 'reception', { total: 1200000 });
  const initial = await plan(f, { advance_due: kstToday(-1) });
  assert.deepEqual(initial.stages.map(stage => [stage.phase, stage.amount]), [['advance',400001],['balance',400000]]);
  assert.equal(initial.lane, 'overdue');
  assert.equal(initial.stages[1].lane, 'upcoming');
  const submitted = bill(payment('advance', 100000), initial);
  const first = await f.api(receptionPath, 'POST', submitted);
  const duplicate = await f.api(receptionPath, 'POST', submitted);
  assert.equal(duplicate.duplicate, true);
  assert.equal(first.item.stages[0].remaining, 300001);
  assert.equal(duplicate.item.history.length, 1);
  await f.api(receptionPath, 'POST', bill(payment('advance', 100000), initial), 409);
  const prepaid = (await f.api(receptionPath, 'POST', bill(payment('advance', 300001), duplicate.item))).item;
  assert.equal(prepaid.stages[0].lane, 'completed');
  assert.equal(prepaid.lane, 'upcoming');
  assert.equal(prepaid.status_label, '예약금 지급 완료 · 잔금 대기');
  // The feature records actual transfers even when the operator sent one early.
  const done = (await f.api(receptionPath, 'POST', bill(payment('balance', 400000), prepaid))).item;
  assert.equal(done.lane, 'completed');
  assert.equal(done.status_label, '지급 완료');
  assert.equal(done.remaining, 0);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM ledger_entries').get().n, 0);

  const corrected = (await f.api(receptionPath, 'POST', bill({
    action: 'void', payment: done.history.at(-1).id, operator: '운영팀', note: '중복 입력 정정',
  }, done))).item;
  assert.equal(corrected.stages[1].remaining, 400000);
  assert.equal(corrected.history.at(-1).correction.reason, '중복 입력 정정');
});

test('a full reception transfer pre-fills only the unpaid amount and closes both stages with one record', async t => {
  const f = fixture({ booking: true, date: kstToday(2) });
  t.after(() => f.db.close());
  food(f, 'reception', { total: 3630000 });
  const initial = await plan(f, { amount: 3630000 });
  assert.deepEqual(initial.record_stages.map(stage => [stage.phase, stage.remaining]), [
    ['advance', 1815000], ['balance', 1815000], ['full', 3630000],
  ]);
  assert.equal(initial.record_stages.at(-1).label, '전체 금액');

  const partlyPaid = (await f.api(receptionPath, 'POST', bill(payment('advance', 315000), initial))).item;
  assert.equal(partlyPaid.record_stages.at(-1).remaining, 3315000);
  const tooMuch = bill(payment('full', 3630000), partlyPaid);
  assert.match((await f.api(receptionPath, 'POST', tooMuch, 400)).error, /초과 지급/);

  const transfer = bill(payment('full', 3315000), partlyPaid);
  const done = (await f.api(receptionPath, 'POST', transfer)).item;
  assert.deepEqual(done.stages.map(stage => stage.remaining), [0, 0]);
  assert.equal(done.remaining, 0);
  assert.equal(done.paid, 3630000);
  assert.equal(done.lane, 'completed');
  assert.equal(done.history.length, 2);
  assert.deepEqual(done.history.at(-1).allocation, { advance: 1500000, balance: 1815000 });
  assert.equal((await f.api(receptionPath, 'POST', transfer)).duplicate, true);

  const corrected = (await f.api(receptionPath, 'POST', bill({
    action: 'void', payment: done.history.at(-1).id, operator: '운영팀', note: '이체 내역 정정',
  }, done))).item;
  assert.equal(corrected.paid, 315000);
  assert.deepEqual(corrected.stages.map(stage => stage.remaining), [1500000, 1815000]);
  assert.equal(corrected.record_stages.at(-1).remaining, 3315000);
});

test('reception balance uses the unpaid total after an off-plan deposit', async t => {
  for (const [advance, remaining] of [[600000, 560500], [500000, 660500]]) {
    const f = fixture({ booking: true, date: kstToday(2) });
    t.after(() => f.db.close());
    food(f, 'reception', { total: 1375000 });
    const initial = await plan(f, { amount: 1160500 });
    const paid = (await f.api(receptionPath, 'POST', bill(payment('advance', advance), initial))).item;

    assert.equal(paid.can_record, true);
    assert.equal(paid.remaining, remaining);
    assert.equal(paid.record_stages.find(stage => stage.phase === 'balance').remaining, remaining);
    assert.equal(paid.stages[1].request_amount, remaining);
    assert.equal(paid.reason, '');
    assert.equal(paid.history[0].amount, advance);
    const over = bill(payment('balance', remaining + 1), paid);
    assert.match((await f.api(receptionPath, 'POST', over, 400)).error, /초과 지급/);

    const done = (await f.api(receptionPath, 'POST', bill(payment('balance', remaining), paid))).item;
    assert.equal(done.lane, 'completed');
    assert.equal(done.paid, initial.amount);
    assert.equal(done.remaining, 0);
    assert.deepEqual(done.stages.map(stage => stage.remaining), [0, 0]);
  }
});

test('revisions protect real payouts while preserving history on reschedule, cancellation or removal', async () => {
  const f = fixture({ booking: true, date: kstToday() });
  food(f, 'reception', { people: 30, total: 1000000 });
  const initial = await plan(f);
  const recorded = (await f.api(receptionPath, 'POST', bill(payment('advance', 400001), initial))).item;
  f.db.prepare("UPDATE bookings SET date=? WHERE booking_code='BK-TEST'").run(kstToday(3));
  await f.api(receptionPath, 'POST', bill(payment('balance', 100000), recorded), 409);
  const rescheduled = await f.api(receptionPath);
  assert.equal(rescheduled.item.lane, 'review');
  assert.equal(rescheduled.item.paid, 400001);
  const reconfirmed = await plan(f, { amount: 1000000 });
  assert.equal(reconfirmed.stages[0].amount, 400001);
  assert.equal(reconfirmed.stages[1].eligible, kstToday(3));

  food(f, 'reception', { removed: true, status: 'cancelled' });
  let changed = await f.api(receptionPath);
  assert.equal(changed.item.reason, '취소 후 업체 정산 확인 필요');
  const cancelled = await plan(f, { amount: 400001, note: '예약금만 정산' });
  assert.equal(cancelled.lane, 'completed');
  assert.equal(cancelled.history.length, 1);
  f.db.prepare("UPDATE inquiries SET data=json_remove(data,'$.reception') WHERE ref='MS-TEST'").run();
  changed = await f.api(receptionPath);
  assert.equal(changed.item.history.length, 1);
  assert.equal(changed.item.lane, 'review');
});

test('customer price edits keep saved supplier terms and still require review when the order changes', async t => {
  for (const legacy of [false, true]) {
    const f = fixture({ booking: true, date: kstToday(4) });
    t.after(() => f.db.close());
    food(f, 'reception', { total: 1200000, people: 30, unit_price: 40000 });
    const initial = await plan(f);
    if (legacy) {
      f.db.prepare("UPDATE vendor_payout_events SET payload=json_remove(payload,'$.agreement_token') WHERE source_key=? AND action='configure'").run(receptionKey);
    }
    const prepaid = (await f.api(receptionPath, 'POST', bill(payment('advance', 400001), initial))).item;
    f.db.prepare("UPDATE inquiries SET data=json_set(data,'$.reception.total',1050000) WHERE ref='MS-TEST'").run();
    if (!legacy) f.db.prepare("UPDATE inquiries SET data=json_set(data,'$.reception.unit_price',35000) WHERE ref='MS-TEST'").run();
    const { item } = await f.api(receptionPath);
    assert.equal(item.customer_total, 1050000);
    assert.equal(item.amount, initial.amount);
    assert.equal(item.revision, prepaid.revision);
    assert.equal(item.needs_recheck, undefined);
    assert.equal(item.record_stages.find(stage => stage.phase === 'balance').remaining, 400000);
    const recorded = (await f.api(receptionPath, 'POST', bill(payment('balance', 100000), item))).item;
    assert.equal(recorded.paid, 500001);

    f.db.prepare("UPDATE inquiries SET data=json_set(data,'$.reception.people',35) WHERE ref='MS-TEST'").run();
    const changed = (await f.api(receptionPath)).item;
    assert.equal(changed.needs_recheck, true);
    assert.equal(changed.can_record, false);
    assert.equal(changed.paid, recorded.paid);
  }
});

test('confirmed direct buffet shows up on its reservation and records only the actual supplier amount', async () => {
  const f = fixture({ booking: true, date: kstToday() });
  f.db.prepare("UPDATE bookings SET inquiry_ref=NULL WHERE booking_code='BK-TEST'").run();
  f.db.prepare('INSERT INTO catering_orders (ref,booking_code,space_id,event_date,customer,status,total,data,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run('CO-DIRECT', 'BK-TEST', 'megaspot-gundae', kstToday(), '검증 예약', 'confirmed', 1500000, '{}', now());
  const detail = await plan(f, { amount: 300000 }, listPath + '/catering:CO-DIRECT');
  await f.api(listPath + '/catering:CO-DIRECT', 'POST', bill(payment('full', 310000), detail), 400);
  const row = (await f.api(listPath + '?booking=BK-TEST')).items.find(item => item.kind === 'catering');
  assert.equal(row.amount, 300000);
  assert.equal(row.lane, 'today');
});

test('deposit work uses existing refund due date, completion, and masks account data entirely', async () => {
  const date = kstToday(-15);
  const f = fixture({ booking: true, date });
  f.db.prepare("INSERT INTO inquiry_checks (ref,checks,updated_at) VALUES ('MS-TEST',?,?)")
    .run(JSON.stringify({ guarantee_paid: true }), now());
  const data = await f.api(listPath + '?kind=refund');
  assert.equal(data.total, 1);
  const due = data.items[0];
  assert.equal(due.lane, 'overdue');
  assert.equal(due.reason, '계좌 등록 요청 필요');
  assert.equal(due.amount, 150000);
  assert.equal(due.due, refundDate({ date, start_h: 10, end_h: 17 }));
  for (const key of ['phone','account','account_mask','bank','deduction_reason']) assert.ok(!(key in due));
  f.db.prepare("UPDATE inquiry_checks SET checks=json_set(checks,'$.guarantee_returned',1) WHERE ref='MS-TEST'").run();
  assert.equal((await f.api(listPath + '?kind=refund')).total, 0);
  const completed = (await f.api(listPath + '?kind=refund&status=completed')).items[0];
  assert.equal(completed.reason, '기존 반환 완료 기록');
  assert.equal(completed.status_label, '환급 완료');
});

test('simultaneous records against the same balance only save one transfer', async () => {
  const f = fixture({ booking: true, date: kstToday() });
  food(f, 'reception', {});
  const current = await plan(f);
  const requests = [100000, 200000].map(amount => new Request('https://local.test/api/admin/' + receptionPath, {
    method: 'POST', headers: { 'x-admin-key': f.env.ADMIN_KEY, origin: 'https://local.test', 'content-type': 'application/json' },
    body: JSON.stringify(bill(payment('advance', amount), current)),
  }));
  const responses = await Promise.all(requests.map(f.handle));
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  assert.equal((await f.api(receptionPath)).item.history.length, 1);
});

test('account profiles are private, use revision checks and match the vendor on the pending payout', async () => {
  const f = fixture({ booking: true, date: kstToday() });
  food(f, 'reception', {});
  const accountsPath = listPath + '/accounts';
  const original = await f.api(accountsPath);
  const first = { vendor: '검증 케이터링', bank: '검증은행', number: '000-000-0000', type: '법인계좌' };
  const second = { ...first, vendor: '검증 출장뷔페' };
  const put = (kind, account, version, status = 200) => f.api(accountsPath, 'PUT', { kind, account, version }, status);
  const saved = await put('reception', first, original.version);
  await put('catering', second, original.version, 409);
  const updated = await put('catering', second, saved.version);
  assert.deepEqual(updated.accounts, { catering: second, reception: first });
  assert.equal((await f.handle(new Request('https://local.test/api/admin/' + accountsPath))).status, 401);
  assert.equal((await f.api(receptionPath)).item.suggested_vendor, first.vendor);
  assert.equal((await plan(f, { vendor: '다른 케이터링' })).payout_account, undefined);
  assert.deepEqual((await plan(f, { vendor: '주식회사 검증 케이터링' })).payout_account, first);
  assert.equal((await f.api(listPath)).items[0].payout_account, undefined);
});

test('shows saved food sales and separate editable supplier defaults for buffet, reception and cocktails', async t => {
  const f = fixture({ booking: true, date: kstToday(1) });
  t.after(() => f.db.close());
  const buffetDetails = { course: 'classic', people: 60, bill_people: 60, bbq: '', beer: 2, soju: 0, fee: 250000, total: 3333000 };
  f.db.prepare('INSERT INTO catering_orders (ref,inquiry_ref,booking_code,space_id,event_date,customer,status,total,data,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run('CO-TEST', 'MS-TEST', 'BK-TEST', 'megaspot-gundae', kstToday(1), '검증 고객', 'confirmed', 3300000, JSON.stringify(buffetDetails), now());
  food(f, 'reception', { course: 'light', format: 'table', people: 50, total: 1300000 });
  food(f, 'cocktail', { cups: 100, total: '1500000', bartender_fee: 200000 });

  const result = await f.api(listPath + '?booking=BK-TEST');
  assert.deepEqual(result.service_totals, {
    catering: { amount: 3300000, priced: 1, missing: 0 },
    reception: { amount: 1300000, priced: 1, missing: 0 },
    cocktail: { amount: 1500000, priced: 1, missing: 0 },
  });
  const { readFoodPricing } = await import('../functions/api/_food_pricing.js');
  const buffetRates = new Map((await readFoodPricing(f.env, 'catering')).rows.map(row => [row.id, row.vendor_supply]));
  const buffetSupply = buffetRates.get('course.classic') * 60 + buffetRates.get('beer') * 2 + buffetRates.get('delivery');
  const byKind = Object.fromEntries(result.items.map(item => [item.kind, item]));
  assert.equal(byKind.catering.suggested_amount, buffetSupply + Math.round(buffetSupply / 10));
  assert.equal(byKind.reception.suggested_amount, 1320000);
  assert.equal(byKind.cocktail.suggested_amount, 880000);
  for (const item of result.items) {
    assert.equal(item.amount, null);
    assert.equal(item.can_record, false);
    const detail = (await f.api(listPath + '/' + encodeURIComponent(item.key))).item;
    assert.equal(detail.customer_total, item.customer_total);
    assert.equal(detail.suggested_amount, item.suggested_amount);
  }
  assert.deepEqual((await f.api(listPath + '?kind=catering')).service_totals, { catering: result.service_totals.catering });
  const agreed = await plan(f, { amount: 1110000 });
  assert.equal(agreed.amount, 1110000);
  assert.equal(agreed.suggested_amount, null);
  assert.equal(agreed.remaining, 1110000);
  assert.equal(agreed.customer_total, 1300000);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM vendor_payout_events').get().n, 1);
});

test('does not substitute customer sales or partial costs for an unknown supplier amount', async t => {
  const f = fixture({ booking: true });
  t.after(() => f.db.close());
  food(f, 'catering', { course: 'classic', people: 60, fee: 300000, soju: 5, total: 3180000 });
  food(f, 'reception', { course: 'cf-manual', format: 'table', people: 60, fee: 300000 });
  const result = await f.api(listPath);
  assert.deepEqual(result.service_totals, {
    catering: { amount: 3180000, priced: 1, missing: 0 },
    reception: { amount: 0, priced: 0, missing: 1 },
  });
  assert.ok(result.items.every(item => item.suggested_amount === null && item.amount === null && !item.can_record));
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM vendor_payout_events').get().n, 0);
});

test('current reception estimates include setup bands and above-300 increments without repricing sales', async t => {
  const f = fixture({ booking: true });
  t.after(() => f.db.close());
  food(f, 'reception', { course: 'cf-classic', format: 'table', people: 351, total: 12000000 });
  const { item } = await f.api(receptionPath);
  const { readFoodPricing } = await import('../functions/api/_food_pricing.js');
  const rates = new Map((await readFoodPricing(f.env, 'reception')).rows.map(row => [row.id, row.vendor_supply]));
  const supply = rates.get('course.cf-classic') * 351 + rates.get('fee.cf-table.300') + 2 * rates.get('fee.cf-table.step50');
  assert.equal(item.customer_total, 12000000);
  assert.equal(item.suggested_amount, supply + Math.round(supply / 10));
});
