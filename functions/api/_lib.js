import { SCHEMA } from './_schema.js';   // schema.sql 에서 자동 생성 (tools/build_site.py)
// 공통 유틸 — Cloudflare Pages Functions (D1 바인딩 이름: DB, 운영자 키: ADMIN_KEY)
export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });
}
export function err(message, status = 400, code = 'ERR') { return json({ ok: false, error: message, code }, status); }
export function hasDb(env) { return !!(env && env.DB && typeof env.DB.prepare === 'function'); }
export async function readJson(request, maxBytes = 64 * 1024) {
  const text = await request.text();
  if (text.length > maxBytes) throw new Error('요청이 너무 큽니다.');
  try { return JSON.parse(text || '{}'); } catch { throw new Error('잘못된 요청 형식입니다.'); }
}
export function str(v, max = 500) { if (v == null) return ''; return String(v).trim().slice(0, max); }
export function num(v) { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; }
export function inquiryHeadcount(value) {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value.trim())) ? Number(value) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : NaN;
}
export function tableSetupCount(value, pricing) {
  const count = inquiryHeadcount(value?.count);
  const unitPrice = pricing?.options.find(option => option.id === 'table_setup')?.price;
  return count > 0 && Number.isSafeInteger(count * unitPrice) ? count : null;
}
export function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
  const [y, m, d] = s.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;  // 2026-13-01 같은 날짜는 거부
}
export function now() { return new Date().toISOString().slice(0, 19).replace('T', ' '); }
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function makeRef(prefix = 'MS') {
  const d = new Date(); const yymm = String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0');
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  let r = ''; for (const b of bytes) r += ALPHABET[b % ALPHABET.length];
  return `${prefix}-${yymm}-${r}`;
}
export async function uniqueRef(env, table, column, prefix) {
  for (let i = 0; i < 6; i++) {
    const ref = makeRef(prefix);
    const row = await env.DB.prepare(`SELECT 1 AS x FROM ${table} WHERE ${column} = ?`).bind(ref).first();
    if (!row) return ref;
  }
  throw new Error('번호 생성에 실패했습니다. 다시 시도해 주세요.');
}
export async function log(env, kind, ref, actor, detail) {
  try { await env.DB.prepare('INSERT INTO event_log (kind, ref, actor, detail, created_at) VALUES (?,?,?,?,?)').bind(kind, ref || '', actor || 'system', typeof detail === 'string' ? detail : JSON.stringify(detail || {}), now()).run(); } catch {}
}

