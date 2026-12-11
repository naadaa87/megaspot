import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {onRequest} from '../functions/_middleware.js';
import {foodHtml} from '../functions/api/_food_html.js';
import {buildFoodPdf} from '../functions/api/_food_pdf.js';
import {readFoodPricing,publicFoodPricing} from '../functions/api/_food_pricing.js';
import cateringSlots from '../functions/api/_pdf_catering_slots.js';
import drinksSlots from '../functions/api/_pdf_drinks_slots.js';
import overview from '../assets/js/inquiry-overview.js';
import foodServices from '../assets/js/food-services.js';

const file = path => readFileSync(new URL('../'+path,import.meta.url));
const readRates = async service => publicFoodPricing(await readFoodPricing(null,service));

test('public buffet price table and both guides use the same current bottle and can rates',async()=>{
 const catering=await readRates('catering'),reception=await readRates('reception');
 assert.equal(catering.prices.soju,3000);
 assert.equal(catering.prices.cannedBeer,4000);
 catering.prices.soju=3200;
 catering.prices.cannedBeer=4300;
 const html=foodHtml(file('catering/index.html').toString(),'/catering/',{catering,reception});
 assert.match(html,/data-catering-price="soju" value="3200">3,200/);
 assert.match(html,/data-catering-price="soju.gross" value="3520">3,520/);
 assert.match(html,/data-catering-price="cannedBeer" value="4300">4,300/);
 assert.match(html,/data-catering-price="cannedBeer.gross" value="4730">4,730/);
 for(const [service,slots] of [['catering',cateringSlots],['drinks',drinksSlots]]){
  const template=file('assets/docs/megaspot-'+service+'-pricing-template.pdf');
  const pdf=buildFoodPdf(template,service,catering);
  for(const [key,label] of [['soju','3,200'],['cannedBeer','4,300']]){
   const slot=slots.find(row=>row.key===key);
   assert.equal(Buffer.from(pdf.subarray(slot.start,slot.start+16)).toString().trim(),label);
  }
 }
});

test('the drinks guide goes through the live pricing route',async()=>{
 assert.ok(JSON.parse(file('_routes.json')).include.includes('/assets/docs/megaspot-drinks-guide.pdf'));
 const response=await onRequest({
  request:new Request('https://example.test/assets/docs/megaspot-drinks-guide.pdf'),
  env:{ASSETS:{fetch:async url=>{
   assert.equal(url.pathname,'/assets/docs/megaspot-drinks-pricing-template.pdf');
   return new Response(file('assets/docs/megaspot-drinks-pricing-template.pdf'));
  }}},
  next:()=>assert.fail('drinks guide should use the live pricing template')
 });
 assert.equal(response.status,200);
 assert.equal(response.headers.get('content-type'),'application/pdf');
 assert.deepEqual(Buffer.from(await response.arrayBuffer()),file('assets/docs/megaspot-drinks-guide.pdf'));
});

test('customer quote and confirmation use saved drink quantities and prices',()=>{
 const quote={kind:'catering',soju:3,canned_beer:2,fee:100000,supply:114400,vat:11440,amount:125840,
  lines:[
   {key:'soju',unitPrice:2000,amount:6000},
   {key:'canned_beer',unitPrice:4200,amount:8400},
   {key:'delivery',amount:100000}
  ]};
 const text=overview.buffetQuoteText(quote);
 assert.match(text,/소주 · 1병당 2,000원 × 3병 = 6,000원 \(부가세 600원 · 부가세 포함 6,600원\)/);
 assert.match(text,/캔맥주 355ml · 1캔당 4,200원 × 2캔 = 8,400원 \(부가세 840원 · 부가세 포함 9,240원\)/);
 assert.match(text,/부가세 10% 11,440원/);
 const rows=foodServices.rows(quote,true);
 assert.deepEqual(rows.find(row=>row[0]==='소주'),['소주','3병 × 2,000원 = 6,000원 (부가세 별도)']);
 assert.deepEqual(rows.find(row=>row[0]==='캔맥주 355ml'),['캔맥주 355ml','2캔 × 4,200원 = 8,400원 (부가세 별도)']);
 assert.doesNotMatch(JSON.stringify(foodServices.rows(quote,false)),/2,000원|4,200원/);
});
