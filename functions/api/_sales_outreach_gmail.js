import { getCookie, randomToken, sha256 } from './_lib.js';

const DEFAULT_ORIGIN = 'https://megaspot.kr';
const BASE_URL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const UPLOAD_URL = 'https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media';
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const DEFAULT_FROM_NAME = '메가스팟 건대';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const CALLBACK_PATH = '/api/admin/sales-crm/outreach/oauth/callback';
const COOKIE_NAME = 'ms_sales_gmail_oauth';
const FLOW_SECONDS = 600;
const AUTH_SCOPE = 'https://www.googleapis.com/auth/';
const SEND_SCOPE = AUTH_SCOPE + 'gmail.send';
const READ_SCOPE = AUTH_SCOPE + 'gmail.readonly';
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;
const MAILBOX = /^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])$/i;
const MESSAGE_ID = /^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])$/i;
const PROVIDER_ID = /^[a-z0-9_-]{1,128}$/i;
const utf8 = new TextEncoder();
const oauthFailures = {
  GMAIL_NOT_CONFIGURED: 'error_configuration',
  GMAIL_CLIENT_REJECTED: 'error_configuration',
  GMAIL_TOKEN_REJECTED: 'error_exchange',
  GMAIL_TOKEN_UNAVAILABLE: 'error_exchange',
  GMAIL_REAUTHORIZE: 'error_session',
  GMAIL_CREDENTIAL_INVALID: 'error_session',
  GMAIL_IDENTITY_INVALID: 'error_identity',
  GMAIL_ACCOUNT_MISMATCH: 'error_account',
  GMAIL_ACCOUNT_EXISTS: 'error_existing',
  GMAIL_SCOPE_REQUIRED: 'error_scope',
  GMAIL_REFRESH_REQUIRED: 'error_refresh'
};

export class GmailProviderError extends Error {
  // definite: Gmail refused this message for good. retry: the message was not sent and may be tried again
  // later; backoffMs pauses the whole account, reauthorize means the account must be connected again.
  constructor(message, code = 'GMAIL_ERROR', { status = 502, definite = true, retry = false, backoffMs = 0, reauthorize = false } = {}) {
    super(message);
    this.name = 'GmailProviderError';
    this.code = code;
    this.status = status;
    this.definite = definite;
    this.retry = retry;
    this.backoffMs = backoffMs;
    this.reauthorize = reauthorize;
  }
}

const RATE_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded', 'dailyLimitExceeded', 'quotaExceeded', 'RATE_LIMIT_EXCEEDED']);
const DAILY_REASONS = new Set(['dailyLimitExceeded', 'quotaExceeded']);

function errorReasons(body) {
  const error = body?.error || {};
  return [...(Array.isArray(error.errors) ? error.errors : []), ...(Array.isArray(error.details) ? error.details : [])]
    .map(item => String(item?.reason || '')).concat(String(error.status || '')).filter(Boolean);
}

function retryAfterMs(headers) {
  const value = String(headers?.get?.('retry-after') || '').trim();
  if (!value) return 0;
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(ms) ? Math.min(Math.max(ms, 60e3), 864e5) : 0;
}

// What a failed send request means for the message. Rate and quota limits (429, or 403 with a limit
// reason) and an authorization failure (401, other 403) are refused before Gmail sends anything, so the
// mail can wait and go later. A server error (5xx) may or may not have sent it. Only a malformed or
// oversized message (400, 404, 413, 422) is a definite rejection.
export function sendFailure(status, body, headers) {
  const reasons = errorReasons(body);
  if (status === 429 || (status === 403 && reasons.some(reason => RATE_REASONS.has(reason)))) {
    const daily = reasons.some(reason => DAILY_REASONS.has(reason));
    return new GmailProviderError(daily ? 'Gmail 하루 발송 한도에 걸렸습니다.' : 'Gmail 발송 속도 제한에 걸렸습니다.',
      daily ? 'GMAIL_DAILY_LIMIT' : 'GMAIL_RATE_LIMITED',
      { status: 429, definite: false, retry: true, backoffMs: retryAfterMs(headers) || (daily ? 'day' : 15 * 60e3) });
  }
  if (status === 401 || status === 403) {
    return new GmailProviderError('Gmail이 발송 권한을 받아들이지 않았습니다. 계정을 다시 연결해 주세요.', 'GMAIL_SEND_UNAUTHORIZED',
      { status: 409, definite: false, retry: true, reauthorize: true });
  }
  if (status >= 500) {
    return new GmailProviderError('Gmail 서버 오류로 발송 결과를 확인하지 못했습니다.', 'GMAIL_SERVER_ERROR',
      { definite: false, backoffMs: retryAfterMs(headers) || 10 * 60e3 });
  }
  if ([400, 404, 413, 422].includes(status)) {
    return new GmailProviderError('Gmail이 발송 요청을 거절했습니다.', 'GMAIL_SEND_REJECTED', { status: 409 });
  }
  return new GmailProviderError('Gmail 발송 결과를 확인하지 못했습니다.', 'GMAIL_SEND_UNCERTAIN', { definite: false });
}

