import {refundAmountSql} from './_payapp_refund_history.js';

const money=value=>!['number','string'].includes(typeof value)||(typeof value==='string'&&!value.trim())||!Number.isSafeInteger(Number(value))||Number(value)<0?null:Number(value);
const issue=(code,message)=>({code,message});
function allocate(amount,weights) {
  const sum=weights.reduce((n,value)=>n+value,0);
  if(!sum)return weights.map(()=>0);
  const parts=weights.map((value,index)=>{const raw=BigInt(amount)*BigInt(value);return {index,value:Number(raw/BigInt(sum)),rest:raw%BigInt(sum)};});
  let remainder=amount-parts.reduce((n,part)=>n+part.value,0);
  for(const part of [...parts].sort((a,b)=>a.rest===b.rest?a.index-b.index:a.rest>b.rest?-1:1)){
    if(remainder--<=0)break;parts[part.index].value++;
  }
  return parts.map(part=>part.value);
}
function recordedCost(row) {
  const completed=row.status==='applied'||!!row.applied_at||row.status==='resolved';
  if(row.cost!=null) {
    const cost=money(row.cost);
    if(cost!=null&&completed)return {cost,basis:'저장된 실제 주차 등록 원가',reasons:[]};
    return {cost:null,basis:'주차 원가 확인 필요',reasons:[issue('parking_actual_cost_unknown','저장 원가와 실제 등록 완료 여부를 확인해야 합니다.')]};
  }
  // A resolved record can mean manual registration, departure before registration,
  // or another operational outcome. Its status alone does not establish a cost.
  const allocated=row.status==='applied'||!!row.applied_at||row.status==='processing'&&row.session_id!=null;
  if(allocated&&['daily','24h'].includes(row.ticket))
    return {cost:20000,basis:'등록 주차권의 승인 원가 · 당일권/24시간권 20,000원',reasons:[]};
  const hours=money(row.hours),free=money(row.free_hours),paid=money(row.paid_hours);
  if(allocated&&['1h','2h','3h'].includes(row.ticket)&&hours===Number(row.ticket[0])&&[0,1].includes(free)&&paid===hours-free)
    return {cost:paid*3000,basis:'저장된 무료·유료 시간 배정 · 유료 1시간당 3,000원',reasons:[]};
  return {cost:null,basis:'주차 원가 확인 필요',reasons:[issue('parking_registration_unknown','실제 등록 원가 또는 무료 1시간 사용 배정을 확인해야 합니다.')]};
}

// Parking ticket payments are separate from confirmed space/food contracts.
// Query canonical vehicle orders once; the receipt ledger is never added again.
export async function revenueParkingSummary(env,{from,to,space=''}) {
  const args=[from,to],where=["o.status IN ('paid','refunded')",'o.test=0',"COALESCE(o.booking_code,'')=''",
    `EXISTS (SELECT 1 FROM parking_orders selected WHERE COALESCE(selected.payment_oid,selected.oid)=o.oid AND selected.visit_date BETWEEN ? AND ?)`];
  // The checkout has no room association. The existing receipt report deliberately
  // puts parking products in the shared branch even if an inquiry is attached.
  if(space&&space!=='unassigned')where.push('0=1');
  // Fetch every sibling vehicle in a selected payment before allocating a refund.
  // This also keeps partial-month reports consistent when legacy vehicle dates differ.
  const {results}=await env.DB.prepare(`SELECT p.oid,p.payment_oid,p.vehicle_price,p.visit_date,p.ticket,p.hours,p.status,
      p.session_id,p.free_hours,p.paid_hours,p.cost,p.applied_at,
      o.oid AS payment_id,o.price AS payment_price,o.status AS payment_status,
      ${refundAmountSql('o')} AS payment_refunded
    FROM parking_orders p JOIN orders o ON o.oid=COALESCE(p.payment_oid,p.oid)
    WHERE ${where.join(' AND ')} ORDER BY o.oid,p.created_at,p.oid`).bind(...args).all();
  const payments=new Map();
  for(const row of results||[]){if(!payments.has(row.payment_id))payments.set(row.payment_id,[]);payments.get(row.payment_id).push(row);}
  const items=[];
  for(const vehicles of payments.values()) {
    const payment=vehicles[0],gross=money(payment.payment_price);
    if(gross==null)continue;
    const weights=vehicles.map(row=>money(row.vehicle_price)??gross),sales=allocate(gross,weights);
    const refund=Math.min(gross,money(payment.payment_refunded)??0),refunds=allocate(refund,sales);
    for(const [index,row] of vehicles.entries()) {
      if(row.visit_date<from||row.visit_date>to)continue;
      const cost=recordedCost(row),sale=sales[index]-refunds[index];
      items.push({oid:row.oid,payment_id:row.payment_id,date:row.visit_date,
        branch:'unassigned',ticket:row.ticket,status:row.status,
        originalSale:sales[index],refunded:refunds[index],sale,cost:cost.cost,profit:cost.cost==null?null:sale-cost.cost,
        complete:cost.cost!=null,basis:cost.basis,refundBasis:refund&&vehicles.length>1?'통합 결제 환불액을 차량별 저장 금액 비율로 배분':'원 결제 환불 내역',
        reasons:cost.reasons});
    }
  }
  let sale=0,knownSale=0,knownCost=0,knownProfit=0,unknownCostCount=0;
  for(const item of items){sale+=item.sale;if(item.cost==null)unknownCostCount++;else {knownSale+=item.sale;knownCost+=item.cost;knownProfit+=item.profit;}}
  return {scope:{from,to,space},basis:'standalone-parking-use-date',sale,cost:unknownCostCount?null:knownCost,
    profit:unknownCostCount?null:sale-knownCost,knownSale,knownCost,knownProfit,unknownCostCount,orderCount:items.length,
    paymentCount:new Set(items.map(item=>item.payment_id)).size,items};
}
