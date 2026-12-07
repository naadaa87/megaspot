import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY, fixture, quoteInput } from './helpers/admin-fixture.mjs';
import { cateringAdmin } from '../functions/api/_catering.js';
import { cocktailAdmin } from '../functions/api/_food_services.js';
import { receptionAdmin } from '../functions/api/_reception.js';
import { onRequestPost as publicInquiry } from '../functions/api/inquiry.js';

const config = {
  catering: { on: true, course: 'classic', people: 60, meal_time: '17:00' },
  reception: { course: 'cf-light', people: 50, format: 'table', meal_time: '17:30' },
  cocktail: { cups: 100, menus: ['mojito'], meal_time: '18:00' },
};
const kinds = Object.keys(config);
const times = Object.fromEntries(kinds.map(kind => [kind, config[kind].meal_time]));
const normalize = {catering:cateringAdmin,reception:receptionAdmin,cocktail:cocktailAdmin};
const reservationPath = 'reservations?from=' + DAY + '&to=' + DAY;
const title = '시간 검증 고객';
const phone = '010-9876-5432';

function setup(t, booking = false) {
  const f = fixture({booking});
  t.after(() => f.db.close());
  return f;
}

function quoteRows(selections) {
  return Object.entries(selections).map(([kind,value]) => {
    const service = normalize[kind](value);
    return {kind, label:kind, [kind]:service, amount:service.total};
  });
}

function foodTimes(values) {
  return Object.fromEntries(kinds.map(kind=>[kind,values[kind]?.meal_time]));
}

function foodQuoteTimes(extras) {
  return Object.fromEntries(extras.filter(row=>kinds.includes(row.kind)).map(row=>[row.kind,row[row.kind].meal_time]));
}

test('공개 문의와 관리자 요청에서 세 서비스의 시작 시각을 저장하고 잘못된 입력을 거절한다', async t => {
  const f = setup(t);
  const body = {name:title,phone,space_id:'megaspot-gundae',date:DAY,agree_privacy:true,...config};
  async function send(value) {
    return publicInquiry({
      env:f.env,
      request:new Request('https://local.test/api/inquiry', {
        method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(value)
      })
    });
  }
  const valid = await send(body);
  assert.equal(valid.status,200);
  const created = await valid.json();
  assert.deepEqual(foodTimes((await f.api('inquiries/'+created.ref)).item.data),times);
  for (const [kind,meal_time] of [['catering','18:15'],['reception','24:00'],['cocktail',['18:30']]]) {
    const invalid = await send({...body,[kind]:{...body[kind],meal_time}});
    assert.equal(invalid.status,400);
    assert.match((await invalid.json()).error,/30분 단위/);
  }
  for (const kind of kinds) {
    for (const meal_time of [undefined, '']) {
      const invalid = await send({...body,[kind]:{...body[kind],meal_time}});
      assert.equal(invalid.status,400);
      assert.equal((await invalid.json()).code,'FOOD_TIME_REQUIRED');
    }
  }
  const noFood = await send({...body,catering:{on:false},reception:null,cocktail:null});
  assert.equal(noFood.status,200);
  const food_request = Object.fromEntries(kinds.map(kind=>[kind,{on:true,time:times[kind]}]));
  const manual = await f.api('inquiries','POST',{name:title,food_request});
  const manualData = (await f.api('inquiries/'+manual.ref)).item.data;
  assert.deepEqual(Object.fromEntries(kinds.map(kind=>[kind,manualData.food_request[kind].time])),times);
  await f.api('inquiries','POST',{name:title,food_request:{cocktail:{on:true,time:'18:30:00'}}},400);
});

test('공개 식음료 단독 문의가 행사 장소와 시작 시각을 저장하고 대관을 만들지 않는다', async t => {
  const f = setup(t);
  const send = body => publicInquiry({env:f.env, request:new Request('https://local.test/api/inquiry', {
    method:'POST', headers:{'content-type':'application/json'},
    body:JSON.stringify({name:title,phone,date:DAY,agree_privacy:true,...body}),
  })});
  const venues = [
    [{id:'megaspot-gundae'},'메가스팟 건대 1호점'],
    [{id:'megaspot-gundae-2'},'메가스팟 건대 2호점'],
    [{id:'other',detail:' 서울 성동구 테스트 행사장 '},'서울 성동구 테스트 행사장'],
  ];
  for (const [index, kind] of kinds.entries()) {
    const [event_location, venue] = venues[index];
    const response = await send({service_kind:kind,event_location,[kind]:config[kind]});
    assert.equal(response.status,200);
    const {ref} = await response.json();
    const {item, bookings} = await f.api('inquiries/'+ref);
    assert.equal(item.space_id,'food-only');
    assert.equal(item.data.inquiry_type,'food-only');
    assert.equal(item.data.reserve,false);
    assert.equal(item.data.food_event.location,venue);
    assert.equal(item.data.food_event.start,'');
    assert.equal(item.data[kind].meal_time,times[kind]);
    assert.equal(bookings.length,0);
    await f.api('food-inquiries/'+ref,'PUT',{version:item.data.food_event.version,message:'요청 확인'});
    assert.equal((await f.api('inquiries/'+ref)).item.data[kind].meal_time,times[kind]);
  }
  for (const extra of [{event_location:{id:'other',detail:'  '}},{event_location:{id:'toString'}},{reserve:true}]) {
    const response = await send({service_kind:'catering',event_location:{id:'megaspot-gundae'},catering:config.catering,...extra});
    assert.equal(response.status,400);
  }
});

