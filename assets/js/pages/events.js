/* 행사 사례 (/events/) — 호점·유형 필터 · 행사 더 보기 · 행사 사진 창 (2027-01-02)
   화면은 tools/events/build.mjs 가 만듭니다. 주소: ?hall=g1&type=party 는 호점과 유형을 고른 상태, #e-<행사> 는 그 행사의 사진 창 */
(function () {
  'use strict';
  var all = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var list = document.querySelector('.ev-list'), halls = all('[data-ev-hall-btn]'), kinds = all('[data-ev-kind-btn]'), news = document.querySelector('.ev-ncs');
  if (!list) return;
  var tiles = all('.ev-tile', list), step = +list.getAttribute('data-ev-step'), more = document.querySelector('[data-ev-more]'), kind = 'all', shown = step;
  var newsBtn = document.querySelector('[data-ev-news-more]'), cards = all('.ev-nc', news), newsOpen = false, hall = 'all';
  var small = window.matchMedia('(max-width:759px)');

  // ---------- 호점·유형 필터 ----------
  function showNews() {
    var max = newsOpen ? Infinity : small.matches ? 4 : 6, n = 0;
    cards.forEach(function (c) {
      var mine = hall === 'all' || c.getAttribute('data-ev-hall') === hall;
      c.hidden = !(mine && n < max); if (mine) n++;
    });
    newsBtn.hidden = n <= max;
    news.setAttribute('data-ev-ready', '');
  }
  function fits(t, h, k) { return (h === 'all' || t.getAttribute('data-ev-hall') === h) && (k === 'all' || t.getAttribute('data-ev-kind') === k); }
  function showTiles() {   // 첫 사진은 크게. 휴대폰(2칸)은 마지막 줄에 빈칸이 없게 한 건 덜 보여 줍니다
    var max = shown - (small.matches ? 1 : 0), n = 0;
    tiles.forEach(function (t) {
      var mine = fits(t, hall, kind), big = mine && n === 0;
      t.hidden = !(mine && n < max); t.classList.remove('is-more', 'is-late');
      if (big !== t.classList.contains('big')) {
        t.classList.toggle('big', big);
        t.querySelector('img').sizes = big ? '(max-width:759px) 100vw, 740px' : '(max-width:759px) 50vw, 360px';
      }
      if (mine) n++;
    });
    more.hidden = n <= max;
    more.textContent = '행사 더 보기 (' + Math.max(0, n - max) + '건)';
  }
  function press(list, attr, k) { list.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute(attr) === k)); }); }
  function has(list, attr, k) { return list.some(function (b) { return b.getAttribute(attr) === k; }); }
  function pick(h, k) {
    hall = has(halls, 'data-ev-hall-btn', h) ? h : 'all'; kind = has(kinds, 'data-ev-kind-btn', k) ? k : 'all';
    function none(x) { return !tiles.some(function (t) { return fits(t, hall, x); }); }
    if (none(kind)) kind = 'all';
    kinds.forEach(function (b) { b.hidden = none(b.getAttribute('data-ev-kind-btn')); });   // 그 호점에 없는 유형은 감춥니다
    press(halls, 'data-ev-hall-btn', hall); press(kinds, 'data-ev-kind-btn', kind);
    shown = step; newsOpen = false; showTiles(); showNews();
  }
  function go(h, k) {
    pick(h, k);
    var q = [hall === 'all' ? '' : 'hall=' + hall, kind === 'all' ? '' : 'type=' + kind].filter(Boolean).join('&');
    history.replaceState(history.state, '', q ? '?' + q : location.pathname);
  }
  halls.forEach(function (b) { b.addEventListener('click', function () { go(b.getAttribute('data-ev-hall-btn'), kind); }); });
  kinds.forEach(function (b) { b.addEventListener('click', function () { go(hall, b.getAttribute('data-ev-kind-btn')); }); });
  more.addEventListener('click', function () {
    var next = tiles.filter(function (t) { return t.hidden && fits(t, hall, kind); })[0];
    shown += step; showTiles(); if (next) next.querySelector('a').focus({ preventScroll: true });
  });
  newsBtn.addEventListener('click', function () {
    var next = cards.filter(function (c) { return c.hidden && (hall === 'all' || c.getAttribute('data-ev-hall') === hall); })[0];
    newsOpen = true; showNews(); if (next) next.querySelector('h3 a').focus({ preventScroll: true });
  });
  if (small.addEventListener) small.addEventListener('change', function () { showTiles(); showNews(); });

  // ---------- 행사 사진 창 ----------
  var dialogs = all('.ev-dialog'), opener = null;
  function current() { return dialogs.filter(function (d) { return d.open; })[0]; }
  function zoomed(d) { return d.querySelector('.lightbox.open'); }
  function show(d) {
    var was = current(); if (was === d) return;
    if (was) was.close();
    d.showModal(); d.scrollTop = 0;
  }
  function sync() {   // 주소와 창을 맞춥니다 (뒤로 가기로 창이 닫힙니다)
    var id = location.hash.slice(1), d = dialogs.filter(function (x) { return x.id === id; })[0], was = current();
    if (d) show(d); else if (was) was.close();
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-ev-open]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    var d = document.getElementById('e-' + a.getAttribute('data-ev-open')); if (!d || !d.showModal) return;
    e.preventDefault(); opener = a;
    var src = a.getAttribute('data-ev-photo'), box = d.querySelector('.ev-photos');   // 누른 사진을 맨 앞에 크게 둡니다
    if (src && box) all('a', box).forEach(function (x) { if (x.getAttribute('href') === src) box.insertBefore(x, box.firstChild); });
    history.pushState({ evDialog: 1 }, '', location.search + '#' + d.id);
    show(d);
  });
  dialogs.forEach(function (d) {
    d.addEventListener('click', function (e) {
      if (e.target === d || e.target.closest('[data-ev-close]')) { d.close(); return; }
      // 크게 보기 화면은 body 에 생기므로, 창 위에 보이도록 창 안으로 옮깁니다
      if (e.target.closest('[data-event-photo]')) { var lb = document.querySelector('.lightbox'); if (lb && lb.parentNode !== d) d.appendChild(lb); }
    });
    // 크게 보는 중에 누른 Esc 는 사진만 닫습니다
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && zoomed(d)) e.preventDefault(); });
    d.addEventListener('cancel', function (e) { var lb = zoomed(d); if (lb) { e.preventDefault(); lb.querySelector('.lb-close').click(); } });
    d.addEventListener('close', function () {
      all('video', d).forEach(function (v) { v.pause(); });
      if (location.hash !== '#' + d.id) return;
      if (history.state && history.state.evDialog) history.back(); else history.replaceState(null, '', location.pathname + location.search);
      if (opener) { opener.focus({ preventScroll: true }); opener = null; }
    });
  });
  window.addEventListener('popstate', sync);

  var query = new URLSearchParams(location.search), q = query.get('hall');
  pick(q, query.get('type'));
  sync();
  if (q && location.hash === '#news') document.getElementById('news').scrollIntoView();
})();
