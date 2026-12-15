import {saveBookingPhone2} from './_contacts.js';
import { err, json, now, isDate } from './_lib.js';
import { bookingAvailableSql } from './_booking_availability.js';
import { multidayOf, multidayOfRow } from './_multiday.js';

export async function batch(env, statements) {
  if (!statements.length) return;
  if (typeof env.DB.batch === 'function') return env.DB.batch(statements);
  for (const statement of statements) await statement.run();
}

// Keep the outer writes free of conflict clauses so SQLite honors the outbox trigger's INSERT OR IGNORE.
export function depositPaidStatements(env, { ref, code, paid, at }, guard=null) {
  const clause=guard?' AND '+guard.sql:'', args=guard?.args||[];
  if (ref) {
    const value = paid ? 'true' : 'false';
    return [
      env.DB.prepare(`UPDATE inquiry_checks SET checks=json_set(checks,'$.guarantee_paid',json(?)), updated_at=? WHERE ref=?${clause}`).bind(value, at, ref,...args),
      env.DB.prepare(`INSERT INTO inquiry_checks(ref,checks,updated_at) SELECT ?,json_object('guarantee_paid',json(?)),? WHERE NOT EXISTS (SELECT 1 FROM inquiry_checks WHERE ref=?)${clause}`).bind(ref, value, at, ref,...args)
    ];
  }
  return [
    env.DB.prepare(`UPDATE booking_deposit_checks SET paid=?, updated_at=? WHERE booking_code=?${clause}`).bind(Number(paid), at, code,...args),
    env.DB.prepare(`INSERT INTO booking_deposit_checks(booking_code,paid,updated_at) SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM booking_deposit_checks WHERE booking_code=?)${clause}`).bind(code, Number(paid), at, code,...args)
  ];
}

// Compare adjacent dates too: an overnight booking can extend to the next afternoon.
export async function bookingClashes(env, space, date, start, end, exclude = []) {
  const { results } = await env.DB.prepare("SELECT booking_code, customer_name, date, start_h, end_h FROM bookings WHERE space_id = ? AND date BETWEEN date(?, '-1 day') AND date(?, '+1 day') AND status = 'confirmed'").bind(space, date, date).all();
  // 연속 대관 예약은 둘째 날부터의 날짜도 차지합니다 (문의 data.multiday.days).
  const { results: spans } = await env.DB.prepare(`SELECT b.booking_code, b.customer_name, b.date AS first_date, i.data AS idata FROM bookings b JOIN inquiries i ON i.ref = b.inquiry_ref
    WHERE b.space_id = ? AND b.status = 'confirmed' AND json_valid(i.data) AND json_extract(i.data, '$.multiday.from') <= date(?, '+1 day') AND json_extract(i.data, '$.multiday.to') >= date(?, '-1 day')`).bind(space, date, date).all();
  const rows = [...(results || [])];
  for (const r of spans || []) {
    const md = multidayOfRow(r); if (!md || md.days[0].date !== r.first_date) continue;
    for (const day of md.days.slice(1)) if (Math.abs(Date.parse(day.date) - Date.parse(date)) <= 864e5) rows.push({ booking_code: r.booking_code, customer_name: r.customer_name, date: day.date, start_h: day.start, end_h: day.end });
  }
  return rows.filter(b => {
    if (exclude.includes(b.booking_code)) return false;
    if (start == null || end == null || b.start_h == null || b.end_h == null) return b.date === date;
    const shift = (Date.parse(b.date + 'T00:00:00Z') - Date.parse(date + 'T00:00:00Z')) / 36e5;
    return start < b.end_h + shift && b.start_h + shift < end;
  });
}
export function conflictResponse(bookings) {
  return json({ ok: false, code: 'DATE_HAS_BOOKING', error: '이용 시간이 겹치는 확정 예약이 있습니다. 일정을 확인해 주세요.', bookings }, 409);
}

