// Contract sales come from saved snapshots. Current supplier prices may estimate
// costs, but are never used to rebuild a historical selling price.
import {isBuffetAddonKey} from './_revenue_composition.js';

const labels={catering:'출장뷔페',reception:'테이블·박스 케이터링',cocktail:'출장 칵테일'};
const valueCourses=new Set(['cf-value-10000','cf-value-15000','cf-value-20000']);
const money=value=>!['number','string'].includes(typeof value)||(typeof value==='string'&&!value.trim())||!Number.isSafeInteger(Number(value))||Number(value)<0?null:Number(value);
const issue=(code,message)=>({code,message});
const validSnapshot=snapshot=>!!snapshot&&!snapshot.removed&&snapshot.status!=='cancelled';
const line=(kind,label,sale)=>({kind,label,sale,cost:null,profit:null,basis:'현재 운영 마진 모형 · 부가세 포함',quantity:null,reasons:[]});
const gross=amount=>amount+Math.round(amount/10);
const icePassThrough=(snapshot,policy)=>{
  const rule=policy?.foodExtraRules?.['ice.'+snapshot?.ice]||policy?.foodExtraRules?.ice;
  return !!rule&&rule.unitCost==null&&money(rule.unitMargin)===0;
};

function taxSale(kind,snapshot) {
  const total=money(snapshot?.total),vat=money(snapshot?.vat);
  let supply=money(kind==='cocktail'?snapshot?.subtotal:snapshot?.supply);
  if(kind==='cocktail'&&supply==null&&money(snapshot?.price)!=null&&money(snapshot?.bartender_fee)!=null)supply=Number(snapshot.price)+Number(snapshot.bartender_fee);
  if(!snapshot||total==null||supply==null||vat==null||supply+vat!==total||vat!==Math.round(supply/10)||
    (kind!=='catering'&&snapshot.vat_excluded!==true&&snapshot.vat_excluded!==1))return null;
  return {total,supply,vat};
}

// Largest remainders preserve every won for discounts and VAT allocation.
function allocate(amount,weights) {
  if(amount==null)return weights.map(()=>null);
  const sum=weights.reduce((total,value)=>total+value,0);
  if(!sum)return amount===0?weights.map(()=>0):null;
  const parts=weights.map((weight,index)=>{const raw=BigInt(amount)*BigInt(weight);return {index,value:Number(raw/BigInt(sum)),remainder:raw%BigInt(sum)};});
  let rest=amount-parts.reduce((total,part)=>total+part.value,0);
  for(const part of [...parts].sort((a,b)=>a.remainder===b.remainder?a.index-b.index:a.remainder>b.remainder?-1:1)){if(!rest--)break;parts[part.index].value++;}
  return parts.map(part=>part.value);
}

