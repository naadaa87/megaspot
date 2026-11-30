import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY, fixture } from './helpers/admin-fixture.mjs';
import { kstToday } from '../functions/api/_lib.js';
import S from '../assets/js/settlement.js';

const pending = 'inquiries/MS-TEST/settlement';
const booked = 'bookings/BK-REVIEW/settlement';
const reviewCode = 'RECEIPT_DUPLICATE_REVIEW';
const paidOn = kstToday();
const note = S.manualPaymentNote(paidOn, '계좌이체', '예약금', 'bank_corporate');
const history = `ledger/entries?from=${paidOn}&to=${paidOn}&kind=receipt`;

function setup(t) {
  const f = fixture();
  t.after(() => f.db.close());
  f.db.prepare(`INSERT INTO bookings(booking_code,space_id,customer_name,phone,phone_last4,date,headcount,status,amount,start_h,end_h,created_at)
    VALUES('BK-REVIEW','megaspot-gundae',?,'+82 10-1234-5678','5678',?,30,'confirmed',550000,10,17,?)`).run(f.data.name, DAY, paidOn);
  return f;
}

async function writeBody(f, route, changes = {}) {
  return {
    kind: 'receipt', amount: 200000, note,
    expected_revision: (await f.api(route)).settlement.revision,
    request_id: crypto.randomUUID(), ...changes,
  };
}

async function save(f, route, changes = {}) {
  return f.api(route, 'POST', await writeBody(f, route, changes));
}

async function checkWarning(f, route, body, owner, expectedStatus = 409) {
  const warning = await f.api(route, 'POST', body, expectedStatus);
  assert.equal(warning.code, reviewCode);
  assert.equal(warning.candidates.length, 1);
  const [candidate] = warning.candidates;
  assert.equal(candidate.target_ref, owner);
  assert.equal(candidate.paid_on, paidOn);
  assert.doesNotMatch(JSON.stringify(candidate), /1234-5678|"phone"|"note"/);
  assert.ok(warning.duplicate_confirmation);
  return warning;
}

const entries = f => f.db.prepare('SELECT id,booking_code,request_id,kind,amount,note FROM booking_payment_entries ORDER BY id').all();

for (const [source, target, owner] of [[pending, booked, 'MS-TEST'], [booked, pending, 'BK-REVIEW']]) {
  test(`an existing ${owner} receipt is shown before saving to the other owner`, async t => {
    const f = setup(t);
    const monthDay = paidOn.slice(5).split('-').map(Number).join('/');
    await save(f, source, source === pending ? { note: `${monthDay} 20만원 입금(블랭크 이체)` } : {});
    const before = entries(f), body = await writeBody(f, target);
    const warning = await checkWarning(f, target, body, owner);
    assert.equal(warning.candidates[0].amount, 200000);
    assert.equal(warning.candidates[0].date_estimated, source === pending);
    assert.deepEqual(entries(f), before, 'showing a warning creates no transaction');
    await checkWarning(f, target, { ...body, duplicate_confirmation: 'forged' }, owner);
    await checkWarning(f, target, { ...body, duplicate_confirmation: warning.duplicate_confirmation, request_id: crypto.randomUUID() }, owner);
    const confirmed = { ...body, duplicate_confirmation: warning.duplicate_confirmation };
    await f.api(target, 'POST', confirmed);
    const replay = await f.api(target, 'POST', body);
    assert.equal(replay.duplicate, true, 'successful idempotent retry takes precedence over candidate lookup');
    const after = entries(f);
    assert.deepEqual(after[0], before[0]);
    assert.equal(after.length, 2);
    assert.equal(after[1].amount, 200000);
    assert.equal((await f.api(history)).entries.length, 2);
    const audit = f.db.prepare("SELECT detail FROM event_log WHERE kind IN ('booking.payment.receipt','inquiry.payment.receipt') ORDER BY id DESC LIMIT 1").get();
    assert.equal(JSON.parse(audit.detail).separate_receipt_confirmed, true);
  });
}

