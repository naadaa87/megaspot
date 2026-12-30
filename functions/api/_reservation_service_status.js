// Status and service start changes operate on the saved configuration.
import {json,err,readJson,now,uniqueRef} from './_lib.js';
import {FOOD_SPACE} from './_food_booking.js';
import {FOOD_TIME_ERROR,foodTimeFields} from './_food_time.js';
import {inquiryAmountSql} from './_amounts.js';
import {F,updateFood,directFoodRevision} from './_food_services.js';
import {syncReceptionInput} from './_reception.js';
import Calculation from '../../assets/js/quote-calculation.js';
import {buffetDocumentSql,updateVenueBuffet} from './_catering_quote_sync.js';
const statuses=['pending','confirmed','cancelled'];
const safe=v=>{try{return JSON.parse(v||'{}')||{};}catch{return {};}};
const count=r=>Number(r?.meta?.changes??r?.changes??0);
const active="status NOT IN ('cancelled','취소·환불','대기 취소','삭제됨')";
function ready(kind,value){
 if(!value||value.removed)return false;
 if(kind==='reception')return Number(value.people)>0&&!!value.format&&value.total!=null&&Number(value.total)>0;
 if(kind==='cocktail')return [100,200,300,400].includes(Number(value.cups))&&F.amount(kind,{...value,status:'pending'})>0;
 return F.amount(kind,{...value,status:'pending'})>0&&!!(value.course||value.bbq||value.beer||value.soju||value.canned_beer||value.ice||F.customItems(value.custom_items).length);
}
function serviceChanged(){
 return err('다른 화면에서 식음료 구성이 변경됐습니다. 최신 내용을 확인한 뒤 다시 변경해 주세요.',409,'SERVICE_CHANGED');
}

function timedExtras(rows,kind,value){
 return rows.map(row=>row&&F.isRow(kind,row)?{...row,kind,[kind]:{...(row[kind]||value),meal_time:value.meal_time}}:row);
}

function timedInput(input,next,kind,value){
 const extras=Array.isArray(input.extras)?timedExtras(input.extras,kind,value):input.extras;
 const updated={...input,extras,reception_revision:next.reception_revision,food_state:F.state(next)};
 if(kind==='reception'&&input.reception_request)updated.reception_request={...input.reception_request,meal_time:value.meal_time};
 return updated;
}

async function quoteForTime(env,inquiry,data,next,kind,value,foodOnly){
 const source=foodOnly?data.food_event?.quote_no:(data.amount_mode==='quote'?data.quote_no:'');
 if(!source)return null;
 const from=foodOnly?'food_quote_links l JOIN quotes q ON q.quote_no=l.quote_no':'quotes q';
 const link=foodOnly?'l.inquiry_ref':'q.inquiry_ref';
 const saved=await env.DB.prepare('SELECT q.* FROM '+from+' WHERE '+link+'=? AND q.quote_no=?').bind(inquiry.ref,source).first();
 if(!saved)return null;
 const previous=safe(saved.data);
 const input=foodOnly?previous.input:next.quote_input||previous.input;
 if(!input||!Array.isArray(previous.extras))return null;
 const extras=foodOnly?previous.extras:input.extras||previous.extras;
 if(!extras.some(row=>row&&F.isRow(kind,row)))return null;
 const total=foodOnly?data.total:inquiry.effective_amount;
 const sum=rows=>rows.reduce((result,row)=>result+(Number(row?.amount)||0),0);
 if(total==null||Number(saved.total)-sum(previous.extras)+sum(extras)!==Number(total))return null;
 const quoteNo=await uniqueRef(env,'quotes','quote_no','Q');
 const updatedInput=timedInput({...input,extras,quoteNo},next,kind,value);
 if(foodOnly)updatedInput.foodInquiryRef=inquiry.ref;
 return {
  quoteNo,
  saved,
  snapshot:{...previous,input:updatedInput,extras:updatedInput.extras,total,source_quote_no:saved.quote_no}
 };
}

