/* 거래명세서 — 금액 계산·본문 HTML (2026-12-21)
   관리자 화면(assets/js/pages/admin-statements.js)이 쓰고, 테스트(tests/statement-doc.test.mjs)가 node에서 불러옵니다.
   모든 금액은 부가세 포함으로 보고, 공급가액은 합계 ÷ 1.1 을 반올림, 부가세는 그 나머지입니다. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.MEGASPOT_STATEMENT = factory(); })(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  var WD = ['일', '월', '화', '수', '목', '금', '토'];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { var n = Number(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isFinite(n) ? n : 0; }
  function won(n) { return Math.round(Number(n) || 0).toLocaleString('ko-KR'); }
  // 2880000 → '이백팔십팔만' (금 ○○ 원정에 씁니다)
  function hangul(n) {
    n = Math.floor(Math.abs(Number(n) || 0)); if (!n) return '영';
    var d = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'], small = ['', '십', '백', '천'], big = ['', '만', '억', '조'], out = '';
    for (var g = 0; n > 0; g++, n = Math.floor(n / 10000)) {
      var part = n % 10000, s = ''; if (!part) continue;
      for (var i = 3; i >= 0; i--) { var k = Math.floor(part / Math.pow(10, i)) % 10; if (k) s += (k === 1 && i > 0 ? '' : d[k]) + small[i]; }
      out = s + big[g] + out;
    }
    return out;
  }
  function dateText(s, withDay) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); if (!m) return '';
    var t = +m[1] + '년 ' + +m[2] + '월 ' + +m[3] + '일';
    return withDay === false ? t : t + '(' + WD[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()] + ')';
  }
  // 항목: { group, name, note, qty, unit, price, amount } — amount 를 비우면 수량 × 단가
  function line(r) {
    r = r || {}; var qty = num(r.qty), price = num(r.price), amount = String(r.amount == null ? '' : r.amount).trim() === '' ? qty * price : num(r.amount);
    return { group: String(r.group || '').trim() || '기타', name: String(r.name || '').trim(), note: String(r.note || '').trim(), qty: qty, unit: String(r.unit || '').trim(), price: price, amount: Math.round(amount) };
  }
  function totals(items) {
    var lines = (items || []).map(line).filter(function (r) { return r.name || r.amount; }), groups = [], byName = {};
    lines.forEach(function (r) { if (!byName[r.group]) { byName[r.group] = { name: r.group, lines: [], sum: 0 }; groups.push(byName[r.group]); } byName[r.group].lines.push(r); byName[r.group].sum += r.amount; });
    var total = lines.reduce(function (a, r) { return a + r.amount; }, 0), supply = Math.round(total / 1.1);
    return { lines: lines, groups: groups, total: total, supply: supply, vat: total - supply };
  }
  function qtyText(r) { return r.qty ? won(r.qty) + (r.unit || '') : (r.unit || ''); }
  function row(th, td, cls) { return td ? '<tr><th>' + th + '</th><td' + (cls ? ' class="' + cls + '"' : '') + '>' + td + '</td></tr>' : ''; }
  // d: { supplier:{company,rep,bizno,address,type,item,phone}, seal, buyer:{name,rep,bizno,address,event}, use_date, use_time, space, issued, traded, items, paid, memo }
  function html(d) {
    d = d || {}; var s = d.supplier || {}, b = d.buyer || {}, t = totals(d.items), no = 0;
    var sealImg = d.seal ? '<img class="sd-seal" src="' + esc(d.seal) + '" alt="">' : '';
    var body = t.groups.map(function (g) {
      return g.lines.map(function (r, i) {
        return '<tr><td class="sd-c sd-muted">' + (++no) + '</td>' + (i === 0 ? '<td class="sd-cat" rowspan="' + g.lines.length + '">' + esc(g.name) + '</td>' : '') +
          '<td><b>' + esc(r.name) + '</b>' + (r.note ? '<small>' + esc(r.note) + '</small>' : '') + '</td><td class="sd-r">' + esc(qtyText(r)) + '</td><td class="sd-r">' + (r.price ? won(r.price) : '') + '</td><td class="sd-r">' + won(r.amount) + '</td></tr>';
      }).join('') + (t.groups.length > 1 ? '<tr class="sd-sub"><td></td><td></td><td colspan="3" class="sd-r">' + esc(g.name) + ' 소계</td><td class="sd-r">' + won(g.sum) + '</td></tr>' : '');
    }).join('');
    var parts = t.groups.length > 1 ? t.groups.map(function (g) { return esc(g.name) + ' ' + won(g.sum) + '원'; }).join(', ') + '으로 구분했으며 ' : '';
    return '<div class="sd-page">' +
      '<div class="sd-top"><h1>거래명세서</h1><div class="sd-meta">' + (d.issued ? '작성일 ' + dateText(d.issued, false) : '') + (d.traded ? '<br>거래일 ' + dateText(d.traded) : '') + '</div></div>' +
      '<div class="sd-parties"><div class="sd-box"><h3>공급받는 자</h3><table>' + row('상호(성명)', esc(b.name) || '&nbsp;', 'sd-to') + row('대표자', esc(b.rep)) + row('등록번호', esc(b.bizno)) + row('주소', esc(b.address)) + row('행사명', esc(b.event)) +
      row('이용일', esc([dateText(d.use_date), d.use_time].filter(Boolean).join(' '))) + row('이용 공간', esc(d.space)) + '</table><div class="sd-sir">귀하</div></div>' +
      '<div class="sd-box"><h3>공급자</h3><table><tr><th>상호</th><td class="sd-co">' + esc(s.company) + ' <span class="sd-in">(인)</span>' + sealImg + '</td></tr>' + row('대표자', esc(s.rep)) + row('등록번호', esc(s.bizno)) + row('주소', esc(s.address)) +
      row('업태·종목', esc([s.type, s.item].filter(Boolean).join(' · '))) + row('연락처', esc(s.phone)) + '</table></div></div>' +
      '<div class="sd-amount"><span>합계 금액 (부가세 포함)</span><span>금 ' + hangul(t.total) + ' 원정 &nbsp;<b>₩' + won(t.total) + '</b></span></div>' +
      '<h2>거래 내역</h2><table class="sd-lines"><colgroup><col style="width:40px"><col style="width:92px"><col><col style="width:70px"><col style="width:90px"><col style="width:130px"></colgroup>' +
      '<thead><tr><th>No</th><th>구분</th><th>내용</th><th class="sd-r">수량</th><th class="sd-r">단가</th><th class="sd-r">금액</th></tr></thead><tbody>' + body +
      '<tr class="sd-tot"><td colspan="3" class="sd-r sd-muted">공급가액 ' + won(t.supply) + ' + 부가세 ' + won(t.vat) + '</td><td colspan="2" class="sd-r sd-lab">합계 (부가세 포함)</td><td class="sd-r sd-big">' + won(t.total) + '원</td></tr></tbody></table>' +
      (d.paid ? '<div class="sd-paid"><span>위 금액을 정히 영수(결제 완료)하였습니다.</span><span class="sd-stamp">결제 완료</span></div>' : '') +
      '<div class="sd-foot">· ' + parts + '모든 금액은 부가세 포함입니다.' + (d.memo ? '<br>· ' + esc(d.memo).replace(/\n/g, '<br>· ') : '') + '</div></div>';
  }
  return { hangul: hangul, dateText: dateText, line: line, totals: totals, html: html, won: won };
});
