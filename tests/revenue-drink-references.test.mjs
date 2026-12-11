import test from 'node:test';
import assert from 'node:assert/strict';
import {revenueDrinkCostReferences,revenueFoodExtraRules} from '../functions/api/_revenue_drink_references.js';
import {calculateFoodCostLines,calculateFoodExtraCostLine} from '../functions/api/_revenue_food_costs.js';
import {calculateBookingProfit,profitPolicy} from '../functions/api/_revenue_profit.js';

test('제품·규격·가격 조사일과 GS 매장/온라인 가격의 차이를 공개하고 참조 객체를 격리한다',()=>{
  const references=revenueDrinkCostReferences();
  assert.deepEqual(references.map(row=>row.key),['soju','canned_beer','cola','sprite']);
  assert.equal(references[0].unitCost,1450);assert.equal(references[0].observedAt,'2026-11-20');
  assert.equal(references[0].referenceSale,3300);
  assert.equal(references[1].product,'캔맥주 355ml');assert.equal(references[1].unitCost,null);
  assert.equal(references[1].referenceSale,4400);
  assert.ok(references.slice(2).every(row=>row.estimateNote.includes('GS더프레시 매장가가 아닌 온라인')));
  references[0].unitCost=0;assert.equal(revenueDrinkCostReferences()[0].unitCost,1450);
  assert.deepEqual(profitPolicy().foodCostReferences,revenueDrinkCostReferences());
});

test('캔맥주 신규 매출에 병맥주 원가를 적용하지 않고 등록한 캔 공급가를 반영한다',()=>{
  const rows=[{id:'cannedBeer',sale_price:4000,vendor_supply:1500}];
  const saved={status:'confirmed',fee:0,canned_beer:6,supply:24000,vat:2400,total:26400,
    lines:[{key:'canned_beer',label:'캔맥주 355ml',qty:'6캔',unitPrice:4000,amount:24000}]};
  const foodExtraRules=revenueFoodExtraRules();
  const unpriced=calculateFoodCostLines('catering',26400,saved,{foodExtraRules})[0];
  assert.equal(unpriced.cost,null);assert.equal(unpriced.reasons[0].code,'food_extra_cost_unknown');
  const priced=calculateFoodCostLines('catering',26400,saved,{foodExtraRules,foodPricing:{catering:{rows}}})[0];
  assert.deepEqual([priced.quantity,priced.sale,priced.cost,priced.profit],[6,26400,9900,16500]);
  assert.equal(revenueDrinkCostReferences({rows})[1].unitCost,1650);
});

test('소주 500원 고정 마진 대신 조사 원가를 적용하고 과거 판매가와 할인은 보존한다',()=>{
  const policy={foodExtraRules:revenueFoodExtraRules()},row={key:'soju',label:'소주 60병',qty:60,amount:132000};
  const full=calculateFoodExtraCostLine(132000,row,policy),discounted=calculateFoodExtraCostLine(100000,row,policy);
  assert.equal(full.cost,87000);assert.equal(full.profit,45000);assert.match(full.basis,/참이슬 후레쉬 360ml/);
  assert.equal(discounted.cost,87000);assert.equal(discounted.profit,13000);
  const supply=112000,vat=11200,snapshot={status:'confirmed',bill_people:1,fee:0,soju:6,supply,vat,total:supply+vat,
    lines:[{key:'course',label:'뷔페',amount:100000},{key:'soju',label:'소주',qty:'6병',unitPrice:2000,amount:12000}]};
  const nested=calculateFoodCostLines('catering',snapshot.total,snapshot,policy);
  assert.equal(nested[1].sale,13200);assert.equal(nested[1].cost,8700);assert.equal(nested[1].profit,4500);
});

test('캔 묶음 단가는 수량을 곱한 후 한 번 반올림하고 병맥주를 캔 원가로 바꾸지 않는다',()=>{
  const policy={foodExtraRules:revenueFoodExtraRules()};
  for(const [key,quantity,sale,cost]of [['bottled_beer',160,528000,240000],['cola',80,264000,77267],['sprite',80,264000,61667],['cola',24,79200,23180],['sprite',24,79200,18500]]){
    const row=calculateFoodExtraCostLine(sale,{key,qty:quantity,amount:sale},policy);
    assert.equal(row.quantity,quantity);assert.equal(row.cost,cost);assert.equal(row.profit,sale-cost);assert.deepEqual(row.reasons,[]);
    const free=calculateFoodExtraCostLine(0,{key,qty:quantity,amount:sale},policy);
    assert.equal(free.cost,cost);assert.equal(free.profit,-cost);
  }
  const invalid=calculateFoodExtraCostLine(1000,{key:'cola',qty:1,amount:1000},{foodExtraRules:{cola:{packPrice:10000,packQuantity:0}}});
  assert.equal(invalid.cost,null);assert.equal(invalid.reasons[0].code,'food_extra_pack_unknown');
});

test('일반 음료 가정으로 12월 음료 추가 예약의 전체 원가·이익을 계산하며 원본은 유지한다',()=>{
  const booking={booking_code:'DRINKS',event_date:'2026-12-24',space_id:'megaspot-gundae',settlement:{amount:4072000}};
  const quote={event_date:booking.event_date,space:booking.space_id,total:4072000,subtotal:2884000,discount:0,lines:[{label:'공간 대관료',amount:2884000}],extras:[
    {label:'소주 60병',amount:132000,qty:60},{label:'병맥주 160병',amount:528000,qty:160},
    {label:'콜라 80개',amount:264000,qty:80},{label:'사이다 80개',amount:264000,qty:80}]};
  const context={quote_data:quote,inquiry_data:{}},before=JSON.stringify([booking,context]);
  const result=calculateBookingProfit(booking,context,{foodExtraRules:revenueFoodExtraRules()});
  assert.equal(result.complete,true);assert.equal(result.contractAmount,4072000);assert.equal(result.serviceCost,465934);assert.equal(result.profit,3606066);
  assert.deepEqual(result.lines.filter(row=>row.kind==='food_other').map(row=>row.quantity),[60,160,80,80]);
  assert.equal(JSON.stringify([booking,context]),before);
});

test('확인된 테이블보 마진 100%를 적용하되 다른 기타 옵션의 원가는 임의로 확정하지 않는다',()=>{
  const booking={booking_code:'TABLECLOTH',event_date:'2026-12-04',space_id:'megaspot-gundae-2',settlement:{amount:1208000}},
    quote={event_date:booking.event_date,space:booking.space_id,total:1208000,subtotal:1000000,discount:0,lines:[{label:'공간 대관료',amount:1000000}],extras:[{label:'테이블보 (8,000원 x 26개)',amount:208000,qty:26}]};
  const result=calculateBookingProfit(booking,{quote_data:quote,inquiry_data:{}},{});
  assert.equal(result.complete,true);assert.equal(result.serviceCost,0);assert.equal(result.profit,1208000);
  const cloth=result.lines.find(row=>row.kind==='other');assert.equal(cloth.quantity,26);assert.equal(cloth.profit,208000);assert.match(cloth.basis,/테이블보 마진 100%/);
  const unknown=calculateBookingProfit(booking,{quote_data:{...quote,extras:[{label:'행사 장비 대여',amount:208000}]},inquiry_data:{}},{});
  assert.equal(unknown.complete,false);assert.equal(unknown.serviceCost,null);
  assert.ok(profitPolicy().rules.some(row=>row.kind==='tablecloth'&&row.description.includes('100%')));
});
