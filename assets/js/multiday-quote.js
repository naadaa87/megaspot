/* =====================================================================
   메가스팟 · 연속 대관 견적 계산 (관리자 전용, 2026-12-15)
   - 박람회·전시처럼 여러 날을 이어서 쓰는 대관을 1건으로 계산합니다.
   - 하루 대관료는 '종일 대관'으로, 그날 올데이 패키지 금액을 그대로 씁니다(2026-12-16 결정). 요일·공휴일·성수기는 요금표(pricing-engine-v3.2.js)를 따르고,
     운영 시간은 금액에 영향을 주지 않습니다(야간 보관 여부와 일정 겹침 확인에만 씁니다).
   - 기본료(1건당 가산액)는 예약 1건으로 보고 한 번만 따로 더합니다.
   - 운영이 끝난 뒤 다음 날 운영 전까지 비는 밤은 1박 보관료(정액)를 받습니다. 금·토 밤(다음 날이 쉬는 날인 밤)은 더 받습니다.
   - 인원은 '최대 동시 인원'(가장 붐비는 시간에 공간 안에 있는 인원) 구간으로 하루 금액을 정해 날마다 받습니다(2026-12-15 결정).
     박람회·게임 행사처럼 왔다 가는 사람이 많아 누적 인원을 세기 어려운 행사에 맞춘 방식입니다. 1명당 추가 요금은 쓰지 않습니다.
   - 설치만 하는 첫날처럼 인원이 적은 날은 날짜별로 최대 동시 인원을 따로 넣어 그날 구간으로 계산합니다(2026-12-18 요청).
   ===================================================================== */
