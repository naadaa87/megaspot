/* 행사 준비 맡기기(/planning/) — 접수
   서버: POST /api/planning (접수). 본사 관리자 화면의 ‘행사 준비 요청’으로 들어갑니다.
   접수 뒤의 화면(행사 준비 현황 /planning/status/)은 planning-status.js 가 맡습니다. */
(function(){
  'use strict';
  var M=window.MEGASPOT, S=window.MSP; if(!M||!S) return;
  var $=M.$, $$=M.$$, esc=M.esc, P=S.P, won=S.won, q=S.qs();
  var NEEDS=[['space','공간 찾기·예약','인원·예산·지역에 맞는 공간을 찾아 예약까지 챙깁니다.']].concat(P.addons.map(function(a){ return [a.id, a.label, a.desc]; }), [['etc','그 밖의 준비','음향·영상, 기념품, 숙박·이동처럼 따로 필요한 것을 알려 주세요.']]);
  function nl(t){ return esc(t||'').replace(/\n/g,'<br>'); }
  function telFmt(el){ el.addEventListener('input', function(){ var x=this.value.replace(/[^0-9]/g,'').slice(0,11); if(x.length>7) x=x.replace(/(\d{3})(\d{3,4})(\d{1,4})/,'$1-$2-$3'); else if(x.length>3) x=x.replace(/(\d{3})(\d+)/,'$1-$2'); this.value=x; }); }

  /* ---------- 맡기기 ---------- */
  var form=$('#pl-form');
  if(form){
    $('#pl-what').innerHTML=NEEDS.map(function(n){ return '<div class="pf-box"><h3>'+esc(n[1])+'</h3><p>'+esc(n[2])+'</p></div>'; }).join('');
    $('#pl-purpose').innerHTML=S.opts(P.purposes, '', '선택');
    $('#pl-region').innerHTML=S.opts(P.regions, '', '어디든 괜찮아요');
    $('#pl-needs').innerHTML=NEEDS.map(function(n){ return '<label class="pl-need"><input type="checkbox" name="needs" value="'+n[0]+'"><span><b>'+esc(n[1])+'</b><small>'+esc(n[2])+'</small></span></label>'; }).join('');
    var e=form.elements, places=window.MEGASPOT_EVENT_LOCATION, time=window.MEGASPOT_FOOD_TIME; e.date.min=S.today(); telFmt(e.phone);
    // 공간 찾기·상세에서 넘어온 조건
    if(/^\d{4}-\d{2}-\d{2}$/.test(q.get('date')||'') && q.get('date')>=S.today()) e.date.value=q.get('date');
    if(/^[1-9]\d{0,4}$/.test(q.get('people')||'')) e.people.value=q.get('people');
    if(S.REG[q.get('region')]) e.region.value=q.get('region');
    var sp=q.get('space')||'', spName=q.get('name')||'';
    if(!/^SP-[A-Z0-9-]+$/.test(sp)&&!places.normalize({id:sp}))sp='';
    var initialPlace=places.normalize({id:sp})||(sp?{id:'other',detail:spName||sp}:{id:'tbd'});
    $('#pl-place-fields').innerHTML=places.fields('pl-event',initialPlace,true);
    var placeFields=places.bind('pl-event',true);
    e.start_time.innerHTML=time.options('');
    var foodTimes=$('#pl-food-times');
    foodTimes.innerHTML=[['meal_time',time.label('catering')],['cocktail_time',time.label('cocktail')]].map(function(item){
      return '<div class="f"><label for="pl-'+item[0]+'">'+item[1]+'</label>'
        +'<select class="select" id="pl-'+item[0]+'" name="'+item[0]+'">'+time.options('')+'</select></div>';
    }).join('');
    function updateFoodTimes(){
      var meal=!!form.querySelector('input[name=needs]:is([value=buffet],[value=catering]):checked');
      var cocktail=!!form.querySelector('input[name=needs][value=cocktail]:checked');
      e.meal_time.closest('.f').hidden=e.meal_time.disabled=!meal;
      e.cocktail_time.closest('.f').hidden=e.cocktail_time.disabled=!cocktail;
      foodTimes.hidden=!meal&&!cocktail;
    }
    $('#pl-needs').addEventListener('change',updateFoodTimes);
    window.addEventListener('pageshow',function(){placeFields.sync();updateFoodTimes();});
    updateFoodTimes();
    if(!sp){ var first=form.querySelector('input[name=needs][value=space]'); if(first) first.checked=true; }
    function total(){ var n=+e.people.value||0, b=+e.budget_pp.value||0; $('#pl-total').textContent=n&&b?'전체 예산 약 '+S.man(n*b)+' ('+n+'명 × '+won(b)+')':''; $$('#pl-quick button').forEach(function(x){ x.classList.toggle('on', x.getAttribute('data-v')===String(e.budget_pp.value||'')); }); }
    $('#pl-quick').addEventListener('click', function(ev){ var b=ev.target.closest('[data-v]'); if(!b) return; e.budget_pp.value=b.getAttribute('data-v'); total(); });
    form.addEventListener('input', total); total();
    form.addEventListener('submit', function(ev){ ev.preventDefault(); var err=$('#pl-err'); err.hidden=true;
      if(!placeFields.report()||!M.validate(form)) return;
      var needs=$$('input[name=needs]:checked', form).map(function(i){ return i.value; });
      if(!needs.length){ err.textContent='맡기고 싶은 항목을 한 가지 이상 골라 주세요.'; err.hidden=false; $('#pl-needs').scrollIntoView({ block:'center', behavior:'smooth' }); return; }
      var eventPlace=placeFields.read();
      var venueId=eventPlace.id==='other'?(eventPlace.detail===initialPlace.detail?sp:''):eventPlace.id==='tbd'?'':eventPlace.id;
      var btn=$('#pl-send'); btn.disabled=true; btn.textContent='보내는 중…';
      var body={ name:e.name.value.trim(), phone:e.phone.value.trim(), email:e.email.value.trim(), org:e.org.value.trim(), date:e.date.value, date_note:e.date_note.value.trim(), hours:e.hours.value, people:e.people.value, budget_pp:e.budget_pp.value, region:e.region.value, purpose:e.purpose.value,
        needs:needs, space:venueId,
        event_location:eventPlace, start_time:e.start_time.value,
        meal_time:e.meal_time.disabled?'':e.meal_time.value, cocktail_time:e.cocktail_time.disabled?'':e.cocktail_time.value,
        message:e.message.value.trim(), contact_pref:(form.querySelector('input[name=contact_pref]:checked')||{}).value||'phone', agree_privacy:e.agree_privacy.checked, website:e.website.value };
      M.api('/planning', { method:'POST', body:body }).then(function(r){
        var url='/planning/status/?ref='+encodeURIComponent(r.ref)+'&k='+encodeURIComponent(r.k), d=$('#pl-done');
        try{ var l=JSON.parse(localStorage.getItem('ms_planning')||'[]'); l.unshift({ ref:r.ref, k:r.k, at:Date.now() }); localStorage.setItem('ms_planning', JSON.stringify(l.slice(0,10))); }catch(x){}
        form.hidden=true; d.hidden=false;
        d.innerHTML='<div class="pf-pill ok">접수 완료</div><h3>행사 준비를 맡겨 주셔서 고맙습니다</h3><p>접수번호 <b>'+esc(r.ref)+'</b></p><p>메가스팟 담당자가 내용을 확인하고 평일 10:00~19:00에 접수 순서대로 연락드립니다. 보통 영업일 1일 안에 연락드리며, 주말·공휴일 접수는 다음 영업일에 이어집니다.</p>'
          +'<p><b>기다리시는 동안 행사 브리프를 채워 주세요.</b> 고르기만 하면 되고 3분이면 끝납니다. 채워 주신 만큼 상담이 짧아지고 제안이 정확해집니다.</p>'
          +'<div class="row"><a class="btn btn-primary" href="'+esc(url)+'&go=brief">행사 브리프 채우기</a><a class="btn btn-light" href="'+esc(url)+'">행사 준비 현황 보기</a><button class="btn btn-light" type="button" id="pl-copy">현황 주소 복사</button></div>'
          +'<p class="pf-help">주소를 잃어버려도 접수번호와 휴대폰 뒷 4자리로 다시 열 수 있습니다.'+(r.mailed?' 적어 주신 이메일로도 같은 주소를 보냈습니다.':'')+'</p>';
        $('#pl-copy').addEventListener('click', function(){ M.copy(location.origin+url).then(function(ok){ M.toast(ok?'현황 주소를 복사했습니다.':'복사하지 못했습니다.'); }); });
        d.focus(); d.scrollIntoView({ block:'center', behavior:'smooth' });
      }).catch(function(x){ err.textContent=x&&x.code==='NO_API'?'서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.':(x&&x.message)||'접수하지 못했습니다.'; err.hidden=false; btn.disabled=false; btn.textContent='행사 준비 맡기기'; });
    });
  }
})();
