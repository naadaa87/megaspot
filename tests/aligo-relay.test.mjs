import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac,randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { relayRequest,relayLedger } from '../deploy/aligo-relay/server.mjs';
function fixture(t){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());const ledger=relayLedger(db),env={ALIGO_RELAY_SECRET:'test-relay-secret-at-least-32-characters',ALIGO_API_KEY:'server-only-key',ALIGO_USERID:'server-user',ALIGO_SENDER_KEY:'megaspot-profile',ALIGO_SENDER:'01012345678'};
  const calls=[];let failure=false;
  async function upstream(url,opts){calls.push({url,body:new URLSearchParams(opts.body)});if(failure)throw Error('connection lost');return Response.json({code:0,info:{mid:'100',scnt:1,fcnt:0}});}
  function request(v,secret=env.ALIGO_RELAY_SECRET){const raw=JSON.stringify(v);return new Request('https://aligo.megaspot.kr/v1/aligo',{method:'POST',headers:{'Content-Type':'application/json','X-Megaspot-Signature':createHmac('sha256',secret).update(raw).digest('hex')},body:raw});}
  const send=(v,secret)=>relayRequest(request(v,secret),env,ledger,upstream);
  const input=(overrides={})=>({path:'alimtalk/send',data:{tpl_code:'UN_2584',receiver_1:'01011112222',subject_1:'안내',message_1:'예약 안내',button_1:'{}'},request_id:randomUUID(),time:Date.now(),...overrides});
  return {db,env,ledger,calls,request,send,input,fail:()=>failure=true};
}
test('알리고 인증정보는 서버 값만 사용하고 대체 문자·다른 채널 입력은 무시',async t=>{
  const f=fixture(t),v=f.input();Object.assign(v.data,{apikey:'attacker',userid:'other',senderkey:'other-profile',sender:'other',failover:'Y',receiver_2:'01099998888'});assert.equal((await f.send(v)).status,200);
  const b=f.calls[0].body;assert.equal(b.get('apikey'),'server-only-key');assert.equal(b.get('senderkey'),'megaspot-profile');assert.equal(b.get('sender'),'01012345678');assert.equal(b.get('failover'),'N');assert.equal(b.get('receiver_2'),null);
});
test('HMAC 서명·요청 유효시간·허용 API와 템플릿을 검사',async t=>{
  const f=fixture(t);assert.equal((await f.send(f.input(),'wrong')).status,401);assert.equal((await f.send(f.input({time:Date.now()-120000}))).status,400);assert.equal((await f.send(f.input({path:'template/del'}))).status,400);
  const v=f.input();v.data.tpl_code='OTHER';assert.equal((await f.send(v)).status,403);assert.equal(f.calls.length,0);
});
test('같은 요청 ID는 지속 원장에서 기존 결과를 반환하고 재시작 후에도 다시 전송하지 않는다',async t=>{
  const f=fixture(t),v=f.input();await f.send(v);const r=await f.send(v);assert.equal((await r.json()).info.mid,'100');
  assert.equal((await relayRequest(f.request(v),f.env,relayLedger(f.db),()=>assert.fail('duplicate'))).status,200);assert.equal(f.calls.length,1);
  v.data.message_1='다른 내용';assert.equal((await f.send(v)).status,409);
});
test('응답 불명은 원장 잠금을 유지하고 같은 ID 재요청으로 발송하지 않는다',async t=>{
  const f=fixture(t),v=f.input();f.fail();assert.equal((await f.send(v)).status,502);assert.equal((await f.send(v)).status,409);assert.equal(f.calls.length,1);
});
test('결과·템플릿 조회만 허용하고 임의 URL·추가 수신자 전달은 불가',async t=>{
  const f=fixture(t);await f.send(f.input());await f.send(f.input({path:'history/detail',data:{mid:'100',apikey:'wrong',url:'https://evil.test'}}));assert.equal(f.calls[1].url,'https://kakaoapi.aligo.in/akv10/history/detail/');assert.equal(f.calls[1].body.get('url'),null);
  assert.equal((await f.send(f.input({path:'history/detail',data:{mid:'not-a-mid'}}))).status,400);
  await f.send(f.input({path:'template/list',data:{tpl_code:'UN_2584'}}));assert.equal(f.calls[2].body.get('senderkey'),'megaspot-profile');
});
test('이 연결 서버에서 생성하지 않은 다른 서비스의 전송 내역은 조회하지 않는다',async t=>{
  const f=fixture(t);assert.equal((await f.send(f.input({path:'history/detail',data:{mid:'999999'}}))).status,403);assert.equal(f.calls.length,0);
});
test('승인된 주차 7종만 대체 문자를 켜며 본문 누락·변수 미치환 요청은 차단',async t=>{
 const f=fixture(t);f.env.ALIGO_TEMPLATE_CODES='UN_2584,UN_2583';const v=f.input();v.data.tpl_code='UN_2583';assert.equal((await f.send(v)).status,400);
 v.data.fmessage_1='주차권 안내 #{주문번호}';assert.equal((await f.send(v)).status,400);
 v.data.fmessage_1='주차권 결제 완료 MS001';v.data.fsubject_1='메가스팟';assert.equal((await f.send(v)).status,200);assert.equal(f.calls[0].body.get('failover'),'Y');assert.equal(f.calls[0].body.get('fmessage_1'),v.data.fmessage_1);
});
test('이 서버의 알림톡 결과에서 확인된 SMS 대체 메시지 ID만 결과 조회 허용',async t=>{
 const f=fixture(t);await f.send(f.input());const request=f.request(f.input({path:'history/detail',data:{mid:'100'}}));
 await relayRequest(request,f.env,f.ledger,async()=>Response.json({code:0,list:[{type:'AT',smid:'555'}]}));assert.equal(f.ledger.ownsSmsMid('555'),true);assert.equal(f.ledger.ownsSmsMid('777'),false);
 assert.equal((await f.send(f.input({path:'sms/detail',data:{mid:'100'}}))).status,403);
 await f.send(f.input({path:'sms/detail',data:{mid:'555'}}));const q=f.calls.at(-1);assert.equal(q.url,'https://apis.aligo.in/sms_list/');assert.equal(q.body.get('key'),'server-only-key');assert.equal(q.body.get('user_id'),'server-user');assert.equal(q.body.get('apikey'),null);
});

