// 관리자 수납 장부: 이용료 수납·환불은 문의와 예약의 공통 정산 기록을 읽습니다.
// 보증금과 장부에서 따로 조정한 청구 기준·금액은 매출에 섞지 않습니다.
import { json, err, readJson, str, now, kstToday, SPACES } from './_lib.js';
import { S, preserveLegacyPayments, settlementAdmin, settlementsFor } from './_settlement.js';
import { defaultBalanceDue, shiftDay } from './_booking_payment_schedule.js';
import { refundAmountSql } from './_payapp_refund_history.js';
import { fallbackRefundAtSql, ledgerMovementCtes, ledgerSettlementNote, manualLedgerMethod, validLedgerDay } from './_ledger_movements.js';
import { refundBooking, initialDepositAmount } from './_deposit_refunds.js';

export const METHODS = { bank_corp: '계좌이체(법인)', bank_personal: '계좌이체(개인)', bank_unspecified: '계좌이체', payapp: '온라인(페이앱)', pos: '현장결제(포스기)', cash: '현금', other: '기타' };
export const KINDS = { receipt: '수납', refund: '환불', deposit_in: '보증금 입금', deposit_out: '보증금 반환', charge: '추가 청구', discount: '할인·감액' };
export const ITEMS = { rental: '이용료', food: '식음료', service: '부가서비스', extra: '추가 요금', other: '기타' };
export const PROOFS = { tax_invoice: '세금계산서', cash_receipt: '현금영수증', card: '카드 매출전표', none: '발행 안 함' };
export const STATUS = { unpaid: '미수', partial: '일부 수납', paid: '완납', over: '초과 수납', unbilled: '금액 미정' };
const BOOKING_STATUS = { confirmed: '예약 확정', completed: '이용 완료', cancelled: '취소', payment_review: '결제 확인 중', pending: '대기' };
const SHARED = ['receipt', 'refund'];
const MONEY = [...SHARED, 'deposit_in', 'deposit_out'];
const SPACE_NAMES = { ...SPACES, 'food-only': '식음료 단독' };
const CODE = /^[A-Z0-9][A-Z0-9-]{3,40}$/, REQ = /^[a-zA-Z0-9_-]{8,80}$/;
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const changed = r => (r?.meta?.changes ?? r?.changes ?? 0) > 0;   // D1·로컬 sqlite 둘 다
const validDate = validLedgerDay;
// 저장 시각(UTC 'YYYY-MM-DD HH:MM:SS') → 한국 날짜
export const kstDay = at => { const t = Date.parse(String(at || '').replace(' ', 'T') + (/Z$|[+-]\d\d:?\d\d$/.test(String(at || '')) ? '' : 'Z')); return isFinite(t) ? new Date(t + 9 * 36e5).toISOString().slice(0, 10) : ''; };
export const dday = (date, today) => Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 864e5);

async function inList(env, sql, codes, extra = []) {
  if (!codes.length) return [];
  const out = [];
  for (let i = 0; i < codes.length; i += 90) {
    const part = codes.slice(i, i + 90);
    const { results } = await env.DB.prepare(sql.replace('(?)', '(' + part.map(() => '?').join(',') + ')')).bind(...part, ...extra).all();
    out.push(...(results || []));
  }
  return out;
}

// 합계 → 청구·받은 금액·남은 금액·상태
//  장부 입력 필요(sync): 시스템에 남은 받은 금액이 장부보다 많거나, 온라인(페이앱) 결제가 장부의 온라인(페이앱) 기록보다 많을 때.
//  '옮기기 확인 완료'를 표시한 예약은 차이가 있어도 더 묻지 않습니다.
export function summarize({ base = null, sums = {}, systemNet = 0, onlineNet = 0, ledgerOnline = 0, checked = false }) {
  const s = k => Number(sums[k] || 0);
  const charge = s('charge'), discount = s('discount'), receipt = s('receipt'), refund = s('refund');
  const billed = base == null && !charge && !discount ? null : Math.max(0, (base || 0) + charge - discount);
  const received = receipt - refund, balance = billed == null ? null : billed - received;
  const status = billed == null ? 'unbilled' : balance < 0 ? 'over' : balance === 0 ? 'paid' : received > 0 ? 'partial' : 'unpaid';
  const unrecorded = Math.max(0, (systemNet || 0) - received, (onlineNet || 0) - (ledgerOnline || 0));
  return { base, charge, discount, billed, receipt, refund, received, balance, status, status_label: STATUS[status],
    deposit: { in: s('deposit_in'), out: s('deposit_out'), held: s('deposit_in') - s('deposit_out') },
    system_net: systemNet || 0, unrecorded, sync: !checked && unrecorded > 0 };
}

// 결제링크로 받은 온라인 결제 (주문에 예약번호가 붙지 않는 결제라 따로 읽습니다)
async function linkPayments(env, codes) {
  return inList(env, `SELECT l.booking_code, l.title AS link_title, o.oid, o.title, o.price, o.status, o.paid_at, o.created_at, o.pay_method, p.mul_no, ${refundAmountSql('o')} AS refunded, ${fallbackRefundAtSql('o')} AS refund_at
    FROM payment_links l JOIN orders o ON o.oid = l.order_oid LEFT JOIN payapp_payments p ON p.oid = o.oid
    WHERE l.booking_code IN (?) AND o.booking_code IS NULL AND o.test = 0 AND o.status IN ('paid','refunded') ORDER BY o.id`, codes);
}

// An imported copy may carry descriptive fields, but never its own amount/date.
const legacyCopySql = (row, move) => `${row}.booking_code=${move}.booking_code AND ${row}.source_ref=${move}.copied_ref
  AND ${row}.kind=${move}.kind AND ${row}.amount=${move}.amount`;
