import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import O from '../assets/js/inquiry-overview.js';
import RC from '../assets/js/reception-calc.js';

const context={window:{}};
vm.runInNewContext(readFileSync(new URL('../assets/js/cocktail-calc.js',import.meta.url),'utf8'),context);
const cocktailNames=context.window.MEGASPOT_COCKTAIL_CALC.names;
const opts={roomAmount:759000,spaceName:'메가스팟 건대 2호',conditions:'2026-11-16 · 13:00 – 17:00 · 80명',cocktailNames};
function all(){return {data:{total:759000,catering:{course:'classic',summary:'클래식 60명 · 생맥주 2통',people:60,beer:2,total:3014000},cocktail:{cups:200,price:1100000,menus:['mojito','blue_sapphire'],nonalcohol:true,note:'민트 적게'},summary:'도시락·핑거푸드 클래식 50명 · 박스 케이터링: 1,850,000원 (메뉴 1,750,000원 + 출장·세팅 비용 100,000원 · 부가세 확인 전)'}};}
test('공간과 세 식음료의 구성·가격을 합산하고 칵테일 상세 요청도 보여 준다',()=>{
 const m=O.build(all(),opts),html=O.render(m);
 assert.equal(m.rows.length,4);assert.equal(m.total,6723000);assert.equal(m.incomplete,true);
 for(const text of ['메가스팟 건대 2호','생맥주 2통','박스 케이터링','50명','모히토, 블루 사파이어','논알코올','민트 적게','6,723,000원'])assert.ok(html.includes(text),text);
 assert.match(html,/계산 가능한 소계/);assert.match(html,/반환 보증금은 합계에서 제외/);
});
test('예전 문의의 케이터링 본문에서도 인원·방식·당시 저장 금액을 복원한다',()=>{
 const d={message:'[출장 케이터링 클래식 상담]\n· 희망 제공 방식: 박스 케이터링\n· 인원: 50명\n· 예상 금액: 1,850,000원 (부가세 적용 여부 확인 전)' };
 const m=O.build({data:d},{...opts,roomAmount:0});assert.equal(m.rows[1].amount,1850000);assert.equal(m.total,1850000);
 assert.match(m.rows[1].detail,/박스 케이터링/);assert.match(m.rows[1].detail,/50명/);
});
test('상담 항목과 금액 미정은 무료로 취급하거나 소계에 더하지 않는다',()=>{
 const m=O.build({data:{catering:{total:0,summary:'코스 미정'},message:'도시락·핑거푸드 케이터링 코스 미정 · 50명 · 박스 케이터링'}},{...opts,roomAmount:null});
 assert.equal(m.hasAmount,false);assert.equal(m.total,0);assert.equal(m.pending.length,3);assert.match(O.render(m),/금액은 미정/);assert.doesNotMatch(O.render(m),/>0원</);
});
test('기존 구성 금액을 현재 운영 금액으로 바꾸면 합계도 바뀌고 0원은 유지된다',()=>{
 const it=all();assert.equal(O.build(it,{...opts,roomAmount:0}).total,5964000);
 assert.equal(O.build(it,{...opts,roomAmount:900000}).total,6864000);assert.equal(it.data.total,759000);
});
test('취소된 출장뷔페는 기록에 남기되 합계에서 제외한다',()=>{
 const it=all();it.data.catering.status='cancelled';const m=O.build(it,opts);
 assert.equal(m.total,3709000);assert.match(O.render(m),/취소 · 합계 제외/);
});
test('식음료 없는 이전 문의도 공간과 예상 합계만 간결하게 표시한다',()=>{
 const m=O.build({data:{}},opts);assert.equal(m.rows.length,1);assert.equal(m.total,759000);assert.equal(m.incomplete,false);assert.match(O.render(m),/선택한 식음료가 없습니다/);
});
test('고객 입력은 HTML로 실행되지 않고 텍스트로 표시된다',()=>{
 const it=all();it.data.cocktail.note='<img src=x onerror=alert(1)>';const html=O.render(O.build(it,opts));
 assert.ok(html.includes('&lt;img'));assert.ok(!html.includes('<img'));
});

test('일반 요청 본문의 서비스 언급은 선택한 케이터링으로 오인하지 않는다',()=>{
 const m=O.build({data:{message:'도시락·핑거푸드 케이터링은 원하지 않습니다.'}},opts);assert.equal(m.rows.length,1);
});