function base64(bytes) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x4000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x4000));
  }
  return btoa(binary);
}

function base64url(bytes) {
  return base64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unbase64url(value) {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
}

function canonicalOrigin(value) {
  try {
    const url = new URL(value || DEFAULT_ORIGIN);
    if (url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash) {
      return url.origin;
    }
  } catch {
    return '';
  }
  return '';
}

function tokenKey(env) {
  const value = String(env.SALES_OUTREACH_TOKEN_KEY || '').trim().replace(/=$/, '');
  if (!TOKEN_SHAPE.test(value)) return null;
  const bytes = unbase64url(value);
  return bytes.length === 32 && base64url(bytes) === value ? bytes : null;
}

export function gmailConfiguration(env) {
  const origin = canonicalOrigin(env.SALES_OUTREACH_ORIGIN);
  return {
    configured: Boolean(origin && String(env.SALES_OUTREACH_GMAIL_CLIENT_ID || '').trim() &&
      String(env.SALES_OUTREACH_GMAIL_CLIENT_SECRET || '').trim() && tokenKey(env)),
    redirectUri: (origin || DEFAULT_ORIGIN) + CALLBACK_PATH
  };
}

function requireConfiguration(env) {
  const configuration = gmailConfiguration(env);
  if (!configuration.configured) {
    throw new GmailProviderError('Gmail 연결 설정이 필요합니다.', 'GMAIL_NOT_CONFIGURED', { status: 503 });
  }
  return configuration;
}

async function encrypt(env, value, purpose) {
  const key = await crypto.subtle.importKey('raw', tokenKey(env), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode(purpose) }, key, utf8.encode(value));
  return `v1.${base64url(iv)}.${base64url(new Uint8Array(bytes))}`;
}

async function decrypt(env, value, purpose) {
  try {
    const [version, iv, payload] = String(value).split('.');
    if (version !== 'v1') throw new Error('Version');
    const key = await crypto.subtle.importKey('raw', tokenKey(env), 'AES-GCM', false, ['decrypt']);
    const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unbase64url(iv), additionalData: utf8.encode(purpose) }, key, unbase64url(payload));
    return new TextDecoder().decode(bytes);
  } catch {
    throw new GmailProviderError('보관된 Gmail 연결 정보로 인증할 수 없습니다.', 'GMAIL_CREDENTIAL_INVALID', { status: 409 });
  }
}

function mailbox(value) {
  const address = String(value || '').trim();
  return address.length <= 254 && MAILBOX.test(address) ? address.toLowerCase() : '';
}

function cookie(value, age) {
  return `${COOKIE_NAME}=${value}; Path=${CALLBACK_PATH}; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
}

function redirect(env, outcome) {
  return new Response(null, { status: 303, headers: {
    location: `${canonicalOrigin(env.SALES_OUTREACH_ORIGIN) || DEFAULT_ORIGIN}/admin/?salesGmail=${outcome}#sales-crm`,
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
    'set-cookie': cookie('', 0)
  } });
}

function credentials(env) {
  return { client_id: env.SALES_OUTREACH_GMAIL_CLIENT_ID.trim(), client_secret: env.SALES_OUTREACH_GMAIL_CLIENT_SECRET.trim() };
}

function hasScope(scopes, scope) {
  return String(scopes || '').split(/\s+/).includes(scope);
}

async function getAccount(env, accountId) {
  if (!accountId) return null;
  return env.DB.prepare('SELECT id, email, scopes, refresh_cipher, status, updated_at FROM sales_outreach_accounts WHERE id = ?').bind(accountId).first();
}

async function accountVersion(account) {
  return account ? sha256(`${account.status}\n${account.updated_at}\n${account.refresh_cipher}`) : '';
}

function assertConnected(account) {
  if (!account || account.status !== 'connected' || !account.refresh_cipher) {
    throw new GmailProviderError('Gmail 계정을 다시 연결해 주세요.', 'GMAIL_ACCOUNT_DISCONNECTED', { status: 409 });
  }
}