async function changeMealTime(env,{type,ref,kind,booking,inquiry,data,order,value,info,foodOnly},body){
 if(!info.can_edit_time)return err('진행 중인 식음료만 시간을 변경할 수 있습니다.',409,'SERVICE_TIME_CLOSED');
 const timeValue=foodTimeFields(body,{meal_time:info.meal_time});
 if(!timeValue)return err(FOOD_TIME_ERROR);
 if(body.status!==undefined)return err('식음료 시간과 상태는 각각 저장해 주세요.');
 const mealTime=timeValue.meal_time;
 if(mealTime===info.meal_time)return json({ok:true,...info,unchanged:true,confirm_doc_invalidated:false});

 const time=now(),revision=info.revision+1,statements=[];
 const nextValue={...(data[kind]||value),meal_time:mealTime};
 const revisionKey='food_revision:'+ref;
 const orderMatches='ref=? AND data IS ? AND status IS ? AND meal_time IS ?';
 const orderArgs=order?[order.ref,order.data,order.status,order.meal_time]:[];
 let quoteNo,guard,guardArgs;
 if(inquiry){
  const next={...data,[kind]:nextValue,reception_revision:revision};
  if(data.quote_input)next.quote_input=timedInput(data.quote_input,next,kind,nextValue);
  const quote=await quoteForTime(env,inquiry,data,next,kind,nextValue,foodOnly);
  if(foodOnly)next.food_event={...data.food_event,version:(Number(data.food_event?.version)||0)+1};
  if(quote){
   quoteNo=quote.quoteNo;
   if(foodOnly)next.food_event.quote_no=quoteNo;
   else{
    next.quote_no=quoteNo;next.quote_input=quote.snapshot.input;
    const estimate=Calculation.text(quote.snapshot);
    if(estimate)Object.assign(next,{estimate,estimate_admin:true,estimate_quote_no:quoteNo});
   }
  }
  const encoded=JSON.stringify(next);
  const bookingGuard=booking?' AND EXISTS(SELECT 1 FROM bookings WHERE booking_code=? AND status=?)':'';
  const orderGuard=order?' AND EXISTS(SELECT 1 FROM catering_orders WHERE '+orderMatches+')':'';
  // Throw a constraint error on a stale record to prevent any partial batch writes.
  statements.push(env.DB.prepare('UPDATE inquiries SET data=CASE WHEN data IS ? AND status=?'+bookingGuard+orderGuard+
    ' THEN ? ELSE NULL END,updated_at=? WHERE ref=?').bind(inquiry.data,inquiry.status,
    ...(booking?[ref,booking.status]:[]),...orderArgs,encoded,time,inquiry.ref));
  guard='EXISTS(SELECT 1 FROM inquiries WHERE ref=? AND data=?)';guardArgs=[inquiry.ref,encoded];
  if(order)statements.push(env.DB.prepare('UPDATE catering_orders SET meal_time=?,data=?,updated_at=? WHERE ref=? AND '+guard)
    .bind(mealTime,JSON.stringify({...safe(order.data),meal_time:mealTime}),time,order.ref,...guardArgs));
  if(quote){
   const {saved,snapshot}=quote;
   statements.push(env.DB.prepare('INSERT INTO quotes(quote_no,inquiry_ref,customer,event_date,total,data,created_at) SELECT ?,?,?,?,?,?,? WHERE '+guard)
    .bind(quoteNo,foodOnly?null:inquiry.ref,saved.customer,saved.event_date,snapshot.total,JSON.stringify(snapshot),time,...guardArgs));
   if(foodOnly)statements.push(env.DB.prepare('INSERT INTO food_quote_links(quote_no,inquiry_ref) SELECT ?,? WHERE '+guard)
    .bind(quoteNo,inquiry.ref,...guardArgs));
  }
 }else{
  const orderData=JSON.stringify({...safe(order.data),meal_time:mealTime,food_revision:revision});
  statements.push(env.DB.prepare('UPDATE catering_orders SET data=CASE WHEN data IS ? AND status IS ? AND meal_time IS ?'+
    ' AND EXISTS(SELECT 1 FROM bookings WHERE booking_code=? AND status=?)'+
    ' AND COALESCE((SELECT CAST(value AS INTEGER) FROM settings WHERE key=?),0)=? THEN ? ELSE NULL END,'+
    ' meal_time=?,updated_at=? WHERE ref=?')
    .bind(order.data,order.status,order.meal_time,ref,booking.status,revisionKey,info.revision,orderData,mealTime,time,order.ref));
  guard='EXISTS(SELECT 1 FROM catering_orders WHERE ref=? AND data=?)';guardArgs=[order.ref,orderData];
  statements.push(env.DB.prepare('INSERT INTO settings(key,value,updated_at) SELECT ?,?,? WHERE '+guard+
    ' ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at').bind(revisionKey,String(revision),time,...guardArgs));
 }
 const [targetColumn,targetRef]=inquiry?['inquiry_ref',inquiry.ref]:['booking_code',ref];
 const bookingTarget=targetColumn+"=? AND status<>'cancelled'";
 const included=Number(inquiry?data.included_catering_amount:value.included_amount)||0;
 const liveBuffet=kind==='catering'&&!foodOnly&&included>0;
 const wasIssued=await env.DB.prepare("SELECT 1 AS issued FROM bookings WHERE "+bookingTarget+" AND json_extract(confirm_doc,'$.issued_at') IS NOT NULL LIMIT 1").bind(targetRef).first();
 const doc=liveBuffet?buffetDocumentSql(nextValue,included,time):{
  sql:"CASE WHEN json_extract(confirm_doc,'$.issued_at') IS NOT NULL THEN json_set(confirm_doc,'$.food_needs_reissue',1) ELSE confirm_doc END",
  args:[]
 };
 statements.push(env.DB.prepare('UPDATE bookings SET confirm_doc='+doc.sql+',updated_at=? WHERE '+bookingTarget+' AND '+guard)
  .bind(...doc.args,time,targetRef,...guardArgs));
 statements.push(env.DB.prepare("INSERT INTO event_log(kind,ref,actor,detail,created_at) SELECT 'reservation.service_time',?,'admin',?,? WHERE "+guard)
  .bind(inquiry?.ref||ref,JSON.stringify({target_type:type,target_ref:ref,kind,from:info.meal_time,meal_time:mealTime}),time,...guardArgs));
 let result;
 try{result=await env.DB.batch(statements);}catch(error){
  if(/NOT NULL constraint failed: (?:inquiries|catering_orders)\.data/i.test(String(error?.message||error)))return serviceChanged();
  throw error;
 }
 if(!count(result[0]))return serviceChanged();
 return json({ok:true,...info,meal_time:mealTime,revision,quote_no:quoteNo,confirm_doc_invalidated:!liveBuffet&&!!wasIssued});
}

