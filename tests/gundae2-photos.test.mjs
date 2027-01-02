// 건대 2호 상세 사진 구성 (2026-12-14)
//  · 위쪽 갤러리는 테이블보·의자 커버 세팅 예시부터 보여 주고, 사진마다 '세팅 예시 / 현장 사진 / 3D 조감도 / 활용 예시'를 표시합니다.
//  · 예시 이미지는 실제 행사 사진처럼 보이지 않게 isIllustration 으로 구분합니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const ROOT = new URL('../', import.meta.url).pathname;
const read = p => readFileSync(join(ROOT, p), 'utf8');
const ctx = { window: {} }; vm.runInNewContext(read('assets/js/data/spaces.js'), ctx);
const S = ctx.window.MEGASPOT_SPACES.find(s => s.id === 'megaspot-gundae-2');
const page = read('spaces/megaspot-gundae-2/index.html');

test('건대 2호 사진: 파일이 모두 있고, 커버 세팅 예시가 앞에 온다', () => {
  assert.ok(S.photos.length >= 15);
  for (const p of S.photos) {
    for (const f of [`assets/img/gundae2/${p.id}.jpg`, `assets/img/gundae2/m/${p.id}.webp`, `assets/img/gundae2/m/${p.id}.jpg`, `assets/img/gundae2/t/${p.id}.webp`]) assert.ok(existsSync(join(ROOT, f)), f);
    assert.ok(p.title && p.cap && p.tag, p.id + ' 제목·설명·표시');
  }
  for (const p of S.photos.slice(0, 4)) assert.match(p.tag, /세팅 예시/, p.id + ' — 앞쪽 네 장은 테이블보·의자 커버 세팅');
  assert.equal(S.cover, S.photos[0].id);
  const ids = new Set(S.photos.map(p => p.id));
  for (const z of S.zones) assert.ok(ids.has(z.photo), 'zone ' + z.id);
  for (const l of S.layouts) assert.ok(ids.has(l.photo), 'layout ' + l.id);
});

test('건대 2호 사진: 예시 이미지와 현장 사진을 구분해 표시한다', () => {
  for (const p of S.photos) {
    if (/예시|조감도/.test(p.tag)) assert.equal(p.isIllustration, true, p.id + ' — 예시 이미지는 isIllustration');
    else { assert.equal(p.tag, '현장 사진', p.id); assert.ok(!p.isIllustration, p.id); }
    if (/세팅 예시/.test(p.tag)) assert.match(p.cap, /별도 대여 품목/, p.id + ' — 대여 품목 안내');
  }
  for (const id of ['r44-laptop-seminar', 'r45-team-dinner', 'r46-alumni-lunch']) assert.match(S.photos.find(p => p.id === id).cap, /실제 행사 사진이 아닙니다/, id);
  assert.match(page, /id="media-note"[^>]*><strong>테이블보·의자 커버 세팅은 예시 이미지<\/strong>/);
});

test('건대 2호 상세: 행사 사진은 실제 현장만, 3D 조감도가 있다', () => {
  const gallery = page.slice(page.indexOf('<!-- VENUE_EVENT_GALLERY_START -->'), page.indexOf('<!-- VENUE_EVENT_GALLERY_END -->'));
  assert.doesNotMatch(gallery, /navy-linen|use-cases|예시/);
  for (const m of page.matchAll(/(?:href|src)="(\/assets\/img\/(?:gundae2|events\/2026121[0-9][^"\/]*|events\/20261202-navy-linen-daylight|events\/20261127-table-lighting)\/[^"]+)"/g)) assert.ok(existsSync(join(ROOT, m[1])), m[1]);
  const plan = page.slice(page.indexOf('id="plan3d"'), page.indexOf('</section>', page.indexOf('id="plan3d"')));
  assert.equal((plan.match(/data-event-photo/g) || []).length, 3);
  assert.match(plan, /배치 예시/); assert.match(plan, /사전답사/);
});
