import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateFoodCostLines,calculateFoodExtraCostLine} from '../functions/api/_revenue_food_costs.js';

const buffet={status:'confirmed',course:'classic',people:45,bill_people:50,fee:100000,supply:2100000,vat:210000,total:2310000};
const reception={status:'confirmed',course:'cf-classic',people:50,food:1750000,fee:200000,supply:1950000,vat:195000,total:2145000,vat_excluded:true};
const cocktail={status:'confirmed',cups:100,price:1200000,bartender_fee:200000,subtotal:1400000,vat:140000,total:1540000,vat_excluded:true};
const policy={cocktailTable:[{cups:100,vendor_supply:800000}],foodPricing:{catering:{rows:[
  {id:'beer',sale_price:999999,vendor_supply:120000},
  {id:'soju',sale_price:999999,vendor_supply:1000},
  {id:'ice.kg5',sale_price:999999,vendor_supply:null},
  {id:'bbq.kg40',sale_price:999999,vendor_supply:640000},
  {id:'bbqExtra.sausage',sale_price:999999,vendor_supply:null}
]}}};
function itemized({ice=true}={}) {
  const lines=[{key:'course',label:'클래식',qty:'50명',unitPrice:40000,amount:2000000},
    {key:'delivery',label:'출장·세팅비',amount:100000},
    {key:'soju',label:'소주',qty:'12병',unitPrice:2000,amount:24000},
    {key:'beer',label:'생맥주',qty:'1통',unitPrice:120000,amount:120000},
    ...(ice?[{key:'ice',label:'식용 얼음 5kg + 바스켓',qty:'1세트',unitPrice:31250,amount:31250}]:[])];
  const supply=lines.reduce((sum,row)=>sum+row.amount,0),vat=Math.round(supply/10);
  return {...buffet,soju:12,beer:1,...(ice?{ice:'kg5'}:{}),supply,vat,total:supply+vat,lines};
}

test('저장된 세부 행이 없는 기존 뷔페·케이터링·칵테일 마진 기준을 유지한다',()=>{
  for(const [kind,sale,snapshot,cost]of [['catering',2310000,buffet,1650000],['reception',2145000,reception,1870000],['cocktail',1540000,cocktail,880000]]) {
    const rows=calculateFoodCostLines(kind,sale,snapshot,policy);
    assert.equal(rows.length,1);assert.equal(rows[0].cost,cost);assert.equal(rows[0].profit,sale-cost);assert.deepEqual(rows[0].reasons,[]);
  }
  const value={...reception,course:'cf-value-10000',food:500000,fee:30000,supply:530000,vat:53000,total:583000};
  assert.equal(calculateFoodCostLines('reception',583000,value,policy)[0].cost,418000);
  const waived={...buffet,fee:0,supply:2000000,vat:200000,total:2200000};
  assert.equal(calculateFoodCostLines('catering',2200000,waived,policy)[0].cost,1650000);
  assert.equal(calculateFoodCostLines('cocktail',0,cocktail,policy)[0].profit,-880000,'무료 판매여도 전체 공급원가 유지');
  const missing=calculateFoodCostLines('catering',buffet.total,{...buffet,bill_people:null},policy)[0];
  assert.equal(missing.cost,null);assert.ok(missing.reasons.some(reason=>reason.code==='billed_people_unknown'));
});

test('저장된 뷔페와 기타 식음료를 나누고 얼음 원가 미정이어도 뷔페·소주·맥주 원가는 계산한다',()=>{
  const snapshot=itemized(),rows=calculateFoodCostLines('catering',snapshot.total,snapshot,policy);
  assert.deepEqual(rows.map(row=>row.kind),['catering','food_other','catering','food_other']);
  assert.deepEqual(rows.map(row=>row.sale),[2310000,26400,132000,34375]);
  assert.deepEqual(rows.map(row=>row.cost),[1650000,13200,132000,null]);
  assert.equal(rows.reduce((sum,row)=>sum+row.sale,0),snapshot.total);
  assert.deepEqual(rows.slice(0,3).map(row=>row.profit),[660000,13200,0]);
  assert.ok(rows[3].reasons.some(reason=>reason.code==='food_extra_cost_unknown'));
  assert.equal(rows[1].quantity,12);
  assert.equal(JSON.stringify(rows).includes('999999'),false,'현재 판매가를 과거 항목 판매금액으로 사용하지 않는다');
});