export async function reservationServiceStatus({env,request,path,method}){
 const m=path.match(/^reservation-services\/(booking|inquiry)\/([A-Z0-9-]{1,40})\/(catering|reception|cocktail)$/);if(!m)return null;
 if(!['GET','PUT'].includes(method))return err('지원하지 않는 요청입니다.',405);
 const [,type,ref,kind]=m;
 let booking=null,inquiry=null;
 if(type==='booking'){
  booking=await env.DB.prepare('SELECT booking_code,inquiry_ref,space_id,customer_name,amount,status FROM bookings WHERE booking_code=?').bind(ref).first();
  if(!booking)return err('예약을 찾을 수 없습니다.',404);
 }
 const inquiryRef=type==='inquiry'?ref:booking.inquiry_ref;
 if(inquiryRef)inquiry=await env.DB.prepare(`SELECT i.*,${inquiryAmountSql()} AS effective_amount FROM inquiries i WHERE ref=?`).bind(inquiryRef).first();
 if((inquiryRef&&!inquiry)||(!booking&&!inquiry))return err('문의를 찾을 수 없습니다.',404);
 if([booking?.status,inquiry?.status].some(s=>['cancelled','취소·환불','대기 취소','삭제됨'].includes(s)))return err('취소·삭제된 예약이나 문의는 복원한 뒤 변경해 주세요.',409,'TARGET_CANCELLED');
 const data=safe(inquiry?.data);
 const foodOnly=booking?.space_id===FOOD_SPACE||inquiry?.space_id===FOOD_SPACE;
 const order=kind==='catering'?await env.DB.prepare("SELECT * FROM catering_orders WHERE (?<>'' AND inquiry_ref=?) OR (?<>'' AND booking_code=?) ORDER BY id DESC LIMIT 1").bind(inquiryRef||'',inquiryRef||'',booking?.booking_code||'',booking?.booking_code||'').first():null;
 const value=order&&!foodOnly?{...safe(order.data),total:order.total,status:order.status,order_ref:order.ref,meal_time:order.meal_time||''}:data[kind];
 if(!value||typeof value!=='object'||Array.isArray(value)||value.removed||!Object.keys(value).length)return err('저장된 식음료 구성이 없습니다. 식음료 서비스에서 먼저 구성해 주세요.',404,'SERVICE_MISSING');
 const revision=inquiry?Number(data.reception_revision)||0:await directFoodRevision(env,ref),status=statuses.includes(value.status)?value.status:'pending';
 const buffetIncluded=kind==='catering'&&(inquiry?Number(data.included_catering_amount)>0:Number(value.included_amount)>0);
 const info={kind,status,revision,meal_time:data[kind]?.meal_time??value.meal_time??'',
  can_edit_time:status!=='cancelled'&&!data[kind]?.removed&&data[kind]?.status!=='cancelled',
  can_edit_status:!foodOnly,can_confirm:ready(kind,value),buffet_included:!!buffetIncluded,name:inquiry?.name||booking?.customer_name||'',
  inquiry_ref:inquiryRef||'',configuration_view:{catering:'catering',reception:'reception',cocktail:'cocktail'}[kind]};
 if(method==='GET')return json({ok:true,...info});
 const d=await readJson(request);
 if(!d||!Number.isSafeInteger(d.expected_revision)||d.expected_revision<0)return err('저장 버전을 확인해 주세요.');
 if(d.expected_revision!==revision)return serviceChanged();
 if(Object.hasOwn(d,'meal_time'))return changeMealTime(env,{type,ref,kind,booking,inquiry,data,order,value,info,foodOnly},d);
 if(foodOnly)return err('식음료 예약 상세에서 변경한 견적을 적용해 주세요.',409);
 if(!statuses.includes(d.status))return err('진행 상태를 확인해 주세요.');
 if(d.status==='confirmed'&&!info.can_confirm)return err('코스·인원·금액을 먼저 정한 뒤 확정해 주세요. 식음료 서비스에서 구성을 확인할 수 있습니다.',409,'SERVICE_INCOMPLETE');
 if(d.status===status&&!(kind==='catering'&&status==='confirmed'&&!buffetIncluded))return json({ok:true,...info,unchanged:true});
 const time=now(),nextValue={...value,status:d.status},statements=[];
 if(kind==='catering')nextValue.status_label={pending:'대기',confirmed:'확정',cancelled:'취소'}[d.status];
 let next,guard,guardArgs,buffetSynced=false,quoteNo;
 if(inquiry){
  const included=Number(data['included_'+kind+'_amount'])||0;
  let include=included>0||!!data[kind+'_in_quote'],quote;
  if(kind==='catering'){
   quote=await updateVenueBuffet(env,inquiry,data,nextValue,time);
   if(quote.unpriced)return err('공간 대관 금액을 먼저 저장한 뒤 출장뷔페를 확정해 주세요.',409,'VENUE_AMOUNT_REQUIRED');
   next=quote.next;include=quote.include;next.reception_revision=revision+1;
   quoteNo=quote.quoteNo;buffetSynced=include;
  }else if(kind==='reception'){
   next={...data,reception:nextValue,reception_revision:revision+1};
   if(include&&inquiry.effective_amount!=null){const amount=d.status==='cancelled'?0:Number(value.total)||0;next.total=Math.max(0,inquiry.effective_amount-included+amount);next.amount_override=true;next.included_reception_amount=amount;}
   if(data.quote_input)next.quote_input=F.syncQuote(syncReceptionInput(data.quote_input,next,include),next);
  }else{
   const base={...data};if(include&&inquiry.effective_amount!=null)base.total=inquiry.effective_amount;
   next=updateFood(base,kind,nextValue).data;next.reception_revision=revision+1;
  }
  if(kind!=='catering'&&next.quote_input&&data.amount_mode==='quote'&&data.quote_no){
   const quote=await env.DB.prepare('SELECT quote_no,data FROM quotes WHERE quote_no=? AND inquiry_ref=?').bind(data.quote_no,inquiry.ref).first();
   const text=quote&&Calculation.inquiry({data:next,effective_amount:next.total??inquiry.effective_amount},[{...quote,data:safe(quote.data)}]).text;
   if(text)Object.assign(next,{estimate:text,estimate_admin:true,estimate_quote_no:data.quote_no});
  }
  const encoded=JSON.stringify(next),bookingGuard=booking?` AND EXISTS(SELECT 1 FROM bookings WHERE booking_code=? AND ${active})`:'';
  statements.push(env.DB.prepare(`UPDATE inquiries SET data=?,updated_at=? WHERE ref=? AND data IS ? AND ${active}${bookingGuard}`).bind(encoded,time,inquiry.ref,inquiry.data,...(booking?[ref]:[])));
  guard='EXISTS(SELECT 1 FROM inquiries WHERE ref=? AND data=?)';guardArgs=[inquiry.ref,encoded];
  if(quote?.quote)statements.push(env.DB.prepare(quote.quote+' WHERE '+guard).bind(...quote.quoteArgs,...guardArgs));
  const doc=buffetSynced?buffetDocumentSql(nextValue,next.included_catering_amount,time):{sql:'NULL',args:[]};
  statements.push(env.DB.prepare(`UPDATE bookings SET confirm_doc=${doc.sql},updated_at=?${include&&inquiry.effective_amount!=null?',amount=?':''} WHERE inquiry_ref=? AND status<>'cancelled' AND ${guard}`).bind(...doc.args,time,...(include&&inquiry.effective_amount!=null?[next.total]:[]),inquiry.ref,...guardArgs));
  if(order)statements.push(env.DB.prepare(`UPDATE catering_orders SET status=?,data=?,updated_at=? WHERE ref=? AND ${guard}`).bind(d.status,JSON.stringify({...safe(order.data),status:d.status,confirmed_at:d.status==='confirmed'?(safe(order.data).confirmed_at||time):''}),time,order.ref,...guardArgs));
 }else{
  // Legacy direct bookings can have a buffet order without an inquiry.
  if(!order||kind!=='catering')return err('연결된 식음료 진행 건을 찾을 수 없습니다.',404);
  const previous=safe(order.data),include=d.status==='confirmed'||!!previous.include_in_booking,oldAmount=Number(previous.included_amount)||0,newAmount=include&&d.status!=='cancelled'?Number(order.total)||0:0;
  if(include&&booking.amount==null)return err('공간 대관 금액을 먼저 저장한 뒤 출장뷔페를 확정해 주세요.',409,'VENUE_AMOUNT_REQUIRED');
  buffetSynced=include||oldAmount>0;
  const orderData=JSON.stringify({...previous,status:d.status,include_in_booking:include,included_amount:newAmount,food_revision:revision+1,confirmed_at:d.status==='confirmed'?(previous.confirmed_at||time):''});
  statements.push(env.DB.prepare(`UPDATE catering_orders SET status=?,data=?,updated_at=? WHERE ref=? AND status=? AND data IS ? AND EXISTS(SELECT 1 FROM bookings WHERE booking_code=? AND amount IS ? AND ${active}) AND COALESCE((SELECT CAST(value AS INTEGER) FROM settings WHERE key=?),0)=?`).bind(d.status,orderData,time,order.ref,order.status,order.data,ref,booking.amount,'food_revision:'+ref,revision));
  guard='EXISTS(SELECT 1 FROM catering_orders WHERE ref=? AND data=?)';guardArgs=[order.ref,orderData];
  const doc=buffetSynced?buffetDocumentSql(nextValue,newAmount,time):{sql:'NULL',args:[]};
  statements.push(env.DB.prepare(`UPDATE bookings SET confirm_doc=${doc.sql},updated_at=?${buffetSynced?',amount=?':''} WHERE booking_code=? AND ${guard}`).bind(...doc.args,time,...(buffetSynced?[Math.max(0,Number(booking.amount)-oldAmount+newAmount)]:[]),ref,...guardArgs));
  statements.push(env.DB.prepare(`INSERT INTO settings(key,value,updated_at) SELECT ?,?,? WHERE ${guard} ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`).bind('food_revision:'+ref,String(revision+1),time,...guardArgs));
 }
 statements.push(env.DB.prepare(`INSERT INTO event_log(kind,ref,actor,detail,created_at) SELECT 'reservation.service_status',?,'admin',?,? WHERE ${guard}`).bind(inquiryRef||ref,JSON.stringify({target_type:type,target_ref:ref,kind,from:status,status:d.status}),time,...guardArgs));
 const result=await env.DB.batch(statements);
 if(!count(result[0]))return err('다른 화면에서 예약이나 식음료를 변경했습니다. 최신 내용을 확인한 뒤 다시 변경해 주세요.',409,'SERVICE_CHANGED');
 return json({ok:true,...info,status:d.status,can_edit_time:d.status!=='cancelled',revision:revision+1,buffet_synced:buffetSynced,quote_no:quoteNo,confirm_doc_invalidated:!buffetSynced});
}