export async function startGmailOAuth({ env, mode, accountId }) {
  const { redirectUri } = requireConfiguration(env);
  if (mode !== 'send' && mode !== 'read') {
    throw new GmailProviderError('연결할 Gmail 권한을 확인해 주세요.', 'GMAIL_SCOPE_INVALID', { status: 400 });
  }
  const existing = accountId ? await getAccount(env, accountId) : null;
  if (accountId && !existing) {
    throw new GmailProviderError('Gmail 계정을 찾을 수 없습니다.', 'GMAIL_ACCOUNT_NOT_FOUND', { status: 404 });
  }
  if (mode === 'read') assertConnected(existing);
  const state = randomToken();
  const hash = await sha256(state);
  const verifier = randomToken();
  const browserProof = randomToken();
  const envelope = JSON.stringify({ verifier, browserHash: await sha256(browserProof), accountVersion: await accountVersion(existing) });
  const now = new Date();
  const date = now.toISOString();
  const expires = new Date(now.getTime() + FLOW_SECONDS * 1000).toISOString();
  await env.DB.prepare('DELETE FROM sales_outreach_oauth_states WHERE expires_at <= ?').bind(date).run();
  await env.DB.prepare(`INSERT INTO sales_outreach_oauth_states
    (state_hash, verifier_cipher, mode, account_id, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)`).bind(hash, await encrypt(env, envelope, `oauth:${hash}`), mode, existing?.id || '', date, expires).run();
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(verifier))));
  const authorize = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  const scopes = ['openid', 'email', SEND_SCOPE];
  if (mode === 'read') scopes.push(READ_SCOPE);
  authorize.search = new URLSearchParams({
    client_id: credentials(env).client_id,
    redirect_uri: redirectUri,
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent select_account',
    scope: scopes.join(' '),
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256'
  });
  if (mode === 'read') authorize.searchParams.set('include_granted_scopes', 'true');
  if (existing) authorize.searchParams.set('login_hint', existing.email);
  return { authorizeUrl: authorize.href, browserCookie: cookie(browserProof, FLOW_SECONDS) };
}

async function googleToken(env, params) {
  let response;
  try {
    response = await fetch(TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({ ...params, ...credentials(env) }),
      redirect: 'manual',
      signal: AbortSignal.timeout(12000)
    });
  } catch {
    throw new GmailProviderError('Google 인증 서버에 연결하지 못했습니다.', 'GMAIL_TOKEN_UNAVAILABLE');
  }
  const token = await response.json().catch(() => null);
  if (!response.ok || typeof token?.access_token !== 'string' || !token.access_token) {
    const providerError = token?.error;
    const errorCodes = { invalid_grant: 'GMAIL_REAUTHORIZE', invalid_client: 'GMAIL_CLIENT_REJECTED', unauthorized_client: 'GMAIL_CLIENT_REJECTED' };
    const code = typeof providerError === 'string' && Object.hasOwn(errorCodes, providerError) ? errorCodes[providerError] : 'GMAIL_TOKEN_REJECTED';
    throw new GmailProviderError('Google이 Gmail 연결을 승인하지 않았습니다.', code, { status: 409 });
  }
  return token;
}

async function authorizeGoogle(env, state, code) {
  const { redirectUri } = requireConfiguration(env);
  return googleToken(env, {
    grant_type: 'authorization_code', code, code_verifier: state.verifier, redirect_uri: redirectUri
  });
}

async function getVerifiedIdentity(accessToken) {
  const response = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { authorization: `Bearer ${accessToken}` }, redirect: 'manual', signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new GmailProviderError('Google 계정을 확인하지 못했습니다.', 'GMAIL_IDENTITY_INVALID');
  const identity = await response.json();
  if (identity.email_verified !== true || !mailbox(identity.email)) {
    throw new GmailProviderError('인증된 Google 이메일 주소가 필요합니다.', 'GMAIL_IDENTITY_INVALID', { status: 409 });
  }
  return mailbox(identity.email);
}

async function storeAccount(env, state, email, token, previousVersion) {
  const expected = state.account_id ? await getAccount(env, state.account_id) : null;
  if ((state.account_id && (!expected || expected.email !== email)) || (state.mode === 'read' && expected?.status !== 'connected')) {
    throw new GmailProviderError('연결 대상과 다른 Google 계정입니다.', 'GMAIL_ACCOUNT_MISMATCH', { status: 409 });
  }
  if (previousVersion !== await accountVersion(expected)) {
    throw new GmailProviderError('Gmail 연결이 변경됐습니다. 계정을 다시 확인해 주세요.', 'GMAIL_REAUTHORIZE', { status: 409 });
  }
  if (!hasScope(token.scope, SEND_SCOPE) || (state.mode === 'read' && !hasScope(token.scope, READ_SCOPE))) {
    throw new GmailProviderError('필요한 Gmail 권한을 받지 못했습니다.', 'GMAIL_SCOPE_REQUIRED', { status: 409 });
  }
  if (typeof token.refresh_token !== 'string' || !token.refresh_token) {
    throw new GmailProviderError('Google에서 지속 연결을 승인하지 않았습니다.', 'GMAIL_REFRESH_REQUIRED', { status: 409 });
  }
  const date = new Date().toISOString();
  const cipher = await encrypt(env, token.refresh_token, `gmail:${email}`);
  const scopes = state.mode === 'read' ? `${SEND_SCOPE} ${READ_SCOPE}` : SEND_SCOPE;
  if (expected) {
    const updated = await env.DB.prepare(`UPDATE sales_outreach_accounts SET scopes = ?, refresh_cipher = ?, status = 'connected', updated_at = ?
      WHERE id = ? AND status = ? AND refresh_cipher = ? AND updated_at = ? RETURNING id`)
      .bind(scopes, cipher, date, expected.id, expected.status, expected.refresh_cipher, expected.updated_at).first();
    if (!updated) throw new GmailProviderError('Gmail 연결이 변경됐습니다. 계정을 다시 확인해 주세요.', 'GMAIL_REAUTHORIZE', { status: 409 });
    return;
  }
  const inserted = await env.DB.prepare(`INSERT INTO sales_outreach_accounts
    (id, email, scopes, refresh_cipher, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'connected', ?, ?)
    ON CONFLICT(email) DO NOTHING RETURNING id`).bind(crypto.randomUUID(), email, scopes, cipher, date, date).first();
  if (!inserted) throw new GmailProviderError('이미 등록된 Gmail 계정입니다.', 'GMAIL_ACCOUNT_EXISTS', { status: 409 });
}