test('기업은행 보증금 템플릿은 명시적 허용 목록을 유지하고 치환된 대체 문자만 전달한다',async t=>{
 const f=fixture(t),v=f.input();v.data.tpl_code='UN_8363';
 assert.equal((await f.send(v)).status,403);assert.equal(f.calls.length,0);
 f.env.ALIGO_TEMPLATE_CODES='UN_2759,UN_8363';
 assert.equal((await f.send(f.input({path:'template/list',data:{tpl_code:'UN_8363'}}))).status,200);
 const bad=f.input();Object.assign(bad.data,{tpl_code:'UN_8363',fmessage_1:'보증금 #{보증금액}원'});
 assert.equal((await f.send(bad)).status,400);assert.equal(f.calls.length,1);
 Object.assign(v.data,{fsubject_1:'메가스팟 보증금 안내',fmessage_1:'보증금 150,000원 · 기업은행 064-179058-04018 · 주식회사 지유공간개발'});
 assert.equal((await f.send(v)).status,200);const b=f.calls.at(-1).body;
 assert.equal(b.get('tpl_code'),'UN_8363');assert.equal(b.get('failover'),'Y');assert.equal(b.get('fmessage_1'),v.data.fmessage_1);assert.equal(b.get('senderkey'),f.env.ALIGO_SENDER_KEY);
 const noFallback=f.input();noFallback.data.tpl_code='UN_8363';
 assert.equal((await f.send(noFallback)).status,200);assert.equal(f.calls.at(-1).body.get('failover'),'N');assert.equal(f.calls.at(-1).body.get('fmessage_1'),null);
});

