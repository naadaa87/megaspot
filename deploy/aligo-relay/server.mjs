// Fixed-IP relay for Cloudflare Pages, behind the existing relay.naranhistory.com TLS host.
import { createHmac, timingSafeEqual, createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
// 문자 길이(바이트): 한글 등은 2바이트, 영문·숫자·기호는 1바이트로 셉니다. 90바이트 이하는 단문(SMS), 넘으면 장문(LMS).
export const smsBytes=s=>[...String(s||'')].reduce((n,c)=>n+(c.charCodeAt(0)>127?2:1),0);
const FIELDS={
  'socialfactory-admin/status':[],
  'socialfactory-admin/send':['receiver','msg'],
  'parking-admin/status':[],
  'parking-admin/send':['receiver','msg'],
  'parking-paid/send':['receiver','msg'],
  'parking-arrival/send':['receiver','msg'],
  'transaction/status':[],
  'transaction/customer/send':['receiver','msg'],
  'transaction/admin/send':['receiver','msg'],
  'host/send':['receiver','msg'],
  'member/status':[],
  'member/send':['receiver','msg'],
  'template/list':['tpl_code'],
  'history/detail':['mid','page','limit'],
  'sms/detail':['mid','page','page_size'],
  'alimtalk/send':['tpl_code','receiver_1','recvname_1','subject_1','message_1','button_1','fsubject_1','fmessage_1']
};
const PARKING_SMS = new Set(['UN_2583','UN_2586','UN_2587','UN_2588','UN_2589','UN_2591','UN_2592','UN_3966']);
const NEW_CUSTOMER_CODES=new Set(['UP_0445','UO_0282','UO_7437','UN_4761','UN_4762','UN_4763','UN_4764','UN_4765','UN_4766','UN_4767','UN_4768','UN_6619','UN_6620','UN_6621','UN_2935','UN_6623','UN_6624']);
const CUSTOMER_FALLBACK_CODES=new Set(['UN_2584','UN_3085','UN_3115','UN_2935','UN_2759','UN_2760','UN_2761','UN_8363',...NEW_CUSTOMER_CODES]);
export function relayLedger(db){
  db.exec('CREATE TABLE IF NOT EXISTS relay_requests(id TEXT PRIMARY KEY,hash TEXT NOT NULL,response TEXT,created_at INTEGER NOT NULL)');
  db.exec("CREATE INDEX IF NOT EXISTS relay_requests_mid ON relay_requests(CAST(json_extract(response,'$.info.mid') AS TEXT))");
  db.exec('CREATE TABLE IF NOT EXISTS relay_sms_mids(mid TEXT PRIMARY KEY,parent_mid TEXT NOT NULL)');
  return {
    get:id=>db.prepare('SELECT * FROM relay_requests WHERE id=?').get(id),
    ownsMid:mid=>!!db.prepare("SELECT id FROM relay_requests WHERE CAST(json_extract(response,'$.info.mid') AS TEXT)=? LIMIT 1").get(String(mid)),
    ownsSmsMid:mid=>!!db.prepare('SELECT mid FROM relay_sms_mids WHERE mid=?').get(String(mid)),
    rememberSms:(mid,parent)=>db.prepare('INSERT OR IGNORE INTO relay_sms_mids(mid,parent_mid) VALUES(?,?)').run(String(mid),String(parent)),
    claim(id,hash){try{db.prepare('INSERT INTO relay_requests(id,hash,created_at) VALUES(?,?,?)').run(id,hash,Date.now());return true;}catch{return false;}},
    complete:(id,response)=>db.prepare('UPDATE relay_requests SET response=? WHERE id=?').run(JSON.stringify(response),id)
  };
}
export async function relayRequest(request,env,ledger,upstream=fetch){
  if(new URL(request.url).pathname!=='/v1/aligo' || request.method!=='POST')return json({error:'Not found'},404);
  if(!env.ALIGO_RELAY_SECRET || env.ALIGO_RELAY_SECRET.length<32)return json({error:'Relay unavailable'},503);
  const raw=await request.text();if(raw.length>16000)return json({error:'Payload too large'},413);
  const actual=request.headers.get('X-Megaspot-Signature') || '',expected=createHmac('sha256',env.ALIGO_RELAY_SECRET).update(raw).digest('hex');
  if(!/^[a-f0-9]{64}$/.test(actual) || !timingSafeEqual(Buffer.from(actual),Buffer.from(expected)))return json({error:'Unauthorized'},401);
  let v;try{v=JSON.parse(raw);}catch{return json({error:'Invalid JSON'},400);}
  if(!Number.isFinite(v.time) || Math.abs(Date.now()-v.time)>60000 || !/^[a-f0-9-]{36}$/.test(v.request_id || ''))return json({error:'Expired request'},400);
  if(!Object.hasOwn(FIELDS,v.path) || !v.data || typeof v.data!=='object' || Array.isArray(v.data))return json({error:'Unsupported operation'},400);
  if(!env.ALIGO_API_KEY || !env.ALIGO_USERID || !env.ALIGO_SENDER_KEY || !env.ALIGO_SENDER)return json({error:'Provider not configured'},503);
  const adminReceivers=[...new Set((env.ALIGO_PARKING_ADMIN_RECEIVERS||'').split(',').map(s=>s.trim()).filter(s=>/^01[016789]\d{7,8}$/.test(s)))];
  const socialfactoryReceivers=[...new Set((env.SOCIALFACTORY_PARKING_ADMIN_RECEIVERS||'').split(',').map(s=>s.trim()).filter(s=>adminReceivers.includes(s)))];
  if(v.path==='socialfactory-admin/status')return json({ready:!!socialfactoryReceivers.length,receiver_last4:socialfactoryReceivers.map(s=>s.slice(-4))});
  if(v.path==='parking-admin/status')return json({ready:!!adminReceivers.length,receivers:adminReceivers});
  if(v.path==='transaction/status')return json({ready:true,deposit_intake:true});
  if(v.path==='member/status')return json({ready:true});   // 관리자 '회원 관리'의 문자 발송 경로가 이 서버에 있는지 확인
  const transactionCustomer=v.path==='transaction/customer/send',transactionAdmin=v.path==='transaction/admin/send';
  const transactionSMS=transactionCustomer||transactionAdmin;
  const socialfactorySMS=v.path==='socialfactory-admin/send',adminSMS=v.path==='parking-admin/send'||socialfactorySMS,paidSMS=v.path==='parking-paid/send',arrivalSMS=v.path==='parking-arrival/send',customerSMS=paidSMS||arrivalSMS,hostSMS=v.path==='host/send',memberSMS=v.path==='member/send',directSMS=adminSMS||customerSMS||transactionSMS||hostSMS||memberSMS;
  const sending=directSMS||v.path==='alimtalk/send';
  const data=Object.fromEntries(FIELDS[v.path].filter(k=>v.data[k]!=null).map(k=>[k,String(v.data[k])]));
  if(['history/detail','sms/detail'].includes(v.path) && !/^\d{1,30}$/.test(data.mid || ''))return json({error:'Invalid message ID'},400);
  if(v.path==='history/detail' && !ledger.ownsMid(data.mid))return json({error:'Message not owned by this relay'},403);
  if(v.path==='sms/detail' && !ledger.ownsSmsMid(data.mid))return json({error:'SMS not owned by this relay'},403);
  // 입점 호스트 알림톡 템플릿 코드는 서버 환경 변수 ALIGO_HOST_TEMPLATE_CODES(쉼표 구분)에 넣은 것만 허용합니다
  const hostCodes=new Set((env.ALIGO_HOST_TEMPLATE_CODES||'').split(',').map(s=>s.trim()).filter(s=>/^[A-Za-z0-9_-]{2,30}$/.test(s)));
  // 회원 안내 알림톡 템플릿 코드는 ALIGO_MEMBER_TEMPLATE_CODES(쉼표 구분)에 넣은 것만 허용합니다
  for(const c of (env.ALIGO_MEMBER_TEMPLATE_CODES||'').split(',').map(s=>s.trim()).filter(s=>/^[A-Za-z0-9_-]{2,30}$/.test(s)))hostCodes.add(c);
  if(['template/list','alimtalk/send'].includes(v.path) && !NEW_CUSTOMER_CODES.has(data.tpl_code) && !hostCodes.has(data.tpl_code) && !(env.ALIGO_TEMPLATE_CODES || 'UN_2584').split(',').map(s=>s.trim()).includes(data.tpl_code))return json({error:'Template not allowed'},403);
  const hash=createHash('sha256').update(JSON.stringify([v.path,data,env.ALIGO_USERID,env.ALIGO_SENDER_KEY])).digest('hex');
  const staffMessage=socialfactorySMS?socialfactoryReceivers.includes(data.receiver)&&/^\[소셜팩토리 주차권 (?:자동 등록 오류|잔액 부족)\]\n/.test(data.msg||'')&&data.msg.endsWith('https://socialfactory.co.kr/admin#parking'):/^\[메가스팟 주차권 (?:결제 완료|관리자 알림 시험|자동 등록 오류|잔액 부족|검증 완료|검증 확인 필요)\]\n/.test(data.msg||'')&&data.msg.endsWith('https://megaspot.kr/admin/#parking');
  if(adminSMS && (!adminReceivers.includes(data.receiver)||!staffMessage||data.msg.length>600))return json({error:'Unapproved staff recipient/message'},403);
  if(customerSMS && (!/^01[016789]\d{7,8}$/.test(data.receiver||'')||!data.msg?.startsWith(arrivalSMS?'[메가스팟 주차 등록 요청 접수]\n':'[메가스팟 주차권 결제 완료]\n')||data.msg.length>900||/#\{/.test(data.msg)||!data.msg.endsWith(arrivalSMS?'\n문의: https://pf.kakao.com/_LnxbmX/chat':'https://pf.kakao.com/_LnxbmX/chat')))return json({error:arrivalSMS?'Invalid parking arrival notice':'Invalid parking payment notice'},400);
  if(transactionSMS){
    const validReceiver=transactionAdmin?adminReceivers.includes(data.receiver):/^01[016789]\d{7,8}$/.test(data.receiver||'');
    const heading=transactionAdmin
      ? /^\[메가스팟 (?:문의 접수|예약 신청 접수|결제 완료 · 예약 확정 보류|잔금 미납 확인|보증금 미납 확인)\]\n/
      : /^\[메가스팟 (?:문의 접수|예약 신청 접수|결제 완료 · 예약 확정 보류|공간 예약 취소|이용료 환불 완료|주차권 부분 환불 완료)\]\n/;
    const end=transactionAdmin?'\nhttps://megaspot.kr/admin/#transaction-notifications':'\n문의: https://pf.kakao.com/_LnxbmX/chat';
    const depositIntake=transactionAdmin&&data.msg==='[메가스팟 보증금 확인 요청]\n환급 계좌 접수가 들어왔습니다. 관리자에서 확인해 주세요.\nhttps://megaspot.kr/admin/#deposit-refunds';
    const cardRefund=transactionAdmin&&/^\[메가스팟 카드 보증금 환급 조치 요청\]\n/.test(data.msg||'')&&data.msg.endsWith('\nhttps://megaspot.kr/admin/#deposit-refunds')&&data.msg.length<=600;
    if(!validReceiver||(!depositIntake&&!cardRefund&&(!heading.test(data.msg||'')||!data.msg.endsWith(end)||data.msg.length>600)))
      return json({error:'Invalid transaction notice'},400);
  }
  // 입점 호스트 알림(새 문의·견적 수락·입금 알림·취소·심사 결과·이용료): 정해진 머리말로 시작하고 호스트센터 주소로 끝나는 문자만 보냅니다.
  if(hostSMS && (!/^01[016789]\d{7,8}$/.test(data.receiver||'')||!(data.msg||'').startsWith('[메가스팟 호스트 알림]\n')||!/\nhttps:\/\/megaspot\.kr\/host\/center\/(?:#[A-Za-z0-9=-]{1,40})?$/.test(data.msg)||data.msg.length>600||/#\{/.test(data.msg)))return json({error:'Invalid host notice'},400);
  // 회원 안내·광고 문자(관리자 '회원 관리'): [메가스팟] 또는 (광고)[메가스팟]으로 시작. 광고는 수신거부 방법이 있어야 하고 밤 9시~아침 8시(한국 시각)에는 보내지 않습니다.
  if(memberSMS){
    const msg=data.msg||'',ad=msg.startsWith('(광고)[메가스팟]'),hour=new Date(Date.now()+9*3600e3).getUTCHours();
    if(!/^01[016789]\d{7,8}$/.test(data.receiver||'')||!(ad||msg.startsWith('[메가스팟]'))||msg.length>1000||/#\{/.test(msg))return json({error:'Invalid member message'},400);
    if(ad&&(!/수신거부/.test(msg)||hour>=21||hour<8))return json({error:'Advertising rule'},403);
  }
  const fallback=PARKING_SMS.has(data.tpl_code)||(CUSTOMER_FALLBACK_CODES.has(data.tpl_code)||hostCodes.has(data.tpl_code))&&!!data.fmessage_1;
  if(sending){
    if(!directSMS && (!/^01[016789]\d{7,8}$/.test(data.receiver_1 || '') || !data.message_1 || data.message_1.length>1000 || !data.subject_1))return json({error:'Invalid recipient/message'},400);
    if(fallback && (!data.fmessage_1 || data.fmessage_1.length>900 || /#\{/.test(data.fmessage_1)))return json({error:'Parking SMS fallback required'},400);
    const old=ledger.get(v.request_id);
    if(old){if(old.hash!==hash)return json({error:'Request ID reused'},409);return old.response?json(JSON.parse(old.response)):json({error:'Delivery outcome requires review'},409);}
    // Durable reservation survives process restarts and uncertain HTTP outcomes.
    if(!ledger.claim(v.request_id,hash))return json({error:'Delivery outcome requires review'},409);
    if(!fallback){delete data.fmessage_1;delete data.fsubject_1;}
    Object.assign(data,directSMS?{sender:env.ALIGO_SENDER,msg_type:memberSMS&&smsBytes(data.msg)<=90?'SMS':'LMS',title:memberSMS?(data.msg.startsWith('(광고)')?'(광고) 메가스팟':'메가스팟 안내'):hostSMS?'메가스팟 호스트 알림':transactionSMS?'메가스팟 거래 안내':socialfactorySMS?'소셜팩토리 주차권 관리자 알림':arrivalSMS?'메가스팟 주차 등록 요청 접수':customerSMS?'메가스팟 주차권 결제 완료':'메가스팟 주차권 관리자 알림',testmode_yn:'N'}:{sender:env.ALIGO_SENDER,failover:fallback?'Y':'N',testMode:'N'});
  }
  const smsQuery=v.path==='sms/detail';
  const body=new URLSearchParams((smsQuery||directSMS)?{...data,key:env.ALIGO_API_KEY,user_id:env.ALIGO_USERID}:{...data,apikey:env.ALIGO_API_KEY,userid:env.ALIGO_USERID});
  if(['template/list','alimtalk/send'].includes(v.path))body.set('senderkey',env.ALIGO_SENDER_KEY);
  try{
    const response=await upstream(smsQuery?'https://apis.aligo.in/sms_list/':directSMS?'https://apis.aligo.in/send/':'https://kakaoapi.aligo.in/akv10/'+v.path+'/',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body,signal:AbortSignal.timeout(9000),redirect:'error'});
    if(!response.ok)throw Error('Upstream unavailable');
    const result=await response.json();
    if(v.path==='history/detail' && Number(result.code)===0){for(const x of result.list||[]){if(x.type==='AT' && /^\d+$/.test(String(x.smid||'')) && Number(x.smid)>0)ledger.rememberSms(x.smid,data.mid);}}
    if(v.path==='template/list' && Array.isArray(result.list))result.list=result.list.filter(t=>t.templtCode===data.tpl_code);
    if(directSMS && Number(result.result_code)===1 && result.msg_id)ledger.rememberSms(result.msg_id,result.msg_id);
    if(sending)ledger.complete(v.request_id,result);
    return json(result);
  }catch{return json({error:'Upstream outcome unknown; do not retry sending'},502);}
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  for(const k of ['ALIGO_API_KEY','ALIGO_USERID','ALIGO_SENDER_KEY','ALIGO_SENDER','ALIGO_RELAY_SECRET'])if(!process.env[k])throw Error('Missing server setting: '+k);
  const dbPath=process.env.ALIGO_RELAY_DB || './data/aligo-relay.sqlite';mkdirSync(dirname(dbPath),{recursive:true});const ledger=relayLedger(new DatabaseSync(dbPath));
  createServer(async(req,res)=>{
    try{
      let body='';for await(const chunk of req){body+=chunk;if(body.length>16000){res.writeHead(413);res.end();return;}}
      const response=await relayRequest(new Request('http://relay.local'+req.url,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body})}),process.env,ledger);
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());
    }catch{res.writeHead(500);res.end('Relay unavailable');}
  }).listen(Number(process.env.PORT || 8787),'127.0.0.1');
}