export async function finishGmailOAuth({ env, url, request }) {
  try {
    const state = url.searchParams.get('state') || '';
    const browserProof = request ? getCookie(request, COOKIE_NAME) : '';
    if (!TOKEN_SHAPE.test(state) || !TOKEN_SHAPE.test(browserProof)) return redirect(env, 'error_session');
    const hash = await sha256(state);
    const date = new Date().toISOString();
    const saved = await env.DB.prepare(`SELECT verifier_cipher, mode, account_id FROM sales_outreach_oauth_states
      WHERE state_hash = ? AND expires_at > ?`).bind(hash, date).first();
    if (!saved) return redirect(env, 'error_session');
    const proof = JSON.parse(await decrypt(env, saved.verifier_cipher, `oauth:${hash}`));
    if (await sha256(browserProof) !== proof.browserHash) return redirect(env, 'error_session');
    const consumed = await env.DB.prepare(`DELETE FROM sales_outreach_oauth_states WHERE state_hash = ?
      AND expires_at > ? RETURNING state_hash`).bind(hash, date).first();
    const code = url.searchParams.get('code') || '';
    if (!consumed) return redirect(env, 'error_session');
    if (url.searchParams.get('error') === 'access_denied') return redirect(env, 'error_declined');
    if (!code || code.length > 2048 || url.searchParams.has('error')) return redirect(env, 'error_exchange');
    const token = await authorizeGoogle(env, proof, code);
    await storeAccount(env, saved, await getVerifiedIdentity(token.access_token), token, proof.accountVersion);
    return redirect(env, 'connected');
  } catch (error) {
    const outcome = error instanceof GmailProviderError && Object.hasOwn(oauthFailures, error.code) ? oauthFailures[error.code] : 'error';
    return redirect(env, outcome);
  }
}

export async function disconnectGmail(env, accountId) {
  const result = await env.DB.prepare(`UPDATE sales_outreach_accounts SET status = 'disconnected', scopes = '',
    refresh_cipher = '', updated_at = ? WHERE id = ? RETURNING id`).bind(new Date().toISOString(), accountId).first();
  if (!result) throw new GmailProviderError('Gmail 계정을 찾을 수 없습니다.', 'GMAIL_ACCOUNT_NOT_FOUND', { status: 404 });
  await env.DB.prepare('DELETE FROM sales_outreach_oauth_states WHERE account_id = ?').bind(accountId).run();
  return { id: result.id };
}

// Read-only calls reuse an access token while it is valid, so one runner pass that reads many threads
// asks Google for a token once. The cache is keyed by the stored refresh credential: reconnecting or
// disconnecting the account changes it, and sending never uses the cache.
const readTokens = new WeakMap();

