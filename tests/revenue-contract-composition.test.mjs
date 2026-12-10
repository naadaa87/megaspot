import test from 'node:test';
import assert from 'node:assert/strict';
import {bookingContractComposition,summarizeContractComposition,contractComponentId} from '../functions/api/_revenue_composition.js';
import {calculateFoodCostLines} from '../functions/api/_revenue_food_costs.js';
import {calculateBookingProfit} from '../functions/api/_revenue_profit.js';

const day='2026-12-20',space='megaspot-gundae';
const booking=amount=>({booking_code:'BK-COMPOSITION',event_date:day,space_id:space,settlement:{amount}});
const context=data=>({inquiry_date:day,inquiry_space:space,event_sibling_count:1,sibling_count:1,inquiry_data:{},...data});
const quote=(total,lines,extras=[],rest={})=>({total,subtotal:lines.reduce((n,line)=>n+(line.amount||0),0),discount:0,lines,extras,options:{},...rest});
const line=(label,amount,rest={})=>({label,amount,...rest});
const amount=(result,id)=>result.components.filter(row=>row.id===id).reduce((n,row)=>n+row.amount,0);
function exact(result,total){
  assert.equal(result.components.reduce((n,row)=>n+row.amount,0),total);
  assert.equal(result.classifiedAmount+result.unclassifiedAmount,total);
  assert.ok(result.components.every(row=>Number.isSafeInteger(row.amount)&&row.amount>=0));
}

test('계약금액 7,500만 원은 원가 미확인 여부와 무관하게 대관·식음료·주차·옵션 합계와 정확히 일치한다',()=>{
  const q=quote(75000000,[line('공간 대관료',30000000),line('현장 스태프',3000000),line('테이블 세팅',2000000),line('현수막',1000000),line('주차',1000000)],
    [line('출장뷔페',20000000,{kind:'catering'}),line('케이터링',10000000,{kind:'reception'}),line('칵테일',5000000,{kind:'cocktail'}),line('소주',1000000),line('장비 대여',2000000)]);
  const composition=bookingContractComposition(booking(75000000),context({quote_data:q}),{complete:false,reasons:[{code:'other_service_cost_unknown'}]});
  exact(composition,75000000);assert.equal(composition.unclassifiedAmount,0);
  const summary=summarizeContractComposition([{composition}]);
  assert.equal(summary.total,75000000);assert.equal(summary.categories.reduce((n,row)=>n+row.amount,0),75000000);
  assert.equal(summary.components.reduce((n,row)=>n+row.amount,0),75000000);
  assert.deepEqual(Object.fromEntries(summary.categories.map(row=>[row.id,row.amount])),{rental:30000000,food:36000000,parking:1000000,cleaning:0,banner:1000000,table_setup:2000000,manager:3000000,addons:2000000,unclassified:0});
});

test('소주는 기타 식음료로 분리하고 생맥주·바비큐·얼음은 출장뷔페 품목에 포함한다',()=>{
  const catering={supply:2470000,vat:247000,total:2717000,lines:[
    {key:'course',label:'뷔페 코스',amount:1000000},{key:'delivery',label:'출장·세팅비',amount:100000},
    {key:'beer',label:'생맥주',amount:120000},{key:'bbq',label:'바비큐',amount:1200000},
    {key:'soju',label:'소주',amount:20000},{key:'ice',label:'식용 얼음·바스켓',amount:30000}]};
  const q=quote(2717000,[],[line('출장뷔페',2717000,{kind:'catering',catering})]);
  const composition=bookingContractComposition(booking(2717000),context({quote_data:q}),{complete:false});
  exact(composition,2717000);assert.equal(amount(composition,'catering'),2695000);assert.equal(amount(composition,'food_other'),22000);
  assert.equal(composition.components.find(row=>row.label==='생맥주').amount,132000);
  assert.equal(composition.components.find(row=>row.label==='바비큐').amount,1320000);
  assert.equal(composition.components.find(row=>row.label==='출장뷔페 · 식용 얼음(마진 0)').amount,33000);
  const summary=summarizeContractComposition([{composition}]),other=summary.components.find(row=>row.id==='food_other');
  assert.deepEqual(other.details.map(row=>[row.label,row.amount]),[['소주',22000]]);
  assert.equal(summary.categories.find(row=>row.id==='food').bookingCount,1,'식음료 세부 행 수가 예약 건수를 늘리지 않는다');
  assert.equal(other.bookingCount,1);
});

