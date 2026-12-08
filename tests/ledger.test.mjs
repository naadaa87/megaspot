import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fixture, DAY } from './helpers/admin-fixture.mjs';
import { kstToday } from '../functions/api/_lib.js';
import { SCHEMA } from '../functions/api/_schema.js';

const TODAY=kstToday(), YESTERDAY=kstToday(-1), code='BK-TEST';
const ledger='ledger/'+code, reservation='bookings/'+code+'/settlement';
const eventRevenue='revenue?from='+DAY+'&to='+DAY;
const journal=(f,day=TODAY)=>f.api('ledger/entries?from='+day+'&to='+day);
const totals=r=>[r.bookingSummary.received,r.bookingSummary.refunded,r.bookingSummary.netReceived,r.bookingSummary.balance,r.total.net];
const active=d=>d.entries.filter(e=>e.state==='active'&&['receipt','refund'].includes(e.kind)&&!e.legacy_unverified);
function setup(t){const f=fixture({booking:true});t.after(()=>f.db.close());return f;}
function cash(input={}){return {kind:'receipt',amount:120000,method:'bank_corp',paid_on:YESTERDAY,memo:'공간 이용료',request_id:crypto.randomUUID(),...input};}
async function ledgerPost(f,body,status=200){
  const before=await f.api(reservation);
  return f.api(ledger+'/entries','POST',{expected_revision:before.settlement.revision,...body},status);
}
async function bookingPost(f,body,status=200){
  const before=await f.api(reservation);
  return f.api(reservation,'POST',{expected_revision:before.settlement.revision,request_id:crypto.randomUUID(),...body},status);
}
function rawLedgerRow(f,kind,amount,source=null){
  const stamp=TODAY+' 02:00:00';
  f.db.prepare('INSERT INTO ledger_entries(booking_code,kind,amount,method,paid_on,source_ref,request_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(code,kind,amount,'cash',TODAY,source,crypto.randomUUID(),stamp,stamp);
}

test('ledger receipt becomes the one reservation record and is counted once even on request replay',async t=>{
  const f=setup(t), before=await f.api(reservation);
  const body=cash({payer:'검증 법인',proof:'tax_invoice',ref_no:'receipt-123',expected_revision:before.settlement.revision});
  await ledgerPost(f,body);
  await ledgerPost(f,body);
  const r=await f.api(reservation), d=await f.api(ledger);
  assert.equal(r.entries.length,1);
  assert.equal(r.entries[0].amount,120000);
  assert.equal(r.settlement.net,120000);
  assert.equal(r.settlement.balance,380000);
  assert.match(r.entries[0].note,new RegExp('^'+YESTERDAY+' · 계좌이체'));
  assert.deepEqual(active(d).map(x=>[x.amount,x.paid_on,x.method,x.payer,x.ref_no]),[[120000,YESTERDAY,'bank_corp','검증 법인','receipt-123']]);
  assert.equal(d.ledger.received,120000);
  assert.equal(d.ledger.balance,380000);
  assert.equal((await journal(f,YESTERDAY)).net,120000);
  assert.equal((await journal(f)).net,0);
  assert.deepEqual(totals(await f.api(eventRevenue)),[120000,0,120000,380000,120000]);
  assert.equal((await f.api('revenue?basis=processed&from='+YESTERDAY+'&to='+YESTERDAY)).total.net,120000);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM ledger_entries').get().count,0);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM ledger_payment_metadata').get().count,1);
  await ledgerPost(f,{...body,amount:120001},409);
});

test('a manual PayApp receipt is editable and classified as PayApp in the ledger and revenue',async t=>{
  const f=setup(t);
  await ledgerPost(f,cash({method:'payapp'}));
  const details=await f.api(ledger);
  const [entry]=active(details);
  assert.equal(entry.method,'payapp');
  assert.ok(entry.editable);
  assert.equal((await journal(f,YESTERDAY)).net,120000);
  const revenue=await f.api(eventRevenue+'&method='+encodeURIComponent('페이앱'));
  assert.equal(revenue.total.net,120000);
});

