import {isDate} from './_lib.js';
import {refundAmountSql} from './_payapp_refund_history.js';
import {legacyPaymentSourceSql,S} from './_settlement.js';

// Canonical receipts move from inquiry:REF to the real booking code on confirmation.
// Movement IDs depend on the entry or order, so that move does not create a new payment.
export const manualDaySql=note=>`CASE WHEN (length(${note})=10 OR substr(${note},11,3)=' · ')
  AND date(substr(${note},1,10),'+0 days')=substr(${note},1,10) THEN substr(${note},1,10) END`;
export const providerDaySql=stamp=>`CASE WHEN date(substr(${stamp},1,10),'+0 days')=substr(${stamp},1,10)
  THEN CASE WHEN ${stamp} GLOB '*Z' OR substr(${stamp},20,1) IN ('+','-')
  THEN date(${stamp},'+9 hours') ELSE substr(${stamp},1,10) END END`;
export const fallbackRefundAtSql=alias=>`COALESCE((SELECT l.created_at FROM event_log l WHERE l.ref=${alias}.oid
  AND (l.kind='order.refunded' OR (l.kind='order.updated'
    AND json_extract(CASE WHEN json_valid(l.detail) THEN l.detail END,'$.status')='refunded'))
  ORDER BY l.id DESC LIMIT 1),${alias}.updated_at,${alias}.paid_at,${alias}.created_at)`;

const activeInquiryCash=alias=>`(${alias}.status<>'삭제됨' OR ${alias}.space_id='food-only')`;