test('일부 할인된 뷔페도 저장 공급가 비율로만 나누고 잘못된 과거 구성은 현재 가격으로 복원하지 않는다',()=>{
  const catering={supply:100,vat:10,total:110,lines:[{key:'course',label:'코스',amount:99},{key:'soju',label:'소주',amount:1}]};
  let q=quote(109,[],[line('출장뷔페',109,{kind:'catering',catering})]);
  let composition=bookingContractComposition(booking(109),context({quote_data:q}));
  exact(composition,109);assert.equal(amount(composition,'food_other'),1);
  for(const changed of [{...catering,lines:undefined},{...catering,vat:11,total:111},{...catering,lines:[{key:'soju',amount:999}]},{...catering,lines:[{key:'unknown',amount:100}]}]){
    q=quote(109,[],[line('출장뷔페',109,{kind:'catering',catering:changed})]);
    composition=bookingContractComposition(booking(109),context({quote_data:q}));
    exact(composition,109);assert.equal(amount(composition,'food_other'),0);assert.equal(amount(composition,'catering'),109);
  }
});

test('1원 할인 배분에서도 매출 구성과 원가 분석의 뷔페·기타 식음료 판매금액은 일치한다',()=>{
  const catering={status:'confirmed',bill_people:1,fee:1,supply:3,vat:0,total:3,soju:1,
    lines:[{key:'course',amount:1},{key:'delivery',amount:1},{key:'soju',label:'소주',amount:1,qty:'1병',unitPrice:1}]};
  const q=quote(2,[],[line('출장뷔페',2,{kind:'catering',catering})]);
  const composition=bookingContractComposition(booking(2),context({quote_data:q}));
  const costLines=calculateFoodCostLines('catering',2,catering,{});
  exact(composition,2);
  for(const id of ['catering','food_other'])assert.equal(amount(composition,id),costLines.filter(row=>row.kind===id).reduce((sum,row)=>sum+row.sale,0),id);
  assert.equal(amount(composition,'catering'),1);assert.equal(amount(composition,'food_other'),1);
});

test('견적 전체 할인은 공간료에 반영하며 옵션과 추가 항목은 제값을 유지한다',()=>{
  const q=quote(277,[line('공간 대관료',111),line('청소지원',222)],[line('콜라',44)],{discount:100});
  const composition=bookingContractComposition(booking(277),context({quote_data:q}));
  exact(composition,277);assert.equal(amount(composition,'rental'),11);assert.equal(amount(composition,'cleaning'),222);assert.equal(amount(composition,'food_other'),44);
});

test('공간·옵션 합의금액이나 개별 금액 미정은 대관료로 확정하지 않고 확인 가능한 추가 항목만 분리한다',()=>{
  for(const lines of [
    [line('공간·옵션 협의 금액',750000),line('청소지원',null)],
    [line('공간 이용료 (협의 금액)',750000),line('청소지원',0,{desc:'1회 · 협의 금액에 포함'})]
  ]){
    const q=quote(1000000,lines,[line('출장뷔페',250000,{kind:'catering'})],{subtotal:750000,options:{cleaning:true}});
    const composition=bookingContractComposition(booking(1000000),context({quote_data:q}));
    exact(composition,1000000);assert.equal(amount(composition,'rental'),0);assert.equal(amount(composition,'catering'),250000);assert.equal(composition.unclassifiedAmount,750000);
  }
});

test('현재 계약과 불일치한 견적·음수 추가 할인·불명확한 식음료 포함을 임의 조정하지 않는다',()=>{
  const cases=[
    [quote(999,[line('공간료',999)]),{}],
    [quote(1000,[line('공간료',1100)],[line('할인',-100)]),{}],
    [quote(1000,[line('공간료',1000)]),{reasons:[{code:'included_service_not_in_quote'}]}]
  ];
  for(const [q,profit] of cases){const composition=bookingContractComposition(booking(1000),context({quote_data:q}),profit);exact(composition,1000);assert.equal(composition.unclassifiedAmount,1000);}
});

