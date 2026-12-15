import {spaceOk} from './_lib.js';

// One definition for the administrator's queue and payment guards.
export const PENDING_STATUSES_SQL="('문의 접수', '조건 확인', '견적 발송', '결제 대기')";
export const WAIT_ORDER_SQL="CASE WHEN json_extract(i.data, '$.wait_rank') IS NULL THEN 1 ELSE 0 END, CAST(json_extract(i.data, '$.wait_rank') AS INTEGER), COALESCE(json_extract(i.data, '$.wait_restored_at'), i.created_at), i.ref";
export const waitSpaceSql=alias=>`CASE WHEN ${alias}.space_id='megaspot-gundae-2' THEN 'megaspot-gundae-2' ELSE 'megaspot-gundae' END`;
// 연속 대관 문의(data.multiday)는 첫날부터 마지막 날까지 날마다 대기열에 듭니다 (2026-12-15).
// date 는 SQL 식입니다. 여러 번 쓰이므로 '?' 대신 열 이름(예: p.d)을 넘깁니다.
export const waitDateSql=(alias,date)=>`(${alias}.event_date=${date} OR (${alias}.event_date<${date} AND json_valid(${alias}.data) AND json_extract(${alias}.data,'$.multiday.to')>=${date}))`;
export function pendingInquirySql({alias='waiting',date,space}){
 return `${alias}.space_id<>'food-only' AND ${alias}.status IN ${PENDING_STATUSES_SQL} AND ${waitDateSql(alias,date)} AND ${waitSpaceSql(alias)}=${space}
   AND NOT EXISTS(SELECT 1 FROM bookings wait_booking WHERE wait_booking.inquiry_ref=${alias}.ref AND wait_booking.status<>'cancelled')`;
}
// SQL expressions are provided by server code only and evaluated in the payment write transaction.
export function noPendingWaitSql({date,space}){
 return `NOT EXISTS(SELECT 1 FROM inquiries waiting WHERE ${pendingInquirySql({date,space})})`;
}
export async function waitList(env,date,space){
 const {results}=await env.DB.prepare(`SELECT i.ref FROM (SELECT ? AS d, ? AS s) p, inquiries i WHERE ${pendingInquirySql({alias:'i',date:'p.d',space:'p.s'})} ORDER BY ${WAIT_ORDER_SQL}`).bind(date,spaceOk(space)).all();
 return (results||[]).map(row=>row.ref);
}
export async function waitSummary(env,date,space,ref=''){
 const space_id=spaceOk(space),list=await waitList(env,date,space_id),no=ref?list.indexOf(ref)+1:0;
 return {pending_count:list.length,next_wait_no:list.length+1,payment_blocked:list.length>0,wait:no?{no,total:list.length,date,space_id}:null};
}
// Filter dates here (dateFilter uses wd.date). Filter individual inquiries after ranking to preserve the full queue.
// 연속 대관 문의는 기간의 날마다 한 줄씩 펼쳐 그날 대기열에서 순번을 셉니다.
export function rankedWaitsSql(dateFilter = '1') {
 const space = waitSpaceSql('i');
 return `SELECT i.ref,wd.date AS date,${space} AS space_id,
     ROW_NUMBER() OVER(PARTITION BY wd.date,${space} ORDER BY ${WAIT_ORDER_SQL}) AS no,
     COUNT(*) OVER(PARTITION BY wd.date,${space}) AS total
   FROM inquiries i JOIN (
     SELECT ref AS r, event_date AS date FROM inquiries
     UNION ALL SELECT mi.ref, json_extract(x.value,'$.date') FROM inquiries mi, json_each(mi.data,'$.multiday.days') x
       WHERE json_valid(mi.data) AND json_type(mi.data,'$.multiday.days')='array' AND json_extract(x.value,'$.date')>mi.event_date
   ) wd ON wd.r=i.ref
   WHERE ${pendingInquirySql({alias:'i',date:'wd.date',space})} AND (${dateFilter})`;
}
