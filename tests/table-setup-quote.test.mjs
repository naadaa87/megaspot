import test from 'node:test';
import assert from 'node:assert/strict';
import {DAY, fixture} from './helpers/admin-fixture.mjs';
import {quoteUi} from './helpers/admin-quote-fixture.mjs';
import {publicQuoteUi} from './helpers/public-quote-fixture.mjs';
import {onRequestPost} from '../functions/api/inquiry.js';
import {PRICING_ALL} from '../functions/api/_catalog.js';

const spaces=['megaspot-gundae','megaspot-gundae-2'];
const conditions={date:DAY,start:15,end:19,people:75};
const requestDetails={name:'테이블 세팅 검증',phone:'010-1234-5678',date:DAY,headcount:75,start_h:15,end_h:19,agree_privacy:true};

test('both public estimates charge per table and print the included table accessories',()=>{
 const {ctx}=publicQuoteUi();
 const M=ctx.window.MEGASPOT;
 for(const space of spaces){
   const ui=M.pricing.forSpace(space),E=ui.E;
   const base=E.quote(conditions);
   const quote=E.quote({...conditions,options:{table_setup:{count:12}}});
   assert.equal(quote.total-base.total,240000);
   assert.equal(quote.options[0].qty,'12테이블');
   assert.equal(quote.options[0].unitPrice,PRICING_ALL[space].options.find(option=>option.id==='table_setup').price);
   assert.match(E.summaryText(quote),/테이블 세팅 12테이블 × 20,000원 = 240,000원\n  · 테이블보·의자보·무드등/);
   ui.renderQuoteSheet(quote,'행사');
   assert.match(ctx.document.getElementById('quote-print').innerHTML,/테이블 세팅<\/td><td>12테이블 × 20,000원 · 테이블보·의자보·무드등<\/td><td>240,000원/);
   assert.equal(E.quote({...conditions,options:{table_setup:{count:0}}}),null);
 }
});

test('table setup survives public inquiry intake and admin quote save and reopen',async t=>{
 const f=fixture(),space=spaces[1],ui=quoteUi();
 t.after(()=>f.db.close());
 const E=ui.ctx.E0.forSpace(space),options={table_setup:{count:12}};
 const estimate=E.quote({...conditions,options});
 const body={...requestDetails,space_id:space,reserve:true,options,total:estimate.total,estimate:E.summaryText(estimate)};
 const request=new Request('https://local.test/api/inquiry',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
 const response=await onRequestPost({env:f.env,request});
 assert.equal(response.status,200);
 const {ref}=await response.json();
 let inquiry=await f.api('inquiries/'+ref);
 assert.deepEqual(inquiry.item.data.options.table_setup,{count:12});
 ui.open(inquiry.item);
 const doc=ui.documents();
 assert.equal(doc.total,estimate.total);
 assert.match(doc.text,/테이블 세팅 \(12테이블 × 20,000원 · 테이블보·의자보·무드등\) 240,000원/);
 const saved=await f.api('quotes','POST',ui.ctx.payload());
 inquiry=await f.api('inquiries/'+ref);
 assert.equal(inquiry.quotes[0].quote_no,saved.quote_no);
 assert.deepEqual(inquiry.quotes[0].data.input.opts.table_setup,{count:12});
 assert.deepEqual(inquiry.item.data.options.table_setup,{count:12});
 const reopened=quoteUi();
 await reopened.saved(inquiry.quotes[0],inquiry.item);
 assert.match(reopened.documents().html,/테이블 세팅<\/td><td>12테이블 × 20,000원 · 테이블보·의자보·무드등<\/td><td>240,000원/);
 assert.equal(reopened.documents().total,estimate.total);
});

test('admin inquiry edits store a positive whole table count',async t=>{
 const f=fixture();
 t.after(()=>f.db.close());
 const body={...requestDetails,space_id:spaces[0],options:{table_setup:{count:'3'}}};
 const {ref}=await f.api('inquiries','POST',body);
 let inquiry=await f.api('inquiries/'+ref);
 assert.deepEqual(inquiry.item.data.options.table_setup,{count:3});
 const edited=await f.api('inquiries/'+ref,'PATCH',{...body,edit:true,options:{table_setup:{count:4}}});
 assert.equal(edited.ok,true);
 for(const count of [0,-1,1.5,'']){
   const invalid=await f.api('inquiries/'+ref,'PATCH',{...body,edit:true,options:{table_setup:{count}}},400);
   assert.equal(invalid.code,'INVALID_TABLE_SETUP');
 }
 inquiry=await f.api('inquiries/'+ref);
 assert.deepEqual(inquiry.item.data.options.table_setup,{count:4});
});