test('관리자 문자는 명시적으로 승인된 번호에만 LMS 발송하고 중복·응답 불명을 잠근다',async t=>{
 const f=fixture(t);f.env.ALIGO_PARKING_ADMIN_RECEIVERS='01011112222,01033334444';
 const v=f.input({path:'parking-admin/send',data:{receiver:'01099998888',msg:'[메가스팟 주차권 결제 완료]\n차량 확인\nhttps://megaspot.kr/admin/#parking'}});
 assert.equal((await f.send(v)).status,403);v.data.receiver='01011112222';
 const upstream=async(url,opts)=>{f.calls.push({url,body:new URLSearchParams(opts.body)});return Response.json({result_code:1,msg_id:'777',success_cnt:1,error_cnt:0});};
 assert.equal((await relayRequest(f.request(v),f.env,f.ledger,upstream)).status,200);
 const b=f.calls[0].body;assert.equal(f.calls[0].url,'https://apis.aligo.in/send/');assert.equal(b.get('key'),'server-only-key');assert.equal(b.get('user_id'),'server-user');assert.equal(b.get('msg_type'),'LMS');assert.equal(b.get('testmode_yn'),'N');assert.equal(b.get('senderkey'),null);assert.ok(f.ledger.ownsSmsMid('777'));
 await relayRequest(f.request(v),f.env,f.ledger,()=>assert.fail('duplicate'));v.request_id=randomUUID();v.data.msg='다른 메시지';assert.equal((await f.send(v)).status,403);
});

test('아마노 등록 오류·잔액 부족 문자도 승인 관리자 번호와 고정 링크만 허용한다',async t=>{
 const f=fixture(t);f.env.ALIGO_PARKING_ADMIN_RECEIVERS='01011112222';for(const kind of ['자동 등록 오류','잔액 부족']){const v=f.input({path:'parking-admin/send',data:{receiver:'01011112222',msg:'[메가스팟 주차권 '+kind+']\n관리자 확인 필요\nhttps://megaspot.kr/admin/#parking'}});assert.equal((await f.send(v)).status,200);v.request_id=randomUUID();v.data.receiver='01099998888';assert.equal((await f.send(v)).status,403);}
});

test('승인된 결제 안내 LMS는 고정 발신번호로 보내고 동일 요청을 중복 발송하지 않는다',async t=>{const f=fixture(t),msg='[메가스팟 주차권 결제 완료]\n평일 야간 자동 등록\n문의: https://pf.kakao.com/_LnxbmX/chat',v=f.input({path:'parking-paid/send',data:{receiver:'01011112222',msg,sender:'other',key:'bad'}});await f.send(v);await f.send(v);assert.equal(f.calls.length,1);assert.equal(f.calls[0].url,'https://apis.aligo.in/send/');assert.equal(f.calls[0].body.get('receiver'),'01011112222');assert.equal(f.calls[0].body.get('sender'),f.env.ALIGO_SENDER);assert.equal(f.calls[0].body.get('msg_type'),'LMS');assert.equal(f.calls[0].body.get('key'),f.env.ALIGO_API_KEY);for(const bad of ['광고 안내',msg.replace('010','')+' extra',msg+' #{남은변수}'])assert.equal((await f.send(f.input({path:'parking-paid/send',data:{receiver:'01011112222',msg:bad}}))).status,400);});

