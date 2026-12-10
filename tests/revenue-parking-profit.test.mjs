import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './helpers/admin-fixture.mjs';
import {ensureSchema} from '../functions/api/_lib.js';
import {revenueParkingSummary} from '../functions/api/_revenue_parking.js';

const stamp='2026-12-01 03:00:00',scope={from:'2026-12-01',to:'2026-12-31'},first='megaspot-gundae',second='megaspot-gundae-2';
async function setup(t){const f=fixture();t.after(()=>f.db.close());await ensureSchema(f.env);return f;}
function payment(db,id,price,{paymentStatus='paid',test=0,booking=null,eventDate='2026-12-20'}={}) {
  db.prepare(`INSERT INTO orders(oid,product_id,title,event_date,price,buyer_name,buyer_phone,data,status,test,booking_code,created_at,paid_at)
    VALUES(?,'parking-batch','주차 검증',?,?,'가상 구매자','01098765432','{}',?,?,?,?,?)`).run(id,eventDate,price,paymentStatus,test,booking,stamp,stamp);
}
function vehicle(db,id,{paymentId=null,price=null,date='2026-12-20',ticket='1h',hours=Number(ticket[0])||null,status='applied',free=1,paid=Math.max(0,(hours||0)-free),cost=null,appliedAt=null,session=false}={}) {
  let sessionId=null;
  if(session)sessionId=Number(db.prepare(`INSERT INTO parking_sessions(entry_id,plate,entry_at,free_external,created_at) VALUES(?, '123가4567','2026-12-20 12:00',0,?)`).run('ENTRY-'+id,stamp).lastInsertRowid);
  db.prepare(`INSERT INTO parking_orders(oid,payment_oid,vehicle_price,plate,visit_date,ticket,hours,token_hash,status,session_id,free_hours,paid_hours,cost,applied_at,created_at,updated_at)
    VALUES(?,?,?,'123가4567',?, ?,?,'test-hash',?,?,?,?,?,?,?,?)`).run(id,paymentId,price,date,ticket,hours,status,sessionId,free,paid,cost,appliedAt,stamp,stamp);
}
function single(db,id,price,options={}){payment(db,id,price,options);vehicle(db,id,options);}
function refund(db,paymentId,amount){db.prepare('INSERT INTO payapp_refunds(mul_no,oid,amount,created_at) VALUES(?,?,?,?)').run('REFUND-'+paymentId,paymentId,amount,stamp);}
const row=(summary,id)=>summary.items.find(item=>item.oid===id);

test('등록된 시간권은 저장된 무료 1시간과 유료 시간 배정으로 원가를 계산한다',async t=>{
  const {db,env}=await setup(t);
  single(db,'ONE',4000,{ticket:'1h'});single(db,'TWO',8000,{ticket:'2h'});single(db,'THREE',12000,{ticket:'3h'});
  const report=await revenueParkingSummary(env,scope);
  for(const [id,cost,profit] of [['ONE',0,4000],['TWO',3000,5000],['THREE',6000,6000]]){
    assert.equal(row(report,id).cost,cost,id);assert.equal(row(report,id).profit,profit,id);
  }
  assert.equal(report.sale,24000);assert.equal(report.cost,9000);assert.equal(report.profit,15000);assert.equal(report.unknownCostCount,0);
});

test('당일권과 24시간권은 기록된 판매가와 2만원 등록 원가를 사용한다',async t=>{
  const {db,env}=await setup(t);
  single(db,'DAY-OLD-PRICE',20000,{ticket:'daily',hours:null});single(db,'DAY-CURRENT-PRICE',30000,{ticket:'daily',hours:null});single(db,'PASS-24',40000,{ticket:'24h',hours:null});
  const report=await revenueParkingSummary(env,scope);
  assert.equal(row(report,'DAY-OLD-PRICE').sale,20000);assert.equal(row(report,'DAY-OLD-PRICE').profit,0);
  assert.equal(row(report,'DAY-CURRENT-PRICE').profit,10000);assert.equal(row(report,'PASS-24').profit,20000);
  assert.equal(report.cost,60000);assert.equal(report.profit,30000);
});

test('같은 입차의 무료 시간이 이미 사용됐으면 모든 유료 시간을 반영하고 실제 0원 기록을 우선한다',async t=>{
  const {db,env}=await setup(t);
  single(db,'FREE-USED',4000,{ticket:'1h',free:0,paid:1});single(db,'FREE-USED-TWO',8000,{ticket:'2h',free:0,paid:2});
  single(db,'ACTUAL-ZERO',8000,{ticket:'2h',free:1,paid:1,cost:0});single(db,'ACTUAL-OTHER',12000,{ticket:'3h',cost:3500});
  const report=await revenueParkingSummary(env,scope);
  assert.equal(row(report,'FREE-USED').cost,3000);assert.equal(row(report,'FREE-USED-TWO').cost,6000);
  assert.equal(row(report,'ACTUAL-ZERO').cost,0);assert.equal(row(report,'ACTUAL-OTHER').cost,3500);
  assert.match(row(report,'ACTUAL-ZERO').basis,/실제/);
});

