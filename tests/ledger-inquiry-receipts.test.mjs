import assert from 'node:assert/strict';
import test from 'node:test';
import {DAY,fixture} from './helpers/admin-fixture.mjs';
import {kstToday} from '../functions/api/_lib.js';
import S from '../assets/js/settlement.js';

const code='MS-TEST', inquiry='inquiries/'+code+'/settlement';
const today=kstToday(), paidOn=kstToday(-1);
const eventRevenue='revenue?from='+DAY+'&to='+DAY;
const dayRevenue='revenue?basis=processed&from='+paidOn+'&to='+paidOn;
const history='ledger/entries?from='+paidOn+'&to='+paidOn;
const ledger='ledger?from='+DAY+'&to='+DAY;
const note=S.manualPaymentNote(paidOn,'계좌이체','예약금','bank_corporate');
function setup(t,options={}){const f=fixture(options);t.after(()=>f.db.close());return f;}
async function record(f,kind,amount,request_id=crypto.randomUUID()){
  const before=await f.api(inquiry);
  const payload={kind,amount,note,expected_revision:before.settlement.revision,request_id};
  return {payload,result:await f.api(inquiry,'POST',payload)};
}
const confirm=f=>f.api('inquiries/'+code+'/confirm','POST',{date:DAY,start_h:10,end_h:17,headcount:30,amount:500000});
const transactions=r=>[r.total.count,r.total.received,r.total.refunded,r.total.net];

test('pending receipt and refund appear under the inquiry and become the same ledger and revenue movements after confirmation',async t=>{
  const f=setup(t);
  const initial=await f.api(ledger);
  assert.equal(initial.items.length,0,'a quote with no payments is not a pending ledger account');
  const paid=await record(f,'receipt',220000);
  await record(f,'refund',20000);
  const sources=(await f.api(inquiry)).entries;
  const records=f.db.prepare('SELECT id,booking_code,request_id,amount,note,created_at FROM booking_payment_entries ORDER BY id');
  const snapshot=records.all();
  const list=await f.api(ledger);
  assert.equal(list.items.length,1);
  assert.equal(list.counts.pending,1);
  assert.equal(list.items[0].inquiry_ref,code);
  assert.equal(list.items[0].received,200000);
  assert.equal(list.items[0].balance,null,'an unconfirmed quote should not count as booked overdue debt');
  const before=await f.api(history);
  assert.equal(before.net,200000);
  assert.deepEqual(before.entries.map(x=>x.id).sort(),sources.map(x=>'entry:'+x.id).sort());
  assert.ok(before.entries.every(x=>x.inquiry_ref===code && !x.booking_code && x.paid_on===paidOn));
  assert.deepEqual(transactions(await f.api(eventRevenue)),[2,220000,20000,200000]);
  assert.deepEqual(transactions(await f.api(dayRevenue)),[2,220000,20000,200000]);
  assert.deepEqual(records.all(),snapshot,'read-through does not create or transfer money');

  const {booking_code}=await confirm(f);
  const replay=await f.api(inquiry,'POST',paid.payload);
  assert.equal(replay.duplicate,true);
  assert.equal(replay.booking_code,booking_code);
  const after=await f.api(history);
  assert.equal(after.net,200000);
  assert.deepEqual(after.entries.map(x=>x.id).sort(),before.entries.map(x=>x.id).sort());
  assert.ok(after.entries.every(x=>x.booking_code===booking_code && x.paid_on===paidOn));
  assert.deepEqual(records.all().map(r=>({...r})),snapshot.map(r=>({...r,booking_code})));
  const bookedList=await f.api(ledger);
  assert.equal(bookedList.items.length,1);
  assert.equal(bookedList.counts.pending,0);
  assert.equal(bookedList.items[0].code,booking_code);
  assert.equal(bookedList.items[0].received,200000);
  assert.equal(bookedList.items[0].balance,300000);
  const r=await f.api(eventRevenue);
  assert.deepEqual(transactions(r),[2,220000,20000,200000]);
  assert.equal(r.bookingSummary.netReceived,200000);
  assert.deepEqual(transactions(await f.api(dayRevenue)),[2,220000,20000,200000]);
});

