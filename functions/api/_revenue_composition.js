// Contract composition shares the booking cohort with the headline. Receipt
// allocations and whether a service cost is known never change these sales.
const categories={rental:'대관비',food:'식음료',parking:'주차',cleaning:'청소지원',banner:'현수막',table_setup:'테이블 세팅',manager:'현장 스태프·매니저',addons:'기타 옵션',unclassified:'구성 확인 필요'};
const definitions={
  rental:['공간 대관비','rental'],people:['인원 추가·가산','rental'],
  catering:['출장뷔페','food'],reception:['케이터링','food'],cocktail:['칵테일','food'],food_other:['기타 식음료','food'],
  parking:['주차','parking'],cleaning:['청소지원','cleaning'],manager:['현장 스태프·매니저','manager'],
  table_setup:['테이블 세팅','table_setup'],banner:['현수막','banner'],xbanner:['X배너','addons'],
  disposable:['일회용 세트','addons'],other:['기타 옵션','addons'],unclassified:['구성 확인 필요','unclassified']
};
const money=value=>!['number','string'].includes(typeof value)||(typeof value==='string'&&!value.trim())||!Number.isSafeInteger(Number(value))||Number(value)<0?null:Number(value);
const selected=value=>value===true||value===1||(value&&typeof value==='object'&&value.on!==false&&value.on!==0);
const issue=(code,message)=>({code,message});
const foodKinds=['catering','reception','cocktail'];
const compositionCodes=new Set(['contract_composition_unknown','discount_allocation_unknown','included_service_not_in_quote',
  'included_services_exceed_contract','contract_changed','service_inclusion_unknown','food_composition_unknown','booking_context_missing']);