test('고객 안내 복사문에 공간·일정·세 식음료 구성·각 금액·합계가 모두 포함된다',()=>{
 const text=O.customerText(O.build(all(),opts));
 for(const value of ['메가스팟 건대 2호',opts.conditions,'클래식 60명','생맥주 2통','박스 케이터링','50명','200잔','모히토, 블루 사파이어','논알코올 구성 상담','민트 적게','759,000원','3,014,000원','1,850,000원','1,100,000원','6,723,000원'])assert.ok(text.includes(value),value);
 assert.match(text,/부가세.*확인/);assert.match(text,/반환 보증금은 별도/);assert.ok(!text.includes('<section'));
});
test('고객 안내에는 내부 메모·운영 금액 설명·취소한 식음료가 포함되지 않는다',()=>{
 const it=all();it.memo='운영 메모 비공개';it.data.catering.note='거래처 원가 메모 비공개';it.data.amount_note='할인 사유 비공개';
 const text=O.customerText(O.build(it,{...opts,roomNote:'운영자 수정 금액'}));
 for(const value of ['운영 메모 비공개','거래처 원가 메모 비공개','할인 사유 비공개','운영자 수정 금액'])assert.ok(!text.includes(value),value);
 it.data.catering.status='cancelled';const cancelled=O.customerText(O.build(it,opts));assert.ok(!cancelled.includes('출장뷔페'));assert.ok(!cancelled.includes('3,014,000원'));assert.ok(cancelled.includes('3,709,000원'));
});
test('복사문도 수정된 공간 금액과 0원·금액 미정 구분을 유지한다',()=>{
 const changed=O.customerText(O.build(all(),{...opts,roomAmount:900000}));assert.ok(changed.includes('6,864,000원'));
 const zero=O.customerText(O.build({data:{}},{...opts,roomAmount:0}));assert.match(zero,/전체 예상 견적\]\n0원/);
 const unknown=O.customerText(O.build({data:{}},{...opts,roomAmount:null}));assert.match(unknown,/상담 후 안내/);assert.ok(!unknown.includes('0원'));assert.match(unknown,/공간 대관 금액은 미정/);
});
test('기존 본문의 케이터링 선택도 고객 안내문에 포함된다',()=>{
 const text=O.customerText(O.build({data:{message:RC.inquiryText(50,'table')}},opts));assert.ok(text.includes('테이블 세팅 케이터링'));assert.ok(text.includes('2,145,000원'));assert.ok(text.includes('2,904,000원'));
});


test('고객용 네 코스 문의 본문의 금액과 이름을 관리자 요약에서 복원한다',()=>{
 for(const course of RC.data.courses){const rec=O.reception({message:RC.inquiryText(50,'table',course.id)});assert.equal(rec.amount,RC.quote(50,'table',course.id).total);assert(rec.detail.includes(course.name));
  const pending=O.reception({message:RC.inquiryText(301,'table',course.id)});assert.equal(pending.amount,null);assert(pending.detail.includes(course.name));
 }
});

