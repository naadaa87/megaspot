import test from 'node:test';
import assert from 'node:assert/strict';
import {DAY,NEXT,fixture,quoteInput,saveQuote} from './helpers/admin-fixture.mjs';
import {quoteUi} from './helpers/admin-quote-fixture.mjs';
import {cateringAdmin} from '../functions/api/_catering.js';
function editedInput(ui,{percent=10}={}){
 const E=ui.ctx.E0.forSpace('megaspot-gundae-2'),date='2026-12-18',q=E.quote({date,start:10,end:17,people:300,adminHours:true,options:{cleaning:true,manager:{count:2,hours:6}}});
 const discount=Math.round(q.total*percent/100);
 return {edit:true,name:'문서 검증 고객',phone:'',space_id:'megaspot-gundae-2',date,start_h:10,end_h:17,headcount:300,purpose:'party',options:{cleaning:true,manager:{count:2,hours:6}},amount_mode:'auto',total:q.total-discount,price_adjustment:{type:'pct',value:percent,reason:'기존 할인',discount,base_total:q.total,total:q.total-discount},estimate:E.summaryText(q,'단체 파티·기념행사',{type:'pct',value:percent,reason:'기존 할인',discount,base_total:q.total,total:q.total-discount})};
}
test('문의 수정 저장 → 최신 문의 견적의 PDF 출력 양식과 고객 안내문에 조건·옵션·할인·총액 반영',async t=>{
 const f=fixture();t.after(()=>f.db.close());const ui=quoteUi(),input=editedInput(ui);await f.api('inquiries/MS-TEST','PATCH',input);const r=await f.api('inquiries/MS-TEST');ui.open(r.item,r.quotes);const doc=ui.documents();
 assert.equal(doc.total,input.total);for(const expected of ['메가스팟 건대 2호','300명','기존 할인',input.total.toLocaleString('ko-KR')+'원','뒷정리·청소 지원','현장 매니저']){assert.ok(doc.html.includes(expected),expected);assert.ok(doc.text.includes(expected),expected);}
 assert.match(doc.html,/2026년 12월 18일/);assert.match(doc.html,/10:00.*17:00/);assert.match(doc.html,/2명 × 6시간/);
});
test('원의 자리까지 적용된 문의 할인 금액이 PDF·안내문으로 이동해도 달라지지 않음',async t=>{
 const f=fixture();t.after(()=>f.db.close());const ui=quoteUi(),input=editedInput(ui,{percent:17.3});await f.api('inquiries/MS-TEST','PATCH',input);const r=await f.api('inquiries/MS-TEST');ui.open(r.item,r.quotes);assert.equal(ui.documents().total,input.total);
});
test('문의에서 직접 확정한 금액도 최신 조건의 PDF·고객 안내문에서 유지',async t=>{
 const f=fixture();t.after(()=>f.db.close());const ui=quoteUi(),input=editedInput(ui);await f.api('inquiries/MS-TEST','PATCH',input);await f.api('inquiries/MS-TEST','PATCH',{total:900000});const r=await f.api('inquiries/MS-TEST');ui.open(r.item,r.quotes);const doc=ui.documents();assert.equal(doc.total,900000);assert.match(doc.text,/합계 900,000원/);assert.match(doc.html,/300명/);
});
test('수정 전 저장 견적을 열면 변경을 알리고 최신 문의로 문서를 만들며 기존 발행 원본은 보존',async t=>{
 const f=fixture();t.after(()=>f.db.close());const ui=quoteUi();await saveQuote(f.api,{input:quoteInput()});const before=await f.api('inquiries/MS-TEST'),old=before.quotes[0],original=JSON.stringify(old.data);
 const input=editedInput(ui);await f.api('inquiries/MS-TEST','PATCH',input);const current=await f.api('inquiries/MS-TEST');await ui.saved(old,current.item);const doc=ui.documents();assert.equal(doc.total,input.total);assert.equal(doc.input.people,300);assert.ok(ui.messages.some(x=>/변경/.test(x)));assert.equal(JSON.stringify((await f.api('inquiries/MS-TEST')).quotes[0].data),original);
});
test('수동 협의 금액·할인·옵션을 견적으로 저장하고 다시 열어도 동일',async t=>{
 const f=fixture();t.after(()=>f.db.close());const ui=quoteUi(),input={...editedInput(ui),amount_mode:'manual',total:900000,price_adjustment:{type:'pct',value:10,reason:'협의 할인',base_total:1000000,discount:100000,total:900000}};
 await f.api('inquiries/MS-TEST','PATCH',input);let r=await f.api('inquiries/MS-TEST');ui.open(r.item,r.quotes);let doc=ui.documents();assert.equal(doc.total,900000);assert.match(doc.html,/<td>공간 이용료<\/td>.*?<td>500,000원<\/td>/);assert.match(doc.text,/현장 매니저.*2명 × 6시간.*300,000원/);assert.match(doc.text,/10% 할인\(협의 할인\) -100,000원/);
 ui.ctx.invalidateQuote(false);assert.equal(ui.documents().total,900000);ui.ctx.invalidateQuote(true);assert.equal(ui.documents().total,900000);
 await f.api('quotes','POST',ui.ctx.payload());r=await f.api('inquiries/MS-TEST');const reopened=quoteUi();await reopened.saved(r.quotes[0],r.item);assert.equal(reopened.documents().total,900000);assert.equal(reopened.ctx.quoteHistorical,false);
 reopened.ctx.invalidateQuote(true,true);assert.equal(reopened.ctx.Q.roomAgreement,undefined);assert.notEqual(reopened.documents().total,900000);
});
for(const effective of [4846000,5166000])test(`saved room agreement can be itemized without changing the booking total of ${effective}`,async t=>{
 const space='megaspot-gundae-2',f=fixture({booking:true,space}),ui=quoteUi();
 t.after(()=>f.db.close());
 const catering=cateringAdmin({course:'basic',people:70,beer:1,soju:20,fee:100000});
 assert.equal(catering.total,3366000);
 const extras=[{kind:'catering',label:'출장뷔페',amount:catering.total,catering}];
 const input=quoteInput({space,people:70,start:18,end:22,discType:'none',discVal:0,discWhy:'',
   opts:{manager:{on:true,count:3,hours:4},cleaning:true},roomAgreement:{base:1480000},extras});
 const total=4846000;
 const saved=await f.api('quotes','POST',{inquiry_ref:'MS-TEST',customer:input.customer,event_date:DAY,total,
   data:{input,lines:[{label:'공간 이용료 (협의 금액)',desc:'18:00–22:00 · 70명',amount:1480000}],
     subtotal:1480000,discount:0,extras,total,validUntil:NEXT}});
 f.db.prepare("UPDATE inquiries SET email='current@example.com' WHERE ref='MS-TEST'").run();
 if(effective!==total){
   f.db.prepare("UPDATE inquiries SET data=json_set(data,'$.total',?,'$.amount_mode','auto') WHERE ref='MS-TEST'").run(effective);
   f.db.prepare("UPDATE bookings SET amount=? WHERE booking_code='BK-TEST'").run(effective);
 }
 const beforeInquiry=f.db.prepare("SELECT * FROM inquiries WHERE ref='MS-TEST'").get();
 const beforeBooking=f.db.prepare("SELECT * FROM bookings WHERE booking_code='BK-TEST'").get();
 const current=await f.api('inquiries/MS-TEST'),original=current.quotes[0];
 Object.assign(ui.state,current);
 assert.equal(await ui.ctx.editSavedQuote(original,'MS-TEST'),true);
 assert.equal(ui.ctx.canItemizeSavedAgreement(),true);
 ui.ctx.itemizeSavedAgreement();
 const {html,text}=ui.documents();
 const payload=ui.ctx.payload();
 assert.deepEqual(Array.from(payload.data.lines,line=>[line.label,line.amount]),
   [['공간 이용료',980000],['현장 매니저',300000],['뒷정리·청소 지원',200000]]);
 for(const amount of ['980,000원','300,000원','200,000원','3,366,000원','4,846,000원']){
   assert.ok(html.includes(amount),amount);
   assert.ok(text.includes(amount),amount);
 }
 assert.equal(payload.itemize_room_agreement,true);
 const invalid=JSON.parse(JSON.stringify(payload));invalid.data.lines[0].amount+=100;
 await f.api('quotes','POST',invalid,400);
 const revised=await f.api('quotes','POST',payload);
 assert.equal(revised.quote_only,true);
 assert.notEqual(revised.quote_no,saved.quote_no);
 const after=await f.api('inquiries/MS-TEST');
 assert.equal(after.quotes[0].total,total);
 assert.equal(after.quotes[0].data.validUntil,NEXT);
 assert.deepEqual(after.quotes.find(q=>q.quote_no===saved.quote_no).data,original.data);
 assert.equal(after.bookings[0].amount,current.bookings[0].amount);
 assert.equal(after.item.email,'current@example.com');
 assert.equal(after.item.effective_amount,effective);
 if(effective!==total)assert.deepEqual(f.db.prepare("SELECT * FROM inquiries WHERE ref='MS-TEST'").get(),beforeInquiry);
 assert.deepEqual(f.db.prepare("SELECT * FROM bookings WHERE booking_code='BK-TEST'").get(),beforeBooking);
 await f.api('quotes','POST',payload,409);
});
test('agreement below the option list prices keeps the total and identifies unallocated items',()=>{
 const ui=quoteUi();
 Object.assign(ui.ctx.Q,{date:DAY,people:70,roomAgreement:{base:100000},opts:{manager:{on:true,count:3,hours:4},cleaning:true}});
 const {html,total}=ui.documents();
 assert.equal(total,100000);
 assert.match(html,/공간·옵션 협의 금액/);
 assert.equal((html.match(/개별 금액 확인 필요/g)||[]).length,2);
});
test('자동 계산으로 수정하면 이전 견적의 임의 추가 항목과 할인은 다시 붙지 않음',async t=>{
 const f=fixture();t.after(()=>f.db.close());await saveQuote(f.api,{input:quoteInput({extras:[{label:'이전 협의 추가',amount:123000}]})});const ui=quoteUi(),input={...editedInput(ui),price_adjustment:null};input.total=ui.ctx.E0.forSpace(input.space_id).quote({date:input.date,start:10,end:17,people:300,adminHours:true,options:input.options}).total;await f.api('inquiries/MS-TEST','PATCH',input);const r=await f.api('inquiries/MS-TEST');ui.open(r.item,r.quotes);const doc=ui.documents();assert.equal(doc.total,input.total);assert.doesNotMatch(doc.text,/이전 협의 추가|10% 할인/);
});
for(const [field,value]of [['date','2026-12-19'],['start_h',11],['end_h',18],['headcount',301],['space_id','megaspot-gundae-2'],['options',{cleaning:true}]])test(`총액이 같아도 문의 ${field} 변경은 예전 견적에서 감지`,async t=>{
 const f=fixture();t.after(()=>f.db.close());await saveQuote(f.api);const before=await f.api('inquiries/MS-TEST'),old=before.quotes[0];const input={edit:true,...before.item.data,[field]:value,amount_mode:'manual',total:old.total};await f.api('inquiries/MS-TEST','PATCH',input);const r=await f.api('inquiries/MS-TEST'),ui=quoteUi();await ui.saved(old,r.item);assert.ok(ui.messages.some(x=>/변경/.test(x)));assert.equal(ui.documents().total,old.total);
 const original=ui.elements['#q-msg'].child;await original.onclick();assert.equal(ui.ctx.quoteHistorical,true);const doc=ui.documents();assert.equal(doc.total,old.total);assert.match(doc.html,/변경 전 견적 원본/);assert.match(doc.text,/변경 전 견적 원본/);
});
test('총액이 같은 할인 사유 변경도 예전 문서와 구분',async t=>{
 const f=fixture();t.after(()=>f.db.close());await saveQuote(f.api);const before=await f.api('inquiries/MS-TEST'),old=before.quotes[0];await f.api('inquiries/MS-TEST','PATCH',{edit:true,...before.item.data,amount_mode:'manual',total:630000,price_adjustment:{type:'pct',value:10,reason:'변경한 협의 사유',base_total:700000,discount:70000,total:630000}});const r=await f.api('inquiries/MS-TEST'),ui=quoteUi();await ui.saved(old,r.item);const doc=ui.documents();assert.equal(doc.total,630000);assert.match(doc.html,/변경한 협의 사유/);assert.match(doc.text,/변경한 협의 사유/);assert.ok(ui.messages.some(x=>/변경/.test(x)));
});