test('부가세 포함 확정 원가·마진과 부가세 별도 공급가를 구분하며 비용은 할인과 무관하다',()=>{
  const snapshot=itemized(),confirmed={...policy,foodExtraRules:{'ice.kg5':{unitCost:22000,vatBasis:'included'},soju:{unitMargin:1000,vatBasis:'included'}}};
  const full=calculateFoodCostLines('catering',snapshot.total,snapshot,confirmed),discounted=calculateFoodCostLines('catering',100,snapshot,confirmed);
  assert.equal(full[1].cost,14400);assert.equal(full[3].cost,22000);assert.equal(full[3].profit,12375);
  assert.deepEqual(discounted.map(row=>row.cost),full.map(row=>row.cost));
  assert.equal(discounted.reduce((sum,row)=>sum+row.sale,0),100);
  assert.ok(discounted.every(row=>row.profit<=0));
  const zero=calculateFoodCostLines('catering',0,snapshot,confirmed);
  assert.ok(zero.every(row=>row.sale===0&&row.profit===-row.cost));
});

test('원 단위 매출과 공급원가 부가세의 나머지를 배분해 합계를 보존한다',()=>{
  const lines=[{key:'course',label:'뷔페',amount:500001},{key:'delivery',label:'출장비',amount:100000},
    {key:'soju',label:'소주',qty:'3병',amount:7},{key:'ice',label:'얼음',qty:'1세트',amount:11}];
  const snapshot={...buffet,bill_people:1,soju:3,ice:'kg5',lines,supply:600019,vat:60002,total:660021};
  const conf={...policy,foodPricing:{catering:{rows:[{id:'soju',vendor_supply:1},{id:'ice.kg5',vendor_supply:1}]}}};
  const rows=calculateFoodCostLines('catering',654321,snapshot,conf);
  assert.equal(rows.reduce((sum,row)=>sum+row.sale,0),654321);
  const costEx=490001+3+1;
  assert.equal(rows.reduce((sum,row)=>sum+row.cost,0),costEx+Math.round(costEx/10));
  assert.ok(rows.every(row=>Number.isSafeInteger(row.sale)&&Number.isSafeInteger(row.cost)&&row.profit===row.sale-row.cost));
  assert.deepEqual(calculateFoodCostLines('catering',654321,snapshot,conf),rows,'같은 근거는 항상 같은 원 단위 배분');
});

test('저장된 추가 내역이 없거나 잘못되면 선택된 얼음·주류의 원가를 임의 확정하지 않는다',()=>{
  const noLines={...buffet,soju:12,ice:'kg5'};
  assert.equal(calculateFoodCostLines('catering',noLines.total,noLines,policy)[0].cost,null);
  const snapshot=itemized();
  for(const broken of [
    {...snapshot,lines:snapshot.lines.slice(0,-1)},
    {...snapshot,lines:[...snapshot.lines,{...snapshot.lines[2]}]},
    {...snapshot,lines:snapshot.lines.map(row=>row.key==='soju'?{...row,key:'unknown-service'}:row)},
    {...snapshot,lines:snapshot.lines.map(row=>row.key==='soju'?{...row,amount:-1}:row)}
  ]) {
    const rows=calculateFoodCostLines('catering',snapshot.total,broken,policy);
    assert.equal(rows.length,1);assert.equal(rows[0].cost,null);assert.equal(rows[0].sale,snapshot.total);
    assert.ok(rows[0].reasons.some(reason=>reason.code==='service_composition_unknown'));
  }
  const wrongQuantity={...snapshot,lines:snapshot.lines.map(row=>row.key==='soju'?{...row,unitPrice:3000}:row)};
  const rows=calculateFoodCostLines('catering',snapshot.total,wrongQuantity,policy);
  assert.equal(rows[1].cost,null);assert.equal(rows[0].cost,1650000);
  const contradictory=calculateFoodCostLines('catering',snapshot.total,{...snapshot,lines:snapshot.lines.map(row=>row.key==='soju'?{...row,qty:'13병',unitPrice:undefined}:row)},policy);
  assert.equal(contradictory[1].cost,null);
  assert.equal(calculateFoodCostLines('catering',snapshot.total,{...snapshot,soju:0},policy)[1].cost,null);
});

