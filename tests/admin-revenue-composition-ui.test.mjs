import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import Taxonomy from '../assets/js/revenue-taxonomy.js';

const source=readFileSync(new URL('../assets/js/pages/admin-revenue-composition.js',import.meta.url),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const scope={from:'2026-12-01',to:'2026-12-31',space:'megaspot-gundae'};
function report(overrides={}) {
  return {scope,policy:{vatLabel:'부가세 포함 기준',rules:[{kind:'banner',label:'현수막',description:'저장된 판매금액에서 80,000원 마진 (부가세 포함)'},{kind:'parking',label:'주차',description:'원가 확인 필요',confirmed:false}],
    costQuestions:['소주 병당 원가 확인 필요'],cocktailTable:[{cups:100,sale_price:1200000,vendor_supply:800000,bartender_fee:200000}]},
    composition:{total:1000000,classifiedAmount:900000,unclassifiedAmount:100000,bookingCount:2,unpricedBookingCount:0,
      categories:[{id:'rental',amount:300000,bookingCount:2},{id:'food',amount:500000,bookingCount:1},{id:'parking',amount:0,bookingCount:0},{id:'addons',amount:0,bookingCount:0},{id:'cleaning',amount:100000,bookingCount:1},{id:'unclassified',amount:100000,bookingCount:1}],
      components:[{id:'rental',category:'rental',label:'공간대관',amount:300000,bookingCount:2},{id:'catering',category:'food',label:'출장뷔페',amount:400000,bookingCount:1},{id:'food_other',category:'food',label:'기타 식음료',amount:100000,bookingCount:1,details:[{label:'소주',amount:60000},{label:'<음료 & 다과>',amount:40000}]},{id:'cleaning',category:'cleaning',label:'청소지원',amount:100000,bookingCount:1},{id:'unclassified',category:'unclassified',label:'구성 확인 필요',amount:100000,bookingCount:1}]},
    items:[{booking_code:'BK-ONE',customer_name:'<고객 & 단체>',date:'2026-12-20',space_id:'megaspot-gundae',contractAmount:600000,serviceCost:null,profit:null,
      composition:{components:[{id:'rental',category:'rental',label:'공간대관',amount:100000,basis:'저장 계약'},{id:'catering',category:'food',label:'출장뷔페',amount:400000,basis:'저장 견적'},{id:'food_other',category:'food',label:'소주',amount:100000,basis:'<저장 구성>'}],issues:[]}}],detailCount:1,page:1,pageSize:50,...overrides};
}
function ui(api=async()=>report()) {
  const nodes=new Map(),dialogs=[];
  function node(id) {
    if(nodes.has(id))return nodes.get(id);
    const listeners={},attrs=new Map();
    const n={id,innerHTML:'',textContent:'',hidden:false,disabled:false,open:false,isConnected:true,scrollTop:0,listeners,
      addEventListener:(event,fn)=>listeners[event]=fn,setAttribute:(key,value)=>attrs.set(key,value),getAttribute:key=>attrs.get(key),removeAttribute:key=>attrs.delete(key),
      appendChild(child){dialogs.push(child);},showModal(){n.open=true;},close(){if(n.open){n.open=false;listeners.close?.();}},focus(){n.focused=true;}};
    nodes.set(id,n);return n;
  }
  const panel=node('revenue-composition-panel'),view=node('view-revenue'),opener=node('opener');
  const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const X={A:api,esc,guard:()=>false};let created=0;
  vm.runInNewContext(source,{window:{MEGASPOT_REVENUE_TAXONOMY:Taxonomy,MEGASPOT_ADMIN:X},document:{activeElement:opener,getElementById:id=>dialogs.find(d=>d.id===id)||node(id),createElement(tag){assert.equal(tag,'dialog');return node('dialog-'+(++created));}},URLSearchParams,URL});
  const action=(key,value='')=>panel.listeners.click({target:{closest:()=>({dataset:{rcompCategory:key==='category'?value:'',rcompComponent:key==='component'?value:''},hasAttribute:name=>name==='data-rcomp-'+key,isConnected:true,focus(){opener.focused=true;}})}});
  return {node,panel,opener,detail:dialogs[0],policy:dialogs[1],render:(r,s=scope)=>X.renderRevenueComposition(r,s),reset:message=>X.resetRevenueComposition(message),open:options=>X.openRevenueCompositionDetails(options),action};
}

test('예약금액 구성은 원가 미정 매출도 포함하고 전체 합계·세부 식음료·예약 외 주차 구분을 표시한다',()=>{
  const f=ui();f.render(report());
  assert.equal(f.panel.hidden,false);
  assert.match(f.panel.innerHTML,/월별 매출 구성 · 예약금액 기준/);
  assert.match(f.panel.innerHTML,/1,000,000원/);
  assert.match(f.panel.innerHTML,/상단 전체 예약금액과 합계 일치/);
  assert.match(f.panel.innerHTML,/기타 식음료/);assert.match(f.panel.innerHTML,/품목별 금액/);
  assert.match(f.panel.innerHTML,/소주/);assert.match(f.panel.innerHTML,/&lt;음료 &amp; 다과&gt;/);
  assert.match(f.panel.innerHTML,/구성을 확인하지 못한 100,000원도 합계에 포함/);
  assert.match(f.panel.innerHTML,/별도 판매 주차권 등 예약 외 수납은 아래 수납 분석/);
  assert.match(f.panel.innerHTML,/data-rcomp-category="cleaning"[^>]*><span>청소지원<\/span><strong>100,000원/);
  assert.match(f.panel.innerHTML,/data-rcomp-category="addons"[^>]*><span>기타 부가서비스<\/span><strong>0원/);
  for(const id of ['cocktail','table_setup','banner','manager'])assert.match(f.panel.innerHTML,new RegExp('data-rcomp-component="'+id+'"'));
});

test('구성 항목 클릭은 기간·지점 스냅샷으로 독립 모달을 조회하고 안전한 예약별 금액을 표시한다',async()=>{
  const calls=[],f=ui(async path=>{calls.push(path);return report();});const input={...scope,channel:'payapp',method:'현금',basis:'processed',day:'2026-12-03'};
  f.render(report(),input);const snapshot=JSON.stringify(input),html=f.panel.innerHTML;
  assert.equal(f.open({component:'food_other'}),true);await tick();
  const q=new URL(calls[0],'https://local.test').searchParams;
  for(const [key,value] of Object.entries(scope))assert.equal(q.get(key),value);
  assert.equal(q.get('detail_component'),'food_other');assert.equal(q.get('page'),'1');
  for(const key of ['channel','method','basis','day','category','component'])assert.equal(q.has(key),false);
  assert.equal(JSON.stringify(input),snapshot);assert.equal(f.panel.innerHTML,html);
  assert.equal(f.detail.open,true);assert.equal(f.node('revenue-composition-dialog-title').textContent,'기타 식음료 예약 매출 내역');
  assert.equal(f.node('revenue-composition-detail-total').textContent,'100,000원 · 예약 1건');
  const list=f.node('revenue-composition-detail-list').innerHTML;
  assert.match(list,/&lt;고객 &amp; 단체&gt;/);assert.match(list,/&lt;저장 구성&gt;/);
  assert.match(list,/600,000원/);assert.match(list,/예약 예상 원가<\/dt><dd>확인 필요/);
  assert.match(list,/선택 항목 매출<\/small><b>100,000원/);
  f.detail.close();assert.equal(f.opener.focused,true);
});

test('원가·마진 모달은 서버 기준표의 현수막 8만원·미확인 항목·칵테일 공급가를 표시한다',()=>{
  const f=ui();f.render(report());f.action('policy');
  assert.equal(f.policy.open,true);
  const body=f.node('revenue-cost-policy-body').innerHTML;
  assert.match(body,/80,000원 마진/);assert.match(body,/부가세 포함 기준/);
  assert.match(body,/is-pending/);assert.match(body,/확인이 필요한 원가/);assert.match(body,/소주 병당 원가 확인 필요/);
  assert.match(body,/업체 공급가/);assert.match(body,/800,000원/);assert.match(body,/아래 표는 부가세 별도/);
  let prevented=false;f.policy.listeners.cancel({preventDefault(){prevented=true;}});
  assert.equal(prevented,true);assert.equal(f.policy.open,false);assert.equal(f.opener.focused,true);
});

test('음료 원가표는 적용 제품·공개 출처·확인일과 묶음 단가의 반올림 기준을 표시한다',()=>{
  const f=ui(),r=report();
  r.policy.foodCostReferences=[
    {key:'soju',label:'소주',product:'참이슬 후레쉬 360ml',unitLabel:'1병',referenceSale:4000,unitCost:1450,sourceLabel:'한국소비자원 · GS25',sourceUrl:'https://example.test/prices?item=soju&date=20261120',observedAt:'2026-11-20',estimateNote:'공개된 판매가격 기준 예상 원가'},
    {key:'cola',label:'콜라',product:'코카콜라 업소용 355ml × 24캔',unitLabel:'355ml 1캔',referenceSale:3000,unitCost:966,packPrice:23180,packQuantity:24,sourceLabel:'GS SHOP',sourceUrl:'https://example.test/cola',observedAt:'2026-12-10',estimateNote:'실제 매입 영수증 확인 전 예상치'}
  ];
  f.render(r);f.action('policy');const body=f.node('revenue-cost-policy-body').innerHTML;
  assert.match(body,/음료 예상 원가·마진/);assert.match(body,/참이슬 후레쉬 360ml/);assert.match(body,/2,550원/);
  assert.match(body,/href="https:\/\/example\.test\/prices\?item=soju&amp;date=20261120"/);
  assert.match(body,/rel="noopener noreferrer"/);assert.match(body,/가격 확인 2026-11-20/);
  assert.match(body,/약 966원/);assert.match(body,/약 2,034원/);
  assert.match(body,/묶음 23,180원 ÷ 24개로 계산/);assert.match(body,/실제 매입 영수증 확인 전 예상치/);
});

test('음료 원가 근거는 HTTPS만 연결하고 누락 금액은 0원이나 마진으로 확정하지 않는다',()=>{
  const f=ui(),r=report();
  r.policy.foodCostReferences=[
    {key:'unsafe',label:'<기타 음료>',product:'<제품 & 규격>',referenceSale:null,unitCost:null,sourceLabel:'<출처>',sourceUrl:'javascript:alert(1)',estimateNote:'<예상치>'},
    {key:'http',label:'확인 중',sourceLabel:'미확인 출처',sourceUrl:'http://example.test/prices'}
  ];
  f.render(r);f.action('policy');const body=f.node('revenue-cost-policy-body').innerHTML;
  assert.match(body,/&lt;기타 음료&gt;/);assert.match(body,/&lt;제품 &amp; 규격&gt;/);assert.match(body,/&lt;예상치&gt;/);
  assert.doesNotMatch(body,/href="(?:javascript:|http:)/);assert.doesNotMatch(body,/NaN원|undefined원/);
  assert.match(body,/data-label="예상 원가"><strong class="rcomp-reference-value">확인 필요/);
  assert.match(body,/data-label="예상 마진"><strong class="rcomp-reference-value">확인 필요/);
});

test('별도 주차권 매출은 예약 구성 합계를 바꾸지 않고 미확인 원가를 구분한다',()=>{
  const f=ui();f.render(report({parking:{sale:364000,cost:null,profit:null,knownCost:110000,knownProfit:70000,unknownCostCount:2,orderCount:15}}));
  assert.match(f.panel.innerHTML,/서비스 구성 합계<\/span><strong>1,000,000원/);
  assert.match(f.panel.innerHTML,/별도 판매 주차권/);assert.match(f.panel.innerHTML,/위 예약금액 합계와 별도/);
  assert.match(f.panel.innerHTML,/주차권 매출<\/dt><dd>364,000원/);
  assert.match(f.panel.innerHTML,/예상 원가<\/dt><dd>확인 필요/);assert.match(f.panel.innerHTML,/예상 순이익<\/dt><dd>확인 필요/);
  assert.match(f.panel.innerHTML,/원가 확인 필요 2건/);assert.match(f.panel.innerHTML,/원가 110,000원 · 순이익 70,000원/);
});

test('항목 변경·닫기·기간 변경 후 늦은 상세 응답을 무시하고 오류를 재시도한다',async()=>{
  const pending=[],f=ui(path=>new Promise((resolve,reject)=>pending.push({path,resolve,reject})));
  f.render(report());f.open({category:'food'});f.open({component:'cleaning'});
  pending[1].resolve(report({items:[]}));await tick();const latest=f.node('revenue-composition-detail-list').innerHTML;
  pending[0].resolve(report());await tick();assert.equal(f.node('revenue-composition-detail-list').innerHTML,latest);
  f.open({component:'food_other'});pending[2].reject(Error('구성 조회 오류'));await tick();
  assert.equal(f.node('revenue-composition-retry').hidden,false);assert.equal(f.node('revenue-composition-detail-status').textContent,'구성 조회 오류');
  f.node('revenue-composition-retry').listeners.click();pending[3].resolve(report());await tick();assert.equal(f.node('revenue-composition-retry').hidden,true);
  f.open({category:'food'});f.render(report(),{...scope,space:'megaspot-gundae-2'});
  assert.equal(f.detail.open,false);pending[4].resolve(report());await tick();assert.equal(f.detail.open,false);
  f.open({category:'food'});f.reset('새 기간을 조회하고 있습니다.');pending[5].resolve(report());await tick();
  assert.equal(f.detail.open,false);assert.match(f.panel.innerHTML,/새 기간을 조회/);assert.equal(f.open({category:'food'}),false);
});

test('상세 페이지를 넘겨도 선택 항목 전체 합계가 유지되고 페이지가 줄면 보정한다',async()=>{
  const calls=[];let shrink=false;
  const f=ui(async path=>{calls.push(path);const page=Number(new URL(path,'https://local.test').searchParams.get('page'));return report({page,detailCount:shrink?1:51,items:page===2?[]:report().items});});
  f.render(report());f.open({component:'food_other'});await tick();
  const total=f.node('revenue-composition-detail-total').textContent;
  assert.equal(f.node('revenue-composition-pagination').hidden,false);
  f.node('revenue-composition-next').listeners.click();await tick();
  assert.equal(f.node('revenue-composition-detail-total').textContent,total);assert.equal(f.node('revenue-composition-page').textContent,'2 / 2');
  shrink=true;f.node('revenue-composition-retry').listeners.click();await tick();await tick();
  assert.equal(new URL(calls.at(-1),'https://local.test').searchParams.get('page'),'1');
  assert.equal(f.node('revenue-composition-pagination').hidden,true);
  assert.equal(f.open({component:'invalid'}),false);
});