test('환불돼도 이미 차감된 등록 원가는 유지하고 환불 합계를 원 결제금액으로 제한한다',async t=>{
  const {db,env}=await setup(t);
  single(db,'FULL',30000,{ticket:'daily',hours:null,cost:20000,status:'applied'});db.prepare("UPDATE orders SET status='refunded' WHERE oid='FULL'").run();
  single(db,'PARTIAL',8000,{ticket:'2h',cost:3000});refund(db,'PARTIAL',1000);
  single(db,'OVER-REFUND',8000,{ticket:'2h',cost:3000});refund(db,'OVER-REFUND',9000);
  const report=await revenueParkingSummary(env,scope);
  assert.equal(row(report,'FULL').sale,0);assert.equal(row(report,'FULL').cost,20000);assert.equal(row(report,'FULL').profit,-20000);
  assert.equal(row(report,'PARTIAL').sale,7000);assert.equal(row(report,'PARTIAL').profit,4000);
  assert.equal(row(report,'OVER-REFUND').sale,0);assert.equal(row(report,'OVER-REFUND').profit,-3000);
  assert.equal(report.sale,7000);assert.equal(report.cost,26000);assert.equal(report.profit,-19000);
});

test('미등록·배정 불일치·결과 미확인 주차권을 원가 0원으로 확정하지 않는다',async t=>{
  const {db,env}=await setup(t);
  single(db,'PENDING',4000,{status:'waiting',free:0,paid:0});
  single(db,'PENDING-DAY',40000,{ticket:'24h',hours:null,status:'waiting',free:0,paid:0});
  single(db,'RESOLVED-NO-COST',4000,{status:'resolved',free:0,paid:0});
  single(db,'MISMATCH',8000,{ticket:'2h',free:1,paid:2});
  single(db,'BAD-ACTUAL',8000,{ticket:'2h',cost:-1});
  single(db,'PLANNED',8000,{ticket:'2h',status:'processing',session:true,free:1,paid:1});
  const report=await revenueParkingSummary(env,scope);
  for(const id of ['PENDING','PENDING-DAY','RESOLVED-NO-COST','MISMATCH','BAD-ACTUAL'])assert.equal(row(report,id).cost,null,id);
  assert.equal(row(report,'PLANNED').cost,3000);
  assert.equal(report.unknownCostCount,5);assert.equal(report.cost,null);assert.equal(report.profit,null);assert.equal(report.knownCost,3000);assert.equal(report.knownProfit,5000);
});

test('다차량 결제는 차량별 매출과 부분 환불을 한 번만 배분하고 월별 합계를 보존한다',async t=>{
  const {db,env}=await setup(t);
  payment(db,'BATCH',12000);vehicle(db,'V1',{paymentId:'BATCH',price:4000,date:'2026-12-31',cost:0});
  vehicle(db,'V2',{paymentId:'BATCH',price:8000,date:'2027-01-01',ticket:'2h',cost:3000});refund(db,'BATCH',5000);
  const all=await revenueParkingSummary(env,{from:'2026-12-01',to:'2027-01-31'}),dec=await revenueParkingSummary(env,scope),jan=await revenueParkingSummary(env,{from:'2027-01-01',to:'2027-01-31'});
  assert.equal(all.sale,7000);assert.equal(all.cost,3000);assert.equal(all.profit,4000);assert.equal(all.paymentCount,1);assert.equal(all.orderCount,2);
  assert.equal(dec.sale,2333);assert.equal(jan.sale,4667);assert.equal(dec.sale+jan.sale,all.sale);assert.equal(dec.cost+jan.cost,all.cost);
  assert.equal(all.items.reduce((n,item)=>n+item.refunded,0),5000);assert.ok(all.items.every(item=>item.refunded<=item.originalSale));
});

test('이용월·지점 범위를 지키고 예약 연결 주문·시험 결제·미결제 및 원장 중복을 제외한다',async t=>{
  const {db,env}=await setup(t);
  single(db,'COMMON',4000);single(db,'FIRST',4000,{space:first});single(db,'SECOND',4000,{space:second});
  single(db,'OTHER-MONTH',4000,{date:'2027-01-01',eventDate:'2026-12-20'});single(db,'TEST',4000,{test:1});
  single(db,'UNPAID',4000,{paymentStatus:'created',status:'waiting'});single(db,'BOOKED',4000,{booking:'BK-BOUND'});
  db.prepare("INSERT INTO booking_payment_entries(booking_code,request_id,kind,amount,created_at) VALUES('inquiry:MS-TEST','not-another-parking-sale','receipt',4000,?)").run(stamp);
  let report=await revenueParkingSummary(env,scope);assert.equal(report.sale,12000);assert.equal(report.orderCount,3);
  assert.equal((await revenueParkingSummary(env,{...scope,space:first})).sale,0);
  assert.equal((await revenueParkingSummary(env,{...scope,space:second})).sale,0);
  assert.equal((await revenueParkingSummary(env,{...scope,space:'unassigned'})).sale,12000);
});

test('주차 원가 보고는 SELECT만 실행하고 금전 원본과 차량 개인정보를 변경·반환하지 않는다',async t=>{
  const {db,env}=await setup(t);single(db,'READONLY',8000,{ticket:'2h',cost:3000});
  const tables=['orders','parking_orders','parking_sessions','payapp_refunds','booking_payment_entries','event_log'];
  const snapshot=()=>JSON.stringify(tables.map(table=>[table,db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));
  const before=snapshot(),prepare=env.DB.prepare.bind(env.DB);
  env.DB.prepare=sql=>{assert.match(sql.trim(),/^(SELECT|WITH)\b/i);return prepare(sql);};
  const report=await revenueParkingSummary(env,scope);assert.equal(snapshot(),before);assert.equal(report.profit,5000);
  assert.doesNotMatch(JSON.stringify(report),/123가4567|01098765432|token_hash|buyer_phone|plate/);
});
