// 공간대관 계약서 API (2026-11-24) — 설명은 functions/api/_contracts.js
//  고객 (링크 열쇠 필요)
//  GET  /api/contracts/view?id=&k=              계약서 · 서명 상태 · 운영자 도장 · 모임 초대장(예약이 있으면)
//  POST /api/contracts/sign   { id, k, revision, renter, signer?, agree, signature? }   대관자 정보 확인 → '확인'으로 계약 완료 (한 번만)
//                              서명 그림은 선택입니다. 없으면 서명한 분 이름(기본: 대표자·담당자)이 전자 서명으로 들어갑니다.
//  POST /api/contracts/invite { id, k, data }   계약서 화면에서 모임 초대장 만들기 (확정 예약만, 예약 1건에 1장)
//  관리자 (/api/contracts/admin/*)
//  GET  list?status=&q=          계약서 목록           GET  sources?q=         불러올 예약·문의 찾기
//  GET  prefill?booking_code=|inquiry_ref=              GET  detail?id=         계약서 · 링크 · 보낸 기록
//  POST save { id?, data, inquiry_ref? }   POST void { id }   POST relink { id }   POST sent { id }(링크 복사·직접 전달 표시)
//  POST send { id, channel: kakao|email, receivers? }  GET/POST settings   POST seal { image }   GET/POST kakao { action }
import { json, err, hasDb, readJson, str, now, uniqueRef, log, clientIp, tooMany, hit, kstToday, sameOrigin, requireAdmin, getCookie, sha256 } from '../_lib.js';
import { STATUS, validId, keyOk, linkOf, linkKey, contractSettings, saveSettings, sealImage, sealImages, contractSeal, saveSeal, pngError, cleanRenter, cleanContract, contractError, prefillFrom,
  publicContract, docHash, purgeContracts, kstTime, contractKakao, contractVars, sampleContractVars, CONTRACT_TEMPLATE, CONTRACT_SUBJECT, emailReady, contractEmail, sendEmail } from '../_contracts.js';
import { cleanInvite, inviteCode, links, parse, publicInvite, VENUES, LIVE_STATUS, shiftDate } from '../_invites.js';
import { customerKakao } from '../_invite_kakao.js';
import { bookingHourSql } from '../_booking_availability.js';
import { amountOverrideSql, inquiryAmountSql } from '../_amounts.js';
import { settlementFor } from '../_settlement.js';
import { bookingContacts, contactPhones, mobilePhone, bookingPhone2Sql } from '../_contacts.js';
import { templateVars, maskPhone } from '../_custom_alimtalk.js';
import { cleanService, serviceError, serviceSource, serviceSources, serviceType } from '../_service_contracts.js';
import CD from '../../../assets/js/kit/contract-doc.js';

const tooManyErr = () => err('짧은 시간에 너무 많은 요청이 들어왔습니다. 잠시 후 다시 시도해 주세요.', 429, 'TOO_MANY');
async function limited(env, key, n, min) { try { if (await tooMany(env, key, n, min)) return true; await hit(env, key, min); } catch {} return false; }
const byId = (env, id) => env.DB.prepare('SELECT * FROM rental_contracts WHERE id = ?').bind(id).first();
const changes = result => Number(result.meta?.changes ?? result.changes);
const serviceRevision = row => sha256(JSON.stringify([row.status, row.link_ver, row.data]));
const changedContract = () => err('계약서가 수정되었습니다. 같은 링크를 다시 열고 변경된 내용을 확인해 주세요.', 409, 'CHANGED');
const lockedContract = status => err(status === 'signed'
  ? '서명을 마친 계약서는 고칠 수 없습니다. 바꿀 내용이 있으면 취소하고 새로 만들어 주세요.'
  : '취소한 계약서는 고칠 수 없습니다.', 409, 'LOCKED');
const BK_SQL = `SELECT b.booking_code, b.space_id, b.customer_name, b.phone, b.phone_last4, b.date, b.headcount, b.status, b.amount, b.inquiry_ref, b.confirm_doc,
  ${bookingHourSql('b', 'i', 'start_h')} AS start_h, ${bookingHourSql('b', 'i', 'end_h')} AS end_h FROM bookings b LEFT JOIN inquiries i ON i.ref = b.inquiry_ref`;
const booking = (env, code) => env.DB.prepare(BK_SQL + ' WHERE b.booking_code = ?').bind(code).first();
async function isAdmin(request, env) { try { return !!getCookie(request, 'ms_admin') && !(await requireAdmin(request, env)); } catch { return false; } }

// 링크로 연 계약서 (id · k 확인)
async function opened(env, request, id, k) {
  id = str(id, 20).toUpperCase(); k = str(k, 40);
  const ipKey = 'ct-open:' + clientIp(request);
  try { if (await tooMany(env, ipKey, 40, 10)) return { error: tooManyErr() }; } catch {}
  const row = validId(id) ? await byId(env, id) : null;
  if (!row || !(await keyOk(env, row, k))) { try { await hit(env, ipKey, 10); } catch {} return { error: err('계약서 링크가 올바르지 않거나 바뀌었습니다. 메가스팟에서 받은 최신 링크로 열어 주세요.', 403, 'BAD_LINK') }; }
  return { row };
}
async function inviteFor(env, row) {
  const code = parse(row.data).booking_code || row.booking_code;
  if (!code) return { available: false, reason: '예약이 확정되면 모임 초대장을 만들 수 있습니다.' };
  const bk = await env.DB.prepare(`SELECT b.booking_code, b.space_id, b.date, ${bookingHourSql('b', 'i', 'start_h')} AS start_h, ${bookingHourSql('b', 'i', 'end_h')} AS end_h, b.headcount, b.status FROM bookings b LEFT JOIN inquiries i ON i.ref = b.inquiry_ref WHERE b.booking_code = ?`).bind(code).first();
  if (!bk || !LIVE_STATUS.includes(bk.status) || !VENUES[bk.space_id]) return { available: false, reason: '예약이 확정되면 모임 초대장을 만들 수 있습니다.' };
  const inv = await env.DB.prepare('SELECT * FROM invites WHERE booking_code = ?').bind(code).first();
  if (!inv) return { available: bk.date >= kstToday(), reason: bk.date < kstToday() ? '지난 예약에는 새 초대장을 만들 수 없습니다.' : '', invite: null, booking: { date: bk.date, start_h: bk.start_h, end_h: bk.end_h, space_name: VENUES[bk.space_id].name } };
  const data = parse(inv.data);
  return { available: true, invite: publicInvite(inv, data, bk), title: data.title || '', ...(await links(env, inv)), kakao: await customerKakao(env) };
}

