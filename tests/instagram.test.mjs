// 인스타그램 게시물 (2026-12-31)
//  · 저장된 화면이 posts.mjs 와 같다 · 카드마다 인스타그램 주소와 파일이 있다
//  · 가져온 게시물은 공개하기 전에는 홈페이지·사진 주소로 보이지 않는다
//  · 토큰은 평문으로 저장·응답되지 않는다 · 다른 계정 토큰은 거절한다
//  · 확인은 3시간에 한 번, 인스타그램에서 지운 게시물은 내린다
//   node --test tests/instagram.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import { buildAll, view } from '../tools/instagram/build.mjs';
import { SKIP } from '../tools/instagram/posts.mjs';
import { instagramAdmin, instagramTick, listPublic, serveImage, serveVideo, getState, sync } from '../functions/api/_instagram.js';
import { KNOWN_CODES } from '../functions/api/_instagram_known.js';
import { SCHEMA } from '../functions/api/_schema.js';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const TOKEN = 'IGAA' + 'x'.repeat(80);
function fixture(t, js) {
  const db = new DatabaseSync(':memory:'); if (js) for (const s of SCHEMA) db.exec(s); else db.exec(read('schema.sql')); t.after(() => db.close());
  const env = { ADMIN_KEY: '시험용-비밀번호', DB: { prepare(sql) { const st = db.prepare(sql); let a = []; return { bind(...v) { a = v; return this; }, async first() { return st.get(...a) ?? null; }, async all() { return { results: st.all(...a) }; }, async run() { const r = st.run(...a); return { meta: { changes: Number(r.changes) } }; } }; } } };
  return { db, env };
}
const media = (id, code, extra = {}) => ({ id, media_type: 'IMAGE', media_url: 'https://scontent.cdninstagram.com/a.jpg', permalink: `https://www.instagram.com/p/${code}/`, timestamp: '2027-01-05T03:00:00+0000', caption: '신년회 세팅 #메가스팟\n둘째 줄', ...extra });
function graph(list, o = {}) {
  const calls = [];
  const f = async url => { const u = new URL(url); calls.push(u);
    if (u.hostname.endsWith('cdninstagram.com')) return new Response(new Uint8Array([255, 216, 255, 1]), { headers: { 'content-type': 'image/jpeg' } });
    if (o.expired) return Response.json({ error: { code: 190, message: TOKEN } }, { status: 400 });
    if (u.pathname === '/me') return Response.json({ username: o.username || 'megaspot.kr', user_id: '1' });
    if (u.pathname === '/refresh_access_token') return Response.json({ access_token: 'IGAA' + 'y'.repeat(80), expires_in: 5184000 });
    if (u.pathname === '/me/media') return Response.json({ data: list() });
    return Response.json({ media_url: 'https://scontent.cdninstagram.com/v.mp4' }); };
  f.calls = calls; return f;
}
const admin = async (env, path, method, body, f) => { const r = await instagramAdmin({ request: new Request('https://megaspot.kr/api/admin/' + path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }), env, path, method }, f); return { status: r.status, body: await r.json() }; };

test('만든 화면이 저장소 파일과 같고, 카드마다 원문 주소와 파일이 있다', () => {
  const { files, posts } = buildAll();
  for (const [f, body] of Object.entries(files)) assert.equal(read(f), body, f + ' → node tools/instagram/build.mjs');
  const hub = files['instagram/index.html']; assert.equal((hub.match(/<h1/g) || []).length, 1);
  for (const p of posts) { const v = view(p); assert.ok(hub.includes(`href="${v.link}"`), p.code); for (const u of [v.cover, v.video, ...(v.slides || []).map(s => s.src)].filter(Boolean)) assert.ok(existsSync(new URL('..' + u, import.meta.url)), u); }
  assert.deepEqual(KNOWN_CODES, [...posts.map(p => p.code), ...Object.keys(SKIP)]); for (const c of Object.keys(SKIP)) assert.ok(!hub.includes(c));
  assert.ok(!/autoplay|<iframe|instagram\.com\/embed/.test(hub)); assert.match(files['index.html'], /id="instagram"[\s\S]*id="help"/);
});