test('대관 견적과 예약에서 시간만 바꿔도 금액을 유지하고 확정서는 최신 시간을 사용한다', async t => {
  const f = setup(t,true);
  const extras = quoteRows(config);
  const total = extras.reduce((sum,row)=>sum+row.amount,500_000);
  const quote = await f.api('quotes','POST',{
    inquiry_ref:'MS-TEST',customer:'검증 고객',event_date:DAY,total,
    data:{ input:quoteInput({ extras }), extras, total }
  });
  const before = await f.api('inquiries/MS-TEST');
  const original = before.quotes.find(row=>row.quote_no===quote.quote_no);
  assert.deepEqual(foodTimes(before.item.data),times);
  assert.deepEqual(foodQuoteTimes(original.data.extras),times);
  assert.deepEqual(foodQuoteTimes(original.data.input.extras),times);

  const docPath = 'bookings/BK-TEST/confirm-doc';
  await f.api(docPath,'PUT',{doc:{amount:total},reception_revision:before.item.data.reception_revision});
  const issued = await f.api(docPath);
  assert.equal(issued.doc.reception.meal_time,times.reception);
  assert.equal(issued.doc.food_services.find(row=>row.kind==='cocktail').meal_time,times.cocktail);
  assert.equal(issued.doc.food_services.find(row=>row.kind==='catering').meal_time,times.catering);

  for (const kind of kinds) {
    await f.api('inquiries/MS-TEST','PATCH',{[kind]:{...config[kind],meal_time:'18:30:00'}},400);
    await f.api('inquiries/MS-TEST','PATCH',{[kind]:{...config[kind],meal_time:'19:30'}});
  }
  const currentTimes = Object.fromEntries(kinds.map(kind=>[kind,'19:30']));
  const after = await f.api('inquiries/MS-TEST');
  assert.deepEqual(foodTimes(after.item.data),currentTimes);
  assert.deepEqual(foodQuoteTimes(after.item.data.quote_input.extras),currentTimes);
  assert.deepEqual(after.quotes.find(row=>row.quote_no===quote.quote_no).data,original.data);
  assert.equal(after.item.effective_amount,total);
  const reservation = (await f.api(reservationPath)).items.find(row=>row.code==='BK-TEST');
  assert.equal(reservation.amount,total);
  assert.deepEqual(Object.fromEntries(reservation.services.map(row=>[row.kind,row.meal_time])),currentTimes);
  const next = await f.api(docPath);
  assert.equal(next.doc,null);
  assert.equal(next.reception.meal_time,'19:30');
  assert(next.food_services.every(row=>row.meal_time==='19:30'));
});

