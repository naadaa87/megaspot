import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, runInContext} from 'node:vm';
import {fixture, quoteInput, saveQuote} from './helpers/admin-fixture.mjs';
import {cateringQuote} from '../functions/api/_catering.js';
import {foodPricingData, publicFoodPricing, readFoodPricing, saveFoodPricing} from '../functions/api/_food_pricing.js';
import {foodHtml} from '../functions/api/_food_html.js';
import F from '../assets/js/food-services.js';
import O from '../assets/js/inquiry-overview.js';

const read = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8');
const options = [
  {id:'kg5', kg:5, price:25000, total:27500},
  {id:'kg10', kg:10, price:40000, total:44000},
  {id:'kg20', kg:20, price:60000, total:66000},
];

test('ice options match the advertised supply price and VAT in both calculators', () => {
  const storage = new Map();
  const location = {search:'?catering=1&ice=kg10'};
  const context = createContext({window:{}, location, URLSearchParams, sessionStorage:{
    getItem:key=>storage.get(key),
    setItem:(key,value)=>storage.set(key,value),
  }});
  for (const file of ['assets/js/data/catering.js', 'assets/js/catering-calc.js']) runInContext(read(file), context);
  const calc = context.window.MEGASPOT_CATERING_CALC;
  const buffet = {course:'classic', people:60};
  const base = cateringQuote(buffet);
  for (const option of options) {
    const selection = {...buffet, ice:option.id};
    const client = calc.quote(selection);
    const server = cateringQuote(selection);
    assert.equal(client.ice.id, option.id);
    assert.equal(server.ice, option.id);
    assert.equal(server.supply, base.supply + option.price);
    assert.equal(client.total, base.total + option.total);
    assert.equal(client.total, server.total);
    assert.deepEqual(server.lines.find(line=>line.key==='ice'), {
      key:'ice', label:'식용 얼음 '+option.kg+'kg + 바스켓', qty:'1세트', unitPrice:option.price, amount:option.price,
    });
  }
  assert.equal(cateringQuote({...buffet,ice:'invalid'}).total, base.total);
  assert.equal(F.key('catering', {...base,ice:''}), F.key('catering', base));
  assert.equal(calc.preset().ice, 'kg10');
  location.search = '';
  assert.equal(calc.preset().ice, 'kg10');
  assert.match(calc.formBlock('rv_cat'), /name="rv_cat_ice"[^>]*>[\s\S]*?<option value="kg10" selected>/);
});

test('legacy price books add the three rows and the public table follows catalog updates', async t => {
  const f = fixture();
  t.after(()=>f.db.close());
  const defaults = await readFoodPricing(f.env,'catering');
  const legacy = {revision:4, rows:defaults.rows.filter(row=>!row.id.startsWith('ice.'))};
  f.db.prepare('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?)')
    .run('catering_pricing',JSON.stringify(legacy), '2026-12-01');
  const catalog = await readFoodPricing(f.env,'catering');
  assert.equal(catalog.revision, legacy.revision);
  for (const option of options) {
    const row = catalog.rows.find(row=>row.id==='ice.'+option.id);
    assert.equal(row.sale_price, option.price);
    assert.equal(row.vendor_supply, null);
  }
  const reception = publicFoodPricing(await readFoodPricing(f.env,'reception'));
  const render = config => foodHtml(read('catering/index.html'),'/catering/',{catering:publicFoodPricing(config),reception});
  const initial = render(catalog);
  for (const {id,price,total} of options) {
    assert(initial.includes('data-catering-price="ice.'+id+'" value="'+price+'"'));
    assert(initial.includes('data-catering-price="ice.'+id+'.gross" value="'+total+'"'));
  }
  const updated = await saveFoodPricing(f.env,'catering',{...catalog,
    rows:catalog.rows.map(row=>row.id==='ice.kg5'?{...row,sale_price:26000}:row)});
  assert.equal(updated.config.revision,5);
  assert(updated.config.rows.some(row=>row.id==='ice.kg5' && row.sale_price===26000));
  const current = render(updated.config);
  assert(current.includes('data-catering-price="ice.kg5.gross" value="28600">28,600'));
  assert.equal(cateringQuote({ice:'kg5'},0,foodPricingData('catering',updated.config)).total,28600);
});

test('adding, changing and removing an ice option updates the linked quote and booking documents once', async t => {
  const f = fixture({booking:true});
  t.after(()=>f.db.close());
  const config = {course:'classic', people:60, meal_time:'18:30', ice:'kg5'};
  const base = cateringQuote({course:'classic',people:60}).total;
  let {item:order} = await f.api('catering/orders','POST',{inquiry_ref:'MS-TEST',config});
  let {item:inquiry} = await f.api('inquiries/MS-TEST');
  const input = F.syncQuote(quoteInput(),inquiry.data,true);
  await saveQuote(f.api,{total:630000+base+27500,input,extras:input.extras});
  const saved = (await f.api('inquiries/MS-TEST')).quotes[0];
  for (const [ice, amount] of [['kg5',27500],['kg20',66000],['',0]]) {
    ({item:inquiry} = await f.api('inquiries/MS-TEST'));
    ({item:order} = await f.api('catering/orders/'+order.ref,'PATCH',{
      config:{...config,ice}, reception_revision:inquiry.data.reception_revision,
    }));
    ({item:inquiry} = await f.api('inquiries/MS-TEST'));
    const selected = inquiry.data.catering;
    assert.equal(order.ice||'',ice);
    assert.equal(selected.ice||'',ice);
    assert.equal(selected.total,base+amount);
    assert.equal(inquiry.effective_amount,630000+base+amount);
    const row = inquiry.data.quote_input.extras.find(row=>row.kind==='catering');
    assert.equal(row.amount,base+amount);
    assert.equal(row.catering.lines.filter(line=>line.key==='ice').length,ice?1:0);
    const copied = O.buffetQuoteText({...row.catering,amount:row.amount});
    assert.equal(copied.includes('식용 얼음'),Boolean(ice));
    const {doc} = await f.api('bookings/BK-TEST/confirm-doc','PUT',{
      doc:{amount:inquiry.effective_amount,show_amount:true}, reception_revision:inquiry.data.reception_revision,
    });
    assert.equal(doc.amount,inquiry.effective_amount);
    assert.equal(F.documentRows(doc).some(([,text])=>text.includes('식용 얼음')),Boolean(ice));
  }
  const historical = (await f.api('inquiries/MS-TEST')).quotes.find(row=>row.quote_no===saved.quote_no);
  assert.equal(historical.total,630000+base+27500);
  assert.equal(historical.data.extras.find(row=>row.kind==='catering').catering.ice,'kg5');
});
