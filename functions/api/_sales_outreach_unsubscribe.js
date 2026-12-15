import { PROPOSAL, proposalLinkLine } from './_sales_outreach_proposal.js';
import { stopRecipientFollowups } from './_sales_outreach_stop.js';
const path = '/api/sales-outreach-unsubscribe';
const shortPath = '/u/';
const tokenPattern = /^([a-z0-9-]{1,64})\.([A-Za-z0-9_-]{43})$/i;
// Short form used in new mails: base64url(job UUID bytes) + base64url(first 16 bytes of the HMAC). 22 + 22 characters.
const shortPattern = /^([A-Za-z0-9_-]{22})([A-Za-z0-9_-]{22})$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = new TextEncoder();

function setting(value, max) {
  const result = typeof value === 'string' ? value.trim() : '';
  return result.length <= max && !/[\u0000-\u001f\u007f]/.test(result) ? result : '';
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64url(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64 + '='.repeat((4 - base64.length % 4) % 4)), byte => byte.charCodeAt(0));
}

function uuidBytes(id) {
  return Uint8Array.from(id.replace(/-/g, '').match(/../g), pair => parseInt(pair, 16));
}

function uuidText(bytes) {
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function decodeKey(value) {
  if (!/^[A-Za-z0-9_-]{43}=?$/.test(value || '')) return null;
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '') + '=';
  const bytes = Uint8Array.from(atob(base64), byte => byte.charCodeAt(0));
  return bytes.length === 32 ? bytes : null;
}

export function outreachPublicIdentity(env) {
  const name = setting(env.SALES_OUTREACH_SENDER_NAME, 100);
  const email = setting(env.SALES_OUTREACH_SENDER_EMAIL, 254);
  const phone = setting(env.SALES_OUTREACH_SENDER_PHONE, 40);
  const address = setting(env.SALES_OUTREACH_SENDER_ADDRESS, 240);
  if (!name || !address || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) || !/^\+?[0-9() -]{7,40}$/.test(phone) || phone.replace(/\D/g, '').length < 7 || !decodeKey(env.SALES_OUTREACH_TOKEN_KEY)) return null;
  let url;
  try { url = new URL(env.SALES_OUTREACH_ORIGIN || 'https://megaspot.kr'); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
  return { name, contact: `이메일 ${email} · 전화 ${phone} · 주소 ${address}`, origin: url.origin };
}

async function signKey(env) {
  const bytes = decodeKey(env.SALES_OUTREACH_TOKEN_KEY);
  if (!bytes) return null;
  const material = await crypto.subtle.importKey('raw', bytes, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: text.encode('megaspot-sales-outreach'), info: text.encode('unsubscribe-v1') }, material,
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

function signedText(id) {
  return text.encode(`unsubscribe:${id}`);
}

// Signed per-job unsubscribe link. The same link goes in the mail body and in the List-Unsubscribe header.
export async function outreachUnsubscribeLink(env, id) {
  const identity = outreachPublicIdentity(env);
  const key = await signKey(env);
  if (!identity || !key || !/^[a-z0-9-]{1,64}$/i.test(id || '')) throw new Error('OUTREACH_SENDER_UNCONFIGURED');
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, signedText(id)));
  if (UUID.test(id)) return `${identity.origin}${shortPath}${base64url(uuidBytes(id))}${base64url(signature.slice(0, 16))}`;
  return `${identity.origin}${path}?t=${id}.${base64url(signature)}`;
}

export async function campaignGmailContent(env, { id, subject, body }, { proposalLink = false } = {}) {
  const identity = outreachPublicIdentity(env);
  const link = await outreachUnsubscribeLink(env, id);
  // The subject goes as written: proposal mail has no '(광고)' prefix since 2026-12-15. Follow-ups of an
  // older thread keep the subject that thread was sent with.
  // A body that already carries the detailed proposal link (most follow-up copy does) gets no second one.
  const linked = body.includes(`${identity.origin}${PROPOSAL.detail.path}`);
  const proposal = proposalLink && !(linked && proposalLink !== 'first')
    ? `\n\n${proposalLinkLine(identity.origin, proposalLink === 'first' ? 'first' : 'followup')}` : '';
  const footer = `${identity.name}\n${identity.contact}\n\n무료 수신거부 및 수신동의 철회\n${link}`;
  return { subject, body: `${body.trimEnd()}${proposal}\n\n\n${footer}` };
}

async function verifiedJobId(env, token) {
  const short = shortPattern.exec(token || '');
  if (short) {
    const key = await signKey(env);
    if (!key) return '';
    const id = uuidText(fromBase64url(short[1]));
    const expected = new Uint8Array(await crypto.subtle.sign('HMAC', key, signedText(id))).slice(0, 16);
    const given = fromBase64url(short[2]);
    let diff = given.length ^ expected.length;
    for (let i = 0; i < expected.length; i++) diff |= expected[i] ^ given[i];
    return diff === 0 ? id : '';
  }
  const match = tokenPattern.exec(token || '');
  if (!match) return '';
  const key = await signKey(env);
  if (!key) return '';
  const signature = decodeKey(match[2]);
  if (!signature) return '';
  return await crypto.subtle.verify('HMAC', key, signature, signedText(match[1])) ? match[1] : '';
}

