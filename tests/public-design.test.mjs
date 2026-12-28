// node --test tests/public-design.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { publicDesign } from '../tools/public-design.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = read('assets/js/pages/university-benefit.js');
const pages = ['', 'spaces/megaspot-gundae/', 'spaces/megaspot-gundae-2/', 'inquiry/', 'catering/', 'reception/', 'cocktail/', 'guide/', 'parking/', 'univ/', 'events/'];
test('공개 페이지는 한 번만 적용하고 관리·입실·3D 화면은 제외한다', () => {
  for (const path of pages) {
    const file = path+'index.html', before = read(file);
    assert.equal(before.split('/assets/css/public-design.css?').length, 2, file);
    assert.equal(publicDesign(file, before), before, file);
  }
  const html = '<head><link rel="stylesheet" href="/assets/css/site.css?v=123"></head><body class="page"></body>';
  for (const file of ['admin/index.html', 'arrival/space1/index.html', 'spaces/megaspot-gundae/3d/index.html']) {
    assert.equal(publicDesign(file, html), html);
  }
});

function visit({selection, search='?ref=ms-inquiry', blocked=false}={}) {
  let tip, input;
  const date = {value:'', validity:{valid:true}, get valueAsNumber() {return Date.parse(this.value);},
    closest() {return {after(node) {tip=node;}};}, setAttribute(){},
    addEventListener(type, fn) {if (type==='input') input=fn;}};
  const people = {value:''}, space={value:''};
  const fields = {'un-form':{}, 'un-date':date,'un-people':people,'un-space':space};
  const sessionStorage = {
    getItem() {if(blocked) throw Error('disabled'); return JSON.stringify(selection);},
    removeItem() {selection=null;}
  };
  const document = {getElementById:id=>fields[id],createElement:()=>({setAttribute(){}})};
  vm.runInNewContext(code, {document,window:{addEventListener(){}},location:{search},sessionStorage,URLSearchParams});
  return {date,people,space,tip,input};
}

test('학기 중 최대 할인율은 월~목 40%, 금~일 20%로 안내하고 날짜가 없거나 유효하지 않으면 표시하지 않는다', () => {
  const {date,tip,input} = visit({blocked:true});
  assert.equal(tip.hidden,true);
  for (let i=8;i<=14;i++) {
    date.value='2027-03-'+String(i).padStart(2,'0');
    input();
    assert.ok(tip.textContent.includes('최대 '+(i<=11?40:20)+'%'));
    assert.match(tip.textContent,/학기 중.*상담 후 확정/);
  }
  date.validity.valid=false; input();
  assert.equal(tip.hidden,true);
  date.value=''; input();
  assert.equal(tip.textContent,'');
});

test('견적 조건은 같은 배너를 통해 바로 이동한 경우에만 이어지고 명시된 공간을 덮어쓰지 않는다', () => {
  const selection={ref:'ms-inquiry',time:Date.now(),date:'2099-03-09',people:'120',space:'megaspot-gundae-2'};
  const result=visit({selection});
  assert.equal(result.people.value,'120');
  assert.equal(result.space.value,selection.space);
  assert.equal(result.date.value,selection.date);
  assert.equal(visit({selection,search:'?ref=ms-home'}).date.value,'');
  assert.equal(visit({selection,search:'?ref=ms-inquiry&space=megaspot-gundae'}).space.value,'');
  assert.equal(visit({selection:{...selection,time:Date.now()-130000}}).date.value,'');
  assert.equal(visit({selection:{...selection,people:'501'}}).people.value,'');
});

test('푸터 로고는 흰 판 위에서 진한 글자색을 유지한다', () => {
  const css = read('assets/css/public-design.css');
  const link = css.indexOf('.ms-live .site-footer a:not(.btn){color:inherit}');
  const logo = css.indexOf('.ms-live .site-footer a.logo,.ms-live .site-footer a.logo:hover{color:var(--graphite)}');
  assert.ok(link >= 0 && logo > link, '로고 색 규칙이 푸터 링크 색 규칙 뒤에 있어야 합니다');
});
