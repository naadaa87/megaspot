import test from 'node:test';
import assert from 'node:assert/strict';
import {DAY,fixture,quoteInput} from './helpers/admin-fixture.mjs';
import {onRequestGet as publicConfirmation} from '../functions/api/confirm.js';

const configs={
 catering:{course:'classic',people:60,fee:135000,status:'pending',meal_time:'17:00'},
 reception:{course:'cf-light',people:50,format:'table',status:'confirmed',meal_time:'17:30'},
 cocktail:{cups:100,menus:['mojito'],status:'confirmed',meal_time:'18:00'}
};
const kinds=Object.keys(configs);
const reservationPath='reservations?from='+DAY+'&to='+DAY;
const servicePath=(kind,type='booking',ref='BK-TEST')=>'reservation-services/'+type+'/'+ref+'/'+kind;
const docPath=code=>'bookings/'+code+'/confirm-doc';
const receiptAmount=155000;
const confirmationSettings={show_amount:false,note:'기존 안내 메모',time_note:'사전 협의 안내',items:['기존 추가 안내']};
function setup(t,booking=true){
 const f=fixture({booking});
 t.after(()=>f.db.close());
 return f;
}
function stripTime({meal_time,...item}){return item;}
function amountRows(extras){return extras.map(row=>[row.kind||row.label,row.amount]);}

async function createSelections(f){
 const rows=[];
 for(const kind of kinds){
  const stored=(await f.api('inquiries/MS-TEST','PATCH',{[kind]:configs[kind]}))[kind];
  rows.push({kind,label:kind,[kind]:stored,amount:stored.total});
 }
 return rows;
}

async function raisePrices(f){
 for(const [kind,id] of [['catering','course.classic'],['reception','course.cf-light']]){
  const pricing=await f.api(kind+'/pricing');
  const rows=pricing.rows.map(row=>row.id===id?{...row,sale_price:row.sale_price+5000,vendor_supply:row.vendor_supply+1500}:row);
  await f.api(kind+'/pricing','PUT',{...pricing,rows});
 }
 const cocktail=await f.api('cocktail/pricing');
 const packages=cocktail.packages.map(row=>row.cups===100?{...row,sale_price:row.sale_price+100000,vendor_supply:row.vendor_supply+50000}:row);
 await f.api('cocktail/pricing','PUT',{...cocktail,packages});
}

function recordReceipt(f,code){
 f.db.prepare("INSERT INTO booking_payment_entries(booking_code,request_id,kind,amount,created_at) VALUES(?,?,'receipt',?,?)")
  .run(code,'initial-receipt',receiptAmount,DAY);
}

async function venueQuote(f,extras){
 const total=630000+extras.reduce((sum,row)=>sum+row.amount,0);
 const input=quoteInput({extras,roomAgreement:{base:700000}});
 return f.api('quotes','POST',{inquiry_ref:'MS-TEST',customer:input.customer,event_date:DAY,total,
  data:{input,extras,total,lines:[{label:'공간 협의 금액',amount:700000}],subtotal:700000,discount:70000,discountWhy:'기존 할인',deposit:150000}});
}

async function saveTime(f,path,meal_time){
 const current=await f.api(path);
 assert.equal(current.can_edit_time,true);
 return f.api(path,'PUT',{meal_time,expected_revision:current.revision});
}

async function readPublicConfirmation(f,link){
 const url=new URL(link);
 url.pathname='/api/confirm';
 const response=await publicConfirmation({env:f.env,request:new Request(url)});
 assert.equal(response.headers.get('cache-control'),'no-store');
 return {status:response.status,...await response.json()};
}

function assertPublicServiceTime(publicResult,kind,mealTime){
 assert.equal(publicResult.status,200);
 const {doc}=publicResult;
 const service=kind==='reception'?doc.reception:doc.food_services.find(row=>row.kind===kind);
 assert.equal(service.meal_time,mealTime);
 if(kind==='cocktail'){
  assert.equal(service.subtotal,null);
  assert.equal(service.bartender_fee,null);
 }
 assert.equal(doc.show_amount,false);
 assert.equal(doc.amount,null);
 assert.equal(doc.paid,null);
 assert.equal(doc.settlement,null);
 assert.equal(doc.note,confirmationSettings.note);
 assert.equal(doc.time_note,confirmationSettings.time_note);
 assert.deepEqual(doc.items,confirmationSettings.items);
}

async function reissueWithSameLink(f,path,before,link,kind,mealTime){
 const edited=await f.api(path,'PUT',{
  doc:before.doc,reception_revision:before.inquiry.reception_revision,
  conditions_revision:before.conditions_revision,settlement_revision:before.settlement.revision
 });
 assert.equal(edited.link,link);
 assert.equal(edited.doc.issued_at,before.doc.issued_at);
 assert.equal(edited.doc.issue_no,before.doc.issue_no+1);
 assert.equal(edited.doc.food_needs_reissue,undefined);
 const originalUrl=await readPublicConfirmation(f,link);
 assert.equal(originalUrl.k,new URL(link).searchParams.get('k'));
 assertPublicServiceTime(originalUrl,kind,mealTime);
}

