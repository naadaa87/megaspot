// 메가스팟 인스타그램(@megaspot.kr) 새 게시물 가져오기 (2026-12-31)
//  · 관리자 › 인스타그램에서 액세스 토큰을 한 번 등록하면, 방문이 있을 때 3시간마다 새 게시물을 확인합니다(예약 실행 불필요).
//  · 가져온 게시물은 '확인 대기'에 들어가고, 운영자가 공개한 것만 홈페이지에 보입니다. (설정에서 바로 공개로 바꿀 수 있음)
//  · 사진은 D1에 복사해 둡니다(인스타그램 사진 주소는 며칠 뒤 만료). 영상은 재생할 때 새 주소를 받아 넘깁니다.
//  · 토큰은 ADMIN_KEY 에서 만든 열쇠로 암호화해 settings 표에 둡니다. 화면·기록·오류 문구에 내보내지 않습니다. ADMIN_KEY 를 바꾸면 다시 등록합니다.
//  · 저장소에 담아 둔 게시물(tools/instagram/posts.mjs)은 건너뜁니다.
import { json, err, readJson, str, now, log } from './_lib.js';
import { KNOWN_CODES, BUILT_IN } from './_instagram_known.js';

const API = 'https://graph.instagram.com', HANDLE = 'megaspot.kr';
const FIELDS = 'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,children{id,media_type,media_url,thumbnail_url}';
const SYNC_EVERY = 3 * 36e5, REFRESH_EVERY = 7 * 864e5, VIDEO_TTL = 36e5, MAX_SLIDES = 10, MAX_BYTES = 1300000, NEW_PER_SYNC = 6;
export const MEDIA_ID = /^\d{5,30}$/;
export const CATS = { hall1: '건대 1호점', hall2: '건대 2호점', food: '식음료', tip: '행사 준비', host: '공간 등록' };
const CTA = { hall1: ['1호점 날짜·견적 확인', '/spaces/megaspot-gundae/#estimate'], hall2: ['2호점 날짜·견적 확인', '/spaces/megaspot-gundae-2/#estimate'], food: ['식음료 안내 보기', '/catering/'], host: ['공간 등록 안내', '/host/'] };
const STATUS = { pending: '확인 대기', published: '공개', hidden: '숨김', removed: '인스타그램에서 삭제됨' };
const code = link => (String(link || '').match(/instagram\.com\/(?:[\w.]+\/)?(?:p|reel|tv)\/([\w-]{5,40})/) || [])[1] || '';
const iso = t => new Date(t).toISOString();

// ---------- 설정·토큰 ----------
const enc = new TextEncoder(), b64 = a => { let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function key(env) {
  if (!env.ADMIN_KEY) throw new Error('ADMIN_KEY 가 없습니다.');
  const base = await crypto.subtle.importKey('raw', enc.encode(String(env.ADMIN_KEY)), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('megaspot-instagram'), info: enc.encode('token-v1') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(env, text) { const iv = crypto.getRandomValues(new Uint8Array(12)); return b64(iv) + '.' + b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(env), enc.encode(text)))); }
