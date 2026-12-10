import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {fixture,quoteInput} from './helpers/admin-fixture.mjs';
import {quoteUi} from './helpers/admin-quote-fixture.mjs';
import {calculateBookingProfit,profitPolicy} from '../functions/api/_revenue_profit.js';

const source=readFileSync(new URL('../assets/js/pages/admin.js',import.meta.url),'utf8');
const markup=readFileSync(new URL('../admin/index.html',import.meta.url),'utf8');
const plain=value=>JSON.parse(JSON.stringify(value));
const core=[{label:'공간료',desc:'16:00–23:00 · 저장 당시 단가',amount:790000},
  {label:'인원',desc:'45명 · 저장 당시 추가 인원 단가',amount:250000},
  {label:'청소지원',desc:'1건',amount:200000},{label:'현수막',desc:'1개',amount:120000}];
function originalQuote(extras=[]){
  const input=quoteInput({date:'2026-12-08',start:16,end:23,people:45,discType:'none',discVal:0,discWhy:'',
    opts:{manager:{on:false,count:1,hours:4},cleaning:true,disposable:false,banner:true,xbanner:false},extras});
  const total=1360000+extras.reduce((sum,row)=>sum+row.amount,0);
  return {quote_no:'Q-2610-KH5Z',inquiry_ref:'MS-TEST',customer:input.customer,event_date:input.date,total,
    data:{input,space:input.space,spaceName:'메가스팟 건대 1호',version:'v2.1',date:input.date,
      range:'16:00–23:00',colLabel:'평일',people:45,lines:plain(core),subtotal:1360000,discount:0,
      extras:plain(extras),total,deposit:150000,validUntil:'2026-12-09',refund:[]}};
}
async function editor(quote=originalQuote()){
  const ui=quoteUi();
  ui.state.item={ref:'MS-TEST',space_id:quote.data.input.space,event_date:quote.event_date,headcount:45,
    data:{name:quote.customer,phone:quote.data.input.phone,date:quote.event_date,start_h:16,end_h:23,headcount:45,
      total:quote.total,options:{cleaning:true,banner:true},quote_input:plain(quote.data.input)}};
  ui.state.quotes=[quote];
  assert.equal(await ui.ctx.editSavedQuote(quote,'MS-TEST'),true);
  return ui;
}

test('저장 항목 금액 유지는 명시적으로 선택하며 기본 수정은 현재 요금표로 재계산한다',async()=>{
  const ui=await editor(),{ctx}=ui;
  assert.match(markup,/<input type="checkbox" id="q-preserve-amounts"[^>]*>/);
  assert.doesNotMatch(markup.match(/<input type="checkbox" id="q-preserve-amounts"[^>]*>/)[0],/\bchecked\b/);
  assert.equal(ui.elements['#q-preserve-amounts'].checked,false);
  assert.equal(ui.elements['#q-preserve-amounts-wrap'].hidden,false);
  assert.equal(ctx.quoteAmountSnapshot(),null);
  ctx.Q.date='2026-12-09';ctx.Q.start=13;ctx.Q.end=22;
  ctx.onQuoteInput({target:{id:'q-date',dataset:{}}});
  const expected=ctx.E.quote({adminHours:true,date:ctx.Q.date,start:13,end:22,people:45,options:{cleaning:true,banner:true}});
  assert.equal(ctx.savedQuoteSnapshot,null);
  assert.equal(ctx.R.total,expected.total);
  assert.notEqual(ctx.R.total,1360000);
});