async function view(request, env, url) {
  const o = await opened(env, request, url.searchParams.get('id'), url.searchParams.get('k')); if (o.error) return o.error;
  const row = o.row;
  if (row.status === 'draft') return err('아직 발급되지 않은 계약서입니다.', 404, 'NOT_ISSUED');
  const data = parse(row.data), isService = CD.isService(data);
  if (isService && row.status === 'void') return json({ ok: true, contract: { id: row.id, status: 'void', status_label: STATUS.void, data: { type: data.type } } });
  if (row.status === 'ready' && !row.viewed_at && !(await isAdmin(request, env))) {
    try { await env.DB.prepare('UPDATE rental_contracts SET viewed_at = ? WHERE id = ? AND viewed_at IS NULL').bind(now(), row.id).run(); } catch {}
  }
  return json({ ok: true, contract: publicContract(row), ...(row.status === 'ready' ? {revision:await sha256(row.data)} : {}),
    seal: await contractSeal(env, row), invite: row.status === 'void' || isService ? null : await inviteFor(env, row) });
}

async function sign(request, env) {
  let d; try { d = await readJson(request, 240 * 1024); } catch (e) { return err(e.message); }
  const o = await opened(env, request, d.id, d.k); if (o.error) return o.error;
  const row = o.row;
  if (row.status === 'signed') return err('이미 서명을 마친 계약서입니다. 화면을 새로 열어 주세요.', 409, 'SIGNED');
  if (row.status !== 'ready') return err('취소된 계약서입니다. 메가스팟에 문의해 주세요.', 410, 'VOID');
  if (await limited(env, 'ct-sign:' + row.id, 10, 60)) return tooManyErr();
  const data = parse(row.data), fee = data.fee;
  const hasBreakdown = (Array.isArray(fee?.space_items) && fee.space_items.length > 0) ||
    (Array.isArray(fee?.option_items) && fee.option_items.some(item => item?.detail));
  if ((CD.isService(data) || hasBreakdown || d.revision !== undefined) && d.revision !== await sha256(row.data)) return changedContract();
  if (data.booking_code) { const b = await env.DB.prepare('SELECT status FROM bookings WHERE booking_code = ?').bind(data.booking_code).first(); if (b && b.status === 'cancelled') return err('예약이 취소되어 서명할 수 없습니다. 메가스팟에 문의해 주세요.', 410, 'CANCELLED'); }
  const renter = cleanRenter({ ...data.renter, ...(d.renter || {}) });
  const party = CD.isService(data) ? '고객' : '대관자';
  if (!renter.name) return err(party + ' 상호·성명을 적어 주세요.');
  if (!renter.rep) return err('대표자·담당자 이름을 적어 주세요.');
  if (String(renter.phone).replace(/\D/g, '').length < 9) return err(party + ' 연락처를 확인해 주세요.');
  if (renter.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(renter.email)) return err('이메일 주소를 확인해 주세요.');
  const signer = (str(d.signer, 30) || renter.rep).replace(/\s+/g, ' ').trim();
  if (signer.length < 2) return err('서명하는 분의 이름을 적어 주세요.');
  if (d.agree !== true) return err('계약 내용을 확인하고 동의해 주세요.');
  const signature = d.signature ? String(d.signature) : '';
  if (signature) { const bad = pngError(signature, 200000); if (bad) return err(bad); }
  const at = now();
  // 서명 순간의 운영자 도장을 함께 남깁니다 — 나중에 도장을 바꿔도 이 계약서에는 그대로 보입니다 (2026-12-01)
  const opSeal = await sealImage(env, CD.operatorKey(data.operator));
  const hash = await docHash(row, renter, signer, at, signature, opSeal);
  const r = await env.DB.prepare("UPDATE rental_contracts SET status = 'signed', renter = ?, signer = ?, signature = ?, signed_at = ?, signed_ip = ?, signed_ua = ?, doc_hash = ?, terms_version = ?, operator_seal = ?, updated_at = ? WHERE id = ? AND status = 'ready' AND link_ver = ? AND data = ?")
    .bind(JSON.stringify(renter), signer, signature || null, at, clientIp(request).slice(0, 64), str(request.headers.get('user-agent'), 200), hash, CD.isService(data) ? row.terms_version || CD.SERVICE_TERMS_VERSION : CD.TERMS_VERSION, opSeal || (CD.isService(data) ? '' : null), at, row.id, row.link_ver, row.data).run();
  if (!Number(r.meta?.changes ?? r.changes)) return changedContract();
  await log(env, 'contract.signed', row.booking_code || row.id, 'customer', { id: row.id, ...(CD.isService(data) ? { type: data.type, source: data.source?.ref || '' } : {}) });
  const fresh = await byId(env, row.id);
  return json({ ok: true, contract: publicContract(fresh), seal: opSeal || '' });
}

