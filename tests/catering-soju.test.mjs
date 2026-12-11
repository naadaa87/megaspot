import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {cateringQuote,preserveCateringPrice} from '../functions/api/_catering.js';
import {publicDoc} from '../functions/api/_confirm.js';
import {CATERING} from '../functions/api/_catalog.js';
import {F,foodExtras} from '../functions/api/_food_services.js';
import {fixture,quoteInput,saveQuote} from './helpers/admin-fixture.mjs';
import {quoteUi} from './helpers/admin-quote-fixture.mjs';
import {readFoodPricing,publicFoodPricing,saveFoodPricing,foodPricingData} from '../functions/api/_food_pricing.js';
import O from '../assets/js/inquiry-overview.js';

test('legacy saved catering prices gain both drinks without changing existing prices or revision',async t=>{
 const f=fixture();t.after(()=>f.db.close());
 const initial=await readFoodPricing(f.env,'catering');
 const legacy={revision:4,updated_at:'2026-11-15T00:00:00Z',rows:initial.rows.filter(r=>!['soju','cannedBeer'].includes(r.id)).map(r=>({...r,sale_price:r.id==='beer'?135000:r.sale_price}))};
 f.db.prepare('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?)').run('catering_pricing',JSON.stringify(legacy),legacy.updated_at);
 const current=await readFoodPricing(f.env,'catering');
 assert.equal(current.revision,4);assert.equal(current.updated_at,legacy.updated_at);
 assert.equal(current.rows.find(r=>r.id==='beer').sale_price,135000);
 assert.equal(current.rows.find(r=>r.id==='soju').sale_price,3000);
 assert.equal(current.rows.find(r=>r.id==='soju').vendor_supply,null);
 assert.equal(publicFoodPricing(current).prices.soju,3000);
 assert.equal(publicFoodPricing(current).prices.cannedBeer,4000);
 assert.equal(current.rows.find(r=>r.id==='cannedBeer').vendor_supply,null);
 const saved=await saveFoodPricing(f.env,'catering',{...current,rows:current.rows.map(r=>r.id==='soju'?{...r,sale_price:2500,vendor_supply:1500}:r)});
 assert.equal(saved.config.revision,5);assert.equal((await readFoodPricing(f.env,'catering')).rows.find(r=>r.id==='soju').sale_price,2500);
});

test('earlier soju sale overrides migrate once, preserving the supplier cost, other prices and existing quotes',async t=>{
 const f=fixture();t.after(()=>f.db.close());
 const initial=await readFoodPricing(f.env,'catering'),oldCatalog=structuredClone(CATERING);
 oldCatalog.soju.price=2000;
 const selection={course:'classic',people:60,soju:5,meal_time:'18:30'};
 const original=cateringQuote(selection,undefined,oldCatalog);
 const legacy={revision:5,rows:initial.rows.filter(r=>r.id!=='cannedBeer').map(r=>r.id==='soju'
  ?{...r,sale_price:2000,vendor_supply:1400}:r.id==='beer'?{...r,sale_price:130000}:r)};
 f.db.prepare('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?)').run('catering_pricing',JSON.stringify(legacy),'2026-12-10');
 const current=await readFoodPricing(f.env,'catering'),rates=publicFoodPricing(current);
 assert.equal(rates.revision,6);assert.equal(rates.prices.soju,3000);assert.equal(rates.prices.cannedBeer,4000);assert.equal(rates.prices.beer,130000);
 assert.equal(current.rows.find(r=>r.id==='soju').vendor_supply,1400);
 assert.deepEqual(await saveFoodPricing(f.env,'catering',legacy),{conflict:true});
 const newCatalog=foodPricingData('catering',current);
 const updated=cateringQuote(selection,undefined,newCatalog);
 assert.equal(updated.total-original.total,5500);
 const preserved=preserveCateringPrice(updated,original);
 assert.equal(preserved.total,original.total);
 assert.equal(preserved.lines.find(line=>line.key==='soju').unitPrice,2000);
 const saved=await saveFoodPricing(f.env,'catering',{...current,rows:current.rows.map(r=>r.id==='cannedBeer'?{...r,vendor_supply:1500}:r)});
 assert.equal(saved.config.revision,7);
 const readback=await readFoodPricing(f.env,'catering');
 assert.equal(readback.rows.find(r=>r.id==='cannedBeer').vendor_supply,1500);
 assert.equal(readback.revision,7);
});