// ---------- 회원 (이메일·비밀번호 로그인) ----------
// 비밀번호는 PBKDF2-SHA256(10만 회, 무작위 솔트)로 바꿔 저장하고 원문은 어디에도 남기지 않습니다.
// 로그인 상태는 HttpOnly 쿠키(ms_session)로 유지하고, DB에는 토큰의 해시만 저장합니다.
// ms_in=1 쿠키는 화면에서 '마이페이지' 버튼을 보여 주기 위한 표시일 뿐이며 권한과는 관계없습니다.
const PBKDF2_ITER = 100000;   // Cloudflare Workers 의 PBKDF2 상한
export const SESSION_DAYS = 30;
// 직영 공간 — 문의·예약·달력·후기의 space_id 는 이 목록 안의 값만 씁니다 ('request' 는 맞춤 공간 요청)
export const SPACES = { 'megaspot-gundae': '메가스팟 건대 1호', 'megaspot-gundae-2': '메가스팟 건대 2호' };
export const DEFAULT_SPACE = 'megaspot-gundae';
// 오픈 전 공간: 오픈일 이전 이용일은 예약 신청을 받지 않습니다 (2호 · 2026-11-13 오픈)
export const SPACE_OPENING = { 'megaspot-gundae-2': '2026-11-13' };
export function spaceOk(v, fallback = DEFAULT_SPACE) { const s = str(v, 60); return Object.prototype.hasOwnProperty.call(SPACES, s) ? s : fallback; }
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function pbkdf2(password, salt, iter) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
}
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${PBKDF2_ITER}$${b64(salt)}$${b64(await pbkdf2(password, salt, PBKDF2_ITER))}`;
}
export async function verifyPassword(password, stored) {
  const p = String(stored || '').split('$'); if (p.length !== 4 || p[0] !== 'pbkdf2') return false;
  const want = unb64(p[3]); const got = new Uint8Array(await pbkdf2(password, unb64(p[2]), +p[1]));
  if (got.length !== want.length) return false;
  let diff = 0; for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  return diff === 0;
}
export function randomToken(bytes = 32) {
  return b64(crypto.getRandomValues(new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function sha256(s) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export function later(days) { return new Date(Date.now() + days * 864e5).toISOString().slice(0, 19).replace('T', ' '); }
export function getCookie(request, name) {
  const m = (request.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}
export function sessionCookies(token, days = SESSION_DAYS) {
  const age = days > 0 ? days * 86400 : 0;
  return [
    `ms_session=${token}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`,
    `ms_in=${age ? 1 : ''}; Path=/; Max-Age=${age}; Secure; SameSite=Lax`
  ];
}
export function withCookies(res, cookies) { for (const c of cookies) res.headers.append('set-cookie', c); return res; }
export function isEmail(s) { return /^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$/.test(s || '') && s.length <= 120; }
export function clientIp(request) { return request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'unknown'; }
// 다른 사이트에서 회원 기능을 대신 호출하지 못하게, 브라우저가 보내는 Origin 이 이 사이트와 같은지 확인합니다.
export function sameOrigin(request) {
  const o = request.headers.get('origin'); if (!o) return true;
  try { return new URL(o).host === new URL(request.url).host; } catch { return false; }
}
export async function getMember(request, env) {
  const token = getCookie(request, 'ms_session'); if (!token || !hasDb(env)) return null;
  const row = await env.DB.prepare('SELECT m.id, m.email, m.name, m.phone, m.org, m.agree_marketing, m.status, m.created_at FROM sessions s JOIN members m ON m.id = s.member_id WHERE s.token_hash = ? AND s.expires_at > ?')
    .bind(await sha256(token), now()).first();
  return row && row.status === 'active' ? row : null;
}
// 짧은 시간 안에 같은 요청이 너무 많으면 막습니다 (비밀번호 대입·무더기 가입 방지).
export async function tooMany(env, key, limit, minutes) {
  const row = await env.DB.prepare('SELECT count, window_start FROM auth_attempts WHERE key = ?').bind(key).first();
  const since = new Date(Date.now() - minutes * 6e4).toISOString().slice(0, 19).replace('T', ' ');
  if (!row || row.window_start < since) return false;
  return row.count >= limit;
}
export async function hit(env, key, minutes) {
  const since = new Date(Date.now() - minutes * 6e4).toISOString().slice(0, 19).replace('T', ' ');
  const row = await env.DB.prepare('SELECT count, window_start FROM auth_attempts WHERE key = ?').bind(key).first();
  if (!row || row.window_start < since) await env.DB.prepare('INSERT INTO auth_attempts (key, count, window_start) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start').bind(key, now()).run();
  else await env.DB.prepare('UPDATE auth_attempts SET count = count + 1 WHERE key = ?').bind(key).run();
}
export async function clearHits(env, key) { await env.DB.prepare('DELETE FROM auth_attempts WHERE key = ?').bind(key).run(); }

// ---------- 표 자동 생성 ----------
let schemaReady = false;
// 이미 만들어진 표에 나중에 추가한 칸 — 칸이 이미 있으면 오류가 나므로 하나씩 실행하고 오류는 무시합니다.
const MIGRATIONS = [
  'ALTER TABLE planning_requests ADD COLUMN brief TEXT',   // 행사 브리프 (2026-12-15)
  'ALTER TABLE planning_requests ADD COLUMN work TEXT',    // 견적·준비 일정·담당자 기록 (2026-12-15)
  'ALTER TABLE rental_contracts ADD COLUMN operator_seal TEXT',   // 서명 순간의 운영자 도장 (2026-12-01)
  'ALTER TABLE payapp_payments ADD COLUMN merchant_userid TEXT',
  'ALTER TABLE host_billing_pay ADD COLUMN merchant_userid TEXT',
  'ALTER TABLE transaction_notifications ADD COLUMN booking_snapshot TEXT',
  'ALTER TABLE payment_links ADD COLUMN inquiry_ref TEXT',
  'ALTER TABLE payment_links ADD COLUMN inquiry_snapshot TEXT',
  'ALTER TABLE bookings ADD COLUMN amount INTEGER',
  'ALTER TABLE bookings ADD COLUMN start_h INTEGER',
  'ALTER TABLE bookings ADD COLUMN end_h INTEGER',
  'ALTER TABLE bookings ADD COLUMN confirm_doc TEXT',  // 예약확정서 (2026-10-22)
  'ALTER TABLE host_applications ADD COLUMN kind TEXT',   // 입점 상담·공간 등록·광고 문의 구분 (2026-10-24)
  'ALTER TABLE host_applications ADD COLUMN memo TEXT',
  'ALTER TABLE host_applications ADD COLUMN updated_at TEXT',
  // 메일 컨택 후속 메일(2026-12-14): 이전 배포본이 시작할 때 다시 만드는 '기회·주소당 1통' 인덱스를 지웁니다.
  // 남아 있으면 2·3차 후속 메일이 같은 기회·주소라서 예약되지 않습니다. 대신 idx_sales_outreach_touch_step(단계별 1통)을 씁니다.
  'DROP INDEX IF EXISTS idx_sales_outreach_first_touch',
  // 시퀀스 템플릿(2026-12-15): 템플릿에 2·3차 후속 메일 문안을 함께 저장합니다.
  "ALTER TABLE sales_outreach_templates ADD COLUMN followups TEXT NOT NULL DEFAULT '[]'"
];
export async function ensureSchema(env) {
  if (schemaReady || !hasDb(env)) return;
  let done = false;
  if (typeof env.DB.batch === 'function') {
    try { await env.DB.batch(SCHEMA.map(s => env.DB.prepare(s))); done = true; } catch {}
  }
  if (!done) for (const s of SCHEMA) { try { await env.DB.prepare(s).run(); } catch {} }
  for (const s of MIGRATIONS) { try { await env.DB.prepare(s).run(); } catch {} }
  schemaReady = true;
}
export const TABLES = ['inquiries', 'admin_inquiry_reads', 'host_applications', 'bookings', 'booking_deposit_checks', 'booking_contacts', 'reservation_payment_checks', 'reservation_payment_scopes', 'reservation_payment_scopes_v2', 'reservation_payment_receipt_requests', 'inquiry_payment_owners', 'reviews', 'calendar_blocks', 'event_log', 'members', 'sessions', 'auth_attempts', 'admin_sessions', 'quotes', 'inquiry_checks', 'orders', 'settings', 'listings', 'meetups', 'meetup_apps', 'ads', 'site_visits', 'catering_orders', 'payapp_payments', 'payapp_refunds', 'payapp_refund_events', 'booking_payment_entries', 'booking_payment_revisions', 'booking_cancellation_revisions', 'booking_cancellation_state', 'booking_reconfirmations', 'parking_sessions', 'parking_orders', 'parking_batches', 'booking_guide_messages', 'booking_guide_previews', 'booking_guide_state', 'booking_guide_events', 'booking_guide_lease', 'booking_portal_links', 'booking_refunds', 'parking_notifications', 'parking_notification_links', 'admin_parking_payment_reads', 'parking_admin_sms', 'deposit_notifications', 'deposit_notification_lease', 'transaction_notifications', 'booking_journey_state', 'booking_payment_schedule', 'hosts', 'host_sessions', 'host_spaces', 'host_photos', 'host_blocks', 'host_bookings', 'hq_addons', 'planning_requests', 'host_stats', 'host_billing', 'host_billing_pay', 'host_notifications', 'member_hosts', 'host_customers', 'member_notes', 'member_consent_log', 'member_campaigns', 'member_campaign_targets', 'host_assist', 'host_assist_files', 'host_assist_chunks', 'host_assist_sessions', 'web_hits', 'web_clicks', 'community_posts', 'community_comments', 'community_reactions', 'community_reports'];
TABLES.push('host_billing_pay_requests');
TABLES.push('payment_links');
TABLES.push('vendor_payout_events');
TABLES.push('invites', 'invite_rsvps');   // 모임 키트 초대장 (2026-11-21)
TABLES.push('invite_messages');   // 초대장 카카오톡 보낸 기록 (2026-11-24)
TABLES.push('rental_contracts', 'contract_messages');   // 공간대관 계약서 (2026-11-24)
TABLES.push('event_cases');   // 행사 사례 (2026-11-25)
TABLES.push('booking_collection_marks', 'booking_collection_logs');   // 수납 관리 (2026-11-26)
TABLES.push('quote_deletions');   // 저장 견적 삭제 (2026-11-26)
TABLES.push('ledger_entries', 'ledger_bookings', 'ledger_revisions', 'ledger_payment_metadata');   // 수납 장부 (2026-11-28)
TABLES.push('talents', 'talent_requests', 'talent_photos');   // MC·아나운서·강사·레크리에이션 섭외 (2026-11-25)
TABLES.push('visit_messages', 'member_booking_links', 'member_social', 'auth_tokens', 'proof_requests');   // 사전답사 메시지 · 예약 연결 · 간편 로그인 · 증빙 요청 (2026-11-25)
TABLES.push('booking_deposit_methods','booking_deposit_card_cancellations');
TABLES.push('crawler_hits');   // 검색봇 방문 기록 (2026-11-23)
TABLES.push('community_photos');   // 커뮤니티 모임 사진 (2026-11-23)
TABLES.push('planning_messages');   // 행사 준비 요청에서 주고받은 글 (2026-12-15)
TABLES.push('instagram_posts', 'instagram_media');   // 인스타그램 새 게시물 (2026-12-31)

// ---------- 관리자 로그인 ----------
// /admin 화면은 ADMIN_KEY 로 로그인하면 HttpOnly 쿠키(ms_admin)를 받아 그 뒤 요청에 씁니다.
// 자동화·점검용으로 X-Admin-Key 헤더도 계속 받습니다.
function keyEq(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0; for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
export function adminKeyOk(key, env) { return keyEq(String(key || ''), String(env.ADMIN_KEY || '')); }
export function adminCookie(token, hours) {
  return `ms_admin=${token}; Path=/api/; Max-Age=${hours > 0 ? Math.round(hours * 3600) : 0}; HttpOnly; Secure; SameSite=Strict`;
}
export async function requireAdmin(request, env) {
  if (!env.ADMIN_KEY) return err('Cloudflare에 ADMIN_KEY가 설정되어 있지 않습니다.', 503, 'NO_ADMIN_KEY');
  const h = request.headers.get('x-admin-key');
  if (h) return adminKeyOk(h, env) ? null : err('관리자 비밀번호가 올바르지 않습니다.', 401, 'UNAUTHORIZED');
  const tok = getCookie(request, 'ms_admin');
  if (!tok) return err('관리자 로그인이 필요합니다.', 401, 'ADMIN_LOGIN');
  const row = await env.DB.prepare('SELECT 1 AS x FROM admin_sessions WHERE token_hash = ? AND expires_at > ?').bind(await sha256(tok), now()).first();
  return row ? null : err('로그인이 만료되었습니다. 다시 로그인해 주세요.', 401, 'ADMIN_LOGIN');
}
export function kstToday(offsetDays = 0) { return new Date(Date.now() + 9 * 3600e3 + offsetDays * 864e5).toISOString().slice(0, 10); }