function identify(row,extra=false) {
  const label=String(row.label||'');
  const explicit=String(row.id||row.kind||'');
  if(Object.hasOwn(definitions,explicit)&&explicit!=='other')return explicit;
  if(/공간·옵션 협의 금액/.test(label))return 'unclassified';
  if(/뷔페/.test(label))return 'catering';
  if(/칵테일/.test(label))return 'cocktail';
  if(/케이터링|리셉션|실속 [ABC]/.test(label))return 'reception';
  if(/얼음|소주|생맥주|맥주|주류|음료|콜라|사이다|스프라이트|식음료|바베큐|바비큐|다과|도시락|샌드위치|핑거푸드|cola|sprite/i.test(label))return 'food_other';
  if(/주차|(?:당일|시간)권.*(?:차량|대)|차량\s*\d+\s*대/.test(label))return 'parking';
  if(/X\s*배너|엑스배너/i.test(label))return 'xbanner';
  if(/현수막|배너/.test(label))return 'banner';
  if(/테이블.*(?:세팅|셋팅)|(?:세팅|셋팅).*테이블/.test(label))return 'table_setup';
  if(/청소|뒷정리/.test(label))return 'cleaning';
  if(/매니저|스태프|스탭|현장.*인력|현장.*직원/.test(label))return 'manager';
  if(/일회용|1회용|소모품/.test(label))return 'disposable';
  if(/인원|인당/.test(label))return 'people';
  if(/공간|대관|이용권|시간 요금|패키지/.test(label))return 'rental';
  return extra?'other':'unclassified';
}
export const contractComponentId=row=>identify(row,true);
export const isBuffetAddonKey=key=>key==='beer'||key==='bbq'||String(key||'').startsWith('bbqExtra.');
function allocate(target,weights) {
  const sum=weights.reduce((n,value)=>n+value,0);
  if(!sum)return target===0?weights.map(()=>0):null;
  const rows=weights.map((value,index)=>{const raw=BigInt(target)*BigInt(value);return {index,value:Number(raw/BigInt(sum)),rest:raw%BigInt(sum)};});
  let remaining=target-rows.reduce((n,row)=>n+row.value,0);
  for(const row of [...rows].sort((a,b)=>a.rest===b.rest?a.index-b.index:a.rest>b.rest?-1:1)){
    if(remaining--<=0)break;rows[row.index].value++;
  }
  return rows.map(row=>row.value);
}
// Apply the quote-wide discount across room charges, leaving other prices intact.
export function discountedQuoteCore(rows,discount) {
  if(rows.some(row=>money(row.amount)==null))return null;
  const prices=rows.map(row=>Number(row.amount));
  if(discount===0)return prices;
  const weights=prices.map((price,index)=>contractComponentId(rows[index])==='rental'?price:0);
  const eligible=weights.reduce((sum,price)=>sum+price,0);
  if(discount>eligible)return null;
  const allocated=allocate(eligible-discount,weights);
  return prices.map((price,index)=>price-weights[index]+allocated[index]);
}
function scopedInquiry(booking,context) {
  return context?.inquiry_date===booking.event_date&&context?.inquiry_space===booking.space_id&&context?.event_sibling_count===1;
}
function snapshotFor(kind,row,context,booking) {
  if(row[kind]&&typeof row[kind]==='object')return row[kind];
  const direct=kind==='catering'?context?.catering_data:null;
  if(direct&&(money(direct.total)===money(row.amount)||money(direct.data?.included_amount)===money(row.amount)))return {...direct.data,status:direct.status,total:direct.total};
  const value=scopedInquiry(booking,context)?context.inquiry_data?.[kind]:null;
  return value&&(money(value.total)===money(row.amount)||money(context.inquiry_data?.['included_'+kind+'_amount'])===money(row.amount))?value:null;
}
function componentsFor(row,amount,context,booking,basis,extra=false) {
  const id=identify(row,extra),label=definitions[id][0],base={id,category:definitions[id][1],label,amount,basis};
  if(id==='other'&&row.label)base.label=String(row.label);
  if(id!=='catering')return [base];
  const snapshot=snapshotFor('catering',row,context,booking),supply=money(snapshot?.supply),vat=money(snapshot?.vat),total=money(snapshot?.total);
  const lines=snapshot?.lines;
  if(!snapshot||snapshot.removed||snapshot.status==='cancelled'||supply==null||supply<=0||vat!==Math.round(supply/10)||total!==supply+vat||
    !Array.isArray(lines)||!lines.length||lines.some(line=>money(line?.amount)==null)||lines.reduce((n,line)=>n+Number(line.amount),0)!==supply)return [base];
  // Match the cost model's allocation groups, so a one-won discount cannot move
  // between buffet and other-food sales merely because one view grouped first.
  const buffet=lines.filter(line=>['course','delivery'].includes(line.key)),extras=lines.filter(line=>!['course','delivery'].includes(line.key));
  const groups=buffet.length?[{key:'buffet-base',amount:buffet.reduce((sum,line)=>sum+Number(line.amount),0)},...extras]:extras;
  const parts=groups.map(line=>{
    if(line.key==='buffet-base')return {...base,amount:0};
    if(line.key==='ice')return {...base,label:'출장뷔페 · 식용 얼음(마진 0)',amount:0};
    if(isBuffetAddonKey(line.key))
      return {...base,label:String(line.label||label),amount:0,basis:basis+' · 저장 식음료 구성 비례 배분'};
    if(line.key==='soju'||line.key==='canned_beer')
      return {id:'food_other',category:'food',label:String(line.label||definitions.food_other[0]),amount:0,basis:basis+' · 저장 식음료 구성 비례 배분'};
    return null;
  });
  if(parts.some(part=>!part))return [base];
  const allocated=allocate(amount,groups.map(line=>Number(line.amount)));
  return parts.map((part,index)=>({...part,amount:allocated[index]}));
}
function merge(rows) {
  const result=new Map();
  for(const row of rows){
    const key=JSON.stringify([row.id,row.label,row.basis]);
    if(result.has(key))result.get(key).amount+=row.amount;else result.set(key,{...row});
  }
  return [...result.values()];
}
function finish(amount,parts,issues) {
  if(amount==null)return {total:null,components:[],classifiedAmount:0,unclassifiedAmount:0,issues:[issue('contract_amount_unknown','확정 예약금액이 미정입니다.')]};
  const sum=parts.reduce((n,part)=>n+part.amount,0);
  if(parts.some(part=>money(part.amount)==null)||sum>amount){parts=[];issues.push(issue('contract_composition_mismatch','확인한 구성 금액이 계약금액과 맞지 않습니다.'));}
  const remaining=amount-parts.reduce((n,part)=>n+part.amount,0);
  if(remaining>0)parts.push({id:'unclassified',category:'unclassified',label:definitions.unclassified[0],amount:remaining,basis:'계약금액 중 세부 구성 확인 필요'});
  parts=merge(parts);
  const unclassifiedAmount=parts.filter(part=>part.category==='unclassified').reduce((n,part)=>n+part.amount,0);
  if(unclassifiedAmount&&!issues.length)issues.push(issue('contract_composition_unknown','계약금액의 일부 서비스 구성을 확인해야 합니다.'));
  return {total:amount,components:parts,classifiedAmount:amount-unclassifiedAmount,unclassifiedAmount,
    issues:[...new Map(issues.map(reason=>[reason.code,reason])).values()]};
}

