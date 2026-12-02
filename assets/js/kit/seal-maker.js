/* 법인 도장 만들기 (2026-12-01)
 * 관리자 '계약서 설정 → 법인 도장'에서 씁니다. 계약자 회사마다 도장 그림(PNG, 투명 배경)을 만들어 저장하면
 * 공간대관 계약서 운영자 서명란의 '(인)' 위에 찍힙니다.
 *  · 도장 만들기: 원형(법인 인감 모양) · 사각(직인 모양), 글꼴·인주 질감·색을 골라 브라우저에서 그립니다.
 *  · 실제 인감 사진으로: 흰 종이에 찍은 사용인감 사진에서 종이 배경을 지우고 도장만 남깁니다.
 *  · 같은 회사·같은 설정이면 같은 무늬가 나오도록 질감은 정해진 씨앗값으로 만듭니다('다른 무늬'로 바꿈).
 * 원형 기본 짜임(12-02 사용자 예시): 가는 두 겹 원, 맨 위 동그라미 표시, 둘레 회사명은 그 오른쪽에서 시계 방향, 가운데 굵은 한자 '代表理事', 깔끔한 인주 빨강
 * 사용: SealMaker.open({ company: '주식회사 지유공간개발', tab: 'make'|'photo', onSave: function (dataUrl) {} })
 */
