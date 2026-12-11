import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {DatabaseSync} from 'node:sqlite';import {fixture} from './helpers/parking-fixture.mjs';import {SCHEMA} from '../functions/api/_schema.js';import {parkingSign} from '../functions/api/_parking_notifications.js';
const two=f=>f.input({vehicles:[{plate:'123가4567',plate_confirm:'123가4567',ticket:'1h'},{plate:'234나5678',plate_confirm:'234나5678',ticket:'2h'}]});
async function buy(f,extra={}){await f.call('admin/settings','PUT',{enabled:true},null,true);const r=await f.call('prepare','POST',{...two(f),...extra});const body=await r.json();assert.equal(r.status,200,JSON.stringify(body));return body;}
async function signed(f,action,extra={}){f.env.ALIGO_RELAY_SECRET='test-secret-at-least-32-characters';const body=JSON.stringify({time:Date.now(),action,...extra});const {onRequest}=await import('../functions/api/parking/[[path]].js');const r=await onRequest({env:f.env,params:{path:['automation','server']},request:new Request('https://megaspot.test/api/parking/automation/server',{method:'POST',headers:{'X-Megaspot-Signature':await parkingSign(f.env.ALIGO_RELAY_SECRET,body)},body})});return{status:r.status,body:await r.json()};}
test('여러 차량은 한 결제·서버 합산 금액으로 생성하며 매출·결제 원장이 중복되지 않는다',async t=>{const f=fixture(t),p=await buy(f,{price:1});assert.equal(p.total,12000);assert.equal(p.vehicles,2);assert.equal(f.sent().get('price'),'12000');assert.match(f.sent().get('returnurl'),/\?batch=MS/);assert.ok(!f.sent().get('returnurl').includes(p.key));assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM orders').get().n,1);assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM payapp_payments').get().n,1);assert.equal(f.db.prepare('SELECT SUM(vehicle_price) AS n FROM parking_orders').get().n,12000);assert.equal((await signed(f,'orders')).body.items.length,0);assert.equal((await f.call('batches/'+p.oid)).status,403);assert.equal((await f.call('batches/'+p.oid,'GET',undefined,'a'.repeat(64))).status,403);const receipt=await(await f.call('batches/'+p.oid,'GET',undefined,p.key)).json();assert.equal(receipt.items.length,2);assert.equal(receipt.payment.price,12000);assert.equal(receipt.items.reduce((s,p)=>s+p.price,0),12000);assert.ok(!JSON.stringify(receipt).includes('token_hash'));});
test('차량 누락·중복·재입력 불일치·10대 초과·권종 위변조는 결제 요청 전에 차단한다',async t=>{const f=fixture(t);await f.call('admin/settings','PUT',{enabled:true},null,true);const v=two(f).vehicles;for(const vehicles of [[],null,Array(11).fill(v[0]),[v[0],v[0]],[{...v[0],plate_confirm:'999가9999'}],[{...v[0],ticket:'constructor'}],[null]])assert.equal((await f.call('prepare','POST',{...two(f),vehicles})).status,400);assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM orders').get().n,0);});
test('통합 결제 검증 후 차량별 알림은 한 번 기록하고 아마노 등록·무료 배정은 독립 처리한다',async t=>{const f=fixture(t);f.db.prepare("INSERT INTO settings VALUES('parking_alimtalk','{\"enabled\":true}',datetime('now'))").run();const p=await buy(f);assert.notEqual((await f.feedback(p,'4',{price:'4000'})).status,200);await f.feedback(p);await f.feedback(p);assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM parking_notifications WHERE kind='paid'").get().n,2);const feed=(await signed(f,'orders')).body.items;assert.deepEqual(feed.map(p=>p.price).sort((a,b)=>a-b),[4000,8000]);assert.equal(feed.length,2);for(const [i,item] of feed.entries()){const d={entry_id:item.checkout_entry_id,entry_at:'2026-11-03T13:00',plate_confirm:item.plate,confirm_entry:true,confirm_no_free:true};assert.equal((await signed(f,'claim',{oid:item.oid,data:d})).status,200);const claimed=(await signed(f,'order',{oid:item.oid})).body.order;assert.equal(claimed.free_hours,1);assert.equal((await signed(f,'complete',{oid:item.oid,data:{cost:item.hours===1?0:3000,confirm_free_applied:true,confirm_paid_applied:true}})).status,200);}assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM parking_orders WHERE status='applied'").get().n,2);assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM parking_sessions WHERE free_order IS NOT NULL').get().n,2);assert.equal(f.db.prepare("SELECT SUM(price) AS n FROM orders WHERE status='paid'").get().n,12000);});
test('차량별 문의·입차는 다른 차량을 바꾸지 않고 일부 환불 통보는 전체 자동 등록을 보류한다',async t=>{const f=fixture(t),p=await buy(f);await f.feedback(p);const items=(await(await f.call('batches/'+p.oid,'GET',undefined,p.key)).json()).items;assert.equal((await f.call('orders/'+items[0].oid+'/cancel-request','POST',{reason:'차량 취소 문의'},p.key)).status,200);assert.equal((await signed(f,'orders')).body.items.length,1);assert.equal((await f.call('orders/'+items[1].oid+'/arrive','POST',{},p.key)).status,200);const rows=f.db.prepare('SELECT * FROM parking_orders ORDER BY oid').all();assert.equal(rows.filter(p=>p.refund_requested_at).length,1);assert.equal(rows.filter(p=>p.arrival_at).length,1);f.db.prepare('INSERT INTO payapp_refunds VALUES(?,?,?,datetime(\'now\'))').run('partial-verified',p.oid,4000);assert.equal((await signed(f,'orders')).body.items.length,0);const receipt=await(await f.call('batches/'+p.oid,'GET',undefined,p.key)).json();assert.equal(receipt.payment.refunded_amount,4000);assert.ok(receipt.items.every(p=>p.refund_hold));assert.ok(receipt.items.every(p=>p.refunded_amount===0));});
test('전체 환불은 실제 총액을 대조하고 차량별 환불 알림 금액을 배분한다',async t=>{const f=fixture(t);f.db.prepare("INSERT INTO settings VALUES('parking_alimtalk','{\"enabled\":true}',datetime('now'))").run();const p=await buy(f);await f.feedback(p);await f.feedback(p,'9');await f.feedback(p,'9');const receipt=await(await f.call('batches/'+p.oid,'GET',undefined,p.key)).json();assert.equal(receipt.payment.status,'refunded');assert.equal(receipt.items.reduce((s,p)=>s+p.refunded_amount,0),12000);const events=f.db.prepare("SELECT payload FROM parking_notifications WHERE kind='refunded'").all();assert.equal(events.length,2);assert.equal(events.reduce((n,e)=>n+JSON.parse(e.payload).refunded_amount,0),12000);assert.equal((await signed(f,'orders')).body.items.length,0);});
test('주말 당일 구매·무료 1시간 우선 등록과 늦은 밤·공휴일 구매를 허용한다',async t=>{
 const f=fixture(t);
 for(const [day,entry] of [['2026-11-07','SAT-ENTRY'],['2026-11-08','SUN-ENTRY']]){
  t.mock.method(Date,'now',()=>Date.parse(day+'T22:10:00+09:00'));
  f.checkoutMock.reply=d=>Response.json({ok:true,date:d.date,entries:d.plates.map((plate,i)=>({plate,id:entry+'-'+i}))});
  const p=await buy(f,{date:day});await f.feedback(p);
  const feed=await signed(f,'orders');assert.equal(feed.body.items.length,2);
  const one=feed.body.items.find(item=>item.ticket==='1h');
  assert.equal((await f.call('orders/'+one.oid+'/arrive','POST',{},p.key)).status,200);
  const data={entry_id:one.checkout_entry_id,entry_at:day+'T21:50',plate_confirm:one.plate,confirm_entry:true,confirm_no_free:true};
  assert.equal((await signed(f,'claim',{oid:one.oid,data})).status,200);
  assert.equal((await signed(f,'order',{oid:one.oid})).body.order.free_hours,1);
  assert.equal((await signed(f,'complete',{oid:one.oid,data:{cost:0,confirm_free_applied:true,confirm_paid_applied:true}})).status,200);
  const receipt=await(await f.call('batches/'+p.oid,'GET',undefined,p.key)).json();
  assert.equal(receipt.items.find(item=>item.oid===one.oid).status,'applied');
  t.mock.method(Date,'now',()=>Date.parse(day+'T23:50:00+09:00'));
  assert.equal((await f.call('prepare','POST',{...two(f),date:day,confirm_extra:true})).status,200);
 }
 t.mock.method(Date,'now',()=>Date.parse('2026-12-25T21:00:00+09:00'));
 assert.equal((await f.call('prepare','POST',{...two(f),date:'2026-12-25'})).status,200);
});
test('기존 주문·알림·보안 링크·관리자 문자 이력을 보존하며 외래키가 켜진 상태에서 이관한다',t=>{const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec('PRAGMA foreign_keys=ON');const old=readFileSync(new URL('../migrations/20261103_parking.sql',import.meta.url),'utf8').match(/CREATE TABLE IF NOT EXISTS parking_orders \([\s\S]*?\n\);/)[0];for(const sql of SCHEMA){if(sql.includes('parking_batches')||sql.includes('parking_orders_payment')||sql.includes('parking_batch_paid')||sql.includes('parking_batch_refund'))continue;db.exec(sql.startsWith('CREATE TABLE IF NOT EXISTS parking_orders ')?old:sql);}db.exec("INSERT INTO orders(oid,product_id,title,price,buyer_name,buyer_phone,data,status,created_at) VALUES('MSOLD','parking-1h','old',4000,'test','01000000000','{}','paid',datetime('now'));INSERT INTO parking_orders(oid,plate,visit_date,ticket,hours,token_hash,created_at,updated_at) VALUES('MSOLD','123가4567','2026-11-03','1h',1,'old-key',datetime('now'),datetime('now'));INSERT INTO parking_notifications(id,oid,kind,event_key,occurred_at,status) VALUES(1,'MSOLD','paid','old',datetime('now'),'delivered');INSERT INTO parking_notification_links VALUES(1,'MSOLD','old-link',9999999999999);INSERT INTO parking_admin_sms(oid,receiver,event_key,occurred_at) VALUES('MSOLD','01000000000','old-sms',datetime('now'));");db.exec('BEGIN');db.exec(readFileSync(new URL('../migrations/20261105_parking_batches.sql',import.meta.url),'utf8'));assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);db.exec('COMMIT');assert.equal(db.prepare('SELECT token_hash FROM parking_orders').get().token_hash,'old-key');assert.equal(db.prepare('SELECT token_hash FROM parking_notification_links').get().token_hash,'old-link');assert.equal(db.prepare('SELECT COUNT(*) AS n FROM parking_admin_sms').get().n,1);});

test('다음 여러 차량 주문 검증은 서명된 읽기 전용 조회로 과거·미결제·환불을 제외하고 민감정보를 노출하지 않는다',async t=>{
 const f=fixture(t),p=await buy(f),since='2020-01-01 00:00:00';
 assert.equal((await signed(f,'audit-batch',{since:'invalid'})).status,400);
 assert.equal((await signed(f,'audit-batch',{since})).body.batch,null);
 await f.feedback(p);
 const a=await signed(f,'audit-batch',{since});assert.equal(a.status,200);assert.equal(a.body.batch.oid,p.oid);assert.equal(a.body.batch.price,12000);assert.equal(a.body.batch.items.length,2);
 const out=JSON.stringify(a.body);for(const secret of ['buyer_phone','buyer_name','token_hash',p.key,'123가4567','234나5678'])assert.ok(!out.includes(secret));
 assert.deepEqual(a.body.batch.items.map(x=>x.plate_last4).sort(),['4567','5678']);
 assert.equal((await signed(f,'audit-batch',{since:'2099-01-01 00:00:00'})).body.batch,null);
 const snapshot=()=>JSON.stringify({orders:f.db.prepare('SELECT * FROM orders').all(),parking:f.db.prepare('SELECT * FROM parking_orders').all(),notices:f.db.prepare('SELECT * FROM parking_notifications').all(),sms:f.db.prepare('SELECT * FROM parking_admin_sms').all()});
 const before=snapshot();t.mock.method(Date,'now',()=>Date.parse('2026-11-08T02:00:00+09:00'));assert.equal((await signed(f,'audit-batch',{since})).body.batch.oid,p.oid);assert.equal(snapshot(),before);
 f.db.prepare("INSERT INTO payapp_refunds VALUES('confirmed-partial',?,1000,datetime('now'))").run(p.oid);assert.equal((await signed(f,'audit-batch',{since})).body.batch,null);const pinned=await signed(f,'audit-batch',{since,oid:p.oid});assert.equal(pinned.body.batch.oid,p.oid);assert.equal(pinned.body.batch.refunded_amount,1000);assert.equal((await signed(f,'audit-batch',{since,oid:"bad'input"})).status,400);
 const body=JSON.stringify({time:Date.now(),action:'audit-batch',since});const {onRequest}=await import('../functions/api/parking/[[path]].js');assert.equal((await onRequest({env:f.env,params:{path:['automation','server']},request:new Request('https://megaspot.test/api/parking/automation/server',{method:'POST',body})})).status,403);
});

test('4~6시간권을 한 결제로 구매하면 차량별 금액과 유료 시간으로 정확히 처리한다',async t=>{
 const f=fixture(t);
 const vehicles=['4h','5h','6h'].map((ticket,i)=>{
  const plate='123가'+(4580+i);
  return {plate,plate_confirm:plate,ticket};
 });
 const config=await(await f.call('config')).json();
 assert.deepEqual(vehicles.map(v=>config.tickets[v.ticket].price),[16000,20000,24000]);
 const p=await buy(f,{vehicles});
 assert.equal(p.total,60000);
 assert.equal(f.sent().get('price'),'60000');
 await f.feedback(p);
 const feed=(await signed(f,'orders')).body.items;
 assert.equal(feed.length,3);
 for(const item of feed){
  const data={entry_id:item.checkout_entry_id,entry_at:'2026-11-03T13:00',plate_confirm:item.plate,confirm_entry:true,confirm_no_free:true};
  assert.equal((await signed(f,'claim',{oid:item.oid,data})).status,200);
  const claimed=(await signed(f,'order',{oid:item.oid})).body.order;
  assert.equal(claimed.free_hours,1);
  assert.equal(claimed.paid_hours,item.hours-1);
  const complete={confirm_free_applied:true,confirm_paid_applied:true,cost:claimed.paid_hours*3000};
  assert.equal((await signed(f,'complete',{oid:item.oid,data:complete})).status,200);
 }
 const receipt=await(await f.call('batches/'+p.oid,'GET',undefined,p.key)).json();
 assert.deepEqual(receipt.items.map(item=>item.ticket_label).sort(),['4시간권','5시간권','6시간권']);
 assert.ok(receipt.items.every(item=>item.status==='applied'));
});

test('미입차, 미확인 차량 포함 통합 구매, 미래 이용일은 주문과 결제창을 만들지 않는다',async t=>{
 const f=fixture(t);
 await f.call('admin/settings','PUT',{enabled:true},null,true);
 let checked=0;
 f.checkoutMock.reply=()=>{checked++;return Response.json({ok:false,code:'ENTRY_REQUIRED',unavailable:0},{status:409});};
 for(const request of [f.input(),two(f)]){
  const rejected=await f.call('prepare','POST',request);
  assert.equal(rejected.status,409);
  assert.equal((await rejected.json()).code,'ENTRY_REQUIRED');
 }
 const future=await f.call('prepare','POST',f.input({date:'2026-11-06'}));
 assert.equal(future.status,409);assert.equal((await future.json()).code,'PARKING_TODAY_ONLY');
 assert.equal(checked,2);
 f.checkoutMock.reply=()=>Response.json({ok:false},{status:503});
 assert.equal((await f.call('prepare','POST',f.input())).status,503);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM orders').get().n,0);
 assert.equal(f.sent(),undefined);
});