function legacyLine(kind,sale,snapshot,policy) {
  const out=line(kind,labels[kind]||kind,sale),tax=taxSale(kind,snapshot);
  if(!validSnapshot(snapshot))out.reasons.push(issue('service_snapshot_missing','이 계약에 포함된 유효한 저장 서비스 구성이 필요합니다.'));
  if(!tax)out.reasons.push(issue('service_tax_unknown','저장된 서비스 판매가·공급가액·부가세 기준을 확인해야 합니다.'));
  let costEx=null;
  if(kind==='catering') {
    out.quantity=money(snapshot?.bill_people);const fee=money(snapshot?.fee);
    if(!out.quantity)out.reasons.push(issue('billed_people_unknown','출장뷔페의 저장된 계산 인원을 확인해야 합니다.'));
    if(fee==null||tax&&fee>tax.supply)out.reasons.push(issue('buffet_setup_unknown','저장된 출장·세팅비를 확인해야 합니다.'));
    if(snapshot?.bbq||Number(snapshot?.beer)>0||Number(snapshot?.soju)>0||Number(snapshot?.canned_beer)>0)out.reasons.push(issue('buffet_options_cost_unknown','바베큐·주류의 별도 원가 기준을 확인해야 합니다.'));
    if(snapshot?.ice&&!icePassThrough(snapshot,policy))out.reasons.push(issue('buffet_ice_cost_unknown','식용 얼음과 바스켓의 별도 원가 기준을 확인해야 합니다.'));
    if(snapshot?.bbq&&Object.values(snapshot.bbq_extras||{}).some(value=>Number(value)>0))out.reasons.push(issue('buffet_bbq_extras_cost_unknown','바베큐 추가 신청 품목의 별도 원가 기준을 확인해야 합니다.'));
    if(tax&&out.quantity&&fee!=null)costEx=tax.supply-out.quantity*10000-Math.min(fee,100000);
  }else if(kind==='reception') {
    out.quantity=money(snapshot?.people);const food=money(snapshot?.food),fee=money(snapshot?.fee);
    if(!out.quantity)out.reasons.push(issue('service_people_unknown','케이터링의 저장된 식사 인원을 확인해야 합니다.'));
    if(tax&&(food==null||fee==null||food+fee!==tax.supply))out.reasons.push(issue('reception_composition_unknown','음식과 배송·세팅비의 저장 금액을 확인해야 합니다.'));
    if(tax&&out.quantity&&food!=null&&fee!=null)costEx=tax.supply-(valueCourses.has(snapshot.course)?Math.round(food*0.3):out.quantity*5000);
  }else {
    out.quantity=money(snapshot?.cups);const pkg=policy?.cocktailTable?.find(row=>row.cups===out.quantity);
    if(!pkg)out.reasons.push(issue('cocktail_package_unknown','현재 공급가가 있는 저장 칵테일 패키지를 확인해야 합니다.'));
    if(money(snapshot?.bartender_fee)==null)out.reasons.push(issue('bartender_fee_unknown','저장된 바텐더 출장·제조비를 확인해야 합니다.'));
    if(pkg)costEx=money(pkg.vendor_supply);
    out.basis='현재 칵테일 공급가 · 바텐더 원가 0원 · 부가세 포함';
  }
  if(costEx!=null&&(!Number.isSafeInteger(costEx)||costEx<0))out.reasons.push(issue('model_cost_invalid','저장 판매가와 현재 마진 기준이 맞지 않아 예상원가를 확정할 수 없습니다.'));
  if(sale==null)out.reasons.push(issue('service_sale_unknown','계약에 포함된 서비스 판매금액을 확인해야 합니다.'));
  if(!out.reasons.length&&costEx!=null){out.cost=gross(costEx);out.profit=sale-out.cost;}
  return out;
}

function quantityFor(row,snapshot) {
  let value,savedQuantity;
  if(typeof row.qty==='number')savedQuantity=money(row.qty);
  else if(typeof row.qty==='string') {
    const match=row.qty.match(/^(\d+)(?:병|캔|통|세트|개|봉)$/);
    if(match)savedQuantity=money(match[1]);
  }
  if(row.key==='beer'||row.key==='soju'||row.key==='canned_beer') {
    value=money(snapshot[row.key]);
    if(value===0&&row.amount>0)return null;
  }
  else if(row.key==='bbq'||row.key==='ice')value=1;
  else if(row.key.startsWith('bbqExtra.'))value=money(snapshot.bbq_extras?.[row.key.slice(9)]);
  if(value&&savedQuantity!=null&&savedQuantity!==value)return null;
  if(!value)value=savedQuantity;
  if(!value&&money(row.unitPrice)>0&&row.amount%Number(row.unitPrice)===0)value=row.amount/Number(row.unitPrice);
  if(!value||!Number.isSafeInteger(value))return null;
  const unit=money(row.unitPrice);
  if(unit!=null&&unit*value!==row.amount)return null;
  return value;
}

function supplierId(row,snapshot) {
  if(row.key==='bbq')return snapshot.bbq?'bbq.'+snapshot.bbq:null;
  if(row.key==='ice')return snapshot.ice?'ice.'+snapshot.ice:null;
  if(row.key==='canned_beer')return 'cannedBeer';
  return row.key;
}

