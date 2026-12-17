import {discountedQuoteCore} from './_revenue_composition.js';
import {PRODUCTS} from './_catalog.js';
import {DEFAULT_SPACE,err,isDate,json,kstToday} from './_lib.js';
import S from '../../assets/js/settlement.js';
import T from '../../assets/js/revenue-taxonomy.js';   // 매출 항목 이름·분류 규칙 (모든 매출 표 공통 · 2026-12-17)
import {refundAmountSql} from './_payapp_refund_history.js';
import {legacyPaymentSourceSql} from './_settlement.js';
import {bookingAmountSql,inquiryAmountSql} from './_amounts.js';
import {revenueBookingReport,revenueBranches} from './_revenue_bookings.js';
import {revenueBookingExcludedSql,revenueBookingIncludedSql,revenueInquiryIncludedSql} from './_revenue_exclusions.js';
import {revenueChecks} from './_revenue_checks.js';   // 매출 점검 (2026-12-17)
import {multidayOf,splitByDays} from './_multiday.js';   // 연속 대관 매출을 기간 날짜별로 나눔 (2026-12-16)

const verificationIds = PRODUCTS.items.filter(p=>p.kind==='verification').map(p=>p.id);
const spaces = [...revenueBranches,'unassigned'];
const branchBindings=revenueBranches.map(()=>'?').join(',');
const pageSize = 50;
const operational = `(b.space_id='food-only' OR NOT (b.status='cancelled' AND EXISTS (
  SELECT 1 FROM inquiries archived WHERE archived.ref=b.inquiry_ref AND archived.status='삭제됨')))`;
const categories = T.groups;
const components = T.items;
const channels = {spacecloud:'스페이스클라우드 온라인',payapp:'페이앱 온라인',toss_terminal:'토스 단말기 현장결제',
  bank_corporate:'법인계좌',bank_personal:'개인계좌',unknown:'채널 미분류'};
const totals = ()=>({count:0,received:0,refunded:0,net:0});
function add(target,kind,amount) {
  target.count++;
  target[kind==='refund'?'refunded':'received']+=amount;
  target.net=target.received-target.refunded;
}
function safe(value,fallback={}) { try { return JSON.parse(value)||fallback; } catch { return fallback; } }
const positive = n=>Number.isSafeInteger(Number(n))&&Number(n)>0?Number(n):0;