test('soju count and recalculated amount survive order save, inquiry sync and reload',async t=>{
 const f=fixture();t.after(()=>f.db.close());
 const first=await f.api('catering/orders','POST',{inquiry_ref:'MS-TEST',config:{course:'classic',people:60,soju:12,total:1}});
 assert.equal(first.item.soju,12);assert.equal(first.item.supply,2836000);assert.equal(first.item.total,3119600);
 assert.match(first.item.summary,/소주 12병/);
 assert.deepEqual(first.item.lines.find(line=>line.key==='soju'),{key:'soju',label:'소주',qty:'12병',unitPrice:3000,amount:36000});
 assert.equal(first.item.lines.reduce((sum,line)=>sum+line.amount,0),first.item.supply);
 const loaded=await f.api('catering/orders/'+first.item.ref);assert.equal(loaded.item.soju,12);
 const inquiry=await f.api('inquiries/MS-TEST');assert.equal(inquiry.item.data.catering.soju,12);assert.equal(inquiry.item.data.catering.total,3119600);
 assert.deepEqual(inquiry.item.data.catering.lines,first.item.lines);
 const buffet={...inquiry.item.data.catering,kind:'catering',amount:first.item.total};
 const hidden=publicDoc({space_id:'megaspot-gundae'}, {show_amount:false,food_services:[buffet]}).food_services[0];
 assert.equal(hidden.amount,null);assert.equal(hidden.total,null);assert.ok(!Object.hasOwn(hidden,'lines'));
 const changed=await f.api('catering/orders/'+first.item.ref,'PATCH',{config:{course:'classic',people:60,soju:0},reception_revision:inquiry.item.data.reception_revision});
 assert.equal(changed.item.soju,0);assert.equal(changed.item.total,3080000);
});

test('355ml cans and soju reach a revised order, quote, and confirmation without modifying the original quote',async t=>{
 const f=fixture({booking:true});t.after(()=>f.db.close());
 const config={ course:'classic',people:60,meal_time:'18:30',soju:4,canned_beer:6 };
 const {item:order}=await f.api('catering/orders','POST',{inquiry_ref:'MS-TEST',config});
 assert.equal(order.canned_beer,6);
 assert.deepEqual(order.lines.find(line=>line.key==='canned_beer'),{key:'canned_beer',label:'캔맥주 355ml',qty:'6캔',unitPrice:4000,amount:24000});
 const {item:inquiry}=await f.api('inquiries/MS-TEST');
 const input=F.syncQuote(quoteInput(),inquiry.data,true);
 const {quote_no:originalNo}=await saveQuote(f.api,{total:630000+order.total,input,extras:input.extras});
 const before=await f.api('inquiries/MS-TEST'),original=before.quotes.find(row=>row.quote_no===originalNo);
 const {item:updated}=await f.api('catering/orders/'+order.ref,'PATCH',{
  config:{...config,canned_beer:8},reception_revision:before.item.data.reception_revision,
 });
 assert.deepEqual([updated.canned_beer,updated.supply,updated.vat,updated.total],[8,2844000,284400,3128400]);
 const after=await f.api('inquiries/MS-TEST'),current=after.item.data.quote_input.extras.find(row=>row.kind==='catering');
 assert.deepEqual(after.quotes.find(row=>row.quote_no===originalNo),original);
 const revised=after.quotes.find(row=>row.quote_no===after.item.data.quote_no);
 const ui=quoteUi();
 await ui.saved(revised,after.item);
 const {html,text}=ui.documents();
 assert.match(html,/소주<\/td><td>1병당 3,000원 × 4병<br><small>부가세 1,200원 · 포함 13,200원/);
 assert.match(html,/캔맥주 355ml<\/td><td>1캔당 4,000원 × 8캔<br><small>부가세 3,200원 · 포함 35,200원/);
 assert.match(text,/소주.*3,000원.*4병.*12,000원.*부가세 1,200원 · 부가세 포함 13,200원/);
 assert.match(text,/캔맥주 355ml.*4,000원.*8캔.*32,000원.*부가세 3,200원 · 부가세 포함 35,200원/);
 assert.equal(current.catering.canned_beer,8);
 assert.match(O.buffetQuoteText({...current.catering,amount:current.amount}),/캔맥주 355ml.*4,000원.*8캔.*32,000원.*부가세 3,200원/);
 assert.match(O.buffetQuoteText({...current.catering,amount:current.amount}),/소주.*3,000원.*4병.*12,000원/);
 const {doc}=await f.api('bookings/BK-TEST/confirm-doc','PUT',{
  doc:{amount:after.item.effective_amount,show_amount:true},reception_revision:after.item.data.reception_revision,
 });
 assert(F.documentRows(doc).some(([,value])=>/캔맥주.*8캔/.test(value)));
 assert.equal((await f.api('catering/orders/'+order.ref)).item.canned_beer,8);
});