const officialWhere = "e.kind NOT IN ('receipt','refund')";
const legacyReviewCte = `legacy_review AS (
  SELECT e.booking_code,COUNT(*) AS count,SUM(e.amount) AS amount
  FROM ledger_entries e WHERE e.booking_code IN (SELECT value FROM json_each(?1))
    AND e.state='active' AND e.kind IN ('receipt','refund')
    AND (e.source_ref IS NULL OR NOT EXISTS(SELECT 1 FROM ledger_dated m WHERE ${legacyCopySql('e','m')}))
  GROUP BY e.booking_code)`;

// 예약번호 목록 → 장부 요약 (수납 관리 화면도 이 함수를 씁니다)
export async function ledgerSummaries(env, codes, settle = null) {
  if (!codes.length) return {};
  const [S, sums, meta, links, cash] = await Promise.all([
    settle ? Promise.resolve(settle) : settlementsFor(env, codes),
    inList(env, "SELECT booking_code, kind, SUM(amount) AS total, COUNT(*) AS n FROM ledger_entries e WHERE state='active' AND "+officialWhere+" AND booking_code IN (?) GROUP BY booking_code, kind", codes),
    inList(env, 'SELECT * FROM ledger_bookings WHERE booking_code IN (?)', codes),
    linkPayments(env, codes),
    env.DB.prepare(`WITH ${ledgerMovementCtes({scope:'booking'})}, ${legacyReviewCte}, ranked AS (
      SELECT *,COUNT(*) OVER(PARTITION BY booking_code) AS count,
        ROW_NUMBER() OVER(PARTITION BY booking_code ORDER BY kind='receipt' DESC,paid_on DESC,created_at DESC,id DESC) AS rn
      FROM ledger_dated
    ) SELECT c.value AS booking_code,r.id,r.kind,r.amount,r.paid_on,r.ledger_method,r.metadata,r.count,
      rr.count AS review_count,rr.amount AS review_amount
      FROM json_each(?1) c LEFT JOIN ranked r ON r.booking_code=c.value AND r.rn=1
      LEFT JOIN legacy_review rr ON rr.booking_code=c.value`).bind(JSON.stringify(codes)).all().then(r=>r.results||[])
  ]);
  const indexed = new Map(cash.map(r=>[r.booking_code,r]));
  const out = {};
  for (const code of codes) {
    const m=meta.find(r=>r.booking_code===code)||null, st=S[code]||{}, current=indexed.get(code)||{};
    const own={receipt:st.received||0,refund:st.refunded||0};
    let n=current.count||0;
    for(const r of sums)if(r.booking_code===code){ own[r.kind]=r.total; n+=r.n; }
    const detached=links.filter(r=>r.booking_code===code);
    const linkNet=detached.reduce((a,r)=>a+Math.max(0,r.price-(r.refunded||0)),0);
    const base=m?.base_override ?? st.amount ?? null;
    const last=current.kind==='receipt'?current:null;
    const methodNote=last?.ledger_method==='other'?safeJson(last.metadata)?.method_note||'':'';
    out[code]={
      ...summarize({base,sums:own,systemNet:st.net||0}),
      entries:n,system_received:st.received||0,base_source:m?.base_override!=null?'ledger':'booking',booking_amount:st.amount??null,
      checked_at:m?.checked_at||null,memo:m?.memo||'',
      last_receipt:last?{paid_on:last.paid_on,method:last.ledger_method,method_label:methodNote||METHODS[last.ledger_method]||'',amount:last.amount}:null,
      legacy_unverified_count:current.review_count||0,detached_link_count:detached.length,
      unrecorded:(current.review_amount||0)+linkNet,sync:!!(current.review_count||detached.length)
    };
  }
  return out;
}

function bookingRow(b, today) {
  return { target_type:'booking',code: b.booking_code, inquiry_ref: b.inquiry_ref || '', name: b.customer_name, org: b.org || '', phone: b.phone, space_id: b.space_id, space: SPACE_NAMES[b.space_id] || b.space_id,
    date: b.date, start_h: b.start_h, end_h: b.end_h, headcount: b.headcount, booking_status: b.status, booking_status_label: BOOKING_STATUS[b.status] || b.status, d: dday(b.date, today) };
}
const BOOKING_SELECT = `SELECT b.booking_code, b.space_id, b.inquiry_ref, b.customer_name, b.phone, b.date, b.start_h, b.end_h, b.headcount, b.status, b.created_at,
  CASE WHEN json_valid(i.data) THEN json_extract(i.data, '$.org') END AS org FROM bookings b LEFT JOIN inquiries i ON i.ref = b.inquiry_ref`;