// Effective revisions and refund caps are shared with the classification editor.
// Reservation test exclusions apply only when constructing a revenue report.
function movementCtes(operationalBookingSql=operational,report=false) {
  const bookingIncluded=report?revenueBookingIncludedSql():'1=1';
  const inquiryDate="COALESCE(NULLIF(i.event_date,''),NULLIF(json_extract(i.data,'$.date'),''))";
  const inquiryIncluded=report?revenueInquiryIncludedSql({date:inquiryDate}):'1=1';
  const orderInquiryIncluded=report?revenueInquiryIncludedSql({date:`COALESCE(NULLIF(o.event_date,''),${inquiryDate})`}):'1=1';
  return `online AS (
    SELECT o.oid,o.title,o.price,${refundAmountSql('o')} AS refund_total,
      COALESCE(o.paid_at,o.created_at) AS paid_at,o.paid_at IS NULL AS estimated_receipt,
      COALESCE((
        SELECT l.created_at FROM event_log l WHERE l.ref=o.oid AND
          (l.kind='order.refunded' OR (l.kind='order.updated' AND
            json_extract(CASE WHEN json_valid(l.detail) THEN l.detail END,'$.status')='refunded'))
        ORDER BY l.id DESC LIMIT 1
      ),o.updated_at,o.paid_at,o.created_at) AS legacy_refund_at,
      COALESCE(b.date,o.event_date,i.event_date) AS event_date,
      CASE WHEN o.product_id LIKE 'parking-%' THEN NULL ELSE
        COALESCE(b.space_id,i.space_id,CASE WHEN o.product_id LIKE 'pass-%' THEN '${DEFAULT_SPACE}' END) END AS space_id,
      b.booking_code,o.inquiry_ref
    FROM orders o LEFT JOIN bookings b ON b.booking_code=o.booking_code
    LEFT JOIN inquiries i ON i.ref=COALESCE(b.inquiry_ref,o.inquiry_ref)
    WHERE o.test=0 AND o.status IN ('paid','refunded') AND o.price>0
      AND o.product_id NOT IN (${verificationIds.map(()=>'?').join(',')})
      AND (${operationalBookingSql}) AND ${bookingIncluded}
      AND (b.booking_code IS NOT NULL OR ${orderInquiryIncluded})
      AND (b.booking_code IS NOT NULL OR i.space_id='food-only' OR i.status IS NOT ?)
  ),refund_rows AS (
    SELECT r.mul_no,r.oid,r.amount,r.created_at,
      (SELECT e.provider_at FROM payapp_refund_events e WHERE e.oid=r.oid AND e.effective_amount>0
        AND r.mul_no=CASE e.event_type WHEN 'full' THEN 'full-'||e.original_no WHEN 'partial' THEN e.refund_no END
        ORDER BY e.id LIMIT 1) AS provider_at,
      SUM(r.amount) OVER (PARTITION BY r.oid ORDER BY r.created_at,r.mul_no)-r.amount AS previous
    FROM payapp_refunds r JOIN online o ON o.oid=r.oid
  ),manual AS (
    SELECT booking_code,kind,amount,created_at,'entry:'||id AS id,request_id='legacy-confirmation' AS estimated,note
    FROM booking_payment_current WHERE state='active'
    UNION ALL
    SELECT booking_code,'receipt',amount,created_at,'legacy:'||booking_code,1,'' FROM (${legacyPaymentSourceSql()})
  ),movements AS (
    SELECT m.id,b.booking_code AS ref,b.booking_code,'이용료 수납·환불' AS title,b.space_id,b.date AS event_date,
      m.created_at AS occurred_at,'manual' AS source,m.kind,m.amount,m.estimated,m.note,NULL AS provider_at
    FROM manual m JOIN bookings b ON b.booking_code=m.booking_code
    WHERE (${operationalBookingSql}) AND ${bookingIncluded}
    UNION ALL
    SELECT m.id,i.ref,NULL,'미확정 문의 이용료 수납·환불',i.space_id,
      COALESCE(NULLIF(i.event_date,''),NULLIF(json_extract(i.data,'$.date'),''),date(m.created_at,'+9 hours')) AS event_date,
      m.created_at,'manual',m.kind,m.amount,m.estimated,m.note,NULL
    FROM manual m JOIN inquiries i ON m.booking_code='inquiry:'||i.ref
    WHERE (i.status<>'삭제됨' OR i.space_id='food-only') AND ${inquiryIncluded}
    UNION ALL
    SELECT 'paid:'||oid,oid,booking_code,title,space_id,event_date,paid_at,'online','receipt',price,estimated_receipt,'',NULL FROM online
    UNION ALL
    SELECT 'refund:'||r.mul_no,o.oid,o.booking_code,o.title,o.space_id,o.event_date,r.created_at,
      'online','refund',MIN(r.amount,o.refund_total-r.previous),0,'',r.provider_at
    FROM refund_rows r JOIN online o ON o.oid=r.oid WHERE r.previous<o.refund_total
    UNION ALL
    SELECT 'legacy-refund:'||oid,oid,booking_code,title,space_id,event_date,legacy_refund_at,'online','refund',
      refund_total-COALESCE((SELECT SUM(r.amount) FROM payapp_refunds r WHERE r.oid=o.oid),0),1,'',NULL FROM online o
  )`;
}
export async function revenueMovement(env,movementId) {
  const row=await env.DB.prepare(`WITH ${movementCtes()}
    SELECT id AS movement_id,amount,kind,source,booking_code,ref FROM movements WHERE id=? AND amount>0`)
    .bind(...verificationIds,'삭제됨',movementId).first();
  return row||null;
}