function extraCost(row,snapshot,policy,referenceVatBasis='excluded',referenceGrossAmount=null) {
  const id=supplierId(row,snapshot),quantity=quantityFor(row,snapshot),rule=policy?.foodExtraRules?.[id]||policy?.foodExtraRules?.[row.key];
  if(!quantity)return {quantity:null,reason:issue('food_extra_quantity_unknown','저장된 추가 식음료 수량을 확인해야 합니다.')};
  if(rule) {
    const included=rule.vatBasis!=='excluded';
    if(rule.vatBasis!=null&&!['included','excluded'].includes(rule.vatBasis))return {quantity,reason:issue('food_extra_tax_unknown','추가 식음료 원가 기준의 부가세 포함 여부를 확인해야 합니다.')};
    const referenceEx=referenceVatBasis==='excluded'?row.amount:Math.round(row.amount/1.1);
    if(!included&&money(rule.unitCost)==null&&referenceVatBasis==='included'&&gross(referenceEx)!==row.amount)return {quantity,reason:issue('food_extra_tax_unknown','저장된 추가 식음료 판매가의 부가세 기준을 확인해야 합니다.')};
    const reference=included?(money(referenceGrossAmount)??(referenceVatBasis==='included'?row.amount:gross(row.amount))):referenceEx;
    let cost=null;
    if(rule.packPrice!=null||rule.packQuantity!=null) {
      const price=money(rule.packPrice),count=money(rule.packQuantity);
      if(price==null||!count)return {quantity,reason:issue('food_extra_pack_unknown','음료 묶음 가격과 포함 수량을 확인해야 합니다.')};
      // Round once after multiplying by the reservation quantity, not once per
      // can. This retains the published pack ratio for arbitrary quantities.
      const numerator=BigInt(price)*BigInt(quantity),denominator=BigInt(count);
      cost=Number((numerator*2n+denominator)/(denominator*2n));
    }
    else if(money(rule.unitCost)!=null)cost=Number(rule.unitCost)*quantity;
    else if(money(rule.unitMargin)!=null)cost=reference-Number(rule.unitMargin)*quantity;
    else if(Number.isFinite(rule.marginRate)&&rule.marginRate>=0&&rule.marginRate<=1)cost=reference-Math.round(reference*rule.marginRate);
    if(!Number.isSafeInteger(cost)||cost<0)return {quantity,reason:issue('model_cost_invalid','저장 판매금액과 추가 식음료 원가·마진 기준을 확인해야 합니다.')};
    return included?{quantity,costGross:cost,basis:rule.basis||'확인된 추가 식음료 원가·마진 기준 · 부가세 포함'}:{quantity,costEx:cost,basis:rule.basis||'확인된 추가 식음료 원가·마진 기준 · 부가세 별도 원가에 부가세 반영'};
  }
  const configured=policy?.foodPricing?.catering?.rows?.find(item=>item.id===id),vendor=money(configured?.vendor_supply);
  if(vendor==null)return {quantity,reason:issue('food_extra_cost_unknown','이 추가 식음료의 원가 또는 마진 기준을 확인해야 합니다.')};
  const costEx=vendor*quantity;
  if(!Number.isSafeInteger(costEx))return {quantity,reason:issue('model_cost_invalid','추가 식음료 원가 금액을 확인해야 합니다.')};
  return {quantity,costEx,basis:'현재 추가 식음료 공급원가 · 부가세 포함 예상치'};
}