test('대관 예약의 세 식음료는 판매가와 원가를 올린 뒤 시간만 수정해도 합의 금액·수납·할인과 원본 견적을 유지한다',async t=>{
 const f=setup(t);
 const order=(await f.api('catering/orders','POST',{inquiry_ref:'MS-TEST',config:configs.catering,meal_time:'17:00'})).item;
 const rows=await createSelections(f), extras=[{label:'프로젝터',amount:90000},...rows];
 const {quote_no}=await venueQuote(f,extras);
 const originalDetails=await f.api('inquiries/MS-TEST'), snapshot=originalDetails.quotes.find(q=>q.quote_no===quote_no);
 const amount=originalDetails.item.effective_amount;
 recordReceipt(f,'BK-TEST');
 const payment=(await f.api('bookings/BK-TEST/settlement')).settlement;
 const issued=await f.api(docPath('BK-TEST'),'PUT',{doc:{...confirmationSettings,amount},reception_revision:originalDetails.item.data.reception_revision});
 const link=issued.link;
 assertPublicServiceTime(await readPublicConfirmation(f,link),'catering',configs.catering.meal_time);
 await raisePrices(f);
 const initial=await f.api(servicePath('catering'));
 assert.equal(initial.meal_time,'17:00');
 assert.equal(initial.can_edit_status,true);
 await f.api(servicePath('catering'),'PUT',{meal_time:'19:45',expected_revision:initial.revision},400);
 await f.api(servicePath('catering'),'PUT',{meal_time:'19:30',status:'cancelled',expected_revision:initial.revision},400);

 let last=quote_no;
 for(const [kind,meal_time] of [['catering','19:30'],['reception','20:00'],['cocktail','18:30'],['cocktail','']]){
  const path=servicePath(kind), updated=await saveTime(f,path,meal_time);
  assert.notEqual(updated.quote_no,last);
  assert.equal(updated.meal_time,meal_time);
  assert.equal(updated.confirm_doc_invalidated,kind!=='catering');
  const detail=await f.api('inquiries/MS-TEST');
  const quote=detail.quotes.find(q=>q.quote_no===updated.quote_no);
  assert.equal(detail.item.data.quote_no,updated.quote_no);
  assert.equal(quote.data.source_quote_no,last);
  assert.equal(detail.item.effective_amount,amount);
  assert.equal(detail.item.data[kind].meal_time,meal_time);
  assert.deepEqual(stripTime(detail.item.data[kind]),stripTime(originalDetails.item.data[kind]));
  assert.equal(quote.total,amount);
  assert.deepEqual(amountRows(quote.data.extras),amountRows(originalDetails.item.data.quote_input.extras));
  assert.equal(quote.data.extras.find(row=>row.kind===kind)[kind].meal_time,meal_time);
  assert.equal(quote.data.discount,70000);
  assert.deepEqual(quote.data.lines,snapshot.data.lines);
  assert.deepEqual(detail.quotes.find(q=>q.quote_no===quote_no),snapshot);
  const reservation=(await f.api(reservationPath)).items.find(item=>item.code==='BK-TEST');
  assert.equal(reservation.amount,amount);
  assert.equal(reservation.services.find(item=>item.kind===kind).meal_time,meal_time||undefined);
  const doc=await f.api(docPath('BK-TEST'));
  const item=kind==='reception'?doc.preview.reception:doc.preview.food_services.find(row=>row.kind===kind);
  assert.equal(item.meal_time,meal_time);
  assert.equal(doc.settlement.net,receiptAmount);
  assert.equal(doc.settlement.balance,payment.balance);
  assert.notEqual(doc.doc.issued_at,'');
  assert.equal(doc.doc.show_amount,false);
  assert.equal(doc.doc.note,confirmationSettings.note);
  const originalUrl=await readPublicConfirmation(f,link);
  if(kind==='catering'){
   const savedOrder=(await f.api('catering/orders/'+order.ref)).item;
   assert.equal(savedOrder.meal_time,'19:30');
   assert.equal(savedOrder.total,order.total);
   assertPublicServiceTime(originalUrl,kind,meal_time);
   assert.equal(doc.needs_reissue,false);
  }else{
   assert.equal(doc.needs_reissue,true);
   assert.equal(originalUrl.status,404);
   assert.equal(originalUrl.code,'NEEDS_REISSUE');
  }
  await reissueWithSameLink(f,docPath('BK-TEST'),doc,link,kind,meal_time);
  const repeated=await f.api(path,'PUT',{meal_time,expected_revision:updated.revision});
  assert.equal(repeated.unchanged,true);
  assert.equal(repeated.revision,updated.revision);
  assert.equal((await f.api('inquiries/MS-TEST')).quotes[0].quote_no,updated.quote_no);
  last=updated.quote_no;
 }
 await f.api(servicePath('catering'),'PUT',{meal_time:'21:00',expected_revision:initial.revision},409);
 assert.equal((await f.api(servicePath('catering'))).meal_time,'19:30');
 assert.equal((await f.api('bookings/BK-TEST/settlement')).settlement.revision,payment.revision);
});