// 미확정 문의의 수납일 기준 장부도 같은 원거래를 읽습니다. 이미 다른 예약에
// 연결된 문의에 아직 귀속되지 않은 PG 거래가 있으면 자동 합산하지 않고 확인 대상으로 표시합니다.
const jsonInquiry=alias=>`CASE WHEN json_valid(${alias}.data) THEN ${alias}.data END`;
const inquiryDay=alias=>`COALESCE(date(${alias}.event_date),date(json_extract(${jsonInquiry(alias)},'$.date')))`;
async function pendingLedger(env,from,to,today){
  const {results}=await env.DB.prepare(`WITH ${ledgerMovementCtes({onlyInquiries:true})}, pending_totals AS (
    SELECT booking_code,kind,amount,paid_on,ledger_method,metadata,
      COUNT(*) OVER(PARTITION BY booking_code) AS entries,
      SUM(CASE WHEN kind='receipt' THEN amount ELSE 0 END) OVER(PARTITION BY booking_code) AS received,
      SUM(CASE WHEN kind='refund' THEN amount ELSE 0 END) OVER(PARTITION BY booking_code) AS refunded,
      MAX(paid_on) OVER(PARTITION BY booking_code) AS last_activity,
      ROW_NUMBER() OVER(PARTITION BY booking_code ORDER BY kind='receipt' DESC,paid_on DESC,created_at DESC,id DESC) AS rn
    FROM ledger_dated
  ), pending_page AS (
    SELECT p.*,i.ref,i.name,i.phone,i.space_id,i.headcount,i.status,
      COALESCE(${inquiryDay('i')},'') AS event_date,
      COALESCE(${inquiryDay('i')},NULLIF(p.last_activity,''),date(i.created_at,'+9 hours')) AS sort_date,
      json_extract(${jsonInquiry('i')},'$.org') AS org,
      json_extract(${jsonInquiry('i')},'$.start_h') AS start_h,
      json_extract(${jsonInquiry('i')},'$.end_h') AS end_h,
      (EXISTS(SELECT 1 FROM inquiry_payment_owners ip WHERE ip.inquiry_ref=i.ref AND ip.booking_code IS NOT NULL)
        OR EXISTS(SELECT 1 FROM bookings b WHERE b.inquiry_ref=i.ref AND b.status<>'cancelled')) AS linked
    FROM pending_totals p JOIN inquiries i ON i.ref=substr(p.booking_code,9) WHERE p.rn=1
  )
  SELECT * FROM pending_page WHERE sort_date BETWEEN ? AND ?
  ORDER BY sort_date DESC,start_h,ref LIMIT 3001`).bind(from,to).all();
  return (results||[]).map(r=>{
    const net=r.received-r.refunded,cancelled=['취소·환불','대기 취소','삭제됨'].includes(r.status);
    const customMethod=r.ledger_method==='other'?safeJson(r.metadata)?.method_note||'':'';
    return {...summarize({sums:{receipt:r.received,refund:r.refunded},systemNet:net}),
      code:r.ref,inquiry_ref:r.ref,target_type:'inquiry',name:r.name,org:r.org||'',phone:r.phone||'',
      space_id:r.space_id,space:SPACE_NAMES[r.space_id]||r.space_id||'',
      date:r.event_date,sort_date:r.sort_date,d:r.event_date?dday(r.event_date,today):null,
      start_h:r.start_h,end_h:r.end_h,headcount:r.headcount,booking_status:cancelled?'cancelled':'pending',
      booking_status_label:r.linked?'예약 연결 확인':cancelled?'취소된 문의':'미확정 문의',
      needs_booking_link:!!r.linked,entries:r.entries,booking_amount:null,base_source:'inquiry',
      system_received:r.received,due_date:'',overdue:false,after:false,todo:true,
      last_receipt:r.kind==='receipt'?{paid_on:r.paid_on,method:r.ledger_method,
        method_label:customMethod||METHODS[r.ledger_method]||'',amount:r.amount}:null};
  });
}

// 고객별 장부 목록 (이용일 기간. 이용일이 없는 문의만 최근 수납일 기준)
export async function ledgerList(env, { from, to, today = kstToday() } = {}) {
  from = validDate(from) ? from : shiftDay(today, -365); to = validDate(to) ? to : shiftDay(today, 180);
  if (from > to) [from, to] = [to, from];
  const [{results},pending]=await Promise.all([
    env.DB.prepare(BOOKING_SELECT+' WHERE b.date BETWEEN ? AND ? ORDER BY b.date DESC,b.start_h,b.id LIMIT 3001').bind(from,to).all(),
    pendingLedger(env,from,to,today)
  ]);
  const rows=(results||[]).slice(0,3000),codes=rows.map(r=>r.booking_code);
  const [sum, sched, journey] = await Promise.all([
    ledgerSummaries(env, codes),
    inList(env, 'SELECT booking_code, due_date FROM booking_payment_schedule WHERE booking_code IN (?)', codes),
    inList(env, 'SELECT booking_code, confirmed_at FROM booking_journey_state WHERE booking_code IN (?)', codes)
  ]);
  const items = [...pending];
  for (const b of rows) {
    const l = sum[b.booking_code];
    // 취소된 예약은 돈이 오갔거나 받을 돈(취소 수수료)이 남은 것만 보여 줍니다
    if (b.status === 'cancelled' && !l.entries && !l.system_received && !(l.billed > 0)) continue;
    const due = sched.find(r => r.booking_code === b.booking_code)?.due_date || defaultBalanceDue({ ...b, confirmed_at: journey.find(r => r.booking_code === b.booking_code)?.confirmed_at || null });
    const x = { ...bookingRow(b, today), ...l, due_date: due };
    x.overdue = x.balance > 0 && (today > due || x.d < 0);   // 납부 기한이 지났거나 이용일이 지난 미수
    x.after = x.balance > 0 && x.d < 0;
    x.todo = x.sync || x.status === 'over' || (x.balance > 0 && (x.overdue || x.d <= 15)) || (x.status === 'unbilled' && x.d >= 0 && x.d <= 20 && b.status !== 'cancelled');
    items.push(x);
  }
  items.sort((a,b)=>(b.sort_date||b.date).localeCompare(a.sort_date||a.date)||(a.start_h??-1)-(b.start_h??-1));
  const truncated=items.length>3000||(results||[]).length>3000||pending.length>3000;
  if(items.length>3000)items.length=3000;
  const count=f=>items.filter(f).length,total=f=>items.filter(f).reduce((a,x)=>a+(x.balance||0),0);
  const counts={all:items.length,pending:count(x=>x.target_type==='inquiry'),todo:count(x=>x.todo),due:count(x=>x.balance>0),
    sync:count(x=>x.sync),overdue:count(x=>x.overdue),after:count(x=>x.after)};
  for(const k of Object.keys(STATUS))counts[k]=count(x=>x.target_type==='booking'&&x.status===k);
  const month = today.slice(0, 7);
  const { results: monthRows } = await env.DB.prepare(`WITH ${ledgerMovementCtes({inquiries:true})}
    SELECT kind,SUM(amount) AS total,COUNT(*) AS n FROM ledger_dated
    WHERE paid_on BETWEEN ? AND ? GROUP BY kind`).bind(month+'-01',today).all();
  const mr = monthRows || [], net = mr.reduce((a, r) => a + (r.kind === 'receipt' ? r.total : r.kind === 'refund' ? -r.total : 0), 0);
  return {today,from,to,counts,truncated,
    totals: { outstanding: total(x => x.balance > 0), overdue: total(x => x.overdue), after: total(x => x.after), unrecorded: items.filter(x => x.sync).reduce((a, x) => a + x.unrecorded, 0) },
    month: { month, net, count: mr.filter(r => r.kind === 'receipt').reduce((a, r) => a + r.n, 0) },
    items, options: options() };
}
const options = () => ({ methods: METHODS, kinds: KINDS, items: ITEMS, proofs: PROOFS, status: STATUS });