// Return statements so the inquiry, booking and calendar are committed together.
export async function linkedBookingChanges(env, ref, next) {
  const { results } = await env.DB.prepare("SELECT * FROM bookings WHERE inquiry_ref = ? AND status <> 'cancelled'").bind(ref).all();
  const bookings = results || [], statements = [env.DB.prepare("UPDATE catering_orders SET customer = ?, phone = ?, event_date = ?, space_id = ?, updated_at = ? WHERE inquiry_ref = ? AND status <> 'cancelled'").bind(next.name, next.phone, next.date || null, next.space_id, now(), ref)];
  if (!bookings.length) return { statements, invalidated: false };
  if (!isDate(next.date)) return { error: err('확정 예약의 이용일은 비울 수 없습니다.') };
  if (String(next.phone || '').replace(/\D/g, '').length < 9) return { error: err('확정 예약의 연락처를 확인해 주세요.') };
  if (bookings.some(b => b.space_id !== next.space_id)) return { error: err('확정 예약의 공간은 취소 후 다시 확정해 주세요.', 409, 'HAS_BOOKING') };
  const scheduleChanged = bookings.some(b => b.date !== next.date || b.start_h !== next.start_h || b.end_h !== next.end_h);
  // 연속 대관 예약은 날짜를 옮기면 다른 날짜의 마감이 따라오지 않으므로 이용일 변경을 막습니다.
  if (bookings.some(b => b.date !== next.date)) {
    let data = null; try { data = JSON.parse((await env.DB.prepare('SELECT data FROM inquiries WHERE ref = ?').bind(ref).first())?.data || 'null'); } catch {}
    if (multidayOf(data)) return { error: err('연속 대관 예약은 이용일을 바꿀 수 없습니다. 예약을 취소하고 연속 대관 견적을 다시 저장한 뒤 확정해 주세요.', 409, 'MULTIDAY_DATE') };
  }
  if (scheduleChanged) {
    const clashes = await bookingClashes(env, next.space_id, next.date, next.start_h, next.end_h, bookings.map(b => b.booking_code));
    if (clashes.length) return { error: conflictResponse(clashes) };
  }
  let invalidated = false;
  for (const b of bookings) {
    if(next.phone2!==undefined)statements.push(saveBookingPhone2(env,b.booking_code,next.phone2));
    const changed = !!next.document_changed || b.customer_name !== next.name || b.phone !== next.phone || b.date !== next.date || b.start_h !== next.start_h || b.end_h !== next.end_h || b.headcount !== next.headcount || ('amount' in next && b.amount !== next.amount);
    invalidated = invalidated || !!(changed && b.confirm_doc);
    statements.push(env.DB.prepare('UPDATE bookings SET customer_name = ?, phone = ?, phone_last4 = ?, date = ?, start_h = ?, end_h = ?, slot = ?, headcount = ?, amount = ?, memo = ?, confirm_doc = ?, updated_at = ? WHERE booking_code = ?')
      .bind(next.name, next.phone, next.phone.replace(/\D/g, '').slice(-4), next.date, next.start_h, next.end_h, next.start_h == null ? '' : 'custom', next.headcount, 'amount' in next ? next.amount : b.amount, next.memo ?? b.memo, changed ? null : b.confirm_doc, now(), b.booking_code));
    if (b.date !== next.date) {
      const block = await env.DB.prepare('SELECT state FROM calendar_blocks WHERE space_id = ? AND date = ? AND memo = ?').bind(b.space_id, b.date, '예약 ' + b.booking_code).first();
      if (block) {
        const existing = await env.DB.prepare('SELECT memo FROM calendar_blocks WHERE space_id = ? AND date = ?').bind(b.space_id, next.date).first();
        if (existing) return { error: err('이동할 날짜에 마감·임시 확보 표시가 있습니다. 일정 달력에서 먼저 확인해 주세요.', 409, 'DATE_BLOCKED') };
        statements.push(env.DB.prepare('UPDATE calendar_blocks SET date = ? WHERE space_id = ? AND date = ? AND memo = ?').bind(next.date, b.space_id, b.date, '예약 ' + b.booking_code));
      }
    }
  }
  return { statements, invalidated };
}