test('저장 계산 내역의 판매금액은 원가 미정이어도 합산하고 미분리 옵션은 남은 구성 확인 필요 금액으로 표시한다',()=>{
  let profit={complete:false,reasons:[{code:'model_cost_invalid'}],lines:[{kind:'rental',sale:500000},{kind:'cleaning',sale:200000}]};
  let composition=bookingContractComposition(booking(700000),context({}),profit);
  exact(composition,700000);assert.equal(amount(composition,'cleaning'),200000);assert.equal(composition.unclassifiedAmount,0);
  profit={complete:false,reasons:[{code:'included_option_cost_unknown'}],lines:[{kind:'rental',sale:500000},{kind:'catering',sale:200000},{kind:'other',label:'cleaning',sale:0}]};
  composition=bookingContractComposition(booking(700000),context({}),profit);
  exact(composition,700000);assert.equal(amount(composition,'rental'),0);assert.equal(amount(composition,'catering'),200000);assert.equal(composition.unclassifiedAmount,500000);
});

test('문의에 저장된 기타 옵션은 같은 날짜·지점·합계일 때만 대관 잔액에서 분리한다',()=>{
  const data={total:700000,option_extras:[line('테이블 세팅',50000),line('소주',50000)]};
  const profit={lines:[{kind:'rental',sale:700000}],reasons:[]};
  let composition=bookingContractComposition(booking(700000),context({inquiry_data:data}),profit);
  exact(composition,700000);assert.equal(amount(composition,'rental'),600000);assert.equal(amount(composition,'table_setup'),50000);assert.equal(amount(composition,'food_other'),50000);
  for(const altered of [{inquiry_date:'2026-12-21'},{inquiry_space:'megaspot-gundae-2'},{event_sibling_count:2},{inquiry_data:{...data,total:600000}}]){
    composition=bookingContractComposition(booking(700000),context({inquiry_data:data,...altered}),profit);
    exact(composition,700000);assert.equal(amount(composition,'table_setup'),0);
  }
  const ambiguousOptions={lines:[{kind:'rental',sale:700000}],reasons:[{code:'included_option_cost_unknown'}]};
  composition=bookingContractComposition(booking(700000),context({inquiry_data:data}),ambiguousOptions);
  exact(composition,700000);assert.equal(amount(composition,'table_setup'),50000);assert.equal(composition.unclassifiedAmount,600000);
});

test('다른 날짜·지점의 문의 식음료를 현재 예약에 옮겨 분류하지 않는다',()=>{
  const profit={lines:[{kind:'catering',sale:700000}],reasons:[{code:'service_snapshot_missing'}]};
  const composition=bookingContractComposition(booking(700000),context({inquiry_date:'2026-12-21'}),profit);
  exact(composition,700000);assert.equal(amount(composition,'catering'),0);assert.equal(composition.unclassifiedAmount,700000);
});

test('미분리 옵션의 0원 확인 알림은 실제 기타 옵션 예약 건수를 늘리지 않는다',()=>{
  const reminder={code:'included_option_cost_unknown',message:'선택 옵션 원가 확인 필요'};
  const profit={complete:false,reasons:[reminder],lines:[{kind:'rental',sale:700000},
    {kind:'other',label:'cleaning',sale:0,reasons:[reminder]},
    {kind:'other',label:'banner',sale:0,reasons:[reminder]}]};
  const before=JSON.stringify(profit),pending=bookingContractComposition(booking(700000),context({}),profit);
  const tablecloth=bookingContractComposition(booking(208000),context({quote_data:quote(208000,[],[line('테이블보 대여',208000)])}));
  exact(pending,700000);assert.equal(pending.unclassifiedAmount,700000);assert.equal(pending.components.some(row=>row.id==='other'),false);
  const summary=summarizeContractComposition([{composition:pending},{composition:tablecloth}]),other=summary.components.find(row=>row.id==='other');
  assert.equal(other.amount,208000);assert.equal(other.bookingCount,1);assert.deepEqual(other.details,[{label:'테이블보 대여',amount:208000,bookingCount:1}]);
  assert.equal(summary.categories.find(row=>row.id==='addons').bookingCount,1);assert.equal(JSON.stringify(profit),before);
});

