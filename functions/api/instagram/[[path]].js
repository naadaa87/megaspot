// 홈페이지에 보이는 인스타그램 게시물 — GET /api/instagram · /image/<번호>/<순서> · /video/<번호>/<순서>
import { json, err, hasDb } from '../_lib.js';
import { listPublic, serveImage, serveVideo, instagramTick } from '../_instagram.js';
export async function onRequest({ request, env, params, waitUntil }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return err('지원하지 않는 요청입니다.', 405, 'METHOD');
  if (!hasDb(env)) return json({ ok: true, items: [] });
  const path = (params.path || []).join('/');
  if (!path) {
    if (typeof waitUntil === 'function') waitUntil(instagramTick(env).catch(() => {}));
    return json({ ok: true, items: await listPublic(env).catch(() => []) }, 200, { 'cache-control': 'public, max-age=120' });
  }
  const m = path.match(/^(image|video)\/(\d{5,30})\/(\d{1,2})$/); if (!m) return err('찾을 수 없습니다.', 404, 'NOT_FOUND');
  return m[1] === 'image' ? serveImage(env, m[2], m[3]) : serveVideo(env, m[2], m[3]);
}