export function bookingContractComposition(booking,context,profitItem={}) {
  const amount=money(booking.settlement?.amount),quote=context?.quote_data,issues=[],parts=[];
  if(amount==null)return finish(null,[],[]);
  if(quote){
    if(money(quote.total)!==amount)return finish(amount,[],[issue('contract_changed','현재 계약금액과 저장 견적금액이 다릅니다.')]);
    const core=Array.isArray(quote.lines)?quote.lines:[],extras=Array.isArray(quote.extras)?quote.extras:[];
    if(extras.some(row=>money(row.amount)==null))return finish(amount,[],[issue('contract_discount_unknown','추가·할인 항목의 적용 범위를 확인해야 합니다.')]);
    const extraSum=extras.reduce((n,row)=>n+Number(row.amount),0),coreNet=amount-extraSum;
    if(coreNet<0)return finish(amount,[],[issue('contract_composition_mismatch','서비스 금액이 계약금액보다 큽니다.')]);
    if((profitItem.reasons||[]).some(reason=>['included_service_not_in_quote','included_services_exceed_contract','service_inclusion_unknown'].includes(reason.code)))
      return finish(amount,[],[issue('service_inclusion_unknown','식음료의 계약 포함 범위를 확인해야 합니다.')]);
    const discount=money(quote.discount)??0,coreSum=core.reduce((n,row)=>n+(money(row.amount)??0),0);
    const selectedOptions=Object.entries(quote.options||{}).filter(([,value])=>selected(value));
    const unknownIncludedOption=selectedOptions.some(([key])=>!core.concat(extras).some(row=>identify(row,true)===key&&money(row.amount)!=null&&
      !(Number(row.amount)===0&&/협의 금액에 포함/.test(String(row.desc||'')))));
    const validCore=core.every(row=>money(row.amount)!=null)&&coreSum-discount===coreNet&&discount<=coreSum&&
      (quote.subtotal==null||money(quote.subtotal)===coreSum)&&!unknownIncludedOption;
    const values=validCore?discountedQuoteCore(core,discount):null;
    if(values){
      for(const [index,row] of core.entries())parts.push(...componentsFor(row,values[index],context,booking,discount>0?'저장 견적 구성 · 공간료에만 할인 적용':'저장 견적 구성'));
    }else if(coreNet>0){
      parts.push({id:'unclassified',category:'unclassified',label:definitions.unclassified[0],amount:coreNet,basis:'공간·옵션 합의 금액의 세부 구성 확인 필요'});
      issues.push(issue('contract_core_unknown','공간·옵션 금액의 세부 구성 또는 할인을 확인해야 합니다.'));
    }
    for(const row of extras)parts.push(...componentsFor(row,Number(row.amount),context,booking,'저장 견적 추가 항목',true));
    return finish(amount,parts,issues);
  }
  const ambiguous=(profitItem.reasons||[]).some(reason=>compositionCodes.has(reason.code));
  const unknownOptions=(profitItem.reasons||[]).some(reason=>reason.code==='included_option_cost_unknown');
  const saved=Array.isArray(profitItem.lines)?profitItem.lines:[];
  for(const line of saved){
    const sale=money(line.sale);if(sale==null)continue;
    // The profit model adds zero-value option reminders when no sale was split
    // out. They are not documented free services or additional bookings.
    if(sale===0&&(line.reasons||[]).some(reason=>reason.code==='included_option_cost_unknown'))continue;
    const id=identify(line,true);
    if(foodKinds.includes(id)&&!scopedInquiry(booking,context)&&!(id==='catering'&&context?.catering_data))continue;
    if(id==='rental'&&(ambiguous||unknownOptions))continue;
    if(ambiguous&&!foodKinds.includes(id))continue;
    parts.push(...componentsFor({...line,amount:sale},sale,context,booking,line.basis||'저장 계약 구성',true));
  }
  // Legacy manual options are included only when the same inquiry's current
  // contract amount matches and the extra amounts can be removed from rent.
  const data=context?.inquiry_data||{},manual=Array.isArray(data.option_extras)?data.option_extras:[];
  if(!ambiguous&&scopedInquiry(booking,context)&&money(data.total)===amount&&manual.length&&manual.every(row=>money(row.amount)!=null)){
    const missing=manual.filter(row=>!saved.some(line=>String(line.label||'')===String(row.label||'')&&money(line.sale)===money(row.amount)));
    const missingSum=missing.reduce((n,row)=>n+Number(row.amount),0),rentalParts=parts.filter(part=>part.category==='rental'),rentalSum=rentalParts.reduce((n,part)=>n+part.amount,0);
    const remainder=amount-parts.reduce((n,part)=>n+part.amount,0),deduct=Math.max(0,missingSum-remainder);
    if(deduct<=rentalSum){
      const adjusted=allocate(rentalSum-deduct,rentalParts.map(part=>part.amount));
      if(adjusted)rentalParts.forEach((part,index)=>{part.amount=adjusted[index];});
      for(const row of missing)parts.push(...componentsFor(row,Number(row.amount),context,booking,'문의에 저장된 기타 옵션',true));
    }
  }
  return finish(amount,parts,issues);
}

