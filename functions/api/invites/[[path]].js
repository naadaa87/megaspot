// 모임 키트 — 초대장 API (2026-11-21)
//  GET  /api/invites/view?c=코드                    참석자용 초대장
//  GET  /api/invites/rsvp?c=코드&t=내키              내가 보낸 응답 (고치기용)
//  POST /api/invites/rsvp                           참석 응답 보내기·고치기 { c, t, name, status, party, cars, answer, agree }
//  POST /api/invites/verify                         예약 확인 → 예약 요약 + 이미 만든 초대장
//                                                   { date, time, name, phone } 이용 날짜·시작 시간·예약자 이름·연락처 (2026-11-24)
//                                                   또는 { booking_code, phone_last4 }
//  POST /api/invites/create                         초대장 만들기 { 위 예약 확인 값, ...내용 }
//  POST /api/invites/kakao                          카카오톡으로 받기 { id, k, phone? } — 예약자 본인 번호로만 (관리자가 켜야 동작)
//  GET  /api/invites/manage?id=&k=                  주최자 화면 (응답 명단)
//  POST /api/invites/manage                         주최자 화면 { id, k, action: update | remove | delete, ... }
//  GET  /api/invites/screen?id=&s=                  스크린 도구용 (행사 정보 · 참석 응답한 이름 · 준비 내용)
//  POST /api/invites/screen                         스크린 준비 내용 저장 { id, s, play }
//  /api/invites/admin/*                             관리자 → 모임 초대장 (functions/api/_invites_admin.js)
import { json, err, hasDb, readJson, str, num, now, uniqueRef, log, clientIp, tooMany, hit, kstToday, sameOrigin, sha256 } from '../_lib.js';
import { inviteCode, keyOk, links, cleanInvite, cleanRsvp, cleanPlay, parse, publicInvite, summarize, purge, phaseOf, rsvpOpen,
  VENUES, MAX_RSVPS, cleanLookup, pickBooking, shiftDate, sampleInvite, LIVE_STATUS, manageKey, bookingPhase, bookingPeriod, bookingLastDate } from '../_invites.js';
import { bookingHourSql } from '../_booking_availability.js';
import { bookingPhone2Sql, bookingContacts, contactPhones, mobilePhone } from '../_contacts.js';
import { customerKakao, sendInviteKakao, dateLabel, timeLabel } from '../_invite_kakao.js';
import { inviteAdmin } from '../_invites_admin.js';

// 예약 시간이 비어 있는 예전 예약은 연결된 문의의 시간을 씁니다
export const BK_SQL = `SELECT b.booking_code, b.space_id, b.phone_last4, b.date, ${bookingHourSql('b', 'i', 'start_h')} AS start_h, ${bookingHourSql('b', 'i', 'end_h')} AS end_h, b.headcount, b.status,
  CASE WHEN json_valid(i.data) THEN json_extract(i.data, '$.multiday') END AS multiday
  FROM bookings b LEFT JOIN inquiries i ON i.ref = b.inquiry_ref`;
const tooManyErr = () => err('짧은 시간에 너무 많은 요청이 들어왔습니다. 잠시 후 다시 시도해 주세요.', 429, 'TOO_MANY');
async function limited(env, key, n, min) { try { if (await tooMany(env, key, n, min)) return true; await hit(env, key, min); } catch {} return false; }
const booking = (env, code) => env.DB.prepare(`${BK_SQL} WHERE b.booking_code = ?`).bind(code).first();
const inviteByCode = (env, code) => env.DB.prepare('SELECT * FROM invites WHERE code = ?').bind(code).first();
const inviteById = (env, id) => env.DB.prepare('SELECT * FROM invites WHERE id = ?').bind(id).first();
const LIVE = LIVE_STATUS;

