import {json,err,readJson,str,isDate,isEmail,now,kstToday,SPACES,randomToken,sha256,sameOrigin,log,clientIp,tooMany,hit} from './_lib.js';
import {payappConfig,payappFeedbackConfig,requestPayment,cancelPendingPayment,payappUrl,equalSecret} from './_payapp.js';
import {recordPayappRefund} from './_payapp_refunds.js';
import {legacyPaymentSql,legacyHandledSql,settlementFor} from './_settlement.js';
import {inquirySettlement} from './_inquiry_receipts.js';
import {refundAmountSql} from './_payapp_refund_history.js';
import {FOOD_SPACE,foodReservationFeeSql} from './_food_booking.js';

const SERVICES={rental:'대관비',catering:'출장뷔페',other:'기타 이용료'},PURPOSES={deposit:'예약금',balance:'잔금',full:'전액'};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,TOKEN=/^[A-Za-z0-9_-]{43}$/;
const changes=r=>Number(r?.meta?.changes??r?.changes??0),parse=s=>{try{return JSON.parse(s||'{}')||{};}catch{return {};}};
const REF=/^[A-Z0-9-]{1,40}$/;
const snapshot=b=>JSON.stringify([b.booking_code,b.status,b.customer_name,b.phone,b.space_id,b.date,b.start_h,b.end_h,b.headcount,b.amount,b.inquiry_ref]);
const snapshotSql=a=>`json_array(${a}.booking_code,${a}.status,${a}.customer_name,${a}.phone,${a}.space_id,${a}.date,${a}.start_h,${a}.end_h,${a}.headcount,${a}.amount,${a}.inquiry_ref)`;
const OPEN_INQUIRIES="('문의 접수','조건 확인','견적 발송','결제 대기')";
const BILLABLE_INQUIRIES="('문의 접수','조건 확인','견적 발송','결제 대기','예약 확정','이용 완료')";
const BILLABLE_BOOKINGS="('confirmed','completed')";
const phoneSql=column=>`REPLACE(REPLACE(COALESCE(${column},''),'-',''),' ','')`;
const inquiryHours=key=>`json_extract(CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END,'$.${key}')`;
const normalizedHour=key=>`CASE WHEN typeof(${inquiryHours(key)}) IN ('integer','real') THEN CAST(${inquiryHours(key)} AS REAL) END`;
const inquirySnapshot=`json_array(i.ref,i.name,${phoneSql('i.phone')},i.space_id,i.event_date,i.headcount,${normalizedHour('start_h')},${normalizedHour('end_h')})`;
const noOwner=`NOT EXISTS(SELECT 1 FROM inquiry_payment_owners p WHERE p.inquiry_ref=i.ref AND p.booking_code IS NOT NULL)`;
const noBooking=`NOT EXISTS(SELECT 1 FROM bookings b WHERE b.inquiry_ref=i.ref AND b.status<>'cancelled') AND ${noOwner}`;
const METADATA=['event_date','space_id','headcount','start_h','end_h'];
const SELECT=`SELECT l.*,o.status AS order_status,o.buyer_phone,o.result_msg,p.merchant_userid,p.mul_no AS payment_no,
 (SELECT COALESCE(SUM(amount),0) FROM payapp_refunds r WHERE r.oid=l.order_oid) AS refunded_amount
 FROM payment_links l LEFT JOIN orders o ON o.oid=l.order_oid LEFT JOIN payapp_payments p ON p.oid=l.order_oid`;
