// 메가스팟 브랜드 스토리 (/brand/ · 2026-12-01)
//  · 검색·AI 답변이 브랜드를 알아보도록: 제목·설명·주소·구조화 데이터(Brand·FAQ)·사이트맵·llms.txt
//  · 첫 화면 '메가스팟 이야기' 띠, 소개·꼬리말·전체 메뉴에서 이어지는 길
//   node --test tests/brand-story.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const lds = s => [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));

test('브랜드 스토리 화면: 제목·주소·구조화 데이터·질문', () => {
  const s = read('brand/index.html');
  assert.match(s, /<title>메가스팟 브랜드 스토리/);
  assert.match(s, /<link rel="canonical" href="https:\/\/megaspot\.kr\/brand\/">/);
  assert.match(s, /<h1 class="br-h1">/);
  const g = lds(s)[0]['@graph'], type = t => g.find(x => x['@type'] === t);
  assert.equal(type('Brand').name, '메가스팟');
  assert.ok(type('Brand').alternateName.includes('MEGASPOT'));
  const faq = type('FAQPage').mainEntity;
  assert.equal(faq.length, (s.split('class="br-faq"')[1].split('</section>')[0].match(/<details/g) || []).length);
  assert.ok(faq.some(q => /어떤 곳/.test(q.name)));
});

test('첫 화면·소개·꼬리말·사이트맵·llms.txt 에서 브랜드 스토리로 이어진다', () => {
  const home = read('index.html');
  assert.match(home, /id="brand-story"/);
  assert.match(home, /href="\/brand\/"/);
  const org = lds(home)[0]['@graph'].find(x => x['@id'] === 'https://megaspot.kr/#org');
  assert.equal(org.name, '메가스팟');
  assert.equal(org.brand.url, 'https://megaspot.kr/brand/');
  assert.match(read('about/index.html'), /href="\/brand\/"/);
  assert.match(read('tools/site-chrome/partials/footer.html'), /href="\/brand\/"/);
  assert.match(read('sitemap.xml'), /<loc>https:\/\/megaspot\.kr\/brand\/<\/loc>/);
  assert.match(read('llms.txt'), /## 브랜드[\s\S]*https:\/\/megaspot\.kr\/brand\//);
});

test('브랜드 스토리·첫 화면·전체 메뉴에 두 대표가 이어진다 (2026-12-06)', () => {
  const b = read('brand/index.html'), home = read('index.html');
  assert.match(b, /id="people"/);
  for (const id of ['choi-sijun', 'seo-youngju']) {
    assert.match(b, new RegExp(`href="/about/team/#${id}"`));
    assert.match(home, new RegExp(`href="/about/team/#${id}"`));
    assert.match(b, new RegExp(`/assets/img/team/${id}-400\\.webp`));
  }
  const page = lds(b)[0]['@graph'].find(x => x['@type'] === 'AboutPage');
  assert.deepEqual(page.mentions.map(p => p.name), ['최시준', '서영주']);
  const org = lds(home)[0]['@graph'].find(x => x['@id'] === 'https://megaspot.kr/#org');
  assert.deepEqual(org.member.map(p => p.name), ['최시준', '서영주']);
  const idx = [...b.matchAll(/<span class="idx">(\d+)<\/span>/g)].map(m => m[1]);
  assert.deepEqual(idx, idx.slice().sort(), '구간 번호가 차례대로');
  assert.equal(new Set(idx).size, idx.length, '구간 번호가 겹치지 않음');
  const nav = read('tools/site-chrome/partials/mobile-nav.html');
  assert.match(nav, /href="\/brand\/"/); assert.match(nav, /href="\/about\/team\/"/);
  assert.match(read('about/team/index.html'), /href="\/brand\/"/);
  assert.match(read('llms.txt'), /서영주\(줄리\) 대표/);
});
