// Public retail references estimate consumption costs. Historical reservation
// sales stay in their saved quotes; these are neither purchase receipts nor a
// change to the customer-facing price list.
import {CATERING} from './_catalog.js';

const legacyBottledBeer={key:'bottled_beer',label:'병맥주',product:'카스 500ml 병',unitLabel:'1병',unitCost:1500,
  sourceLabel:'GS더프레시 화성기산점 공개 묶음가',sourceUrl:'https://www.daangn.com/kr/local-profile/gs%EB%8D%94%ED%94%84%EB%A0%88%EC%8B%9C-%ED%99%94%EC%84%B1%EA%B8%B0%EC%82%B0%EC%A0%90-w7kacchzhxps/',observedAt:'2026-12-10 (게시 가격 확인)',
  estimateNote:'12병 18,000원 기준 · 행사 시점 불명인 참고가격을 사용한 추정치입니다. 현재 매장가·실제 매입금액은 다를 수 있습니다.'};

const references=[
  {key:'soju',label:'소주',product:'참이슬 후레쉬 360ml 병',unitLabel:'1병',unitCost:1450,
    sourceLabel:'한국소비자원 · GS더프레시 124개 매장',sourceUrl:'https://www.data.go.kr/data/15083256/fileData.do',observedAt:'2026-11-20',
    estimateNote:'조사 매장 모두 1,450원 · 일반 제품을 가정한 예상원가이며 실제 매입금액이 아닙니다.'},
  {key:'cola',label:'콜라',product:'코카콜라 업소용 355ml 캔',unitLabel:'1캔',referenceSale:3300,unitCost:966,packPrice:23180,packQuantity:24,
    sourceLabel:'GS SHOP 온라인 · 24캔 23,180원',sourceUrl:'https://m.gsshop.com/prd/prd.gs?prdid=1046662021',observedAt:'2026-12-10',
    estimateNote:'GS더프레시 매장가가 아닌 온라인 참고가격입니다. 일반 캔 제품으로 가정하며 실제 매입금액은 아닙니다.'},
  {key:'sprite',label:'사이다',product:'칠성사이다 350ml 캔',unitLabel:'1캔',referenceSale:3300,unitCost:771,packPrice:18500,packQuantity:24,
    sourceLabel:'GS SHOP 롯데칠성 직영 · 24캔 18,500원',sourceUrl:'https://m.gsshop.com/prd/prd.gs?prdid=1036740046',observedAt:'2026-12-10',
    estimateNote:'GS더프레시 매장가가 아닌 온라인 참고가격입니다. 일반 캔 제품으로 가정하며 실제 매입금액은 아닙니다.'}
];

const gross=price=>price==null?null:price+Math.round(price/10);
export function revenueDrinkCostReferences(cateringPricing){
  const soju=cateringPricing?.rows.find(row=>row.id==='soju');
  const cannedBeer=cateringPricing?.rows.find(row=>row.id==='cannedBeer');
  const cannedCost=gross(cannedBeer?.vendor_supply);
  return [
    {...references[0],referenceSale:gross(soju?.sale_price??CATERING.soju.price)},
    {key:'canned_beer',label:'캔맥주',product:CATERING.cannedBeer.name,unitLabel:CATERING.cannedBeer.unit,
      referenceSale:gross(cannedBeer?.sale_price??CATERING.cannedBeer.price),unitCost:cannedCost,
      sourceLabel:'출장뷔페 가격표',estimateNote:cannedCost==null?'공급가 확인 필요':'등록한 공급가에 부가세를 더한 예상원가입니다.'},
    ...references.slice(1).map(row=>({...row}))
  ];
}

export function revenueFoodExtraRules(){
  return Object.fromEntries([['ice',{unitMargin:0}],...[...references,legacyBottledBeer].map(row=>[row.key,{
    ...(row.packPrice?{packPrice:row.packPrice,packQuantity:row.packQuantity}:{unitCost:row.unitCost}),
    vatBasis:'included',basis:'예상 매입원가 · '+row.product+' · '+row.sourceLabel+' · '+row.observedAt+' · '+row.estimateNote
  }])]);
}