const pending=()=>err('이미 요청한 결제의 결과를 확인하고 있습니다. 중복 결제하지 말고 잠시 후 다시 확인하거나 운영팀에 문의해 주세요.',409,'PAYMENT_PENDING');
const inquiryChanged=(admin=false)=>err(admin?'문의 또는 연결 예약이 변경되었습니다. 검색 결과에서 문의를 다시 선택해 주세요.':'문의 또는 연결 예약이 변경되었습니다. 담당자에게 새 결제 링크를 요청해 주세요.',409,'INQUIRY_CHANGED');
function text(value,max){return typeof value==='string'&&value.trim().length<=max?value.trim():'';}
const optionalInt=(v,min,max)=>v==null||v===''?null:Number.isSafeInteger(v)&&v>=min&&v<=max?v:NaN;
const hour=(v,min,max)=>v==null||v===''?null:typeof v==='number'&&Number.isFinite(v)&&Number.isInteger(v*2)&&v>=min&&v<=max?v:NaN;
function eventDetails(row){
 const start=hour(row.start_h,0,30.5),end=hour(row.end_h,0.5,31),time=Number.isFinite(start)&&Number.isFinite(end)&&end>start;
 return {event_date:isDate(row.event_date)?row.event_date:null,space_id:Object.hasOwn(SPACES,row.space_id)?row.space_id:null,
  headcount:optionalInt(row.headcount,1,10000)||null,start_h:time?start:null,end_h:time?end:null};
}
function linkDetails(d,source){
 const stored=eventDetails(source);
 return Object.fromEntries(METADATA.map(key=>[key,d[key]??stored[key]]));
}
function inquiryGuard(link,{unbooked=false}={}){
 const statuses=unbooked?OPEN_INQUIRIES:BILLABLE_INQUIRIES;
 return {sql:`EXISTS(SELECT 1 FROM inquiries i WHERE i.ref=? AND i.status IN ${statuses} AND ${inquirySnapshot}=?${unbooked?` AND ${noBooking}`:''})`,
  args:[link.inquiry_ref,link.inquiry_snapshot]};
}
function bookingTarget(link){
 if(link.service!=='rental')return null;
 if(link.booking_code){
  const conditions=[`b.booking_code=?`,`${snapshotSql('b')}=?`],args=[link.booking_code,link.booking_snapshot];
  if(link.inquiry_ref){
   const inquiry=inquiryGuard(link);
   conditions.push(inquiry.sql,"(SELECT COUNT(*) FROM bookings other WHERE other.inquiry_ref=b.inquiry_ref AND other.status<>'cancelled')=1",
    'NOT EXISTS(SELECT 1 FROM inquiry_payment_owners p WHERE p.inquiry_ref=b.inquiry_ref AND p.booking_code IS NOT NULL AND p.booking_code<>b.booking_code)');
   args.push(...inquiry.args);
  }
  return {sql:`(SELECT b.booking_code FROM bookings b WHERE ${conditions.join(' AND ')})`,args};
 }
 if(!link.inquiry_ref||METADATA.some(key=>link[key]==null))return null;
 // A reservation created after checkout can receive this payment only if it is the same engagement.
 return {sql:`(SELECT b.booking_code FROM inquiries i JOIN bookings b ON b.inquiry_ref=i.ref
  WHERE i.ref=? AND i.status IN ${BILLABLE_INQUIRIES} AND ${inquirySnapshot}=? AND b.status IN ${BILLABLE_BOOKINGS}
   AND b.customer_name IS i.name AND ${phoneSql('b.phone')}=${phoneSql('i.phone')}
   AND b.date=? AND b.space_id=? AND b.headcount=? AND b.start_h=? AND b.end_h=?
   AND (SELECT COUNT(*) FROM bookings other WHERE other.inquiry_ref=i.ref AND other.status<>'cancelled')=1
   AND NOT EXISTS(SELECT 1 FROM inquiry_payment_owners p WHERE p.inquiry_ref=i.ref AND p.booking_code IS NOT NULL AND p.booking_code<>b.booking_code))`,
  args:[link.inquiry_ref,link.inquiry_snapshot,...METADATA.map(key=>link[key])]};
}
async function inquiryTargets(env,request){
 const q=str(new URL(request.url).searchParams.get('q'),60).toLowerCase(),digits=q.replace(/[-\s]/g,'');
 const byPhone=/^\d{3,}$/.test(digits);
 const search=q?`AND (instr(lower(i.ref),?)>0 OR instr(lower(COALESCE(i.name,'')),?)>0 OR instr(lower(COALESCE(i.event_date,'')),?)>0${byPhone?` OR instr(${phoneSql('i.phone')},?)>0`:''})`:'';
 const args=q?[q,q,q,...(byPhone?[digits]:[])]:[];
 const {results}=await env.DB.prepare(`WITH active_bookings AS (
   SELECT inquiry_ref,COUNT(*) AS count,MAX(id) AS booking_id FROM bookings WHERE inquiry_ref IS NOT NULL AND status<>'cancelled' GROUP BY inquiry_ref
  ) SELECT i.ref,i.name,i.phone,i.status,i.space_id AS inquiry_space_id,COALESCE(b.date,i.event_date) AS event_date,
  COALESCE(b.space_id,i.space_id) AS space_id,CASE WHEN b.id IS NULL THEN i.headcount ELSE b.headcount END AS headcount,
  CASE WHEN b.id IS NULL THEN ${inquiryHours('start_h')} ELSE b.start_h END AS start_h,
  CASE WHEN b.id IS NULL THEN ${inquiryHours('end_h')} ELSE b.end_h END AS end_h,b.booking_code
  FROM inquiries i LEFT JOIN active_bookings active ON active.inquiry_ref=i.ref LEFT JOIN bookings b ON active.count=1 AND b.id=active.booking_id
  WHERE i.status IN ${BILLABLE_INQUIRIES} AND ((i.status IN ${OPEN_INQUIRIES} AND active.count IS NULL AND ${noOwner}) OR b.status IN ${BILLABLE_BOOKINGS}) ${search}
  ORDER BY i.created_at DESC,i.id DESC LIMIT 40`).bind(...args).all();
 return json({ok:true,items:(results||[]).map(row=>({ref:row.ref,name:row.name,phone_last4:String(row.phone||'').replace(/\D/g,'').slice(-4),
  ...eventDetails(row),status:row.status,booking_code:row.booking_code,food_only:row.space_id===FOOD_SPACE||row.inquiry_space_id===FOOD_SPACE}))});
}
async function inquiryLinkTarget(env,ref){
 const inquiry=await env.DB.prepare(`SELECT i.*,${inquiryHours('start_h')} AS start_h,${inquiryHours('end_h')} AS end_h,${inquirySnapshot} AS snapshot,
  (${noBooking}) AS unbooked FROM inquiries i WHERE i.ref=? AND i.status IN ${BILLABLE_INQUIRIES}`).bind(ref).first();
 if(!inquiry)return null;
 const {results=[]}=await env.DB.prepare("SELECT * FROM bookings WHERE inquiry_ref=? AND status<>'cancelled' LIMIT 2").bind(ref).all();
 if(results.length===1&&['confirmed','completed'].includes(results[0].status))return {inquiry,booking:results[0]};
 if(results.length||!inquiry.unbooked||!['문의 접수','조건 확인','견적 발송','결제 대기'].includes(inquiry.status))return null;
 return {inquiry,booking:null};
}
function settlementMoney(value){
 const amount=value==null||value===''?NaN:Number(value);
 return Number.isSafeInteger(amount)&&amount>=0?amount:null;
}
async function linkSettlement(env,request){
 const params=new URL(request.url).searchParams,ref=params.get('inquiry_ref'),code=params.get('booking_code');
 if((ref===null)===(code===null)||!REF.test(ref??code))return err('수납을 확인할 문의 또는 예약을 선택해 주세요.');
 const target=ref&&await inquiryLinkTarget(env,ref);
 if(ref&&!target)return inquiryChanged(true);
 const bookingCode=code??target?.booking?.booking_code??null;
 const s=bookingCode?await settlementFor(env,bookingCode):await inquirySettlement(env,ref);
 if(!s||bookingCode&&!['confirmed','completed'].includes(s.booking_status))return err('확정 또는 이용 완료된 예약의 수납을 확인해 주세요.',404,'NOT_FOUND');
 let fee=bookingCode?s.venue_reservation_fee:s.reservation_fee;
 if(bookingCode&&fee==null){
  const food=await env.DB.prepare(`SELECT ${foodReservationFeeSql()} AS fee FROM bookings b WHERE b.booking_code=? AND b.space_id=?`).bind(bookingCode,FOOD_SPACE).first();
  fee=food?.fee;
 }
 fee=settlementMoney(fee)||null;
 let reservationPaid=null,basis='unknown';
 if(!s.review_required){
  if(fee!=null){
   // Use the same received-first policy as the reservation payment status.
   reservationPaid=Math.min(fee,Math.max(0,s.net));basis='applied';
  }else if(s.net===0){
   reservationPaid=0;basis='none';
  }else if(!s.manual_refunded){
   // Without agreed terms, report only deposits with an explicit purpose and attributable refunds.
   const owner=bookingCode?'o.booking_code=?':'o.inquiry_ref=? AND o.booking_code IS NULL';
   const recorded=await env.DB.prepare(`SELECT COUNT(*) AS count,SUM(o.price-${refundAmountSql('o')}) AS value
    FROM orders o JOIN payment_links l ON l.order_oid=o.oid WHERE ${owner} AND o.test=0
    AND o.status IN ('paid','refunded') AND l.purpose='deposit' AND l.service='rental'`).bind(bookingCode??ref).first();
   if(recorded?.count){reservationPaid=recorded.value;basis='recorded';}
  }
 }
 return json({ok:true,settlement:{booking_code:bookingCode,amount:settlementMoney(s.amount),reservation_fee:fee,reservation_paid:reservationPaid,
  reservation_paid_basis:basis,received:s.net,gross_received:s.received,refunded:s.refunded,balance:s.balance,
  overpaid:s.refund_due,review_required:s.review_required}});
}
function status(row){
 if(row.order_status==='paid')return 'paid';if(row.order_status==='refunded')return 'refunded';
 if(row.status==='closed')return 'closed';
 if(row.order_oid)return ['requesting','requested'].includes(row.attempt_state)&&['created','pending'].includes(row.order_status)?'processing':'attention';
 return row.expires_at<=Date.now()?'expired':'open';
}
const cancellationPending=row=>['cancelling','cancel_unknown'].includes(row.attempt_state)&&['created','pending'].includes(row.order_status);
const canCancelRequest=row=>row.status==='open'&&row.attempt_state==='requested'
 &&['created','pending'].includes(row.order_status)&&/^\d{1,30}$/.test(row.payment_no||'');