test('식음료 단독 예약의 시간 변경은 적용 견적만 개정하고 금액·행사 시간·발주와 수납을 유지한다',async t=>{
 const f=setup(t,false);
 const extras=await createSelections(f),total=extras.reduce((sum,row)=>sum+row.amount,0);
 const input={foodOnly:true,customer:'외부 행사',phone:'010-9876-5432',date:DAY,location:'외부 행사장',
  foodStartTime:'16:45',foodEndTime:'22:10',extras};
 const saved=await f.api('quotes','POST',{customer:input.customer,event_date:DAY,total,data:{input,extras,total}});
 const {ref,booking_code:code}=await f.api('food-inquiries','POST',{quote_no:saved.quote_no,confirm:true});
 const order=(await f.api('catering/orders','POST',{inquiry_ref:ref,config:configs.catering,meal_time:'17:00',status:'confirmed'})).item;
 const before=await f.api('inquiries/'+ref),old=before.quotes[0];
 recordReceipt(f,code);
 const issued=await f.api(docPath(code),'PUT',{doc:{...confirmationSettings,amount:total}});
 const link=issued.link;
 assertPublicServiceTime(await readPublicConfirmation(f,link),'catering',configs.catering.meal_time);
 await raisePrices(f);
 const status=await f.api(servicePath('catering','booking',code));
 assert.equal(status.can_edit_status,false);
 let quoteNo=saved.quote_no;
 for(const [kind,meal_time] of [['catering','19:30'],['reception','20:30'],['cocktail','21:00']]){
  const updated=await saveTime(f,servicePath(kind,'booking',code),meal_time);
  assert.notEqual(updated.quote_no,quoteNo);
  const detail=await f.api('inquiries/'+ref),quote=detail.quotes[0];
  const event=detail.item.data.food_event;
  assert.equal(event.quote_no,updated.quote_no);
  assert.equal(quote.data.source_quote_no,quoteNo);
  assert.equal(quote.data.input.foodStartTime,'16:45');
  assert.equal(event.start,'16:45');
  assert.equal(event.end,'22:10');
  assert.equal(detail.item.effective_amount,total);
  assert.deepEqual(amountRows(quote.data.extras),amountRows(extras));
  assert.deepEqual(detail.quotes.find(row=>row.quote_no===saved.quote_no),old);
  assert.equal(quote.data.extras.find(row=>row.kind===kind)[kind].meal_time,meal_time);
  const doc=await f.api(docPath(code));
  assert.equal(doc.needs_reissue,true);
  assert.equal(doc.settlement.net,receiptAmount);
  assert.equal(doc.booking.amount,total);
  const item=kind==='reception'?doc.preview.reception:doc.preview.food_services.find(row=>row.kind===kind);
  assert.equal(item.meal_time,meal_time);
  assert.equal(doc.doc.show_amount,false);
  assert.equal(doc.doc.note,confirmationSettings.note);
  const originalUrl=await readPublicConfirmation(f,link);
  assert.equal(originalUrl.status,404);
  assert.equal(originalUrl.code,'NEEDS_REISSUE');
  await reissueWithSameLink(f,docPath(code),doc,link,kind,meal_time);
  quoteNo=quote.quote_no;
 }
 const orderAfter=(await f.api('catering/orders/'+order.ref)).item;
 assert.equal(orderAfter.meal_time,'19:30');
 assert.equal(orderAfter.total,order.total);
 assert.equal(orderAfter.status,order.status);
 const end=(await f.api('inquiries/'+ref)).item.data.food_event;
 assert.equal(end.version,before.item.data.food_event.version+3);
});

