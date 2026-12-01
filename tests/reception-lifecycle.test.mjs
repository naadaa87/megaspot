import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,saveQuote,quoteInput} from './helpers/admin-fixture.mjs';
import C from '../assets/js/reception-calc.js';
import O from '../assets/js/inquiry-overview.js';
const row=(course='classic',people=50,format='table')=>{const q=C.quote(people,format,course);return {kind:'reception',label:q.courseName,amount:q.total,reception:{course,people,format}};};
function setup(t,booking=true){const f=fixture({booking});t.after(()=>f.db.close());return f;}
async function current(f){return (await f.api('inquiries/MS-TEST')).item;}
for(const course of C.data.courses)for(const format of ['table','box','lunchbox'])test(`${course.name}·${format}: 인원 변경·취소 견적 저장·복원이 전체 금액에 반영`,async t=>{
 const f=setup(t);const first=row(course.id,50,format),extra={label:'별도 장비',amount:80000};await saveQuote(f.api,{total:580000+first.amount,extras:[first,extra],input:quoteInput({extras:[first,extra]})});const original=(await f.api('inquiries/MS-TEST')).quotes[0];
 for(const people of [51,100,101]){await f.api('inquiries/MS-TEST','PATCH',{reception:{course:course.id,people,format}});const it=await current(f),q=C.quote(people,format,course.id);assert.equal(it.effective_amount,580000+q.total);assert.equal(it.data.quote_input.extras.find(x=>x.kind==='reception').amount,q.total);assert.equal(it.data.quote_input.extras.find(x=>x.label==='별도 장비').amount,80000);assert.equal(it.data.quote_input.discVal,10);assert.equal((await f.api('bookings')).items[0].amount,it.effective_amount);assert.equal(O.build(it,{roomAmount:580000}).total,it.effective_amount);}
 await f.api('inquiries/MS-TEST','PATCH',{reception:{course:course.id,people:101,format,status:'cancelled'}});let it=await current(f);assert.equal(it.effective_amount,580000);assert.equal(it.data.quote_input.extras.filter(x=>x.kind==='reception').length,0);
 await saveQuote(f.api,{total:580000,extras:it.data.quote_input.extras,input:it.data.quote_input});it=await current(f);assert.equal(it.data.reception_in_quote,true);
 await f.api('inquiries/MS-TEST','PATCH',{reception:{course:course.id,people:50,format,status:'confirmed'}});it=await current(f);assert.equal(it.effective_amount,580000+first.amount);assert.equal(it.data.included_reception_amount,first.amount);assert.equal((await f.api('bookings')).items[0].amount,it.effective_amount);assert.equal(it.data.quote_input.extras.filter(x=>x.kind==='reception').length,1);
 const old=(await f.api('inquiries/MS-TEST')).quotes.find(x=>x.quote_no===original.quote_no);assert.equal(old.total,original.total);assert.equal(old.data.extras[0].reception.people,50);assert.equal(C.quoteCurrent(old.data.input,it.data),false);
});
test('명시적으로 견적에서 제외한 선택은 변경·취소·복원해도 다시 더하지 않음',async t=>{
 const f=setup(t);await saveQuote(f.api,{total:2645000,extras:[row()]});await saveQuote(f.api,{total:500000,extras:[],input:quoteInput({receptionExcluded:true})});for(const status of ['cancelled','confirmed'])await f.api('inquiries/MS-TEST','PATCH',{reception:{course:'premium',people:51,format:'box',status}});const it=await current(f);assert.equal(it.effective_amount,500000);assert.equal(it.data.reception_in_quote,false);assert.equal(it.data.quote_input.extras.length,0);
});
test('오래 열린 견적·케이터링·확정서 화면의 저장은 이전 구성으로 덮어쓰지 못함',async t=>{
 const f=setup(t);await saveQuote(f.api,{total:2645000,extras:[row()],input:quoteInput({extras:[row()]})});const old=await current(f),draft=old.data.quote_input,oldRev=C.revision(old.data);
 await f.api('inquiries/MS-TEST','PATCH',{reception:{course:'premium',people:50,format:'table'},reception_revision:oldRev});const rev=C.revision((await current(f)).data);
 await f.api('quotes','POST',{inquiry_ref:'MS-TEST',total:2645000,data:{input:draft,extras:[row()]}},409);
 await f.api('inquiries/MS-TEST','PATCH',{reception:{course:'classic',people:50,format:'table'},reception_revision:oldRev},409);
 await f.api('bookings/BK-TEST/confirm-doc','PUT',{doc:{amount:2645000},reception_revision:oldRev},409);
 await f.api('bookings/BK-TEST/confirm-doc','PUT',{doc:{amount:2645000}},409);
 const it=await current(f);assert.equal(it.data.reception.course,'premium');assert.equal(it.effective_amount,3195000);assert.equal((await f.api('bookings/BK-TEST/confirm-doc')).doc,null);
 await f.api('bookings/BK-TEST/confirm-doc','PUT',{doc:{amount:3195000},reception_revision:rev});assert.equal((await f.api('bookings/BK-TEST/confirm-doc')).doc.reception.course,'premium');
});
test('같은 금액의 방식 변경도 오래 열린 확정서를 차단하고, 변경 없는 저장은 발급본 유지',async t=>{
 const f=setup(t);const r=row('classic',50,'box');await saveQuote(f.api,{total:2535000,extras:[r]});let it=await current(f);const rev=C.revision(it.data);await f.api('bookings/BK-TEST/confirm-doc','PUT',{doc:{amount:2535000},reception_revision:rev});await f.api('inquiries/MS-TEST','PATCH',{reception:{course:'classic',people:50,format:'box'},reception_revision:rev});assert.ok((await f.api('bookings/BK-TEST/confirm-doc')).doc);
 await f.api('inquiries/MS-TEST','PATCH',{reception:{course:'classic',people:50,format:'lunchbox'},reception_revision:rev});await f.api('bookings/BK-TEST/confirm-doc','PUT',{doc:{amount:2535000},reception_revision:rev},409);assert.equal((await f.api('bookings/BK-TEST/confirm-doc')).doc,null);
});
test('대관 견적에 포함하지 않은 케이터링의 취소·복원은 예약 금액을 바꾸지 않음',async t=>{
 const f=setup(t);for(const status of ['pending','cancelled','confirmed']){await f.api('inquiries/MS-TEST','PATCH',{reception:{course:'signature',people:50,format:'table',status}});assert.equal((await f.api('bookings')).items[0].amount,500000);}const d=(await f.api('bookings/BK-TEST/confirm-doc')).reception;assert.equal(d.included,false);
});
test('케이터링 금액이 올라도 이미 받은 금액은 실제 결제·환불 내역 기준',async t=>{
 const f=setup(t);await saveQuote(f.api,{total:2645000,extras:[row()]});f.db.prepare('INSERT INTO orders(oid,product_id,title,price,buyer_name,buyer_phone,data,status,booking_code,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run('PAID-TEST','room','실제 결제',2645000,'검증','010-1234-5678','{}','paid','BK-TEST','2026-11-03');await f.api('inquiries/MS-TEST','PATCH',{reception:{course:'signature',people:50,format:'table'}});let r=await f.api('bookings/BK-TEST/confirm-doc');assert.equal(r.booking.amount,3745000);assert.equal(r.booking.paid_amount,2645000);f.db.prepare('INSERT INTO payapp_refunds(mul_no,oid,amount,created_at) VALUES(?,?,?,?)').run('REFUND-TEST','PAID-TEST',100000,'2026-11-03');r=await f.api('bookings/BK-TEST/confirm-doc');assert.equal(r.booking.paid_amount,2545000);
});
test('코스·방식 미정 또는 301명 이상 문의도 가짜 인원을 넣지 않고 취소할 수 있음',async t=>{
 const f=setup(t);for(const selection of [{course:'all',people:301,format:''},{course:'signature',people:301,format:'table'},{course:'all',people:null,format:''}]){await f.api('inquiries/MS-TEST','PATCH',{reception:{...selection,status:'cancelled'}});const it=await current(f);assert.equal(it.data.reception.people,selection.people);assert.equal(it.data.reception.course,selection.course);assert.equal(it.data.reception.total,null);assert.equal(it.data.reception.status,'cancelled');assert.equal((await f.api('bookings')).items[0].amount,500000);await f.api('inquiries/MS-TEST','PATCH',{reception:{...selection,status:'pending'}});assert.equal((await current(f)).data.reception.people,selection.people);assert.equal((await current(f)).data.reception.total,null);}
});
test('상담 중인 구성을 포함한 견적을 저장한 뒤 조건을 정하면 금액이 자동 반영됨',async t=>{
 const f=setup(t);await f.api('inquiries/MS-TEST','PATCH',{reception:{course:'all',people:301,format:'',status:'pending'}});let it=await current(f);const input=C.syncQuote(quoteInput(),it.data,true);assert.match(input.note,/상담 필요/);await saveQuote(f.api,{total:500000,input,extras:[]});it=await current(f);assert.equal(it.data.reception_in_quote,true);assert.match(it.data.quote_input.note,/상담 필요/);await f.api('inquiries/MS-TEST','PATCH',{reception:{course:'light',people:50,format:'table'}});it=await current(f);assert.equal(it.effective_amount,2095000);assert.equal(it.data.quote_input.extras[0].amount,1595000);assert.doesNotMatch(it.data.quote_input.note,/상담 필요/);
});
test('취소 후 0원이 되는 견적도 0원을 유지하고 복원 시 정확히 재합산',async t=>{
 const f=setup(t);await saveQuote(f.api,{total:2145000,extras:[row()],input:quoteInput({discVal:100,extras:[row()]})});await f.api('inquiries/MS-TEST','PATCH',{reception:{course:'classic',people:50,format:'table',status:'cancelled'}});let it=await current(f);assert.equal(it.effective_amount,0);await saveQuote(f.api,{total:0,input:it.data.quote_input,extras:[]});assert.equal((await f.api('bookings')).items[0].amount,0);await f.api('inquiries/MS-TEST','PATCH',{reception:{course:'classic',people:50,format:'table',status:'confirmed'}});assert.equal((await current(f)).effective_amount,2145000);
});

for (const booking of [false, true]) {
  test(`${booking ? '확정 예약' : '예약 대기'}의 상담용 케이터링을 통합 견적에 저장하면 문의·예약현황 금액이 갱신된다`, async t => {
    const { api, data } = setup(t, booking);
    const roomAmount = 6_872_000;
    const cateringAmount = 5_390_000;
    const total = 12_262_000;
    const ref = 'MS-TEST';
    const inquiryPath = 'inquiries/' + ref;
    const reservationPath = 'reservations?from=' + data.date + '&to=' + data.date;
    const status = booking ? '예약 확정' : '문의 접수';
    const reservationStatus = booking ? 'confirmed' : status;
    const base = quoteInput({
      date: data.date, start: 10, end: 24, people: 140, roomAgreement: { base: roomAmount },
      discType: 'none', discVal: 0, discWhy: ''
    });
    function save(input, amount) {
      return api('quotes', 'POST', {
        inquiry_ref: ref, customer: input.customer, event_date: data.date, total: amount, mark_sent: false,
        data: {
          input, lines: [{ label: '공간 이용료 (협의 금액)', amount: roomAmount }],
          subtotal: roomAmount, discount: 0, extras: input.extras, total: amount
        }
      });
    }

    const original = await save(base, roomAmount);
    await api(inquiryPath, 'PATCH', { total: roomAmount });
    await api(inquiryPath, 'PATCH', {
      reception: { course: 'cf-light', people: 180, format: 'table', status: 'pending', budget_per_person: 25_000 }
    });

    const before = await api(inquiryPath);
    const listBefore = (await api('inquiries')).items.find(item => item.ref === ref);
    const reservationBefore = (await api(reservationPath)).items.find(item => item.ref === ref);
    assert.equal(before.item.data.reception.total, cateringAmount);
    assert.equal(before.item.data.included_reception_amount, 0);
    assert.equal(before.item.effective_amount, roomAmount);
    const beforeSummary = O.build(before.item, { roomAmount, savedAmount: roomAmount, editable: true });
    assert.equal(beforeSummary.total, total);
    assert.match(O.render(beforeSummary), /data-food-quote="reception"/);
    assert.doesNotMatch(O.customerText(beforeSummary), /현재 견적에 미반영/);
    assert.equal(listBefore.effective_amount, roomAmount);
    assert.equal(listBefore.status, status);
    assert.equal(reservationBefore.amount, roomAmount);
    assert.equal(reservationBefore.status, reservationStatus);

    const revised = C.syncQuote(base, before.item.data, true);
    const saved = await save(revised, total);

    const after = await api(inquiryPath);
    const listAfter = (await api('inquiries')).items.find(item => item.ref === ref);
    const reservationAfter = (await api(reservationPath)).items.find(item => item.ref === ref);
    assert.notEqual(saved.quote_no, original.quote_no);
    assert.equal(after.item.effective_amount, total);
    assert.equal(after.item.data.included_reception_amount, cateringAmount);
    assert.equal(after.item.data.reception.status, 'pending');
    const afterSummary = O.build(after.item, { roomAmount, savedAmount: total, editable: true });
    assert.equal(afterSummary.total, total);
    assert.doesNotMatch(O.render(afterSummary), /data-food-quote="reception"/);
    assert.equal(listAfter.effective_amount, total);
    assert.equal(listAfter.status, status);
    assert.equal(reservationAfter.amount, total);
    assert.equal(reservationAfter.status, reservationStatus);
    assert.equal(reservationAfter.kind, booking ? 'booking' : 'pending');
    const newQuote = after.quotes.find(quote => quote.quote_no === saved.quote_no);
    assert.equal(newQuote.total, total);
    assert.deepEqual(newQuote.data.extras.filter(item => item.kind === 'reception').map(item => item.amount), [cateringAmount]);
    const oldQuote = after.quotes.find(quote => quote.quote_no === original.quote_no);
    assert.equal(oldQuote.total, roomAmount);
    assert.deepEqual(oldQuote.data.extras, []);
  });
}