// 계약서 링크로 모임 초대장 만들기 (링크가 예약자 확인을 대신합니다)
async function makeInvite(request, env) {
  let d; try { d = await readJson(request, 24 * 1024); } catch (e) { return err(e.message); }
  const o = await opened(env, request, d.id, d.k); if (o.error) return o.error;
  if (CD.isService(parse(o.row.data))) return err('공간대관 계약서에서 모임 초대장을 만들 수 있습니다.', 409, 'NOT_AVAILABLE');
  if (o.row.status === 'void') return err('취소된 계약서입니다.', 410, 'VOID');
  const code = parse(o.row.data).booking_code || o.row.booking_code;
  const bk = code && await env.DB.prepare(`SELECT b.booking_code, b.space_id, b.date, b.status FROM bookings b WHERE b.booking_code = ?`).bind(code).first();
  if (!bk || !LIVE_STATUS.includes(bk.status) || !VENUES[bk.space_id]) return err('예약이 확정되면 모임 초대장을 만들 수 있습니다.', 409, 'NOT_CONFIRMED');
  const old = await env.DB.prepare('SELECT * FROM invites WHERE booking_code = ?').bind(code).first();
  if (!old) {
    if (bk.date < kstToday()) return err('지난 예약에는 새 초대장을 만들 수 없습니다.', 409, 'PAST');
    if (await limited(env, 'ct-invite:' + o.row.id, 10, 60)) return tooManyErr();
    const data = cleanInvite(d.data || {}, bk.date); if (data.error) return err(data.error);
    const id = await uniqueRef(env, 'invites', 'id', 'IV');
    let ic = inviteCode();
    for (let i = 0; i < 4 && await env.DB.prepare('SELECT 1 FROM invites WHERE code = ?').bind(ic).first(); i++) ic = inviteCode();
    const ts = now();
    await env.DB.prepare('INSERT INTO invites (id, code, booking_code, space_id, event_date, data, play, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(id, ic, code, bk.space_id, bk.date, JSON.stringify(data), null, 'active', ts, ts).run();
    await log(env, 'invite.created', code, 'customer', { id, date: bk.date, from: 'contract' });
  }
  return json({ ok: true, invite: await inviteFor(env, o.row) });
}

// ---------- 관리자 ----------
async function list(env, url) {
  try { await purgeContracts(env); } catch {}
  const st = str(url.searchParams.get('status'), 10), q = str(url.searchParams.get('q'), 40).toLowerCase(), qd = q.replace(/\D/g, '');
  const type = serviceType(url.searchParams.get('type'));
  const whereType = "COALESCE(json_extract(CASE WHEN json_valid(data) THEN data ELSE '{}' END, '$.type'),'')";
  const args = [type];
  if (Object.hasOwn(STATUS, st)) args.push(st);
  const { results } = await env.DB.prepare(`SELECT id, booking_code, inquiry_ref, status, data, renter, signer, signed_at, viewed_at, sent_at, event_date, created_at, updated_at,
      (SELECT MAX(m.created_at) FROM contract_messages m WHERE m.contract_id = rental_contracts.id AND m.status IN ('accepted','unknown')) AS last_kakao
    FROM rental_contracts WHERE ${whereType} = ? ${args.length > 1 ? 'AND status = ?' : ''}
    ORDER BY CASE status WHEN 'draft' THEN 0 WHEN 'ready' THEN 1 WHEN 'signed' THEN 2 ELSE 3 END, event_date DESC, created_at DESC LIMIT 300`).bind(...args).all();
  let rows = (results || []).map(r => { const d = parse(r.data), rr = r.renter ? parse(r.renter) : d.renter || {}; return { id: r.id, status: r.status, status_label: STATUS[r.status], booking_code: d.booking_code || r.booking_code || '', inquiry_ref: r.inquiry_ref || '',
    source_ref: d.source?.ref || '', renter: rr.name || '', rep: rr.rep || '', phone: rr.phone || '', space: type ? d.location || '' : CD.SPACES[d.space] || '',
    date: d.date || '', start: d.start || '', end: d.end || '', event: d.event || '', total: (type ? CD.serviceTotals(d) : CD.totals(d.fee)).total,
    viewed_at: r.viewed_at, sent_at: r.sent_at || r.last_kakao || null, signed_at: r.signed_at ? kstTime(r.signed_at) : '', signer: r.signer || '', created_at: r.created_at }; });
  if (q) rows = rows.filter(r => [r.id, r.booking_code, r.inquiry_ref, r.source_ref, r.renter, r.rep, r.event].some(v => String(v).toLowerCase().includes(q)) || (qd.length >= 4 && r.phone.replace(/\D/g, '').includes(qd)));
  const counts = type ? { draft: 0, ready: 0, signed: 0, void: 0 } : { ready: 0, signed: 0, void: 0 };
  for (const r of results || []) if (counts[r.status] != null) counts[r.status]++;
  return json({ ok: true, items: rows, counts });
}
async function sources(env, url) {
  const q = str(url.searchParams.get('q'), 40), qd = q.replace(/\D/g, ''), today = kstToday();
  let bk, iq;
  if (!q) {
    bk = (await env.DB.prepare(BK_SQL + ` WHERE b.status IN ('confirmed','completed','payment_review') AND b.space_id IN ('megaspot-gundae','megaspot-gundae-2') AND b.date >= ? ORDER BY b.date, start_h LIMIT 40`).bind(shiftDate(today, -7)).all()).results;
    iq = (await env.DB.prepare(`SELECT ref, space_id, status, name, phone, email, event_date, headcount, data, created_at FROM inquiries WHERE created_at >= ? AND status NOT LIKE '%취소%' ORDER BY created_at DESC LIMIT 30`).bind(shiftDate(today, -45) + ' 00:00:00').all()).results;
  } else {
    const like = '%' + q + '%';
    bk = (await env.DB.prepare(BK_SQL + ` WHERE b.space_id IN ('megaspot-gundae','megaspot-gundae-2') AND (b.booking_code LIKE ? OR b.customer_name LIKE ? OR b.inquiry_ref LIKE ? OR (? <> '' AND REPLACE(b.phone,'-','') LIKE ?)) ORDER BY b.date DESC LIMIT 30`)
      .bind(like, like, like, qd.length >= 4 ? qd : '', '%' + qd + '%').all()).results;
    iq = (await env.DB.prepare(`SELECT ref, space_id, status, name, phone, email, event_date, headcount, data, created_at FROM inquiries WHERE ref LIKE ? OR name LIKE ? OR email LIKE ? OR (? <> '' AND REPLACE(phone,'-','') LIKE ?) ORDER BY created_at DESC LIMIT 30`)
      .bind(like, like, like, qd.length >= 4 ? qd : '', '%' + qd + '%').all()).results;
  }
  const taken = new Set(((await env.DB.prepare("SELECT booking_code FROM rental_contracts WHERE status <> 'void' AND booking_code IS NOT NULL").all()).results || []).map(r => r.booking_code));
  return json({ ok: true,
    bookings: (bk || []).map(b => ({ booking_code: b.booking_code, name: b.customer_name, phone: b.phone, space: CD.SPACES[b.space_id] || b.space_id, date: b.date, start_h: b.start_h, end_h: b.end_h, headcount: b.headcount, status: b.status, inquiry_ref: b.inquiry_ref || '', has_contract: taken.has(b.booking_code) })),
    inquiries: (iq || []).map(r => { const d = parse(r.data); return { ref: r.ref, name: r.name, phone: r.phone, space: CD.SPACES[r.space_id] || r.space_id, date: r.event_date || d.date || '', headcount: r.headcount, status: r.status, org: d.org || '', created_at: r.created_at }; }) });
}
function pricingInquiry(env, ref) {
  return env.DB.prepare(`SELECT i.*, ${amountOverrideSql()} AS amount_override, ${inquiryAmountSql()} AS effective_amount,
    (SELECT COUNT(*) FROM bookings b WHERE b.inquiry_ref=i.ref AND b.status<>'cancelled') AS booking_count
    FROM inquiries i WHERE i.ref=?`).bind(ref).first();
}
function inquiryMatchesBooking(q, b) {
  if (!b) return true;
  if (!q || q.space_id !== b.space_id) return false;
  const data = parse(q.data), date = q.event_date || data.date;
  if (date && date !== b.date) return false;
  const start = data.start_h, end = data.end_h;
  if ((start != null && b.start_h != null && Number(start) !== Number(b.start_h)) ||
      (end != null && b.end_h != null && Number(end) !== Number(b.end_h))) return false;
  return q.booking_count <= 1 || (!!date && start != null && end != null && b.start_h != null && b.end_h != null);
}
async function contractQuote(env, q, b, inquiryPricing) {
  if (!q) return null;
  const data = parse(q.data), date = (b?.date || q.event_date || data.date) || null, space = b?.space_id || q.space_id;
  const quoteData = "(CASE WHEN json_valid(q.data) THEN q.data ELSE '{}' END)";
  const field = path => `NULLIF(json_extract(${quoteData}, '${path}'), '')`;
  const quoteDate = `COALESCE(NULLIF(q.event_date,''), ${field('$.input.date')}, ${field('$.date')})`;
  const quoteSpace = `COALESCE(${field('$.input.space')}, ${field('$.space')})`;
  const legacy = !b || (q.booking_count <= 1 && inquiryPricing);
  const start = b?.start_h ?? data.start_h ?? null, end = b?.end_h ?? data.end_h ?? null;
  return env.DB.prepare(`SELECT q.quote_no,q.total,q.data FROM quotes q WHERE q.inquiry_ref=?
    AND (${quoteDate} IS ? OR (${quoteDate} IS NULL AND ?))
    AND (${quoteSpace}=? OR (${quoteSpace} IS NULL AND ?))
    AND (? IS NULL OR ${field('$.input.start')} IS NULL OR CAST(${field('$.input.start')} AS REAL)=?)
    AND (? IS NULL OR ${field('$.input.end')} IS NULL OR CAST(${field('$.input.end')} AS REAL)=?)
    AND (${field('$.input.date')} IS NULL OR ${field('$.input.date')} IS ?)
    ORDER BY (q.quote_no=?) DESC,q.id DESC LIMIT 1`)
    .bind(q.ref,date,legacy?1:0,space,legacy?1:0,start,start,end,end,date,inquiryPricing ? data.quote_no || '' : '').first();
}
async function contractBuffetOrder(env, b) {
  if (!b) return null;
  const order = await env.DB.prepare(`SELECT data,status,meal_time,people,total FROM catering_orders
    WHERE booking_code=? AND (NULLIF(event_date,'') IS NULL OR event_date=?)
      AND (NULLIF(space_id,'') IS NULL OR space_id=?) ORDER BY id DESC LIMIT 1`).bind(b.booking_code,b.date,b.space_id).first();
  return order ? {...parse(order.data),...order} : null;
}
async function prefill(env, url) {
  const code = str(url.searchParams.get('booking_code'), 20).toUpperCase(), ref = str(url.searchParams.get('inquiry_ref'), 20).toUpperCase(), settings = await contractSettings(env);
  let b = null, q = null;
  if (code) { b = await booking(env, code); if (!b) return err('예약을 찾을 수 없습니다.', 404, 'NOT_FOUND'); if (b.inquiry_ref) q = await pricingInquiry(env,b.inquiry_ref); }
  else if (ref) { q = await pricingInquiry(env,ref); if (!q) return err('문의를 찾을 수 없습니다.', 404, 'NOT_FOUND');
    b = await env.DB.prepare(BK_SQL + " WHERE b.inquiry_ref = ? AND b.status <> 'cancelled' ORDER BY b.date LIMIT 1").bind(ref).first(); }
  const inquiryPricing = inquiryMatchesBooking(q,b);
  const [quote,buffet,settlement] = await Promise.all([
    contractQuote(env,q,b,inquiryPricing),contractBuffetOrder(env,b),b && settlementFor(env,b.booking_code)
  ]);
  if (b) b.effective_amount = settlement?.booking_status === 'cancelled' ? b.amount : settlement?.amount;
  const data = prefillFrom({ booking: b, inquiry: q, settings, quote, buffet, settlement, inquiryPricing });
  const active = data.booking_code ? await env.DB.prepare("SELECT id FROM rental_contracts WHERE booking_code = ? AND status <> 'void' LIMIT 1").bind(data.booking_code).first() : null;
  return json({ ok: true, data, inquiry_ref: (q && q.ref) || (b && b.inquiry_ref) || '', existing: active ? active.id : null });
}
async function serviceSettlement(env, data) {
  const source = data.source;
  if (data.type !== 'food' || data.billing !== 'separate' || !source?.inquiryRef || source.combined) return null;
  const { results } = await env.DB.prepare(`SELECT b.booking_code FROM bookings b JOIN inquiries i ON i.ref=b.inquiry_ref
    WHERE i.ref=? AND b.space_id='food-only' AND b.date=? AND b.status IN ('confirmed','completed')
      AND json_extract(CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END,'$.food_event.quote_no')=? LIMIT 2`)
    .bind(source.inquiryRef, data.date, source.ref).all();
  if (results?.length !== 1) return null;
  const code = results[0].booking_code, settlement = await settlementFor(env, code);
  if (!settlement || settlement.amount !== CD.serviceTotals(data).total) return null;
  return { booking: code, received: settlement.net, balance: settlement.balance };
}
async function detail(env, url) {
  const id = str(url.searchParams.get('id'), 20).toUpperCase(), row = validId(id) && await byId(env, id);
  if (!row) return err('계약서를 찾을 수 없습니다.', 404, 'NOT_FOUND');
  const data = parse(row.data), service = CD.isService(data), contract = { ...publicContract(row), signed_ip: row.signed_ip || '', signed_ua: row.signed_ua || '', inquiry_ref: row.inquiry_ref || '' };
  if (service) {
    const successor = row.status === 'signed' ? await env.DB.prepare(`SELECT id FROM rental_contracts
      WHERE status<>'void' AND json_extract(CASE WHEN json_valid(data) THEN data ELSE '{}' END,'$.amends')=? LIMIT 1`).bind(id).first() : null;
    return json({ ok: true, contract, source: data.source || null, settlement: await serviceSettlement(env, data), successor: successor?.id || '', revision: await serviceRevision(row),
      link: ['ready', 'signed'].includes(row.status) ? await linkOf(env, row) : '', seal: data.operator ? await contractSeal(env, row) : '',
      email: { ready: emailReady(env), to: contract.data.renter.email || '' } });
  }
  const recips = await receivers(env, row, data);
  return json({ ok: true, contract, link: await linkOf(env, row), seal: await contractSeal(env, row),
    messages: await contractKakao.messages(env, row.id), recipients: recips, email: { ready: emailReady(env), to: contract.data.renter.email || '' }, kakao: await contractKakao.state(env) });
}
// 카카오톡을 보낼 수 있는 번호: 예약의 대표·추가 연락처, 연결된 문의 연락처, 계약서의 대관자 연락처
async function receivers(env, row, data) {
  const out = [];
  const add = (p, label) => { const m = mobilePhone(p); if (m && !out.some(x => x.phone === m)) out.push({ phone: m, label }); };
  const code = data.booking_code || row.booking_code;
  if (code) { const c = await bookingContacts(env, code); if (c) { add(c.phone, '예약 대표 연락처'); add(c.phone2, '예약 추가 연락처'); } }
  if (row.inquiry_ref) { const q = await env.DB.prepare('SELECT phone FROM inquiries WHERE ref = ?').bind(row.inquiry_ref).first(); if (q) add(q.phone, '문의 연락처'); }
  add((data.renter || {}).phone, '계약서 대관자 연락처');
  return out;
}
async function save(request, env) {
  let d; try { d = await readJson(request, 96 * 1024); } catch (e) { return err(e.message); }
  if (CD.isService(d.data)) return err('서비스 계약서 화면에서 저장해 주세요.', 409, 'WRONG_TYPE');
  const c = cleanContract(d.data); const bad = contractError(c); if (bad) return err(bad);
  const settings = await contractSettings(env), id = str(d.id, 20).toUpperCase(), ts = now();
  if (c.booking_code) {
    const b = await env.DB.prepare('SELECT booking_code FROM bookings WHERE booking_code = ?').bind(c.booking_code).first();
    if (!b) return err('예약번호 ' + c.booking_code + '을(를) 찾을 수 없습니다. 예약번호를 비우거나 바로 적어 주세요.', 404, 'NO_BOOKING');
    const dup = await env.DB.prepare("SELECT id FROM rental_contracts WHERE booking_code = ? AND status <> 'void' AND id <> ? LIMIT 1").bind(c.booking_code, id || '').first();
    if (dup) return err('이 예약에는 이미 계약서(' + dup.id + ')가 있습니다. 그 계약서를 고치거나 취소한 뒤 새로 만들어 주세요.', 409, 'DUPLICATE');
  }
  // 계약자(운영자): 관리자가 고른 회사(지유공간개발·블랭크). 고르지 않으면 계약서 설정의 운영자 (2026-12-01)
  const pick = CD.companyOf(str(d.operator_key, 10)), chosen = pick ? { ...settings.operator, ...pick } : null;
  const full = { ...c, operator: chosen || settings.operator };
  if (id) {
    const row = validId(id) && await byId(env, id); if (!row) return err('계약서를 찾을 수 없습니다.', 404, 'NOT_FOUND');
    if (CD.isService(parse(row.data))) return err('서비스 계약서 화면에서 저장해 주세요.', 409, 'WRONG_TYPE');
    if (row.status !== 'ready') return lockedContract(row.status);
    full.operator = chosen || parse(row.data).operator || settings.operator;
    const updated = await env.DB.prepare("UPDATE rental_contracts SET data = ?, booking_code = ?, event_date = ?, updated_at = ? WHERE id = ? AND status = 'ready' AND data = ?")
      .bind(JSON.stringify(full), c.booking_code || null, c.date, ts, id, row.data).run();
    if (!Number(updated.meta?.changes ?? updated.changes)) {
      const current = await byId(env,id);
      return current && current.status !== 'ready' ? lockedContract(current.status) : changedContract();
    }
    await log(env, 'contract.updated', c.booking_code || id, 'admin', { id });
    return json({ ok: true, id, link: await linkOf(env, await byId(env, id)) });
  }
  const nid = await uniqueRef(env, 'rental_contracts', 'id', 'RC');
  const ref = str(d.inquiry_ref, 20).toUpperCase() || null;
  await env.DB.prepare('INSERT INTO rental_contracts (id, booking_code, inquiry_ref, status, link_ver, data, terms_version, event_date, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(nid, c.booking_code || null, ref, 'ready', 1, JSON.stringify(full), CD.TERMS_VERSION, c.date, ts, ts).run();
  await log(env, 'contract.created', c.booking_code || nid, 'admin', { id: nid });
  return json({ ok: true, id: nid, link: await linkOf(env, { id: nid, link_ver: 1 }) });
}
async function searchService(env, url, route) {
  const type = serviceType(url.searchParams.get('type'));
  if (!type) return err('계약서 종류를 골라 주세요.');
  if (route === 'service-sources') return json({ ok: true, items: await serviceSources(env, type, url.searchParams.get('q')) });
  const source = await serviceSource(env, type, str(url.searchParams.get('ref'), 20).toUpperCase());
  if (!source) return err('계약서로 불러올 저장 견적 또는 섭외 요청을 찾을 수 없습니다.', 404, 'NOT_FOUND');
  const existing = await env.DB.prepare(`SELECT id FROM rental_contracts WHERE status<>'void'
    AND json_extract(CASE WHEN json_valid(data) THEN data ELSE '{}' END,'$.type')=?
    AND json_extract(CASE WHEN json_valid(data) THEN data ELSE '{}' END,'$.source.ref')=?
    ORDER BY rowid DESC LIMIT 1`).bind(type, source.ref).first();
  if (source.operatorKey && CD.companyOf(source.operatorKey)) source.data.operator = CD.companyOf(source.operatorKey);
  return json({ ok: true, ...source, existing: existing?.id || '' });
}

async function saveService(request, env) {
  let input;
  try { input = await readJson(request, 96 * 1024); } catch (e) { return err(e.message); }
  const d = cleanService(input.data);
  if (!d.type) return err('계약서 종류를 골라 주세요.');
  const id = str(input.id, 20).toUpperCase(), amends = str(input.amends, 20).toUpperCase();
  const row = id ? (validId(id) && await byId(env, id)) : null;
  if (id && !row) return err('계약서를 찾을 수 없습니다.', 404, 'NOT_FOUND');
  const prev = row ? parse(row.data) : {};
  if (row && (prev.type !== d.type || !['draft', 'ready'].includes(row.status))) return lockedContract(row.status);
  if (row && input.revision !== await serviceRevision(row)) return changedContract();

  const old = !row && validId(amends) ? await byId(env, amends) : null;
  const prior = old ? parse(old.data) : {};
  if (!row && amends && (old?.status !== 'signed' || prior.type !== d.type)) return err('서명 완료된 같은 종류의 계약서에서 변경 계약을 만들 수 있습니다.', 409, 'LOCKED');

  const ref = str(input.source_ref, 20).toUpperCase();
  let source = row ? prev.source : old ? prior.source : null;
  const sourceData = !row && !old && ref ? await serviceSource(env, d.type, ref) : null;
  if (!row && !old && ref && !sourceData) return err('저장 견적 또는 섭외 요청을 다시 선택해 주세요.', 404, 'NOT_FOUND');
  if (sourceData) source = { ref: sourceData.ref, lockedPrice: sourceData.lockedPrice, combined: sourceData.combined, inquiryRef: sourceData.inquiryRef || '',
    estimate: sourceData.estimate === true };
  if (old && source) source = { ...source, lockedPrice: false };
  const original = row ? prev : old ? prior : sourceData?.data;
  if (d.type === 'food' && source && original) {
    d.price.expected = old ? null : original.price.expected;
    d.service.kinds = original.service.kinds;
    if (original.service.course) d.service.course = original.service.course; else delete d.service.course;
    if (source.lockedPrice) d.price = original.price;
  } else d.price.expected = null;
  const company = CD.companyOf(str(input.operator_key, 10));
  const settings = company ? await contractSettings(env) : null;
  d.operator = company ? { ...settings.operator, ...company } : null;
  if (source) d.source = source;
  if (row ? prev.amends : old) d.amends = row ? prev.amends : old.id;
  const status = input.issue === true || row?.status === 'ready' ? 'ready' : 'draft';
  if (status === 'ready') {
    const bad = serviceError(d); if (bad) return err(bad);
    if (d.billing === 'included') {
      const parent = await byId(env, d.parent), rental = parent && parse(parent.data);
      const actual = parent?.renter ? parse(parent.renter) : rental?.renter;
      const normalized = value => String(value || '').replace(/\s/g, '').toLowerCase();
      const sameCustomer = actual && normalized(actual.name) === normalized(d.renter.name);
      if (!rental || CD.isService(rental) || parent.status !== 'signed' || d.date !== rental.date || d.operator.bizno !== rental.operator?.bizno
        || (!source?.inquiryRef && !sameCustomer)
        || (source?.inquiryRef && source.inquiryRef !== parent.inquiry_ref)
        || CD.totals(rental.fee).total < CD.serviceTotals(d).total) return err('같은 계약자의 서명 완료된 대관 계약번호와 서비스 금액을 확인해 주세요.');
    } else d.parent = '';
  }
  const clean = JSON.stringify(d), ts = now();
  if (row) {
    const update = await env.DB.prepare("UPDATE rental_contracts SET data=?, status=?, event_date=?, updated_at=? WHERE id=? AND status=? AND data=? AND link_ver=?")
      .bind(clean, status, d.date || null, ts, id, row.status, row.data, row.link_ver).run();
    if (!changes(update)) return changedContract();
    await log(env, status !== row.status ? 'contract.issued' : 'contract.updated', id, 'admin', { id, type: d.type });
    return json({ ok: true, id });
  }
  const next = await uniqueRef(env, 'rental_contracts', 'id', 'RC');
  const safeData = "CASE WHEN json_valid(data) THEN data ELSE '{}' END";
  const insert = await env.DB.prepare(`INSERT INTO rental_contracts (id,status,link_ver,data,terms_version,event_date,created_at,updated_at)
    SELECT ?,?,1,?,?,?,?,? WHERE NOT EXISTS (
      SELECT 1 FROM rental_contracts WHERE status<>'void' AND json_extract(${safeData},'$.type')=? AND (
        (?<>'' AND json_extract(${safeData},'$.amends')=?) OR (?='' AND ?<>'' AND json_extract(${safeData},'$.source.ref')=?)
      )
    ) AND (?='' OR EXISTS(SELECT 1 FROM rental_contracts WHERE id=? AND status='signed'))`)
    .bind(next, status, clean, CD.SERVICE_TERMS_VERSION, d.date || null, ts, ts, d.type, d.amends || '', d.amends || '', d.amends || '',
      source?.ref || '', source?.ref || '', d.amends || '', d.amends || '').run();
  if (!changes(insert)) return err('이미 같은 내역으로 만든 계약서 또는 변경 계약이 있습니다. 목록에서 확인해 주세요.', 409, 'DUPLICATE');
  await log(env, status === 'ready' ? 'contract.issued' : 'contract.created', next, 'admin', { id: next, type: d.type, amends: d.amends || '' });
  return json({ ok: true, id: next });
}

async function adminAction(request, env, action) {
  let d; try { d = await readJson(request, 8 * 1024); } catch (e) { return err(e.message); }
  const id = str(d.id, 20).toUpperCase(), row = validId(id) && await byId(env, id);
  if (!row) return err('계약서를 찾을 수 없습니다.', 404, 'NOT_FOUND');
  if (action === 'void') {
    if (row.status === 'void') return json({ ok: true });
    await env.DB.prepare("UPDATE rental_contracts SET status = 'void', updated_at = ? WHERE id = ?").bind(now(), id).run();
    await log(env, 'contract.void', row.booking_code || id, 'admin', { id, was: row.status });
    return json({ ok: true });
  }
  if (action === 'relink') {
    if (row.status !== 'ready') return err('서명 대기 중인 계약서만 링크를 다시 만들 수 있습니다.', 409, 'LOCKED');
    const updated = await env.DB.prepare("UPDATE rental_contracts SET link_ver = link_ver + 1, viewed_at = NULL, sent_at = NULL, updated_at = ? WHERE id = ? AND status='ready' AND link_ver=?").bind(now(), id, row.link_ver).run();
    if (!changes(updated)) return changedContract();
    return json({ ok: true, link: await linkOf(env, await byId(env, id)) });
  }
  if (action === 'sent' && row.status === 'draft') return err('먼저 계약서를 발급해 주세요.', 409, 'NOT_ISSUED');
  if (action === 'sent') { await env.DB.prepare('UPDATE rental_contracts SET sent_at = COALESCE(sent_at, ?) WHERE id = ?').bind(now(), id).run(); return json({ ok: true }); }
  if (action === 'send') {
    if (row.status !== 'ready') return err('서명 대기 중인 계약서만 보낼 수 있습니다.', 409, 'LOCKED');
    const data = parse(row.data), key = await linkKey(env, row.id, row.link_ver), url = 'https://megaspot.kr/contract/#id=' + row.id + '&k=' + key;
    if (d.channel === 'email') {
      const to = str(d.to, 80) || (data.renter || {}).email;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to || '')) return err('받는 사람 이메일 주소를 확인해 주세요.');
      if (!emailReady(env)) return err('이메일 발송 설정(RESEND_API_KEY·MAIL_FROM)이 없습니다. ‘메일 프로그램으로 보내기’를 써 주세요.', 409, 'EMAIL_OFF');
      if (await limited(env, 'ct-mail:' + id, 5, 60)) return tooManyErr();
      let r; try { r = await sendEmail(env, to, contractEmail(row, data, url)); } catch { r = { status: 'unknown', error: '이메일 응답을 확인할 수 없습니다.' }; }
      if (r.status === 'failed') return err(r.error, 502, 'SEND_FAILED');
      await env.DB.prepare('UPDATE rental_contracts SET sent_at = COALESCE(sent_at, ?) WHERE id = ?').bind(now(), id).run();
      await log(env, 'contract.email', row.booking_code || id, 'admin', { id, status: r.status });
      return json({ ok: true, results: [{ receiver: to.replace(/^(.).*(@.*)$/, '$1***$2'), status: r.status, note: r.error || '' }] });
    }
    if (CD.isService(data)) return err('식음료·MC 계약서는 링크 또는 이메일로 보내 주세요.', 409, 'TEMPLATE_UNAVAILABLE');
    const allowed = (await receivers(env, row, data)).map(x => x.phone);
    const want = [...new Set((Array.isArray(d.receivers) ? d.receivers : []).map(mobilePhone).filter(Boolean))];
    if (!want.length) return err('보낼 번호를 골라 주세요.');
    if (want.some(p => !allowed.includes(p))) return err('예약·문의·계약서에 등록된 번호로만 보낼 수 있습니다.', 403, 'NOT_CONTACT');
    const results = [];
    for (const phone of want) {
      const recent = await env.DB.prepare("SELECT 1 FROM contract_messages WHERE contract_id = ? AND receiver_hash = ? AND status IN ('sending','accepted','unknown') AND created_at >= datetime('now', '-2 minutes') LIMIT 1").bind(id, await sha256('contract-receiver:' + phone)).first();
      if (recent) { results.push({ receiver: maskPhone(phone), status: 'skipped', note: '2분 안에 이미 보냈습니다.' }); continue; }
      const r = await contractKakao.send(env, { refId: id, bookingCode: row.booking_code, receiver: phone, name: (data.renter || {}).rep || (data.renter || {}).name, vars: contractVars(row, data, key), actor: 'admin' });
      if (r.error && r.code === 'KAKAO_OFF') return err(r.error, 409, 'KAKAO_OFF');
      results.push(r.error ? { receiver: r.receiver || maskPhone(phone), status: 'failed', note: r.error } : { receiver: r.receiver, status: r.status, note: r.note || '' });
    }
    if (results.some(x => x.status === 'accepted' || x.status === 'unknown')) await env.DB.prepare('UPDATE rental_contracts SET sent_at = COALESCE(sent_at, ?) WHERE id = ?').bind(now(), id).run();
    await log(env, 'contract.kakao', row.booking_code || id, 'admin', { id, results: results.map(x => x.status) });
    return json({ ok: true, results, messages: await contractKakao.messages(env, id) });
  }
  return err('알 수 없는 요청입니다.');
}
async function settingsRoute(request, env, method) {
  if (method === 'POST') { let d; try { d = await readJson(request, 8 * 1024); } catch (e) { return err(e.message); } await saveSettings(env, d); }
  const seals = await sealImages(env);
  return json({ ok: true, ...(await contractSettings(env)), seal: seals.common, seals, companies: CD.COMPANIES.map(([key, c]) => ({ key, company: c.company, bizno: c.bizno })), defaults: { operator: CD.OPERATOR, bank: CD.BANK }, email: { ready: emailReady(env), from: env.MAIL_FROM || '' } });
}
async function sealRoute(request, env) {
  let d; try { d = await readJson(request, 240 * 1024); } catch (e) { return err(e.message); }
  const r = await saveSeal(env, d.image || '', str(d.company, 10)); if (r.error) return err(r.error);
  const seals = await sealImages(env);
  return json({ ok: true, seal: seals.common, seals });
}
async function kakaoRoute(request, env, method) {
  const K = contractKakao;
  const out = async extra => json({ ok: true, ...(await K.state(env)), template: { ...CONTRACT_TEMPLATE, subject: CONTRACT_SUBJECT, vars: templateVars(CONTRACT_TEMPLATE) }, relay_env: 'ALIGO_MEMBER_TEMPLATE_CODES', tests: await K.tests(env), ...(extra || {}) });
  if (method === 'GET') return out();
  let d; try { d = await readJson(request, 4 * 1024); } catch (e) { return err(e.message); }
  const a = str(d.action, 20);
  if (a === 'save') { const r = await K.save(env, { code: d.code }); return r.error ? err(r.error) : out(); }
  if (a === 'check') { const r = await K.check(env); return out({ check: r }); }
  if (a === 'confirm') { const r = await K.markTested(env); return r.error ? err(r.error, 409) : out(); }
  if (a === 'test') {
    const phone = mobilePhone(d.receiver); if (!phone) return err('시험 메시지를 받을 운영자 휴대폰 번호를 적어 주세요.');
    const st = await K.state(env);
    if (!st.live) return err('서버의 알림톡 발송이 꺼져 있습니다. 발송 설정을 확인해 주세요.', 409, 'KAKAO_OFF');
    if (!st.approved) return err('승인 확인을 먼저 통과해야 시험 발송을 할 수 있습니다.', 409, 'KAKAO_OFF');
    if (await tooMany(env, 'ct-kakao-test', 1, 1)) return err('시험 발송은 1분에 한 번만 할 수 있습니다.', 429, 'TOO_MANY');
    try { await hit(env, 'ct-kakao-test', 1); } catch {}
    const r = await K.send(env, { receiver: phone, name: '운영자', vars: sampleContractVars(), actor: 'test', test: true });
    if (r.error) return err(r.error, r.status || 400, r.code || 'SEND_FAILED');
    return out({ result: r });
  }
  return err('알 수 없는 요청입니다.');
}