test('각 계산 복사문에 저장한 공간·식음료 금액과 단가를 안내한다',()=>{
 const catering={course:'classic',course_name:'클래식 코스',people:50,bill_people:50,bbq:'kg50',bbq_name:'50kg',beer:2,soju:3,fee:100000,supply:2805000,vat:280500,total:3085500,note:'내부 거래처 메모',lines:[
  {key:'course',qty:50,unitPrice:45000,amount:2250000},{key:'bbq',amount:250000},
  {key:'beer',qty:2,unitPrice:95000,amount:190000},{key:'soju',qty:3,unitPrice:5000,amount:15000},{key:'delivery',amount:100000}
 ]};
 const reception={...RC.quote(50,'table'),request_note:'미공개 요청'};
 const cocktail={cups:200,price:1100000,bartender_fee:200000,subtotal:1300000,vat:130000,total:1430000,unit:5500,vat_excluded:true,note:'내부 칵테일 메모'};
 const roomQuote={lines:[{label:'공간료 · 낮',desc:'12:00–16:00 · 4시간 × 150,000원',amount:600000},{label:'인원',desc:'80명 (기준 50명 포함 · 추가 30명 × 10,000원)',amount:300000}],discount:150000,discountWhy:'할인 기밀',taxNote:'부가세 포함',deposit:150000,phone:'개인 전화',extras:[{label:'추가 장비',amount:9000},{kind:'catering',label:'출장뷔페',amount:catering.total},{kind:'reception',amount:reception.total},{kind:'cocktail',amount:cocktail.total}]};
 const model=O.build({data:{catering,reception,cocktail}},{...opts,roomQuote});
 const room=O.breakdownText(model,'space');
 assert.match(room,/공간료 · 낮 600,000원 · 12:00–16:00 · 4시간 × 150,000원/);
 assert.match(room,/인원 300,000원.*추가 30명 × 10,000원/);
 assert.match(room,/할인 −150,000원/);assert.match(room,/추가 장비 9,000원/);
 assert.match(room,/공간 대관 합계 759,000원 \(부가세 포함\)/);
 assert.match(room,/반환 보증금 별도 150,000원/);assert.doesNotMatch(room,/출장뷔페/);
 const buffet=O.breakdownText(model,'catering');
 for(const line of ['클래식 코스 · 1인당 45,000원 × 50명 = 2,250,000원','바베큐 50kg 250,000원','생맥주 · 1통당 95,000원 × 2통 = 190,000원','소주 · 1병당 5,000원 × 3병 = 15,000원 (부가세 1,500원 · 부가세 포함 16,500원)','출장·세팅비 100,000원','공급가액 2,805,000원','부가세 10% 280,500원','출장뷔페 합계 3,085,500원 (부가세 포함)'])assert.ok(buffet.includes(line),line);
 assert.match(O.breakdownText(model,'reception'),/1인당 35,000원 × 50명 = 1,750,000원/);
 assert.match(O.breakdownText(model,'cocktail'),/200잔 패키지 · 1잔당 5,500원 × 200잔 = 1,100,000원\n바텐더 출장·제조비 200,000원/);
 const copied=O.breakdownText(model,'all');
 assert.match(copied,/\[전체 예상 견적\]\n7,419,500원$/);
 assert.doesNotMatch(copied,/거래처 메모|할인 기밀|개인 전화|미공개 요청|내부 칵테일 메모/);
 const html=O.render(model);
 for(const kind of ['space','catering','reception','cocktail','all'])assert.ok(html.includes('data-breakdown-copy="'+kind+'"'),kind);
 assert.match(html,/고객 안내 내용 복사/);
});

test('예전 뷔페 견적은 저장 금액에서 확인할 수 있는 항목만 표시한다',()=>{
 const plain={course:'classic',course_name:'클래식',people:50,bill_people:50,fee:100000,supply:2600000,vat:260000,total:2860000};
 const textFor=catering=>O.breakdownText(O.build({data:{catering}},opts),'catering');
 assert.match(textFor(plain),/클래식 · 1인당 50,000원 × 50명 = 2,500,000원/);
 const mixed=textFor({...plain,beer:2,soju:3,lines:[{key:'course',amount:2500000},{key:'delivery',amount:100000}]});
 assert.match(mixed,/생맥주 · 2통\n소주 · 3병\n출장·세팅비 100,000원/);
 assert.match(mixed,/개별 품목 금액은 확인 후 안내/);
 assert.doesNotMatch(mixed,/2,500,000원|1통당|1병당/);
});

test('견적서와 복사문이 같은 저장 단가·품목별 금액·세액을 사용한다',()=>{
 const buffet={course:'basic',course_name:'베이직',people:70,bill_people:70,meal_time:'18:30',bbq:'kg50',bbq_name:'50kg',beer:2,soju:3,fee:100000,
  supply:3355000,vat:335500,amount:3690500,note:'발주처 메모',lines:[
   {key:'course',amount:2800000,unitPrice:40000},{key:'bbq',amount:250000},{key:'beer',amount:190000},
   {key:'soju',amount:15000,unitPrice:5000},{key:'delivery',amount:100000}
  ]};
 assert.deepEqual(O.buffetQuoteBreakdown(buffet),{
  conditions:['70명','식사 시작 시간 18:30'],
  items:[
   {label:'베이직',detail:'1인당 40,000원 × 70명',amount:2800000},
   {label:'통돌이 바비큐 50kg',detail:'',amount:250000},
   {label:'생맥주',detail:'1통당 95,000원 × 2통',amount:190000},
   {label:'소주',detail:'1병당 5,000원 × 3병',amount:15000,vat:1500,gross:16500},
   {label:'출장·세팅비',detail:'',amount:100000}
  ],
  supply:3355000,vat:335500,total:3690500,after:[],taxRate:10
 });
 const text=O.buffetQuoteText(buffet);
 assert.match(text,/베이직 · 1인당 40,000원 × 70명 = 2,800,000원/);
 assert.match(text,/공급가액 3,355,000원\n부가세 10% 335,500원\n출장뷔페 총합 3,690,500원 \(부가세 포함\)/);
 assert.doesNotMatch(text,/발주처 메모/);
});