async function accessFor(env, account, scope, { reuse = false } = {}) {
  requireConfiguration(env);
  const current = await getAccount(env, account?.id);
  assertConnected(current);
  if (!hasScope(current.scopes, scope)) {
    throw new GmailProviderError('이 작업에 필요한 Gmail 권한을 먼저 연결해 주세요.', 'GMAIL_SCOPE_REQUIRED', { status: 409 });
  }
  const cacheKey = `${current.id}\n${current.refresh_cipher}\n${scope}`;
  const cache = reuse ? (readTokens.get(env) || new Map()) : null;
  const cached = cache?.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return { accessToken: cached.accessToken, email: current.email };
  let token;
  try {
    token = await googleToken(env, {
      grant_type: 'refresh_token', refresh_token: await decrypt(env, current.refresh_cipher, `gmail:${current.email}`)
    });
  } catch (error) {
    if (error instanceof GmailProviderError && error.code === 'GMAIL_REAUTHORIZE') {
      await env.DB.prepare(`UPDATE sales_outreach_accounts SET status = 'reauthorization', refresh_cipher = '', updated_at = ?
        WHERE id = ? AND status = 'connected' AND refresh_cipher = ?`).bind(new Date().toISOString(), current.id, current.refresh_cipher).run();
    }
    throw error;
  }
  const checked = await getAccount(env, current.id);
  assertConnected(checked);
  if (current.refresh_cipher !== checked.refresh_cipher || !hasScope(checked.scopes, scope) ||
      (typeof token.scope === 'string' && !hasScope(token.scope, scope))) {
    throw new GmailProviderError('Gmail 연결이 변경됐습니다. 계정을 확인해 주세요.', 'GMAIL_REAUTHORIZE', { status: 409 });
  }
  const lifetime = Number(token.expires_in);
  if (cache && Number.isFinite(lifetime) && lifetime > 300) {
    cache.set(cacheKey, { accessToken: token.access_token, expiresAt: Date.now() + (lifetime - 120) * 1000 });
    readTokens.set(env, cache);
  }
  return { accessToken: token.access_token, email: current.email };
}

function encodedSubject(subject) {
  const words = [];
  let word = '';
  let bytes = 0;
  for (const letter of subject) {
    const size = utf8.encode(letter).length;
    if (bytes + size > 42) {
      words.push(`=?UTF-8?B?${base64(utf8.encode(word))}?=`);
      word = '';
      bytes = 0;
    }
    word += letter;
    bytes += size;
  }
  words.push(`=?UTF-8?B?${base64(utf8.encode(word))}?=`);
  return words.join('\r\n ');
}

function messageIds(value) {
  const ids = (Array.isArray(value) ? value : String(value || '').split(/\s+/))
    .map(item => String(item || '').trim().replace(/^<([^<>]+)>$/, '$1')).filter(Boolean);
  return ids.every(item => item.length <= 254 && MESSAGE_ID.test(item)) ? ids : null;
}