function bookingSummary(bk) {
  return { code: bk.booking_code, space_id: bk.space_id, space_name: (VENUES[bk.space_id] || {}).name || '메가스팟', date: bk.date,
    start_h: bk.start_h ?? null, end_h: bk.end_h ?? null, headcount: bk.headcount ?? null,
    ...(bookingPeriod(bk) ? { multiday_to: bookingPeriod(bk).to, multiday_days: bookingPeriod(bk).days.length } : {}) };
}
// 초대장이 가리키는 예약이 아직 살아 있는지 확인하고, 이용일이 바뀌었으면 보관 기간 계산용 날짜도 맞춥니다
async function liveBooking(env, inv) {
  const bk = await booking(env, inv.booking_code);
  if (!bk || !LIVE.includes(bk.status)) return null;
  // 보관 기간은 마지막 이용일부터 셉니다 (연속 대관은 마지막 날)
  if (bookingLastDate(bk) !== inv.event_date || bk.space_id !== inv.space_id) {
    try { await env.DB.prepare('UPDATE invites SET event_date = ?, space_id = ? WHERE id = ?').bind(bookingLastDate(bk), bk.space_id, inv.id).run(); } catch {}
  }
  return bk;
}
// 예약 확인: 이용 날짜·예약자 연락처(기본, 시작 시간·이름은 적으면 함께 확인) 또는 예약번호·휴대폰 뒷 4자리
async function checkBooking(env, request, d) {
  if (!str(d.booking_code, 20)) return findBooking(env, request, d);
  const code = str(d.booking_code, 20).toUpperCase(), last4 = str(d.phone_last4, 4).replace(/\D/g, '');
  if (!code || last4.length !== 4) return { error: err('예약번호와 예약자 휴대폰 뒷 4자리를 확인해 주세요.') };
  if (await limited(env, 'inv-verify:' + clientIp(request), 12, 10)) return { error: tooManyErr() };
  const bk = await booking(env, code);
  if (!bk || bk.phone_last4 !== last4) return { error: err('예약을 찾지 못했습니다. 예약번호와 예약자 휴대폰 뒷 4자리를 확인해 주세요.', 404, 'NOT_FOUND') };
  return statusCheck(bk);
}
function statusCheck(bk, receiver = '') {
  if (bk.status === 'cancelled') return { error: err('취소된 예약에는 초대장을 만들 수 없습니다.', 410, 'CANCELLED') };
  if (!LIVE.includes(bk.status)) return { error: err('예약이 확정된 뒤에 초대장을 만들 수 있습니다. 확정 안내를 받으신 뒤 다시 시도해 주세요.', 409, 'NOT_CONFIRMED') };
  return { bk, receiver };
}
async function findBooking(env, request, d) {
  const q = cleanLookup(d);
  if (!q) return { error: err('이용 날짜와 예약자 연락처를 적어 주세요.') };
  if (await limited(env, 'inv-verify:' + clientIp(request), 12, 10)) return { error: tooManyErr() };
  const { results } = await env.DB.prepare(`SELECT b.booking_code, b.space_id, b.customer_name, b.phone, b.phone_last4, b.date, b.headcount, b.status,
      ${bookingHourSql('b', 'i', 'start_h')} AS start_h, ${bookingHourSql('b', 'i', 'end_h')} AS end_h, ${bookingPhone2Sql()} AS phone2,
      CASE WHEN json_valid(i.data) THEN json_extract(i.data, '$.multiday') END AS multiday
    FROM bookings b LEFT JOIN inquiries i ON i.ref = b.inquiry_ref
    WHERE (b.date IN (?, ?) OR (b.date < ? AND json_valid(i.data) AND json_extract(i.data, '$.multiday.to') >= ?))
      AND b.space_id IN (${Object.keys(VENUES).map(() => '?').join(',')})`)
    .bind(q.date, shiftDate(q.date, -1), q.date, q.date, ...Object.keys(VENUES)).all();
  // 연속 대관은 기간 중 어느 날짜로 찾아도 맞도록 날마다 펼쳐서 비교합니다 (2026-12-15)
  const rows = (results || []).flatMap(r => { const md = bookingPeriod(r); return md ? md.days.map(x => ({ ...r, date: x.date, start_h: x.start, end_h: x.end, orig: r })) : [r]; });
  const found = pickBooking(rows, q), hit = found && found.r.orig ? { ...found, r: found.r.orig } : found;
  if (!hit) return { error: err('입력하신 이용 날짜와 연락처로 확정된 예약을 찾지 못했습니다. 예약하실 때 적은 연락처와 이용 날짜를 다시 확인해 주세요. 계속 안 되면 예약번호로 찾거나 카카오톡으로 알려 주세요.', 404, 'NOT_FOUND') };
  const r = hit.r;
  return statusCheck({ booking_code: r.booking_code, space_id: r.space_id, phone_last4: r.phone_last4, date: r.date, start_h: r.start_h, end_h: r.end_h, headcount: r.headcount, status: r.status, multiday: r.multiday }, hit.receiver);
}