test('the existing inquiry reservation-deposit action is reflected without copying or requiring a booking',async t=>{
  const f=setup(t);
  f.db.prepare("UPDATE inquiries SET data=json_set(data,'$.reservation_fee',200000)").run();
  const route='reservation-payment-checks/inquiry/'+code;
  const before=await f.api(route);
  await f.api(route,'PUT',{
    status:'reservation_paid',received_total:200000,receipt_note:note,
    expected_revision:before.payment_revision,expected_settlement_revision:before.settlement.revision,request_id:'inquiry-reservation-deposit'
  });
  const j=await f.api(history), l=await f.api(ledger);
  assert.equal(j.entries.length,1);
  assert.equal(j.entries[0].amount,200000);
  assert.equal(j.entries[0].method,'bank_corp');
  assert.equal(l.items[0].received,200000);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM bookings').get().count,0);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM ledger_entries').get().count,0);
  const {booking_code}=await confirm(f);
  assert.equal((await f.api(history)).entries[0].id,j.entries[0].id);
  assert.equal((await f.api(history)).entries[0].booking_code,booking_code);
  assert.deepEqual(transactions(await f.api(eventRevenue)),[1,200000,0,200000]);
});

test('a cancelled pending inquiry retains actual receipts and refunds with no overdue charge',async t=>{
  const f=setup(t);
  await record(f,'receipt',200000);
  f.db.prepare("UPDATE inquiries SET status='대기 취소' WHERE ref=?").run(code);
  await record(f,'refund',75000);
  const l=await f.api(ledger), j=await f.api(history);
  assert.equal(l.items.length,1);
  assert.equal(l.items[0].received,125000);
  assert.equal(l.items[0].balance,null);
  assert.equal(j.entries.length,2);
  assert.equal(j.net,125000);
  assert.deepEqual(transactions(await f.api(eventRevenue)),[2,200000,75000,125000]);
});

test('a pending inquiry without a scheduled event is still visible by its payment date',async t=>{
  const f=setup(t,{date:''});
  await record(f,'receipt',100000);
  const {items}=await f.api('ledger?from='+paidOn+'&to='+paidOn);
  assert.equal(items.length,1);
  assert.equal(items[0].inquiry_ref,code);
  assert.equal(items[0].date,'');
  assert.equal(items[0].sort_date,paidOn);
  assert.equal((await f.api(history)).entries[0].booking_date,'');
  assert.deepEqual(transactions(await f.api(dayRevenue)),[1,100000,0,100000]);
});

test('linked PayApp and manual movements keep their distinct IDs across inquiry confirmation',async t=>{
  const f=setup(t),stamp=paidOn+' 00:00:00';
  f.db.prepare(`INSERT INTO orders(oid,product_id,title,price,buyer_name,buyer_phone,inquiry_ref,event_date,data,status,test,created_at,paid_at)
    VALUES('PG-INQ','pass-day-wdfri','페이앱 예약금',200000,'검증','01012345678',?,?,'{}','paid',0,?,?)`).run(code,DAY,stamp,stamp);
  f.db.prepare("INSERT INTO payapp_refunds(oid,mul_no,amount,created_at) VALUES('PG-INQ','PG-INQ-REFUND',20000,?)").run(stamp);
  const onlineOnly=await f.api(history);
  assert.deepEqual(onlineOnly.entries.map(x=>[x.id,x.inquiry_ref,x.method]),[
    ['refund:PG-INQ-REFUND',code,'payapp'],['paid:PG-INQ',code,'payapp']
  ]);
  assert.deepEqual(transactions(await f.api(dayRevenue)),[2,200000,20000,180000]);

  await record(f,'receipt',100000);
  const before=await f.api(history);
  const {booking_code}=await confirm(f);
  const after=await f.api(history);
  assert.equal(after.net,280000);
  assert.deepEqual(after.entries.map(x=>x.id).sort(),before.entries.map(x=>x.id).sort());
  assert.ok(after.entries.every(x=>x.booking_code===booking_code && x.paid_on===paidOn));
  assert.equal((await f.api(ledger)).counts.pending,0);
  assert.deepEqual(transactions(await f.api(dayRevenue)),[3,300000,20000,280000]);
});
