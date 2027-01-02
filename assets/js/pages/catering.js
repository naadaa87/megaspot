/* 출장뷔페 페이지 — 예상 금액 계산기 · 코스 메뉴에서 바로 계산 · 사진 크게 보기 */
(function(){
  var M = window.MEGASPOT, C = window.MEGASPOT_CATERING_CALC; if (!M || !C) return;
  var D = C.data, esc = M.esc, won = C.won, foodTime=window.MEGASPOT_FOOD_TIME;
  var box = document.getElementById('cat-calc'), places=window.MEGASPOT_EVENT_LOCATION, locationFields;
  var st = { people: 60, course: 'classic', bbq: '', bbq_extras: {}, beer: 0, soju: 0, canned_beer: 0, ice: '' };
  var p0 = places.load('catering')?.selection; if(!p0)try { p0 = JSON.parse(sessionStorage.getItem('ms_catering') || 'null'); } catch (e) {}   // 이 탭에서 전에 고른 구성이 있으면 이어서 보여 줍니다
  var hasPreset = p0 && (p0.course || p0.bbq || p0.beer || p0.soju || p0.canned_beer || p0.ice);
  var isExample = !hasPreset, exampleLabel = '클래식 60인 예시';
  if (hasPreset) { st.course = p0.course || ''; st.people = p0.people || st.people; st.bbq = p0.bbq || ''; st.bbq_extras = p0.bbq_extras || {}; st.beer = p0.beer || 0; st.soju = C.sojuCount(p0.soju); st.canned_beer = C.cannedBeerCount(p0.canned_beer); st.ice = p0.ice || ''; st.meal_time=p0.meal_time||''; }
  var QUICK = [20, 30, 40, 60, 80, 100, 150, 200, 250, 300, 350];

  function courseSelect(){
    var groups = [['20~39명', function(c){ return !!c.tiers; }], ['40명 이상', function(c){ return !c.tiers && c.group !== 'light'; }], ['다과·한식 (20명부터)', function(c){ return c.group === 'light'; }]];
    var list = C.courses(st.course);
    return '<select class="select" name="cc_course" aria-label="코스">' + groups.map(function(g){
      return '<optgroup label="' + g[0] + '">' + list.filter(g[1]).map(function(c){
        var price = c.tiers ? c.tiers[0].people + '인 ' + C.man(c.tiers[0].price) : '1인 ' + won(c.price);
        return '<option value="' + esc(c.id) + '"' + (st.course === c.id ? ' selected' : '') + '>' + esc(c.name + ' · ' + price + (c.min > 40 ? ' · ' + c.min + '명부터' : '') + (c.popular ? ' (추천)' : '')) + '</option>';
      }).join('') + '</optgroup>';
    }).join('') + '<option value=""' + (!st.course ? ' selected' : '') + '>뷔페 없이 추가 옵션만</option></select>';
  }
  function render(){
    box.innerHTML = '<div class="cc-grid">'
      + '<form class="cc-form card" novalidate onsubmit="return false">'
      + '<div class="cc-step"><div class="cc-step-h"><span>1</span>식사 인원</div>'
      + '<div class="cc-people"><input class="input" type="number" inputmode="numeric" min="1" max="350" name="cc_people" value="' + st.people + '" aria-label="식사 인원"><span>명</span></div>'
      + '<div class="pick cc-quick">' + QUICK.map(function(n){ return '<button type="button" data-n="' + n + '">' + n + '명</button>'; }).join('') + '</div></div>'
      + '<div class="cc-step"><div class="cc-step-h"><span>2</span>코스</div>' + courseSelect() + '</div>'
      + '<details class="cc-step cc-more"' + (st.bbq || st.beer || st.soju || st.canned_beer || st.ice ? ' open' : '') + '><summary class="cc-step-h"><span>3</span>추가 옵션 넣기 <small class="muted">(선택)</small></summary>'
      + '<div class="field-row"><div class="f"><label for="cc-bbq">' + esc(D.bbq.name) + '</label><select class="select" id="cc-bbq" name="cc_bbq">' + C.bbqOptions(st.bbq) + '</select></div>'
      + '<div class="f"><label for="cc-beer">생맥주 (' + D.beer.cupCc + 'cc 잔 기준)</label><select class="select" id="cc-beer" name="cc_beer">' + C.beerOptions(st.beer) + '</select></div>'
      + '<div class="f"><label for="cc-soju">소주 병 수 (1병 ' + esc(won(D.soju.price)) + ' · 부가세 별도)</label><input class="input" type="number" inputmode="numeric" min="0" max="999" step="1" id="cc-soju" name="cc_soju" value="' + st.soju + '"></div>'
      + '<div class="f"><label for="cc-canned-beer">' + esc(D.cannedBeer.name) + ' 캔 수 (1캔 ' + esc(won(D.cannedBeer.price)) + ' · 부가세 별도)</label><input class="input" type="number" inputmode="numeric" min="0" max="999" step="1" id="cc-canned-beer" name="cc_canned_beer" value="' + st.canned_beer + '"></div>'
      + '<div class="f"><label for="cc-ice">식용 얼음 + 바스켓 (부가세 별도)</label><select class="select" id="cc-ice" name="cc_ice">' + C.iceOptions(st.ice) + '</select></div></div>'
      + '<fieldset class="cat-bbq-addons" id="cc-bbq-extras"' + (st.bbq ? '' : ' disabled') + '><legend>바베큐 추가 신청 품목</legend>'
      + '<p class="small muted cat-bbq-addon-hint">통돌이 바베큐 중량을 선택하면 수량을 입력할 수 있습니다.</p>'
      + '<div class="field-row three">' + C.bbqExtraFields('cc-bbq-extra','cc_bbq_extra',st.bbq_extras) + '</div></fieldset></details>'
      + '<div class="cc-step"><div class="field-row">'+places.fields('cc',places.load('catering')?.place)
      + '<div class="f"><label for="cc-meal-time">'+foodTime.label('catering')+' <small class="muted">(필수)</small></label><select class="select" id="cc-meal-time" name="cc_meal_time" required>'+foodTime.options(foodTime.valid(st.meal_time)?st.meal_time:'','시작 시간 선택')+'</select></div></div></div>'
      + '</form>'
      + '<div class="cc-result card" aria-live="polite" data-out="result"></div>'
      + '</div>';
    locationFields=places.bind('cc');
    paint();
  }
  function read(){
    var f = box.querySelector('.cc-form');
    st.people = Math.max(0, Math.min(999, parseInt(f.cc_people.value, 10) || 0));
    st.course = f.cc_course.value;
    st.bbq = f.cc_bbq.value;
    var bbqExtras = f.querySelector('#cc-bbq-extras');
    bbqExtras.disabled = !st.bbq;
    if (bbqExtras.disabled) bbqExtras.querySelectorAll('input[type="number"]').forEach(function(input){ input.value = 0; });
    st.bbq_extras = C.readBbqExtras(f,'cc_bbq_extra');
    st.beer = +f.cc_beer.value || 0; st.soju = C.sojuCount(f.cc_soju.value); st.canned_beer = C.cannedBeerCount(f.cc_canned_beer.value); st.ice = f.cc_ice.value; st.meal_time=f.cc_meal_time?.value||'';
  }
  function text(r){
    var L = ['[메가스팟 출장뷔페 문의]'];
    if (r.course) L.push('· 코스: ' + r.course.name + (r.course.kind === 'flat' ? (r.billPeople > r.course.tiers[1].people ? ' (30인 코스 단가 기준)' : ' (정액)') : ' (1인 ' + won(r.course.price) + ')'));
    L.push('· 식사 인원: ' + (st.people || r.billPeople) + '명' + (r.billPeople && r.billPeople !== st.people ? ' (계산 기준 ' + r.billPeople + '명)' : ''));
    if (r.bbq) {
      L.push('· 바베큐: ' + r.bbq.size + ' (' + r.bbq.people + ')');
      r.bbqExtras.forEach(function(item){
        L.push('· ' + item.name + ' × ' + item.quantity + ' (단가 ' + won(item.price) + ' · 부가세 별도)');
      });
    }
    if (r.beer) L.push('· 생맥주: ' + r.beer + '통');
    if (r.soju) L.push('· 소주: ' + r.soju + '병 (1병 ' + won(D.soju.price) + ' · 부가세 별도)');
    if (r.canned_beer) L.push('· ' + D.cannedBeer.name + ': ' + r.canned_beer + '캔 (1캔 ' + won(D.cannedBeer.price) + ' · 부가세 별도)');
    if (r.ice) L.push('· ' + r.ice.name + ' (' + won(r.ice.price) + ' · 부가세 별도)');
    L.push(r.requiresConsultation ? '· 금액: 상담 후 견적 · ' + r.warn[0] : '· 예상 금액: ' + won(r.total) + ' (공급가 ' + won(r.supply) + ' + 부가세 ' + won(r.vat) + ', ' + D.delivery.label + ' 포함)');
    L.push('· 행사 장소: '+places.label(locationFields.read()),'· 행사 날짜: ');
    if(st.meal_time)L.push('· '+foodTime.label('catering')+': '+st.meal_time);
    return L.join('\n');
  }
  function paint(){
    read();
    box.querySelectorAll('.cc-quick button').forEach(function(b){ b.classList.toggle('on', +b.dataset.n === st.people); });
    var r = C.quote(st), out = box.querySelector('[data-out=result]');
    if (r.empty){ out.innerHTML = '<div class="eyebrow">Estimate</div><p class="mt-2 muted">코스나 추가 옵션을 고르면 예상 금액이 나옵니다.</p>'; return; }
    if (r.requiresConsultation) {
      out.innerHTML = '<div class="eyebrow">Estimate</div><div class="cc-total"><span>선택한 구성<small>인원에 맞는 코스 확인 필요</small></span><b>상담 후 견적</b></div><p class="mt-2" role="status">' + esc(r.warn[0]) + '</p>'
        + '<p class="small muted mt-2">제공 가능한 코스를 정하기 전에는 뷔페·추가 옵션 금액을 합계에 넣지 않습니다.</p><button type="button" class="btn btn-light mt-3" data-pick="basic">베이직 코스로 다시 계산</button>'
        + '<a class="btn btn-primary cc-go" href="/inquiry/?service=catering" data-act="go">이 인원으로 코스 상담하기 →</a>';
      return;
    }
    var rows = r.lines.map(function(l){ return '<tr><td>' + esc(l.label) + '</td><td class="r">' + esc(won(l.amount)) + '</td></tr>'; }).join('');
    out.innerHTML = '<div class="row between"><div class="eyebrow">Estimate</div><span class="tiny muted">' + esc(D.version) + ' 기준</span></div>'
      + '<div class="cc-total"><span>' + (isExample ? exampleLabel : '예상 금액') + '<small>부가세 포함</small></span><b' + (isExample ? ' data-summary-label="' + exampleLabel + '"' : '') + '>' + esc(won(r.total)) + '</b></div>'
      + (r.course ? '<p class="small muted">1인당 약 ' + esc(won(Math.round(r.perPerson / 100) * 100)) + ' · ' + esc(C.parts(r)) + '</p>' : '<p class="small muted">' + esc(C.parts(r)) + '</p>')
      + '<table class="est-lines cc-lines"><tbody>' + rows
      + '<tr class="sub"><td>공급가</td><td class="r">' + esc(won(r.supply)) + '</td></tr><tr class="sub"><td>부가세 10%</td><td class="r">' + esc(won(r.vat)) + '</td></tr>'
      + '<tr class="sum"><td><b>합계</b></td><td class="r"><b>' + esc(won(r.total)) + '</b></td></tr></tbody></table>'
      + (r.warn.length ? '<ul class="est-warn">' + r.warn.map(function(w){ return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>' : '')
      + '<a class="btn btn-primary btn-lg cc-go" href="/inquiry/?service=catering" data-act="go">이 구성으로 식음료 문의 <span class="arrow">→</span></a>'
      + '<div class="rv-sub"><a class="btn btn-kakao btn-sm" href="' + esc(M.CONFIG.kakaoChannel || '#') + '" target="_blank" rel="noopener" data-act="kakao">카카오톡으로 문의</a><button type="button" class="btn btn-light btn-sm" data-act="copy">내용 복사</button></div>'
      + '<p class="tiny muted mt-2">담당자가 행사 장소와 일정, 메뉴를 확인한 뒤 출장 가능 여부와 최종 견적을 안내해 드립니다.</p>';
  }
  function paintSelection(){ isExample = false; paint(); }
  function copy(t, msg){ (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function(){ M.toast(msg); }).catch(function(){ window.prompt('아래 내용을 복사해 주세요.', t); }); }

  if (box) {
    render();
    window.addEventListener('pageshow',locationFields.sync);
    box.addEventListener('input', function(e){
      if (['cc_people','cc_soju','cc_canned_beer'].includes(e.target.name) || e.target.name?.startsWith('cc_bbq_extra_')) paintSelection();
    });
    box.addEventListener('change', function(e){
      var name=e.target.name;
      if(name==='cc_soju'||name==='cc_canned_beer'){e.target.value=st[name.slice(3)];return;}
      if(name?.startsWith('cc_bbq_extra_')){
        e.target.value = st.bbq_extras[name.slice('cc_bbq_extra_'.length)] || 0;
        return;
      }
      if(['cc_course','cc_bbq','cc_beer','cc_ice'].includes(name))paintSelection();
    });
    box.addEventListener('click', function(e){
      var q = e.target.closest('.cc-quick button'); if (q){ box.querySelector('[name=cc_people]').value = q.dataset.n; paintSelection(); return; }
      var a = e.target.closest('[data-act]'); if (!a) return;
      if (!locationFields.report() || !box.querySelector('#cc-meal-time').reportValidity()){ e.preventDefault(); return; }
      read();
      if (a.dataset.act === 'copy'){ C.savePreset(st, false); copy(text(C.quote(st)), '내용을 복사했습니다.'); }
      if (a.dataset.act === 'kakao'){ C.savePreset(st, false); copy(text(C.quote(st)), '내용을 복사했습니다. 카카오톡 채팅창에 붙여 넣어 보내 주세요.'); }
      if (a.dataset.act === 'go'){
        var url=places.openInquiry('catering',locationFields.read(),{...st,on:true,summary:C.summary(C.quote(st))});
        if(url) a.href=url; else e.preventDefault();
      }
    });
  }
  // 코스 메뉴의 '이 코스로 계산하기'
  document.addEventListener('click', function(e){
    var b = e.target.closest('[data-pick]'); if (!b || !box) return;
    e.preventDefault();
    var c = C.course(b.dataset.pick); if (!c) return;
    box.querySelector('[name=cc_course]').value = c.id;
    var pi = box.querySelector('[name=cc_people]');
    if (c.max && +pi.value > c.max) pi.value = c.max;
    if (c.kind === 'per' && +pi.value < c.min) pi.value = c.min;
    paintSelection();
    document.getElementById('calc').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  // 인원별로 맞는 코스만 보여 줍니다 (스크립트가 없으면 모두 보임)
  var bands = document.querySelector('.ct-bands');
  function pickBand(id){
    if (!bands) return;
    bands.querySelectorAll('button').forEach(function(b){ b.setAttribute('aria-pressed', String(b.dataset.bandPick === id)); });
    document.querySelectorAll('#courses [data-band]').forEach(function(el){ el.hidden = el.dataset.band !== id; });
  }
  if (bands) {
    bands.hidden = false; pickBand('main');
    bands.addEventListener('click', function(e){ var b = e.target.closest('[data-band-pick]'); if (b) pickBand(b.dataset.bandPick); });
  }
  // 접어 둔 내용으로 오는 링크(#drinks, #course-vip 등)는 펼쳐서 보여 줍니다
  function reveal(){
    var el = location.hash.length > 1 && document.getElementById(location.hash.slice(1)); if (!el) return;
    var folded = el.closest('details'), card = el.closest('#courses [data-band]');
    if (!folded && !card) return;
    if (card) pickBand(card.dataset.band);
    for (var d = folded; d; d = d.parentElement.closest('details')) d.open = true;
    requestAnimationFrame(function(){ (folded || el).scrollIntoView({ block: 'start' }); });
  }
  window.addEventListener('hashchange', reveal);
  if (document.readyState === 'complete') reveal(); else window.addEventListener('load', reveal);
  // 사진 크게 보기
  var photoGroups = new Map();
  document.querySelectorAll('.cat-ph[data-lightbox]').forEach(function(link){
    var key = link.dataset.lightbox;
    if (!photoGroups.has(key)) photoGroups.set(key, []);
    photoGroups.get(key).push(link);
  });
  photoGroups.forEach(function(photos, key){
    var tag = key === 'catering-bbq' ? '통돌이 바베큐' : '출장뷔페';
    var items = photos.map(function(a){ return { src: a.getAttribute('href'), title: a.querySelector('span')?.textContent || '', tag: tag }; });
    photos.forEach(function(a, i){
      a.addEventListener('click', function(e){
        if (!M.openLightbox || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        M.openLightbox(items, i);
      });
    });
  });
})();