async function view(env, url) {
  const code = str(url.searchParams.get('c'), 20).toLowerCase();
  if (!code) return err('초대장 주소를 다시 확인해 주세요.', 400, 'BAD_LINK');
  if (code === 'sample') return json({ ok: true, invite: sampleInvite() });
  try { await purge(env); } catch {}
  const inv = await inviteByCode(env, code);
  if (!inv || inv.status !== 'active') return err('초대장을 찾을 수 없습니다. 주소가 바뀌었거나 보관 기간이 끝났을 수 있습니다.', 404, 'NOT_FOUND');
  const bk = await liveBooking(env, inv);
  if (!bk) return err('이 초대장은 더 이상 열 수 없습니다. 주최자에게 문의해 주세요.', 410, 'CLOSED');
  return json({ ok: true, invite: publicInvite(inv, parse(inv.data), bk) });
}

async function myRsvp(env, url) {
  const code = str(url.searchParams.get('c'), 20).toLowerCase(), t = str(url.searchParams.get('t'), 64);
  if (!code || t.length < 16) return json({ ok: true, mine: null });
  const inv = await inviteByCode(env, code); if (!inv) return json({ ok: true, mine: null });
  const r = await env.DB.prepare('SELECT name, status, party, cars, answer, updated_at, created_at FROM invite_rsvps WHERE invite_id = ? AND token_hash = ?').bind(inv.id, await sha256(t)).first();
  return json({ ok: true, mine: r || null });
}