// Largest remainders keep every allocation in whole won and preserve the movement total exactly.
function allocate(amount,rows) {
  const merged=new Map();
  for(const row of rows) {
    const id=Object.hasOwn(components,row.id)?row.id:'unclassified',weight=positive(row.amount);
    if(weight)merged.set(id,(merged.get(id)||0)+weight);
  }
  if(!merged.size)return [{id:'unclassified',amount}];
  const sum=[...merged.values()].reduce((a,b)=>a+b,0),denominator=BigInt(sum);
  const result=[...merged].map(([id,weight],index)=>{
    const value=BigInt(amount)*BigInt(weight);
    return {id,amount:Number(value/denominator),remainder:value%denominator,index};
  });
  const rest=amount-result.reduce((n,row)=>n+row.amount,0);
  const ordered=[...result].sort((a,b)=>a.remainder===b.remainder?a.index-b.index:a.remainder>b.remainder?-1:1);
  for(let i=0;i<rest;i++)ordered[i].amount++;
  return result.filter(row=>row.amount>0).map(({id,amount})=>({id,amount}));
}
// 주문 상품 id(pass-·parking-·addon-)와 저장된 항목 id를 먼저 보고, 그 밖에는 공통 분류표의 이름 규칙을 씁니다.
function componentId(row) {
  const raw=String(row.id||row.kind||row.key||'');
  if(Object.hasOwn(components,raw))return raw;
  if(raw.startsWith('pass-'))return 'rental';
  if(raw.startsWith('parking-'))return 'parking';
  if(raw.startsWith('addon-')&&Object.hasOwn(components,raw.slice(6)))return raw.slice(6);
  return T.identify({label:row.label});
}
function savedRows(rows) {
  return (Array.isArray(rows)?rows:[]).filter(row=>row&&positive(row.amount)).map(row=>({id:componentId(row),amount:positive(row.amount)}));
}
// 연속 대관 견적(2026-12-16): 운영 요금·기본료·야간 보관료는 공간 대관료, 단독 점유·인원은 인원 가산, 청소·추가 항목은 이름으로 나눕니다
function multidayWeights(r) {
  const rows=[{id:'rental',amount:positive(r.operating)+positive(r.baseFee)+positive(r.storage)},{id:'people',amount:positive(r.peopleFee)},
    {id:'cleaning',amount:positive(r.cleaning)},...(Array.isArray(r.extras)?r.extras:[]).map(x=>({id:componentId({label:x&&x.label}),amount:positive(x&&x.amount)}))]
    .filter(row=>row.amount>0);
  const sum=rows.reduce((n,row)=>n+row.amount,0),total=positive(r.total);
  if(!rows.length||!total)return [];
  if(total>sum)rows.push({id:'unclassified',amount:total-sum});
  return total<sum?allocate(total,rows):rows;   // 할인은 구성 비율대로 나눕니다
}
function quoteWeights(quote) {
  if(quote.multiday&&typeof quote.multiday==='object')return multidayWeights(quote.multiday);
  const lines=savedRows(quote.lines),extras=savedRows(quote.extras);
  if(!lines.length&&!extras.length)return [];
  const base=lines.reduce((n,row)=>n+row.amount,0),subtotal=positive(quote.subtotal);
  const discount=positive(quote.discount);
  if(discount>0) {
    const net=discountedQuoteCore(Array.isArray(quote.lines)?quote.lines:[],discount);
    if(!net||quote.subtotal!=null&&subtotal!==base)return [{id:'unclassified',amount:positive(quote.total)}];
    const scoped=net.map((amount,index)=>({id:componentId(quote.lines[index]),amount}));
    const sum=[...scoped,...extras].reduce((n,row)=>n+row.amount,0);
    return sum===positive(quote.total)?[...scoped,...extras].filter(row=>row.amount>0):[{id:'unclassified',amount:positive(quote.total)}];
  }
  if(subtotal>base)lines.push({id:'unclassified',amount:subtotal-base});
  const rows=[...lines,...extras];
  const sum=rows.reduce((n,row)=>n+row.amount,0),total=positive(quote.total);
  if(total>sum)rows.push({id:'unclassified',amount:total-sum});
  // Negative extras are discounts; apply their effect to the known composition proportionally.
  return total&&total<sum?allocate(total,rows):rows;
}
function defaultWeights(row) {
  if(row.source==='online') {
    // Batch lines describe vehicles and ticket durations, not distinct revenue services.
    if(String(row.product_id||'').startsWith('parking-'))
      return {rows:[{id:'parking',amount:row.order_price||row.amount}],basis:'주문 구성'};
    // 결제 링크의 '기타 이용료'(line id other)는 무엇을 받은 돈인지 알 수 없으므로 구성 미분류로 둡니다.
    // 관리자가 [분류]에서 '기타 항목'을 직접 고른 경우만 부가서비스 › 기타 항목으로 셉니다 (2026-12-17).
    const order=safe(row.order_data),lines=savedRows(order.lines).map(line=>line.id==='other'?{...line,id:'unclassified'}:line);
    if(lines.length) {
      const sum=lines.reduce((n,line)=>n+line.amount,0);
      if(row.order_price>sum)lines.push({id:'unclassified',amount:row.order_price-sum});
      return {rows:lines,basis:'주문 구성'};
    }
    const id=componentId({id:row.product_id});
    return {rows:[{id,amount:row.order_price||row.amount}],basis:id==='unclassified'?'구성 미분류':'주문 구성'};
  }
  const quote=safe(row.quote_data),weights=quoteWeights(quote);
  if(weights.length)return {rows:weights,basis:'견적 비례 배분'};
  const inquiry=safe(row.inquiry_data),contract=positive(row.booking_amount),food=[];
  for(const id of ['catering','reception','cocktail']) {
    const amount=positive(inquiry['included_'+id+'_amount']);
    if(amount)food.push({id,amount});
  }
  const foodSum=food.reduce((n,part)=>n+part.amount,0);
  if(contract&&foodSum&&foodSum<=contract) {
    if(contract>foodSum)food.push({id:'unclassified',amount:contract-foodSum});
    return {rows:food,basis:'저장 구성 비례 배분'};
  }
  return {rows:[{id:'unclassified',amount:row.amount}],basis:'구성 미분류'};
}
function merchantAccount(row,env) {
  if(!row.payapp_order)return '';
  if(!row.merchant_userid)return '블랭크';
  if(env.PAYAPP_JIYU_USERID&&row.merchant_userid===env.PAYAPP_JIYU_USERID)return '지유공간개발';
  if(env.PAYAPP_USERID&&row.merchant_userid===env.PAYAPP_USERID)return '블랭크';
  return '계정 미확인';
}
function classify(row,env) {
  const own=row.metadata_id!=null,inherit=row.inherited_id!=null;
  const fields=S.manualPaymentParts(row.note),manualAccount=S.manualPaymentAccounts[fields.account];
  // 현장 카드는 현장 토스 단말기로 받습니다 (운영자 안내, 2026-12-17). 그 밖에는 확인된 기록만 씁니다.
  const inferredChannel=manualAccount?.channel||(fields.method==='현장 카드'?'toss_terminal':
    fields.method==='페이앱'||row.source==='online'&&(row.payapp_order||/^PayApp:/i.test(row.pay_method||'')||safe(row.order_data).provider==='payapp')?'payapp':'unknown');
  const channel=own?row.metadata_channel:inherit?row.inherited_channel:inferredChannel;
  const account=own?row.metadata_account:inherit?row.inherited_account:channel==='payapp'?merchantAccount(row,env):manualAccount?.label||'';
  const raw=own&&row.metadata_components!=null?row.metadata_components:inherit?row.inherited_components:null;
  const custom=safe(raw,[]),hasCustom=Array.isArray(custom)&&custom.length>0;
  const expected=own&&row.metadata_components!=null?row.amount:
    row.source==='online'&&row.kind==='refund'?row.order_price:row.amount;
  const stale=hasCustom&&custom.reduce((n,part)=>n+positive(part.amount),0)!==expected;
  const selected=hasCustom&&!stale?{rows:custom,basis:'직접 분류'}:defaultWeights(row);
  const parts=allocate(row.amount,selected.rows).map(part=>({...part,label:components[part.id][0],category:components[part.id][1]}));
  const {id,space_id,note,provider_at,actual_processing_day,order_data,product_id,order_price,inquiry_data,quote_data,booking_amount,payapp_order,
    merchant_userid,pay_method,metadata_id,metadata_channel,metadata_account,metadata_components,
    inherited_id,inherited_channel,inherited_account,inherited_components,...publicRow}=row;
  return {...publicRow,movement_id:id,metadata_version:row.metadata_version||0,
    channel:Object.hasOwn(channels,channel)?channel:'unknown',account:account||'',method:fields.method||(inferredChannel==='payapp'?'페이앱':''),allocation_basis:stale?'구성 재확인 필요':selected.basis,
    classification_stale:stale,
    original_amount:row.amount,all_components:parts,components:parts};
}
function classifyMovements(rows,env) {
  const result=rows.map(row=>classify(row,env)),groups=new Map();
  for(let i=0;i<rows.length;i++) {
    if(rows[i].source!=='online')continue;
    if(!groups.has(rows[i].ref))groups.set(rows[i].ref,[]);
    groups.get(rows[i].ref).push(i);
  }
  for(const indices of groups.values()) {
    const receipt=indices.find(index=>rows[index].kind==='receipt');
    if(receipt==null)continue;
    const remaining=new Map(result[receipt].components.map(part=>[part.id,part.amount]));
    const refunds=indices.filter(index=>rows[index].kind==='refund').sort((a,b)=>
      rows[a].occurred_at.localeCompare(rows[b].occurred_at)||rows[a].id.localeCompare(rows[b].id));
    for(const index of refunds) {
      const row=rows[index],item=result[index];
      // Each refund takes from the remaining original composition. Repeated rounding cannot
      // refund a component twice, and a full refund clears every component exactly.
      const ownComponents=row.metadata_id!=null&&row.metadata_components!=null&&!item.classification_stale;
      if(!ownComponents) {
        const weights=[...remaining].map(([id,amount])=>({id,amount}));
        item.components=allocate(item.amount,weights).map(part=>({...part,label:components[part.id][0],category:components[part.id][1]}));
        item.all_components=item.components;
      }
      for(const part of item.components)remaining.set(part.id,Math.max(0,(remaining.get(part.id)||0)-part.amount));
    }
  }
  return result;
}
function definitions(map) { return Object.fromEntries(Object.entries(map).map(([id,label])=>[id,{id,label,...totals()}])); }
function monthList(from,to) {
  const result=new Map(),date=new Date(from.slice(0,7)+'-01T00:00:00Z'),last=to.slice(0,7);
  while(date.toISOString().slice(0,7)<=last) {
    const month=date.toISOString().slice(0,7);
    result.set(month,{month,...totals(),branches:Object.fromEntries(spaces.map(id=>[id,totals()]))});
    date.setUTCMonth(date.getUTCMonth()+1);
  }
  return result;
}