export function summarizeContractComposition(items) {
  const byCategory=Object.fromEntries(Object.entries(categories).map(([id,label])=>[id,{id,label,amount:0,bookingCount:0}]));
  const byComponent=Object.fromEntries(Object.entries(definitions).map(([id,[label,category]])=>[id,{id,category,label,amount:0,bookingCount:0,details:[]}]));
  let total=0,classifiedAmount=0,unclassifiedAmount=0,unpricedBookingCount=0,bookingCount=0;
  for(const item of items){
    const composition=item.composition;if(!composition)continue;
    bookingCount++;
    if(composition.total==null){unpricedBookingCount++;continue;}
    total+=composition.total;classifiedAmount+=composition.classifiedAmount;unclassifiedAmount+=composition.unclassifiedAmount;
    const seenCategories=new Set(),seenComponents=new Set(),seenDetails=new Set();
    for(const part of composition.components){
      const category=byCategory[part.category],component=byComponent[part.id];if(!category||!component)continue;
      category.amount+=part.amount;component.amount+=part.amount;
      if(!seenCategories.has(part.category)){category.bookingCount++;seenCategories.add(part.category);}
      if(!seenComponents.has(part.id)){component.bookingCount++;seenComponents.add(part.id);}
      let detail=component.details.find(row=>row.label===part.label);
      if(!detail){detail={label:part.label,amount:0,bookingCount:0};component.details.push(detail);}
      detail.amount+=part.amount;
      const key=JSON.stringify([part.id,part.label]);if(!seenDetails.has(key)){detail.bookingCount++;seenDetails.add(key);}
    }
  }
  return {total,classifiedAmount,unclassifiedAmount,bookingCount,unpricedBookingCount,categories:Object.values(byCategory),components:Object.values(byComponent)};
}