test('금액 유지 모드는 날짜·시간·고객·할인을 읽고 공간·인원·옵션·추가 항목 입력을 잠근다',async()=>{
  const ui=await editor(originalQuote([{label:'테이블보',amount:208000}])),{ctx}=ui;
  const ids=['q-space','q-people','q-regular','q-package','q-cleaning','q-extra-label','q-extra-delete','q-extra-add'];
  const locked=ids.map(id=>({id,disabled:false}));
  ui.elements['#q-form'].querySelectorAll=()=>locked;
  assert.equal(ctx.setQuotePreserveAmounts(true),true);
  ctx.renderSavedQuoteActions();
  assert.ok(locked.every(control=>control.disabled));
  assert.equal(ui.elements['#q-preserve-amounts'].checked,true);
  assert.match(ui.elements['#q-opts'].innerHTML,/저장 견적/);
  const values={'q-space':'megaspot-gundae-2','q-customer':'수정 고객','q-phone':'010-5555-7777','q-email':'edited@example.test',
    'q-date':'2026-12-09','q-start':'13','q-end':'22','q-people':'999','q-purpose':'party','q-disc-type':'won',
    'q-disc-val':'60000','q-disc-why':'승인 할인','q-deposit':'150000','q-valid':'7','q-note':'일정과 할인 수정'};
  for(const [id,value]of Object.entries(values))ui.elements['#'+id]={value,disabled:ids.includes(id)};
  ctx.$$=()=>{throw Error('잠근 옵션·추가 항목을 읽으면 안 됩니다.');};
  const start=source.indexOf('  function readForm(');
  vm.runInContext(source.slice(start,source.indexOf('  function compute(',start)),ctx);
  ctx.readForm();
  ctx.onQuoteInput({target:{id:'q-date',dataset:{}}});
  assert.equal(ctx.Q.space,'megaspot-gundae');assert.equal(ctx.Q.people,45);
  assert.equal(ctx.Q.purpose,'party');assert.equal(ctx.Q.regular,false);
  assert.equal(ctx.Q.opts.cleaning,true);assert.equal(ctx.Q.opts.banner,true);
  assert.deepEqual(plain(ctx.Q.extras),[{label:'테이블보',amount:208000}]);
  assert.equal(ctx.Q.customer,'수정 고객');assert.equal(ctx.Q.phone,'010-5555-7777');
  assert.equal(ctx.Q.email,'edited@example.test');assert.equal(ctx.Q.note,'일정과 할인 수정');
  assert.equal(ctx.R.q.date,'2026-12-09');assert.equal(ctx.R.q.range,'13:00 – 22:00 (9시간)');
  assert.equal(ctx.R.q.version,'v2.1');assert.equal(ctx.R.disc,60000);assert.equal(ctx.R.total,1508000);
  assert.equal(ctx.R.deposit,150000);assert.equal(ctx.R.validUntil,'2026-11-12');
  assert.deepEqual(plain(ctx.R.lines),core);
});

test('할인은 저장한 기본 항목에만 적용하고 추가 항목은 그대로 유지하며 모드 해제 시 재계산한다',async()=>{
  const saved=originalQuote([{label:'테이블보',amount:208000}]),before=JSON.stringify(saved),ui=await editor(saved),{ctx}=ui;
  ctx.setQuotePreserveAmounts(true);
  ctx.Q.date='2026-12-09';ctx.Q.start=13;ctx.Q.end=22;ctx.Q.discType='pct';ctx.Q.discVal=7.5;
  ctx.invalidateQuote(true,true);ctx.calc();
  assert.equal(ctx.R.sub,1360000);assert.equal(ctx.R.disc,102000);assert.equal(ctx.R.total,1466000);
  ctx.removeQuoteExtra(0);assert.equal(ctx.Q.extras.length,1);
  ctx.Q.discType='won';ctx.Q.discVal=9000000;ctx.calc();
  assert.equal(ctx.R.disc,1360000);assert.equal(ctx.R.total,208000);
  ctx.Q.discVal=60000;
  assert.equal(ctx.setQuotePreserveAmounts(false),true);
  ctx.renderSavedQuoteActions();
  const current=ctx.E.quote({adminHours:true,date:ctx.Q.date,start:13,end:22,people:45,options:{cleaning:true,banner:true}});
  assert.equal(ctx.quoteAmountSnapshot(),null);assert.equal(ctx.savedQuoteSnapshot,null);
  assert.equal(ctx.R.total,current.total-60000+208000);
  assert.equal(JSON.stringify(saved),before,'저장 원본 불변');
});

test('항목 표시 전용 수정과 금액 유지 모드를 혼합하지 않고 불일치 원본은 보존 모드를 허용하지 않는다',async()=>{
  const ui=await editor(),{ctx}=ui;
  ctx.quoteRevision.itemizedOnly=true;
  assert.equal(ctx.setQuotePreserveAmounts(true),false);
  ctx.renderSavedQuoteActions();assert.equal(ui.elements['#q-preserve-amounts-wrap'].hidden,true);
  ctx.quoteRevision.itemizedOnly=false;ctx.setQuotePreserveAmounts(true);
  assert.equal(ctx.canItemizeSavedAgreement(),false);
  assert.equal(ctx.payload().itemize_room_agreement,undefined);
  const snapshot=originalQuote().data;
  assert.equal(ctx.canPreserveQuoteAmounts({...snapshot,total:1300000}),false);
  assert.equal(ctx.canPreserveQuoteAmounts({...snapshot,subtotal:1300000}),false);
  assert.equal(ctx.canPreserveQuoteAmounts({...snapshot,extras:{amount:1}}),false);
  assert.equal(ctx.canPreserveQuoteAmounts({...snapshot,input:{...snapshot.input,foodOnly:true}}),false);
});