(function () {
  'use strict';
  var SIZE = 520, SAVE = 400, LIMIT = 195000;   // 미리보기 520px, 저장 400px (계약서에는 2cm 남짓으로 찍혀 인쇄에도 넉넉)
  var COLORS = [['#E1251B', '인주 빨강'], ['#B3141C', '진한 빨강'], ['#E5461E', '주홍']];
  // 가운데 글자 — 기본은 사용자가 보낸 예시처럼 한자 '代表理事' (2026-12-02)
  var CENTER = ['代表理事', '代表理事之印', '使用印鑑', '대표이사인', '사용인감', '직인'];
  // 둘레 글자(ring)와 가운데 글자(center) 글꼴. stroke: 획을 도장처럼 굵게 (글자 크기 대비 테두리 두께)
  //  seal(기본): 둘레는 반듯한 한 줄 획(Orbit), 가운데는 굵은 명조 한자(Noto Serif KR 900) — 예시 인감과 같은 짜임
  var FONTS = {
    seal: { label: '인장체 느낌 (기본)', ring: { css: '"Orbit", "Noto Sans KR", sans-serif', weight: 400, stroke: 0.045 }, center: { css: '"Noto Serif KR", "Nanum Myeongjo", serif', weight: 900, stroke: 0.012 } },
    myeongjo: { label: '명조', ring: { css: '"Nanum Myeongjo", "Noto Serif KR", serif', weight: 800, stroke: 0.06 }, center: { css: '"Nanum Myeongjo", "Noto Serif KR", serif', weight: 800, stroke: 0.06 } },
    gothic: { label: '고딕 (굵고 또렷하게)', ring: { css: '"Black Han Sans", "Noto Sans KR", sans-serif', weight: 400, stroke: 0.015 }, center: { css: '"Black Han Sans", "Noto Serif KR", sans-serif', weight: 400, stroke: 0.015 } }
  };
  function put(ctx, ch, y, fs, font) { ctx.fillText(ch, 0, y); if (font.stroke) { ctx.lineWidth = fs * font.stroke; ctx.lineJoin = 'round'; ctx.strokeText(ch, 0, y); } }
  var INK = [['clean', '깔끔하게'], ['natural', '자연스럽게'], ['heavy', '많이 번지게']];

  /* ---------- 글꼴 ---------- */
  var fontReady = null;
  function ensureFont() {
    if (fontReady) return fontReady;
    if (!document.querySelector('link[data-seal-font]')) {
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.setAttribute('data-seal-font', '');
      l.href = 'https://fonts.googleapis.com/css2?family=Orbit&family=Noto+Serif+KR:wght@900&family=Nanum+Myeongjo:wght@800&family=Black+Han+Sans&display=swap';
      document.head.appendChild(l);
    }
    var wait = function () {
      if (!document.fonts || !document.fonts.load) return Promise.resolve();
      return Promise.all([document.fonts.load('60px "Orbit"', '주식회사지유공간개발블랭크'), document.fonts.load('900 60px "Noto Serif KR"', '代表理事之印使用印鑑'), document.fonts.load('800 60px "Nanum Myeongjo"', '대표이사인주식회사'), document.fonts.load('60px "Black Han Sans"', '대표이사인주식회사')]).catch(function () {});
    };
    fontReady = new Promise(function (res) { setTimeout(function () { wait().then(res, res); }, 60); setTimeout(res, 4000); });
    return fontReady;
  }

  /* ---------- 도장 그리기 ---------- */
  function rng(seed) {   // 씨앗값으로 늘 같은 난수
    var h = 2166136261 >>> 0; seed = String(seed || 'megaspot');
    for (var i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return function () { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return (h % 1000000) / 1000000; };
  }
  function chars(s) { return Array.from(String(s || '').replace(/\s+/g, '')); }
  // 가운데 글자 배치: 오른쪽 줄부터 위에서 아래로 (도장 읽는 순서)
  function layout(n) {
    if (n <= 3) return { cols: 1, rows: Math.max(n, 1) };
    if (n === 4) return { cols: 2, rows: 2 };
    if (n <= 6) return { cols: 2, rows: 3 };
    if (n <= 9) return { cols: 3, rows: 3 };
    if (n <= 12) return { cols: 3, rows: 4 };
    return { cols: 4, rows: 4 };
  }
  function grid(ctx, list, x, y, w, h, font) {
    var L = layout(list.length), cw = w / L.cols, ch = h / L.rows, per = Math.ceil(list.length / L.cols);
    var fs = Math.min(cw, ch) * 0.92;
    ctx.font = font.weight + ' ' + fs + 'px ' + font.css; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (var col = 0; col < L.cols; col++) {
      var part = list.slice(col * per, col * per + per); if (!part.length) continue;
      var cx = x + w - cw * (col + 0.5), top = y + (h - ch * part.length) / 2;   // 글자가 모자란 줄은 가운데로
      for (var i = 0; i < part.length; i++) {
        var m = ctx.measureText(part[i]), gw = Math.max(m.width, fs * 0.6);
        var sx = Math.min(Math.max(cw * 0.9 / gw, 0.75), 1.3), sy = Math.min(Math.max(ch * 0.9 / fs, 0.75), 1.35);
        ctx.save(); ctx.translate(cx, top + ch * (i + 0.5) + fs * 0.04); ctx.scale(sx, sy); put(ctx, part[i], 0, fs, font); ctx.restore();
      }
    }
  }
  function drawRound(ctx, N, o, font) {
    var c = N / 2, R = N * 0.47, ow = N * 0.024, r2 = R * 0.565, iw = N * 0.015;
    ctx.lineWidth = ow; ctx.beginPath(); ctx.arc(c, c, R - ow / 2, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = iw; ctx.beginPath(); ctx.arc(c, c, r2, 0, Math.PI * 2); ctx.stroke();
    var ring = chars(o.ring), n = ring.length, rf = font.ring;
    var inner = r2 + iw / 2, outer = R - ow, band = outer - inner, tr = inner + band * 0.5;
    if (n) {
      var slot = Math.PI * 2 / (n + 1), chord = 2 * tr * Math.sin(slot / 2);
      var fs = Math.min(band * 0.68, chord * 0.86);
      ctx.font = rf.weight + ' ' + fs + 'px ' + rf.css; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (var i = 0; i < n; i++) {
        var a = -Math.PI / 2 + slot * (i + 1);   // 맨 위 동그라미 오른쪽에서 시작해 시계 방향, 글자 머리는 바깥쪽
        ctx.save(); ctx.translate(c + tr * Math.cos(a), c + tr * Math.sin(a)); ctx.rotate(a + Math.PI / 2);
        var gw = Math.max(ctx.measureText(ring[i]).width, fs * 0.6), sx = Math.min(chord * 0.9 / gw, 1.12);
        ctx.scale(Math.max(sx, 0.7), 1.04); put(ctx, ring[i], fs * 0.03, fs, rf); ctx.restore();
      }
    }
    ctx.beginPath(); ctx.arc(c, c - tr, band * 0.16, 0, Math.PI * 2); ctx.fill();   // 맨 위 동그라미 표시
    var side = r2 * 2 * 0.74;
    grid(ctx, chars(o.center), c - side / 2, c - side / 2, side, side, font.center);
  }
  function drawSquare(ctx, N, o, font) {
    var m = N * 0.06, lw = N * 0.048, in2 = m + N * 0.075;
    ctx.lineWidth = lw; ctx.strokeRect(m + lw / 2, m + lw / 2, N - 2 * m - lw, N - 2 * m - lw);
    ctx.lineWidth = N * 0.012; ctx.strokeRect(in2, in2, N - 2 * in2, N - 2 * in2);
    var pad = in2 + N * 0.035;
    grid(ctx, chars(o.square), pad, pad, N - 2 * pad, N - 2 * pad, font.center);
  }
  function inkTexture(ctx, N, level, rand) {
    if (level === 'clean') return;
    var heavy = level === 'heavy';
    ctx.save(); ctx.globalCompositeOperation = 'destination-out';
    // 인주가 덜 묻은 자리 (넓고 옅게)
    for (var k = 0; k < (heavy ? 5 : 3); k++) {
      var x = rand() * N, y = rand() * N, r = N * (0.12 + rand() * 0.2), g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(0,0,0,' + (heavy ? 0.32 : 0.2) * (0.5 + rand() * 0.5) + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // 종이 결에 따라 빠진 작은 점
    var dots = Math.round(N * N / (heavy ? 160 : 320));
    for (var i = 0; i < dots; i++) {
      ctx.globalAlpha = 0.25 + rand() * (heavy ? 0.75 : 0.55);
      ctx.beginPath(); ctx.arc(rand() * N, rand() * N, 0.5 + rand() * (heavy ? 2.4 : 1.6), 0, Math.PI * 2); ctx.fillStyle = '#000'; ctx.fill();
    }
    // 가끔 긁힌 듯한 가는 틈
    ctx.globalAlpha = heavy ? 0.55 : 0.35; ctx.lineCap = 'round';
    for (var j = 0; j < (heavy ? 14 : 6); j++) {
      var sx = rand() * N, sy = rand() * N, ang = rand() * Math.PI, len = N * (0.03 + rand() * 0.07);
      ctx.lineWidth = 0.8 + rand() * 1.6; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len); ctx.strokeStyle = '#000'; ctx.stroke();
    }
    ctx.restore();
  }
  // o: { shape: round|square, ring, center, square, font: myeongjo|gothic, ink: clean|natural|heavy, color, seed }
  function draw(canvas, o, size) {
    var N = size || SIZE; canvas.width = N; canvas.height = N;
    var ctx = canvas.getContext('2d'), font = FONTS[o.font] || FONTS.seal;
    ctx.clearRect(0, 0, N, N); ctx.fillStyle = ctx.strokeStyle = o.color || COLORS[0][0];
    if (o.shape === 'square') drawSquare(ctx, N, o, font); else drawRound(ctx, N, o, font);
    inkTexture(ctx, N, o.ink || 'clean', rng([o.seed, o.shape, o.ring, o.center, o.square, o.font, o.ink].join('|')));
    // 가장자리를 아주 살짝 부드럽게 (지원하는 브라우저만)
    if ('filter' in ctx && o.ink !== 'clean') {
      var tmp = document.createElement('canvas'); tmp.width = N; tmp.height = N; var t = tmp.getContext('2d');
      t.filter = 'blur(0.45px)'; t.drawImage(canvas, 0, 0); ctx.clearRect(0, 0, N, N); ctx.drawImage(tmp, 0, 0);
    }
    return canvas;
  }

  /* ---------- 실제 인감 사진 → 투명 배경 도장 ---------- */
  // o: { threshold: 0.05~0.6, recolor: true|false, color }
  function fromPhoto(img, canvas, o) {
    var maxD = 900, w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, k = Math.min(1, maxD / Math.max(w, h));
    w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
    var src = document.createElement('canvas'); src.width = w; src.height = h; var s = src.getContext('2d'); s.drawImage(img, 0, 0, w, h);
    var px = s.getImageData(0, 0, w, h), d = px.data, t = o.threshold == null ? 0.22 : o.threshold;
    var col = hex(o.color || COLORS[0][0]), minX = w, minY = h, maxX = -1, maxY = -1;
    for (var i = 0; i < d.length; i += 4) {
      var r = d[i], g = d[i + 1], b = d[i + 2];
      var dark = 1 - (0.299 * r + 0.587 * g + 0.114 * b) / 255, red = Math.max(0, r - Math.max(g, b)) / 255;
      var a = Math.max(0, Math.min(1, (Math.max(dark, red * 1.15) - t) / 0.32));
      if (o.recolor) { d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; }
      d[i + 3] = Math.round(a * 255);
      if (a > 0.3) { var p = i / 4, x = p % w, y = (p - x) / w; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    }
    s.putImageData(px, 0, 0);
    var N = SIZE; canvas.width = N; canvas.height = N; var ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, N, N);
    if (maxX < 0) return { canvas: canvas, empty: true };
    var bw = maxX - minX + 1, bh = maxY - minY + 1, pad = Math.round(Math.max(bw, bh) * 0.04);
    minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad); bw = Math.min(w - minX, bw + pad * 2); bh = Math.min(h - minY, bh + pad * 2);
    var f = (N * 0.96) / Math.max(bw, bh), dw = bw * f, dh = bh * f;
    ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src, minX, minY, bw, bh, (N - dw) / 2, (N - dh) / 2, dw, dh);
    return { canvas: canvas, empty: false };
  }
  function hex(c) { var m = /^#?([0-9a-f]{6})$/i.exec(c || ''); var n = m ? parseInt(m[1], 16) : 0xC8201B; return [n >> 16 & 255, n >> 8 & 255, n & 255]; }

  // 저장 크기 맞추기 (서버 한도 안으로)
  function toPng(canvas) {
    var url = '', sizes = [SAVE, 360, 320, 280];
    for (var i = 0; i < sizes.length; i++) {
      var c2 = document.createElement('canvas'); c2.width = sizes[i]; c2.height = sizes[i];
      var x = c2.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(canvas, 0, 0, sizes[i], sizes[i]);
      url = c2.toDataURL('image/png'); if (url.length <= LIMIT) return url;
    }
    return url;
  }

  /* ---------- 대화 상자 ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }
  function shortName(company) { return String(company || '').replace(/\s*\(.*\)\s*$/, '').replace(/^(주식회사|㈜)\s*/, '').replace(/\s*(주식회사|㈜)$/, '').trim(); }
  function open(opt) {
    opt = opt || {};
    var company = opt.company || '주식회사', st = { shape: 'round', ring: company.replace(/\s*\(.*\)\s*$/, ''), center: CENTER[0], square: shortName(company) + '인', font: 'seal', ink: 'clean', color: COLORS[0][0], seed: 1 };
    var ph = { img: null, threshold: 0.22, recolor: true, empty: true }, tab = opt.tab === 'photo' ? 'photo' : 'make';
    var dlg = document.createElement('dialog'); dlg.className = 'sm-dlg';
    dlg.innerHTML = '<div class="sm-box" role="document">' +
      '<div class="sm-head"><h3>법인 도장 · ' + esc(company) + '</h3><button type="button" class="sm-x" data-close aria-label="닫기">✕</button></div>' +
      '<div class="sm-tabs" role="tablist"><button type="button" role="tab" data-tab="make">도장 만들기</button><button type="button" role="tab" data-tab="photo">실제 인감 사진으로</button></div>' +
      '<div class="sm-body"><div class="sm-prev"><div class="sm-canvas"><canvas width="' + SIZE + '" height="' + SIZE + '" aria-label="도장 미리보기"></canvas></div>' +
        '<div class="sm-mock" aria-hidden="true"><span>대표: 최시준</span><span class="sm-mock-stamp"><span>(인)</span><img alt=""></span></div><p class="sm-hint">계약서에는 오른쪽처럼 ‘(인)’ 위에 찍힙니다.</p></div>' +
      '<div class="sm-ctrl" data-pane="make">' +
        '<fieldset><legend>모양</legend><label><input type="radio" name="sm-shape" value="round"> 원형 (법인 인감 · 맨 위 동그라미)</label><label><input type="radio" name="sm-shape" value="square"> 사각 (직인 모양)</label></fieldset>' +
        '<label data-for="round">둘레 글자<input class="input" name="sm-ring" maxlength="16"></label>' +
        '<label data-for="round">가운데 글자<select class="input" name="sm-center">' + CENTER.map(function (c) { return '<option>' + c + '</option>'; }).join('') + '<option value="">직접 입력</option></select></label>' +
        '<label data-for="round" data-custom hidden>가운데 글자 직접 입력 <small>(1~9자, 한자도 됩니다)</small><input class="input" name="sm-center-text" maxlength="9"></label>' +
        '<label data-for="square">도장 글자 <small>(오른쪽 줄부터 위에서 아래로, 16자까지)</small><input class="input" name="sm-square" maxlength="16"></label>' +
        '<fieldset><legend>글꼴</legend>' + Object.keys(FONTS).map(function (k) { return '<label><input type="radio" name="sm-font" value="' + k + '"> ' + FONTS[k].label + '</label>'; }).join('') + '</fieldset>' +
        '<fieldset><legend>인주 질감</legend>' + INK.map(function (x) { return '<label><input type="radio" name="sm-ink" value="' + x[0] + '"> ' + x[1] + '</label>'; }).join('') + '<button type="button" class="btn btn-light btn-sm" data-seed>다른 무늬</button></fieldset>' +
        '<fieldset><legend>색</legend>' + COLORS.map(function (x) { return '<label class="sm-sw"><input type="radio" name="sm-color" value="' + x[0] + '"><span style="background:' + x[0] + '"></span>' + x[1] + '</label>'; }).join('') + '</fieldset>' +
      '</div>' +
      '<div class="sm-ctrl" data-pane="photo">' +
        '<p class="sm-tip">실제 <b>사용인감</b>을 흰 종이에 또렷하게 찍고, 그림자가 지지 않게 위에서 사진을 찍어 올려 주세요. 종이 배경은 지우고 도장만 남깁니다.</p>' +
        '<label class="btn btn-light btn-sm sm-file">사진 고르기 (JPG·PNG)<input type="file" accept="image/png,image/jpeg,image/webp" data-photo hidden></label>' +
        '<label>배경 지우기 세기 <small data-th-val></small><input type="range" name="sm-th" min="0.06" max="0.6" step="0.01"></label>' +
        '<label class="sm-check"><input type="checkbox" name="sm-recolor"> 인주색으로 맞추기 (사진 색이 탁할 때)</label>' +
        '<fieldset data-photo-colors><legend>색</legend>' + COLORS.map(function (x) { return '<label class="sm-sw"><input type="radio" name="sm-pcolor" value="' + x[0] + '"><span style="background:' + x[0] + '"></span>' + x[1] + '</label>'; }).join('') + '</fieldset>' +
        '<p class="sm-err" data-photo-err role="status"></p>' +
      '</div></div>' +
      '<div class="sm-foot"><p class="sm-note">‘도장 만들기’로 만든 그림은 전자 계약서용 도장이며, 등록된 사용인감의 인영과는 다를 수 있습니다. 실제 인감과 같은 모양이 필요하면 ‘실제 인감 사진으로’를 써 주세요.</p>' +
        '<div class="sm-btns"><button type="button" class="btn btn-light" data-close>취소</button><button type="button" class="btn btn-primary" data-save>이 도장 저장</button></div></div></div>';
    document.body.appendChild(dlg);
    var $ = function (q) { return dlg.querySelector(q); }, $$ = function (q) { return Array.prototype.slice.call(dlg.querySelectorAll(q)); };
    var cv = $('canvas'), mock = $('.sm-mock img');
    var set = function (name, v) { $$('[name=' + name + ']').forEach(function (r) { r.checked = r.value === v; }); };
    $('[name=sm-ring]').value = st.ring; $('[name=sm-square]').value = st.square; set('sm-shape', st.shape); set('sm-font', st.font); set('sm-ink', st.ink); set('sm-color', st.color); set('sm-pcolor', st.color);
    $('[name=sm-th]').value = ph.threshold; $('[name=sm-recolor]').checked = ph.recolor;
    function render() {
      if (tab === 'make') {
        $$('[data-for]').forEach(function (el) { el.hidden = el.getAttribute('data-for') !== st.shape; });
        var sel = $('[name=sm-center]'); $('[data-custom]').hidden = st.shape !== 'round' || sel.value !== '';
        draw(cv, st);
      } else {
        $('[data-th-val]').textContent = Math.round(ph.threshold * 100);
        $('[data-photo-colors]').hidden = !ph.recolor;
        if (ph.img) { var r = fromPhoto(ph.img, cv, { threshold: ph.threshold, recolor: ph.recolor, color: ph.color || st.color }); ph.empty = r.empty; $('[data-photo-err]').textContent = r.empty ? '도장 자국을 찾지 못했습니다. 배경 지우기 세기를 낮춰 보세요.' : ''; }
        else { var x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height); ph.empty = true; }
      }
      mock.src = cv.toDataURL('image/png');
      $('[data-save]').disabled = tab === 'photo' && ph.empty;
    }
    function showTab(t) {
      tab = t; $$('[data-tab]').forEach(function (b) { var on = b.getAttribute('data-tab') === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
      $$('[data-pane]').forEach(function (p) { p.hidden = p.getAttribute('data-pane') !== t; }); render();
    }
    function close() { try { dlg.close(); } catch (e) {} dlg.remove(); }
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    dlg.addEventListener('input', function (e) {
      var n = e.target.name;
      if (n === 'sm-ring') st.ring = e.target.value;
      else if (n === 'sm-square') st.square = e.target.value;
      else if (n === 'sm-center-text') st.center = e.target.value || '인';
      else if (n === 'sm-th') ph.threshold = Number(e.target.value);
      else return;
      render();
    });
    dlg.addEventListener('change', function (e) {
      var n = e.target.name, v = e.target.value;
      if (n === 'sm-shape') st.shape = v; else if (n === 'sm-font') st.font = v; else if (n === 'sm-ink') st.ink = v; else if (n === 'sm-color') st.color = v;
      else if (n === 'sm-pcolor') ph.color = v; else if (n === 'sm-recolor') ph.recolor = e.target.checked;
      else if (n === 'sm-center') { st.center = v || $('[name=sm-center-text]').value || '인'; }
      else if (e.target.hasAttribute('data-photo') && e.target.files[0]) {
        var file = e.target.files[0];
        if (file.size > 15 * 1024 * 1024) { $('[data-photo-err]').textContent = '15MB 이하 사진을 골라 주세요.'; return; }
        var im = new Image(), u = URL.createObjectURL(file);
        im.onload = function () { ph.img = im; URL.revokeObjectURL(u); render(); };
        im.onerror = function () { $('[data-photo-err]').textContent = '사진을 열 수 없습니다. JPG나 PNG로 다시 골라 주세요.'; };
        im.src = u; return;
      } else return;
      render();
    });
    dlg.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-close')) { close(); return; }
      if (b.hasAttribute('data-tab')) { showTab(b.getAttribute('data-tab')); return; }
      if (b.hasAttribute('data-seed')) { st.seed += 1; render(); return; }
      if (b.hasAttribute('data-save')) {
        if (tab === 'photo' && ph.empty) return;
        var url = toPng(cv); b.disabled = true;
        Promise.resolve(opt.onSave && opt.onSave(url)).then(function () { close(); }, function () { b.disabled = false; });
      }
    });
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    showTab(tab);
    ensureFont().then(function () { if (dlg.isConnected) render(); });
    return dlg;
  }

  window.SealMaker = { open: open, draw: draw, fromPhoto: fromPhoto, toPng: toPng, ensureFont: ensureFont, COLORS: COLORS };
})();