// 매출 점검: 테스트 예약이라 집계에서 뺀 예약 (기록은 그대로)
async function excludedBookings(env,{from,to,space}) {
  const where=['b.date BETWEEN ? AND ?',revenueBookingExcludedSql('b')],args=[from,to];
  if(space==='unassigned'){where.push(`(b.space_id IS NULL OR b.space_id NOT IN (${branchBindings}))`);args.push(...revenueBranches);}
  else if(space){where.push('b.space_id=?');args.push(space);}
  const {results}=await env.DB.prepare(`SELECT b.booking_code,b.customer_name,b.date AS event_date,b.space_id,b.status
    FROM bookings b WHERE ${where.join(' AND ')} ORDER BY b.date,b.booking_code LIMIT 200`).bind(...args).all();
  return results||[];
}
// 매출 점검: 예약번호 없이 잡힌 수납이 어느 문의에서 왔는지, 그 문의가 이미 확정 예약이 됐는지 찾습니다.
async function inquiryLinks(env,items) {
  const online=[...new Set(items.filter(item=>!item.booking_code&&item.source==='online').map(item=>item.ref))];
  const manual=[...new Set(items.filter(item=>!item.booking_code&&item.source==='manual').map(item=>item.ref))];
  const byOrder=new Map(),byInquiry=new Map();
  for(let i=0;i<online.length;i+=90) {
    const part=online.slice(i,i+90);
    const {results}=await env.DB.prepare(`SELECT oid,inquiry_ref FROM orders WHERE inquiry_ref IS NOT NULL AND oid IN (${part.map(()=>'?').join(',')})`).bind(...part).all();
    for(const row of results||[])byOrder.set(row.oid,row.inquiry_ref);
  }
  const refs=[...new Set([...byOrder.values(),...manual])];
  for(let i=0;i<refs.length;i+=90) {
    const part=refs.slice(i,i+90);
    const {results}=await env.DB.prepare(`SELECT inquiry_ref,booking_code FROM bookings WHERE status IN ('confirmed','completed')
      AND inquiry_ref IN (${part.map(()=>'?').join(',')}) ORDER BY id`).bind(...part).all();
    for(const row of results||[])if(!byInquiry.has(row.inquiry_ref))byInquiry.set(row.inquiry_ref,row.booking_code);
  }
  const links=new Map();
  for(const item of items) {
    if(item.booking_code)continue;
    const ref=item.source==='online'?byOrder.get(item.ref):item.ref;
    if(ref)links.set(item.movement_id,{inquiry_ref:ref,booking_code:byInquiry.get(ref)||''});
  }
  return links;
}
// 매출 점검: 이용일이 없어 이용일 기준 합계에 들어가지 못한 거래 (기록일이 기간 안인 것)
async function undatedMovements(env,{from,to,space,operationalBookingSql,archivedStatus}) {
  const {results}=await env.DB.prepare(`WITH ${movementCtes(operationalBookingSql,true)}
    SELECT id AS movement_id,ref,booking_code,title,kind,amount,source,date(occurred_at,'+9 hours') AS day,
      CASE WHEN space_id IN (${branchBindings}) THEN space_id ELSE 'unassigned' END AS branch
    FROM movements WHERE amount>0 AND COALESCE(event_date,'')='' AND date(occurred_at,'+9 hours') BETWEEN ? AND ?
    ORDER BY occurred_at DESC,id DESC LIMIT 500`).bind(...verificationIds,archivedStatus,...revenueBranches,from,to).all();
  return (results||[]).filter(row=>!space||row.branch===space)
    .map(row=>({...row,booking_code:row.booking_code||'',ref:row.source==='online'?row.ref:''}));
}