test('KT&G 과거 견적은 새 revision에 12/9 13–22시와 6만원 할인만 반영하고 원가 13만원을 유지한다',async t=>{
  const f=fixture({booking:true});t.after(()=>f.db.close());
  const initial=originalQuote(),created=await f.api('quotes','POST',{inquiry_ref:'MS-TEST',customer:initial.customer,
    event_date:initial.event_date,total:initial.total,mark_sent:false,data:plain(initial.data)});
  const first=await f.api('inquiries/MS-TEST'),original=first.quotes.find(row=>row.quote_no===created.quote_no),originalJson=JSON.stringify(original);
  await f.api('inquiries/MS-TEST','PATCH',{...first.item.data,edit:true,date:'2026-12-09',start_h:13,end_h:22,
    headcount:45,amount_mode:'manual',total:1300000});
  const ui=quoteUi(),{ctx}=ui;
  let posted;
  ctx.A=(route,options={})=>{if(route==='/quotes'&&options.method==='POST')posted=options.body;return f.api(route.replace(/^\//,''),options.method||'GET',options.body);};
  assert.equal(await ctx.editSavedQuote(original,'MS-TEST'),true);
  assert.equal(ctx.setQuotePreserveAmounts(true),true);
  ctx.Q.date='2026-12-09';ctx.Q.start=13;ctx.Q.end=22;
  ctx.Q.discType='won';ctx.Q.discVal=60000;ctx.Q.discWhy='확정 계약 6만원 할인';
  ctx.onQuoteInput({target:{id:'q-date',dataset:{}}});
  assert.equal(await ctx.ensureCurrentQuote('save'),true);
  const body=ctx.payload();
  assert.equal(body.mark_sent,false);assert.equal(body.source_quote_no,original.quote_no);
  assert.equal(body.itemize_room_agreement,undefined);
  assert.equal(body.event_date,'2026-12-09');assert.equal(body.data.date,'2026-12-09');
  assert.equal(body.data.range,'13:00 – 22:00 (9시간)');assert.equal(body.data.input.start,13);assert.equal(body.data.input.end,22);
  assert.equal(body.data.version,'v2.1');assert.equal(body.data.subtotal,1360000);
  assert.equal(body.data.discount,60000);assert.equal(body.total,1300000);assert.deepEqual(plain(body.data.lines),core);
  const saveStart=source.indexOf('  function saveCurrentQuote(');
  vm.runInContext(source.slice(saveStart,source.indexOf('  function saveQuoteMealRevision(',saveStart)),ctx);
  ctx.loadRecentQuotes=()=>{};ctx.refreshLists=()=>{};ctx.window.dispatchEvent=()=>{};ctx.CustomEvent=class{};
  await ctx.saveCurrentQuote();
  assert.equal(posted.total,1300000);assert.equal(posted.mark_sent,false);
  const after=await f.api('inquiries/MS-TEST'),saved=after.quotes.find(row=>row.quote_no===ctx.Q.quoteNo);
  assert.ok(saved);assert.notEqual(saved.quote_no,original.quote_no);
  assert.equal(ctx.quoteAmountSnapshot(),null);assert.equal(ctx.R.total,1300000);
  assert.equal(ctx.savedQuoteSnapshot.total,1300000);assert.equal(ctx.R.q.date,'2026-12-09');
  assert.equal(ctx.R.q.range,'13:00 – 22:00 (9시간)');
  assert.equal(after.item.effective_amount,1300000);assert.equal(after.item.event_date,'2026-12-09');
  const booking=f.db.prepare('SELECT amount,date,start_h,end_h,headcount FROM bookings WHERE booking_code=?').get('BK-TEST');
  assert.deepEqual({...booking},{amount:1300000,date:'2026-12-09',start_h:13,end_h:22,headcount:45});
  assert.equal(JSON.stringify(after.quotes.find(row=>row.quote_no===original.quote_no)),originalJson);
  const latest=after.quotes.find(row=>row.quote_no===saved.quote_no);
  const profit=calculateBookingProfit({settlement:{amount:1300000}},
    {quote_data:latest.data,inquiry_data:after.item.data},profitPolicy());
  assert.equal(profit.complete,true);assert.equal(profit.serviceCost,130000);assert.equal(profit.profit,1170000);
  assert.equal(profit.lines.find(row=>row.kind==='cleaning').cost,90000);
  assert.equal(profit.lines.find(row=>row.kind==='banner').cost,40000);
});