(function(root){
  'use strict';
  var DEFAULTS = { nightRate: 200000, nightRateHigh: 300000, deposit: 300000, maxDays: 14, defaultStart: 10, defaultEnd: 24, dayPackage: 'allday',
    // 최대 동시 인원 구간별 하루 금액. 100명 50만 원·200명 150만 원은 평소 1명당 1만 원(기준 50명)으로 계산한 금액과 같습니다.
    peopleTiers: [
      { max: 100, amount: 500000 },
      { max: 200, amount: 1500000 },
      { max: 300, amount: 2000000 },
      { max: 400, amount: 2500000 },
      { max: 500, amount: 3000000 }
    ] };
  var HIGH_COLS = { fri: true, sat: true };

  function int(v, dflt){ var n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() ? Number(v) : NaN); return Number.isSafeInteger(n) ? n : dflt; }

  // 시작일~종료일의 날짜 목록 (최대 maxDays)
  function dateRange(E, from, to, maxDays){
    if (!E.parse(from) || !E.parse(to)) return [];
    var n = E.diffDays(from, to); if (n < 0) return [];
    n = Math.min(n, (maxDays || DEFAULTS.maxDays) - 1);
    var out = []; for (var i = 0; i <= n; i++) out.push(E.addDays(from, i)); return out;
  }

  // 최대 동시 인원에 맞는 구간 (마지막 구간을 넘으면 마지막 구간 금액에 over 표시)
  function peopleTier(people){
    var tiers = DEFAULTS.peopleTiers, prev = 0;
    for (var i = 0; i < tiers.length; i++){ if (people <= tiers[i].max) return { from: prev + 1, max: tiers[i].max, amount: tiers[i].amount, label: (prev ? (prev + 1) + '–' : '') + tiers[i].max + '명' + (prev ? '' : '까지'), over: false }; prev = tiers[i].max; }
    var last = tiers[tiers.length - 1], before = tiers.length > 1 ? tiers[tiers.length - 2].max : 0;
    return { from: before + 1, max: last.max, amount: last.amount, label: (before + 1) + '–' + last.max + '명', over: true };
  }

  // input: { days:[{date,start,end,people?}], people(기본 최대 동시 인원 · 날짜에 people이 없으면 이 값), nightRate, nightRateHigh, deposit, cleaning, extras:[{label,amount}], discount:{amount,reason} }
  // 결과: { ok:false, error } 또는 { ok:true, days, nights, ... total }
  function quote(E, input){
    input = input || {};
    var D = E.data(); if (!D) return { ok: false, error: '요금표를 불러오지 못했습니다.' };
    var list = Array.isArray(input.days) ? input.days : [];
    if (list.length < 2) return { ok: false, error: '연속 대관은 2일 이상이어야 합니다.' };
    if (list.length > DEFAULTS.maxDays) return { ok: false, error: '연속 대관은 최대 ' + DEFAULTS.maxDays + '일까지 계산합니다.' };
    var basePeople = int(input.people, null);
    var nightRate = Math.max(0, int(input.nightRate, DEFAULTS.nightRate)), nightRateHigh = Math.max(0, int(input.nightRateHigh, DEFAULTS.nightRateHigh));
    var dayPackage = (D.packages || []).filter(function(p){ return p.id === DEFAULTS.dayPackage; })[0] || null;

    var days = [], nights = [];
    for (var i = 0; i < list.length; i++){
      var d = list[i], start = int(d.start, null), end = int(d.end, null);
      if (!E.parse(d.date)) return { ok: false, error: (i + 1) + '일째 날짜가 올바르지 않습니다.' };
      if (i && d.date !== E.addDays(list[i - 1].date, 1)) return { ok: false, error: '날짜는 하루씩 이어져야 합니다. ' + E.kdate(list[i - 1].date) + ' 다음 날이 빠졌습니다.' };
      if (start == null || end == null || start < 0 || start > 23 || end <= start || end > 47) return { ok: false, error: E.kdate(d.date) + ' 운영 시간이 올바르지 않습니다.' };
      var own = d.people == null || d.people === '' ? null : int(d.people, NaN), dayPeople = own == null ? basePeople : own;
      if (dayPeople == null || !(dayPeople >= 1)) return { ok: false, error: own == null ? '인원을 1명 이상으로 입력해 주세요.' : E.kdate(d.date) + ' 인원을 1명 이상으로 입력해 주세요.' };
      var dayTier = peopleTier(dayPeople);
      // 종일 대관 금액 = 그날 올데이 패키지 금액 (운영 시간과 관계없음)
      var q = dayPackage ? E.quote({ date: d.date, start: dayPackage.start, end: dayPackage.end, people: 1, adminHours: true }) : null;
      if (!q || !q.pkg || q.pkg.id !== dayPackage.id) return { ok: false, error: E.kdate(d.date) + ' 올데이 패키지 금액을 찾지 못해 종일 대관 금액을 계산하지 못했습니다.' };
      days.push({
        date: d.date, label: E.kdate(d.date), colLabel: q.colLabel, col: q.col, start: start, end: end, hours: end - start, range: E.rangeLabel(start, end),
        pkg: { id: q.pkg.id, label: q.pkg.label, regular: q.pkg.regular, pct: q.pkg.pct || 0 }, fee: q.pkg.price,
        surcharge: q.surcharge, holiday: q.day.holiday || '',
        people: dayPeople, ownPeople: own != null, peopleTier: dayTier, peopleAmount: dayTier.amount
      });
    }
    for (var j = 0; j + 1 < days.length; j++){
      var a = days[j], b = days[j + 1], gapStart = a.end, gapEnd = 24 + b.start;
      if (a.end > gapEnd) return { ok: false, error: a.label + ' 운영이 다음 날 시작 시각보다 늦게 끝납니다.' };
      if (a.end === gapEnd) continue;   // 밤새 이어서 운영하면 보관료 없음
      var high = !!HIGH_COLS[a.col];
      nights.push({ date: a.date, label: a.label + ' 밤', from: E.hourLabel(gapStart), to: E.hourLabel(gapEnd), hours: gapEnd - gapStart, high: high, amount: high ? nightRateHigh : nightRate });
    }

    var operating = days.reduce(function(s, d){ return s + d.fee; }, 0);
    var baseFee = days[0].surcharge;
    var storage = nights.reduce(function(s, n){ return s + n.amount; }, 0);
    // 가장 붐비는 날의 인원을 대표 인원으로 씁니다. 날마다 구간이 다르면 peopleMixed.
    var people = days.reduce(function(m, d){ return Math.max(m, d.people); }, 0), tier = peopleTier(people);
    var peopleFee = days.reduce(function(s, d){ return s + d.peopleAmount; }, 0);
    var peopleMixed = days.some(function(d){ return d.peopleAmount !== days[0].peopleAmount; });
    var cleanOpt = (D.options || []).filter(function(o){ return o.id === 'cleaning'; })[0];
    var cleaning = input.cleaning ? (cleanOpt ? cleanOpt.price : 200000) : 0;
    var extras = (Array.isArray(input.extras) ? input.extras : []).map(function(x){ return { label: String(x.label || '').trim() || '추가 항목', amount: int(x.amount, 0) }; }).filter(function(x){ return x.amount; });
    var extrasSum = extras.reduce(function(s, x){ return s + x.amount; }, 0);
    var discount = Math.max(0, int(input.discount && input.discount.amount, 0)), discountReason = String((input.discount && input.discount.reason) || '').trim();
    var subtotal = operating + baseFee + storage + peopleFee + cleaning + extrasSum;
    if (discount > subtotal) return { ok: false, error: '할인 금액이 합계보다 큽니다.' };
    var total = subtotal - discount;
    if (!Number.isSafeInteger(total)) return { ok: false, error: '금액을 계산하지 못했습니다.' };
    var warnings = [];
    if (tier.over) warnings.push('연속 대관 인원 구간은 ' + E.fmt(tier.max) + '명까지입니다. ' + E.fmt(people) + '명은 마지막 구간 금액으로 계산했으니 상담 후 정해 주세요.');
    if (people > D.people.max) warnings.push('안내 정원은 ' + E.fmt(D.people.max) + '명입니다. ' + E.fmt(people) + '명 기준으로 계산했습니다.');
    return {
      ok: true, space: E.space, spaceName: D.spaceName || '', version: D.version, vatNote: D.vatNote,
      from: days[0].date, to: days[days.length - 1].date, dayCount: days.length, people: people, peopleTier: tier, peopleMixed: peopleMixed,
      days: days, nights: nights, operating: operating, baseFee: baseFee, baseFeeIncluded: false, dayPackageLabel: dayPackage.label, storage: storage,
      peopleFee: peopleFee, cleaning: cleaning, extras: extras,
      discount: discount, discountReason: discountReason, subtotal: subtotal, total: total,
      deposit: Math.max(0, int(input.deposit, DEFAULTS.deposit)), nightRate: nightRate, nightRateHigh: nightRateHigh, warnings: warnings
    };
  }

  // 인원 구간 계산식: '201–300명 구간 200만 원 × 4일', 날마다 다르면 '100명까지 구간 50만 원 × 1일 + 201–300명 구간 200만 원 × 3일'
  function peopleGroups(r){
    var out = [];
    (r.peopleMixed ? r.days : []).forEach(function(d){ var g = out.filter(function(x){ return x.tier.amount === d.peopleAmount; })[0]; if (g) g.n++; else out.push({ tier: d.peopleTier, n: 1 }); });
    return out.length ? out : [{ tier: r.peopleTier, n: r.dayCount }];
  }
  function peopleText(E, r){ return peopleGroups(r).map(function(g){ return g.tier.label + ' 구간 ' + E.man(g.tier.amount) + ' × ' + g.n + '일'; }).join(' + '); }
  // 인원 한 줄: '201–300명 구간 (최대 동시 250명)', 날마다 다르면 '날짜별 구간 (최대 동시 50–250명)'
  function peopleLabel(E, r){
    if (!r.peopleMixed) return r.peopleTier.label + ' 구간 (최대 동시 ' + E.fmt(r.people) + '명)';
    var low = r.days.reduce(function(m, d){ return Math.min(m, d.people); }, Infinity);
    return '날짜별 구간 (최대 동시 ' + E.fmt(low) + '–' + E.fmt(r.people) + '명)';
  }
  // 하루 인원 구간 설명: 날마다 다르면 그날 인원도 적습니다.
  function dayPeopleText(E, r, d){ return '인원 구간 ' + E.won(d.peopleAmount) + (r.peopleMixed ? ' · 최대 동시 ' + E.fmt(d.people) + '명' : ''); }

  // 카카오톡·문자용 안내문
  function text(E, r, customer){
    if (!r || !r.ok) return '';
    var L = [], won = E.won;
    L.push('[' + r.spaceName + ' 연속 대관 견적] ' + r.version);
    if (customer) L.push('고객: ' + customer);
    L.push('기간: ' + E.kdateY(r.from) + ' – ' + E.kdate(r.to) + ' (' + r.dayCount + '일)');
    L.push('인원: ' + peopleLabel(E, r));
    L.push('--------------------');
    // 고객 안내에서는 인원 구간 금액을 날짜별 대관료에 더해 보여 줍니다.
    r.days.forEach(function(d){ L.push(d.label + ' 종일 대관 ' + d.colLabel + ' ' + won(d.fee + d.peopleAmount) + ' (' + r.dayPackageLabel + ' ' + won(d.fee) + ' + ' + dayPeopleText(E, r, d) + ')'); });
    if (r.baseFee) L.push('기본료 (1건 1회) ' + won(r.baseFee));
    r.nights.forEach(function(n){ L.push('야간 보관 ' + n.label + ' (1박 정액) ' + won(n.amount)); });
    if (r.cleaning) L.push('뒷정리·청소 지원 ' + won(r.cleaning));
    r.extras.forEach(function(x){ L.push(x.label + ' ' + won(x.amount)); });
    if (r.discount) L.push('할인' + (r.discountReason ? ' (' + r.discountReason + ')' : '') + ' −' + won(r.discount));
    L.push('--------------------');
    L.push('합계 ' + won(r.total) + ' (' + String(r.vatNote || '').replace('표시 금액은 ', '').replace(' 기준입니다.', '') + ')');
    L.push('보증금 ' + won(r.deposit) + ' 별도 (이용 뒤 반환)');
    L.push('※ 운영하지 않는 밤에는 물품을 둔 채 문을 닫습니다. 야간 보관료는 1박 정액입니다.');
    r.warnings.forEach(function(w){ L.push('※ ' + w); });
    return L.join('\n');
  }

  root.MEGASPOT_MULTIDAY = { defaults: DEFAULTS, dateRange: dateRange, quote: quote, text: text, peopleText: peopleText, peopleLabel: peopleLabel, dayPeopleText: dayPeopleText, peopleTier: peopleTier };
})(typeof window !== 'undefined' ? window : globalThis);