export async function revenueAdmin({env,url,method,operationalBookingSql=operational,archivedStatus='삭제됨'}) {
  if(method!=='GET')return err('지원하지 않는 요청입니다.',405);
  const q=url.searchParams,today=kstToday(),month=today.slice(0,7),[year,monthNumber]=month.split('-').map(Number);
  const from=q.get('from')??month+'-01',to=q.get('to')??new Date(Date.UTC(year,monthNumber,0)).toISOString().slice(0,10);
  const basis=q.get('basis')??'event',space=q.get('space')??'',day=q.get('day')??'',page=Number(q.get('page')??1);
  const channel=q.get('channel')||'',category=q.get('category')||'',component=q.get('component')||'',paymentMethod=q.get('method')||'';
  const exportAll=q.get('export')==='1',exportLimit=20000;
  if(!isDate(from)||!isDate(to)||from>to||Date.parse(to)-Date.parse(from)>365*864e5)
    return err('조회 기간을 확인해 주세요. 최대 366일까지 조회할 수 있습니다.');
  if(!['event','processed'].includes(basis))return err('조회 기준을 확인해 주세요.');
  if((space&&!spaces.includes(space))||(day&&(!isDate(day)||day<from||day>to))||
    !Number.isSafeInteger(page)||page<1||page>100000||(channel&&!Object.hasOwn(channels,channel))||
    (category&&!Object.hasOwn(categories,category))||(component&&!Object.hasOwn(components,component))||
    (paymentMethod&&!S.manualPaymentMethods.includes(paymentMethod)))
    return err('조회 조건을 확인해 주세요.');
  const processed=basis==='processed';
  const manualDay='substr(note,1,10)',providerDay='substr(provider_at,1,10)';
  // A provider date without a zone is in Korea time. Unusable or absent dates fall back to the ledger time.
  const sql=`WITH ${movementCtes(operationalBookingSql,true)}, movement_dates AS (
    SELECT *,date(occurred_at,'+9 hours') AS recorded_day,
      CASE
        WHEN source='manual' AND (length(note)=10 OR substr(note,11,3)=' · ')
          AND date(${manualDay},'+0 days')=${manualDay} THEN ${manualDay}
        WHEN source='online' AND kind='receipt' AND estimated=0 THEN date(occurred_at,'+9 hours')
        WHEN source='online' AND kind='refund' AND date(${providerDay},'+0 days')=${providerDay}
          THEN CASE WHEN provider_at GLOB '*Z' OR substr(provider_at,20,1) IN ('+','-')
            THEN date(provider_at,'+9 hours') ELSE ${providerDay} END
      END AS actual_processing_day
    FROM movements
  ), dated AS (
    SELECT *,COALESCE(actual_processing_day,recorded_day) AS processing_day,
      actual_processing_day IS NULL AS processing_estimated,
      ${processed?'COALESCE(actual_processing_day,recorded_day)':'event_date'} AS day
    FROM movement_dates
  )
    SELECT m.*,
      CASE WHEN m.space_id IN (${branchBindings}) THEN m.space_id ELSE 'unassigned' END AS branch,
      o.product_id,o.price AS order_price,
      json_object('lines',json_extract(o.data,'$.lines'),'provider',json_extract(o.data,'$.provider')) AS order_data,
      o.pay_method,p.oid AS payapp_order,p.merchant_userid,
      json_object('included_catering_amount',json_extract(i.data,'$.included_catering_amount'),
        'included_reception_amount',json_extract(i.data,'$.included_reception_amount'),
        'included_cocktail_amount',json_extract(i.data,'$.included_cocktail_amount')) AS inquiry_data,
      COALESCE(${bookingAmountSql()},${inquiryAmountSql()}) AS booking_amount,
      (SELECT json_object('lines',json_extract(q.data,'$.lines'),'extras',json_extract(q.data,'$.extras'),
        'subtotal',json_extract(q.data,'$.subtotal'),'discount',json_extract(q.data,'$.discount'),
        'total',COALESCE(json_extract(q.data,'$.total'),q.total),
        'multiday',CASE WHEN json_extract(q.data,'$.multiday') THEN json_extract(q.data,'$.result') END)
        FROM quotes q WHERE q.inquiry_ref=b.inquiry_ref AND
        (q.event_date=b.date OR (q.event_date IS NULL AND NOT EXISTS(SELECT 1 FROM bookings other
          WHERE other.inquiry_ref=b.inquiry_ref AND other.booking_code<>b.booking_code AND other.status<>'cancelled')))
        AND COALESCE(json_extract(q.data,'$.input.space'),b.space_id)=b.space_id ORDER BY q.id DESC LIMIT 1) AS quote_data,
      meta.movement_id AS metadata_id,meta.channel AS metadata_channel,meta.account AS metadata_account,
      meta.components AS metadata_components,meta.version AS metadata_version,
      inherited.movement_id AS inherited_id,inherited.channel AS inherited_channel,inherited.account AS inherited_account,
      inherited.components AS inherited_components
    FROM dated m
    LEFT JOIN orders o ON m.source='online' AND o.oid=m.ref
    LEFT JOIN payapp_payments p ON p.oid=o.oid
    LEFT JOIN bookings b ON b.booking_code=m.booking_code
    LEFT JOIN inquiries i ON i.ref=COALESCE(b.inquiry_ref,o.inquiry_ref,CASE WHEN m.source='manual' AND m.booking_code IS NULL THEN m.ref END)
    LEFT JOIN revenue_payment_metadata meta ON meta.movement_id=m.id
    LEFT JOIN revenue_payment_metadata inherited ON inherited.movement_id=CASE
      WHEN m.source='online' AND m.kind='refund' THEN 'paid:'||m.ref
      WHEN m.source='manual' AND m.estimated=1 AND m.id LIKE 'entry:%' THEN 'legacy:'||m.booking_code END
    WHERE m.amount>0 AND (m.day BETWEEN ? AND ? ${processed?`OR (m.source='online' AND m.ref IN (
      SELECT ref FROM dated WHERE source='online' AND amount>0 AND day BETWEEN ? AND ?))`:`OR m.booking_code IN (
      SELECT mb.booking_code FROM bookings mb JOIN inquiries mi ON mi.ref=mb.inquiry_ref
      WHERE mb.date<? AND json_valid(mi.data) AND json_extract(mi.data,'$.multiday.to')>=?)`})
    ${space?'AND branch=?':''}
    ORDER BY m.day DESC,m.occurred_at DESC,m.id DESC`;
  const args=[...verificationIds,archivedStatus,...revenueBranches,from,to];
  // A refund in this period still consumes the components of its prior receipts and refunds.
  if(processed)args.push(from,to); else args.push(from,from);   // 이용일 기준: 앞서 시작한 연속 대관도 함께 읽습니다
  if(space)args.push(space);
  const {results}=await env.DB.prepare(sql).bind(...args).all();
  const total=totals(),branches=Object.fromEntries(spaces.map(id=>[id,totals()])),daily=new Map(),monthly=monthList(from,to);
  const byCategory=definitions(categories),byChannel=definitions(channels),accounts=new Map();
  const byComponent=Object.fromEntries(Object.entries(components).map(([id,[label,category]])=>[id,{id,label,category,...totals()}]));
  const all=[];
  // 이용일 기준이면 연속 대관 예약의 수납·환불 1건을 기간 날짜별 몫으로 나눕니다. 처리일 기준은 그대로입니다.
  const multiday=new Map();
  if(!processed) {
    const codes=[...new Set((results||[]).map(row=>row.booking_code).filter(Boolean))];
    for(let i=0;i<codes.length;i+=90) {
      const part=codes.slice(i,i+90);
      const {results:rows}=await env.DB.prepare(`SELECT b.booking_code,i.data FROM bookings b JOIN inquiries i ON i.ref=b.inquiry_ref
        WHERE b.booking_code IN (${part.map(()=>'?').join(',')}) AND json_valid(i.data) AND json_type(i.data,'$.multiday')='object'`).bind(...part).all();
      for(const row of rows||[]){const md=multidayOf(safe(row.data));if(md)multiday.set(row.booking_code,md);}
    }
  }
  const pieces=item=>{
    const md=multiday.get(item.booking_code);
    if(!md)return [item];
    const dates=md.days.map(day=>day.date);
    return splitByDays(item.amount,dates).map((piece,index)=>{
      const parts=piece.amount>0?allocate(piece.amount,item.components).map(part=>({...part,label:components[part.id][0],category:components[part.id][1]})):[];
      return {...item,day:piece.date,event_date:piece.date,amount:piece.amount,components:parts,all_components:parts,
        split:{index:index+1,days:dates.length,from:md.from,to:md.to,movement_amount:item.amount}};
    }).filter(piece=>piece.amount>0);
  };
  for(const item of classifyMovements(results||[],env).flatMap(pieces)) {
    if(!item.day||item.day<from||item.day>to||(channel&&item.channel!==channel)||(paymentMethod&&item.method!==paymentMethod))continue;
    const parts=item.components.filter(part=>(!category||part.category===category)&&(!component||part.id===component));
    if(!parts.length)continue;
    item.components=parts;item.amount=parts.reduce((n,part)=>n+part.amount,0);
    const kinds=[...new Set(parts.map(part=>part.category))];item.category=kinds.length===1?kinds[0]:'mixed';
    all.push(item);
    const entry=daily.get(item.day)||{day:item.day,...totals(),branches:{}};
    if(!daily.has(item.day))daily.set(item.day,entry);
    if(!entry.branches[item.branch])entry.branches[item.branch]=totals();
    add(total,item.kind,item.amount);add(branches[item.branch],item.kind,item.amount);
    add(entry,item.kind,item.amount);add(entry.branches[item.branch],item.kind,item.amount);
    const monthEntry=monthly.get(item.day.slice(0,7));
    add(monthEntry,item.kind,item.amount);add(monthEntry.branches[item.branch],item.kind,item.amount);
    add(byChannel[item.channel],item.kind,item.amount);
    const key=JSON.stringify([item.channel,item.account]);
    if(!accounts.has(key))accounts.set(key,{channel:item.channel,account:item.account,...totals()});
    add(accounts.get(key),item.kind,item.amount);
    const categoryAmounts=new Map();
    for(const part of parts) {
      add(byComponent[part.id],item.kind,part.amount);
      categoryAmounts.set(part.category,(categoryAmounts.get(part.category)||0)+part.amount);
    }
    for(const [id,amount] of categoryAmounts)add(byCategory[id],item.kind,amount);
  }
  const withShares=rows=>rows.map(row=>({...row,share:total.received?row.received/total.received*100:0}));
  const channelRows=withShares(Object.values(byChannel)).map(row=>({...row,
    accounts:withShares([...accounts.values()].filter(account=>account.channel===row.id).map(({channel,...account})=>account))}));
  if(multiday.size)all.sort((a,b)=>a.day<b.day?1:a.day>b.day?-1:0);   // 나눈 몫도 이용일 최신 순 (같은 날은 원래 순서)
  const details=day?all.filter(item=>item.day===day):all;
  // 거래 내역 CSV 내려받기 (2026-12-17): 지금 조건의 거래를 페이지 나눔 없이 돌려줍니다. 화면에서 CSV로 만듭니다.
  if(exportAll)return json({ok:true,basis,from,to,space,items:details.slice(0,exportLimit),detailCount:details.length,
    truncated:details.length>exportLimit},200,{'cache-control':'no-store'});
  let upcoming=[];
  if(!channel&&!category&&!component&&!paymentMethod) {
    const upSql=`WITH ${movementCtes(operationalBookingSql,true)}
      SELECT b.booking_code,b.date AS day,b.space_id AS branch,b.customer_name,${bookingAmountSql()} AS amount
      FROM bookings b WHERE b.status='confirmed' AND b.date BETWEEN ? AND ? AND b.space_id IN (${branchBindings})
      AND (${operationalBookingSql}) AND ${revenueBookingIncludedSql()}
      ${space?'AND b.space_id=?':''}
      AND NOT EXISTS(SELECT 1 FROM manual m WHERE m.booking_code=b.booking_code AND m.kind='receipt' AND m.amount>0)
      AND NOT EXISTS(SELECT 1 FROM online o WHERE o.booking_code=b.booking_code OR (
        o.booking_code IS NULL AND o.inquiry_ref=b.inquiry_ref AND o.space_id=b.space_id AND
        (o.event_date=b.date OR (o.event_date IS NULL AND NOT EXISTS(SELECT 1 FROM bookings other
          WHERE other.inquiry_ref=b.inquiry_ref AND other.booking_code<>b.booking_code AND other.status<>'cancelled')))))
      AND (${bookingAmountSql()} IS NULL OR ${bookingAmountSql()}>0)
      ORDER BY b.date,b.booking_code`;
    const upArgs=[...verificationIds,archivedStatus,from>today?from:today,to,...revenueBranches];
    if(space)upArgs.push(space);
    upcoming=(await env.DB.prepare(upSql).bind(...upArgs).all()).results||[];
  }
  const {summary:bookingSummary,cohort}=await revenueBookingReport({env,from,to,space,operationalBookingSql});
  // 매출 점검은 거르기(채널·구분·항목·수단) 없이 볼 때만 만듭니다. 거른 숫자로는 빠진 기록을 판단할 수 없습니다.
  let checks=null;
  if(q.get('checks')!=='0'&&!channel&&!category&&!component&&!paymentMethod) {
    const [excluded,undated,links]=await Promise.all([
      excludedBookings(env,{from,to,space}),
      processed?[]:undatedMovements(env,{from,to,space,operationalBookingSql,archivedStatus}),
      inquiryLinks(env,all)
    ]);
    checks=revenueChecks({cohort,items:all,basis,undated,excluded,links,summary:bookingSummary,total,today});
  }
  return json({ok:true,basis,total,bookingSummary,branches,daily:[...daily.values()],monthly:[...monthly.values()],
    categories:withShares(Object.values(byCategory)),components:withShares(Object.values(byComponent)),channels:channelRows,
    items:details.slice((page-1)*pageSize,page*pageSize),detailCount:details.length,page,pageSize,upcoming,checks},200,{'cache-control':'no-store'});
}
