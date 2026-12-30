/* 메가스팟 출장뷔페 금액 계산 — 홈페이지 계산기·예약 신청서·관리자 화면이 같은 계산을 씁니다.
   입력: { course: 'classic' | 'small' | '' , people: 60, bbq: 'kg50' | '', beer: 2, soju: 10, canned_beer: 20, ice: 'kg5' | '' }
   금액은 모두 부가세 별도 공급가 → 마지막에 부가세 10%를 더합니다.
   formBlock/bind/read 는 예약 신청서·간단 문의서에 붙는 '출장뷔페도 함께 상담' 칸입니다. */
(function(){
  var D = window.MEGASPOT_CATERING; if (!D) return;
  var KEY = 'ms_catering';   // 출장뷔페 페이지에서 고른 구성을 예약 신청서로 넘길 때 씁니다 (sessionStorage · 이 탭에서만)
  function won(n){ return (Math.round(n) || 0).toLocaleString('ko-KR') + '원'; }
  function man(n){ n = Math.round(n || 0); if (n >= 10000 && n % 10000 === 0) return (n / 10000).toLocaleString('ko-KR') + '만 원'; return won(n); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function course(id){ for (var i = 0; i < D.courses.length; i++) if (D.courses[i].id === id) return D.courses[i]; return null; }
  function courses(selected){ return D.courses.filter(function(c){ return !c.retired || c.id === selected; }); }
  function priceText(c){
    if(c.tiers) return (c.retired?'이전 저장 구성 · ':'')+c.tiers.map(function(t){ return t.people+'인 기준 '+won(t.price); }).join(' · ');
    return '1인 '+won(c.price)+' · '+c.min+'인부터';
  }
  function bbqRow(id){ for (var i = 0; i < D.bbq.rows.length; i++) if (D.bbq.rows[i].id === id) return D.bbq.rows[i]; return null; }
  function iceRow(id){ return D.ice.rows.find(function(row){ return row.id === id; }) || null; }
  function fromPrice(c){ return c.tiers ? c.tiers[0].price : c.price; }
  function liveMin(c){ return c.liveMin || 100; }
  // 관리자 직접 입력 품목은 food-services.js 의 공통 규칙으로 정리합니다 (고객 화면에는 입력 칸이 없음)
  function F(){ return window.MEGASPOT_FOOD_SERVICES || { customItems: function(){ return []; }, customLines: function(){ return []; }, customText: function(){ return ''; } }; }
  function customLines(raw){ return F().customLines(raw); }
  function drinkCount(n){ return Math.max(0, Math.min(999, Math.round(+n || 0))); }
  function bbqExtraCount(value){
    var n=Number(value);
    return Number.isFinite(n)?Math.max(0,Math.min(999,Math.round(n))):0;
  }
  function bbqExtraSelection(raw){
    var selection={};
    D.bbq.extras.forEach(function(item){
      var count=bbqExtraCount(raw&&raw[item.id]);
      if(count)selection[item.id]=count;
    });
    return selection;
  }
  function bbqExtraFields(id,name,selected){
    var values=bbqExtraSelection(selected);
    return D.bbq.extras.map(function(item){
      var inputId=id+'-'+item.id;
      return '<div class="f"><label for="'+inputId+'">'+esc(item.name)+'</label>'
        + '<input class="input" type="number" inputmode="numeric" min="0" max="999" step="1" id="'+inputId+'" name="'+name+'_'+item.id+'" value="'+(values[item.id]||0)+'">'
        + '<small class="muted">'+esc('1'+item.unit+' '+won(item.price)+' · 부가세 별도')+'</small></div>';
    }).join('');
  }
  function readBbqExtras(root,name){
    var values={};
    D.bbq.extras.forEach(function(item){
      var input=root.querySelector('[name="'+name+'_'+item.id+'"]');
      if(input)values[item.id]=input.value;
    });
    return bbqExtraSelection(values);
  }
  function quote(o){
    o = o || {};
    var c = course(o.course), b = bbqRow(o.bbq), beer = Math.max(0, Math.min(20, Math.round(+o.beer || 0)));
    var soju = drinkCount(o.soju), cannedBeer = drinkCount(o.canned_beer), ice = iceRow(o.ice);
    var extras = b ? bbqExtraSelection(o.bbq_extras) : {};
    var bbqExtras = D.bbq.extras.filter(function(item){ return extras[item.id]>0; }).map(function(item){
      return Object.assign({},item,{quantity:extras[item.id]});
    });
    var people = Math.max(0, Math.min(999, Math.round(+o.people || 0))), lines = [], warn = [], billPeople = people;
    var fee = o.fee != null && o.fee !== '' && !isNaN(+o.fee) ? Math.max(0, Math.round(+o.fee)) : D.delivery.fee;
    if (c && c.max && people > c.max) {
      return { course: c, bbq: b, bbqExtras: bbqExtras, beer: beer, soju: soju, canned_beer: cannedBeer, ice: ice, custom_items: F().customItems(o.custom_items), people: people, billPeople: null, lines: [], supply: null, vat: null, total: null, fee: null, perPerson: null,
        requiresConsultation: true, warn: [c.name + '은 ' + c.max + '인까지입니다. 인원에 맞는 코스를 다시 고르거나 상담해 주세요.'], empty: false };
    }
    if (c) {
      if (c.kind === 'tiered') {
        billPeople = Math.max(people || c.min, c.min);
        var selectedTier = billPeople < 30 ? c.tiers[0] : c.tiers[1];
        c = Object.assign({}, c, { menu: selectedTier.menu, dishes: selectedTier.dishes, price: selectedTier.price / selectedTier.people, tierPeople: selectedTier.people });
        if(people && people < c.min) warn.push('소규모 코스는 '+c.min+'인부터 주문할 수 있어 '+c.min+'인 기준으로 계산했습니다.');
        lines.push({ key: 'course', label: c.name+' '+c.tierPeople+'인 코스 기준 · 1인 '+won(c.price)+' × '+billPeople+'명', amount: Math.round(selectedTier.price * billPeople / selectedTier.people), people: billPeople });
      } else if (c.kind === 'flat') {
        var tier = people > 20 ? c.tiers[1] : c.tiers[0];
        if (people && people < 20) warn.push('출장뷔페는 20인부터 주문할 수 있어 20인 기준으로 계산했습니다.');
        billPeople = Math.max(tier.people, people);
        var extended = billPeople > tier.people;
        var amount = Math.round(tier.price * billPeople / tier.people);
        var label = extended ? c.name + ' 1인 ' + won(tier.price / tier.people) + ' × ' + billPeople + '명'
                             : c.name + ' ' + tier.people + '인 정액';
        lines.push({ key: 'course', label: label, amount: amount, people: billPeople });
      } else {
        var p = Math.max(people || c.min, c.min);
        if (people && people < c.min) warn.push(c.name + ' 코스는 ' + c.min + '인부터라 ' + c.min + '인 기준으로 계산했습니다.' + (c.min === 40 && people >= 20 ? ' 20~39명 행사는 소규모 베이직·스페셜을 확인해 보세요.' : ''));
        billPeople = p;
        lines.push({ key: 'course', label: c.name + ' 코스 1인 ' + won(c.price) + ' × ' + p + '명', amount: c.price * p, people: p });
      }
    }
    if (b) lines.push({ key: 'bbq', label: '바베큐 ' + b.size + ' (' + b.people + ')', amount: b.price, people: b.pmax });
    bbqExtras.forEach(function(item){
      var qty = item.quantity+item.unit;
      lines.push({ key:'bbqExtra.'+item.id, label:item.name+' · '+qty, qty:qty,
        unitPrice:item.price, amount:item.price*item.quantity, people:0 });
    });
    if (beer) lines.push({ key: 'beer', label: '생맥주 ' + beer + '통 (' + D.beer.unit + ', 약 ' + (beer * D.beer.cups) + '잔)', amount: beer * D.beer.price, people: 0 });
    if (soju) lines.push({ key: 'soju', label: '소주 1병 ' + won(D.soju.price) + ' × ' + soju + '병', amount: soju * D.soju.price, people: 0 });
    if (cannedBeer) lines.push({ key: 'canned_beer', label: D.cannedBeer.name + ' 1캔 ' + won(D.cannedBeer.price) + ' × ' + cannedBeer + '캔',
      qty: cannedBeer + '캔', unitPrice: D.cannedBeer.price, amount: cannedBeer * D.cannedBeer.price, people: 0 });
    if (ice) lines.push({ key: 'ice', label: ice.name, qty: '1세트', unitPrice: ice.price, amount: ice.price, people: 0 });
    customLines(o.custom_items).forEach(function(line){ lines.push({ key: line.key, label: line.label + ' ' + won(line.unitPrice) + ' × ' + line.qty, qty: line.qty, unitPrice: line.unitPrice, amount: line.amount, people: 0, custom: true }); });
    if (lines.length && fee) lines.push({ key: 'delivery', label: D.delivery.label, amount: fee, people: 0 });
    var supply = lines.reduce(function(a, x){ return a + x.amount; }, 0), vat = Math.round(supply * D.vat), total = supply + vat;
    if (c && people > 350) warn.push('350명 초과는 공간과 제공 가능 여부를 별도 상담해 주세요.');
    if (c && c.live && billPeople >= liveMin(c)) warn.push(liveMin(c) + '인 이상이라 즉석 코너(' + c.live.replace(/ — .*/, '') + ')가 함께 운영됩니다.');
    return { course: c, bbq: b, bbqExtras: bbqExtras, beer: beer, soju: soju, canned_beer: cannedBeer, ice: ice, custom_items: F().customItems(o.custom_items), people: people || billPeople, billPeople: billPeople, lines: lines, supply: supply, vat: vat, total: total, fee: fee,
             perPerson: billPeople ? Math.round(total / billPeople) : 0, warn: warn, empty: !lines.length };
  }
  function parts(r){
    var p = [];
    if (r.course) p.push(r.course.name + (r.course.kind === 'flat' ? '' : ' 코스') + ' ' + (r.requiresConsultation ? r.people : r.billPeople) + '명' + (r.requiresConsultation ? ' 희망' : ''));
    if (r.bbq) p.push('바베큐 ' + r.bbq.size);
    (r.bbqExtras||[]).forEach(function(item){ p.push(item.name+' · '+item.quantity+item.unit); });
    if (r.beer) p.push('생맥주 ' + r.beer + '통');
    if (r.soju) p.push('소주 ' + r.soju + '병');
    if (r.canned_beer) p.push(D.cannedBeer.name + ' ' + r.canned_beer + '캔');
    if (r.ice) p.push(r.ice.name);
    if (r.custom_items && r.custom_items.length) p.push(F().customText(r.custom_items));
    return p.join(' · ');
  }
  function summary(r){
    if (!r || r.empty) return '';
    if (r.requiresConsultation) return parts(r) + ' — 상담 후 견적 (' + r.warn[0] + ')';
    return parts(r) + ' — 예상 ' + won(r.total) + ' (부가세 포함)';
  }

  /* ---------- 고른 구성 넘기기 (출장뷔페 페이지 → 예약 신청) ---------- */
  // go: 고객이 '신청'으로 넘어가겠다고 고른 구성일 때만 true → 그때만 다른 화면의 신청서에 미리 체크됩니다
  var foodTime=window.MEGASPOT_FOOD_TIME;
  function savePreset(o, go){ try { sessionStorage.setItem(KEY, JSON.stringify({ course: o.course || '', people: +o.people || 0, bbq: o.bbq || '', bbq_extras: bbqRow(o.bbq)?bbqExtraSelection(o.bbq_extras):{}, beer: +o.beer || 0, soju: drinkCount(o.soju), canned_beer: drinkCount(o.canned_beer), ice: iceRow(o.ice)?.id || '', meal_time: foodTime&&foodTime.valid(o.meal_time)?o.meal_time:'', go: go !== false, t: Date.now() })); } catch (e) {} }
  function clearPreset(){ try { sessionStorage.removeItem(KEY); } catch (e) {} }
  function preset(){
    var q = null; try { q = new URLSearchParams(location.search); } catch (e) {}
    if (q && q.get('catering')) {
      var v = q.get('catering'), o = { course: course(v) ? v : '', people: +(q.get('cpeople') || 0) || 0, bbq: bbqRow(q.get('bbq')) ? q.get('bbq') : '', beer: Math.min(20, +(q.get('beer') || 0) || 0), soju: drinkCount(q.get('soju')), canned_beer: drinkCount(q.get('canned_beer')), ice: iceRow(q.get('ice'))?.id || '', meal_time: foodTime&&foodTime.valid(q.get('catering_meal_time'))?q.get('catering_meal_time'):'', on: true };
      if (o.course || o.bbq || o.beer || o.soju || o.canned_beer || o.ice) { savePreset(o); return o; }
      try { var s0 = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s0 && Date.now() - (s0.t || 0) < 6 * 3600e3) { s0.on = true; if(q.has('catering_meal_time'))s0.meal_time=o.meal_time;return s0; } } catch (e) {}
      return o;
    }
    try { var s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s && s.go && Date.now() - (s.t || 0) < 6 * 3600e3) { s.on = true; return s; } } catch (e) {}
    return null;
  }

  /* ---------- 신청서 칸 ---------- */
  function courseOptions(sel, first){
    return '<option value="">' + esc(first || '코스는 상담 후 결정') + '</option>' + courses(sel).map(function(c){
      var p = priceText(c);
      return '<option value="' + c.id + '"' + (c.id === sel ? ' selected' : '') + '>' + esc(c.name + ' · ' + p) + '</option>';
    }).join('');
  }
  function bbqOptions(sel){
    return '<option value="">바베큐 없음</option>' + D.bbq.rows.map(function(b){
      var label = b.size + ' · ' + b.people.replace(/명$/, '인분') + ' · ' + won(b.price);
      return '<option value="' + b.id + '"' + (b.id === sel ? ' selected' : '') + '>' + esc(label) + '</option>';
    }).join('');
  }
  function beerOptions(sel){
    var s = '<option value="0">생맥주 없음</option>';
    for (var i = 1; i <= 10; i++) {
      var volume = (i * D.beer.kegCc).toLocaleString('ko-KR');
      var label = i + '통 · ' + volume + 'cc · 약 ' + (i * D.beer.cups) + '잔 · ' + won(i * D.beer.price);
      s += '<option value="' + i + '"' + (i === +sel ? ' selected' : '') + '>' + esc(label) + '</option>';
    }
    return s;
  }
  function iceOptions(sel){
    return '<option value="">식용 얼음 없음</option>' + D.ice.rows.map(function(row){
      return '<option value="' + row.id + '"' + (row.id === sel ? ' selected' : '') + '>' + esc(row.name + ' · ' + won(row.price)) + '</option>';
    }).join('');
  }
  function lowest(){ var m = Infinity; D.courses.forEach(function(c){ if (c.kind === 'per' && c.group !== 'light') m = Math.min(m, c.price); }); return m; }   // 뷔페 코스 기준
  function formBlock(name, opt){
    opt = opt || {}; var p = opt.preset || preset() || {}, on = !!p.on, id = 'cat-' + name;
    return '<div class="f cat-ask' + (on ? ' on' : '') + '" data-cat-ask="' + esc(name) + '">'
      + '<label class="chk cat-ask-on"><input type="checkbox" name="' + name + '_on" value="1"' + (on ? ' checked' : '') + '> <span><b>출장뷔페</b> <span class="muted">1인 ' + esc(won(lowest())) + '부터 · 20인부터 · 부가세 별도</span></span>' + (/^rv/.test(name) ? '<a class="svc-more" href="/catering/" target="_blank" rel="noopener">메뉴 보기</a>' : '') + '</label>'
      + '<div class="cat-ask-body"' + (on ? '' : ' hidden') + '>'
      + '<div class="field-row"><div class="f"><label for="' + id + '-course">코스</label><select class="select" id="' + id + '-course" name="' + name + '_course">' + courseOptions(p.course) + '</select></div>'
      + '<div class="f"><label for="' + id + '-people">식사 인원</label><input class="input" type="number" inputmode="numeric" min="1" max="350" id="' + id + '-people" name="' + name + '_people" value="' + (p.people || '') + '" placeholder="대관 인원과 같으면 비워 두세요"></div></div>'
      + '<div class="field-row"><div class="f"><label for="' + id + '-bbq">바베큐</label><select class="select" id="' + id + '-bbq" name="' + name + '_bbq">' + bbqOptions(p.bbq) + '</select></div>'
      + '<div class="f"><label for="' + id + '-beer">생맥주</label><select class="select" id="' + id + '-beer" name="' + name + '_beer">' + beerOptions(p.beer) + '</select></div>'
      + '<div class="f"><label for="' + id + '-soju">소주 병 수 (1병 ' + esc(won(D.soju.price)) + ' · 부가세 별도)</label><input class="input" type="number" inputmode="numeric" min="0" max="999" step="1" id="' + id + '-soju" name="' + name + '_soju" value="' + drinkCount(p.soju) + '"></div>'
      + '<div class="f"><label for="' + id + '-canned-beer">' + esc(D.cannedBeer.name) + ' (1캔 ' + esc(won(D.cannedBeer.price)) + ' · 부가세 별도)</label>'
      + '<input class="input" type="number" inputmode="numeric" min="0" max="999" step="1" id="' + id + '-canned-beer" name="' + name + '_canned_beer" value="' + drinkCount(p.canned_beer) + '"></div></div>'
      + '<div class="f"><label for="' + id + '-ice">식용 얼음 + 바스켓 (부가세 별도)</label><select class="select" id="' + id + '-ice" name="' + name + '_ice">' + iceOptions(p.ice) + '</select></div>'
      + '<fieldset class="f" data-cat-bbq-extras'+(bbqRow(p.bbq)?'':' hidden disabled')+'><legend>바베큐 추가 신청 품목</legend>'
      + '<div class="field-row three">'+bbqExtraFields(id+'-bbq-extra',name+'_bbq_extra',p.bbq_extras)+'</div></fieldset>'
      + (foodTime?'<div class="f"><label for="'+id+'-meal-time">'+foodTime.label('catering')+' <small class="muted">(필수)</small></label><select class="select" id="'+id+'-meal-time" name="'+name+'_meal_time" data-food-service-time="catering">'+foodTime.options(foodTime.valid(p.meal_time)?p.meal_time:'','시작 시간 선택')+'</select></div>':'')
      + '<p class="cat-ask-sum" data-cat-sum></p>'
      + '<p class="tiny muted">출장뷔페는 메가스팟이 대관 일정에 맞춰 함께 준비합니다. 코스를 정하지 않아도 신청할 수 있고, 상담하면서 메뉴와 인원을 정합니다. <a href="/catering/" target="_blank" rel="noopener" style="text-decoration:underline">코스·메뉴 보기</a></p>'
      + '</div></div>';
  }
  function field(root, name, k){ return root.querySelector('[name="' + name + '_' + k + '"]'); }
  function read(root, name, fallbackPeople){
    var on = field(root, name, 'on'); if (!on || !on.checked) return null;
    var o = { on: true, course: field(root, name, 'course').value, bbq: field(root, name, 'bbq').value, beer: +field(root, name, 'beer').value || 0 };
    o.soju = drinkCount(field(root, name, 'soju')?.value);
    o.canned_beer = drinkCount(field(root, name, 'canned_beer')?.value);
    o.ice = iceRow(field(root, name, 'ice')?.value)?.id || '';
    if(bbqRow(o.bbq))o.bbq_extras=readBbqExtras(root,name+'_bbq_extra');
    var time=field(root,name,'meal_time');if(time&&foodTime&&foodTime.valid(time.value))o.meal_time=time.value;
    var pv = parseInt(field(root, name, 'people').value, 10);
    o.people = pv > 0 ? pv : (+fallbackPeople || 0);
    var r = quote(o);
    o.total = r.empty ? 0 : r.total; o.requires_consultation = !!r.requiresConsultation; o.summary = r.empty ? '출장뷔페 상담 희망 (코스 미정' + (o.people ? ' · ' + o.people + '명' : '') + ')' : summary(r);
    if(o.meal_time)o.summary+=' · '+foodTime.label('catering')+' '+o.meal_time;
    return o;
  }
  function bind(root, name, getPeople){
    var box = root.querySelector('[data-cat-ask="' + name + '"]'); if (!box) return null;
    var body = box.querySelector('.cat-ask-body'), sum = box.querySelector('[data-cat-sum]');
    function paint(){
      var gp = getPeople ? +getPeople() || 0 : 0, pi = field(root, name, 'people');
      if (gp && !pi.value) pi.placeholder = '비워 두면 대관 인원 ' + gp + '명으로 계산';
      var extraFields=box.querySelector('[data-cat-bbq-extras]');
      if(extraFields){
        var active=!!bbqRow(field(root,name,'bbq')?.value);
        extraFields.hidden=extraFields.disabled=!active;
        if(!active)extraFields.querySelectorAll('input').forEach(function(input){input.value='0';});
      }
      var o = read(root, name, gp), time = field(root, name, 'meal_time');
      box.classList.toggle('on', !!o); body.hidden = !o;
      if (time) time.required = !!o;
      if (!o){ sum.innerHTML = ''; return; }
      var r = quote(o);
      sum.innerHTML = r.empty ? '<span class="muted">코스나 추가 옵션을 고르면 예상 금액이 함께 나옵니다.</span>'
        : r.requiresConsultation ? '<b>상담 후 견적 · 합계 미포함</b><small class="cat-ask-warn">' + esc(r.warn[0]) + '</small>'
        : '<b>' + esc(parts(r)) + '</b> <span class="cat-ask-total">예상 ' + esc(won(r.total)) + '</span> <small class="muted">부가세·' + esc(D.delivery.label) + ' 포함' + (r.course ? ' · 1인 약 ' + esc(won(Math.round(r.perPerson / 100) * 100)) : '') + '</small>'
          + (r.warn.length ? '<small class="cat-ask-warn">' + esc(r.warn[0]) + '</small>' : '');
      if (o.course || o.bbq || o.beer || o.soju || o.canned_beer || o.ice) savePreset(o);
    }
    box.addEventListener('change', paint); box.addEventListener('input', paint);
    paint();
    return { paint: paint };
  }
  window.MEGASPOT_CATERING_CALC = { quote: quote, summary: summary, parts: parts, course: course, courses: courses, priceText: priceText, bbqRow: bbqRow, fromPrice: fromPrice, liveMin: liveMin, won: won, man: man, data: D,
    preset: preset, savePreset: savePreset, clearPreset: clearPreset, formBlock: formBlock, bind: bind, read: read, courseOptions: courseOptions, bbqOptions: bbqOptions, beerOptions: beerOptions, sojuCount: drinkCount, cannedBeerCount: drinkCount, iceOptions: iceOptions, bbqExtraFields: bbqExtraFields, readBbqExtras: readBbqExtras };
})();
