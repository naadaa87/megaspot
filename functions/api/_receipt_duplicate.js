import {json,kstToday} from './_lib.js';
import {ledgerMovementCtes,validLedgerDay} from './_ledger_movements.js';
import S from '../../assets/js/settlement.js';

const REVIEW_CODE='RECEIPT_DUPLICATE_REVIEW';
const candidateLimit=8;
const methodLabels={
  bank_corp:'계좌이체(법인)',bank_personal:'계좌이체(개인)',bank_unspecified:'계좌이체',
  payapp:'온라인(페이앱)',pos:'현장결제(포스기)',cash:'현금',other:'기타',
};
const watermarkExists=`(SELECT COALESCE(MAX(id),0) FROM booking_payment_entries)=?
  AND (SELECT COALESCE(MAX(id),0) FROM booking_payment_revisions)=?`;
const safeData=alias=>`CASE WHEN json_valid(${alias}.data) THEN ${alias}.data END`;
const org=alias=>`json_extract(${safeData(alias)},'$.org')`;
const location=alias=>`json_extract(${safeData(alias)},'$.food_event.location')`;
const inquiryDay=alias=>`COALESCE(NULLIF(${alias}.event_date,''),json_extract(${safeData(alias)},'$.date'),'')`;
const contact=`COALESCE(b.customer_name,i.name) AS name,COALESCE(b.phone,i.phone) AS phone,
  i.email AS email,${org('i')} AS org,${location('i')} AS location,
  COALESCE(b.date,${inquiryDay('i')}) AS event_date,COALESCE(b.space_id,i.space_id) AS space_id,
  COALESCE(b.inquiry_ref,i.ref) AS inquiry_ref,COALESCE(b.status,i.status) AS status`;
const orderReference=`COALESCE(NULLIF(m.ref_no,''),
  json_extract(CASE WHEN json_valid(m.metadata) THEN m.metadata END,'$.ref_no'),'')`;

const lookupSql=()=>`WITH ${ledgerMovementCtes({inquiries:true,receiptOnly:true})},
  input(type,ref,amount,total_amount,paid_on,ref_no,excluded_id) AS (VALUES(?,?,?,?,?,?,?)),
  target AS (
    SELECT x.type,x.ref,${contact} FROM input x
    LEFT JOIN bookings b ON x.type='booking' AND b.booking_code=x.ref
    LEFT JOIN inquiries i ON i.ref=CASE WHEN x.type='booking' THEN b.inquiry_ref ELSE x.ref END
    WHERE b.booking_code IS NOT NULL OR (x.type='inquiry' AND i.ref IS NOT NULL)
  ), candidates AS (
    SELECT m.id,m.version,m.amount,m.note,m.paid_on,m.explicit_day,m.ledger_method,m.copied_ref,
      ${orderReference} AS ref_no,CASE WHEN b.booking_code IS NULL THEN 'inquiry' ELSE 'booking' END AS type,
      COALESCE(b.booking_code,i.ref) AS ref,${contact}
    FROM ledger_dated m JOIN input x ON m.amount IN (x.amount,x.total_amount) AND m.id<>x.excluded_id
    LEFT JOIN bookings b ON b.booking_code=m.booking_code
    LEFT JOIN inquiries i ON i.ref=COALESCE(b.inquiry_ref,CASE WHEN m.booking_code LIKE 'inquiry:%' THEN substr(m.booking_code,9) END)
    WHERE (m.paid_on=x.paid_on OR (x.ref_no<>'' AND UPPER(TRIM(${orderReference}))=x.ref_no))
  ), watermark AS (
    SELECT COALESCE((SELECT MAX(id) FROM booking_payment_entries),0) AS entry_max,
      COALESCE((SELECT MAX(id) FROM booking_payment_revisions),0) AS revision_max
  )
  SELECT w.*,c.*,
    t.type AS target_type,t.ref AS target_ref,t.name AS target_name,t.phone AS target_phone,
    t.email AS target_email,t.org AS target_org,t.location AS target_location,t.event_date AS target_event_date,
    t.space_id AS target_space_id,t.inquiry_ref AS target_inquiry_ref
  FROM watermark w LEFT JOIN target t ON TRUE LEFT JOIN candidates c ON t.ref IS NOT NULL
  ORDER BY c.id`;