test('실제 문서에 저장된 무료 서비스는 0원 확인 알림과 구별해 유지한다',()=>{
  const actual={kind:'other',label:'무료 장비 대여',sale:0,cost:0,profit:0,reasons:[]};
  const fallback=bookingContractComposition(booking(500000),context({}),{lines:[{kind:'rental',sale:500000},actual],reasons:[]});
  exact(fallback,500000);assert.ok(fallback.components.some(row=>row.id==='other'&&row.label==='무료 장비 대여'&&row.amount===0));
  const documented=bookingContractComposition(booking(500000),context({quote_data:quote(500000,[line('공간료',500000)],[line('무료 장비 대여',0)])}));
  exact(documented,500000);assert.ok(documented.components.some(row=>row.id==='other'&&row.label==='무료 장비 대여'&&row.amount===0));
  assert.equal(summarizeContractComposition([{composition:documented}]).components.find(row=>row.id==='other').bookingCount,1);
});

test('견적 유무와 관계없이 미분리 옵션의 원가 질문은 한국어 서비스명을 표시한다',()=>{
  const options={cleaning:true,banner:true},b=booking(700000);
  for(const source of [
    context({quote_data:quote(700000,[line('공간 대관료',700000)],[],{options})}),
    context({inquiry_data:{options}})
  ]){
    const profit=calculateBookingProfit(b,source,{}),reminders=profit.lines.filter(row=>row.reasons.some(reason=>reason.code==='included_option_cost_unknown'));
    assert.deepEqual(reminders.map(row=>row.label),['청소지원','현수막']);
    assert.ok(reminders.every(row=>row.sale===0&&row.cost==null));
    assert.equal(profit.contractAmount,700000);assert.equal(profit.serviceCost,null);assert.equal(profit.profit,null);
    const composition=bookingContractComposition(b,source,profit);exact(composition,700000);
    assert.equal(summarizeContractComposition([{composition}]).components.find(row=>row.id==='other').bookingCount,0);
  }
});

test('무료·금액 미정과 예약 외 주차 수납을 구분하고 입력 원본은 변경하지 않는다',()=>{
  const b=booking(75000000),c=context({quote_data:quote(75000000,[line('공간 대관료',75000000)])}),before=JSON.stringify([b,c]);
  const composition=bookingContractComposition(b,c);
  const free=bookingContractComposition(booking(0),context({quote_data:quote(0,[line('공간료',0)])}));exact(free,0);
  const unpriced=bookingContractComposition(booking(null),context({}));assert.equal(unpriced.total,null);
  const summary=summarizeContractComposition([{composition},{composition:free},{composition:unpriced},{movement_id:'paid:PARKING',amount:50000,kind:'receipt'}]);
  assert.equal(summary.total,75000000);assert.equal(summary.bookingCount,3);assert.equal(summary.unpricedBookingCount,1);assert.equal(summary.categories.find(row=>row.id==='parking').amount,0);
  assert.equal(JSON.stringify([b,c]),before);
});

test('자유 항목 분류는 식음료 기타와 현장·세팅 옵션을 구분한다',()=>{
  for(const label of ['소주','콜라','사이다','식용 얼음·바스켓'])assert.equal(contractComponentId({label}),'food_other',label);
  for(const label of ['현장 스태프','현장 매니저'])assert.equal(contractComponentId({label}),'manager',label);
  assert.equal(contractComponentId({label:'테이블 세팅'}),'table_setup');assert.equal(contractComponentId({label:'테이블보 대여'}),'other');
  assert.equal(contractComponentId({label:'장비 대여'}),'other');assert.equal(contractComponentId({label:'주차 추가'}),'parking');
});
