import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture as parkingFixture} from './helpers/parking-fixture.mjs';
import {parkingSign} from '../functions/api/_parking_notifications.js';
import {onRequest} from '../functions/api/parking/[[path]].js';
import {auditLongHours,runLongHoursWatch,WATCH_KEY} from '../deploy/amano-server/watch-long-hours.mjs';

const secret='test-only-long-hours-watch-secret-32-characters';
const since='2026-11-03 04:30:00',paid='2026-11-03 05:00:00',at=Date.parse('2026-11-03T05:03:00Z');
const receivers=['01000001886','01000009580'];
async function query(f,data,sig=true){
 const body=JSON.stringify({action:'audit-long-hours',since,time:Date.now(),...data});
 const r=await onRequest({env:{...f.env,ALIGO_RELAY_SECRET:secret},params:{path:['automation','server']},request:new Request('https://megaspot.test/api/parking/automation/server',{method:'POST',headers:sig?{'X-Megaspot-Signature':await parkingSign(secret,body)}:{},body})});
 return {status:r.status,payload:await r.json()};
}
test('signed audit selects the first paid long-hours order, including a matching vehicle in a batch',async t=>{
 const f=parkingFixture(t);
 const prior=await f.buy({ticket:'6h'});await f.feedback(prior);
 f.db.prepare('UPDATE orders SET paid_at=? WHERE oid=?').run('2026-11-03 04:00:00',prior.oid);
 const regular=await f.buy({ticket:'3h',confirm_extra:true});await f.feedback(regular);
 const fake=await f.buy({ticket:'5h',confirm_extra:true});await f.feedback(fake);
 f.db.prepare('UPDATE orders SET test=1 WHERE oid=?').run(fake.oid);
 const unpaid=await f.buy({ticket:'6h',confirm_extra:true});
 assert.equal((await query(f,{})).payload.batch,null);
 t.mock.method(Date,'now',()=>Date.parse('2026-11-03T14:05:00+09:00'));
 const batch=await f.buy({vehicles:[{plate:'123가4567',plate_confirm:'123가4567',ticket:'2h'},{plate:'234나5678',plate_confirm:'234나5678',ticket:'4h'}],confirm_extra:true});
 await f.feedback(batch);
 const first=await query(f,{});assert.equal(first.status,200);assert.equal(first.payload.batch.oid,batch.oid);
 assert.deepEqual(first.payload.batch.items.map(x=>x.ticket).sort(),['2h','4h']);
 assert.equal((await query(f,{oid:regular.oid})).payload.batch,null);
 assert.equal((await query(f,{oid:unpaid.oid})).payload.batch,null);
 assert.equal((await query(f,{},false)).status,403);
 assert.ok(!JSON.stringify(first.payload).includes('234나5678'));
 f.db.prepare("UPDATE orders SET status='refunded' WHERE oid=?").run(batch.oid);
 assert.equal((await query(f,{oid:batch.oid})).payload.batch.payment_status,'refunded');
});

function completed({freeExisting=false}={}){
 const car={oid:'MSCAR1',entry_id:'ENTRY-1',plate_last4:'1234',visit_date:'2026-11-03',ticket:'6h',hours:6,price:24000,status:'applied',free_hours:freeExisting?0:1,paid_hours:freeExisting?6:5,cost:freeExisting?18000:15000,free_order:freeExisting?'MSPAST':'MSCAR1',
  customer_notifications:[{kind:'paid',status:'cancelled',error:'현재 상태 또는 안내 유효시간 변경'},{kind:'applied',status:'sms_delivered'}],
  admin_payment_sms:receivers.map(phone=>({receiver_last4:phone.slice(-4),status:'delivered'}))};
 const codes=freeExisting?['8','7','6']:['1','8','7'];
 const operations={MSCAR1:{verification:{entry_id:car.entry_id,date:car.visit_date,cost:car.cost,site_status:'applied',free_confirmed:true,free_first_verified:true,free_existing:freeExisting,history_ids:['1','2','3'],steps:codes.flatMap(code=>[{phase:'request_'+code},{phase:'verified_'+code}])}}};
 const batch={oid:'MSPAYMENT',status:'paid',payment_status:'paid',price:28000,paid_at:paid,items:[car,{oid:'MSSIBLING',ticket:'1h',price:4000,status:'waiting'}]};
 return {batch,car,operations};
}
test('checks each expected discount and both notices, distinguishing prior free use and superseded payment notice',()=>{
 const x=completed({freeExisting:true});
 const r=auditLongHours(x.batch,x.operations,{},at);assert.equal(r.status,'verified');
 assert.equal(r.batch.items.length,1);assert.equal(r.batch.items[0].paid_notice,'superseded');
 assert.equal(r.batch.items[0].actual_cost,18000);
 x.car.customer_notifications[1].status='accepted';
 assert.equal(auditLongHours(x.batch,x.operations,{},at).status,'waiting');
 assert.equal(auditLongHours(x.batch,x.operations,{},at+31*60_000).status,'attention');
 x.car.customer_notifications[1].status='delivered';
 x.operations.MSCAR1.verification.steps.reverse();
 assert.equal(auditLongHours(x.batch,x.operations,{},at).status,'attention');
});
test('stays quiet while waiting and sends one report per administrator, stopping after delivery',async()=>{
 const values={},store={read:k=>structuredClone(values[k]),save:(k,v)=>{values[k]=structuredClone(v);}},sent=[],mids={};
 let deliver=false,data=null,fail=false,checks=0;
 const env={ALIGO_RELAY_SECRET:secret,ALIGO_PARKING_ADMIN_RECEIVERS:receivers.join(',')};
 const upstream=async(url,opts)=>{
  const {path,data}=JSON.parse(opts.body);
  if(path==='sms/detail')return Response.json({result_code:1,list:deliver?[{receiver:mids[data.mid],sms_state:'발송완료',send_date:'2026-11-03 14:05:00'}]:[]});
  assert.equal(path,'parking-admin/send');
  sent.push(data);mids[sent.length]=data.receiver;
  return Response.json({result_code:1,msg_id:String(sent.length),success_cnt:1,error_cnt:0});
 };
 const run=time=>runLongHoursWatch({env,store,since,at:time,upstream,site:async(action,args)=>{
  assert.equal(action,'audit-long-hours');assert.equal(args.since,since);checks++;if(fail)throw Error('temporary outage');return {ok:true,batch:data};
 }});
 fail=true;for(let i=0;i<3;i++)await run(at);assert.equal(sent.length,0);
 fail=false;assert.equal((await run(at)).result_status,'no_order');assert.equal(sent.length,0);
 const x=completed();data=x.batch;store.save('operations',x.operations);
 assert.equal((await run(at)).phase,'reporting');
 assert.equal(sent.length,2);assert.deepEqual(sent.map(item=>item.receiver),receivers);
 for(const item of sent){assert.match(item.msg,/무료 먼저 · 15,000원/);assert.match(item.msg,/고객 결제 안내는 등록 완료 안내로 대체/);}
 assert.equal((await run(at+60_000)).phase,'reporting');assert.equal(sent.length,2);
 deliver=true;assert.equal((await run(at+120_000)).phase,'completed');const total=checks;
 assert.equal((await run(at+180_000)).phase,'completed');assert.equal(checks,total);
 assert.equal(values[WATCH_KEY].target,'MSPAYMENT');
});