// Display name for the From header. A missing or unusable setting falls back to the default name.
export function fromDisplayName(env) {
  const value = typeof env?.SALES_OUTREACH_FROM_NAME === 'string' ? env.SALES_OUTREACH_FROM_NAME.trim() : '';
  return value && value.length <= 60 && !/[\u0000-\u001f\u007f<>"]/.test(value) ? value : DEFAULT_FROM_NAME;
}

function fromHeader(name, address) {
  const phrase = /^[A-Za-z0-9 !#$%&'*+\/=?^_`{|}~.-]+$/.test(name) ? `"${name}"` : encodedSubject(name);
  return `From: ${phrase} <${address}>`;
}

// RFC 2369 / RFC 8058 unsubscribe target: an https link with no characters that could break the header.
function unsubscribeUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && url.href === value &&
      value.length <= 512 && !/[\s<>"]/.test(value) ? value : null;
  } catch {
    return null;
  }
}

function outgoing({ recipient, subject, body, rfcMessageId, threadId = '', inReplyTo = '', references = [], attachment = null, listUnsubscribe = '' }) {
  const to = mailbox(recipient);
  const subjectText = typeof subject === 'string' ? subject.trim() : '';
  const messageBody = typeof body === 'string' ? body.replace(/\r?\n|\r/g, '\r\n') : '';
  const id = String(rfcMessageId || '').trim().replace(/^<([^<>]+)>$/, '$1');
  const parent = messageIds(inReplyTo);
  const chain = messageIds(references);
  const unsubscribe = unsubscribeUrl(listUnsubscribe);
  if (unsubscribe === null || !to || !subjectText || subjectText.length > 300 || /[\u0000-\u001f\u007f]/.test(subjectText) ||
      !messageBody.trim() || messageBody.length > 24000 || messageBody.includes('\0') ||
      id.length > 254 || !MESSAGE_ID.test(id) || (threadId && !PROVIDER_ID.test(threadId)) ||
      !parent || parent.length > 1 || !chain || chain.length > 20 || (threadId && !parent.length) ||
      (attachment && !validAttachment(attachment)) || (attachment && threadId)) {
    throw new GmailProviderError('수신 주소와 제목, 본문을 확인해 주세요.', 'GMAIL_MESSAGE_INVALID', { status: 400 });
  }
  return { to, subjectText, messageBody, id, threadId, inReplyTo: parent[0] || '', references: chain, attachment, listUnsubscribe: unsubscribe };
}

function validAttachment(file) {
  return file.bytes instanceof Uint8Array && file.bytes.length > 0 && file.bytes.length <= MAX_ATTACHMENT_BYTES &&
    typeof file.filename === 'string' && /^[^\u0000-\u001f\u007f\/\\"]{1,120}$/.test(file.filename) &&
    /^[a-z]+\/[a-z0-9.+-]+$/i.test(file.contentType || '');
}

// 76-character base64 lines (RFC 2045), built without one large regular-expression match.
function base64Lines(bytes) {
  const text = base64(bytes);
  const lines = [];
  for (let index = 0; index < text.length; index += 76) lines.push(text.slice(index, index + 76));
  return lines.join('\r\n');
}

function attachmentHeaders({ filename, contentType }) {
  const encoded = `=?UTF-8?B?${base64(utf8.encode(filename))}?=`;
  const extended = Array.from(utf8.encode(filename), byte => /[A-Za-z0-9._-]/.test(String.fromCharCode(byte))
    ? String.fromCharCode(byte) : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`).join('');
  return [`Content-Type: ${contentType}; name="${encoded}"`,
    `Content-Disposition: attachment; filename="${encoded}";\r\n filename*=UTF-8''${extended}`,
    'Content-Transfer-Encoding: base64'];
}

const escapeHtml = text => text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

// The HTML twin of a plain-text body: the same text, line for line, with web addresses as links.
// Some mail apps (Naver Mail among them) do not turn addresses in a plain-text mail into links.
export function htmlBody(text) {
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    const url = match[0].replace(/[).,;:!?]+$/, '');
    parts.push(escapeHtml(text.slice(last, match.index)), `<a href="${escapeHtml(url)}" target="_blank">${escapeHtml(url)}</a>`);
    last = match.index + url.length;
  }
  parts.push(escapeHtml(text.slice(last)));
  const inner = parts.join('').replace(/\r?\n/g, '<br>\r\n');
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body><div style="font-family:sans-serif;font-size:14px;line-height:1.6;color:#222">${inner}</div></body></html>`;
}

const randomBoundary = () => `megaspot-${Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('')}`;

export function buildMime(from, { to, subjectText, messageBody, id, inReplyTo, references, attachment, listUnsubscribe = '' }, fromName = DEFAULT_FROM_NAME) {
  const bodyLines = base64Lines(utf8.encode(messageBody));
  const thread = inReplyTo ? [`In-Reply-To: <${inReplyTo}>`,
    `References: ${(references.length ? references : [inReplyTo]).map(item => `<${item}>`).join('\r\n ')}`] : [];
  const unsubscribe = listUnsubscribe
    ? [`List-Unsubscribe: <${listUnsubscribe}>`, 'List-Unsubscribe-Post: List-Unsubscribe=One-Click'] : [];
  const head = [
    fromHeader(fromName, from), `To: <${to}>`, `Subject: ${encodedSubject(subjectText)}`,
    `Date: ${new Date().toUTCString()}`, `Message-ID: <${id}>`, ...thread, ...unsubscribe, 'MIME-Version: 1.0'
  ];
  // multipart/alternative: the plain text first, then the same text as HTML so links can be clicked.
  const alternative = randomBoundary();
  const text = [`Content-Type: multipart/alternative; boundary="${alternative}"`, '',
    `--${alternative}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', bodyLines,
    `--${alternative}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    base64Lines(utf8.encode(htmlBody(messageBody))), `--${alternative}--`];
  if (!attachment) return [...head, ...text, ''].join('\r\n');
  const boundary = randomBoundary();
  return [...head, `Content-Type: multipart/mixed; boundary="${boundary}"`, '',
    `--${boundary}`, ...text, `--${boundary}`, ...attachmentHeaders(attachment), '', base64Lines(attachment.bytes),
    `--${boundary}--`, ''].join('\r\n');
}

export async function sendGmail(env, account, draft) {
  const content = outgoing(draft);
  let access;
  try {
    access = await accessFor(env, account, SEND_SCOPE);
  } catch (error) {
    // Nothing was sent: the message waits. A refused refresh token already set the account to
    // reauthorization; an unreachable token server pauses the account briefly.
    const reauthorize = ['GMAIL_REAUTHORIZE', 'GMAIL_ACCOUNT_DISCONNECTED', 'GMAIL_SCOPE_REQUIRED', 'GMAIL_CREDENTIAL_INVALID'].includes(error?.code);
    throw new GmailProviderError(error?.message || 'Gmail 연결을 확인하지 못했습니다.', error?.code || 'GMAIL_TOKEN_UNAVAILABLE',
      { status: 409, definite: false, retry: true, reauthorize, backoffMs: reauthorize ? 0 : 10 * 60e3 });
  }
  const { accessToken, email } = access;
  const mime = buildMime(email, content, fromDisplayName(env));
  // A message with an attachment goes through the media upload endpoint as message/rfc822, which avoids
  // the JSON request size limit and a second base64 pass over the whole message.
  const upload = Boolean(content.attachment);
  const requestBody = upload ? mime : JSON.stringify(content.threadId
    ? { raw: base64url(utf8.encode(mime)), threadId: content.threadId } : { raw: base64url(utf8.encode(mime)) });
  if (draft.beforeDispatch && await draft.beforeDispatch() === false) {
    throw new GmailProviderError('발송 직전 수신 조건이 변경됐습니다.', 'GMAIL_DISPATCH_BLOCKED', { status: 409 });
  }
  let response;
  try {
    response = await fetch(upload ? UPLOAD_URL : `${BASE_URL}/messages/send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': upload ? 'message/rfc822' : 'application/json' },
      body: requestBody, redirect: 'manual', signal: AbortSignal.timeout(upload ? 60000 : 15000)
    });
  } catch {
    throw new GmailProviderError('Gmail 발송 결과를 확인하지 못했습니다.', 'GMAIL_SEND_UNCERTAIN', { definite: false });
  }
  if (!response.ok) throw sendFailure(response.status, await response.json().catch(() => null), response.headers);
  const responseBody = await response.json().catch(() => null);
  if (!PROVIDER_ID.test(responseBody?.id || '') || !PROVIDER_ID.test(responseBody?.threadId || '')) {
    throw new GmailProviderError('Gmail 발송 결과를 확인하지 못했습니다.', 'GMAIL_SEND_UNCERTAIN', { definite: false });
  }
  return { id: responseBody.id, threadId: responseBody.threadId };
}

function payloadHeader(payload, name) {
  return String(payload?.headers?.find(item => String(item.name).toLowerCase() === name)?.value || '');
}

function readPlainBody(part, depth = 0) {
  if (!part || depth >= 16 || part.filename || /^attachment\b/i.test(payloadHeader(part, 'content-disposition'))) return '';
  if (String(part.mimeType || '').toLowerCase() === 'text/plain' && part.body?.data) {
    try {
      const bytes = unbase64url(part.body.data.slice(0, 131072));
      const charset = payloadHeader(part, 'content-type').match(/charset\s*=\s*"?([A-Za-z0-9._-]+)/i)?.[1] || 'utf-8';
      let decoder;
      try { decoder = new TextDecoder(charset); } catch { decoder = new TextDecoder(); }
      return decoder.decode(bytes).replace(/\0/g, '').slice(0, 16000);
    } catch {
      return '';
    }
  }
  if (/^multipart\//i.test(part.mimeType || '') && Array.isArray(part.parts)) {
    for (const child of part.parts) {
      const text = readPlainBody(child, depth + 1);
      if (text) return text;
    }
  }
  return '';
}

// Gmail's snippet is HTML-escaped ("couldn&#39;t"). The screen escapes text itself, so it is kept as plain text.
const NAMED_ENTITIES = { quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', amp: '&' };
export function snippetText(value) {
  return String(value || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    if (code[0] !== '#') return NAMED_ENTITIES[code.toLowerCase()] ?? match;
    const point = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match;
  });
}

function parseMessage(message) {
  const payload = message.payload;
  const header = name => payloadHeader(payload, name).slice(0, 2048);
  const sender = header('from');
  const address = sender.match(/<([^<>]+)>\s*$/)?.[1] || sender;
  const date = new Date(Number(message.internalDate));
  const snippet = snippetText(message.snippet).slice(0, 1600);
  return {
    id: message.id,
    threadId: message.threadId,
    from: mailbox(address),
    subject: header('subject').slice(0, 300),
    snippet,
    body: readPlainBody(payload) || snippet,
    receivedAt: message.internalDate && Number.isFinite(date.getTime()) ? date.toISOString() : '',
    rfcMessageId: header('message-id'),
    inReplyTo: header('in-reply-to'),
    references: header('references'),
    labels: Array.isArray(message.labelIds) ? message.labelIds.slice(0, 50) : [],
    autoSubmitted: header('auto-submitted')
  };
}

export async function readGmailThread(env, account, threadId) {
  if (!PROVIDER_ID.test(threadId || '')) {
    throw new GmailProviderError('Gmail 대화 번호를 확인해 주세요.', 'GMAIL_THREAD_INVALID', { status: 400 });
  }
  const { accessToken } = await accessFor(env, account, READ_SCOPE, { reuse: true });
  let response;
  try {
    response = await fetch(`${BASE_URL}/threads/${encodeURIComponent(threadId)}?format=full`, {
      headers: { authorization: `Bearer ${accessToken}` }, redirect: 'manual', signal: AbortSignal.timeout(12000)
    });
  } catch {
    throw new GmailProviderError('Gmail 회신을 불러오지 못했습니다.', 'GMAIL_THREAD_UNAVAILABLE');
  }
  if (!response.ok) throw new GmailProviderError('Gmail 회신을 불러오지 못했습니다.', 'GMAIL_THREAD_UNAVAILABLE');
  const result = await response.json().catch(() => null);
  if (!Array.isArray(result?.messages)) throw new GmailProviderError('Gmail 회신을 확인하지 못했습니다.', 'GMAIL_THREAD_UNAVAILABLE');
  return result.messages.filter(message => PROVIDER_ID.test(message?.id || '') && message.threadId === threadId).map(parseMessage);
}

// Message ids (with their thread) that match a Gmail search, newest first. Used to find which tracked
// threads got new mail and which bounce notices arrived outside the original thread.
export async function listGmailMessages(env, account, query, max = 100) {
  const { accessToken } = await accessFor(env, account, READ_SCOPE, { reuse: true });
  const url = `${BASE_URL}/messages?${new URLSearchParams({ q: String(query).slice(0, 500), maxResults: String(Math.min(Math.max(1, max), 500)) })}`;
  let response;
  try {
    response = await fetch(url, { headers: { authorization: `Bearer ${accessToken}` }, redirect: 'manual', signal: AbortSignal.timeout(12000) });
  } catch {
    throw new GmailProviderError('Gmail 메일 목록을 불러오지 못했습니다.', 'GMAIL_LIST_UNAVAILABLE');
  }
  if (!response.ok) throw new GmailProviderError('Gmail 메일 목록을 불러오지 못했습니다.', 'GMAIL_LIST_UNAVAILABLE');
  const result = await response.json().catch(() => null);
  if (!result || (result.messages !== undefined && !Array.isArray(result.messages))) {
    throw new GmailProviderError('Gmail 메일 목록을 확인하지 못했습니다.', 'GMAIL_LIST_UNAVAILABLE');
  }
  return (result.messages || []).filter(item => PROVIDER_ID.test(item?.id || '') && PROVIDER_ID.test(item?.threadId || ''))
    .map(item => ({ id: item.id, threadId: item.threadId }));
}

// Every header value and text part of a message, nested parts included. A bounce notice carries the
// original message's headers (Message-ID, recipient) in a message/rfc822 or delivery-status part.
function allText(part, out = [], depth = 0) {
  if (!part || depth >= 16 || out.join('').length > 200000) return out;
  for (const item of Array.isArray(part.headers) ? part.headers : []) {
    if (['message-id', 'to', 'x-failed-recipients', 'original-recipient', 'final-recipient'].includes(String(item.name).toLowerCase())) {
      out.push(`${item.name}: ${String(item.value || '').slice(0, 2048)}`);
    }
  }
  const type = String(part.mimeType || '').toLowerCase();
  if (part.body?.data && (type.startsWith('text/') || type.startsWith('message/'))) {
    try {
      out.push(new TextDecoder().decode(unbase64url(part.body.data.slice(0, 131072))).replace(/\0/g, ''));
    } catch { /* an undecodable part is skipped */ }
  }
  for (const child of Array.isArray(part.parts) ? part.parts : []) allText(child, out, depth + 1);
  return out;
}

const METADATA_QUERY = ['From', 'Subject', 'Message-ID', 'In-Reply-To', 'References', 'Auto-Submitted']
  .map(name => `metadataHeaders=${name}`).join('&');

// format=metadata reads only the headers and snippet: enough to tell who wrote and whether it is an auto-reply.
export async function readGmailMessage(env, account, messageId, { metadata = false } = {}) {
  if (!PROVIDER_ID.test(messageId || '')) {
    throw new GmailProviderError('Gmail 메일 번호를 확인해 주세요.', 'GMAIL_MESSAGE_INVALID', { status: 400 });
  }
  const { accessToken } = await accessFor(env, account, READ_SCOPE, { reuse: true });
  let response;
  try {
    response = await fetch(`${BASE_URL}/messages/${encodeURIComponent(messageId)}?${metadata ? `format=metadata&${METADATA_QUERY}` : 'format=full'}`, {
      headers: { authorization: `Bearer ${accessToken}` }, redirect: 'manual', signal: AbortSignal.timeout(12000)
    });
  } catch {
    throw new GmailProviderError('Gmail 메일을 불러오지 못했습니다.', 'GMAIL_MESSAGE_UNAVAILABLE');
  }
  if (!response.ok) throw new GmailProviderError('Gmail 메일을 불러오지 못했습니다.', 'GMAIL_MESSAGE_UNAVAILABLE');
  const message = await response.json().catch(() => null);
  if (!message || message.id !== messageId || !PROVIDER_ID.test(message.threadId || '')) {
    throw new GmailProviderError('Gmail 메일을 확인하지 못했습니다.', 'GMAIL_MESSAGE_UNAVAILABLE');
  }
  return { ...parseMessage(message), text: allText(message.payload).join('\n').slice(0, 200000) };
}