test('연결하면 새 게시물이 확인 대기로 들어오고, 공개한 뒤에만 보인다', async t => {
  const { db, env } = fixture(t, true), f = graph(() => [media('10001', 'NEWpost01'), media('10002', KNOWN_CODES[0]), media('10003', 'NEWreel01', { media_type: 'VIDEO', thumbnail_url: 'https://scontent.cdninstagram.com/t.jpg', permalink: 'https://www.instagram.com/reel/NEWreel01/' })]);
  const c = await admin(env, 'instagram/connect', 'POST', { token: TOKEN }, f); assert.equal(c.status, 200); assert.equal(c.body.sync.added, 2);
  assert.ok(!JSON.stringify(c.body).includes(TOKEN)); const raw = db.prepare("SELECT value FROM settings WHERE key='instagram'").get().value; assert.ok(!raw.includes(TOKEN)); assert.ok(JSON.parse(raw).cipher);
  assert.deepEqual(await listPublic(env), []); assert.equal((await serveImage(env, '10001', '0')).status, 404); assert.equal((await serveImage(env, '10001', '0', true)).status, 200);
  assert.equal((await admin(env, 'instagram/posts/10001', 'PATCH', { status: 'published' }, f)).status, 400, '분류가 없으면 공개하지 않음');
  assert.equal((await admin(env, 'instagram/posts/10001', 'PATCH', { status: 'published', cats: ['hall2'], home: true }, f)).status, 200);
  assert.equal((await admin(env, 'instagram/posts/10003', 'PATCH', { status: 'published', cats: ['hall1', 'hall2'], home: true }, f)).status, 200);
  const list = await listPublic(env); assert.equal(list.length, 2);
  const post = list.find(x => x.code === 'NEWpost01'), reel = list.find(x => x.code === 'NEWreel01');
  assert.equal(post.title, '신년회 세팅'); assert.equal(post.home, false, '첫 화면에는 릴스만'); assert.equal(post.cta.href, '/spaces/megaspot-gundae-2/#estimate'); assert.equal(reel.home, true); assert.equal(reel.cta.href, '/#date-first');
  assert.equal((await serveImage(env, '10001', '0')).status, 200);
  const v = await serveVideo(env, '10003', '0', f); assert.equal(v.status, 302); assert.equal(v.headers.get('location'), 'https://scontent.cdninstagram.com/v.mp4'); assert.ok(!v.headers.get('location').includes('access_token'));
  const n = f.calls.length; await serveVideo(env, '10003', '0', f); assert.equal(f.calls.length, n, '한 시간 안에는 다시 묻지 않음');
});

test('다른 계정 토큰은 거절하고, 만료되면 토큰을 드러내지 않고 다시 연결하라고 알린다', async t => {
  const { env } = fixture(t);
  const other = await admin(env, 'instagram/connect', 'POST', { token: TOKEN }, graph(() => [], { username: 'social_factory' })); assert.equal(other.status, 400); assert.equal((await getState(env)).cipher, undefined);
  await admin(env, 'instagram/connect', 'POST', { token: TOKEN }, graph(() => []));
  const r = await sync(env, graph(() => [], { expired: true })); assert.equal(r.ok, false); assert.ok(!r.error.includes('IGAA'));
  const s = (await admin(env, 'instagram', 'GET')).body.state; assert.equal(s.need_token, true); assert.ok(!('cipher' in s));
});

test('확인은 3시간에 한 번이고, 토큰을 늘리며, 인스타그램에서 지운 게시물은 내린다', async t => {
  const { db, env } = fixture(t); let now = [media('20001', 'KEEPpost1'), media('20002', 'GONEpost1', { timestamp: '2027-01-06T03:00:00+0000' })]; const f = graph(() => now);
  await admin(env, 'instagram/connect', 'POST', { token: TOKEN }, f); await admin(env, 'instagram/posts/20002', 'PATCH', { status: 'published', cats: ['tip'] }, f); assert.equal((await listPublic(env)).length, 1);
  assert.equal(await instagramTick(env, f), false);
  const old = JSON.parse(db.prepare("SELECT value FROM settings WHERE key='instagram'").get().value), past = new Date(Date.now() - 8 * 864e5).toISOString();
  db.prepare("UPDATE settings SET value = ? WHERE key='instagram'").run(JSON.stringify({ ...old, checked_at: past, refreshed_at: past })); now = now.slice(0, 1);
  assert.equal(await instagramTick(env, f), true); assert.equal((await listPublic(env)).length, 0); assert.ok(f.calls.some(u => u.pathname === '/refresh_access_token'));
  assert.notEqual((await getState(env)).cipher, old.cipher); assert.equal((await admin(env, 'instagram/posts/20002', 'PATCH', { status: 'published', cats: ['tip'] }, f)).status, 409);
  assert.equal(await instagramTick(env, f), false);
});