// 수납 내역 (수납일자 기준, 예약 및 미확정 문의)
export async function ledgerJournal(env, {from,to,method='',kind='',today=kstToday()}={}) {
  from=validDate(from)?from:today.slice(0,7)+'-01';
  to=validDate(to)?to:today;
  if(from>to)[from,to]=[to,from];
  const where=['paid_on BETWEEN ? AND ?'], filters=[from,to];
  if(has(METHODS,method)||method==='unknown'){where.push('ledger_method=?');filters.push(method==='unknown'?'':method);}
  if(has(KINDS,kind)){where.push('kind=?');filters.push(kind);}
  const {results}=await env.DB.prepare(`WITH ${ledgerMovementCtes({inquiries:true})}, combined AS (
    SELECT id,booking_code,kind,amount,note,created_at,updated_at,state,version,explicit_day,
      ledger_method,ref_no,editable,metadata,title,paid_on,1 AS shared
    FROM ledger_dated
    UNION ALL
    SELECT 'local:'||e.id,e.booking_code,e.kind,e.amount,e.memo,e.created_at,e.updated_at,e.state,e.version,
      e.paid_on,e.method,e.ref_no,1,json_object('item',e.item,'method_note',e.method_note,'payer',e.payer,'proof',e.proof,
        'recorded_by',e.recorded_by), '',e.paid_on,0
    FROM ledger_entries e WHERE e.state='active' AND ${officialWhere}
  ), filtered AS (
    SELECT * FROM combined WHERE ${where.join(' AND ')} ORDER BY paid_on DESC,created_at DESC,id DESC LIMIT 3001
  )
  SELECT e.*,COALESCE(b.customer_name,p.name) AS customer_name,COALESCE(b.phone,p.phone) AS phone,
    COALESCE(b.date,${inquiryDay('p')}) AS booking_date,COALESCE(b.space_id,p.space_id) AS space_id,
    b.booking_code AS actual_booking_code,COALESCE(b.inquiry_ref,p.ref) AS inquiry_ref,
    CASE WHEN p.ref IS NULL THEN 'booking' ELSE 'inquiry' END AS target_type,
    COALESCE(json_extract(${jsonInquiry('i')},'$.org'),json_extract(${jsonInquiry('p')},'$.org')) AS org
  FROM filtered e LEFT JOIN bookings b ON b.booking_code=e.booking_code LEFT JOIN inquiries i ON i.ref=b.inquiry_ref
  LEFT JOIN inquiries p ON e.booking_code LIKE 'inquiry:%' AND p.ref=substr(e.booking_code,9)
  ORDER BY e.paid_on DESC,e.created_at DESC,e.id DESC`).bind(...filters).all();
  const rows=(results||[]).slice(0,3000).map(r=>({
    ...(r.shared?sharedOut(r):entryOut({...safeJson(r.metadata),...r,id:Number(r.id.slice(6)),method:r.ledger_method,memo:r.note})),
    booking_code:r.target_type==='inquiry'?'':r.actual_booking_code||r.booking_code,
    inquiry_ref:r.inquiry_ref||'',target_type:r.target_type,
    name:r.customer_name||'',org:r.org||'',phone:r.phone||'',booking_date:r.booking_date||'',space:SPACE_NAMES[r.space_id]||r.space_id||''
  }));
  const byMethod=Object.fromEntries([...Object.keys(METHODS),''].map(key=>[key,{receipt:0,refund:0,deposit_in:0,deposit_out:0,net:0,n:0}]));
  const byKind=Object.fromEntries(Object.keys(KINDS).map(key=>[key,0]));
  for(const r of rows){
    byKind[r.kind]+=r.amount;
    if(!MONEY.includes(r.kind))continue;
    const m=byMethod[r.method]||byMethod['']; m[r.kind]+=r.amount; m.n++;
    m.net=m.receipt-m.refund;
  }
  return {from,to,method:has(METHODS,method)||method==='unknown'?method:'',kind:has(KINDS,kind)?kind:'',
    truncated:(results||[]).length>3000,entries:rows,by_method:byMethod,by_kind:byKind,
    net:byKind.receipt-byKind.refund,options:options()};
}

function entryOut(r) {
  return { id: r.id, booking_code: r.booking_code, kind: r.kind, kind_label: KINDS[r.kind] || r.kind, item: r.item, item_label: ITEMS[r.item] || '',
    amount: r.amount, method: r.method, method_note: r.method_note, method_label: r.method === 'other' ? (r.method_note ? '기타 · ' + r.method_note : '기타') : METHODS[r.method] || '',
    paid_on: r.paid_on, payer: r.payer, proof: r.proof, proof_label: PROOFS[r.proof] || '', ref_no: r.ref_no, source_ref: r.source_ref || '', memo: r.memo,
    recorded_by: r.recorded_by, state: r.state, void_reason: r.void_reason, version: r.version, created_at: r.created_at, updated_at: r.updated_at };
}