test('an existing reservation receipt appears in the ledger without copying; refund from either screen is shared',async t=>{
  const f=setup(t);
  await bookingPost(f,{kind:'receipt',amount:300000,note:TODAY+' · 현금 · 시재 확인'});
  const original=await f.api(reservation);
  rawLedgerRow(f,'receipt',300000,'manual:'+original.entries[0].id);
  let d=await f.api(ledger);
  assert.equal(d.ledger.received,300000);
  assert.deepEqual(active(d).map(e=>[e.kind,e.amount,e.method]),[['receipt',300000,'cash']]);
  await ledgerPost(f,cash({kind:'refund',amount:70000,method:'cash',paid_on:TODAY}));
  await bookingPost(f,{kind:'refund',amount:30000,note:TODAY+' · 현금 · 반환 완료'});
  const r=await f.api(reservation);d=await f.api(ledger);
  assert.equal(r.entries.length,3);
  assert.equal(d.ledger.receipt,300000);assert.equal(d.ledger.refund,100000);
  assert.equal(d.ledger.received,r.settlement.net);
  assert.equal(d.ledger.balance,r.settlement.balance);
  assert.equal((await journal(f)).net,200000);
  assert.deepEqual(totals(await f.api(eventRevenue)),[300000,100000,200000,300000,200000]);
  await ledgerPost(f,cash({kind:'refund',amount:200001}),400);
});

test('correcting the date and method from reservation details follows through to the ledger journal',async t=>{
  const f=setup(t);
  await ledgerPost(f,cash());
  let r=await f.api(reservation), v=r.entries[0];
  const url=reservation+'/entries/'+v.id;
  await f.api(url,'POST',{request_id:crypto.randomUUID(),expected_revision:r.settlement.revision,entry_version:v.version,action:'correct',kind:'receipt',amount:90000,note:TODAY+' · 현금 · 실제 입금',reason:'수납 원장 대조'});
  let d=await f.api(ledger);
  assert.deepEqual(active(d).map(e=>[e.amount,e.paid_on,e.method]),[[90000,TODAY,'cash']]);
  assert.equal((await journal(f,YESTERDAY)).net,0);
  assert.equal((await journal(f)).net,90000);
  r=await f.api(reservation);v=r.entries[0];
  rawLedgerRow(f,'receipt',90000,'manual:'+v.id);
  const voidBody={request_id:crypto.randomUUID(),expected_revision:r.settlement.revision,entry_version:v.version,action:'void',reason:'거래 취소 확인'};
  await f.api(url,'POST',voidBody);
  d=await f.api(ledger);
  assert.deepEqual(active(d),[]);
  assert.equal(d.ledger.received,0);
  assert.equal((await journal(f)).net,0);
  assert.deepEqual(totals(await f.api(eventRevenue)),[0,0,0,500000,0]);
});

test('the ledger-only legacy line stays available for reconciliation without creating official revenue',async t=>{
  const f=setup(t);
  rawLedgerRow(f,'receipt',100000);
  const d=await f.api(ledger);
  assert.equal(d.ledger.received,0);
  assert.equal((await f.api(reservation)).entries.length,0);
  assert.equal((await journal(f)).net,0);
  assert.deepEqual(totals(await f.api(eventRevenue)),[0,0,0,500000,0]);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM ledger_entries').get().count,1);
});

test('a linked PayApp payment and its partial refund appear once, while an unassigned payment stays outside reservation totals',async t=>{
  const f=setup(t), stamp=TODAY+' 02:00:00';
  const order=f.db.prepare("INSERT INTO orders(oid,product_id,title,event_date,price,buyer_name,buyer_phone,data,status,test,booking_code,created_at,paid_at,updated_at) VALUES(?,'pass-day-wdfri','검증 상품',?,?,'구매자','01011112222','{}','paid',?,?, ?,?,?)");
  order.run('QUALIFIED',DAY,300000,0,code,stamp,stamp,stamp);
  order.run('PENDING-LINK',DAY,200000,0,null,stamp,stamp,stamp);
  order.run('ONLY-TEST',DAY,50000,1,code,stamp,stamp,stamp);
  f.db.prepare('INSERT INTO payapp_refunds(mul_no,oid,amount,created_at) VALUES(?,?,?,?)').run('PR-065','QUALIFIED',65000,stamp);
  f.db.prepare("INSERT INTO payment_links(id,request_id,request_fingerprint,token,token_hash,service,purpose,title,description,amount,booking_code,expires_at,status,order_oid,created_at,updated_at) VALUES('L1','fixture-link','fp','tok','hash','rental','balance','검증 결제','예약 검증 대기',200000,?,9999999999,'closed','PENDING-LINK',?,?)").run(code,stamp,stamp);
  rawLedgerRow(f,'receipt',300000,'order:QUALIFIED');
  const d=await f.api(ledger), r=await f.api(reservation);
  assert.equal(d.ledger.received,235000);
  assert.deepEqual(active(d).map(e=>[e.kind,e.amount]).sort(),[['receipt',300000],['refund',65000]]);
  assert.equal(r.settlement.net,235000);
  assert.equal((await journal(f)).net,235000);
  const revenue=await f.api(eventRevenue);
  assert.equal(revenue.bookingSummary.netReceived,235000);
  assert.equal(revenue.total.net,435000,'미지정 결제도 전체 거래에는 한 번만 포함');
});

