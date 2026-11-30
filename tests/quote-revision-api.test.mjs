import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,quoteInput,saveQuote} from './helpers/admin-fixture.mjs';
import {cateringAdmin} from '../functions/api/_catering.js';

const ref='MS-TEST';
const details=f=>f.api('inquiries/'+ref);
function revision(source,version,overrides={}){
  const data=structuredClone(source.data);
  const input=Object.assign(data.input,overrides);
  return {source_quote_no:source.quote_no,expected_inquiry_version:version,inquiry_ref:ref,customer:input.customer,event_date:input.date,total:data.total,
    data:{...data,input,people:input.people}};
}

test('revising a saved quote keeps the original and updates the linked reservation once',async t=>{
  const f=fixture({booking:true}); t.after(()=>f.db.close());
  const extras=[{label:'테이블보 26개',amount:208000}];
  await saveQuote(f.api,{total:838000,input:quoteInput({extras}),extras});
  const {quotes:[original],quote_edit_version}=await details(f);
  const body=revision(original,quote_edit_version,{people:143});
  const edited=await f.api('quotes','POST',body);
  const updated=await details(f);
  assert.notEqual(edited.quote_no,original.quote_no);
  assert.deepEqual(updated.quotes[1],original);
  assert.equal(updated.quotes[0].data.source_quote_no,original.quote_no);
  assert.equal(updated.quotes[0].data.discount,original.data.discount);
  assert.deepEqual(updated.quotes[0].data.extras,extras);
  assert.equal(updated.item.headcount,143);
  assert.equal(f.db.prepare('SELECT headcount FROM bookings').get().headcount,143);
  assert.equal((await f.api('quotes','POST',body,409)).code,'QUOTE_EDIT_CHANGED');
});

test('a same-second inquiry edit blocks a stale revision without changing the inquiry or quote history',async t=>{
  const f=fixture(); t.after(()=>f.db.close()); await saveQuote(f.api);
  const snapshot=await details(f);
  f.db.prepare("UPDATE inquiries SET data=json_set(data,'$.headcount',144),headcount=144 WHERE ref=?").run(ref);
  assert.equal((await f.api('quotes','POST',revision(snapshot.quotes[0],snapshot.quote_edit_version,{people:143}),409)).code,'QUOTE_EDIT_CHANGED');
  const current=await details(f);
  assert.equal(current.item.updated_at,snapshot.item.updated_at);
  assert.equal(current.item.headcount,144);
  assert.deepEqual(current.quotes,snapshot.quotes);
});

test('a concurrent write after version validation aborts the atomic quote and booking save',async t=>{
  const f=fixture({booking:true}); t.after(()=>f.db.close()); await saveQuote(f.api);
  const snapshot=await details(f);
  const prepare=f.env.DB.prepare.bind(f.env.DB);
  f.env.DB.prepare=sql=>{
    const statement=prepare(sql);
    if(sql.startsWith('INSERT INTO quotes ')&&sql.includes('CASE WHEN'))statement.quoteEdit=true;
    return statement;
  };
  const originalBatch=f.env.DB.batch.bind(f.env.DB);
  f.env.DB.batch=statements=>{
    if (statements.some(s=>s.quoteEdit))f.db.prepare("UPDATE inquiries SET data=json_set(data,'$.headcount',144),headcount=144 WHERE ref=?").run(ref);
    return originalBatch(statements);
  };
  assert.equal((await f.api('quotes','POST',revision(snapshot.quotes[0],snapshot.quote_edit_version,{people:143}),409)).code,'QUOTE_EDIT_CHANGED');
  assert.equal(f.db.prepare('SELECT headcount FROM bookings').get().headcount,30);
  const current=await details(f);
  assert.equal(current.item.headcount,144);
  assert.deepEqual(current.quotes,snapshot.quotes);
});

test('the original quote must still be attached to the same inquiry and present in history',async t=>{
  const f=fixture(); t.after(()=>f.db.close()); await saveQuote(f.api);
  const {quotes:[original],quote_edit_version}=await details(f);
  const body=revision(original,quote_edit_version);
  assert.equal((await f.api('quotes','POST',{...body,inquiry_ref:''},409)).code,'QUOTE_EDIT_CHANGED');
  const standalone=await f.api('quotes','POST',{...body,source_quote_no:'',inquiry_ref:''});
  await f.api('quotes/'+standalone.quote_no,'DELETE');
  assert.equal((await f.api('quotes','POST',{...body,inquiry_ref:'',source_quote_no:standalone.quote_no},409)).code,'QUOTE_EDIT_CHANGED');
});

test('a historical catering count change keeps the active order link and confirmation status',async t=>{
  const f=fixture({booking:true}); t.after(()=>f.db.close());
  const buffet=people=>{const c=cateringAdmin({course:'deluxe',people,fee:100000});return {kind:'catering',label:'출장뷔페',amount:c.total,catering:c};};
  const oldFood=buffet(150);
  await saveQuote(f.api,{total:700000+oldFood.amount,input:quoteInput({extras:[oldFood]}),extras:[oldFood]});
  const {item}=await f.api('catering/orders','POST',{inquiry_ref:ref,config:{course:'deluxe',people:150,fee:100000},status:'confirmed'});
  const {quotes:[original],quote_edit_version}=await details(f);
  const newFood=buffet(143),body=revision(original,quote_edit_version,{people:143,extras:[newFood]});
  body.data.extras=[newFood];body.data.total=body.total=630000+newFood.amount;
  body.data.input.reception_revision=(await details(f)).item.data.reception_revision;
  await f.api('quotes','POST',body);
  const after=await details(f);
  assert.equal(after.item.data.catering.people,143);
  assert.equal(after.item.data.catering.status,'confirmed');
  assert.equal(after.item.data.catering.order_ref,item.ref);
  assert.equal(f.db.prepare('SELECT people FROM catering_orders WHERE ref=?').get(item.ref).people,143);
  assert.deepEqual(after.quotes[1],original);
});