function itemizedCatering(sale,snapshot,policy,tax) {
  const rows=snapshot.lines;
  if(!Array.isArray(rows)||!rows.length)return null;
  const keys=new Set();
  const valid=rows.every(row=>row&&typeof row.key==='string'&&/^(?:course|delivery|bbq|beer|soju|canned_beer|ice|bbqExtra\.[a-zA-Z0-9_-]+|custom\.\d+)$/.test(row.key)&&
    !keys.has(row.key)&&keys.add(row.key)&&money(row.amount)!=null);
  const mismatch=()=>{const out=legacyLine('catering',sale,snapshot,policy);out.cost=out.profit=null;out.reasons.push(issue('service_composition_unknown','저장된 식음료 항목 합계와 공급가액·선택 내역을 확인해야 합니다.'));return [out];};
  if(!valid||rows.reduce((sum,row)=>sum+Number(row.amount),0)!==tax.supply)return mismatch();
  const expected=[snapshot.bbq&&'bbq',Number(snapshot.beer)>0&&'beer',Number(snapshot.soju)>0&&'soju',Number(snapshot.canned_beer)>0&&'canned_beer',snapshot.ice&&'ice',
    ...Object.entries(snapshot.bbq_extras||{}).filter(([,quantity])=>Number(quantity)>0).map(([id])=>'bbqExtra.'+id)].filter(Boolean);
  if(expected.some(key=>!keys.has(key)))return mismatch();
  const base=rows.filter(row=>row.key==='course'||row.key==='delivery'),extras=rows.filter(row=>row.key!=='course'&&row.key!=='delivery');
  const parts=base.length?[{base:true,amount:base.reduce((sum,row)=>sum+Number(row.amount),0)},...extras]:extras;
  const sales=allocate(sale,parts.map(row=>row.amount));
  if(!parts.length||!sales)return mismatch();
  const references=allocate(tax.total,parts.map(row=>row.amount));
  const costs=[];
  const output=parts.map((part,index)=>{
    const buffetIce=part.key==='ice'&&icePassThrough(snapshot,policy);
    const kind=part.base||buffetIce||isBuffetAddonKey(part.key)?'catering':'food_other';
    const out=line(kind,part.base?labels.catering:buffetIce?'출장뷔페 식용 얼음 · '+String(part.label||'얼음'):String(part.label||'기타 식음료'),sales[index]);
    out.basis='저장된 식음료 세부 금액 비례 배분 · 부가세 포함';
    if(sale==null)out.reasons.push(issue('service_sale_unknown','계약에 포함된 서비스 판매금액을 확인해야 합니다.'));
    if(part.base) {
      out.quantity=money(snapshot.bill_people);const fee=money(snapshot.fee),delivery=base.find(row=>row.key==='delivery');
      if(!keys.has('course')||!out.quantity)out.reasons.push(issue('billed_people_unknown','출장뷔페의 저장된 계산 인원을 확인해야 합니다.'));
      if(fee==null||fee!==(delivery?.amount??0))out.reasons.push(issue('buffet_setup_unknown','저장된 출장·세팅비를 확인해야 합니다.'));
      const costEx=part.amount-(out.quantity||0)*10000-Math.min(fee??0,100000);
      if(!Number.isSafeInteger(costEx)||costEx<0)out.reasons.push(issue('model_cost_invalid','저장 판매가와 현재 마진 기준이 맞지 않아 예상원가를 확정할 수 없습니다.'));
      costs.push(out.reasons.length?{}:{costEx});
      out.basis='저장된 뷔페·출장비 금액에서 계산 인원당 10,000원과 출장·세팅비 최대 100,000원 마진 차감 · 부가세 포함';
    }else {
      const cost=extraCost(part,snapshot,policy,'excluded',references[index]);costs.push(cost);out.quantity=cost.quantity;
      if(cost.reason)out.reasons.push(cost.reason);else out.basis=cost.basis;
    }
    return out;
  });
  const exIndices=costs.flatMap((cost,index)=>money(cost.costEx)!=null?[index]:[]),exSum=exIndices.reduce((sum,index)=>sum+costs[index].costEx,0);
  const grossCosts=allocate(gross(exSum),exIndices.map(index=>costs[index].costEx));
  for(const [offset,index]of exIndices.entries())costs[index].costGross=grossCosts[offset];
  for(const [index,out]of output.entries())if(!out.reasons.length&&money(costs[index].costGross)!=null){out.cost=costs[index].costGross;out.profit=out.sale-out.cost;}
  return output;
}

export function calculateFoodCostLines(kind,sale,snapshot,policy={}) {
  sale=money(sale);
  const tax=taxSale(kind,snapshot);
  if(kind==='catering'&&validSnapshot(snapshot)&&tax&&Array.isArray(snapshot.lines)&&snapshot.lines.length)return itemizedCatering(sale,snapshot,policy,tax);
  return [legacyLine(kind,sale,snapshot,policy)];
}

// Manual quote extras are already VAT-inclusive, unlike catering.lines amounts.
// Keep the original reference amount when the actual contract sale was discounted.
export function calculateFoodExtraCostLine(sale,row,policy={}) {
  sale=money(sale);
  const out=line('food_other',String(row?.label||'기타 식음료'),sale),reference=money(row?.amount);
  if(sale==null)out.reasons.push(issue('service_sale_unknown','계약에 포함된 추가 식음료 판매금액을 확인해야 합니다.'));
  if(reference==null)out.reasons.push(issue('food_extra_sale_unknown','저장된 추가 식음료 판매금액을 확인해야 합니다.'));
  if(out.reasons.length)return out;
  const cost=extraCost({...row,amount:reference},{},policy,row.vatBasis||'included');out.quantity=cost.quantity;
  if(cost.reason){out.reasons.push(cost.reason);return out;}
  out.cost=cost.costGross??gross(cost.costEx);out.profit=sale-out.cost;out.basis=cost.basis;
  return out;
}