test('통돌이 바비큐 추가 신청 품목의 저장 수량·단가·공급가액·부가세를 함께 안내한다',()=>{
 const extras=[
  {key:'bbqExtra.vegetables',label:'통돼지 바베큐용 야채 1세트 (40인)',qty:'2세트',unitPrice:60000,amount:120000},
  {key:'bbqExtra.sausage',label:'소세지 1kg(10개)',qty:'3봉',unitPrice:20000,amount:60000},
  {key:'bbqExtra.pineapple',label:'파인애플 1개',qty:'4개',unitPrice:15000,amount:60000}
 ];
 const buffet={bbq:'kg40',bbq_name:'40kg',people:40,bbq_extras:{vegetables:2,sausage:3,pineapple:4},
  fee:100000,supply:1180000,vat:118000,amount:1298000};
 const bbqLine={key:'bbq',amount:840000},feeLine={key:'delivery',amount:100000};
 for(const rows of [extras,extras.map(item=>({...item,label:item.label+' · '+item.qty}))]){
  const saved={...buffet,lines:[bbqLine,...rows,feeLine]};
  const summary=O.buffetQuoteBreakdown(saved);
  assert.equal(summary.taxRate,10);
  assert.deepEqual(summary.items.slice(1,-1),[
   {label:extras[0].label,detail:'1세트당 60,000원 × 2세트',amount:120000,vat:12000},
   {label:extras[1].label,detail:'1봉당 20,000원 × 3봉',amount:60000,vat:6000},
   {label:extras[2].label,detail:'1개당 15,000원 × 4개',amount:60000,vat:6000}
  ]);
  for(const text of [O.buffetQuoteText(saved),O.quoteFoodText('catering',summary).join('\n')]){
   assert.match(text,/품목별 금액은 부가세 별도입니다\./);
   assert.match(text,/통돼지 바베큐용 야채 1세트 \(40인\) · 1세트당 60,000원 × 2세트 = 120,000원 \(부가세 12,000원\)/);
   assert.match(text,/소세지 1kg\(10개\) · 1봉당 20,000원 × 3봉 = 60,000원 \(부가세 6,000원\)/);
   assert.match(text,/파인애플 1개 · 1개당 15,000원 × 4개 = 60,000원 \(부가세 6,000원\)/);
   assert.match(text,/공급가액 1,180,000원\n부가세 10% 118,000원\n출장뷔페 총합 1,298,000원 \(부가세 포함\)/);
  }
 }
 const withoutBreakdown=O.buffetQuoteBreakdown(buffet);
 assert.ok(withoutBreakdown.items.every(item=>item.vat===undefined));
 const otherRate=O.buffetQuoteBreakdown({...buffet,vat:100000,amount:1280000,lines:[bbqLine,...extras,feeLine]});
 assert.equal(otherRate.taxRate,undefined);
 assert.ok(otherRate.items.every(item=>item.vat===undefined));
 const rounding=O.buffetQuoteBreakdown({...buffet,supply:1180004,amount:1298004,lines:[bbqLine,
  {...extras[0],unitPrice:60002,amount:120004},...extras.slice(1),feeLine]});
 assert.equal(rounding.taxRate,10);
 assert.equal(rounding.items[1].vat,undefined);
 assert.equal(rounding.items[2].vat,6000);
});