function sharedOut(r) {
  const meta={...safeJson(r.metadata)}, {memo}=S.manualPaymentParts(r.note);
  const method=r.ledger_method||'';
  return {...entryOut({
    id:r.id,booking_code:r.booking_code,kind:r.kind,amount:r.amount,method,
    method_note:method==='other'?meta.method_note||'':'',
    paid_on:r.paid_on,memo:memo||r.title||'',item:meta.item||'',payer:meta.payer||'',proof:meta.proof||'',
    ref_no:r.ref_no||meta.ref_no||'',recorded_by:meta.recorded_by||'',state:r.state,version:r.version,
    created_at:r.created_at,updated_at:r.updated_at,source_ref:'',void_reason:r.void_reason||''
  }),shared:true,editable:!!Number(r.editable),date_estimated:!r.explicit_day};
}

function legacyOut(r) {
  return {...entryOut(r),shared:false,editable:!SHARED.includes(r.kind)&&r.state==='active',
    legacy_unverified:SHARED.includes(r.kind)};
}

async function detachedReferences(env,code){
  const links=await linkPayments(env,[code]);
  return links.flatMap(o=>[
    {source:'link:'+o.oid,group:'예약 미연결 결제링크',kind:'receipt',amount:o.price,date:kstDay(o.paid_at||o.created_at),
      method:'payapp',ref_no:o.mul_no||o.oid,label:o.title||o.link_title||'결제링크',note:'주문번호 '+o.oid,needs_review:true},
    ...(o.refunded>0?[{source:'link-refund:'+o.oid,group:'예약 미연결 결제링크',kind:'refund',amount:o.refunded,date:kstDay(o.refund_at),
      method:'payapp',ref_no:o.mul_no||o.oid,label:(o.title||o.link_title||'결제링크')+' 취소',note:'주문번호 '+o.oid,needs_review:true}]:[])
  ]);
}

const canonicalDetail=`SELECT m.*,(SELECT reason FROM booking_payment_revisions WHERE id=m.version AND action='void') AS void_reason
  FROM ledger_dated m`.replaceAll('\`','`');

function officialHistory(row){
  const entry=(kind,amount,note)=>{
    const fields=S.manualPaymentParts(note);
    return {kind,amount,paid_on:fields.date,method:manualLedgerMethod(fields),memo:fields.memo};
  };
  return {id:'revision:'+row.id,entry_id:'entry:'+row.entry_id,action:row.action==='correct'?'edit':'void',
    before:entry(row.before_kind,row.before_amount,row.before_note),after:entry(row.kind,row.amount,row.note),
    reason:row.reason,recorded_by:'',at:row.created_at};
}

// 예약 1건 장부
export async function ledgerDetail(env, code, today = kstToday()) {
  const b = await env.DB.prepare(BOOKING_SELECT + ' WHERE b.booking_code = ?').bind(code).first();
  if (!b) return null;
  const settle = (await settlementsFor(env, [code]))[code] || {};
  const [sum, entries, cash, revisions, officialRevisions, meta, refs, sched, journey, deposit, others] = await Promise.all([
    ledgerSummaries(env, [code], { [code]: settle }),
    env.DB.prepare('SELECT * FROM ledger_entries WHERE booking_code = ? ORDER BY paid_on DESC, id DESC').bind(code).all().then(r=>r.results||[]),
    env.DB.prepare(`WITH ${ledgerMovementCtes({scope:'booking',includeVoid:true})} ${canonicalDetail}
      ORDER BY m.paid_on DESC,m.created_at DESC,m.id DESC`).bind(JSON.stringify([code])).all().then(r=>r.results||[]),
    env.DB.prepare('SELECT * FROM ledger_revisions WHERE booking_code = ? ORDER BY id DESC LIMIT 200').bind(code).all().then(r=>r.results||[]),
    env.DB.prepare(`SELECT r.*,COALESCE(p.kind,e.kind) AS before_kind,COALESCE(p.amount,e.amount) AS before_amount,
      COALESCE(p.note,e.note) AS before_note FROM booking_payment_revisions r
      JOIN booking_payment_entries e ON e.id=r.entry_id LEFT JOIN booking_payment_revisions p ON p.id=r.previous_version
      WHERE r.booking_code=? ORDER BY r.id DESC LIMIT 200`).bind(code).all().then(r=>r.results||[]),
    env.DB.prepare('SELECT * FROM ledger_bookings WHERE booking_code = ?').bind(code).first(),
    detachedReferences(env,code),
    env.DB.prepare('SELECT due_date FROM booking_payment_schedule WHERE booking_code = ?').bind(code).first(),
    env.DB.prepare('SELECT confirmed_at FROM booking_journey_state WHERE booking_code = ?').bind(code).first(),
    refundBooking(env, code).catch(() => null),
    env.DB.prepare(BOOKING_SELECT + " WHERE REPLACE(REPLACE(b.phone, '-', ''), ' ', '') = ? AND b.booking_code <> ? ORDER BY b.date DESC LIMIT 12").bind(String(b.phone || '').replace(/[^\d]/g, ''), code).all().then(r => r.results || [])
  ]);
  const copyKey = e=>JSON.stringify([e.source_ref||e.copied_ref,e.kind,e.amount]);
  const moneyBySource=new Map(cash.map(r=>[copyKey(r),r]));
  const copies=new Map(entries.filter(r=>r.state==='active' && r.source_ref && moneyBySource.has(copyKey(r)))
    .map(r=>[copyKey(r),r]));
  const merged=[...cash.map(r=>sharedOut({...r,metadata:r.metadata||JSON.stringify(copies.get(copyKey(r))||null)})),
    ...entries.filter(r=>!r.source_ref||!moneyBySource.has(copyKey(r))).map(legacyOut)]
    .sort((a,b)=>String(b.paid_on).localeCompare(String(a.paid_on))||String(b.created_at).localeCompare(String(a.created_at)));
  const otherSum = await ledgerSummaries(env, others.map(o => o.booking_code));
  const due = sched?.due_date || defaultBalanceDue({ ...b, confirmed_at: journey?.confirmed_at || null });
  const l = sum[code];
  return {
    booking: { ...bookingRow(b, today), due_date: due, overdue: l.balance > 0 && (today > due || dday(b.date, today) < 0) },
    ledger: l, meta: meta ? { base_override: meta.base_override, base_reason: meta.base_reason, checked_at: meta.checked_at, memo: meta.memo, updated_at: meta.updated_at } : null,
    entries:merged,settlement_revision:settle.revision,
    history:[...revisions.map(r=>({id:r.id,entry_id:r.entry_id,action:r.action,reason:r.reason,before:safeJson(r.before),after:safeJson(r.after),
      recorded_by:r.recorded_by,at:r.created_at})),...officialRevisions.map(officialHistory)].sort((a,b)=>b.at.localeCompare(a.at)).slice(0,200),
    system:{amount:settle.amount??null,received:settle.received||0,refunded:settle.refunded||0,net:settle.net||0,
      legacy_pending:!!settle.legacy_pending,references:refs},
    deposit: deposit ? { amount: deposit.deposit_amount ?? initialDepositAmount(deposit), state: deposit.state || '', method: deposit.deposit_method || '' } : null,
    others: others.map(o => ({ ...bookingRow(o, today), billed: otherSum[o.booking_code]?.billed ?? null, received: otherSum[o.booking_code]?.received ?? 0, balance: otherSum[o.booking_code]?.balance ?? null, status: otherSum[o.booking_code]?.status, status_label: otherSum[o.booking_code]?.status_label })),
    options: options(), today
  };
}
const safeJson = s => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