async function unseal(env, s) { const [iv, body] = String(s || '').split('.'); try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await key(env), unb64(body))); } catch { return ''; } }
export async function getState(env) { const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'instagram'").first(); try { return JSON.parse(r.value) || {}; } catch { return {}; } }
const saveState = (env, s) => env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('instagram', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(JSON.stringify(s), now()).run();
async function patchState(env, p) { const s = { ...(await getState(env)), ...p }; await saveState(env, s); return s; }

// ---------- 인스타그램 호출 ----------
class IgError extends Error { constructor(message, kind = 'temporary') { super(message); this.kind = kind; } }
async function call(path, params, fetcher = fetch) {
  const u = new URL(API + path); for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  let r, d; try { r = await fetcher(u.toString(), { signal: AbortSignal.timeout(12000) }); d = await r.json(); } catch { throw new IgError('인스타그램에 연결하지 못했습니다. 잠시 뒤 다시 시도합니다.'); }
  if (r.ok && !d.error) return d;
  if (d && d.error && d.error.code === 190) throw new IgError('인스타그램 연결이 만료되었거나 해제되었습니다. 토큰을 다시 등록해 주세요.', 'token');
  throw new IgError('인스타그램이 요청을 처리하지 못했습니다' + (d && d.error && d.error.code ? ' (오류 ' + Number(d.error.code) + ')' : '') + '.');
}
const cdnOk = u => { try { const h = new URL(u); return h.protocol === 'https:' && /(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(h.hostname); } catch { return false; } };
async function image(url, fetcher) {
  if (!cdnOk(url)) return null;
  const r = await fetcher(url, { signal: AbortSignal.timeout(15000) }); if (!r.ok) return null;
  const mime = String(r.headers.get('content-type') || '').split(';')[0]; if (!/^image\/(jpeg|png|webp)$/.test(mime)) return null;
  const a = new Uint8Array(await r.arrayBuffer()); return a.length && a.length <= MAX_BYTES ? { mime, body: b64(a) } : null;
}
const slidesOf = m => (m.media_type === 'CAROUSEL_ALBUM' ? ((m.children || {}).data || []) : [m]).slice(0, MAX_SLIDES);

async function addPost(env, m, status, fetcher) {
  const reel = m.media_type === 'VIDEO', parts = slidesOf(m), saved = [];
  for (const [i, s] of parts.entries()) {
    const video = s.media_type === 'VIDEO', pic = await image(video ? s.thumbnail_url : s.media_url, fetcher).catch(() => null);
    if (!pic) { if (i === 0) throw new IgError('사진을 받지 못한 게시물이 있습니다. 다음 확인 때 다시 시도합니다.'); continue; }
    saved.push({ sort: i, kind: video ? 'video' : 'image', media_id: String(s.id || m.id), ...pic });
  }
  const t = now(), caption = str(m.caption, 2300), line = caption.split('\n').map(x => x.replace(/#[^\s#]+/g, '').trim()).find(Boolean) || '';
  const q = [env.DB.prepare('INSERT OR IGNORE INTO instagram_posts (id, code, kind, status, title, body, caption, cats, home, permalink, posted_at, published_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,0,?,?,?,?,?)')
    .bind(String(m.id), code(m.permalink), reel ? 'reel' : 'post', status, str(line, 60) || (reel ? '메가스팟 릴스' : '메가스팟 사진'), '', caption, '[]', m.permalink, iso(m.timestamp), status === 'published' ? t : null, t, t)];
  for (const s of saved) q.push(env.DB.prepare('INSERT OR REPLACE INTO instagram_media (post_id, sort, kind, media_id, mime, body) VALUES (?,?,?,?,?,?)').bind(String(m.id), s.sort, s.kind, s.media_id, s.mime, s.body));
  for (const x of q) await x.run();
}

export async function sync(env, fetcher = fetch) {
  let s = await getState(env); if (!s.cipher) return { ok: false, error: '연결되어 있지 않습니다.' };
  try {
    let token = await unseal(env, s.cipher); if (!token) throw new IgError('저장된 토큰을 읽지 못했습니다. 토큰을 다시 등록해 주세요.', 'token');
    if (Date.now() - Date.parse(s.refreshed_at) > REFRESH_EVERY) {   // 60일짜리 토큰을 일주일마다 연장
      try { const d = await call('/refresh_access_token', { grant_type: 'ig_refresh_token', access_token: token }, fetcher);
        if (d.access_token) { token = d.access_token; await patchState(env, { cipher: await seal(env, token), refreshed_at: iso(Date.now()), expires_at: iso(Date.now() + (Number(d.expires_in) || 60 * 86400) * 1000) }); }
      } catch (e) { if (e.kind === 'token') throw e; }
    }
    const list = (await call('/me/media', { fields: FIELDS, limit: '30', access_token: token }, fetcher)).data || [];
    const { results } = await env.DB.prepare('SELECT id, status, posted_at FROM instagram_posts').all(), have = new Set((results || []).map(r => r.id)), known = new Set(KNOWN_CODES);
    let added = 0, left = 0, problem = '';
    for (const m of list) {
      if (!MEDIA_ID.test(String(m.id)) || !code(m.permalink) || have.has(String(m.id)) || known.has(code(m.permalink))) continue;
      if (added >= NEW_PER_SYNC) { left++; continue; }
      try { await addPost(env, m, s.auto ? 'published' : 'pending', fetcher); added++; } catch (e) { problem = e instanceof IgError ? e.message : '게시물을 저장하지 못했습니다.'; }
    }
    // 인스타그램에서 지운 게시물은 홈페이지에서도 내립니다 (이번에 받은 목록의 기간 안에 있던 것만 판단)
    if (list.length) {
      const ids = new Set(list.map(m => String(m.id))), oldest = list.map(m => iso(m.timestamp)).sort()[0];
      for (const r of results || []) if (r.status !== 'removed' && r.posted_at >= oldest && !ids.has(r.id)) await env.DB.prepare("UPDATE instagram_posts SET status = 'removed', updated_at = ? WHERE id = ?").bind(now(), r.id).run();
    }
    await patchState(env, { last_ok: iso(Date.now()), problem, need_token: false });
    return { ok: true, added, left, problem };
  } catch (e) {
    const message = e instanceof IgError ? e.message : '새 게시물을 확인하지 못했습니다.';
    await patchState(env, { problem: message, need_token: e.kind === 'token' }); return { ok: false, error: message };
  }
}
// 방문이 있을 때 3시간에 한 번. 먼저 시각을 바꾼 요청 하나만 실제로 확인합니다.
export async function instagramTick(env, fetcher = fetch) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'instagram'").first(); if (!row) return false;
  let s; try { s = JSON.parse(row.value); } catch { return false; }
  if (!s.cipher || s.need_token || Date.now() - Date.parse(s.checked_at || 0) < SYNC_EVERY) return false;
  const r = await env.DB.prepare("UPDATE settings SET value = ?, updated_at = ? WHERE key = 'instagram' AND value = ?").bind(JSON.stringify({ ...s, checked_at: iso(Date.now()) }), now(), row.value).run();
  if (!((r.meta || {}).changes)) return false;
  await sync(env, fetcher); return true;
}

// ---------- 보여 주기 ----------
const listOf = v => { try { return JSON.parse(v).filter(c => CATS[c]); } catch { return []; } };
function view(p, media) {
  const cats = listOf(p.cats), base = '/api/instagram/image/' + p.id + '/', c = CTA[cats.find(x => CTA[x] && !(cats.includes('hall1') && cats.includes('hall2')))] || ['날짜·견적 확인', '/#date-first'];
  return { code: p.code, kind: p.kind, cats, tag: cats.map(x => CATS[x]).join(' · '), title: p.title, text: p.body, cta: { label: c[0], href: c[1] }, cover: base + '0', link: p.permalink, home: !!p.home,
    ...(p.kind === 'reel' ? { video: '/api/instagram/video/' + p.id + '/0' } : { slides: media.map(m => ({ src: base + m.sort, alt: p.title, ...(m.kind === 'video' ? { video: '/api/instagram/video/' + p.id + '/' + m.sort } : {}) })) }) };
}
export async function listPublic(env) {
  const { results: posts } = await env.DB.prepare("SELECT * FROM instagram_posts WHERE status = 'published' ORDER BY posted_at DESC LIMIT 60").all();
  if (!posts || !posts.length) return [];
  const { results: media } = await env.DB.prepare("SELECT post_id, sort, kind FROM instagram_media WHERE post_id IN (SELECT id FROM instagram_posts WHERE status = 'published') ORDER BY sort").all();
  return posts.map(p => view(p, media.filter(m => m.post_id === p.id)));
}
export async function serveImage(env, id, sort, admin = false) {
  const r = MEDIA_ID.test(id) && await env.DB.prepare('SELECT m.mime, m.body, p.status FROM instagram_media m JOIN instagram_posts p ON p.id = m.post_id WHERE m.post_id = ? AND m.sort = ?').bind(id, +sort).first();
  if (!r || (!admin && r.status !== 'published')) return err('사진을 찾을 수 없습니다.', 404, 'NOT_FOUND');
  return new Response(unb64(r.body), { headers: { 'content-type': r.mime, 'x-content-type-options': 'nosniff', 'cache-control': admin ? 'private, no-store' : 'public, max-age=86400' } });
}
// 영상은 저장하지 않고, 재생할 때 유효한 주소를 받아 넘깁니다 (한 시간 동안 다시 씀)
export async function serveVideo(env, id, sort, fetcher = fetch) {
  const r = MEDIA_ID.test(id) && await env.DB.prepare("SELECT m.media_id, m.url, m.url_at FROM instagram_media m JOIN instagram_posts p ON p.id = m.post_id WHERE m.post_id = ? AND m.sort = ? AND m.kind = 'video' AND p.status = 'published'").bind(id, +sort).first();
  if (!r) return err('영상을 찾을 수 없습니다.', 404, 'NOT_FOUND');
  let url = r.url && Date.now() - Date.parse(r.url_at) < VIDEO_TTL ? r.url : '';
  if (!url) {
    const s = await getState(env), token = s.cipher && !s.need_token ? await unseal(env, s.cipher) : '';
    if (token) try { url = (await call('/' + r.media_id, { fields: 'media_url', access_token: token }, fetcher)).media_url || ''; } catch {}
    if (url && cdnOk(url)) await env.DB.prepare('UPDATE instagram_media SET url = ?, url_at = ? WHERE post_id = ? AND sort = ?').bind(url, iso(Date.now()), id, +sort).run();
  }
  if (!cdnOk(url)) return err('영상을 불러오지 못했습니다.', 404, 'NO_VIDEO');
  return new Response(null, { status: 302, headers: { location: url, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
}

// ---------- 관리자 API: /api/admin/instagram… ----------
const publicState = s => ({ connected: !!s.cipher, username: s.username || '', auto: !!s.auto, need_token: !!s.need_token, problem: s.problem || '', last_ok: s.last_ok || '', expires_at: s.expires_at || '' });
export async function instagramAdmin({ request, env, path, method }, fetcher = fetch) {
  const p = path.replace(/^instagram\/?/, '');
  if (p === '' && method === 'GET') {
    const { results } = await env.DB.prepare("SELECT id, code, kind, status, title, body, caption, cats, home, permalink, posted_at, (SELECT COUNT(*) FROM instagram_media m WHERE m.post_id = p.id) AS slides FROM instagram_posts p ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'published' THEN 1 WHEN 'hidden' THEN 2 ELSE 3 END, posted_at DESC LIMIT 200").all();
    return json({ ok: true, state: publicState(await getState(env)), cats: CATS, statuses: STATUS, built_in: BUILT_IN, items: (results || []).map(r => ({ ...r, cats: listOf(r.cats), home: !!r.home })) });
  }
  if (p === 'connect' && method === 'POST') {
    const token = str((await readJson(request)).token, 1000).replace(/\s+/g, ''); if (token.length < 40) return err('액세스 토큰을 붙여 넣어 주세요.');
    let me; try { me = await call('/me', { fields: 'user_id,username,account_type', access_token: token }, fetcher); } catch (e) { return err(e.kind === 'token' ? '사용할 수 없는 토큰입니다. Meta 개발자 화면에서 새로 만들어 주세요.' : e.message, 400, 'IG_CONNECT'); }
    if (String(me.username || '').toLowerCase() !== HANDLE) return err('@' + str(me.username, 40) + ' 계정의 토큰입니다. @' + HANDLE + ' 계정으로 만든 토큰을 등록해 주세요.', 400, 'IG_ACCOUNT');
    const old = await getState(env), t = Date.now();
    await saveState(env, { auto: !!old.auto, username: me.username, cipher: await seal(env, token), refreshed_at: iso(t), expires_at: iso(t + 60 * 864e5), checked_at: iso(t) });
    await log(env, 'instagram.connect', '', 'admin', { username: me.username });
    return json({ ok: true, sync: await sync(env, fetcher), state: publicState(await getState(env)) });
  }
  if (p === 'disconnect' && method === 'POST') { const s = await getState(env); await saveState(env, { auto: !!s.auto }); await log(env, 'instagram.disconnect', '', 'admin', {}); return json({ ok: true }); }
  if (p === 'sync' && method === 'POST') { await patchState(env, { checked_at: iso(Date.now()) }); const r = await sync(env, fetcher); return r.ok ? json(r) : err(r.error, 400, 'IG_SYNC'); }
  if (p === 'settings' && method === 'POST') { await patchState(env, { auto: (await readJson(request)).auto === true }); return json({ ok: true }); }
  let m = p.match(/^image\/(\d+)\/(\d{1,2})$/); if (m && method === 'GET') return serveImage(env, m[1], m[2], true);
  m = p.match(/^posts\/(\d+)$/);
  if (m && method === 'PATCH') {
    const row = await env.DB.prepare('SELECT * FROM instagram_posts WHERE id = ?').bind(m[1]).first(); if (!row) return err('게시물을 찾을 수 없습니다.', 404, 'NOT_FOUND');
    if (row.status === 'removed') return err('인스타그램에서 삭제된 게시물은 다시 공개할 수 없습니다.', 409, 'REMOVED');
    const d = await readJson(request), status = d.status === undefined ? row.status : d.status; if (!['pending', 'published', 'hidden'].includes(status)) return err('상태를 확인해 주세요.');
    const title = d.title === undefined ? row.title : str(d.title, 60), body = d.body === undefined ? row.body : str(d.body, 200), cats = d.cats === undefined ? listOf(row.cats) : (Array.isArray(d.cats) ? d.cats : []).filter(c => CATS[c]);
    if (!title) return err('제목을 적어 주세요.'); if (status === 'published' && !cats.length) return err('분류를 하나 이상 골라 주세요.');
    const home = d.home === undefined ? row.home : d.home === true && row.kind === 'reel' ? 1 : 0;
    await env.DB.prepare('UPDATE instagram_posts SET status = ?, title = ?, body = ?, cats = ?, home = ?, published_at = CASE WHEN ? = \'published\' THEN COALESCE(published_at, ?) ELSE published_at END, updated_at = ? WHERE id = ?').bind(status, title, body, JSON.stringify(cats), home, status, now(), now(), m[1]).run();
    if (status !== row.status) await log(env, 'instagram.' + status, row.code, 'admin', {});
    return json({ ok: true });
  }
  return null;
}
