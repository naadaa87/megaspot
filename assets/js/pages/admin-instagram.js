/* 관리자 · 인스타그램 (2026-12-31) — 새 메뉴 (view: instagram)
   @megaspot.kr 의 새 게시물을 가져와 확인한 것만 홈페이지에 공개합니다.
   /api/admin/instagram… 만 씁니다. 메뉴 버튼은 admin-navigation.js 가 붙입니다. */
(function(){
  'use strict';
  var X=window.MEGASPOT_ADMIN, M=window.MEGASPOT; if(!X||!M) return;
  var main=document.querySelector('.adm-main'); if(!main) return;
  var esc=X.esc, D=null;
  var V=document.createElement('section'); V.id='view-instagram'; V.className='adm-view igm-view'; V.hidden=true;
  V.innerHTML='<header class="adm-head"><div><h1>인스타그램</h1><p class="small muted">@megaspot.kr에 올린 새 게시물을 가져와, 공개한 것만 <a href="/instagram/" target="_blank" rel="noopener">홈페이지</a>에 보여 줍니다.</p></div></header><div id="igm-conn"></div><p class="small muted" id="igm-status" role="status"></p><div class="igm-list" id="igm-list"></div>';
  main.appendChild(V);
  var q=function(s){ return V.querySelector(s); };
  function day(s){ var t=Date.parse(s||''); return isFinite(t)?new Date(t+9*36e5).toISOString().slice(0,16).replace('T',' '):''; }
  function fail(e){ if(X.guard&&X.guard(e)) return; M.toast((e&&e.message)||'처리하지 못했습니다.'); }
  function load(){ q('#igm-status').textContent='불러오는 중…'; return X.A('/instagram').then(function(r){ D=r; conn(); list(); }).catch(function(e){ q('#igm-status').textContent='불러오지 못했습니다: '+((e&&e.message)||''); }); }
  function conn(){
    var s=D.state, form='<form class="igm-form" id="igm-token"><label>액세스 토큰<input class="input" type="password" name="token" autocomplete="off" spellcheck="false" required></label><button class="btn btn-primary btn-sm" type="submit">연결하기</button></form>'
      +'<details class="igm-how"><summary>토큰 만드는 방법</summary><ol><li>인스타그램 앱에서 @megaspot.kr 계정을 프로페셔널 계정(비즈니스)으로 바꿉니다.</li><li><a href="https://developers.facebook.com/apps/" target="_blank" rel="noopener">Meta 개발자 화면</a>에서 앱을 만들고 Instagram 제품을 추가합니다.</li><li>Instagram › API 설정에서 @megaspot.kr 계정을 추가하고 [토큰 생성]을 누릅니다.</li><li>나온 토큰을 복사해 위 칸에 붙여 넣습니다. 토큰은 비밀번호와 같으니 다른 곳에 보내지 마세요.</li></ol></details>';
    var on=s.connected&&!s.need_token;
    q('#igm-conn').innerHTML='<div class="adm-card igm-card"><div class="igm-top"><div><b>'+(on?'@'+esc(s.username)+' 연결됨':s.need_token?'다시 연결해야 합니다':'아직 연결하지 않았습니다')+'</b><p class="small muted">'+(on?'마지막 확인 '+(day(s.last_ok)||'없음')+' · 3시간마다 자동으로 확인하고 연결 기간도 자동으로 늘립니다.':'연결하기 전에도 홈페이지에는 미리 담아 둔 게시물 '+D.built_in+'개가 보입니다.')+'</p>'
      +(s.problem?'<p class="small igm-warn">'+esc(s.problem)+'</p>':'')+'</div>'+(on?'<div class="igm-acts"><button type="button" class="btn btn-primary btn-sm" data-sync>지금 가져오기</button><button type="button" class="btn btn-light btn-sm" data-off>연결 끊기</button></div>':'')+'</div>'
      +(on?'<label class="igm-chk"><input type="checkbox" data-auto'+(s.auto?' checked':'')+'> 새 게시물을 확인 없이 바로 공개</label>':form)+'</div>';
    var f=q('#igm-token'); if(f) f.addEventListener('submit',function(e){ e.preventDefault(); var b=f.querySelector('button'); b.disabled=true; X.A('/instagram/connect',{method:'POST',body:{token:f.elements.token.value}}).then(function(r){ M.toast(r.sync&&r.sync.added?'연결했습니다. 새 게시물 '+r.sync.added+'개를 가져왔습니다.':'연결했습니다.'); return load(); }).catch(function(er){ b.disabled=false; f.elements.token.value=''; fail(er); }); });
  }
  V.addEventListener('click',function(e){
    var b=e.target.closest('button'); if(!b||!D) return;
    if(b.hasAttribute('data-sync')){ b.disabled=true; X.A('/instagram/sync',{method:'POST',body:{}}).then(function(r){ M.toast(r.added?'새 게시물 '+r.added+'개를 가져왔습니다.'+(r.left?' 남은 '+r.left+'개는 한 번 더 눌러 주세요.':''):'새 게시물이 없습니다.'); return load(); }).catch(function(er){ fail(er); load(); }); }
    else if(b.hasAttribute('data-off')){ if(window.confirm('인스타그램 연결을 끊을까요? 이미 공개한 사진은 그대로 보이지만, 새 게시물 확인과 가져온 릴스 재생이 멈춥니다.')) X.A('/instagram/disconnect',{method:'POST',body:{}}).then(load).catch(fail); }
    else if(b.dataset.st) save(b.closest('[data-id]'),b.dataset.st);
  });
  V.addEventListener('change',function(e){ if(e.target.hasAttribute('data-auto')) X.A('/instagram/settings',{method:'POST',body:{auto:e.target.checked}}).then(function(){ M.toast('저장했습니다.'); }).catch(function(er){ e.target.checked=!e.target.checked; fail(er); }); });
  function save(c,st){
    var g=function(n){ return c.querySelector('[name="'+n+'"]'); }, body={ title:g('title').value, body:g('body').value, cats:Array.prototype.map.call(c.querySelectorAll('[name="cat"]:checked'),function(i){ return i.value; }), status:st }; if(g('home')) body.home=g('home').checked;
    X.A('/instagram/posts/'+c.dataset.id,{method:'PATCH',body:body}).then(function(){ M.toast(st==='published'?'홈페이지에 공개했습니다.':st==='hidden'?'숨겼습니다.':'저장했습니다.'); return load(); }).catch(fail);
  }
  function list(){
    var n={}; D.items.forEach(function(x){ n[x.status]=(n[x.status]||0)+1; });
    q('#igm-status').textContent=Object.keys(D.statuses).map(function(k){ return D.statuses[k]+' '+(n[k]||0)+'개'; }).join(' · ');
    q('#igm-list').innerHTML=D.items.length?D.items.map(function(x){
      var gone=x.status==='removed';
      return '<article class="adm-card igm-item" data-id="'+esc(x.id)+'"><img src="/api/admin/instagram/image/'+esc(x.id)+'/0" alt="" loading="lazy"><div class="igm-body"><p class="small"><span class="igm-pill is-'+esc(x.status)+'">'+esc(D.statuses[x.status]||x.status)+'</span> '+(x.kind==='reel'?'릴스':'사진 '+x.slides+'장')+' · '+esc(day(x.posted_at).slice(0,10))+' · <a href="'+esc(x.permalink)+'" target="_blank" rel="noopener">인스타그램에서 보기 ↗</a></p>'
        +'<fieldset'+(gone?' disabled':'')+'><label>제목<input class="input" name="title" maxlength="60" value="'+esc(x.title)+'"></label><label>짧은 설명 <small>홈페이지에 보입니다</small><textarea class="input" name="body" rows="2" maxlength="200">'+esc(x.body)+'</textarea></label>'
        +'<div class="igm-chks">'+Object.keys(D.cats).map(function(k){ return '<label class="igm-chk"><input type="checkbox" name="cat" value="'+k+'"'+(x.cats.indexOf(k)>=0?' checked':'')+'> '+esc(D.cats[k])+'</label>'; }).join('')+(x.kind==='reel'?'<label class="igm-chk"><input type="checkbox" name="home"'+(x.home?' checked':'')+'> 첫 화면에도 보이기</label>':'')+'</div>'
        +'<div class="igm-acts">'+(x.status==='published'?'<button type="button" class="btn btn-primary btn-sm" data-st="published">저장</button><button type="button" class="btn btn-light btn-sm" data-st="hidden">숨기기</button>':'<button type="button" class="btn btn-primary btn-sm" data-st="published">공개하기</button>'+(x.status==='pending'?'<button type="button" class="btn btn-light btn-sm" data-st="hidden">숨기기</button>':''))+'</div></fieldset>'
        +'<details class="small"><summary>인스타그램 원문</summary><p class="igm-cap">'+esc(x.caption)+'</p></details></div></article>';
    }).join(''):'<div class="adm-card"><p class="small muted">'+(D.state.connected?'아직 새로 가져온 게시물이 없습니다.':'계정을 연결하면 새 게시물이 여기에 모입니다.')+'</p></div>';
  }
  X.register('instagram',load);
})();