// 입력값 확인 (새 기록·수정 공통)
function clean(d,today,{allowMissingDate=false,allowUnknown=false}={}) {
  const kind = has(KINDS, d.kind) ? d.kind : '';
  if (!kind) return { error: '종류(수납·환불·보증금·추가 청구·할인)를 골라 주세요.' };
  const amount = Number(d.amount);
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1e9) return { error: '금액을 원 단위 숫자로 적어 주세요.' };
  const paid_on = String(d.paid_on || '');
  if (!(allowMissingDate && !paid_on) && (!validDate(paid_on) || paid_on < '2020-01-01')) return { error: (MONEY.includes(kind) ? '수납일자' : '청구일') + '를 확인해 주세요.' };
  if (paid_on > today) return { error: '오늘 이후 날짜로는 적을 수 없습니다. 실제로 받은(돌려준) 날짜를 적어 주세요.' };
  const money = MONEY.includes(kind);
  const method = money ? (has(METHODS, d.method) ? d.method : '') : '';
  if (money && !method && !(allowUnknown && !d.method)) return { error: '수납방법을 골라 주세요.' };
  const method_note = method === 'other' ? str(d.method_note, 40) : '';
  if (method === 'other' && !method_note) return { error: "'기타' 수납방법은 내용을 직접 적어 주세요. 예: 상품권, 상계 처리" };
  const memo = str(d.memo, 300);
  if (!money && !memo) return { error: (kind === 'charge' ? '추가 청구' : '할인·감액') + ' 사유를 메모에 적어 주세요.' };
  return { value: { kind, amount, paid_on, method, method_note,
    item: money && kind.startsWith('deposit') ? 'deposit' : has(ITEMS, d.item) ? d.item : (kind === 'charge' ? 'extra' : 'rental'),
    payer: money ? str(d.payer, 60) : '', proof: money && has(PROOFS, d.proof) ? d.proof : '', ref_no: money ? str(d.ref_no, 80) : '',
    memo, recorded_by: str(d.recorded_by, 30) } };
}
const FIELDS = ['kind', 'item', 'amount', 'method', 'method_note', 'paid_on', 'payer', 'proof', 'ref_no', 'memo'];
const pick = e => Object.fromEntries(FIELDS.concat(['source_ref', 'state', 'void_reason']).map(k => [k, e[k] ?? null]));

// 바꾼 뒤에도 환불이 받은 돈을, 보증금 반환이 받은 보증금을 넘지 않는지
async function guardTotals(env, code, change) {
  const { results } = await env.DB.prepare("SELECT id, kind, amount FROM ledger_entries WHERE booking_code = ? AND state = 'active'").bind(code).all();
  const s={deposit_in:0,deposit_out:0};
  for (const e of results || []) if (e.id !== change.id && has(s, e.kind)) s[e.kind] += e.amount;
  if (change.value && has(s, change.value.kind)) s[change.value.kind] += change.value.amount;
  if (s.deposit_out > s.deposit_in) return '보증금 반환 금액이 장부에 적힌 보증금 입금보다 큽니다. 보증금 입금을 먼저 적어 주세요.';
  return '';
}