test('식음료 단독 견적의 서비스 시간은 행사 시간과 별개이며 예약에 적용된다', async t => {
  const f = setup(t);
  const extras = quoteRows(config);
  const total = extras.reduce((sum,row)=>sum+row.amount,0);
  const input = {
    foodOnly:true, customer:title, phone, location:'외부 행사장', date:DAY, people:60,
    foodStartTime:'16:35', foodEndTime:'21:15', extras,
  };
  const payload = {customer:title,event_date:DAY,total,data:{input,extras,total}};
  const original = await f.api('quotes','POST',payload);
  const created = await f.api('food-inquiries','POST',{quote_no:original.quote_no,confirm:true});
  const inquiryPath = 'inquiries/'+created.ref;
  const docPath = 'bookings/'+created.booking_code+'/confirm-doc';
  const selected = (await f.api(inquiryPath)).item.data;
  assert.deepEqual(foodTimes(selected),times);
  assert.equal(selected.food_event.start,'16:35');
  assert.equal(selected.food_event.end,'21:15');
  await f.api('catering/orders','POST',{inquiry_ref:created.ref,config:config.catering,status:'confirmed'});
  await f.api(docPath,'PUT',{doc:{amount:total}});
  const nextExtras = extras.map(row=>({...row,[row.kind]:{...row[row.kind],meal_time:row.kind==='reception'?'':'20:30'}}));
  const nextQuote = await f.api('quotes','POST',{...payload,food_inquiry_ref:created.ref,data:{...payload.data,extras:nextExtras}});
  await f.api('food-inquiries/'+created.ref,'PUT',{quote_no:nextQuote.quote_no,version:selected.food_event.version});
  const current = await f.api(inquiryPath);
  assert.deepEqual(foodTimes(current.item.data),{catering:'20:30',reception:'',cocktail:'20:30'});
  assert.equal(current.item.data.food_event.start,'16:35');
  assert.equal(current.item.effective_amount,total);
  assert.deepEqual(foodQuoteTimes(current.quotes.find(row=>row.quote_no===original.quote_no).data.extras),times);
  const reservation = (await f.api(reservationPath)).items.find(row=>row.code===created.booking_code);
  assert.equal(reservation.services.find(row=>row.kind==='catering').meal_time,'20:30');
  assert.equal(reservation.services.find(row=>row.kind==='reception').meal_time,undefined);
  const doc = await f.api(docPath);
  assert.equal(doc.needs_reissue,true);
  assert.equal(doc.preview.food_event.start,'16:35');
  assert.equal(doc.preview.reception.meal_time,'');
  assert(doc.preview.food_services.every(row=>row.meal_time==='20:30'));
});

test('예전 식사 시각은 그대로 저장할 수 있고 새로 입력하는 식사 시각에는 30분 단위를 적용한다', async t => {
  const f = setup(t,true);
  const stored = cateringAdmin(config.catering);
  f.db.prepare("UPDATE inquiries SET data=json_set(data,'$.catering',json(?)) WHERE ref=?").run(JSON.stringify({...stored,meal_time:'17:15'}),'MS-TEST');
  const {meal_time,...buffet} = config.catering;
  await f.api('inquiries/MS-TEST','PATCH',{catering:buffet});
  assert.equal((await f.api('inquiries/MS-TEST')).item.data.catering.meal_time,'17:15');
  await f.api('inquiries/MS-TEST','PATCH',{catering:{...buffet,meal_time:'17:15'}});
  await f.api('inquiries/MS-TEST','PATCH',{catering:{...buffet,meal_time:'17:45'}},400);
  const order = await f.api('catering/orders','POST',{inquiry_ref:'MS-TEST',config:buffet});
  assert.equal(order.item.meal_time,'17:15');
  await f.api('catering/orders/'+order.item.ref,'PATCH',{meal_time:'17:45'},400);
  const updated = await f.api('catering/orders/'+order.item.ref,'PATCH',{meal_time:'18:30'});
  assert.equal(updated.item.meal_time,'18:30');
  assert.equal((await f.api('inquiries/MS-TEST')).item.data.catering.meal_time,'18:30');
  const cleared = await f.api('catering/orders/'+order.item.ref,'PATCH',{meal_time:''});
  assert.equal(cleared.item.meal_time,'');
  assert.equal((await f.api('inquiries/MS-TEST')).item.data.catering.meal_time,'');
});

test('저장되어 있던 단독 견적의 세부 시간은 다른 항목을 수정해도 보존한다', async t => {
  const f = setup(t);
  const extras = quoteRows({catering:config.catering});
  const total = extras[0].amount;
  const payload = {
    customer:title,event_date:DAY,total,
    data:{input:{foodOnly:true,extras,foodStartTime:'16:45'},extras,total}
  };
  const original = await f.api('quotes','POST',payload);
  f.db.prepare("UPDATE quotes SET data=json_set(data,'$.extras[0].catering.meal_time','17:15','$.input.extras[0].catering.meal_time','17:15') WHERE quote_no=?")
    .run(original.quote_no);
  const old = (await f.api('quotes')).items.find(row=>row.quote_no===original.quote_no);
  const revision = {...payload,data:{...old.data,input:{...old.data.input,foodStartTime:'16:40'}}};
  await f.api('quotes','POST',revision,400);
  const revised = await f.api('quotes','POST',{...revision,source_quote_no:original.quote_no});
  const current = (await f.api('quotes')).items;
  assert.equal(current.find(row=>row.quote_no===revised.quote_no).data.extras[0].catering.meal_time,'17:15');
  assert.deepEqual(current.find(row=>row.quote_no===original.quote_no),old);
});