const arrivalMessage='[메가스팟 주차 등록 요청 접수]\n실제 입차 자동 확인 · 최대 약 5분 · 등록 완료 확인 후 출차\n문의: https://pf.kakao.com/_LnxbmX/chat';
test('입차 안내 전용 LMS는 고정 발신자·허용 필드·서명·지속 중복 잠금으로만 발송한다',async t=>{
 const f=fixture(t),v=f.input({path:'parking-arrival/send',data:{receiver:'01011112222',msg:arrivalMessage,sender:'other',key:'bad',receiver_2:'01099998888',url:'https://evil.test'}});
 assert.equal((await f.send(v,'wrong-secret')).status,401);assert.equal(f.calls.length,0);
 const upstream=async(url,opts)=>{f.calls.push({url,body:new URLSearchParams(opts.body)});return Response.json({result_code:1,msg_id:'888',success_cnt:1,error_cnt:0});};
 assert.equal((await relayRequest(f.request(v),f.env,f.ledger,upstream)).status,200);
 const call=f.calls[0],body=call.body;assert.equal(call.url,'https://apis.aligo.in/send/');assert.equal(body.get('receiver'),'01011112222');assert.equal(body.get('sender'),f.env.ALIGO_SENDER);assert.equal(body.get('msg_type'),'LMS');assert.equal(body.get('title'),'메가스팟 주차 등록 요청 접수');assert.equal(body.get('key'),f.env.ALIGO_API_KEY);assert.equal(body.get('receiver_2'),null);assert.equal(body.get('url'),null);assert.equal(body.get('senderkey'),null);assert.equal(f.ledger.ownsSmsMid('888'),true);
 assert.equal((await relayRequest(f.request(v),f.env,relayLedger(f.db),()=>assert.fail('duplicate after restart'))).status,200);assert.equal(f.calls.length,1);
 v.data.msg=arrivalMessage.replace('5분','약 5분');assert.equal((await f.send(v)).status,409);
});
test('입차 LMS는 입차 접수 접두어·문의 접미어·900자·변수 치환·휴대폰 형식을 제한한다',async t=>{
 const f=fixture(t);
 for(const msg of [undefined,'광고 안내',arrivalMessage.replace('등록 요청 접수','결제 완료'),arrivalMessage+' extra',arrivalMessage.replace('\n문의: ','\n'),arrivalMessage.replace('자동 확인','#{미치환}'),arrivalMessage.replace('자동 확인','가'.repeat(901))]){
  assert.equal((await f.send(f.input({path:'parking-arrival/send',data:{receiver:'01011112222',msg}}))).status,400);
 }
 for(const receiver of ['0211112222','+821011112222','010-1111-2222','01011112222222',''])assert.equal((await f.send(f.input({path:'parking-arrival/send',data:{receiver,msg:arrivalMessage}}))).status,400);
 assert.equal(f.calls.length,0);
});
test('입차 문자 통신 불명은 재시작 후에도 다시 발송하지 않는다',async t=>{
 const f=fixture(t),v=f.input({path:'parking-arrival/send',data:{receiver:'01011112222',msg:arrivalMessage}});f.fail();
 assert.equal((await f.send(v)).status,502);
 assert.equal((await relayRequest(f.request(v),f.env,relayLedger(f.db),()=>assert.fail('retry after unknown'))).status,409);assert.equal(f.calls.length,1);
});

test('운영 중인 소셜팩토리 관리자 경로와 수신자 교집합·전용 본문 제한을 유지한다',async t=>{
 const f=fixture(t);f.env.ALIGO_PARKING_ADMIN_RECEIVERS='01011112222,01033334444';f.env.SOCIALFACTORY_PARKING_ADMIN_RECEIVERS='01011112222,01099998888';
 const status=await f.send(f.input({path:'socialfactory-admin/status',data:{}}));assert.deepEqual(await status.json(),{ready:true,receiver_last4:['2222']});assert.equal(f.calls.length,0);
 const msg='[소셜팩토리 주차권 자동 등록 오류]\n운영 확인 필요\nhttps://socialfactory.co.kr/admin#parking';
 for(const receiver of ['01033334444','01099998888'])assert.equal((await f.send(f.input({path:'socialfactory-admin/send',data:{receiver,msg}}))).status,403);
 for(const invalid of [msg.replace('소셜팩토리','메가스팟'),msg.replace('자동 등록 오류','결제 완료'),msg.replace('socialfactory.co.kr/admin#parking','evil.test'),msg+'x'])assert.equal((await f.send(f.input({path:'socialfactory-admin/send',data:{receiver:'01011112222',msg:invalid}}))).status,403);
 const valid=f.input({path:'socialfactory-admin/send',data:{receiver:'01011112222',msg}});assert.equal((await f.send(valid)).status,200);assert.equal(f.calls.length,1);assert.equal(f.calls[0].body.get('title'),'소셜팩토리 주차권 관리자 알림');await f.send(valid);assert.equal(f.calls.length,1);
});

test('실주문 검증 결과 두 종류는 기존 승인 관리자·고정 링크·지속 중복 방지를 유지한다',async t=>{const f=fixture(t);f.env.ALIGO_PARKING_ADMIN_RECEIVERS='01011112222';for(const kind of ['검증 완료','검증 확인 필요']){const v=f.input({path:'parking-admin/send',data:{receiver:'01011112222',msg:'[메가스팟 주차권 '+kind+']\n실제 주문 확인 결과\nhttps://megaspot.kr/admin/#parking'}});assert.equal((await f.send(v)).status,200);assert.equal((await f.send(v)).status,200);v.request_id=randomUUID();v.data.receiver='01099998888';assert.equal((await f.send(v)).status,403);}assert.equal(f.calls.length,2);});