test('저장한 견적 수정으로 과거 할인·옵션·별도 항목·출장뷔페를 불러와 새 번호로 저장', async t=>{
 const f=fixture();t.after(()=>f.db.close());
 const catering=cateringAdmin({course:'basic',people:130,note:'기존 메뉴'});
 assert.ok(catering.total>0);
 const extras=[{label:'테이블보',amount:208000},{kind:'catering',label:'출장뷔페 · 기존 메뉴',amount:catering.total,catering}];
 const input=quoteInput({people:130,discType:'won',discVal:202000,discWhy:'예산 조정',
   opts:{manager:{on:true,count:2,hours:4},cleaning:true,banner:true},extras});
 const total=700000-202000+208000+catering.total;
 await saveQuote(f.api,{input,extras,total});
 const original=(await f.api('inquiries/MS-TEST')).quotes[0];
 await f.api('inquiries/MS-TEST','PATCH',{total:total+15000});

 const current=await f.api('inquiries/MS-TEST'),ui=quoteUi();
 Object.assign(ui.state,current);
 await ui.ctx.loadSavedQuote(original,'MS-TEST');
 assert.equal(ui.elements['#q-edit-saved'].hidden,false);
 assert.match(ui.messages.at(-1),/이 견적 수정/);
 assert.equal(await ui.ctx.editSavedQuote(original,'MS-TEST'),true);
 assert.equal(ui.ctx.quoteHistorical,false);
 assert.equal(ui.elements['#q-people'].focused,true);
 assert.equal(ui.documents().total,total);
 assert.equal(ui.ctx.Q.discVal,202000);
 assert.ok(ui.ctx.Q.opts.cleaning&&ui.ctx.Q.opts.banner);
 assert.equal(ui.ctx.Q.opts.manager.count,2);
 assert.equal(ui.ctx.Q.extras[0].amount,208000);
 assert.equal(ui.ctx.Q.extras[1].catering.people,130);

 ui.ctx.Q.people=143;
 ui.ctx.onQuoteInput({target:{id:'q-people',dataset:{}}});
 assert.equal(await ui.ctx.ensureCurrentQuote('save'),true);
 const payload=ui.ctx.payload();
 assert.equal(payload.source_quote_no,original.quote_no);
 assert.equal(payload.expected_inquiry_version,current.quote_edit_version);
 const saved=await f.api('quotes','POST',payload);
 const result=await f.api('inquiries/MS-TEST');
 assert.notEqual(saved.quote_no,original.quote_no);
 assert.deepEqual(result.quotes.at(-1),original);
 assert.equal(result.quotes[0].data.input.people,143);
 assert.equal(result.quotes[0].data.input.discVal,202000);
 assert.equal(result.quotes[0].data.extras[0].amount,208000);
 assert.equal(result.quotes[0].data.extras[1].catering.people,130);
});
test('수정본을 여는 동안 문의가 바뀌면 저장을 멈추고 작성한 인원을 남김', async t=>{
 const f=fixture();t.after(()=>f.db.close());
 await saveQuote(f.api);
 const ui=quoteUi();
 Object.assign(ui.state,await f.api('inquiries/MS-TEST'));
 const saved=ui.state.quotes[0];
 assert.equal(await ui.ctx.editSavedQuote(saved,'MS-TEST'),true);
 ui.ctx.Q.people=35;
 ui.ctx.onQuoteInput({target:{id:'q-people',dataset:{}}});
 await f.api('inquiries/MS-TEST','PATCH',{total:780000});
 Object.assign(ui.state,await f.api('inquiries/MS-TEST'));
 assert.equal(await ui.ctx.ensureCurrentQuote('save'),false);
 assert.equal(ui.ctx.Q.people,35);
 assert.match(ui.messages.at(-1),/다른 화면에서.*변경/);
 assert.equal(ui.state.quotes.length,1);
});