const textKey=value=>String(value??'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
function phoneKey(value){
  const digits=String(value??'').replace(/\D/g,'').replace(/^(?:0082|82)(?=[1-9]\d{8,9}$)/,'0');
  return digits.length>=8?digits:'';
}
function referenceKey(value){
  const reference=String(value??'').trim().toUpperCase();
  return reference.length>=6&&reference.length<=100?reference:'';
}
function matchContact(row){
  if((row.target_type===row.type&&row.target_ref===row.ref)||
     (row.target_inquiry_ref&&row.target_inquiry_ref===row.inquiry_ref))return 'same_owner';
  const phone=phoneKey(row.phone);
  if(phone&&phone===phoneKey(row.target_phone))return 'same_phone';
  const name=textKey(row.name);
  if(!name||name!==textKey(row.target_name))return '';
  const orgKey=textKey(row.org),email=textKey(row.email),venue=textKey(row.location);
  if((orgKey&&orgKey===textKey(row.target_org))||(email&&email===textKey(row.target_email)))return 'same_contact';
  const targetVenue=textKey(row.target_location);
  if(validLedgerDay(row.event_date)&&row.event_date===row.target_event_date&&
     row.space_id&&row.space_id===row.target_space_id&&(!venue||!targetVenue||venue===targetVenue))return 'same_event';
  return '';
}

const methodGroup=method=>method.startsWith('bank_')?'bank':method;
function mentionsDay(note,day){
  const [,month,date]=day.split('-').map(Number);
  return new RegExp(`(?:^|[^0-9])0?${month}\\s*(?:[./-]|월\\s*)0?${date}(?![0-9])`).test(note||'');
}

function matches(row,{date,dateEstimated,method,refNo,note}){
  if(!row.id)return '';
  const sameRef=refNo&&refNo===referenceKey(row.ref_no);
  const contactEvidence=matchContact(row);
  if(sameRef)return 'same_reference';
  if(!contactEvidence||row.paid_on!==date)return '';
  if(method&&row.ledger_method&&methodGroup(method)!==methodGroup(row.ledger_method))return '';
  // An issued confirmation usually stores an aggregate, and its date is not the transfer date.
  if(!row.explicit_day&&row.copied_ref.startsWith('legacy:'))return '';
  if(dateEstimated&&!row.explicit_day&&!mentionsDay(row.note,date)&&!mentionsDay(note,date))return '';
  return contactEvidence;
}

function candidateOut(row,evidence){
  return {
    id:row.id,target_type:row.type,target_ref:row.ref,
    inquiry_ref:row.inquiry_ref||'',booking_code:row.type==='booking'?row.ref:'',
    name:row.name||'',status:row.status||'',event_date:row.event_date||'',paid_on:row.paid_on,
    date_estimated:!row.explicit_day,amount:row.amount,method:row.ledger_method,
    method_label:methodLabels[row.ledger_method]||'미기록',evidence,
  };
}

async function confirmationToken(secret,payload){
  const codec=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',codec.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,codec.encode(JSON.stringify(payload))));
  return 'v1.'+Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
}

// Perform the preflight after validation and idempotency checks. Bind the returned guard
// to the money write itself, so two concurrent submissions cannot both pass a stale check.
export async function checkReceiptDuplicate(env,{
  ownerType,ownerRef,amount,totalAmount,note='',requestId,revision,entryId,confirmation,refNo,
}){
  const fields=S.manualPaymentParts(note), dateEstimated=!validLedgerDay(fields.date);
  const date=dateEstimated?kstToday():fields.date;
  const method=({'계좌이체':'bank_unspecified','현금':'cash','현장 카드':'pos','기타':'other'})[fields.method]||'';
  refNo=referenceKey(refNo);
  totalAmount=Number.isSafeInteger(totalAmount)&&totalAmount>amount?totalAmount:amount;
  const {results}=await env.DB.prepare(lookupSql())
    .bind(ownerType,ownerRef,amount,totalAmount,date,refNo,entryId?'entry:'+entryId:'').all();
  const snapshot=results[0];
  const guard={sql:watermarkExists,args:[snapshot.entry_max,snapshot.revision_max]};
  const candidates=results.flatMap(row=>{
    const evidence=matches(row,{date,dateEstimated,method,refNo,note});
    return evidence?[{display:candidateOut(row,evidence),version:row.version}]:[];
  });
  if(!candidates.length)return {response:null,guard,reviewed:false};
  const payload=[REVIEW_CODE,ownerType,ownerRef,amount,totalAmount,note,date,dateEstimated,refNo,requestId,revision,entryId,candidates];
  const token=await confirmationToken(env.ADMIN_KEY,payload);
  if(confirmation===token)return {response:null,guard,reviewed:true};
  return {guard,reviewed:false,response:json({
    ok:false,code:REVIEW_CODE,error:'같은 입금일과 금액의 기존 수납 기록이 있습니다. 실제로 별도 입금인지 확인해 주세요.',
    duplicate_confirmation:token,candidate_count:candidates.length,
    candidates:candidates.slice(0,candidateLimit).map(x=>x.display),
  },409)};
}