async function createEntry(env, code, d) {
  const id = str(d.request_id, 80);
  if (!REQ.test(id)) return err('저장 요청번호가 올바르지 않습니다. 화면을 새로고침해 주세요.');
  const existing = await env.DB.prepare('SELECT * FROM ledger_entries WHERE request_id = ?').bind(id).first();
  if (existing) {
    if (existing.booking_code !== code || existing.amount !== Number(d.amount) || existing.kind !== d.kind) return err('다른 기록에 쓰인 저장 요청번호입니다. 화면을 새로고침해 주세요.', 409, 'LEDGER_CONFLICT');
    return json({ ok: true, duplicate: true, entry: entryOut(existing) });
  }
  const today = kstToday(), c = clean(d, today);
  if (c.error) return err(c.error);
  const v = c.value;
  if(d.source_ref||SHARED.includes(v.kind)) return err('이용료 수납·환불은 예약과 연결된 공통 기록으로 관리합니다.',409,'PAYMENT_CHANGED');
  const source=null;
  const bad = await guardTotals(env, code, { value: v });
  if (bad) return err(bad);
  const t = now();
  await env.DB.prepare(`INSERT INTO ledger_entries (booking_code, kind, item, amount, method, method_note, paid_on, payer, proof, ref_no, source_ref, memo, recorded_by, request_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(code, v.kind, v.item, v.amount, v.method, v.method_note, v.paid_on, v.payer, v.proof, v.ref_no, source, v.memo, v.recorded_by, id, t, t).run();
  const saved = await env.DB.prepare('SELECT * FROM ledger_entries WHERE request_id = ?').bind(id).first();
  await env.DB.prepare('INSERT INTO ledger_revisions (booking_code, entry_id, action, before, after, reason, recorded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(code, saved.id, 'create', null, JSON.stringify(pick(saved)), source ? '시스템 결제 기록에서 옮김' : '', v.recorded_by, t).run();
  return json({ ok: true, entry: entryOut(saved) });
}

async function changeEntry(env, code, entryId, d) {
  const e = await env.DB.prepare('SELECT * FROM ledger_entries WHERE id = ? AND booking_code = ?').bind(entryId, code).first();
  if (!e) return err('장부 기록을 찾지 못했습니다.', 404, 'NOT_FOUND');
  if(SHARED.includes(e.kind))return err('이전 장부 기록은 원본 확인용입니다.',409,'LEDGER_LEGACY');
  if (e.state !== 'active') return err('이미 취소한 기록입니다.', 409, 'LEDGER_CHANGED');
  if (d.version !== e.version) return err('다른 화면에서 이 기록이 바뀌었습니다. 새로고침 후 다시 확인해 주세요.', 409, 'LEDGER_CHANGED');
  const t = now(), by = str(d.recorded_by, 30), reason = str(d.reason, 300);
  if (d.action === 'void') {
    if (!reason) return err('기록을 취소하는 사유를 적어 주세요.');
    const bad = await guardTotals(env, code, { id: e.id });
    if (bad) return err('이 기록을 취소하면 환불·반환 금액이 받은 금액보다 많아집니다. 환불·반환 기록을 먼저 정리해 주세요.');
    const r = await env.DB.prepare("UPDATE ledger_entries SET state = 'void', void_reason = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ? AND state = 'active'").bind(reason, t, e.id, e.version).run();
    if (!changed(r)) return err('다른 화면에서 이 기록이 바뀌었습니다. 새로고침 후 다시 확인해 주세요.', 409, 'LEDGER_CHANGED');
    await env.DB.prepare('INSERT INTO ledger_revisions (booking_code, entry_id, action, before, after, reason, recorded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(code, e.id, 'void', JSON.stringify(pick(e)), JSON.stringify({ ...pick(e), state: 'void', void_reason: reason }), reason, by, t).run();
    return json({ ok: true });
  }
  if (d.action !== 'edit') return err('수정 또는 취소를 골라 주세요.');
  const c = clean({ ...d, recorded_by: by }, kstToday());
  if (c.error) return err(c.error);
  const v = c.value;
  if(SHARED.includes(v.kind))return err('정산과 연결되는 새 수납·환불 기록으로 입력해 주세요.');
  if (e.source_ref && (v.kind !== e.kind || v.amount !== e.amount)) return err('시스템 결제에서 옮긴 기록은 종류·금액을 바꿀 수 없습니다. 이 기록을 취소한 뒤 다시 적어 주세요.');
  const bad = await guardTotals(env, code, { id: e.id, value: v });
  if (bad) return err(bad);
  const r = await env.DB.prepare(`UPDATE ledger_entries SET kind = ?, item = ?, amount = ?, method = ?, method_note = ?, paid_on = ?, payer = ?, proof = ?, ref_no = ?, memo = ?, version = version + 1, updated_at = ?
    WHERE id = ? AND version = ? AND state = 'active'`).bind(v.kind, v.item, v.amount, v.method, v.method_note, v.paid_on, v.payer, v.proof, v.ref_no, v.memo, t, e.id, e.version).run();
  if (!changed(r)) return err('다른 화면에서 이 기록이 바뀌었습니다. 새로고침 후 다시 확인해 주세요.', 409, 'LEDGER_CHANGED');
  const after = await env.DB.prepare('SELECT * FROM ledger_entries WHERE id = ?').bind(e.id).first();
  await env.DB.prepare('INSERT INTO ledger_revisions (booking_code, entry_id, action, before, after, reason, recorded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(code, e.id, 'edit', JSON.stringify(pick(e)), JSON.stringify(pick(after)), reason, by, t).run();
  return json({ ok: true, entry: entryOut(after) });
}

async function saveSharedEntry(env,request,code,d,entryId=null) {
  const prior=entryId===null?null:await env.DB.prepare('SELECT * FROM booking_payment_current WHERE booking_code=? AND id=?').bind(code,entryId).first();
  if(entryId!==null&&(!prior||prior.request_id==='legacy-confirmation'||(prior.state!=='active'&&d.action!=='void')))
    return err('이 기록은 장부에서 고칠 수 없습니다. 예약 수납 기록을 확인해 주세요.',409,'LEDGER_READ_ONLY');
  const action=prior?(d.action==='void'?'void':d.action==='edit'?'correct':''):'';
  if(prior&&!action)return err('정정 또는 취소를 골라 주세요.');
  if(prior&&!str(d.reason,300))return err('공통 수납 기록을 고치거나 취소하려면 사유를 적어 주세요.');
  const requestId=str(d.request_id,80);
  if(!REQ.test(requestId))return err('저장 요청번호가 올바르지 않습니다. 화면을 새로고침해 주세요.');
  const body={request_id:requestId,expected_revision:d.expected_revision,duplicate_confirmation:d.duplicate_confirmation,
    ...(prior?{action,entry_version:d.version,reason:d.reason}:{})};
  let ledgerMetadata=null;
  if(action!=='void'){
    const parts=S.manualPaymentParts(prior?.note);
    const c=clean(d,kstToday(),{
      allowUnknown:!!prior&&!manualLedgerMethod(parts),allowMissingDate:!!prior&&!validDate(parts.date)
    });
    if(c.error)return err(c.error);
    const v=c.value;
    if(!SHARED.includes(v.kind))return err('공통 기록에서는 수납·환불만 입력할 수 있습니다.');
    if(v.method==='payapp')return err('페이앱 결제는 자동 반영됩니다. 연결 주문이나 결제 내역을 확인해 주세요.');
    Object.assign(body,{kind:v.kind,amount:v.amount,note:ledgerSettlementNote(v,prior?.note)});
    const {item,method_note,payer,proof,ref_no,recorded_by}=v;
    ledgerMetadata={item,method_note,payer,proof,ref_no,recorded_by};
  }
  // The normal reservation route preserves legacy document payments before writing.
  // Do the same for this booking so a first receipt never replaces an older amount.
  await preserveLegacyPayments(env,code);
  const result=await settlementAdmin({env,request,path:'bookings/'+code+'/settlement'+(prior?'/entries/'+entryId:''),method:'POST',ledgerInput:body,ledgerMetadata});
  if(!result.ok)return result;
  const saved=await result.json();
  const {results}=await env.DB.prepare(`WITH ${ledgerMovementCtes({scope:'booking',includeVoid:true})}
    ${canonicalDetail} WHERE m.id='entry:'||COALESCE(CAST(?2 AS INTEGER),(
      SELECT id FROM booking_payment_entries WHERE booking_code=?3 AND request_id=?4))`)
    .bind(JSON.stringify([code]),entryId,code,requestId).all();
  return json({...saved,entry:results?.length?sharedOut(results[0]):null});
}

// 예약별 설정: 청구 기준 금액 직접 지정 · 장부 메모
async function saveMeta(env, code, d) {
  const before = await env.DB.prepare('SELECT * FROM ledger_bookings WHERE booking_code = ?').bind(code).first();
  const t = now(), by = str(d.recorded_by, 30);
  let base = before ? before.base_override : null, reason = before ? before.base_reason : '', checked = before ? before.checked_at : null, memo = before ? before.memo : '';
  if (has(d, 'base_override')) {
    if (d.base_override === null || d.base_override === '') { base = null; reason = ''; }
    else {
      const n = Number(d.base_override);
      if (!Number.isSafeInteger(n) || n < 0 || n > 1e9) return err('청구 기준 금액을 원 단위 숫자로 적어 주세요.');
      reason = str(d.base_reason, 200);
      if (!reason) return err('예약 금액과 다르게 정하는 이유를 적어 주세요.');
      base = n;
    }
  }
  if (has(d, 'checked')) checked = d.checked === true ? (checked || t) : null;
  if (has(d, 'memo')) memo = str(d.memo, 500);
  await env.DB.prepare(`INSERT INTO ledger_bookings (booking_code, base_override, base_reason, checked_at, memo, updated_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(booking_code) DO UPDATE SET base_override = excluded.base_override, base_reason = excluded.base_reason, checked_at = excluded.checked_at, memo = excluded.memo, updated_at = excluded.updated_at`)
    .bind(code, base, reason, checked, memo, t).run();
  const after = { base_override: base, base_reason: reason, checked_at: checked, memo };
  await env.DB.prepare('INSERT INTO ledger_revisions (booking_code, entry_id, action, before, after, reason, recorded_by, created_at) VALUES (?, NULL, ?, ?, ?, ?, ?, ?)')
    .bind(code, 'meta', before ? JSON.stringify({ base_override: before.base_override, base_reason: before.base_reason, checked_at: before.checked_at, memo: before.memo }) : null, JSON.stringify(after), reason || '', by, t).run();
  return json({ ok: true, meta: after });
}

export async function ledgerAdmin({ request, env, path, method, url }) {
  const q = url ? new URL(url).searchParams : new URL(request.url).searchParams;
  if (path === 'ledger' && method === 'GET') return json({ ok: true, ...(await ledgerList(env, { from: q.get('from'), to: q.get('to') })) });
  if (path === 'ledger/entries' && method === 'GET') return json({ ok: true, ...(await ledgerJournal(env, { from: q.get('from'), to: q.get('to'), method: q.get('method') || '', kind: q.get('kind') || '' })) });
  const m = path.match(/^ledger\/([A-Za-z0-9-]+)(?:\/(entries|meta)(?:\/((?:entry(?::|%3[aA]))?\d+))?)?$/);
  if (!m) return null;
  const code = m[1].toUpperCase();
  if (!CODE.test(code)) return err('예약번호를 확인해 주세요.');
  if (!m[2]) {
    if (method !== 'GET') return err('지원하지 않는 요청입니다.', 405, 'METHOD');
    const detail = await ledgerDetail(env, code);
    return detail ? json({ ok: true, ...detail }) : err('예약을 찾지 못했습니다.', 404, 'NOT_FOUND');
  }
  if (method !== 'POST') return err('지원하지 않는 요청입니다.', 405, 'METHOD');
  if (!(await env.DB.prepare('SELECT 1 FROM bookings WHERE booking_code = ?').bind(code).first())) return err('예약을 찾지 못했습니다.', 404, 'NOT_FOUND');
  let d; try { d = await readJson(request, 8192); } catch (e) { return err(e.message); }
  if (m[2] === 'meta') return m[3] ? err('지원하지 않는 요청입니다.', 405, 'METHOD') : saveMeta(env, code, d);
  const sharedId=m[3]?.match(/^entry(?::|%3[aA])(\d+)$/);
  if(sharedId)return saveSharedEntry(env,request,code,d,Number(sharedId[1]));
  if (m[3]) return changeEntry(env,code,Number(m[3]),d);
  if(d.source_ref)return err('기존 결제는 공통 기록에 표시됩니다. 중복으로 등록할 수 없습니다.',409,'LEDGER_SOURCE');
  return SHARED.includes(d.kind)?saveSharedEntry(env,request,code,d):createEntry(env,code,d);
}
