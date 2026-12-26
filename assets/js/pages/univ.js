/* 대학(원)생 단체 할인 안내 (/univ/) — 2026-12-26
   - 다섯 칸(학교·단체명, 담당자 이름, 연락처, 예상 인원, 희망 날짜)과 공간 선택만 받아 /api/inquiry 로 보냅니다.
   - 주소의 ?ref= 꼬리표(ms-…, sf-…)는 came_from.tag 로 함께 남겨 관리자 문의함에서 어느 배너에서 왔는지 봅니다. */
(function(){
  var M=window.MEGASPOT; if(!M) return;
  var form=document.getElementById('un-form'), done=document.getElementById('un-done'), err=document.getElementById('un-error'), btn=document.getElementById('un-submit');
  if(!form) return;
  var esc=M.esc, KAKAO='https://pf.kakao.com/_LnxbmX/chat', SPACE={'megaspot-gundae':'건대 1호','megaspot-gundae-2':'건대 2호'};
  var date=form.querySelector('#un-date'), space=form.querySelector('#un-space');
  try{ var t=new Date(Date.now()+9*36e5).toISOString().slice(0,10); date.min=t; }catch(e){}
  var q=new URLSearchParams(location.search); if(SPACE[q.get('space')]) space.value=q.get('space');

  // 공간 카드의 '1호로 신청하기' → 공간을 고르고 양식으로 내려갑니다
  document.addEventListener('click', function(e){
    var b=e.target.closest('[data-un-pick]'); if(!b) return;
    space.value=b.dataset.unPick; document.getElementById('apply').scrollIntoView({behavior:'smooth',block:'start'});
    setTimeout(function(){ form.querySelector('#un-org').focus({preventScroll:true}); }, 400);
  });

  function fail(msg, el){ err.textContent=msg; err.hidden=false; if(el) el.focus(); }
  function summary(d, spaceLabel){
    return ['[대학(원)생 단체 할인 문의]','학교·단체: '+d.org,'담당자: '+d.name+' · '+d.phone,'예상 인원: '+d.headcount+'명','희망 날짜: '+(d.date||'미정'),'공간: '+spaceLabel].join('\n');
  }
  function doneHtml(ref, text, live){
    return '<div class="eyebrow">'+(live?'Received':'Not sent yet')+'</div>'
      + '<h3 class="h-m mt-1">'+(live?'신청을 받았습니다':'아직 전송되지 않았습니다')+'</h3>'
      + '<p class="small mt-1">'+(live?'평일 10:00–19:00에는 보통 2시간 안에 카카오톡·문자로 가능한 날짜와 할인 금액을 알려 드립니다.':'지금은 자동 접수를 쓸 수 없습니다. 아래 내용을 복사해 카카오톡으로 보내 주세요.')+'</p>'
      + (live?'<div class="oc-code mt-2"><small>접수번호</small><b>'+esc(ref)+'</b></div>':'')
      + '<pre class="small mt-2" id="un-summary" style="white-space:pre-wrap">'+esc(text)+'</pre>'
      + '<div class="row mt-2"><a class="btn btn-kakao btn-sm" href="'+KAKAO+'" target="_blank" rel="noopener" data-kakao id="un-kakao">카카오톡으로 보내기</a><a class="btn btn-light btn-sm" href="/">홈으로</a></div>';
  }

  form.addEventListener('submit', function(e){
    e.preventDefault(); err.hidden=true;
    var d=M.formData(form);
    d.org=(d.org||'').trim(); d.name=(d.name||'').trim(); d.phone=(d.phone||'').trim();
    if(!d.org) return fail('학교·단체명을 적어 주세요.', form.querySelector('#un-org'));
    if(!d.name) return fail('담당자 이름을 적어 주세요.', form.querySelector('#un-name'));
    if(d.phone.replace(/\D/g,'').length<9) return fail('연락처를 확인해 주세요.', form.querySelector('#un-phone'));
    var people=form.querySelector('#un-people').valueAsNumber;
    if(!Number.isInteger(people) || people<1) return fail('예상 인원을 1명 이상 숫자로 적어 주세요.', form.querySelector('#un-people'));
    if(!d.agree_privacy) return fail('개인정보 수집·이용에 동의해 주세요.', form.querySelector('[name=agree_privacy]'));
    var chosen=SPACE[d.space]?d.space:'';
    // 공간을 고르지 않으면 인원으로 받을 수 있는 공간에 넣고, 요청사항에 '추천 희망'을 적어 둡니다
    var spaceId=chosen || (people>200?'megaspot-gundae-2':'megaspot-gundae');
    var spaceLabel=chosen?SPACE[chosen]:'추천 희망';
    var tag=M.refTag?M.refTag():'', cf=Object.assign({}, M.source?M.source()||{}:{}); if(tag) cf.tag=tag;
    var body={ inquiry_type:'event', space_id:spaceId, org:d.org, name:d.name, phone:d.phone, headcount:people, date:d.date||'',
      agree_privacy:true, website:d.website||'', contact_pref:'kakao', source:location.pathname, came_from:cf,
      message:'대학(원)생 단체 할인 문의 · 공간: '+spaceLabel };
    body.summary=summary(body, spaceLabel);
    btn.disabled=true; btn.textContent='보내는 중…';
    M.api('/inquiry',{method:'POST', body:body}).then(function(r){
      form.hidden=true; done.hidden=false; done.innerHTML=doneHtml(r.ref, body.summary, true); done.scrollIntoView({behavior:'smooth',block:'start'});
    }).catch(function(ex){
      if(ex && ex.code==='NO_API'){ form.hidden=true; done.hidden=false; done.innerHTML=doneHtml('', body.summary, false); }
      else fail((ex&&ex.message)||'전송에 실패했습니다. 잠시 후 다시 시도하거나 카카오톡으로 알려 주세요.');
    }).finally(function(){ btn.disabled=false; btn.innerHTML='혜택 신청 보내기 <span class="arrow">→</span>'; });
  });
})();
