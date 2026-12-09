import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './helpers/admin-fixture.mjs';
import {cardRefundNoticeDay,queueCardRefundNotices,currentCardRefundNotice} from '../functions/api/_card_deposit_notices.js';
import {CARD_DEPOSIT_CUSTOMER,CARD_DEPOSIT_ADMIN,CARD_DEPOSIT_TEMPLATE} from '../functions/api/_card_deposit_notice_template.js';
import {transactionNoticeTick,transactionMessage} from '../functions/api/_transaction_notifications.js';

function setup(t,method='card'){
 const f=fixture({booking:true,date:'2026-12-08'});t.after(()=>f.db.close());
 const {db}=f;
 db.prepare("INSERT INTO booking_deposit_methods(booking_code,method,updated_at) VALUES('BK-TEST',?,datetime('now'))").run(method);
 db.exec(`INSERT INTO settings VALUES('parking_admin_alerts','{"phones":["01011112222"]}',datetime('now'));
  INSERT INTO inquiry_checks(ref,checks,updated_at) VALUES('MS-TEST','{"guarantee_paid":true}',datetime('now')); `);
 return {...f,items:()=>db.prepare("SELECT * FROM transaction_notifications WHERE kind LIKE 'deposit_card_refund_%' ORDER BY id").all()};
}

test('카드 보증금 납부 확인 고객과 운영자는 이용 종료 다음 날 오전 10시부터 각각 한 번 대기',async t=>{
 const f=setup(t);const date=t.mock.method(Date,'now',()=>Date.parse('2026-12-09T09:59:00+09:00'));
 await queueCardRefundNotices(f.env);assert.equal(f.items().length,0);
 date.mock.mockImplementation(()=>Date.parse('2026-12-09T10:00:00+09:00'));
 await queueCardRefundNotices(f.env);await queueCardRefundNotices(f.env);
 assert.deepEqual(f.items().map(r=>[r.kind,r.audience]),[[CARD_DEPOSIT_CUSTOMER,'customer'],[CARD_DEPOSIT_ADMIN,'admin']]);
 const [,admin]=f.items();
 assert.ok(await currentCardRefundNotice(f.env,admin,admin.receiver));
 f.db.exec("INSERT INTO booking_refunds(booking_code,amount,state,created_at,updated_at) VALUES('BK-TEST',150000,'completed',datetime('now'),datetime('now'))");
 assert.equal(await currentCardRefundNotice(f.env,admin,admin.receiver),null);
 assert.ok(await currentCardRefundNotice(f.env,f.items()[0],f.items()[0].receiver.replace(/-/g,'')));
 assert.equal(cardRefundNoticeDay({date:'2026-12-08',start_h:18,end_h:31}),'2026-12-10');
});

test('계좌이체·취소·이용 후 그 다음 날이 지난 건은 보내지 않는다',async t=>{
 const f=setup(t,'bank');const date=t.mock.method(Date,'now',()=>Date.parse('2026-12-09T10:10:00+09:00'));
 await queueCardRefundNotices(f.env);assert.equal(f.items().length,0);
 f.db.exec("UPDATE booking_deposit_methods SET method='card'; UPDATE bookings SET status='cancelled'");
 await queueCardRefundNotices(f.env);assert.equal(f.items().length,0);
 f.db.exec("UPDATE bookings SET status='confirmed'");
 date.mock.mockImplementation(()=>Date.parse('2026-12-10T10:10:00+09:00'));
 await queueCardRefundNotices(f.env);assert.equal(f.items().length,0);
});

test('검수 대기이면 운영자 문자만 보내고 승인 확인 후 고객 알림톡과 대체 문구를 적용',async t=>{
 const f=setup(t);t.mock.method(Date,'now',()=>Date.parse('2026-12-09T10:00:00+09:00'));
 Object.assign(f.env,{ALIGO_LIVE_ENABLED:'true',ALIGO_RELAY_URL:'https://relay.naranhistory.com/megaspot/aligo',ALIGO_RELAY_SECRET:'x'.repeat(32),ALIGO_SENDER_KEY:'test-profile'});
 let approved=false;const sent=[];
 t.mock.method(globalThis,'fetch',async (_,opt)=>{
  const request=JSON.parse(opt.body);
  if(request.path==='transaction/status')return Response.json({ready:true});
  if(request.path==='template/list')return Response.json({code:0,list:[{templtCode:CARD_DEPOSIT_TEMPLATE.code,templtContent:CARD_DEPOSIT_TEMPLATE.content,buttons:[],senderKey:'test-profile',status:'R',inspStatus:approved?'APR':'REQ'}]});
  sent.push(request);
  if(request.path==='transaction/admin/send')return Response.json({result_code:1,msg_id:'421',success_cnt:1,error_cnt:0});
  assert.equal(request.path,'alimtalk/send');
  return Response.json({code:0,info:{mid:'501',scnt:1,fcnt:0}});
 });
 await transactionNoticeTick(f.env);
 assert.deepEqual(sent.map(r=>r.path),['transaction/admin/send']);
 assert.match(sent[0].data.msg,/페이앱에서 보증금 카드 결제를 취소/);
 assert.equal(f.items()[0].status,'queued');
 approved=true;await transactionNoticeTick(f.env);
 const {data}=sent[1];
 assert.equal(data.tpl_code,CARD_DEPOSIT_TEMPLATE.code);
 assert.match(data.message_1,/영업일 기준 약 3~7일/);
 assert.match(data.message_1,/이용일: 2026-12-08/);
 assert.doesNotMatch(data.message_1,/#\{/);
 assert.equal(data.fmessage_1,data.message_1);
 assert.equal(f.items()[0].status,'accepted');
 assert.equal(transactionMessage({...f.items()[0],visit_date:'2026-12-08'}),data.message_1);
});