test('바베큐 공급가는 가격표의 원가를 사용하고 추가품 미입력은 0원으로 바꾸지 않는다',()=>{
  const lines=[{key:'course',label:'뷔페',amount:2000000},{key:'delivery',label:'출장비',amount:100000},
    {key:'bbq',label:'바베큐 40kg',amount:840000},{key:'bbqExtra.sausage',label:'소세지',qty:'2봉',unitPrice:20000,amount:40000}];
  const supply=2980000,snapshot={...buffet,bbq:'kg40',bbq_extras:{sausage:2},lines,supply,vat:298000,total:3278000};
  const rows=calculateFoodCostLines('catering',snapshot.total,snapshot,policy);
  assert.deepEqual(rows.map(row=>row.kind),['catering','catering','catering']);
  assert.equal(rows[0].cost,1650000);assert.equal(rows[1].cost,704000);assert.equal(rows[2].cost,null);
  assert.equal(rows[2].quantity,2);assert.equal(rows.reduce((sum,row)=>sum+row.sale,0),snapshot.total);
});

test('일반 견적의 기타 식음료는 부가세 포함 판매가와 저장된 수량으로 계산한다',()=>{
  const row={key:'soju',label:'소주 60병',qty:'60병',amount:330000,unitPrice:5500};
  const rule={foodExtraRules:{soju:{unitCost:1500,vatBasis:'included'}}};
  let result=calculateFoodExtraCostLine(330000,row,rule);
  assert.equal(result.kind,'food_other');assert.equal(result.quantity,60);assert.equal(result.cost,90000);assert.equal(result.profit,240000);
  result=calculateFoodExtraCostLine(100000,row,rule);
  assert.equal(result.cost,90000);assert.equal(result.profit,10000);
  const supplier=calculateFoodExtraCostLine(330000,{...row,vendor_supply:0},policy);
  assert.equal(supplier.cost,66000,'유효한 저장 스키마가 없는 임의 vendor_supply를 신뢰하지 않는다');
  assert.equal(calculateFoodExtraCostLine(330000,{...row,qty:'미정',unitPrice:undefined},rule).cost,null);
  assert.equal(calculateFoodExtraCostLine(330000,{...row,key:'cola'},policy).cost,null);
  assert.equal(calculateFoodExtraCostLine(330000,row,{foodExtraRules:{soju:{unitMargin:6000,vatBasis:'included'}}}).cost,null,'음수 원가 기준은 확인 필요');
});

test('확인된 뷔페 얼음은 뷔페 매출에 포함하고 공급 원가와 판매 금액을 같게 처리한다',()=>{
  const passThrough={...policy,foodExtraRules:{ice:{unitMargin:0,vatBasis:'included'}}};
  const snapshot=itemized(),rows=calculateFoodCostLines('catering',snapshot.total,snapshot,passThrough);
  assert.equal(rows[3].kind,'catering');assert.match(rows[3].label,/출장뷔페 식용 얼음/);
  assert.equal(rows[3].cost,rows[3].sale);assert.equal(rows[3].profit,0);
  const legacy={...buffet,ice:'kg10',supply:2150000,vat:215000,total:2365000};
  const single=calculateFoodCostLines('catering',legacy.total,legacy,passThrough);
  assert.equal(single[0].cost,1705000);assert.equal(single[0].profit,660000,'저장된 뷔페 원가에 얼음 전액을 포함한다');
  assert.equal(calculateFoodCostLines('catering',legacy.total,{...legacy,soju:2},passThrough)[0].cost,null,'얼음 기준으로 미확인 소주 원가를 덮지 않는다');
});
