// 3D 공간투어 연결 (2026-12-12)
//  · 건대 1호는 홈페이지 안의 3D 뷰어(/spaces/megaspot-gundae/3d/), 건대 2호는 따로 만든 3D 공간투어(새 창)로 이어집니다.
//  · 주소는 functions/api/_site_info.js 의 TOUR_3D 한곳에 둡니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { TOUR_3D } from '../functions/api/_site_info.js';

const ROOT = new URL('../', import.meta.url).pathname;
const read = p => readFileSync(join(ROOT, p), 'utf8');
const T1 = TOUR_3D['megaspot-gundae'], T2 = TOUR_3D['megaspot-gundae-2'];
const re = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('3D 공간투어 주소: 1호는 사이트 안 뷰어, 2호는 https 바깥 주소', () => {
  assert.equal(T1, '/spaces/megaspot-gundae/3d/');
  assert.ok(existsSync(join(ROOT, T1.slice(1), 'index.html')), '1호 3D 뷰어 화면');
  assert.match(T2, /^https:\/\/[a-z0-9.-]+\/$/);
});

test('2호 상세·첫 화면·단체 안내·제휴·답사·꼬리말에서 3D 공간투어로 이어진다', () => {
  const ext = new RegExp(`<a [^>]*href="${re(T2)}" target="_blank" rel="noopener"`);
  const g2 = read('spaces/megaspot-gundae-2/index.html');
  assert.match(g2, /<section class="section sec-line" id="tour3d"/);
  assert.match(g2, /<a href="#tour3d">3D 투어<\/a>/);
  assert.ok((g2.match(new RegExp(re(`href="${T2}"`), 'g')) || []).length >= 3, '2호 상세: 사진 줄·안내 카드·꼬리말');
  const home = read('index.html');
  assert.match(home, new RegExp(`<a class="home-venue-3d" href="${re(T1)}"`));
  assert.match(home, new RegExp(`<a class="home-venue-3d" href="${re(T2)}" target="_blank" rel="noopener"`));
  for (const f of ['group/index.html', 'club/index.html', 'visit/index.html', 'event-guide/site-visit/index.html', 'contents/megaspot-at-a-glance/index.html', 'tools/site-chrome/partials/footer.html']) assert.match(read(f), ext, f);
  assert.ok(read('llms.txt').includes(T2));
  assert.match(read('_redirects'), new RegExp(`^/3d2\\s+${re(T2)}\\s+302$`, 'm'));
  assert.match(read('assets/js/data/spaces.js'), new RegExp(`tour3d: '${re(T2)}'`));
});

test('바깥으로 나가는 3D 공간투어 링크는 모두 새 창·noopener 이고, 로그인해야 열리는 주소는 걸지 않는다', () => {
  const skip = new Set(['node_modules', '.git', 'tests', 'tools', 'deploy', 'migrations', '.claude', 'admin']);
  const walk = (dir, out = []) => { for (const n of readdirSync(dir)) { if (skip.has(n)) continue; const p = join(dir, n), st = statSync(p); if (st.isDirectory()) walk(p, out); else if (n.endsWith('.html')) out.push(p); } return out; };
  for (const file of walk(ROOT)) {
    const html = readFileSync(file, 'utf8');
    for (const m of html.matchAll(/<a [^>]*href="https:\/\/[a-z0-9-]+\.choisijun\.chatgpt\.site[^"]*"[^>]*>/g)) {
      assert.ok(m[0].includes(`href="${T2}"`), file + ' — 알 수 없는 3D 투어 주소: ' + m[0]);
      assert.match(m[0], /target="_blank" rel="noopener"/, file);
    }
    // 1호의 새 3D 공간투어는 2026-12-12 현재 로그인(401)이 필요해 연결하지 않았습니다. 공개되면 TOUR_3D 와 이 줄을 함께 고칩니다.
    assert.ok(!html.includes('megaspot-hwayang-2f-3d'), file + ' — 아직 공개되지 않은 1호 3D 투어 주소');
  }
});
