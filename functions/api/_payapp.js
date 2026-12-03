// PayApp REST 요청과 서버 통보 검증. 키·통보 원문은 브라우저나 로그에 보내지 않습니다.
import { sha256 } from './_lib.js';

const ACCOUNT_PREFIXES = { legacy: 'PAYAPP_', jiyu: 'PAYAPP_JIYU_' };
function accountConfig(env, account) {
  const prefix = Object.hasOwn(ACCOUNT_PREFIXES, account) ? ACCOUNT_PREFIXES[account] : null;
  const value = name => prefix && typeof env[prefix + name] === 'string' ? env[prefix + name].trim() : '';
  const C = { account, userid: value('USERID'), linkkey: value('LINKKEY'),
    linkval: value('LINKVAL'), requestkey: value('REQUESTKEY') };
  C.configured = !!(C.userid && C.linkkey && C.linkval && C.requestkey);
  C.live = C.configured && env.PAYAPP_ENABLED !== '0';
  return C;
}
export function payappConfig(env) {
  const account = env.PAYAPP_ACTIVE_ACCOUNT == null ? 'legacy'
    : typeof env.PAYAPP_ACTIVE_ACCOUNT === 'string' ? env.PAYAPP_ACTIVE_ACCOUNT.trim() : '';
  const C = accountConfig(env, account), legacy = accountConfig(env, 'legacy'), jiyu = accountConfig(env, 'jiyu');
  // 구계정 통보를 유지할 수 없거나 판매자 구분이 모호하면 새 결제를 만들지 않습니다.
  if ((legacy.userid && legacy.userid === jiyu.userid) || (account === 'jiyu' && !legacy.configured)) {
    C.configured = false; C.live = false;
  }
  return C;
}
// 전환 후에도 기존 결제·취소 통보는 원래 판매자의 키로 검증합니다.
export function payappFeedbackConfig(env, f) {
  if (!f || typeof f.userid !== 'string' || !f.userid) return null;
  const matches = Object.keys(ACCOUNT_PREFIXES).map(account => accountConfig(env, account))
    .filter(C => C.userid && C.userid === f.userid);
  return matches.length === 1 && matches[0].configured ? matches[0] : null;
}
// 판매자 정보가 없던 과거 행은 legacy 계정에만 귀속시킵니다.
export function payappMerchantMatches(env, storedUserId, C) {
  if (!C?.configured || !C.userid) return false;
  if (typeof storedUserId === 'string' && storedUserId) return storedUserId === C.userid;
  if (storedUserId != null && storedUserId !== '') return false;
  const legacyUserId = typeof env.PAYAPP_USERID === 'string' ? env.PAYAPP_USERID.trim() : '';
  return !!legacyUserId && legacyUserId === C.userid;
}
export function kstStamp(ms = Date.now()) {
  return new Date(ms + 9 * 3600e3).toISOString().slice(0, 19).replace(/[-:T]/g, '');
}
export function equalSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || a.length !== b.length) return false;
  let diff = 0; for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
export function payappUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.port || !(u.hostname === 'payapp.kr' || u.hostname.endsWith('.payapp.kr'))) return null;
    return u.href;
  } catch { return null; }
}
async function requestPayapp(C, cmd, fields) {
  const requestdate = kstStamp();
  const body = new URLSearchParams({ ...fields, cmd, userid: C.userid,
    linkkey: C.linkkey, requestdate, hash: await sha256(C.userid + requestdate + C.requestkey) });
  const response = await fetch('https://api.payapp.kr/oapi/v2', { method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' }, body,
    // Workers는 redirect:error를 지원하지 않습니다. 리다이렉트는 따라가지 않고 상태를 검증합니다.
    redirect: 'manual', signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error('PAYAPP_HTTP');
  return new URLSearchParams(await response.text());
}
export async function requestPayment(C, fields) {
  const r = await requestPayapp(C, 'payrequest', fields);
  if (r.get('state') !== '1') return { ok: false, code: r.get('errno') || 'PAYAPP_REJECTED' };
  const mulNo = r.get('mul_no') || '', payurl = payappUrl(r.get('payurl'));
  if (!/^\d{1,30}$/.test(mulNo) || !payurl) throw new Error('PAYAPP_RESPONSE');
  return { ok: true, mulNo, payurl };
}
export async function cancelPendingPayment(C, mulNo) {
  if (!/^\d{1,30}$/.test(mulNo || '')) throw new Error('PAYAPP_TRANSACTION');
  // PayApp enforces ready mode against its own state, including races with approval.
  const result = await requestPayapp(C, 'paycancel', {
    mul_no: mulNo, cancelmode: 'ready', partcancel: '0', cancelmemo: '메가스팟 담당자 결제 요청 취소'
  });
  const state = result.get('state');
  if (state !== '0' && state !== '1') throw new Error('PAYAPP_RESPONSE');
  return state === '1';
}
export async function validFeedback(C, f) {
  if (!C.configured || !equalSecret(f.userid, C.userid) || !equalSecret(f.linkkey, C.linkkey) || !equalSecret(f.linkval, C.linkval)) return false;
  const stamp = f.responsedate || '';
  if (!/^\d{14}$/.test(stamp)) return false;
  const iso = `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}T${stamp.slice(8, 10)}:${stamp.slice(10, 12)}:${stamp.slice(12, 14)}+09:00`;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms) || kstStamp(ms) !== stamp || Math.abs(Date.now() - ms) > 15 * 60e3) return false;
  return equalSecret((f.hash || '').toLowerCase(), await sha256(C.userid + stamp + C.requestkey));
}