test('예전 견적과 합계 불일치에서는 확인된 금액만 견적서에 넣는다',()=>{
 const buffet={course:'basic',course_name:'베이직',people:35,bill_people:40,fee:100000,supply:1700000,vat:170000,amount:1870000};
 const single=O.buffetQuoteBreakdown(buffet);
 assert.deepEqual(single.conditions,['35명 · 계산 인원 40명']);
 assert.deepEqual(single.items,[{label:'베이직',detail:'1인당 40,000원 × 40명',amount:1600000},{label:'출장·세팅비',detail:'',amount:100000}]);
 const mixed=O.buffetQuoteBreakdown({...buffet,beer:2,lines:[{key:'course',amount:1400000},{key:'beer',amount:199999},{key:'delivery',amount:100000}]});
 assert.deepEqual(mixed.items,[{label:'베이직',detail:'40명',amount:null},{label:'생맥주',detail:'2통',amount:null},{label:'출장·세팅비',detail:'',amount:100000}]);
 assert.deepEqual([mixed.supply,mixed.vat,mixed.total],[1700000,170000,1870000]);
 assert.match(mixed.after.join(' '),/개별 품목 금액은 확인 후 안내/);
 const unreconciled=O.buffetQuoteBreakdown({...buffet,amount:1870001});
 assert.deepEqual([unreconciled.supply,unreconciled.vat,unreconciled.total],[null,null,1870001]);
 assert.ok(unreconciled.items.every(item=>item.amount===null));
 for(const inactive of [null,{}, {...buffet,amount:0},{...buffet,removed:true},{...buffet,status:'cancelled'}]){
  assert.equal(O.buffetQuoteBreakdown(inactive),null);
  assert.equal(O.buffetQuoteText(inactive),'');
 }
});

test('저장된 공간 요금표 텍스트도 합계가 맞을 때만 복원한다',()=>{
 const estimate='[메가스팟 건대 2호 예상 금액] 3.2\n모임: 비공개 모임\n--------------------\n공간료 600,000원\n  · 낮 12:00–16:00 4시간 × 150,000원\n인원 추가 30명 × 10,000원 = 300,000원\n현수막 제작 1장 = 120,000원\n--------------------\n요금표 기준 금액 1,020,000원\n할인 −261,000원 (비공개 사유)\n합계 759,000원 (부가세 포함)\n보증금 150,000원 별도 (이용 뒤 반환)\n※ 비공개 안내';
 const saved=O.breakdownText(O.build({data:{}},{...opts,roomCalculation:estimate}),'space');
 assert.match(saved,/낮 12:00–16:00 4시간 × 150,000원/);
 assert.match(saved,/현수막 제작 1장 = 120,000원/);
 assert.match(saved,/할인 −261,000원/);
 assert.doesNotMatch(saved,/비공개/);
 const changed=O.breakdownText(O.build({data:{}},{...opts,roomCalculation:estimate,roomAmount:800000}),'space');
 assert.match(changed,/공간 대관 합계 800,000원/);
 assert.doesNotMatch(changed,/261,000원|600,000원|반환 보증금/);
});

test('취소 건은 복사문에서 빠지고 식음료만 선택한 문의에는 대관 문구가 없다',()=>{
 const model=O.build({data:{catering:{status:'cancelled',course:'classic',total:123000},reception:{courseName:'클래식',total:null},cocktail:{cups:100,price:300000}}},{...opts,includeRoom:false,manageCatering:false});
 const html=O.render(model),combined=O.breakdownText(model,'all');
 assert.match(html,/aria-label="식음료 견적 요약"/);
 assert.doesNotMatch(html,/반환 보증금|dr-cat-go|data-breakdown-copy="(?:space|catering)"/);
 assert.doesNotMatch(combined,/공간 대관|출장뷔페|123,000원/);
 assert.match(combined,/\[현재 계산 가능한 소계\]\n300,000원/);
 assert.match(combined,/도시락·핑거푸드 케이터링 금액은 상담 후 합산/);
 assert.equal(O.breakdownText(model,'catering'),'');
});

test('이전 케이터링 문의의 저장된 단가·세금을 활용하고 자유 문구는 복사하지 않는다',()=>{
 const data={message:RC.inquiryText(50,'table')+'\n· 요청: 외부에 공유하지 않을 연락처'};
 const text=O.breakdownText(O.build({data},opts),'reception');
 assert.match(text,/클래식 · 50명 · 테이블 세팅 케이터링/);assert.match(text,/2,145,000원/);
 assert.match(text,/부가세 195,000원/);assert.match(text,/합계 2,145,000원 \(부가세 포함\)/);
 assert.doesNotMatch(text,/연락처/);
});
