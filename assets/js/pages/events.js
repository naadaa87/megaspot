/* 행사 사례 (/events/) — 호점 필터 · 사진 더 보기 · 행사 사진 창 (2027-01-02)
   화면은 tools/events/build.mjs 가 만듭니다. 주소: ?hall=g1 은 호점 고른 상태, #e-<행사> 는 그 행사의 사진 창 */
(function () {
  'use strict';
  var all = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var panels = all('[data-ev-panel]'), halls = all('[data-ev-hall-btn]'), news = document.querySelector('.ev-ncs');
  if (!panels.length) return;
  var newsBtn = document.querySelector('[data-ev-news-more]'), cards = all('.ev-nc', news), newsOpen = false, hall = 'all';
  var small = window.matchMedia('(max-width:759px)');

  // ---------- 호점 필터 ----------
  function showNews() {
    var max = newsOpen ? Infinity : small.matches ? 4 : 6, n = 0;
    cards.forEach(function (c) {
      var mine = hall === 'all' || c.getAttribute('data-ev-hall') === hall;
      c.hidden = !(mine && n < max); if (mine) n++;
    });
    newsBtn.hidden = n <= max;
    news.setAttribute('data-ev-ready', '');
  }
  function setHall(k) {
    if (!panels.some(function (p) { return p.getAttribute('data-ev-panel') === k; })) k = 'all';
    hall = k; newsOpen = false;
    halls.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-ev-hall-btn') === k)); });
    panels.forEach(function (p) { p.hidden = p.getAttribute('data-ev-panel') !== k; });
    showNews();
  }
  halls.forEach(function (b) {
    b.addEventListener('click', function () {
      setHall(b.getAttribute('data-ev-hall-btn'));
      history.replaceState(history.state, '', hall === 'all' ? location.pathname : '?hall=' + hall);
    });
  });
  all('[data-ev-more]').forEach(function (b) {
    b.addEventListener('click', function () {
      var p = b.closest('[data-ev-panel]'), next = all('.ev-tile', p).filter(function (t) { return !t.offsetParent; })[0];
      p.classList.add('is-open'); if (next) next.querySelector('a').focus({ preventScroll: true });
    });
  });
  newsBtn.addEventListener('click', function () {
    var next = cards.filter(function (c) { return c.hidden && (hall === 'all' || c.getAttribute('data-ev-hall') === hall); })[0];
    newsOpen = true; showNews(); if (next) next.querySelector('h3 a').focus({ preventScroll: true });
  });
  if (small.addEventListener) small.addEventListener('change', showNews);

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

  var q = new URLSearchParams(location.search).get('hall');
  setHall(q || 'all');
  sync();
  if (q && location.hash === '#news') document.getElementById('news').scrollIntoView();
})();
