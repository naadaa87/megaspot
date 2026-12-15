import {CARD_DEPOSIT_ADMIN,CARD_DEPOSIT_CUSTOMER} from './_card_deposit_notice_template.js';
import {eventTime,initialDepositAmount} from './_deposit_refunds.js';
import {depositIntakeRecipients} from './_deposit_intake.js';
import {guidePhone} from './_guide_messages.js';
import {dayAt,shiftDay} from './_booking_payment_schedule.js';
import {now,SPACES} from './_lib.js';
import {multidaySql} from './_multiday.js';

const SELECT=`SELECT b.*,${multidaySql('b')} AS multiday,dm.transaction_no,dm.amount AS card_amount,r.amount AS deposit_amount,r.state AS refund_state,
 COALESCE(json_extract(ic.checks,'$.guarantee_returned'),0) AS returned,
 CASE WHEN b.inquiry_ref IS NOT NULL THEN json_extract(ic.checks,'$.guarantee_paid') ELSE dc.paid END AS deposit_paid,
 (SELECT q.data FROM quotes q WHERE q.inquiry_ref=b.inquiry_ref ORDER BY q.id DESC LIMIT 1) AS quote_data
 FROM booking_deposit_methods dm JOIN bookings b USING(booking_code)
 LEFT JOIN booking_refunds r USING(booking_code) LEFT JOIN booking_deposit_checks dc USING(booking_code)
 LEFT JOIN inquiry_checks ic ON ic.ref=b.inquiry_ref
 WHERE dm.method='card' AND b.status IN ('confirmed','completed')`;

export function cardRefundNoticeDay(b){
 const end=eventTime(b);
 return end?shiftDay(end.end_date,1):null;
}

export function cardRefundNoticeWindow(at=Date.now()){
 const hour=new Date(at+9*3600000).getUTCHours();
 return hour>=10&&hour<21;
}

function eligible(b,today){
 if(!b||!Object.hasOwn(SPACES,b.space_id)||cardRefundNoticeDay(b)!==today)return false;
 const amount=b.card_amount??b.deposit_amount??initialDepositAmount(b);
 return amount>0&&!!(b.deposit_paid||b.transaction_no||b.refund_state==='completed'||b.returned);
}

const customerKind=k=>k===CARD_DEPOSIT_CUSTOMER;
export const isCardRefundNotice=k=>customerKind(k)||k===CARD_DEPOSIT_ADMIN;
const needsAction=b=>b.refund_state!=='completed'&&!b.returned;
const eventKey=(b,kind,today)=>[kind,b.booking_code,today].join(':');

export async function queueCardRefundNotices(env){
 const at=Date.now();
 if(!cardRefundNoticeWindow(at))return;
 const today=dayAt(at),time=now();
 const {results}=await env.DB.prepare(SELECT+' AND b.date BETWEEN ? AND ?').bind(shiftDay(today,-3),shiftDay(today,-1)).all();
 const bookings=(results||[]).filter(b=>eligible(b,today));
 if(!bookings.length)return;
 const staff=await depositIntakeRecipients(env);
 for(const b of bookings){
  const customer=guidePhone(b.phone),amount=b.card_amount??b.deposit_amount??initialDepositAmount(b);
  const enqueue=(kind,audience,receiver)=>env.DB.prepare(`INSERT OR IGNORE INTO transaction_notifications
   (event_key,kind,audience,ref,booking_code,receiver,amount,occurred_at) VALUES(?,?,?,?,?,?,?,?)`)
   .bind(eventKey(b,kind,today),kind,audience,b.booking_code,b.booking_code,receiver,amount,time);
  const statements=[];
  if(customer)statements.push(enqueue(CARD_DEPOSIT_CUSTOMER,'customer',customer));
  if(needsAction(b))for(const receiver of staff)statements.push(enqueue(CARD_DEPOSIT_ADMIN,'admin',receiver));
  if(statements.length)await env.DB.batch(statements);
 }
}

export async function currentCardRefundNotice(env,row,receiver){
 const today=dayAt(Date.now()),customer=customerKind(row.kind);
 const b=await env.DB.prepare(SELECT+' AND b.booking_code=?').bind(row.booking_code).first();
 if(!eligible(b,today)||row.event_key!==eventKey(b,row.kind,today))return null;
 if(customer?(row.audience!=='customer'||guidePhone(b.phone)!==receiver):
  (row.audience!=='admin'||!needsAction(b)||!(await depositIntakeRecipients(env)).includes(receiver)))return null;
 return {visit_date:b.date,amount:b.card_amount??b.deposit_amount??initialDepositAmount(b)};
}
