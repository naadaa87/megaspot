import {savedCleaningEstimateQuote} from './_revenue_estimate.js';

const money=value=>!['number','string'].includes(typeof value)||(typeof value==='string'&&!value.trim())||!Number.isSafeInteger(Number(value))||Number(value)<0?null:Number(value);
const foodKinds=['catering','reception','cocktail'];
const label=value=>typeof value==='string'?value.trim():'';
const matchesEvent=(booking,context)=>context.inquiry_date===booking.event_date&&context.inquiry_space===booking.space_id&&context.event_sibling_count===1;

function unresolvedFood(context) {
  const data=context.inquiry_data||{},direct=context.catering_data;
  return foodKinds.some(kind=>{
    const snapshot=kind==='catering'&&direct?{...direct.data,status:direct.status}:data[kind];
    const included=kind==='catering'&&direct?money(direct.data?.included_amount):money(data['included_'+kind+'_amount']);
    const flag=kind==='catering'&&direct?direct.data?.include_in_booking:data[kind+'_in_quote'];
    return included>0||snapshot&&!snapshot.removed&&snapshot.status!=='cancelled'&&included!==0&&flag!==false&&flag!==0;
  });
}

// Read-only reconciliation of already saved contract components. No current
// catalogue prices, receipt proportions or other events' quotes enter this path.
export function normalizeContractSource(booking,context) {
  if(!context)return context;
  const next={...context},quote=context.quote_data,data=context.inquiry_data||{},amount=money(booking.settlement.amount);
  if(!matchesEvent(booking,context)||amount==null)return next;
  if(!quote) {
    if(!unresolvedFood(context))next.quote_data=savedCleaningEstimateQuote(booking,context)||null;
    return next;
  }
  if(quote.event_date!==booking.event_date||quote.space!==booking.space_id||money(quote.total)==null||Number(quote.total)>=amount||
    !Array.isArray(quote.lines)||!Array.isArray(quote.extras)||!Array.isArray(data.option_extras)||!data.option_extras.length)return next;
  const core=quote.lines,extras=quote.extras,manual=data.option_extras;
  if([...core,...extras].some(row=>!row||money(row.amount)==null)||manual.some(row=>!row||!label(row.label)||money(row.amount)==null))return next;
  const subtotal=core.reduce((sum,row)=>sum+Number(row.amount),0),discount=money(quote.discount)??0;
  if((quote.subtotal!=null&&money(quote.subtotal)!==subtotal)||discount>subtotal||subtotal-discount+extras.reduce((sum,row)=>sum+Number(row.amount),0)!==Number(quote.total))return next;
  if(data.option_extras_amount!=null&&money(data.option_extras_amount)!==manual.reduce((sum,row)=>sum+Number(row.amount),0))return next;
  const saved=[...core,...extras].map(row=>({label:label(row.label),amount:Number(row.amount),used:false})),missing=[];
  for(const row of manual) {
    const name=label(row.label),value=Number(row.amount),same=saved.find(item=>!item.used&&item.label===name&&item.amount===value);
    if(same){same.used=true;continue;}
    // A changed line with the same name is not proof of an additional charge.
    if(saved.some(item=>item.label===name&&item.amount!==value))return next;
    missing.push({label:name,amount:value,...(/^(?:당일권|24시간권)\s*차량\s*\d+대$/.test(name)?{kind:'parking'}:{})});
  }
  if(!missing.length||Number(quote.total)+missing.reduce((sum,row)=>sum+row.amount,0)!==amount)return next;
  next.quote_data={...quote,total:amount,extras:[...extras,...missing],source:'quote-with-saved-options'};
  return next;
}