async function rsvp(request, env) {
  let d; try { d = await readJson(request, 8 * 1024); } catch (e) { return err(e.message); }
  if (d.website) return json({ ok: true });
  const code = str(d.c, 20).toLowerCase(), t = str(d.t, 64);
  if (!code || t.length < 16) return err('초대장 주소를 다시 확인해 주세요.', 400, 'BAD_LINK');
  // 회사 사무실처럼 여러 사람이 같은 인터넷 주소로 응답하는 경우를 생각해 넉넉하게 둡니다
  if (await limited(env, 'inv-rsvp:' + code + ':' + clientIp(request), 150, 10)) return tooManyErr();
  const inv = await inviteByCode(env, code);
  if (!inv || inv.status !== 'active') return err('초대장을 찾을 수 없습니다.', 404, 'NOT_FOUND');
  const bk = await liveBooking(env, inv); if (!bk) return err('이 초대장은 더 이상 응답을 받지 않습니다.', 410, 'CLOSED');
  const data = parse(inv.data);
  if (!rsvpOpen(data, bookingPhase(bk))) return err('참석 응답을 받는 기간이 끝났습니다. 주최자에게 직접 알려 주세요.', 409, 'RSVP_CLOSED');
  if (!d.agree) return err('응답 내용을 주최자에게 전달하는 데 동의해 주세요.');
  const r = cleanRsvp(d, data); if (r.error) return err(r.error);
  const th = await sha256(t), ts = now();
  const prev = await env.DB.prepare('SELECT id FROM invite_rsvps WHERE invite_id = ? AND token_hash = ?').bind(inv.id, th).first();
  if (prev) {
    await env.DB.prepare('UPDATE invite_rsvps SET name = ?, status = ?, party = ?, cars = ?, answer = ?, updated_at = ? WHERE id = ?')
      .bind(r.name, r.status, r.party, r.cars, r.answer, ts, prev.id).run();
  } else {
    const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM invite_rsvps WHERE invite_id = ?').bind(inv.id).first();
    if ((c && c.n) >= MAX_RSVPS) return err('응답이 너무 많아 더 받을 수 없습니다. 주최자에게 직접 알려 주세요.', 409, 'FULL');
    await env.DB.prepare('INSERT INTO invite_rsvps (invite_id, token_hash, name, status, party, cars, answer, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(inv.id, th, r.name, r.status, r.party, r.cars, r.answer, ts, ts).run();
  }
  return json({ ok: true, mine: { ...r, updated_at: ts }, updated: !!prev });
}

async function verify(request, env) {
  let d; try { d = await readJson(request, 4 * 1024); } catch (e) { return err(e.message); }
  const c = await checkBooking(env, request, d); if (c.error) return c.error;
  const inv = await env.DB.prepare('SELECT * FROM invites WHERE booking_code = ?').bind(c.bk.booking_code).first();
  const kakao = await customerKakao(env);
  if (inv) return json({ ok: true, booking: bookingSummary(c.bk), kakao, existing: { id: inv.id, title: parse(inv.data).title || '', ...(await links(env, inv)) } });
  if (bookingLastDate(c.bk) < kstToday()) return err('이미 지난 예약에는 새 초대장을 만들 수 없습니다.', 409, 'PAST');
  return json({ ok: true, booking: bookingSummary(c.bk), kakao, existing: null });
}

async function create(request, env) {
  let d; try { d = await readJson(request, 24 * 1024); } catch (e) { return err(e.message); }
  const c = await checkBooking(env, request, d); if (c.error) return c.error;
  const bk = c.bk;
  const old = await env.DB.prepare('SELECT * FROM invites WHERE booking_code = ?').bind(bk.booking_code).first();
  if (old) return json({ ok: true, existing: true, id: old.id, kakao: await customerKakao(env), ...(await links(env, old)) });
  if (bookingLastDate(bk) < kstToday()) return err('이미 지난 예약에는 새 초대장을 만들 수 없습니다.', 409, 'PAST');
  const data = cleanInvite(d, bookingLastDate(bk)); if (data.error) return err(data.error);
  const id = await uniqueRef(env, 'invites', 'id', 'IV');
  let code = inviteCode();
  for (let i = 0; i < 4 && await inviteByCode(env, code); i++) code = inviteCode();
  const ts = now();
  await env.DB.prepare('INSERT INTO invites (id, code, booking_code, space_id, event_date, data, play, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(id, code, bk.booking_code, bk.space_id, bookingLastDate(bk), JSON.stringify(data), null, 'active', ts, ts).run();
  await log(env, 'invite.created', bk.booking_code, 'customer', { id, date: bk.date });
  return json({ ok: true, id, kakao: await customerKakao(env), ...(await links(env, { id, code })) });
}

async function manageGet(env, url, request) {
  const id = str(url.searchParams.get('id'), 20).toUpperCase(), k = str(url.searchParams.get('k'), 40);
  const ipKey = 'inv-manage:' + clientIp(request);
  try { if (await tooMany(env, ipKey, 30, 10)) return tooManyErr(); } catch {}
  if (!(await keyOk(env, id, k))) { try { await hit(env, ipKey, 10); } catch {} return err('관리 링크가 올바르지 않습니다. 예약번호와 휴대폰 뒷 4자리로 다시 열어 주세요.', 403, 'BAD_KEY'); }
  try { await purge(env); } catch {}
  const inv = await inviteById(env, id);
  if (!inv) return err('초대장을 찾을 수 없습니다. 보관 기간이 끝났을 수 있습니다.', 404, 'NOT_FOUND');
  const bk = await liveBooking(env, inv);
  const data = parse(inv.data);
  const { results } = await env.DB.prepare('SELECT id, name, status, party, cars, answer, created_at, updated_at FROM invite_rsvps WHERE invite_id = ? ORDER BY created_at')
    .bind(inv.id).all();
  const rows = results || [];
  return json({ ok: true, id: inv.id, data, booking: bk ? bookingSummary(bk) : null, closed: !bk, kakao: await customerKakao(env),
    invite: bk ? publicInvite(inv, data, bk) : null, rsvps: rows, summary: summarize(rows), ...(await links(env, inv)) });
}

async function managePost(request, env) {
  let d; try { d = await readJson(request, 24 * 1024); } catch (e) { return err(e.message); }
  const id = str(d.id, 20).toUpperCase();
  if (!(await keyOk(env, id, str(d.k, 40)))) return err('관리 링크가 올바르지 않습니다.', 403, 'BAD_KEY');
  const inv = await inviteById(env, id); if (!inv) return err('초대장을 찾을 수 없습니다.', 404, 'NOT_FOUND');
  const ts = now();
  if (d.action === 'update') {
    const bk = await liveBooking(env, inv); if (!bk) return err('예약이 취소되었거나 확인되지 않아 고칠 수 없습니다.', 410, 'CLOSED');
    const data = cleanInvite(d.data || {}, bookingLastDate(bk)); if (data.error) return err(data.error);
    await env.DB.prepare('UPDATE invites SET data = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(data), ts, id).run();
    return json({ ok: true, data });
  }
  if (d.action === 'remove') {
    const rid = num(d.rsvp_id); if (!rid) return err('지울 응답을 골라 주세요.');
    await env.DB.prepare('DELETE FROM invite_rsvps WHERE id = ? AND invite_id = ?').bind(rid, id).run();
    return json({ ok: true });
  }
  if (d.action === 'delete') {
    await env.DB.prepare('DELETE FROM invite_rsvps WHERE invite_id = ?').bind(id).run();
    await env.DB.prepare('DELETE FROM invite_messages WHERE invite_id = ?').bind(id).run();
    await env.DB.prepare('DELETE FROM invites WHERE id = ?').bind(id).run();
    await log(env, 'invite.deleted', inv.booking_code, 'customer', { id });
    return json({ ok: true, deleted: true });
  }
  return err('알 수 없는 요청입니다.');
}

async function screenGet(env, url) {
  const id = str(url.searchParams.get('id'), 20).toUpperCase();
  if (!(await keyOk(env, id, str(url.searchParams.get('s'), 40), 'screen'))) return err('스크린 연결 주소가 올바르지 않습니다.', 403, 'BAD_KEY');
  const inv = await inviteById(env, id); if (!inv) return err('행사 정보를 찾을 수 없습니다. 보관 기간이 끝났을 수 있습니다.', 404, 'NOT_FOUND');
  const bk = await liveBooking(env, inv); if (!bk) return err('예약이 취소되었거나 확인되지 않습니다.', 410, 'CLOSED');
  const data = parse(inv.data);
  // 스크린에는 ‘참석’으로 응답한 이름만 넘깁니다 (인원·차량·답변은 넘기지 않음)
  const { results } = await env.DB.prepare("SELECT name, party FROM invite_rsvps WHERE invite_id = ? AND status = 'yes' ORDER BY created_at").bind(id).all();
  const rows = results || [];
  return json({ ok: true, id, invite: publicInvite(inv, data, bk), attendees: rows.map(r => r.name), people: rows.reduce((a, r) => a + (r.party || 0), 0),
    play: cleanPlay(parse(inv.play)), public_url: '/invite/?c=' + inv.code });
}

async function screenPost(request, env) {
  let d; try { d = await readJson(request, 72 * 1024); } catch (e) { return err(e.message); }
  const id = str(d.id, 20).toUpperCase();
  if (!(await keyOk(env, id, str(d.s, 40), 'screen'))) return err('스크린 연결 주소가 올바르지 않습니다.', 403, 'BAD_KEY');
  if (await limited(env, 'inv-screen:' + id, 120, 10)) return tooManyErr();
  const inv = await inviteById(env, id); if (!inv) return err('행사 정보를 찾을 수 없습니다.', 404, 'NOT_FOUND');
  const play = cleanPlay(d.play);
  const body = JSON.stringify(play);
  if (body.length > 64 * 1024) return err('준비 내용이 너무 많습니다. 문제 수를 줄여 주세요.');
  await env.DB.prepare('UPDATE invites SET play = ?, updated_at = ? WHERE id = ?').bind(body, now(), id).run();
  return json({ ok: true, play });
}

// 카카오톡 문구에 들어갈 값 (관리자 발송과 같이 씁니다)
export async function kakaoVars(env, inv, bk, customerName) {
  return { 고객명: str(customerName, 20) || '예약자', 모임이름: parse(inv.data).title || '모임', 공간명: (VENUES[bk.space_id] || {}).name || '메가스팟',
    이용일: bookingPeriod(bk) ? dateLabel(bookingPeriod(bk).from) + ' ~ ' + dateLabel(bookingPeriod(bk).to).replace(/^\d+년 /, '') : dateLabel(bk.date),
    이용시간: (bookingPeriod(bk) ? '매일 ' : '') + timeLabel(bk.start_h, bk.end_h), 초대장코드: inv.code, 관리번호: inv.id, 관리키: await manageKey(env, inv.id) };
}
// 카카오톡으로 받기: 관리 링크를 가진 주최자가 예약자 본인 번호로 받습니다. 예약에 없는 번호로는 보내지 않습니다.
async function kakaoSelf(request, env) {
  let d; try { d = await readJson(request, 4 * 1024); } catch (e) { return err(e.message); }
  const id = str(d.id, 20).toUpperCase();
  if (await limited(env, 'inv-kakao-ip:' + clientIp(request), 10, 60)) return tooManyErr();
  if (!(await keyOk(env, id, str(d.k, 40)))) return err('관리 링크가 올바르지 않습니다.', 403, 'BAD_KEY');
  if (!(await customerKakao(env)).ready) return err('지금은 카카오톡으로 보내 드릴 수 없습니다. 초대장 주소를 복사하거나 PDF로 내려받아 주세요.', 409, 'KAKAO_OFF');
  const inv = await inviteById(env, id); if (!inv) return err('초대장을 찾을 수 없습니다.', 404, 'NOT_FOUND');
  const bk = await liveBooking(env, inv); if (!bk) return err('예약이 취소되었거나 확인되지 않아 보낼 수 없습니다.', 410, 'CLOSED');
  const c = await bookingContacts(env, bk.booking_code), phones = contactPhones(c), want = mobilePhone(d.phone);
  const receiver = want && phones.includes(want) ? want : mobilePhone(c && c.phone);
  if (!receiver) return err('예약에 카카오톡을 받을 수 있는 휴대폰 번호가 없습니다. 메가스팟에 문의해 주세요.', 409, 'NO_PHONE');
  if (await tooMany(env, 'inv-kakao:' + id, 3, 1440)) return err('카카오톡은 하루에 세 번까지 보내 드립니다. 받은 메시지를 확인해 주세요.', 429, 'TOO_MANY');
  try { await hit(env, 'inv-kakao:' + id, 1440); } catch {}
  const r = await sendInviteKakao(env, { inviteId: id, bookingCode: bk.booking_code, receiver, name: c.customer_name, vars: await kakaoVars(env, inv, bk, c.customer_name), actor: 'host' });
  if (r.error) return err(r.error, r.status || 400, r.code || 'SEND_FAILED');
  await log(env, 'invite.kakao', bk.booking_code, 'customer', { id, status: r.status });
  return json({ ok: true, receiver: r.receiver, status: r.status });
}

export async function onRequest({ request, env, params }) {
  if (!hasDb(env)) return err('데이터베이스가 연결되어 있지 않습니다.', 503, 'NO_DB');
  const url = new URL(request.url);
  const seg = (Array.isArray(params.path) ? params.path : [params.path]).filter(Boolean);
  const route = seg[0] || '', m = request.method;
  if (m === 'POST' && !sameOrigin(request)) return err('잘못된 요청입니다.', 403, 'ORIGIN');
  try {
    if (m === 'GET' && route === 'view') return await view(env, url);
    if (m === 'GET' && route === 'rsvp') return await myRsvp(env, url);
    if (m === 'POST' && route === 'rsvp') return await rsvp(request, env);
    if (m === 'POST' && route === 'verify') return await verify(request, env);
    if (m === 'POST' && route === 'create') return await create(request, env);
    if (m === 'GET' && route === 'manage') return await manageGet(env, url, request);
    if (m === 'POST' && route === 'manage') return await managePost(request, env);
    if (m === 'GET' && route === 'screen') return await screenGet(env, url);
    if (m === 'POST' && route === 'screen') return await screenPost(request, env);
    if (m === 'POST' && route === 'kakao') return await kakaoSelf(request, env);
    if (route === 'admin') return await inviteAdmin({ request, env, url, seg: seg.slice(1), method: m, helpers: { booking, liveBooking, bookingSummary, kakaoVars } });
  } catch (e) {
    return err('처리 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.', 500, 'SERVER');
  }
  return err('찾을 수 없는 요청입니다.', 404, 'NOT_FOUND');
}