test('문의 없는 기존 뷔페 발주의 시간 수정은 금액이나 상태를 바꾸지 않는다',async t=>{
 const f=setup(t);
 f.db.prepare('UPDATE bookings SET inquiry_ref=NULL').run();
 const order=(await f.api('catering/orders','POST',{booking_code:'BK-TEST',config:configs.catering,meal_time:'17:00',include_in_booking:true})).item;
 const before=(await f.api('bookings')).items[0];
 await f.api(docPath('BK-TEST'),'PUT',{doc:{amount:before.amount}});
 await raisePrices(f);
 const result=await saveTime(f,servicePath('catering'),'18:30');
 assert.equal(result.meal_time,'18:30');
 assert.equal(result.confirm_doc_invalidated,false);
 assert.equal(result.quote_no,undefined);
 const next=(await f.api('catering/orders/'+order.ref)).item;
 assert.equal(next.meal_time,'18:30');
 assert.equal(next.total,order.total);
 assert.equal(next.status,order.status);
 assert.equal((await f.api('bookings')).items[0].amount,before.amount);
 assert.equal((await f.api(docPath('BK-TEST'))).doc.food_services[0].meal_time,'18:30');
});

test('저장 직전에 변경된 문의는 식음료 시간·견적·확정서를 일부만 저장하지 않는다',async t=>{
 const f=setup(t);
 await venueQuote(f,await createSelections(f));
 const path=servicePath('reception');
 const initial=await f.api(path);
 const count=()=>f.db.prepare('SELECT COUNT(*) AS n FROM quotes').get().n;
 const quotes=count(),batch=f.env.DB.batch.bind(f.env.DB);
 f.env.DB.batch=async statements=>{
  f.env.DB.batch=batch;
  f.db.prepare("UPDATE inquiries SET data=json_set(data,'$.changed_by_another_admin',1) WHERE ref=?").run('MS-TEST');
  return batch(statements);
 };
 const failure=await f.api(path,'PUT',{meal_time:'20:30',expected_revision:initial.revision},409);
 assert.equal(failure.code,'SERVICE_CHANGED');
 assert.equal(count(),quotes);
 assert.equal((await f.api(path)).meal_time,initial.meal_time);
 assert.equal((await f.api('inquiries/MS-TEST')).item.data.changed_by_another_admin,1);
 assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM event_log WHERE kind='reservation.service_time'").get().n,0);
});

test('견적에 포함하지 않은 미정 시간은 취소 전까지만 수정할 수 있고 견적 금액은 그대로다',async t=>{
 const f=setup(t);
 await f.api('inquiries/MS-TEST','PATCH',{reception:{...configs.reception,meal_time:''}});
 const path=servicePath('reception','inquiry','MS-TEST');
 const before=await f.api('inquiries/MS-TEST');
 const result=await saveTime(f,path,'12:30');
 assert.equal(result.quote_no,undefined);
 assert.equal(result.confirm_doc_invalidated,false);
 const detail=await f.api('inquiries/MS-TEST');
 assert.equal(detail.item.effective_amount,before.item.effective_amount);
 assert.equal(detail.item.data.reception.meal_time,'12:30');
 await f.api(path,'PUT',{status:'cancelled',expected_revision:result.revision});
 const closed=await f.api(path);
 assert.equal(closed.can_edit_time,false);
 assert.equal((await f.api(path,'PUT',{meal_time:'17:30',expected_revision:closed.revision},409)).code,'SERVICE_TIME_CLOSED');
});

test('현재 적용 견적에서 뺀 뷔페는 예전 발주가 있더라도 서비스 시간을 수정할 수 없다',async t=>{
 const f=setup(t,false),extras=await createSelections(f);
 const input={foodOnly:true,customer:'외부 행사',phone:'010-9876-5432',date:DAY,location:'외부 행사장'};
 async function save(rows,ref=''){
  const total=rows.reduce((sum,row)=>sum+row.amount,0);
  return f.api('quotes','POST',{food_inquiry_ref:ref,customer:input.customer,event_date:DAY,total,data:{input,extras:rows,total}});
 }
 const original=await save(extras);
 const {ref,booking_code:code}=await f.api('food-inquiries','POST',{quote_no:original.quote_no,confirm:true});
 const order=(await f.api('catering/orders','POST',{inquiry_ref:ref,config:configs.catering,status:'confirmed'})).item;
 const snapshot=(await f.api('inquiries/'+ref)).item.data;
 const reduced=await save(extras.filter(row=>row.kind!=='catering'),ref);
 await f.api('food-inquiries/'+ref,'PUT',{quote_no:reduced.quote_no,version:snapshot.food_event.version});
 const path=servicePath('catering','booking',code);
 assert.equal((await f.api(path,'GET',undefined,404)).code,'SERVICE_MISSING');
 assert.equal((await f.api(path,'PUT',{meal_time:'20:00',expected_revision:0},404)).code,'SERVICE_MISSING');
 const reservation=(await f.api(reservationPath)).items.find(row=>row.code===code);
 assert.equal(reservation.catering,null);
 assert(!reservation.services.some(row=>row.kind==='catering'));
 const booking=(await f.api('bookings')).items.find(row=>row.booking_code===code);
 assert(!booking.services.some(row=>row.kind==='catering'));
 assert.equal((await f.api('catering/orders/'+order.ref)).item.meal_time,order.meal_time);
});
