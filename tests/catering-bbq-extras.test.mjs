import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {fixture,quoteInput,saveQuote} from './helpers/admin-fixture.mjs';
import {cateringQuote} from '../functions/api/_catering.js';
import {publicFoodPricing,readFoodPricing} from '../functions/api/_food_pricing.js';
import {foodHtml} from '../functions/api/_food_html.js';
import F from '../assets/js/food-services.js';
import O from '../assets/js/inquiry-overview.js';

const read = path => readFileSync(new URL('../'+path, import.meta.url),'utf8');
const quantities = {vegetables:2,sausage:3,pineapple:4};
const bbq = {bbq:'kg40',people:40,meal_time:'18:30'};

test('three BBQ add-ons remain in the preset and calculate the same net amounts and VAT',()=>{
  const storage = new Map();
  const context = createContext({window:{},location:{search:''},URLSearchParams,sessionStorage:{
    getItem:key=>storage.get(key),
    setItem:(key,value)=>storage.set(key,value),
  }});
  for (const file of ['assets/js/data/catering.js','assets/js/catering-calc.js']) runInContext(read(file),context);
  const calc = context.window.MEGASPOT_CATERING_CALC;
  const selection = {...bbq,bbq_extras:quantities,ice:'kg10'};
  const client = calc.quote(selection);
  const server = cateringQuote(selection);
  assert.deepEqual(server.bbq_extras,quantities);
  assert.equal(client.total,server.total);
  assert.equal(server.supply,1230000);
  assert.equal(server.vat,123000);
  assert.equal(server.total,1353000);
  assert.deepEqual(server.lines.filter(row=>row.key.startsWith('bbqExtra.')).map(row=>[row.qty,row.unitPrice,row.amount]),[
    ['2세트',60000,120000],['3봉',20000,60000],['4개',15000,60000],
  ]);
  assert.equal(cateringQuote({...selection,bbq:''}).bbq_extras,undefined);
  assert.deepEqual(cateringQuote({...selection,bbq_extras:{vegetables:-8,sausage:'no',pineapple:2,unknown:3}}).bbq_extras,{pineapple:2});
  calc.savePreset(selection,true);
  assert.deepEqual(JSON.parse(JSON.stringify(calc.preset().bbq_extras)),quantities);
  assert.match(calc.formBlock('rv_cat'), /name="rv_cat_bbq_extra_sausage" value="3"/);
});

test('public BBQ and ice price rows match the active price book and supplier costs stay unset',async()=>{
  const catering = await readFoodPricing(null,'catering');
  for (const [id,amount] of [['vegetables',60000],['sausage',20000],['pineapple',15000]]) {
    const row = catering.rows.find(row=>row.id==='bbqExtra.'+id);
    assert.equal(row.sale_price,amount);
    assert.equal(row.vendor_supply,null);
  }
  const rates = {
    catering:publicFoodPricing(catering),
    reception:publicFoodPricing(await readFoodPricing(null,'reception')),
  };
  const page = foodHtml(read('catering/index.html'),'/catering/',rates);
  for (const [id,value] of [['bbqExtra.vegetables',60000],['bbqExtra.sausage',20000],['bbqExtra.pineapple',15000],
    ['ice.kg5.gross',34375],['ice.kg10.gross',55000],['ice.kg20.gross',82500]]) {
    assert(page.includes('data-catering-price="'+id+'" value="'+value+'"'),id);
  }
});

test('saved BBQ options change the linked total once and appear in both quote and confirmation',async t=>{
  const f = fixture({booking:true});
  t.after(()=>f.db.close());
  const config = {...bbq,bbq_extras:quantities,ice:'kg10'};
  let {item:order} = await f.api('catering/orders','POST',{inquiry_ref:'MS-TEST',config});
  let {item:inquiry} = await f.api('inquiries/MS-TEST');
  const input = F.syncQuote(quoteInput(),inquiry.data,true);
  await saveQuote(f.api,{total:630000+order.total,input,extras:input.extras});
  const original = (await f.api('inquiries/MS-TEST')).quotes[0];
  ({item:inquiry} = await f.api('inquiries/MS-TEST'));
  ({item:order} = await f.api('catering/orders/'+order.ref,'PATCH',{
    config:{...config,bbq_extras:{pineapple:1}}, meal_time:'19:00',
    reception_revision:inquiry.data.reception_revision,
  }));
  ({item:inquiry} = await f.api('inquiries/MS-TEST'));
  assert.deepEqual(order.bbq_extras,{pineapple:1});
  assert.equal(inquiry.effective_amount,630000+order.total);
  assert.equal(order.total,1105500);
  const current = inquiry.data.quote_input.extras.find(row=>row.kind==='catering');
  const breakdown = O.buffetQuoteText({...current.catering,amount:current.amount});
  assert.match(breakdown,/파인애플/);
  assert.doesNotMatch(breakdown,/소세지/);
  const {doc} = await f.api('bookings/BK-TEST/confirm-doc','PUT',{
    doc:{amount:inquiry.effective_amount,show_amount:true}, reception_revision:inquiry.data.reception_revision,
  });
  assert(F.documentRows(doc).some(([,value])=>value.includes('파인애플')));
  assert.equal((await f.api('inquiries/MS-TEST')).quotes.find(row=>row.quote_no===original.quote_no).total,original.total);
});
