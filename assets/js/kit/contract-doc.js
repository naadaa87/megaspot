/* 메가스팟 공간대관 계약서 — 본문·금액 계산·화면 (2026-11-24)
   계약 조항은 운영자가 준 계약서 양식(공간대관 계약서.docx)의 문구를 그대로 옮겼습니다. 조항을 고치면 TERMS_VERSION 을 바꿔 주세요.
   서버(functions/api/_contracts.js)와 고객 화면(/contract/)·관리자 화면이 같이 씁니다. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.MEGASPOT_CONTRACT = factory(); })(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  var TERMS_VERSION = '2026-11-24';
  var OPERATOR = { name: '주식회사 지유공간개발 (메가스팟)', company: '주식회사 지유공간개발', rep: '대표 최시준', rep_name: '최시준', bizno: '757-86-04159', address: '경기도 화성시 병점구 경기대로 1014, 6층 603호 1023번', phone: '010-2384-9580', email: 'spaceblank0100@gmail.com' };
  // 고객 화면의 회사 표기는 주식회사 지유공간개발로 통일 (2026-12-01). 예전 기본값(블랭크)으로 저장된 설정은 서버가 읽을 때 새 기본값으로 바꿔 읽습니다.
  // 이미 만든 계약서는 만들 때 저장한 운영자 정보를 그대로 보여 줍니다.
  var OLD_OPERATOR = { name: '주식회사 블랭크 (메가스팟)', company: '주식회사 블랭크', bizno: '161-86-03494', address: '서울특별시 강남구 영동대로 602, 6층 제트71' };
  // 계약자(운영자) 고르기 (2026-12-01) — 계약서마다 지유공간개발 또는 블랭크를 고릅니다. 연락처·이메일은 계약서 설정 값을 씁니다.
  var COMPANIES = [
    ['jiyu', { name: OPERATOR.name, company: OPERATOR.company, rep: '대표 최시준', rep_name: '최시준', bizno: OPERATOR.bizno, address: OPERATOR.address }],
    ['blank', { name: OLD_OPERATOR.name, company: OLD_OPERATOR.company, rep: '대표 최시준', rep_name: '최시준', bizno: OLD_OPERATOR.bizno, address: OLD_OPERATOR.address }]
  ];
  function operatorKey(op) { op = op || {}; for (var i = 0; i < COMPANIES.length; i++) if (op.bizno === COMPANIES[i][1].bizno) return COMPANIES[i][0]; return ''; }
  function companyOf(key) { for (var i = 0; i < COMPANIES.length; i++) if (COMPANIES[i][0] === key) return COMPANIES[i][1]; return null; }
  // 대관료 입금 계좌는 실제 통장 명의 그대로 둡니다 (functions/api/_business.js RENTAL_BANK 와 같음)
  var BANK = { bank: '하나은행', number: '298-910064-39104', holder: '주식회사 블랭크' };
  var SPACES = { 'megaspot-gundae': '메가스팟 건대 1호점', 'megaspot-gundae-2': '메가스팟 건대 2호점' };
  var SPACE_ADDRESS = '서울특별시 광진구 화양동 10-1 한아름건물 2층';
  var OPTIONS = [['manager', '현장 매니저'], ['cleaning', '뒷정리·청소'], ['disposable', '1회용 세트'], ['banner', '현수막·X배너'], ['catering', '출장뷔페·케이터링'], ['etc', '기타']];
  var METHODS = [['card', '카드'], ['transfer', '계좌이체'], ['corp_card', '법인카드'], ['tax_invoice', '세금계산서 발행']];
  // 잔금 결제 시점 (2026-12-01) — 잔금 결제일을 따로 적을 때 함께 표시. 이용일 뒤 결제도 고를 수 있습니다.
  var BALANCE_WHEN = [['before', '이용일 전'], ['day', '이용 당일'], ['after', '이용 후']];
  var EXTRA_PERSON = 10000, SECURITY = 150000;
  var INTRO = "{company}(이하 '운영자')와 아래 대관자(이하 '대관자')는 메가스팟 공간 이용에 관하여 다음과 같이 계약을 맺는다. 빈칸은 예약 확정 내용과 견적서에 맞춰 채운다.";
  // { t: 제목, p: [문단], li: [목록], refund: true(환불표) } — {security} 는 보증금 금액으로 바뀝니다
  var CLAUSES = [
    { t: '제1조 (계약의 성립)', p: ['이 계약은 대관자가 대관료를 결제하고 운영자가 예약을 확정한 때 성립한다. 예약 신청이나 문의만으로는 날짜가 확보되지 않는다.'] },
    { t: '제2조 (이용 시간)', p: ['① 입실, 준비, 행사, 정리, 퇴실은 모두 계약한 이용 시간 안에서 마친다.', '② 이용 시간을 넘기면 그 시간대의 시간당 요금을 1시간 단위로 더 낸다. 1시간이 안 되는 초과도 1시간으로 계산하며, 다음 예약이 있으면 연장할 수 없다.'] },
    { t: '제3조 (이용 인원)', p: ['① 실제 인원이 계약 인원보다 많으면 늘어난 1명당 10,000원을 이용 당일 정산한다. 적게 오더라도 대관료는 줄지 않는다.'] },
    { t: '제4조 (보증금)', p: ['① 대관자는 이용일 15일 전까지 보증금 {security}원을 결제한다.', '② 운영자는 이용이 끝난 뒤 기본 정리, 파손·오염, 부착물 제거를 확인하고 3영업일 안에 보증금을 환급한다. 손해가 있으면 보증금에서 빼고, 모자라는 금액은 따로 청구한다.'] },
    { t: '제5조 (취소와 환불)', p: ['① 대관자가 예약을 취소하면 이용일을 기준으로 아래와 같이 환불한다.'], refund: true, p2: ['② 이용일이나 시간을 바꾸려면 운영자와 협의한다. 빈 날짜가 있을 때만 옮길 수 있다.', '③ 환불은 결제한 수단으로 한다. 카드 결제는 카드사에 따라 3~7영업일이 걸릴 수 있다.'] },
    { t: '제6조 (지켜야 할 사항)', p: ['① 대관자와 참석자는 다음을 지킨다.'], li: ['건물 안은 필수 금연이며, 흡연은 건물이 정한 곳에서만 한다.', '폭죽, 불꽃, 인화성 물질은 반입하지 않는다. 케이크 초처럼 불을 쓰는 물품은 미리 알린다.', '벽, 천장, 기둥, 바닥에 테이프·못·스티커를 붙이지 않는다. 장식이 필요하면 미리 협의하고, 끝나면 떼어 낸다.', '운영자 동의 없이 공간을 다른 사람에게 재판매 하지 않는다.', '이웃과 건물에 피해를 주는 행위, 지나친 소음, 불법 행위, 미성년자 음주는 허용하지 않는다.'],
      p2: ['② 위 사항을 어겨 안전에 문제가 생기면 운영자는 바로잡아 달라고 요청할 수 있다. 따르지 않으면 이용을 중단할 수 있으며, 대관자의 중대한 귀책사유로 인한 이용 중단은 대관료가 환급되지 않는다.'] },
    { t: '제7조 (반입과 원상복구)', p: ['① 외부 식음료, 대형 장비, 대형 장식물을 가져오려면 미리 알린다. 큰 짐이나 장비는 엘리베이터 규격과 동선을 먼저 확인하여, 건물 관리사무소의 안전규칙을 따른다.', '② 이용이 끝나면 테이블·의자를 운영자가 안내한 상태로 돌려놓고, 가져온 물품과 쓰레기를 한곳에 기본 정리를 하여야 한다. 쓰레기는 운영자가 안내한 방법으로 분리한다.', '③ 뒷정리·청소 지원을 신청했다면 ②의 정리는 운영자가 진행한다. 가져온 물품은 대관자가 챙겨 간다.'] },
    { t: '제8조 (손해와 책임)', p: ['① 대관자나 참석자의 잘못으로 시설·비품이 망가지거나, 파손/오염 시 대관자가 수리비나 실제 손해를 배상한다.', '② 행사 중 참석자의 안전과 질서는 대관자가 관리하여야 한다. 다만 시설 결함으로 생긴 사고는 운영자가 관리한다.', '③ 대관자가 가져온 물품의 분실, 도난, 파손은 운영자에게 고의나 중대한 과실이 없으면 운영자가 책임지지 않는다.'] },
    { t: '제9조 (기타)', p: ['① 주차 방법과 요금은 예약이 확정된 뒤 따로 안내한다.', '② 이 계약서에 없는 내용은 메가스팟 이용 안내(megaspot.kr)와 일반 상관례를 따른다. 분쟁은 먼저 서로 협의해 풀고, 협의가 안 되면 민사소송법에 따른 관할 법원에서 해결한다.'] }
  ];
  var REFUND = [['결제 후 2시간 이내', '100%'], ['이용일 15일 이상 전', '100%'], ['이용일 8~14일 전', '80%'], ['이용일 6~7일 전', '60%'], ['이용일 4~5일 전', '30%'], ['이용일 3일 전 ~ 당일', '환불 없음']];
  var SIGN_TEXT = '양측은 위 내용을 확인하고 계약을 맺으며, 계약서 2부에 서명해 1부씩 나눠 갖는다. PDF나 전자 서명으로 주고받아도 효력은 같다.';
  var WD = ['일', '월', '화', '수', '목', '금', '토'];

  function n(v) { v = Math.round(Number(v)); return isFinite(v) && v > 0 ? v : 0; }
  // 대관료 합계 = 공간 이용료 + 추가 인원 + 부가 옵션 − 할인 · 잔금 = 합계 − 예약금
  function totals(fee) {
    fee = fee || {};
    var extra = n(fee.extra_people) * EXTRA_PERSON, total = Math.max(0, n(fee.space) + extra + n(fee.options_amount) - n(fee.discount));
    var deposit = n(fee.deposit), balance = Math.max(0, total - deposit);
    return { extra_amount: extra, total: total, balance: balance, paid_full: total > 0 && deposit >= total };
  }
  function hours(start, end) {
    var a = /^(\d{2}):(\d{2})$/.exec(start || ''), b = /^(\d{2}):(\d{2})$/.exec(end || ''); if (!a || !b) return null;
    var s = +a[1] * 60 + +a[2], e = +b[1] * 60 + +b[2]; if (e <= s) e += 1440;
    var h = (e - s) / 60; return Math.round(h * 10) / 10;
  }
  function dateText(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? +m[1] + '년 ' + +m[2] + '월 ' + +m[3] + '일 (' + WD[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()] + '요일)' : ''; }
  // 연속 대관 기간 (2026-12-28): c.period.days = [{ date, start, end }] 2일 이상일 때만. 이용일·시간(c.date·start·end)은 첫날과 같습니다.
  function period(c) {
    var days = c && c.period && c.period.days;
    if (!days || days.length < 2) return null;
    for (var i = 0; i < days.length; i++) if (!days[i] || !/^\d{4}-\d{2}-\d{2}$/.test(days[i].date || '')) return null;
    return days;
  }
  function shortDate(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? +m[2] + '월 ' + +m[3] + '일 (' + WD[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()] + ')' : ''; }
  // '2027년 1월 20일 (수) ~ 1월 22일 (금) · 3일' — 연속 대관이 아니면 이용일 한 줄
  function periodText(c) {
    var days = period(c); if (!days) return dateText(c && c.date);
    var a = days[0].date, b = days[days.length - 1].date;
    return +a.slice(0, 4) + '년 ' + shortDate(a) + ' ~ ' + (a.slice(0, 4) !== b.slice(0, 4) ? +b.slice(0, 4) + '년 ' : '') + shortDate(b) + ' · ' + days.length + '일';
  }
  function periodHours(c) {
    var days = period(c); if (!days) return hours(c && c.start, c && c.end);
    var sum = 0; for (var i = 0; i < days.length; i++) { var h = hours(days[i].start, days[i].end); if (h == null) return null; sum += h; }
    return Math.round(sum * 10) / 10;
  }
  function dotDate(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? m[1] + '. ' + m[2] + '. ' + m[3] + '.' : ''; }
  // 잔금 줄: 결제일·시점을 따로 정했으면 그대로, 아니면 예전처럼 '이용일 n일 전까지'
  function balanceWhen(f, useDate) {
    f = f || {}; var w = f.balance_when;
    if (!w && f.balance_date && useDate) w = f.balance_date < useDate ? 'before' : f.balance_date > useDate ? 'after' : 'day';
    for (var i = 0; i < BALANCE_WHEN.length; i++) if (BALANCE_WHEN[i][0] === w) return BALANCE_WHEN[i][1];
    return '';
  }
  function balanceText(f, useDate, t) {
    f = f || {}; t = t || totals(f);
    if (t.paid_full) return '해당 없음 (전액 결제)';
    if (f.balance_date || f.balance_when) {
      var parts = [], when = balanceWhen(f, useDate);
      if (f.balance_date) parts.push('결제일 ' + dotDate(f.balance_date));
      if (when) parts.push(when + ' 결제');
      return won(t.balance) + ' (' + parts.join(', ') + ')';
    }
    return won(t.balance) + ' (이용일 ' + (f.balance_days ? n(f.balance_days) : '　　') + '일 전까지, 전액 결제 시 해당 없음)';
  }
  function won(v) { return n(v).toLocaleString('ko-KR') + '원'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nl(s) { return esc(s).replace(/\n/g, '<br>'); }
  function estimateHtml(fee, t) {
    var space = fee.space_items || [], options = fee.option_items || [];
    if (!space.length && !options.some(function (item) { return item.detail; })) return '';
    var rows = space.length ? space.slice() : [{ label: '공간 이용료', amount: fee.space }];
    if (fee.base_people || t.extra_amount) rows.push({ label: '추가 인원', amount: t.extra_amount,
      detail: (fee.base_people ? n(fee.base_people).toLocaleString('ko-KR') + '명 기본 포함 · ' : '') +
        '초과 ' + n(fee.extra_people).toLocaleString('ko-KR') + '명 × ' + won(EXTRA_PERSON) });
    if (options.length) rows = rows.concat(options);
    else if (fee.options_amount) rows.push({ label: '부가 옵션', amount: fee.options_amount });
    if (fee.discount) rows.push({ label: '할인·협찬', amount: -n(fee.discount) });
    return '<h3 class="cdoc-estimate-title">세부 견적</h3><table class="cdoc-tbl cdoc-estimate"><thead><tr><th scope="col">항목 및 산출 내역</th><th scope="col">금액</th></tr></thead><tbody>' +
      rows.map(function (item) {
        return '<tr class="cdoc-estimate-row"><td><b>' + esc(item.label) + '</b>' +
          (item.detail ? '<div class="cdoc-estimate-detail">' + nl(item.detail) + '</div>' : '') +
          '</td><td>' + (item.amount < 0 ? '−' : '') + won(Math.abs(item.amount || 0)) + '</td></tr>';
      }).join('') + '</tbody><tfoot><tr><td><b>합계 (부가세 포함)</b></td><td><b>' + won(t.total) + '</b></td></tr></tfoot></table>';
  }
  function blank(v, w) { return v ? esc(v) : '<span class="cdoc-blank" style="min-width:' + (w || 6) + 'em"></span>'; }
  function cb(on, label) {
    var mark = on ? '<svg viewBox="0 0 12 12" width="10" height="10" focusable="false"><path d="m2.5 6 2.25 2.25 4.75-4.75" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' : '';
    return '<span class="cdoc-choice"><span class="cdoc-cb' + (on ? ' on' : '') + '" aria-hidden="true">' + mark + '</span><span class="cdoc-cbl">' + (on ? '<span class="sr-only">선택: </span>' : '') + esc(label) + '</span></span>';
  }
  function checkGroup(choices) { return '<div class="cdoc-cbs">' + choices.join('') + '</div>'; }

  var SERVICE_TERMS_VERSION = 'service-2026-12-30-v2';
  var FOOD_LABELS = { catering: '출장뷔페', reception: '케이터링', cocktail: '출장 칵테일' };
  // 코스 메뉴·세팅 사진 안내서 (고객 계약 화면에서 내려받기) — 파일이 있는 코스만
  var MENU_GUIDES = { basic: '/assets/docs/megaspot-catering-basic-menu.pdf' };
  // 식음료 계약 기본 조건 (2026-12-30) — 계약서 설정에서 바꿀 수 있고, 계약서마다 문구를 고칠 수 있습니다.
  //  confirm_days: 행사 며칠 전까지 인원·메뉴 확정·전액 환불 / partial_days: 일부 환불을 받는 마지막 날 / partial_rate: 그때 환불 비율(%)
  var FOOD_TERMS = { confirm_days: 7, partial_days: 4, partial_rate: 50 };
  function cleanFoodTerms(v) {
    v = v || {};
    var pick = function (key, lo, hi) { var x = Number(v[key]); return v[key] == null || v[key] === '' || !isFinite(x) ? FOOD_TERMS[key] : Math.max(lo, Math.min(hi, Math.round(x))); };
    var confirm = pick('confirm_days', 1, 60);
    return { confirm_days: confirm, partial_days: Math.min(pick('partial_days', 1, 60), confirm), partial_rate: pick('partial_rate', 0, 100) };
  }
  function shiftDay(iso, days) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
  // 행사일에 맞춰 확정일·취소 환불·변경·결제 문구를 만듭니다. 이미 지난 날짜는 오늘로 당깁니다.
  // 결제일은 고객에게 따로 안내하므로 문구에 넣지 않습니다. 필요하면 계약서마다 직접 적습니다.
  // d: { date, meal_time, kinds, unit(1인 부가세 포함 금액) }  o: { terms, bank, today }
  function foodTerms(d, o) {
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) return null;
    o = o || {};
    var t = cleanFoodTerms(o.terms), bank = Object.assign({}, BANK, o.bank || {}), md = function (iso) { return shortDate(iso).replace(' (', '('); };
    var due = shiftDay(d.date, -t.confirm_days), partialFrom = shiftDay(due, 1), partialTo = shiftDay(d.date, -t.partial_days), noneFrom = shiftDay(d.date, 1 - t.partial_days);
    var deadline = o.today && due < o.today ? (o.today < d.date ? o.today : d.date) : due;
    var partial = t.partial_rate > 0 && partialFrom <= partialTo, buffet = !d.kinds || (d.kinds.length === 1 && d.kinds[0] === 'catering');
    if (!partial) noneFrom = partialFrom;
    var meal = /^(\d{2}):(\d{2})$/.exec(d.meal_time || ''), setup = meal ? ('0' + ((+meal[1] + 22) % 24)).slice(-2) + ':' + meal[2] : '';
    return {
      deadline: deadline,
      schedule: !buffet ? '' : (meal ? '세팅 ' + setup + '부터 (식사 시작 2시간 전)\n식사 ' + d.meal_time + ' 시작, 최대 3시간' : '식사 시작 시각은 협의해 정하고, 세팅은 식사 시작 2시간 전부터 합니다.\n식사는 시작부터 최대 3시간입니다.') + '\n식사가 끝나면 식기와 기물을 모두 철수합니다.',
      extra: '최종 인원을 ' + md(deadline) + '까지 알려 주세요. ' + (d.unit ? '인원이 늘면 1명당 ' + won(d.unit) + '(부가세 포함)이 더해지고, ' : '인원이 늘면 늘어난 만큼 금액이 더해지고, ') + '확정일이 지난 뒤에는 인원이 줄어도 금액은 그대로입니다.',
      after: md(due) + '까지 취소: 전액 환불\n' + (partial ? md(partialFrom) + (partialTo > partialFrom ? '부터 ' + md(partialTo) + '까지' : '') + ' 취소: ' + t.partial_rate + '% 환불\n' : '') +
        md(noneFrom) + '부터 행사 당일 취소: 환불 없음\n공급 사업자 사정으로 제공하지 못하면 받은 금액을 모두 돌려드립니다.',
      change: '행사일·메뉴 변경은 ' + md(deadline) + '까지 협의할 수 있습니다. 계절과 식재료 수급에 따라 일부 메뉴는 같은 급의 다른 요리로 바뀔 수 있습니다.',
      payment: '서비스 총액을 계좌이체\n' + bank.bank + ' ' + bank.number + ' (예금주: ' + bank.holder + ')',
      special: buffet ? '알레르기나 피해야 할 재료는 인원 확정일까지 알려 주세요.\n위생을 위해 남은 음식은 포장해 드리지 않습니다.' : ''
    };
  }
  function isService(c) { return !!c && (c.type === 'food' || c.type === 'mc'); }
  function title(c) {
    var kinds = c && c.type === 'food' && c.service && c.service.kinds || [];
    return kinds.length === 1 && FOOD_LABELS[kinds[0]] ? FOOD_LABELS[kinds[0]] + ' 계약서' : c && c.type === 'food' ? '식음료 서비스 계약서' : c && c.type === 'mc' ? '행사 진행(MC) 계약서' : '공간대관 계약서';
  }
  function serviceTotals(c) {
    var p = (c && c.price) || {};
    var supply = (p.items || []).reduce(function (sum, row) { return sum + n(row.amount); }, 0), vat = n(p.vat), total = supply + vat;
    return { supply: supply, vat: vat, total: total, additional: c.billing === 'included' ? 0 : total };
  }
  function timeRange(start, end, overnight) {
    return start && end ? start + ' ~ ' + (overnight ? '다음 날 ' : '') + end : '';
  }
  function serviceHtml(c, o) {
    var food = c.type === 'food', s = c.service || {}, r = c.renter || {}, op = c.operator || {}, p = c.price || {}, t = serviceTotals(c);
    var section = function (heading, rows, body) {
      return '<section class="cdoc-sec"><h2>' + esc(heading) + '</h2>' + (rows.length ? '<table class="cdoc-tbl cdoc-kv"><tbody>' + rows.filter(function (row) { return row[1]; }).map(function (row) {
        return '<tr><th scope="row">' + esc(row[0]) + '</th><td>' + nl(row[1]) + '</td></tr>';
      }).join('') + '</tbody></table>' : '') + (body || '') + '</section>';
    };
    var h = '<article class="cdoc cdoc-service' + (food ? ' cdoc-food' : '') + '" lang="ko"><header class="cdoc-head"><div class="cdoc-brand">MEGASPOT</div><h1>메가스팟 ' + title(c) + '</h1>' +
      (c.id ? '<p class="cdoc-no">계약 번호 ' + esc(c.id) + '</p>' : '') + '</header>';
    if (c.amends) h += '<p class="cdoc-intro">변경 계약 · 기존 계약 번호 ' + esc(c.amends) + '<br>변경 계약이 발효되면 아래 내용이 기존 계약의 해당 내용을 변경합니다.</p>';
    var party = '<table class="cdoc-tbl cdoc-party"><thead><tr><th scope="col">구분</th><th scope="col">공급 사업자</th><th scope="col">고객</th></tr></thead><tbody>' +
      [['상호·성명', 'name'], ['대표자·담당자', 'rep'], ['사업자등록번호', 'bizno'], ['주소', 'address'], ['연락처', 'phone'], ['이메일', 'email']].map(function (row) {
        return '<tr><th scope="row">' + esc(row[0]) + '</th><td>' + esc(op[row[1]]) + '</td><td>' + esc(r[row[1]]) + '</td></tr>';
      }).join('') + '</tbody></table>';
    h += section('1. 계약 당사자', [], party);
    var price = '<table class="cdoc-tbl cdoc-estimate"><thead><tr><th scope="col">항목 및 산출 내역</th><th scope="col">금액</th></tr></thead><tbody>' +
      (p.items || []).map(function (item) {
        return '<tr class="cdoc-estimate-row"><td><b>' + esc(item.label) + '</b>' + (item.detail ? '<div class="cdoc-estimate-detail">' + nl(item.detail) + '</div>' : '') +
          '</td><td>' + (item.amount == null ? '—' : won(item.amount)) + '</td></tr>';
      }).join('') + '<tr><td>공급가액</td><td>' + won(t.supply) + '</td></tr><tr><td>부가세</td><td>' + (p.vat == null ? '—' : won(t.vat)) +
      '</td></tr></tbody><tfoot><tr><td><b>서비스 총액</b></td><td><b>' + won(t.total) + '</b></td></tr></tfoot></table>';
    var billing = c.billing === 'included' ? '대관 계약 ' + c.parent + '에 포함 · 별도 청구 0원' : c.billing === 'separate' ? '별도 청구 ' + won(t.additional) : '';
    // 식음료 계약서는 한눈에 읽히게 다섯 묶음으로 줄였습니다 (2026-12-30)
    if (food) {
      h += section('2. 행사와 식음료', [['행사명', c.event], ['행사 일시', [dateText(c.date), timeRange(c.start, c.end, c.overnight)].filter(Boolean).join(' ')], ['장소', c.location],
        ['인원', c.headcount ? n(c.headcount).toLocaleString('ko-KR') + '명' : ''], ['서비스', (s.kinds || []).map(function (key) { return FOOD_LABELS[key]; }).filter(Boolean).join(' · ')],
        ['메뉴와 제공 범위', s.scope], ['세팅·식사·철수', s.schedule], ['알레르기·현장 요청', s.dietary]]);
      h += section('3. 금액과 결제', [], price + '<table class="cdoc-tbl cdoc-kv cdoc-pay"><tbody>' + [['청구 방식', c.billing === 'included' ? billing : ''], ['결제', c.payment]].filter(function (row) { return row[1]; })
        .map(function (row) { return '<tr><th scope="row">' + row[0] + '</th><td>' + nl(row[1]) + '</td></tr>'; }).join('') + '</tbody></table>');
      h += section('4. 함께 지킬 내용', [['인원·메뉴 확정', [dateText(s.deadline), s.extra].filter(Boolean).join('\n')], ['취소와 환불', c.after], ['변경', c.change], ['그 밖의 약속', c.special]]);
    } else {
      h += section('2. 행사 정보', [['행사명', c.event], ['행사일', dateText(c.date)], ['행사 시간', timeRange(c.start, c.end, c.overnight)],
        ['행사 장소', c.location], ['행사 인원', c.headcount ? n(c.headcount).toLocaleString('ko-KR') + '명' : '']]);
      h += section('3. 서비스 범위', [['확정 진행자', s.host], ['실제 진행 시간', timeRange(s.start, s.end, s.overnight)], ['도착·리허설', s.rehearsal],
        ['진행 범위', s.scope], ['대본·큐시트·준비물 분담', s.prep], ['시간 초과·추가 업무', s.extra], ['대체 진행 조건', s.replacement]]);
      h += section('4. 서비스 금액', [], price);
      h += section('5. 청구 및 결제 약정', [['청구 방식', billing], ['결제 방법·기한', c.payment]]);
      h += section('6. 취소·변경 및 특약', [['취소 및 환불', c.after], ['일정·구성 변경', c.change], ['특약', c.special || '없음']]);
    }
    var cd = o.signed_at ? dateText(String(o.signed_at).slice(0, 10)) : '';
    var proof = o.signed_at ? '<p class="cdoc-evidence">전자서명 기록 · ' + esc(o.signed_at) + ' (한국 시간) · ' + esc(o.signer || r.rep) + ' · 계약 번호 ' + esc(c.id) +
      (o.hash ? ' · 문서 확인값 ' + esc(String(o.hash).slice(0, 16)) : '') + '</p>' : '<p class="cdoc-evidence">서명 전 문서입니다.</p>';
    h += '<section class="cdoc-sec cdoc-sign"><h2>' + (food ? 5 : 7) + '. 서명</h2><p>계약 당사자는 위 계약 내용을 확인합니다.</p>' +
      (cd ? '<p class="cdoc-date"><b>계약일 ' + esc(cd) + '</b></p>' : '') +
      '<table class="cdoc-tbl cdoc-signs"><thead><tr><th scope="col">공급 사업자</th><th scope="col">고객</th></tr></thead><tbody><tr><td>' +
      esc(op.name) + '<br>' + esc(op.rep) + (o.seal ? ' <span class="cdoc-stamp cdoc-sealed"><span class="cdoc-in">(인)</span><img class="cdoc-seal" src="' + esc(o.seal) + '" alt="공급사 도장"></span>' : ' <span class="cdoc-stamp">(인)</span>') +
      '</td><td>' + esc(r.name) + '<br>' + esc(r.rep) + ' <span class="cdoc-stamp">' +
      (o.signature ? '<img src="' + esc(o.signature) + '" alt="고객 서명">' : o.signed_at ? '<span class="cdoc-esign">' + esc(o.signer || r.rep) + '<small>전자서명</small></span>' : '(서명 또는 인)') +
      '</span></td></tr></tbody></table>' + proof + '</section>';
    return h + '</article>';
  }

  // c: 계약 내용 { id, renter, space, date, start, end, event, headcount, booking_code, fee, special }
  // o: { seal: 운영자 도장 그림, signature: 대관자 서명 그림, signed_at, signer, hash, contract_date, draft }
  function html(c, o) {
    c = c || {}; o = o || {};
    if (isService(c)) return serviceHtml(c, o);
    var r = c.renter || {}, f = c.fee || {}, t = totals(f), op = Object.assign({}, OPERATOR, c.operator || {}), bank = Object.assign({}, BANK, f.bank || {});
    var days = period(c), hrs = periodHours(c), opts = f.options || [], methods = f.methods || [], security = f.security == null ? SECURITY : n(f.security);
    var estimate = estimateHtml(f, t);
    var row = function (k, v) { return '<tr><th scope="row">' + k + '</th><td>' + v + '</td></tr>'; };
    var h = '<article class="cdoc" lang="ko">';
    h += '<header class="cdoc-head"><div class="cdoc-brand">MEGASPOT</div><h1>메가스팟 공간대관 계약서</h1>' + (c.id ? '<p class="cdoc-no">계약 번호 ' + esc(c.id) + '</p>' : '') + '</header>';
    h += '<p class="cdoc-intro">' + esc(INTRO.replace('{company}', op.company || OPERATOR.company)) + '</p>';
    // 1. 계약 당사자
    h += '<section class="cdoc-sec"><h2>1. 계약 당사자</h2><table class="cdoc-tbl cdoc-party"><thead><tr><th scope="col">구분</th><th scope="col">운영자</th><th scope="col">대관자</th></tr></thead><tbody>' +
      [['상호·성명', op.name, r.name], ['대표자·담당자', op.rep, r.rep], ['사업자등록번호', op.bizno, r.bizno || '(법인·단체인 경우)'], ['주소', op.address, r.address], ['연락처', op.phone, r.phone], ['이메일', op.email, r.email]]
        .map(function (x) { return '<tr><th scope="row">' + x[0] + '</th><td>' + esc(x[1]) + '</td><td' + (o.renterSlots ? ' data-renter="' + x[0] + '"' : '') + '>' + (x[2] ? esc(x[2]) : '') + '</td></tr>'; }).join('') + '</tbody></table></section>';
    // 2. 대관 내용
    h += '<section class="cdoc-sec"><h2>2. 대관 내용</h2><table class="cdoc-tbl cdoc-kv"><tbody>' +
      row('대관 공간', checkGroup(Object.keys(SPACES).map(function (k) { return cb(c.space === k, SPACES[k]); }))) +
      row('공간 주소', esc(SPACE_ADDRESS)) +
      (days ? row('이용 기간', esc(periodText(c)) + ' (연속 대관)') +
        row('날짜별 이용 시간', '<ul class="cdoc-items cdoc-days">' + days.map(function (x) { var dh = hours(x.start, x.end); return '<li><span>' + esc(shortDate(x.date)) + '</span><span>' + esc(timeRange(x.start, x.end, dh != null && x.end <= x.start)) + (dh != null ? ' (' + dh + '시간)' : '') + '</span></li>'; }).join('') + '</ul>' +
          '총 ' + (hrs != null ? hrs : '　　') + '시간, 준비·정리 시간 포함')
      : row('이용일', c.date ? esc(dateText(c.date)) : '20　　년　　월　　일 (　　요일)') +
      row('이용 시간', (c.start && c.end ? esc(c.start + ' ~ ' + (hours(c.start, c.end) && c.end <= c.start ? '다음 날 ' : '') + c.end) : '　　:　　 ~ 　　:　　') + ' (총 ' + (hrs != null ? hrs : '　　') + '시간, 준비·정리 시간 포함)')) +
      row('행사명·목적', blank(c.event, 12)) +
      row('계약 인원', c.headcount ? esc(n(c.headcount).toLocaleString('ko-KR')) + '명' : blank('', 4) + '명') +
      row('예약번호', blank(c.booking_code, 8)) + '</tbody></table></section>';
    // 3. 대관료와 결제
    h += '<section class="cdoc-sec"><h2>3. 대관료와 결제</h2><table class="cdoc-tbl cdoc-kv"><tbody>' +
      row('공간 이용료', won(f.space) + checkGroup([cb(f.type !== 'package', '시간제'), cb(f.type === 'package', '패키지' + (f.type === 'package' && f.pkg ? ': ' + f.pkg : ''))])) +
      row('추가 인원', '기본 포함 ' + (f.base_people ? n(f.base_people).toLocaleString('ko-KR') : '　　') + '명 초과 ' + n(f.extra_people) + '명 × 10,000원 = ' + won(t.extra_amount)) +
      row('부가 옵션', won(f.options_amount) + (!estimate && (f.option_items || []).length ? '<ul class="cdoc-items">' + f.option_items.map(function (x) { return '<li><span>' + esc(x.label) + '</span><span>' + won(x.amount) + '</span></li>'; }).join('') + '</ul>' : '') + checkGroup(OPTIONS.map(function (x) { return cb(opts.indexOf(x[0]) >= 0, x[0] === 'etc' && f.options_etc ? '기타: ' + f.options_etc : x[1]); }))) +
      row('할인·협찬', '−' + won(f.discount)) +
      row('대관료 합계', '<b>' + won(t.total) + ' (부가세 포함)</b>') +
      row('예약금', won(f.deposit) + ' (결제일 ' + (f.deposit_date ? esc(dotDate(f.deposit_date)) : '　　.　　.　　') + ')') +
      row('잔금', esc(balanceText(f, c.date, t)) + (!t.paid_full && f.balance_note ? '<br><small>' + esc(f.balance_note) + '</small>' : '')) +
      row('이용 보증금', won(security) + ' (대관료와 별도, 이용 후 반환)') +
      row('결제 방법', checkGroup(METHODS.map(function (x) { return cb(methods.indexOf(x[0]) >= 0, x[1]); }))) +
      row('입금 계좌', esc(bank.bank) + ' ' + esc(bank.number) + ' (예금주: ' + esc(bank.holder) + ')') + '</tbody></table>' +
      (estimate || '<p class="cdoc-note">세부 금액은 함께 보낸 견적서를 따른다.</p>') + '</section>';
    // 4. 계약 조항
    h += '<section class="cdoc-sec cdoc-terms"><h2>4. 계약 조항</h2>' + CLAUSES.map(function (cl) {
      var x = '<div class="cdoc-clause"><h3>' + esc(cl.t) + '</h3>' + cl.p.map(function (p) { return '<p>' + esc(p.replace('{security}', security.toLocaleString('ko-KR'))) + '</p>'; }).join('');
      if (cl.li) x += '<ul>' + cl.li.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>';
      if (cl.refund) x += '<table class="cdoc-tbl cdoc-refund"><thead><tr><th scope="col">취소 시점</th><th scope="col">환불 비율</th></tr></thead><tbody>' + REFUND.map(function (rr) { return '<tr><td>' + rr[0] + '</td><td><b>' + rr[1] + '</b></td></tr>'; }).join('') + '</tbody></table>';
      if (cl.p2) x += cl.p2.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('');
      return x + '</div>';
    }).join('') + '</section>';
    // 5. 특약
    h += '<section class="cdoc-sec"><h2>5. 특약 사항</h2><div class="cdoc-special">' + (c.special ? nl(c.special) : '<span class="cdoc-muted">없음</span>') + '</div><p class="cdoc-note">특약 사항은 위 조항보다 우선한다.' + (estimate ? '' : '<br>첨부: 견적서 1부') + '</p></section>';
    // 6. 서명
    var cd = o.contract_date || (o.signed_at ? String(o.signed_at).slice(0, 10) : '');
    h += '<section class="cdoc-sec cdoc-sign"><h2>6. 서명</h2><p>' + esc(SIGN_TEXT) + '</p><p class="cdoc-date"><b>계약일　' + (cd ? esc(dateText(cd).replace(/ \(.+\)$/, '')) : '20　　년　　월　　일') + '</b></p>' +
      '<table class="cdoc-tbl cdoc-signs"><thead><tr><th scope="col">운영자</th><th scope="col">대관자</th></tr></thead><tbody><tr><td>상호: ' + esc(op.name) + '<br>대표: ' + esc(op.rep_name || op.rep) +
      ' <span class="cdoc-stamp' + (o.seal ? ' cdoc-sealed' : '') + '">' + (o.seal ? '<span class="cdoc-in">(인)</span><img class="cdoc-seal" src="' + esc(o.seal) + '" alt="운영자 도장">' : '(인)') + '</span></td><td>상호·성명: ' + esc(r.name || '') + '<br>대표자·담당자: ' + esc(r.rep || '') +
      ' <span class="cdoc-stamp">' + (o.signature ? '<img src="' + esc(o.signature) + '" alt="대관자 서명">' : o.signed_at ? '<span class="cdoc-esign">' + esc(o.signer || r.rep || r.name || '') + '<small>전자서명</small></span>' : '(서명 또는 인)') + '</span></td></tr></tbody></table>' +
      (o.signed_at ? '<p class="cdoc-evidence">전자서명 기록 · 서명 시각 ' + esc(o.signed_at) + ' (한국 시간) · 서명한 분 ' + esc(o.signer || r.rep || r.name || '') + ' · 계약 번호 ' + esc(c.id || '') + (o.hash ? ' · 문서 확인값 ' + esc(String(o.hash).slice(0, 16)) : '') + '</p>' : '') +
      (o.draft ? '<p class="cdoc-evidence">서명 전 문서입니다.</p>' : '') + '</section>';
    return h + '</article>';
  }
  return { TERMS_VERSION: TERMS_VERSION, OPERATOR: OPERATOR, OLD_OPERATOR: OLD_OPERATOR, COMPANIES: COMPANIES, operatorKey: operatorKey, companyOf: companyOf, BANK: BANK, SPACES: SPACES, SPACE_ADDRESS: SPACE_ADDRESS, OPTIONS: OPTIONS, METHODS: METHODS, BALANCE_WHEN: BALANCE_WHEN, EXTRA_PERSON: EXTRA_PERSON, SECURITY: SECURITY,
    SERVICE_TERMS_VERSION: SERVICE_TERMS_VERSION, isService: isService, title: title, serviceTotals: serviceTotals, timeRange: timeRange, FOOD_LABELS: FOOD_LABELS, MENU_GUIDES: MENU_GUIDES, FOOD_TERMS: FOOD_TERMS, cleanFoodTerms: cleanFoodTerms, foodTerms: foodTerms,
    INTRO: INTRO, CLAUSES: CLAUSES, REFUND: REFUND, SIGN_TEXT: SIGN_TEXT, totals: totals, balanceText: balanceText, balanceWhen: balanceWhen, hours: hours, dateText: dateText, period: period, periodText: periodText, periodHours: periodHours, shortDate: shortDate, won: won, html: html };
});