function browser(search=''){
 const saved=new Map(),ctx={window:{},URLSearchParams,location:{search},sessionStorage:{getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value),removeItem:key=>saved.delete(key)}};
 vm.createContext(ctx);
 for(const path of ['data/catering.js','catering-calc.js'])vm.runInContext(readFileSync(new URL('../assets/js/'+path,import.meta.url),'utf8'),ctx);
 return {calc:ctx.window.MEGASPOT_CATERING_CALC,ctx,saved};
}
test('soju quantity normalizes identically in browser and server and zero leaves the existing total unchanged',()=>{
 const {calc}=browser();
 for(const [input,count] of [[undefined,0],['',0],[-1,0],['invalid',0],[1,1],[12.6,13],[1000,999]]){
  const options={course:'classic',people:60,soju:input},client=calc.quote(options),server=cateringQuote(options);
  assert.equal(client.soju,count);assert.equal(server.soju,count);assert.equal(client.total,3080000+count*3300);assert.equal(client.total,server.total);
 }
 const only=calc.quote({soju:3});assert.equal(only.empty,false);assert.equal(only.total,119900);assert.match(calc.summary(only),/소주 3병/);
});
test('soju-only URL and session presets keep bottle count and inquiry form values',()=>{
 const {calc,ctx,saved}=browser('?catering=1&soju=12&cpeople=60');
 const preset=calc.preset();assert.equal(preset.soju,12);assert.equal(preset.on,true);assert.equal(JSON.parse(saved.get('ms_catering')).soju,12);
 assert.match(calc.formBlock('rv_cat'),/name="rv_cat_soju" value="12"/);
 ctx.location.search='';assert.equal(calc.preset().soju,12);
 calc.savePreset({soju:8},false);assert.equal(calc.preset(),null);
 calc.savePreset({soju:8},true);assert.equal(calc.preset().soju,8);
 const fields={rv_cat_on:{checked:true},rv_cat_course:{value:''},rv_cat_people:{value:''},rv_cat_bbq:{value:''},rv_cat_beer:{value:'0'},rv_cat_soju:{value:'8'}};
 const selected=calc.read({querySelector:selector=>fields[selector.match(/name="([^"]+)"/)[1]]||null},'rv_cat',60);
 assert.equal(selected.soju,8);assert.equal(selected.total,136400);assert.match(selected.summary,/소주 8병/);
});
test('zero bottles remain equivalent to legacy saved quotes without repricing their agreed amount',()=>{
 const saved={...cateringQuote({course:'classic',people:60}),status:'pending'};delete saved.soju;
 const explicitZero={...saved,soju:0,canned_beer:0};assert.equal(F.key('catering',saved),F.key('catering',explicitZero));
 const changedCatalog=structuredClone(CATERING);changedCatalog.courses.find(c=>c.id==='classic').price=50000;
 const result=foodExtras([{kind:'catering',amount:saved.total,catering:explicitZero}],{catering:saved},undefined,undefined,changedCatalog);
 assert.equal(result.error,undefined);assert.equal(result.selections.catering.total,saved.total);
 const docs=F.documents({catering:{...saved,soju:12}},saved.total),rows=F.documentRows({food_services:docs,show_amount:true});
 assert(rows.some(row=>row[1].includes('소주 12병')));
});
test('supplier totals multiply the configured soju cost by bottle count and keep unknown costs unresolved',()=>{
 const {calc}=browser(),admin=readFileSync(new URL('../assets/js/pages/admin.js',import.meta.url),'utf8');
 const ctx={CR:calc.quote({soju:12}),CD:calc.data,window:{MEGASPOT_FOOD_ADMIN_PRICES:{catering:[{id:'soju',sale_price:2000,vendor_supply:1100},{id:'delivery',sale_price:100000,vendor_supply:100000}]}}};
 vm.createContext(ctx);vm.runInContext(admin.slice(admin.indexOf('  function ctVendorLines(){'),admin.indexOf('  function ctInternal(){')),ctx);
 assert.equal(ctx.ctVendorLines().lines.find(row=>row.key==='soju').vendor,13200);
 ctx.window.MEGASPOT_FOOD_ADMIN_PRICES.catering[0].vendor_supply=null;
 assert.equal(ctx.ctVendorLines().unknown,true);assert.equal(ctx.ctVendorLines().lines.find(row=>row.key==='soju').vendor,null);
});