function page(status, heading, description, token = '') {
  const action = token ? `<form method="post" action="${path}"><input type="hidden" name="t" value="${token}"><button type="submit">수신 거부 확인</button></form>` : '';
  return new Response(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${heading} · 메가스팟</title><style>body{margin:0;background:#f5f5f2;color:#181a19;font:16px/1.6 system-ui,sans-serif}main{max-width:34rem;margin:12vh auto;padding:1.5rem 2rem;background:white;border:1px solid #e2e3df;border-radius:12px}h1{line-height:1.3}button{font:inherit;padding:.6rem 1rem;background:#213969;color:white;border:0;border-radius:7px;cursor:pointer}@media(max-width:600px){main{margin:6vh .85rem;padding:1.1rem}}</style></head><body><main><h1>${heading}</h1><p>${description}</p>${action}</main></body></html>`, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" },
  });
}

async function postedForm(request) {
  const type = request.headers.get('content-type') || '';
  if (Number(request.headers.get('content-length') || 0) > 4096) return null;
  if (type.startsWith('application/x-www-form-urlencoded')) {
    const input = await request.text();
    return input.length <= 256 ? new URLSearchParams(input) : null;
  }
  if (type.startsWith('multipart/form-data')) {
    const input = await request.text();
    if (input.length > 4096) return null;
    try {
      const form = await new Response(input, { headers: { 'content-type': type } }).formData();
      const params = new URLSearchParams();
      for (const [name, value] of form) if (typeof value === 'string') params.append(name, value);
      return params;
    } catch {
      return null;
    }
  }
  return null;
}

function linkToken(request) {
  const url = new URL(request.url);
  return url.pathname.startsWith(shortPath) ? url.pathname.slice(shortPath.length) : url.searchParams.get('t');
}

export async function unsubscribeOutreach({ request, env }) {
  if (!['GET', 'POST'].includes(request.method)) return page(405, '처리할 수 없습니다', '메일에 있는 링크에서 다시 열어 주세요.');
  try {
    let token;
    let oneClick = false;
    if (request.method === 'POST') {
      const params = await postedForm(request);
      if (!params) return page(400, '처리할 수 없습니다', '메일에 있는 링크에서 다시 열어 주세요.');
      // RFC 8058 one-click: the mail client posts List-Unsubscribe=One-Click to the signed link from the header.
      oneClick = params.get('List-Unsubscribe') === 'One-Click';
      token = oneClick ? linkToken(request) : params.get('t');
    } else token = linkToken(request);
    const id = await verifiedJobId(env, token);
    if (!id) return page(404, '유효하지 않은 링크', '최근에 받은 메일에 있는 수신거부 링크를 확인해 주세요.');
    const job = await env.DB.prepare("SELECT recipient, customer_id, opportunity_id FROM sales_outreach_jobs WHERE id = ? AND mode = 'campaign'").bind(id).first();
    if (!job) return page(404, '유효하지 않은 링크', '최근에 받은 메일에 있는 수신거부 링크를 확인해 주세요.');
    if (request.method === 'GET') return page(200, '메가스팟 이메일 수신 거부', '아래 버튼을 누르면 이 주소로 보내는 메가스팟 영업 안내 메일을 차단합니다.', token);
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO sales_outreach_permissions (email,status,reason,proof,expires_on,created_at,updated_at)
        VALUES (?, 'blocked', '수신거부', ?, '', ?, ?)
        ON CONFLICT(email) DO UPDATE SET status='blocked', reason=excluded.reason, proof=excluded.proof, expires_on='', updated_at=excluded.updated_at
        WHERE sales_outreach_permissions.status <> 'blocked'`).bind(job.recipient, `수신거부 링크 (${id})`, now, now),
      env.DB.prepare("UPDATE sales_outreach_jobs SET status='blocked', error_code='recipient_opted_out', updated_at=? WHERE recipient=? AND mode='campaign' AND status='scheduled'")
        .bind(now, job.recipient),
      // Same record as an opt-out reply: an inbound activity on the mail's customer and opportunity (once per mail).
      env.DB.prepare(`INSERT INTO sales_activities(id,customer_id,opportunity_id,direction,channel,note,occurred_at,created_at)
        SELECT ?,o.customer_id,o.id,'inbound','email',?,?,? FROM sales_opportunities o WHERE o.id=? AND o.customer_id=?
        ON CONFLICT(id) DO NOTHING`).bind(`SA-UNSUB-${id}`,
        oneClick ? '메일 앱의 수신거부(원클릭)로 발송 중지를 요청했습니다.' : '수신거부 링크로 발송 중지를 요청했습니다.',
        now, now, job.opportunity_id, job.customer_id),
      ...await stopRecipientFollowups(env.DB, job.recipient, now, 'RECIPIENT_UNSUBSCRIBED', job.opportunity_id),
    ]);
    return page(200, '수신 거부를 처리했습니다', '이 주소로 발송 예정인 메가스팟 영업 안내 메일이 차단됐습니다.');
  } catch {
    return page(503, '아직 처리되지 않았습니다', '잠시 뒤 메일에 있는 수신거부 링크를 다시 열어 주세요.');
  }
}