test('the ledger uses the same duplicate check and preserves the new receipt metadata on approval', async t => {
  const f = setup(t);
  await save(f, pending);
  const path = 'ledger/BK-REVIEW/entries';
  const body = { ...(await writeBody(f, booked)), method: 'bank_corp', paid_on: paidOn, memo: '입금 확인', ref_no: 'CHECK-FOREIGN' };
  const warning = await checkWarning(f, path, body, 'MS-TEST');
  assert.equal(entries(f).length, 1);
  const result = await f.api(path, 'POST', { ...body, duplicate_confirmation: warning.duplicate_confirmation });
  assert.equal(result.entry.ref_no, 'CHECK-FOREIGN');
  assert.equal(entries(f).length, 2);
});

for (const [source, target, owner] of [[pending, 'booking/BK-REVIEW', 'MS-TEST'], [booked, 'inquiry/MS-TEST', 'BK-REVIEW']]) {
  test(`the cumulative payment editor reviews only the new amount for ${target}`, async t => {
    const f = setup(t);
    await save(f, source);
    await save(f, source === pending ? booked : pending, { amount: 50000 });
    const route = 'reservation-payment-checks/' + target;
    const prior = await f.api(route);
    const body = {
      status: 'partial_paid', received_total: 250000, receipt_note: note,
      expected_revision: prior.payment_revision, expected_settlement_revision: prior.settlement.revision,
      request_id: crypto.randomUUID(),
    };
    const warning = await f.api(route, 'PUT', body, 409);
    assert.equal(warning.code, reviewCode);
    assert.deepEqual(warning.candidates.map(row => [row.target_ref, row.amount]), [[owner, 200000]]);
    assert.equal(entries(f).length, 2);
    const updated = await f.api(route, 'PUT', { ...body, duplicate_confirmation: warning.duplicate_confirmation });
    assert.equal(updated.receipt_added, 200000);
    assert.equal(entries(f).length, 3);
  });
}

test('an earlier combined-transfer amount is detected before saving a fee and guarantee', async t => {
  const f=setup(t);
  await save(f,pending,{amount:350000});
  const before=await f.api(booked);
  const body=await writeBody(f,booked,{combined:true,confirm_combined:true,amount:350000,
    deposit_amount:before.deposit.amount,deposit_revision:before.deposit.revision});
  const warning=await checkWarning(f,booked,body,'MS-TEST');
  assert.equal(warning.candidates[0].amount,350000);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM booking_combined_receipts').get().count,0);
  const result=await f.api(booked,'POST',{...body,duplicate_confirmation:warning.duplicate_confirmation});
  assert.equal(result.combined_receipt.fee,200000);
  assert.equal(result.combined_receipt.deposit,150000);
});

test('different dates, payment methods and unrelated contacts can still be recorded', async t => {
  const f=setup(t);
  await save(f,pending);
  await save(f,booked,{note:S.manualPaymentNote(kstToday(-1),'계좌이체','어제 입금')});
  await save(f,booked,{note:S.manualPaymentNote(paidOn,'현금','별도 현금 입금')});
  f.db.prepare("UPDATE bookings SET phone='01000007777',customer_name='다른 고객' WHERE booking_code='BK-REVIEW'").run();
  await save(f,booked);
  assert.equal(entries(f).length,4);
});

test('concurrent saves to inquiry and booking are checked against the same receipt snapshot', async t => {
  const f=setup(t);
  const [inquiryBody,bookingBody]=await Promise.all([writeBody(f,pending),writeBody(f,booked)]);
  const original=f.env.DB.batch.bind(f.env.DB),waiting=[];
  f.env.DB.batch=statements=>new Promise((resolve,reject)=>{
    waiting.push({statements,resolve,reject});
    if(waiting.length!==2)return;
    f.env.DB.batch=original;
    (async()=>{for(const write of waiting)write.resolve(await original(write.statements));})()
      .catch(error=>waiting.forEach(write=>write.reject(error)));
  });
  const send=(route,body)=>f.handle(new Request('https://local.test/api/admin/'+route,{
    method:'POST',headers:{'x-admin-key':f.env.ADMIN_KEY,origin:'https://local.test','content-type':'application/json'},body:JSON.stringify(body)
  }));
  const responses=await Promise.all([send(pending,inquiryBody),send(booked,bookingBody)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  assert.equal((await responses.find(r=>r.status===409).json()).code,reviewCode);
  assert.equal(entries(f).length,1);
});