export function ledgerMovementCtes({scope='',receiptOnly=false,includeVoid=false,inquiries=false,onlyInquiries=false}={}) {
  // Scope old booking-only consumers (details/collections) exactly as before.
  const where=alias=>scope?`AND ${alias}.booking_code IN (SELECT value FROM json_each(?1))`:'';
  const includePending=inquiries||onlyInquiries;
  const bookingFilter=alias=>onlyInquiries?'AND 0':where(alias);
  const onlineCols=owner=>`o.oid,${owner} AS booking_code,o.price,o.title,COALESCE(o.paid_at,o.created_at) AS paid_at,
      o.paid_at IS NULL AS estimated,${refundAmountSql('o')} AS refund_total,${fallbackRefundAtSql('o')} AS estimated_refund_at,
      COALESCE(p.mul_no,o.oid) AS ref_no`;
  const settledOnline="o.test=0 AND o.status IN ('paid','refunded') AND o.price>0";
  const manualCols=`'entry:'||e.id AS id,e.booking_code,e.kind,e.amount,e.note,e.created_at,e.updated_at,e.state,e.version,
      ${manualDaySql('e.note')} AS explicit_day,'' AS method,'' AS ref_no,
      CASE WHEN e.request_id='legacy-confirmation' THEN 0 WHEN e.state='active' THEN 1 ELSE 0 END AS editable,
      CASE WHEN e.request_id='legacy-confirmation' THEN 'legacy:'||e.booking_code ELSE 'manual:'||e.id END AS copied_ref,
      m.metadata,'' AS title`;
  const manualFilter=`e.amount>0 ${includeVoid?'':"AND e.state='active'"} ${receiptOnly?"AND e.kind='receipt'":''}`;
  // D1 allows five SELECT terms per compound query. Combine the manual
  // inquiry and booking sources before merging with legacy and online cash.
  return `ledger_online AS (
    SELECT ${onlineCols('o.booking_code')}
    FROM orders o LEFT JOIN payapp_payments p ON p.oid=o.oid JOIN bookings b ON b.booking_code=o.booking_code
    WHERE ${settledOnline} ${bookingFilter('o')}${includePending?`
    UNION ALL
    SELECT ${onlineCols("('inquiry:'||i.ref)")}
    FROM orders o JOIN inquiries i ON i.ref=o.inquiry_ref LEFT JOIN payapp_payments p ON p.oid=o.oid
    WHERE o.booking_code IS NULL AND ${settledOnline} AND ${activeInquiryCash('i')}
      ${scope?"AND ('inquiry:'||i.ref) IN (SELECT value FROM json_each(?1))":''}`:''}
  )${receiptOnly?'':`, ledger_refunds AS (
    SELECT r.oid,r.mul_no,r.amount,r.created_at,
      (SELECT e.provider_at FROM payapp_refund_events e WHERE e.oid=r.oid AND e.effective_amount>0
        AND r.mul_no=CASE e.event_type WHEN 'full' THEN 'full-'||e.original_no WHEN 'partial' THEN e.refund_no END
        ORDER BY e.id LIMIT 1) AS provider_at,
      (SELECT e.event_key FROM payapp_refund_events e WHERE e.oid=r.oid AND e.effective_amount>0
        AND r.mul_no=CASE e.event_type WHEN 'full' THEN 'full-'||e.original_no WHEN 'partial' THEN e.refund_no END
        ORDER BY e.id LIMIT 1) AS event_key,
      SUM(r.amount) OVER(PARTITION BY r.oid ORDER BY r.created_at,r.mul_no)-r.amount AS previous
    FROM payapp_refunds r JOIN ledger_online o ON o.oid=r.oid
  )`}, ledger_manual AS (
    SELECT ${manualCols}
    FROM booking_payment_current e JOIN bookings b ON b.booking_code=e.booking_code
    LEFT JOIN ledger_payment_metadata m ON m.entry_id=e.id
    WHERE ${manualFilter} ${bookingFilter('e')}${includePending?`
    UNION ALL
    SELECT ${manualCols}
    FROM booking_payment_current e
    JOIN inquiries i ON i.ref=substr(e.booking_code,9) AND e.booking_code=('inquiry:'||i.ref)
    LEFT JOIN ledger_payment_metadata m ON m.entry_id=e.id
    WHERE ${manualFilter} AND ${activeInquiryCash('i')} ${where('e')}`:''}
  ), ledger_cash AS (
    SELECT * FROM ledger_manual
    UNION ALL
    SELECT 'legacy:'||p.booking_code,p.booking_code,'receipt',p.amount,'기존 확정서에 적힌 받은 금액',
      p.created_at,p.created_at,'active',0,NULL,'','',0,'legacy:'||p.booking_code,NULL,'기존 확정서'
    FROM (${legacyPaymentSourceSql()}) p WHERE p.amount>0 ${bookingFilter('p')}
    UNION ALL
    SELECT 'paid:'||o.oid,o.booking_code,'receipt',o.price,'',o.paid_at,o.paid_at,'active',0,
      CASE WHEN o.estimated=0 THEN date(o.paid_at,'+9 hours') END,'payapp',o.ref_no,0,'order:'||o.oid,NULL,o.title
    FROM ledger_online o${receiptOnly?'':`
    UNION ALL
    SELECT 'refund:'||r.mul_no,o.booking_code,'refund',MIN(r.amount,o.refund_total-r.previous),'',
      r.created_at,r.created_at,'active',0,${providerDaySql('r.provider_at')},'payapp',r.mul_no,0,
      COALESCE('refund:'||r.event_key,'refund:legacy:'||o.oid),NULL,o.title
    FROM ledger_refunds r JOIN ledger_online o ON o.oid=r.oid WHERE r.previous<o.refund_total
    UNION ALL
    SELECT 'legacy-refund:'||o.oid,o.booking_code,'refund',
      o.refund_total-COALESCE((SELECT SUM(r.amount) FROM payapp_refunds r WHERE r.oid=o.oid),0),'',
      o.estimated_refund_at,o.estimated_refund_at,'active',0,NULL,'payapp',o.ref_no,0,'refund:legacy:'||o.oid,NULL,o.title
    FROM ledger_online o`}
  ), ledger_note AS (
    SELECT *, CASE WHEN substr(note,11,3)=' · ' AND substr(note,1,10)=explicit_day
      THEN substr(note,14) ELSE note END AS payment_note FROM ledger_cash WHERE amount>0
  ), ledger_dated AS (
    SELECT *, COALESCE(explicit_day,date(created_at,'+9 hours'),'') AS paid_on,
      CASE
          WHEN method='payapp' THEN method
          WHEN payment_note='계좌이체' OR payment_note LIKE '계좌이체 · %' THEN
            CASE WHEN substr(payment_note,8) IN ('수납계좌: 블랭크','수납계좌: 지유공간개발','수납계좌: 법인계좌')
              OR substr(payment_note,8) LIKE '수납계좌: 블랭크 · %' OR substr(payment_note,8) LIKE '수납계좌: 지유공간개발 · %' OR substr(payment_note,8) LIKE '수납계좌: 법인계좌 · %' THEN 'bank_corp'
              WHEN substr(payment_note,8) IN ('수납계좌: 최준원개인','수납계좌: 개인계좌')
              OR substr(payment_note,8) LIKE '수납계좌: 최준원개인 · %' OR substr(payment_note,8) LIKE '수납계좌: 개인계좌 · %' THEN 'bank_personal'
              ELSE 'bank_unspecified' END
          WHEN payment_note='현금' OR payment_note LIKE '현금 · %' THEN 'cash'
          WHEN payment_note='현장 카드' OR payment_note LIKE '현장 카드 · %' THEN 'pos'
          WHEN payment_note='페이앱' OR payment_note LIKE '페이앱 · %' THEN 'payapp'
          WHEN payment_note='기타' OR payment_note LIKE '기타 · %' THEN 'other'
          ELSE '' END AS ledger_method
    FROM ledger_note
  )`;
}

export function manualLedgerMethod({method,account}) {
  if(method==='계좌이체') {
    const channel=S.manualPaymentAccounts[account]?.channel;
    return channel==='bank_corporate'?'bank_corp':channel==='bank_personal'?'bank_personal':'bank_unspecified';
  }
  return ({'현금':'cash','현장 카드':'pos','페이앱':'payapp','기타':'other'})[method]||'';
}
export function ledgerSettlementNote(value, previousNote='') {
  const previous=S.manualPaymentParts(previousNote);
  const method=({bank_corp:'계좌이체',bank_personal:'계좌이체',bank_unspecified:'계좌이체',cash:'현금',pos:'현장 카드',payapp:'페이앱',other:'기타'})[value.method]||'';
  const account=value.method===manualLedgerMethod(previous)?previous.account:({bank_corp:'bank_corporate',bank_personal:'bank_personal'})[value.method];
  return S.manualPaymentNote(value.paid_on,method,value.memo,account);
}
export const validLedgerDay = day => typeof day==='string' && isDate(day);