async function admin(request, env, url, route, method) {
  const denied = await requireAdmin(request, env); if (denied) return denied;
  if (method === 'GET' && route === 'list') return list(env, url);
  if (method === 'GET' && route === 'sources') return sources(env, url);
  if (method === 'GET' && route === 'prefill') return prefill(env, url);
  if (method === 'GET' && route === 'detail') return detail(env, url);
  if (method === 'GET' && ['service-sources', 'service-prefill'].includes(route)) return searchService(env, url, route);
  if (method === 'POST' && route === 'service-save') return saveService(request, env);
  if (method === 'POST' && route === 'save') return save(request, env);
  if (method === 'POST' && ['void', 'relink', 'sent', 'send'].includes(route)) return adminAction(request, env, route);
  if (route === 'settings' && (method === 'GET' || method === 'POST')) return settingsRoute(request, env, method);
  if (method === 'POST' && route === 'seal') return sealRoute(request, env);
  if (route === 'kakao' && (method === 'GET' || method === 'POST')) return kakaoRoute(request, env, method);
  return err('찾을 수 없는 요청입니다.', 404, 'NOT_FOUND');
}

export async function onRequest({ request, env, params }) {
  if (!hasDb(env)) return err('데이터베이스가 연결되어 있지 않습니다.', 503, 'NO_DB');
  const url = new URL(request.url), seg = (Array.isArray(params.path) ? params.path : [params.path]).filter(Boolean), m = request.method;
  if (m === 'POST' && !sameOrigin(request)) return err('잘못된 요청입니다.', 403, 'ORIGIN');
  try {
    if (seg[0] === 'admin') return await admin(request, env, url, seg[1] || '', m);
    if (m === 'GET' && seg[0] === 'view') return await view(request, env, url);
    if (m === 'POST' && seg[0] === 'sign') return await sign(request, env);
    if (m === 'POST' && seg[0] === 'invite') return await makeInvite(request, env);
  } catch (e) {
    return err('처리 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.', 500, 'SERVER');
  }
  return err('찾을 수 없는 요청입니다.', 404, 'NOT_FOUND');
}