export async function bookingStatusStatements(env, code, status) {
  const b = await env.DB.prepare('SELECT booking_code, inquiry_ref, status, start_h, end_h FROM bookings WHERE booking_code = ?').bind(code).first();
  if (!b) return { error: err('예약을 찾을 수 없습니다.', 404, 'NOT_FOUND') };
  // 연속 대관은 마지막 날 운영이 끝난 뒤에만 이용 완료(설문 알림톡이 나감)로 바꿀 수 있습니다.
  if (status === 'completed' && b.status !== 'completed' && b.inquiry_ref) {
    let data = null; try { data = JSON.parse((await env.DB.prepare('SELECT data FROM inquiries WHERE ref = ?').bind(b.inquiry_ref).first())?.data || 'null'); } catch {}
    const md = multidayOf(data), last = md && md.days[md.days.length - 1];
    if (last && Number.isInteger(last.end) && Date.parse(last.date + 'T00:00:00+09:00') + last.end * 36e5 > Date.now())
      return { error: err('연속 대관은 마지막 날(' + last.date + ') 이용이 끝난 뒤에 이용 완료로 바꿀 수 있습니다.', 409, 'MULTIDAY_NOT_ENDED') };
  }
  const review=b.status==='payment_review'&&status==='confirmed';
  if(review&&(!Number.isFinite(b.start_h)||!Number.isFinite(b.end_h)||b.start_h<0||b.end_h>47||b.end_h<=b.start_h))return {error:err('이용 시작·종료 시간을 확인해 주세요.',409,'BOOKING_REVIEW')};
  const available=bookingAvailableSql({space:'bookings.space_id',date:'bookings.date',start:'bookings.start_h',end:'bookings.end_h',exclude:'bookings.booking_code'});
  const gate=`status='payment_review' AND start_h IS NOT NULL AND end_h IS NOT NULL AND start_h>=0 AND end_h>start_h AND end_h<=47 AND (${available})`;
  const statements=[];
  if(review)statements.push(env.DB.prepare(`UPDATE booking_guide_state SET needs_review=0 WHERE booking_code=? AND EXISTS(SELECT 1 FROM bookings WHERE booking_code=? AND ${gate})`).bind(code,code));
  statements.push(env.DB.prepare('UPDATE bookings SET status = ?, updated_at = ?'+(review?",memo=replace(COALESCE(memo,''),' · ※ 결제 완료 · 일정 확인 필요 · 예약 확정 보류','')":'')+' WHERE booking_code = ?'+(review?` AND ${gate}`:'' )).bind(status, now(), code));
  if(review)statements.push(env.DB.prepare("UPDATE orders SET result_msg='승인 완료 · 일정 검토 후 예약 확정',updated_at=? WHERE booking_code=? AND status='paid' AND EXISTS(SELECT 1 FROM bookings WHERE booking_code=? AND status='confirmed')").bind(now(),code,code));
  if(status!=='cancelled'&&b.status==='cancelled')statements.push(env.DB.prepare('DELETE FROM booking_cancellation_state WHERE booking_code=?').bind(code));
  if (status === 'cancelled') statements.push(env.DB.prepare('DELETE FROM calendar_blocks WHERE memo = ?').bind('예약 ' + code));
  if (b.inquiry_ref) {
    const inquiryStatus = { confirmed: '예약 확정', completed: '이용 완료', cancelled: '취소·환불' }[status];
    statements.push(env.DB.prepare('UPDATE inquiries SET status = ?, updated_at = ? WHERE ref = ?'+(review?' AND EXISTS(SELECT 1 FROM bookings WHERE booking_code=? AND status=?)':'')).bind(inquiryStatus, now(), b.inquiry_ref,...(review?[code,status]:[])));
  }
  return { statements, ref: b.inquiry_ref, previous: b.status };
}
