/* 매출 분류표 (2026-12-17)
   매출 화면의 모든 표(예약 기준 매출 구성 · 원가·이익 · 수납 내역 분석 · 서비스별 내역 · 매출 분류 창)가
   같은 항목 이름과 같은 분류 규칙을 쓰도록 한곳에 모았습니다. 서버(functions/api)와 관리자 화면이 함께 읽습니다.
   항목 id는 이미 저장된 분류(revenue_payment_metadata.components)와 같으므로 바꾸지 않습니다. 이름만 여기서 고칩니다. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MEGASPOT_REVENUE_TAXONOMY=factory();})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 var has=function(object,key){return Object.prototype.hasOwnProperty.call(object,key);};

 // 수납 내역 분석의 큰 묶음
 var groups={rental:'공간대관',food:'식음료',parking:'주차',addons:'부가서비스',unclassified:'구성 미분류'};

 // 세부 항목: [이름, 큰 묶음]
 var items={
  rental:['공간 대관료','rental'],
  people:['추가 인원','rental'],
  catering:['출장뷔페','food'],
  reception:['케이터링','food'],
  cocktail:['출장 칵테일','food'],
  food_other:['기타 식음료','food'],
  parking:['주차','parking'],
  cleaning:['청소지원','addons'],
  manager:['현장 매니저·스태프','addons'],
  table_setup:['테이블 세팅','addons'],
  banner:['현수막','addons'],
  xbanner:['X배너','addons'],
  disposable:['일회용 세트','addons'],
  other:['기타 항목','addons'],
  unclassified:['구성 미분류','unclassified']
 };

 // 예약금액 기준 매출 구성 패널은 부가서비스 가운데 자주 쓰는 네 가지를 따로 보여 줍니다.
 // 나머지 부가서비스(X배너·일회용 세트·기타 항목)는 '기타 부가서비스'로 묶습니다.
 var contractCategories={rental:'공간대관',food:'식음료',parking:'주차',cleaning:'청소지원',banner:'현수막',
  table_setup:'테이블 세팅',manager:'현장 매니저·스태프',addons:'기타 부가서비스',unclassified:'구성 미분류'};

 // 견적·계약 줄 이름으로 항목을 찾습니다. 위에서부터 먼저 맞는 규칙을 씁니다.
 // 식음료를 먼저 보므로 '출장뷔페 현장 매니저'처럼 둘 다 들어간 이름은 식음료로 잡힙니다.
 var rules=[
  [/공간·옵션 협의 금액/,'unclassified'],
  [/뷔페/,'catering'],
  [/칵테일/,'cocktail'],
  [/케이터링|리셉션|실속 [ABC]/,'reception'],
  [/얼음|소주|생맥주|맥주|주류|음료|콜라|사이다|스프라이트|식음료|바베큐|바비큐|다과|도시락|샌드위치|핑거푸드|cola|sprite/i,'food_other'],
  [/주차|(?:당일|시간)권.*(?:차량|대)|차량\s*\d+\s*대/,'parking'],
  [/X\s*배너|엑스배너/i,'xbanner'],
  [/현수막|배너/,'banner'],
  [/테이블.*(?:세팅|셋팅)|(?:세팅|셋팅).*테이블/,'table_setup'],
  [/청소|뒷정리/,'cleaning'],
  [/매니저|스태프|스탭|현장.*인력|현장.*직원/,'manager'],
  [/일회용|1회용|소모품/,'disposable'],
  [/인원|인당/,'people'],
  [/공간|대관|이용권|시간 요금|패키지/,'rental']
 ];
 // row: {id|kind, label}. 이름으로도 찾지 못하면 unknown(기본 'unclassified')을 돌려줍니다.
 function identify(row,unknown){
  row=row||{};
  var explicit=String(row.id||row.kind||'');
  if(has(items,explicit)&&explicit!=='other')return explicit;
  var label=String(row.label||'');
  for(var i=0;i<rules.length;i++)if(rules[i][0].test(label))return rules[i][1];
  return unknown||'unclassified';
 }
 function itemLabel(id){return has(items,id)?items[id][0]:'';}
 function itemGroup(id){return has(items,id)?items[id][1]:'unclassified';}
 function groupLabel(id){return has(groups,id)?groups[id]:has(contractCategories,id)?contractCategories[id]:'';}
 // [[id,이름,큰 묶음], ...] — 선택 상자·표에 쓰는 순서
 function itemList(){return Object.keys(items).map(function(id){return [id,items[id][0],items[id][1]];});}

 return {groups:groups,items:items,contractCategories:contractCategories,identify:identify,
  itemLabel:itemLabel,itemGroup:itemGroup,groupLabel:groupLabel,itemList:itemList};
});