test('a legacy confirmation payment can be displayed without writing or counting it again',async t=>{
  const f=setup(t), stamp=TODAY+' 02:00:00';
  f.db.prepare("UPDATE bookings SET confirm_doc=?,created_at=? WHERE booking_code=?").run(JSON.stringify({paid:200000,updated_at:stamp}),stamp,code);
  const d=await f.api(ledger);
  assert.equal(d.ledger.received,200000);
  assert.equal(active(d).reduce((n,e)=>n+e.amount,0),200000);
  assert.equal((await journal(f)).net,200000);
  assert.equal((await f.api(eventRevenue)).total.net,200000);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM booking_payment_entries').get().count,0,'조회만으로 이관하지 않음');
});

test('deposits, charges and adjustments remain separate from official receipt and revenue totals',async t=>{
  const f=setup(t), base=await f.api(reservation);
  await ledgerPost(f,cash({kind:'deposit_in',amount:150000,paid_on:TODAY}));
  await ledgerPost(f,cash({kind:'charge',amount:100000,paid_on:TODAY,memo:'현장 추가 연장'}));
  await ledgerPost(f,cash({kind:'discount',amount:50000,paid_on:TODAY,memo:'반복 이용 할인'}));
  const d=await f.api(ledger), r=await f.api(reservation), jr=await journal(f);
  assert.equal(r.settlement.revision,base.settlement.revision);
  assert.equal(r.entries.length,0);
  assert.equal(d.ledger.received,0);
  assert.equal(d.ledger.billed,550000);
  assert.equal(d.ledger.deposit.held,150000);
  assert.equal(jr.net,0);
  assert.equal(jr.by_kind.deposit_in,150000);
  assert.equal(jr.by_kind.charge,100000);
  assert.deepEqual(totals(await f.api(eventRevenue)),[0,0,0,500000,0]);
});

test('the additive metadata migration also exists in the Pages boot schema',()=>{
  const migration=readFileSync(new URL('../migrations/20261130_shared_receipt_metadata.sql',import.meta.url),'utf8');
  const definition=migration.slice(migration.indexOf('CREATE TABLE')).trim().replace(/;$/,'');
  assert.ok(SCHEMA.some(sql=>sql.includes(definition)));
  assert.doesNotMatch(migration,/\b(?:INSERT|UPDATE|DELETE)\b/i);
});

test('ledger corrections and voids use the same reservation revisions without replaying money',async t=>{
  const f=setup(t);
  await bookingPost(f,{kind:'receipt',amount:130000,note:YESTERDAY+' · 현금'});
  const detail=await f.api(ledger), entry=active(detail)[0];
  assert.ok(entry.editable);
  const endpoint=ledger+'/entries/'+encodeURIComponent(entry.id);
  const editBody=cash({amount:125000,paid_on:TODAY,method:'bank_personal',action:'edit',reason:'거래 명세 확인',version:entry.version,expected_revision:detail.settlement_revision});
  const edited=await f.api(endpoint,'POST',editBody);
  assert.equal(edited.entry.id,entry.id);
  assert.equal(edited.entry.amount,125000);
  assert.equal((await f.api(endpoint,'POST',editBody)).duplicate,true);
  let r=await f.api(reservation), d=await f.api(ledger);
  assert.equal(r.entries.length,1);assert.equal(r.history.length,1);
  assert.deepEqual(active(d).map(x=>[x.amount,x.paid_on,x.method]),[[125000,TODAY,'bank_personal']]);
  const row=active(d)[0];
  const voidBody={request_id:crypto.randomUUID(),action:'void',reason:'입금 조회 후 취소',version:row.version,expected_revision:d.settlement_revision};
  const removed=await f.api(endpoint,'POST',voidBody);
  assert.equal(removed.entry.id,entry.id);
  assert.equal(removed.entry.state,'void');
  assert.equal((await f.api(endpoint,'POST',voidBody)).duplicate,true);
  r=await f.api(reservation);d=await f.api(ledger);
  assert.equal(r.entries.length,1);assert.equal(r.history.length,2);
  assert.equal(r.entries[0].state,'void');assert.equal(d.ledger.received,0);
  assert.equal((await journal(f)).net,0);
  assert.deepEqual(totals(await f.api(eventRevenue)),[0,0,0,500000,0]);
});