test('입점 호스트 알림은 정해진 머리말·호스트센터 주소로 끝나는 문자만 휴대폰 번호로 보낸다',async t=>{
 const f=fixture(t),msg='[메가스팟 호스트 알림]\n‘성수 그랜드홀’ 공간에 새 문의가 들어왔습니다.\n이용일 12월 5일(토) · 80명\n예약번호 HB-2611-ABCD\nhttps://megaspot.kr/host/center/#b=HB-2611-ABCD';
 const send=(data)=>f.send(f.input({path:'host/send',data}));
 for(const invalid of [msg.replace('호스트 알림','공지'),msg.replace('megaspot.kr/host/center/','evil.test/'),msg+'\n추가 문구',msg.replace('#b=HB-2611-ABCD','?next=https://evil.test'),msg.replace('새 문의','#{변수}'),msg.replace('이용일','가'.repeat(600))])assert.equal((await send({receiver:'01011112222',msg:invalid})).status,400);
 for(const receiver of ['0212345678','010111','+821011112222'])assert.equal((await send({receiver,msg})).status,400);
 assert.equal(f.calls.length,0);
 const valid=f.input({path:'host/send',data:{receiver:'01011112222',msg,sender:'other',title:'다른 제목',receiver_2:'01099998888'}});
 assert.equal((await f.send(valid)).status,200);const b=f.calls[0].body;assert.equal(f.calls[0].url,'https://apis.aligo.in/send/');
 assert.equal(b.get('title'),'메가스팟 호스트 알림');assert.equal(b.get('msg_type'),'LMS');assert.equal(b.get('sender'),'01012345678');assert.equal(b.get('receiver'),'01011112222');assert.equal(b.get('receiver_2'),null);assert.equal(b.get('key'),'server-only-key');
 await f.send(valid);assert.equal(f.calls.length,1,'같은 요청 ID는 다시 보내지 않음');
 assert.equal((await send({receiver:'01011112222',msg:msg.replace('#b=HB-2611-ABCD','')})).status,200,'주소 뒤 위치 표시는 없어도 됨');
});

test('환급 계좌 접수 문자는 허용된 담당자에게 고정된 내부 안내로만 전송한다',async t=>{
 const f=fixture(t);
 f.env.ALIGO_PARKING_ADMIN_RECEIVERS='01011112222';
 const {DEPOSIT_INTAKE_MESSAGE}=await import('../functions/api/_deposit_intake.js');
 const send=(receiver,msg)=>f.send(f.input({path:'transaction/admin/send',data:{receiver,msg}}));
 assert.equal((await send('01099999999',DEPOSIT_INTAKE_MESSAGE)).status,400);
 assert.equal((await send('01011112222',DEPOSIT_INTAKE_MESSAGE+'\n고객명')).status,400);
 assert.equal((await send('01011112222',DEPOSIT_INTAKE_MESSAGE)).status,200);
 assert.equal(f.calls.length,1);
});

test('카드 보증금 안내에는 대체 문자를 쓰고 환급 요청 문자는 지정 운영자에게만 허용',async t=>{
 const f=fixture(t);f.env.ALIGO_PARKING_ADMIN_RECEIVERS='01011112222';
 const v=f.input();
 Object.assign(v.data,{tpl_code:'UP_0445',fmessage_1:'카드 보증금 환급 안내'});
 assert.equal((await f.send(v)).status,200);
 assert.equal(f.calls[0].body.get('failover'),'Y');
 const msg='[메가스팟 카드 보증금 환급 조치 요청]\n예약번호: BK-TEST\nhttps://megaspot.kr/admin/#deposit-refunds';
 const admin=receiver=>f.input({path:'transaction/admin/send',data:{receiver,msg}});
 assert.equal((await f.send(admin('01099999999'))).status,400);
 assert.equal((await f.send(admin('01011112222'))).status,200);
});