function paymentEnabled(env,row){return row.order_oid?env.PAYAPP_ENABLED!=='0'&&!!payappFeedbackConfig(env,{userid:row.merchant_userid}):payappConfig(env).live;}
function originFor(env,request){const origin=env.SITE_URL||new URL(request.url).origin;try{const u=new URL(origin);return u.origin;}catch{return new URL(request.url).origin;}}
function view(env,row,request,admin=false){
 const state=status(row),out={id:row.id,service:row.service,purpose:row.purpose,title:row.title,description:row.description,amount:row.amount,
  event_date:row.event_date,space_id:row.space_id,space_name:SPACES[row.space_id]||'',headcount:row.headcount,start_h:row.start_h,end_h:row.end_h,
  booking_code:row.booking_code,expires_at:row.expires_at,created_at:row.created_at,status:state,state,oid:row.order_oid,order_oid:row.order_oid,order_status:row.order_status,
  refunded_amount:Math.min(row.amount,row.refunded_amount||0),payment_enabled:paymentEnabled(env,row),can_close:state==='open'&&!row.order_oid,
  needs_review:row.order_status==='paid'&&String(row.result_msg||'').includes('확인 필요')};
 if(admin){
  out.url=originFor(env,request)+'/payment/?link='+row.token;
  out.inquiry_ref=row.inquiry_ref||null;
  out.can_cancel_request=canCancelRequest(row)&&!!payappFeedbackConfig(env,{userid:row.merchant_userid});
  out.cancellation_checking=cancellationPending(row);
  if(row.order_status==='refunded'&&String(row.result_msg||'').includes('확인 필요'))out.needs_review=true;
 }
 return out;
}
const terms=(row)=>[row.title,row.description,row.amount];
const termsRevision=(row)=>sha256(JSON.stringify([row.id,...terms(row)]));
const linkUpdated=()=>err('결제 안내가 변경되었습니다. 최신 내용과 금액을 확인한 뒤 결제해 주세요.',409,'LINK_UPDATED');
const linkEditConflict=()=>err('다른 화면에서 링크 내용이 바뀌었습니다. 최근 결제링크를 새로고침해 주세요.',409,'LINK_UPDATED');
const linkUnavailable=()=>err('사용 기한이 지났거나 종료된 결제 링크입니다. 담당자에게 문의해 주세요.',409,'LINK_UNAVAILABLE');
const paymentStarted=()=>err('이미 결제 요청이 시작된 링크입니다. 페이앱에서 결제 상태를 확인해 주세요.',409,'PAYMENT_STARTED');
async function versionedView(env,row,request,admin=false){
 const link=view(env,row,request,admin);
 if(link.status==='open')link.revision=await termsRevision(row);
 if(admin)link.can_edit=link.can_close;
 return link;
}
function normalizeTerms(d){
 const title=text(d.title,100),description=text(d.description,3000);
 if(!title||/[\r\n\u0000-\u001f]/.test(title)||/(?:\b[a-z][a-z\d+.-]*:|www\.)/i.test(title))return {error:'결제명은 링크 주소 없이 100자 이내로 입력해 주세요.'};
 if(!description||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(description))return {error:'고객에게 표시할 상세 설명을 3,000자 이내로 입력해 주세요.'};
 if(!Number.isSafeInteger(d.amount)||d.amount<1000||d.amount>100000000)return {error:'결제 금액은 1,000원부터 100,000,000원 사이의 정수로 입력해 주세요.'};
 return {title,description,amount:d.amount};
}
function normalize(d){
 if(!UUID.test(d.request_id||''))return {error:'다시 불러온 뒤 결제 링크를 만들어 주세요.'};
 if(!Object.hasOwn(SERVICES,d.service)||!Object.hasOwn(PURPOSES,d.purpose))return {error:'결제 항목과 예약금·잔금·전액 구분을 선택해 주세요.'};
 const content=normalizeTerms(d);if(content.error)return content;
 const event_date=d.event_date||null,space_id=d.space_id||null,booking_code=d.booking_code||null,expires_on=d.expires_on||null,inquiry_ref=d.inquiry_ref||null;
 if(event_date&&!isDate(event_date))return {error:'이용일을 확인해 주세요.'};
 if(space_id&&!Object.hasOwn(SPACES,space_id))return {error:'메가스팟 건대 1호 또는 2호를 선택해 주세요.'};
 if(booking_code&&!REF.test(booking_code))return {error:'연결할 예약번호를 확인해 주세요.'};
 if(inquiry_ref&&(typeof inquiry_ref!=='string'||!REF.test(inquiry_ref)))return {error:'연결할 문의를 다시 선택해 주세요.'};
 if(inquiry_ref&&booking_code)return {error:'문의와 예약번호 중 한 가지를 선택해 주세요.'};
 const headcount=optionalInt(d.headcount,1,10000),start_h=hour(d.start_h,0,30.5),end_h=hour(d.end_h,0.5,31);
 if([headcount,start_h,end_h].some(Number.isNaN)||(start_h==null)!==(end_h==null)||(start_h!=null&&end_h<=start_h))return {error:'인원과 이용 시작·종료 시간을 확인해 주세요.'};
 if(expires_on&&!isDate(expires_on))return {error:'링크 사용 기한을 확인해 주세요.'};
 return {request_id:d.request_id.toLowerCase(),service:d.service,purpose:d.purpose,...content,event_date,space_id,headcount,start_h,end_h,booking_code,expires_on,...(inquiry_ref?{inquiry_ref}:{})};
}
async function finishRequestCancellation(env,link,at){
 await env.DB.batch([
  env.DB.prepare("UPDATE orders SET status='cancelled',result_msg='결제 요청 취소',updated_at=? WHERE oid=? AND status IN ('created','pending')").bind(at,link.order_oid),
  env.DB.prepare(`UPDATE payment_links SET status='closed',attempt_state='request_cancelled',updated_at=?
   WHERE id=? AND order_oid=? AND EXISTS(SELECT 1 FROM orders WHERE oid=? AND status='cancelled')`).bind(at,link.id,link.order_oid,link.order_oid)
 ]);
}
async function cancelLinkRequest(env,request,id){
 const lookup=()=>env.DB.prepare(SELECT+' WHERE l.id=?').bind(id).first();
 const row=await lookup();
 if(!row)return err('결제 링크를 찾을 수 없습니다.',404);
 const result=async(current)=>{
  if(!current)return null;
  if(current.order_status==='cancelled'&&current.status==='closed')return json({ok:true,cancellation:'cancelled',link:await versionedView(env,current,request,true)});
  if(['paid','refunded'].includes(current.order_status))return json({ok:true,cancellation:'settled',link:await versionedView(env,current,request,true)});
  if(cancellationPending(current))return json({ok:true,cancellation:'checking',link:await versionedView(env,current,request,true)});
  return null;
 };
 const finished=await result(row);if(finished)return finished;
 if(!canCancelRequest(row))return err('현재 취소할 수 있는 페이앱 결제 요청이 없습니다. 최신 상태를 확인해 주세요.',409,'PAYMENT_CHANGED');
 const config=payappFeedbackConfig(env,{userid:row.merchant_userid});
 if(!config)return err('이 거래의 페이앱 판매자 설정을 확인해 주세요.',503,'PAYMENT_UNAVAILABLE');
 const claimed=await env.DB.prepare(`UPDATE payment_links SET attempt_state='cancelling',updated_at=?
  WHERE id=? AND status='open' AND order_oid=? AND attempt_state='requested'
  AND EXISTS(SELECT 1 FROM orders o JOIN payapp_payments p ON p.oid=o.oid
   WHERE o.oid=? AND o.status IN ('created','pending') AND p.mul_no=? AND p.merchant_userid=?)`)
  .bind(now(),id,row.order_oid,row.order_oid,row.payment_no,row.merchant_userid).run();
 if(!changes(claimed))return await result(await lookup())||err('결제 상태가 바뀌었습니다. 최신 상태를 확인해 주세요.',409,'PAYMENT_CHANGED');
 let cancelled;
 try{cancelled=await cancelPendingPayment(config,row.payment_no);}catch{
  await env.DB.prepare("UPDATE payment_links SET attempt_state='cancel_unknown',updated_at=? WHERE id=? AND attempt_state='cancelling'").bind(now(),id).run();
  return await result(await lookup())||err('페이앱에 취소 요청 결과를 확인해 주세요.',502,'PAYAPP_UNAVAILABLE');
 }
 if(cancelled){
  await finishRequestCancellation(env,row,now());
  await log(env,'payment_link.cancel_request_accepted',id,'admin',{oid:row.order_oid});
 }else{
  await env.DB.prepare("UPDATE payment_links SET attempt_state='requested',updated_at=? WHERE id=? AND attempt_state='cancelling'").bind(now(),id).run();
 }
 return await result(await lookup())||err('페이앱에서 결제 요청 취소를 승인하지 않았습니다. 거래 상태를 확인해 주세요.',409,'PAYAPP_CANCEL_REJECTED');
}
export async function paymentLinksAdmin({env,request,path,method}){
 if(path==='payment-links/inquiries'&&method==='GET')return inquiryTargets(env,request);
 if(path==='payment-links/settlement'&&method==='GET')return linkSettlement(env,request);
 if(path==='payment-links'&&method==='GET'){
  const rows=await env.DB.prepare(SELECT+' ORDER BY l.created_at DESC,l.id DESC LIMIT 200').all(),C=payappConfig(env);
  return json({ok:true,items:await Promise.all((rows.results||[]).map(row=>versionedView(env,row,request,true))),payment:{enabled:C.live,configured:C.configured}});
 }
 if(path==='payment-links'&&method==='POST'){
  const d=normalize(await readJson(request,16000));if(d.error)return err(d.error);
  const fingerprint=JSON.stringify(d),old=await env.DB.prepare(SELECT+' WHERE l.request_id=?').bind(d.request_id).first();
  if(old)return old.request_fingerprint===fingerprint?json({ok:true,duplicate:true,link:await versionedView(env,old,request,true)}):err('다른 내용의 결제 링크에 사용한 요청번호입니다. 새로 만들어 주세요.',409,'LINK_CONFLICT');
  if(d.expires_on&&(d.expires_on<kstToday()||d.expires_on>kstToday(90)))return err('링크 사용 기한은 오늘부터 90일 이내로 선택해 주세요.');
  let inquiry=null,b=null;
  if(d.inquiry_ref){
   const target=await inquiryLinkTarget(env,d.inquiry_ref);
   if(!target)return inquiryChanged(true);
   inquiry=target.inquiry;b=target.booking;
  }else if(d.booking_code){b=await env.DB.prepare('SELECT * FROM bookings WHERE booking_code=?').bind(d.booking_code).first();
   if(!b||!['confirmed','completed'].includes(b.status))return err('확정 또는 이용 완료된 예약번호를 확인해 주세요.',409,'BOOKING_CHANGED');
  }
  if(d.service==='rental'&&inquiry?.space_id===FOOD_SPACE)return err('식음료 단독 문의는 출장뷔페 또는 기타 이용료로 결제 링크를 만들어 주세요.',400,'INVALID_SERVICE');
  if(d.service==='rental'&&b&&(!Object.hasOwn(SPACES,b.space_id)||METADATA.some(k=>d[k]!=null&&d[k]!==b[k==='event_date'?'date':k])))return err('연결 예약의 공간·날짜·인원·시간과 입력 내용을 맞춰 주세요.',409,'BOOKING_CHANGED');
  if(d.service==='rental'&&inquiry&&!b){
   const stored=eventDetails(inquiry);
   if(METADATA.some(key=>stored[key]!=null&&d[key]!=null&&d[key]!==stored[key]))return err('문의의 공간·날짜·인원·시간을 확인한 뒤 다시 선택해 주세요.',409,'INQUIRY_CHANGED');
  }
  const id=crypto.randomUUID(),token=randomToken(),at=now(),expires=Date.parse((d.expires_on||kstToday(7))+'T23:59:59.999+09:00');
  const details=inquiry?linkDetails(d,b?{...b,event_date:b.date}:inquiry):d.service==='rental'&&b?
   Object.fromEntries(METADATA.map(key=>[key,d[key]??b[key==='event_date'?'date':key]])):d;
  const bookingCode=b?.booking_code||null;
  await env.DB.prepare(`INSERT OR IGNORE INTO payment_links(id,request_id,request_fingerprint,token,token_hash,service,purpose,title,description,amount,event_date,space_id,headcount,start_h,end_h,booking_code,booking_snapshot,inquiry_ref,inquiry_snapshot,expires_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
   .bind(id,d.request_id,fingerprint,token,await sha256(token),d.service,d.purpose,d.title,d.description,d.amount,details.event_date,details.space_id,details.headcount,details.start_h,details.end_h,bookingCode,b?snapshot(b):null,inquiry?.ref||null,inquiry?.snapshot||null,expires,at,at).run();
  const saved=await env.DB.prepare(SELECT+' WHERE l.request_id=?').bind(d.request_id).first();
  if(!saved||saved.request_fingerprint!==fingerprint)return err('다른 내용의 링크가 먼저 만들어졌습니다.',409,'LINK_CONFLICT');
  if(saved.id===id)await log(env,'payment_link.created',id,'admin',{service:d.service,purpose:d.purpose,amount:d.amount,booking_code:bookingCode,inquiry_ref:inquiry?.ref||null});
  return json({ok:true,link:await versionedView(env,saved,request,true)});
 }
 const edit=path.match(/^payment-links\/([0-9a-f-]{36})$/i);
 if(edit&&method==='PATCH'){
  const d=(await readJson(request,16000))||{},content=normalizeTerms(d);
  if(content.error)return err(content.error);
  const row=await env.DB.prepare(SELECT+' WHERE l.id=?').bind(edit[1]).first();
  if(!row)return err('결제 링크를 찾을 수 없습니다.',404);
  if(row.order_oid)return paymentStarted();
  if(status(row)!=='open')return linkUnavailable();
  if(JSON.stringify(terms(content))===JSON.stringify(terms(row)))return json({ok:true,link:await versionedView(env,row,request,true)});
  if(d.expected_revision!==await termsRevision(row))return linkEditConflict();
  const saved=await env.DB.prepare(`UPDATE payment_links SET title=?,description=?,amount=?,updated_at=?
   WHERE id=? AND status='open' AND order_oid IS NULL AND expires_at>? AND title=? AND description=? AND amount=? RETURNING *`)
   .bind(...terms(content),now(),row.id,Date.now(),...terms(row)).first();
  if(!saved){
   const current=await env.DB.prepare(SELECT+' WHERE l.id=?').bind(row.id).first();
   if(!current||current.order_oid)return paymentStarted();
   return status(current)==='open'?linkEditConflict():linkUnavailable();
  }
  await log(env,'payment_link.updated',row.id,'admin',{previous_amount:row.amount,amount:saved.amount});
  return json({ok:true,link:await versionedView(env,saved,request,true)});
 }
 const cancel=path.match(/^payment-links\/([0-9a-f-]{36})\/cancel-request$/i);
 if(cancel&&method==='POST')return cancelLinkRequest(env,request,cancel[1]);
 const close=path.match(/^payment-links\/([0-9a-f-]{36})\/close$/i);
 if(close&&method==='POST'){
  const row=await env.DB.prepare(SELECT+' WHERE l.id=?').bind(close[1]).first();if(!row)return err('결제 링크를 찾을 수 없습니다.',404);
  if(row.order_oid)return err('이미 결제를 요청한 링크입니다. 실제 결제·취소 상태를 페이앱에서 확인해 주세요.',409,'PAYMENT_STARTED');
  const closed=await env.DB.prepare("UPDATE payment_links SET status='closed',updated_at=? WHERE id=? AND status='open' AND order_oid IS NULL").bind(now(),row.id).run();
  const saved=await env.DB.prepare(SELECT+' WHERE l.id=?').bind(row.id).first();if(saved.order_oid)return err('결제 요청이 먼저 시작되었습니다. 페이앱에서 확인해 주세요.',409,'PAYMENT_STARTED');
  if(changes(closed))await log(env,'payment_link.closed',row.id,'admin',{});
  return json({ok:true,link:await versionedView(env,saved,request,true)});
 }
 return err('경로를 찾을 수 없습니다.',404);
}
export async function paymentLinksPublic({env,request,params}){
 const parts=params.path||[],token=parts[0],checkout=parts.length===2&&parts[1]==='checkout',method=request.method.toUpperCase();
 if(!TOKEN.test(token||'')||parts.length>2||parts.length===2&&!checkout)return err('결제 링크를 확인해 주세요.',404);
 const row=await env.DB.prepare(SELECT+' WHERE l.token_hash=?').bind(await sha256(token)).first();if(!row)return err('결제 링크를 찾을 수 없습니다.',404);
 if(method==='GET'&&!checkout)return json({ok:true,link:await versionedView(env,row,request)},200,{'referrer-policy':'no-referrer'});
 if(method!=='POST'||!checkout)return err('허용되지 않은 요청입니다.',405);
 if(!sameOrigin(request))return err('허용되지 않은 요청입니다.',403);
 const ip='payment-link:'+clientIp(request);if(await tooMany(env,ip,20,10))return err('요청이 많습니다. 잠시 후 다시 시도해 주세요.',429);await hit(env,ip,10);
 const d=await readJson(request,12000),buyer=d.buyer||{},name=text(buyer.name,40),phone=typeof buyer.phone==='string'?buyer.phone.replace(/[-\s]/g,''):'',email=buyer.email?text(buyer.email,120):'';
 if(!name||/[\r\n\u0000-\u001f]/.test(name)||!/^01[016789]\d{7,8}$/.test(phone)||buyer.email&&!isEmail(email))return err('결제자 이름·휴대폰 번호·이메일을 확인해 주세요.');
 if(d.agree_terms!==true||d.agree_privacy!==true||d.agree_refund!==true)return err('이용약관·개인정보 처리·취소 및 환불 조건을 확인하고 동의해 주세요.');
 if(row.order_oid){
  if(['paid','refunded'].includes(row.order_status))return err('이미 처리된 결제입니다. 결제 상태를 확인해 주세요.',409,'ALREADY_PAID');
  if(row.status==='closed')return linkUnavailable();
  if(!equalSecret(phone,row.buyer_phone))return err('처음 결제를 요청한 휴대폰 번호로 이어서 진행해 주세요.',409,'BUYER_MISMATCH');
  if(row.attempt_state==='requested'&&['created','pending'].includes(row.order_status)&&payappUrl(row.payurl)&&paymentEnabled(env,row))return json({ok:true,oid:row.order_oid,payurl:row.payurl});
  return pending();
 }
 if(status(row)!=='open')return linkUnavailable();
 // Tabs opened with the previous page script may proceed only if the original terms still match.
 if(d.revision===undefined?JSON.stringify(terms(row))!==JSON.stringify(terms(parse(row.request_fingerprint))):d.revision!==await termsRevision(row))return linkUpdated();
 const C=payappConfig(env);if(!C.live)return err('온라인 결제를 준비 중입니다. 담당자에게 문의해 주세요.',503,'PAYMENT_UNAVAILABLE');
 const booking=bookingTarget(row);
 const inquiry=!row.booking_code&&row.service==='rental'&&row.inquiry_ref?inquiryGuard(row,{unbooked:true}):null;
 const eligibility=[...(booking?[{sql:booking.sql+' IS NOT NULL',args:booking.args}]:[]),...(inquiry?[inquiry]:[])];
 const target=eligibility.length?{sql:'('+eligibility.map(x=>x.sql).join(' OR ')+')',args:eligibility.flatMap(x=>x.args)}:null;
 if(target&&!(await env.DB.prepare(`SELECT ${target.sql} AS eligible`).bind(...target.args).first())?.eligible){
  return row.inquiry_ref?inquiryChanged():err('연결 예약이 변경되었습니다. 담당자에게 새 결제 링크를 요청해 주세요.',409,'BOOKING_CHANGED');
 }
 const oid='MS'+new Date(Date.now()+9*36e5).toISOString().replace(/[-:T]/g,'').slice(0,14)+(await sha256(randomToken())).slice(0,6).toUpperCase(),nonce=randomToken(),at=now();
 const data=JSON.stringify({kind:'admin_payment_link',payment_link_id:row.id,service:row.service,purpose:row.purpose,description:row.description,provider:'payapp',lines:[{id:row.service,label:row.title,desc:row.description,amount:row.amount,qty:1}]});
 const claimed=await env.DB.batch([
  env.DB.prepare("UPDATE payment_links SET order_oid=?,attempt_state='requesting',updated_at=? WHERE id=? AND status='open' AND order_oid IS NULL AND expires_at>? AND title=? AND description=? AND amount=?"+(target?` AND ${target.sql}`:'')).bind(oid,at,row.id,Date.now(),...terms(row),...(target?.args||[])),
  env.DB.prepare(`INSERT INTO orders(oid,product_id,title,event_date,people,price,buyer_name,buyer_phone,buyer_email,data,status,test,created_at) SELECT ?,'admin-payment-'||service,title,event_date,headcount,amount,?,?,?,?,'created',0,? FROM payment_links WHERE id=? AND order_oid=?`).bind(oid,name,phone,email,data,at,row.id,oid),
  env.DB.prepare('INSERT INTO payapp_payments(oid,nonce,merchant_userid,created_at) SELECT oid,?,?,? FROM orders WHERE oid=?').bind(nonce,C.userid,at,oid)
 ]);
 if(!changes(claimed[0])){
  const current=await env.DB.prepare(SELECT+' WHERE l.id=?').bind(row.id).first();
  if(!current)return linkUnavailable();
  if(!current.order_oid){
   if(status(current)!=='open')return linkUnavailable();
   if(JSON.stringify(terms(row))!==JSON.stringify(terms(current)))return linkUpdated();
  }
  return pending();
 }
 let r;const origin=originFor(env,request);
 try{r=await requestPayment(C,{goodname:row.title,price:String(row.amount),recvphone:phone,...(email?{recvemail:email}:{}),memo:'메가스팟 '+SERVICES[row.service]+' '+PURPOSES[row.purpose],smsuse:'n',reqaddr:'0',checkretry:'y',skip_cstpage:'y',feedbackurl:origin+'/api/pay/feedback',returnurl:origin+'/api/pay/return?oid='+oid,var1:oid,var2:nonce});}
 catch{await env.DB.prepare("UPDATE payment_links SET attempt_state='unknown',updated_at=? WHERE id=? AND EXISTS(SELECT 1 FROM orders WHERE oid=? AND status IN ('created','pending'))").bind(now(),row.id,oid).run();return err('결제 요청 결과를 확인하고 있습니다. 중복 결제하지 말고 담당자에게 문의해 주세요.',502,'PAYAPP_UNAVAILABLE');}
 if(!r.ok){await env.DB.batch([
  env.DB.prepare("UPDATE orders SET status='failed',result_msg='결제 요청 거절',updated_at=? WHERE oid=? AND status='created' AND EXISTS(SELECT 1 FROM payapp_payments WHERE oid=? AND mul_no IS NULL)").bind(now(),oid,oid),
  env.DB.prepare("UPDATE payment_links SET attempt_state=CASE WHEN EXISTS(SELECT 1 FROM orders WHERE oid=? AND status='failed') THEN 'rejected' ELSE attempt_state END,updated_at=? WHERE id=?").bind(oid,now(),row.id)
 ]);return err('결제 요청이 거절되었습니다. 담당자에게 새 결제 링크를 요청해 주세요.',502,'PAYAPP_REJECTED');}
 const bound=await env.DB.prepare('UPDATE payapp_payments SET mul_no=? WHERE oid=? AND (mul_no IS NULL OR mul_no=?)').bind(r.mulNo,oid,r.mulNo).run();
 if(!changes(bound))return pending();
 await env.DB.prepare("UPDATE payment_links SET payurl=?,attempt_state='requested',updated_at=? WHERE id=? AND EXISTS(SELECT 1 FROM orders WHERE oid=? AND status IN ('created','pending')) AND attempt_state IN ('requesting','requested')").bind(r.payurl,now(),row.id,oid).run();
 return json({ok:true,oid,payurl:r.payurl});
}

// Called only after the shared signature, merchant, nonce, original number and amount checks.
export async function paymentLinkFeedback(env,row,f,partial){
 const data=parse(row.data),link=await env.DB.prepare('SELECT * FROM payment_links WHERE id=? AND order_oid=?').bind(data.payment_link_id||'',row.oid).first();
 if(!link||link.amount!==row.price||link.service!==data.service||link.purpose!==data.purpose)return new Response('FAIL',{status:400});
 const state=f.pay_state,at=now(),sql=(q,...v)=>env.DB.prepare(q).bind(...v);
 if(state==='4'){
  if(!['created','pending','cancelled','failed'].includes(row.status))return new Response('SUCCESS');
  const token=randomToken(),guardArgs=[link.id,token],guard=`EXISTS(SELECT 1 FROM payment_links WHERE id=? AND event_token=?)`;
  const booking=bookingTarget(link),bookingSql=booking?.sql||'NULL',bookingArgs=booking?.args||[];
  const reviewTarget=link.service==='rental'&&(link.booking_code?'예약':link.inquiry_ref?'문의':null);
  const inquiry=link.service==='rental'&&!link.booking_code&&link.inquiry_ref?inquiryGuard(link,{unbooked:true}):null;
  await env.DB.batch([
   sql("UPDATE payment_links SET attempt_state='settled',event_token=?,updated_at=? WHERE id=? AND EXISTS(SELECT 1 FROM orders WHERE oid=? AND status IN ('created','pending','cancelled','failed'))",token,at,link.id,row.oid),
   ...(booking?[
    sql(`${legacyPaymentSql()} WHERE booking_code=${bookingSql} AND ${guard}`,...bookingArgs,...guardArgs),
    sql(`${legacyHandledSql()} AND booking_code=${bookingSql} AND ${guard}`,...bookingArgs,...guardArgs)
   ]:[]),
   sql(`UPDATE orders SET status='paid',tid=?,pay_method=?,appl_at=?,booking_code=${bookingSql},
    inquiry_ref=${inquiry?`CASE WHEN ${inquiry.sql} THEN ? ELSE NULL END`:'NULL'},paid_at=?,result_msg=?,updated_at=?
    WHERE oid=? AND status IN ('created','pending','cancelled','failed') AND ${guard}`,
   row.payapp_no,'PayApp:'+(f.pay_type||''),(f.pay_date||at).slice(0,30),...bookingArgs,...(inquiry?[...inquiry.args,link.inquiry_ref]:[]),at,
   ['cancelled','failed'].includes(row.status)?'승인 완료 · 이전 취소·거절 상태 확인 필요':'승인 완료',at,row.oid,...guardArgs),
   ...(inquiry?[sql(`INSERT OR IGNORE INTO inquiry_payment_owners(inquiry_ref,ledger_code,created_at)
    SELECT inquiry_ref,'inquiry:'||inquiry_ref,? FROM orders WHERE oid=? AND inquiry_ref IS NOT NULL AND booking_code IS NULL AND ${guard}`,at,row.oid,...guardArgs)]:[]),
   ...(reviewTarget?[sql(`UPDATE orders SET result_msg=? WHERE oid=? AND booking_code IS NULL AND inquiry_ref IS NULL AND ${guard}`,
    '승인 완료 · 연결 '+reviewTarget+' 확인 필요',row.oid,...guardArgs)]:[]),
   sql(`UPDATE bookings SET confirm_doc=NULL,updated_at=? WHERE booking_code=(SELECT booking_code FROM orders WHERE oid=?) AND ${guard}`,at,row.oid,...guardArgs),
   sql(`INSERT INTO event_log(kind,ref,actor,detail,created_at) SELECT 'order.paid',?,'payapp','담당자 결제 링크 승인',? WHERE ${guard}`,row.oid,at,...guardArgs)
  ]);
 }else if(['9','64','70','71'].includes(state)){
  if(partial&&(!/^\d+$/.test(f.price||'')||Number(f.price)<=0||Number(f.price)>row.price||f.mul_no===row.payapp_no))return new Response('FAIL',{status:400});
  // A refund arriving before its approval never establishes a new reservation association.
  const result=await recordPayappRefund(env,row,f,partial);if(!result.ok)return new Response('FAIL',{status:400});
  await sql("UPDATE orders SET tid=COALESCE(tid,?),pay_method=COALESCE(pay_method,?),appl_at=COALESCE(appl_at,?) WHERE oid=? AND status IN ('paid','refunded')",row.payapp_no,'PayApp:'+(f.pay_type||''),(f.pay_date||at).slice(0,30),row.oid).run();
  const reviewTarget=link.service==='rental'&&(link.booking_code?'예약':link.inquiry_ref?'문의':null);
  if(reviewTarget)await sql("UPDATE orders SET result_msg=result_msg||? WHERE oid=? AND booking_code IS NULL AND inquiry_ref IS NULL AND result_msg NOT LIKE '%연결 % 확인 필요%'",' · 연결 '+reviewTarget+' 확인 필요',row.oid).run();
  await sql("UPDATE payment_links SET attempt_state='settled',updated_at=? WHERE id=?",at,link.id).run();
 }else if(['8','16','31','32'].includes(state)){
  await finishRequestCancellation(env,link,at);
 }else if(state==='10')await sql("UPDATE orders SET status='pending',result_msg='입금 대기',updated_at=? WHERE oid=? AND status='created'",at,row.oid).run();
 return new Response('SUCCESS',{headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}});
}
