/* 행사 준비 현황(/planning/status/) — 진행 단계 · 지금 할 일 · 제안·견적 · 행사 브리프 · 준비 일정 · 담당자에게 남기기
   서버: GET /api/planning?ref=&k=|p= (조회) · PUT /api/planning (브리프 저장) · POST /api/planning {action} (진행 결정·글 남기기·할 일 체크)
   단계·질문·준비 일정의 정의는 assets/js/planning-flow.js 에 있습니다. */
(function(){
  'use strict';
  var M=window.MEGASPOT, S=window.MSP, F=window.MEGASPOT_PLANNING_FLOW; if(!M||!S||!F) return;
  var $=M.$, $$=M.$$, esc=M.esc, won=S.won, q=S.qs();
  var root=$('#ps'); if(!root) return;
  var AUTH={ ref:(q.get('ref')||'').toUpperCase(), k:q.get('k')||'', p:'' }, IT=null, OPEN={ brief:'', quote:'A' }, saveTimer=null, pending={};
  function nl(t){ return esc(t||'').replace(/\n/g,'<br>'); }
  function md(iso){ return iso?iso.slice(5,7).replace(/^0/,'')+'/'+iso.slice(8,10).replace(/^0/,''):''; }
  function kst(s){ var d=new Date(String(s||'').replace(' ','T')+'Z'); return isNaN(d)?'':new Date(d.getTime()+9*3600e3).toISOString().slice(5,16).replace('-','/').replace('T',' '); }
  function kstDay(s){ var d=new Date(String(s||'').replace(' ','T')+'Z'); return isNaN(d)?String(s||'').slice(0,10):new Date(d.getTime()+9*3600e3).toISOString().slice(0,10); }
  function authBody(o){ o.ref=AUTH.ref; if(AUTH.k) o.k=AUTH.k; else o.p=AUTH.p; return o; }
  function fail(x){ M.toast(x&&x.code==='NO_API'?'서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.':(x&&x.message)||'처리하지 못했습니다.'); }

  /* ---------- 조회 ---------- */
  function finder(msg){ $('#ps-loading').hidden=true; root.hidden=true; $('#ps-find').hidden=false; if(AUTH.ref) $('#ps-ref').value=AUTH.ref; var er=$('#ps-err'); er.hidden=!msg; er.textContent=msg||''; }
  $('#ps-form').addEventListener('submit', function(ev){ ev.preventDefault(); if(!M.validate(this)) return; AUTH={ ref:this.elements.ref.value.trim().toUpperCase(), k:'', p:this.elements.p.value.trim() }; load(); });
  function load(){
    $('#ps-find').hidden=true; $('#ps-loading').hidden=false;
    var u=new URLSearchParams({ ref:AUTH.ref }); if(AUTH.k) u.set('k', AUTH.k); else u.set('p', AUTH.p);
    M.api('/planning?'+u.toString()).then(function(r){ IT=r.item; draw(true); }).catch(function(x){ finder(x&&x.code==='NO_API'?'서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.':(x&&x.message)||'요청을 찾지 못했습니다.'); });
  }

  /* ---------- 그리기 ---------- */
  function steps(p){
    if(p.status==='closed') return '';
    return '<ol class="pl-steps" aria-label="진행 단계">'+F.STAGES.map(function(s, i){ var c=i<p.stage?'past':i===p.stage?'now':'';
      return '<li class="'+c+'"'+(c==='now'?' aria-current="step"':'')+'><i>'+(i<p.stage?'✓':i+1)+'</i><span>'+esc(s.label)+'</span></li>'; }).join('')+'</ol>';
  }
  function nowCard(p){
    var n=F.customerNext(p, p.today), act='', doc=AUTH.k?'/docs/?type=plan&pl='+encodeURIComponent(p.ref)+'&k='+encodeURIComponent(AUTH.k):'';
    if(n.key==='brief') act='<button class="btn btn-primary" type="button" data-go="brief">행사 브리프 채우기</button>';
    else if(n.key==='proposal') act='<button class="btn btn-primary" type="button" data-go="quote">제안 확인하기</button>';
    else if(n.key==='task'||n.key==='ready') act='<button class="btn btn-primary" type="button" data-go="tasks">준비 일정 보기</button>';
    else if(n.key==='closed') act='<a class="btn btn-primary" href="/planning/">행사 준비 맡기기</a>';
    if(n.key!=='closed') act+='<button class="btn '+(n.key==='done'||n.key==='wait'||n.key==='contract'?'btn-primary':'btn-light')+'" type="button" data-go="talk">'+(n.key==='done'?'후기 남기기':'담당자에게 남기기')+'</button>';
    return '<section class="hc-card vb-now pl-now"><p class="pl-eyebrow">지금 할 일</p><h2>'+esc(n.title)+'</h2><p>'+esc(n.body)+'</p><div class="hc-acts">'+act+(doc&&p.proposal?'<a class="btn btn-light" href="'+esc(doc)+'" target="_blank" rel="noopener">행사기획서 PDF</a>':'')+'</div></section>';
  }
  /* 제안·견적 */
  function quoteCard(p){
    var pr=p.proposal, qt=p.quote; if(!pr&&!qt) return '';
    var html='<section class="hc-card pl-sec" id="pl-quote"><h2>메가스팟 제안 <small>'+(pr&&pr.sent_at?esc(kst(pr.sent_at))+' 보냄':'')+'</small></h2>';
    if(pr&&pr.summary) html+='<p class="pl-sum">'+nl(pr.summary)+'</p>';
    if(qt){
      var opts=qt.options, cur=opts.filter(function(o){ return o.id===OPEN.quote; })[0]||opts[0];
      if(opts.length>1) html+='<div class="pl-tabs" role="tablist">'+opts.map(function(o){ return '<button type="button" role="tab" aria-selected="'+(o.id===cur.id)+'" class="'+(o.id===cur.id?'on':'')+'" data-opt="'+esc(o.id)+'">'+esc(o.name)+(o.sum.total?'<small>'+esc(won(o.sum.total))+'</small>':'')+'</button>'; }).join('')+'</div>';
      var cats=F.QUOTE_CATS.map(function(c){ return { id:c[0], label:c[1], lines:cur.lines.filter(function(l){ return l.cat===c[0]; }) }; }).filter(function(c){ return c.lines.length; });
      html+='<div class="pl-quote">'+cats.map(function(c){
        return '<div class="pl-qcat"><h3>'+esc(c.label)+'</h3>'+c.lines.map(function(l){ var amt=F.lineAmount(l);
          return '<div class="pl-qline"><div><b>'+esc(l.label)+'</b><small>'+esc(l.price!=null?(Number(l.qty).toLocaleString('ko-KR')+(l.unit||'')+' × '+won(l.price)):'')+(l.note?(l.price!=null?' · ':'')+esc(l.note):'')+'</small></div><span>'+(l.price!=null?esc(won(amt)):'별도 안내')+'</span></div>'; }).join('')+'</div>'; }).join('')
        +(!cur.sum.total?'<p class="pl-qnone">금액은 담당자가 따로 안내드립니다.</p>':'<dl class="pl-qsum">'+(cur.sum.included?'':'<dt>공급가액</dt><dd>'+esc(won(cur.sum.lines))+'</dd><dt>부가세</dt><dd>'+esc(won(cur.sum.vat))+'</dd>')
        +'<dt class="tot">합계 <small>부가세 포함</small></dt><dd class="tot">'+esc(won(cur.sum.total))+'</dd>'
        +(p.people?'<dt>1인당</dt><dd>약 '+esc(won(Math.round(cur.sum.total/p.people)))+' <small>'+p.people+'명 기준</small></dd>':'')
        +(qt.deposit_pct?'<dt>예약금</dt><dd>'+esc(won(Math.round(cur.sum.total*qt.deposit_pct/100)))+' <small>합계의 '+qt.deposit_pct+'%</small></dd>':'')+'</dl>')+'</div>';
      if(cur.note) html+='<p class="pl-note">'+nl(cur.note)+'</p>';
      if(qt.terms) html+='<p class="pl-note">'+nl(qt.terms)+'</p>';
      if(qt.valid_until) html+='<p class="pf-help">이 견적은 '+esc(F.kdate(qt.valid_until))+'까지 유효합니다. 날짜가 지나면 공간과 인력 일정을 다시 확인합니다.</p>';
    }else if(pr&&pr.amount!=null) html+='<p>제안 금액 <b>'+esc(won(pr.amount))+'</b>'+(p.people?' <span class="small muted">· 1인당 '+esc(won(Math.round(pr.amount/p.people)))+'</span>':'')+'</p>';
    if(pr&&pr.link) html+='<div class="hc-acts mt-2"><a class="btn btn-light btn-sm" href="'+esc(pr.link)+'" target="_blank" rel="noopener">제안 자료 보기 ↗</a></div>';
    if(p.status==='proposed'){
      html+='<div class="pl-decide"><button class="btn btn-primary" type="button" id="pl-accept">'+(qt&&qt.options.length>1?'‘'+esc((qt.options.filter(function(o){ return o.id===OPEN.quote; })[0]||qt.options[0]).name)+'’으로 진행':'이 구성으로 진행')+'</button><button class="btn btn-light" type="button" id="pl-change">수정 요청</button></div>'
        +'<p class="pf-help">진행을 누르면 담당자가 계약서와 예약금 안내를 보내 드립니다. 결제는 그 뒤에 이루어집니다.</p>'
        +'<form class="pl-change" id="pl-change-form" hidden><label for="pl-change-text">바꾸고 싶은 점을 알려 주세요</label><textarea class="textarea" id="pl-change-text" rows="4" maxlength="1500" placeholder="예: 식사를 한 단계 낮추고, 사회자는 빼고 싶습니다. 전체 금액을 700만 원 안으로 맞출 수 있을까요?"></textarea><div class="hc-acts"><button class="btn btn-primary btn-sm" type="submit">수정 요청 보내기</button></div></form>';
    }else if(p.accepted) html+='<p class="pf-msg ok mt-2">'+(p.accepted.name?'‘'+esc(p.accepted.name)+'’ 구성으로 ':'')+'진행을 정하셨습니다. <small>'+esc(kst(p.accepted.at))+'</small></p>';
    return html+'</section>';
  }
  /* 행사 브리프 */
  function field(qn, v){
    var id='plb-'+qn.id, lab='<label class="pl-ql" '+(qn.type==='one'||qn.type==='many'?'id="'+id+'-l"':'for="'+id+'"')+'>'+esc(qn.label)+(qn.core?' <em>필수</em>':'')+'</label>', hint=qn.hint?'<p class="pl-hint">'+esc(qn.hint)+'</p>':'';
    if(qn.type==='one'||qn.type==='many'){
      var sel=qn.type==='many'?(v||[]):[v];
      return '<div class="pl-q" data-q="'+esc(qn.id)+'" data-type="'+qn.type+'">'+lab+'<div class="pl-chips" role="group" aria-labelledby="'+id+'-l">'+qn.options.map(function(o){ var on=sel.indexOf(o)>=0;
        return '<button type="button" class="pl-chip'+(on?' on':'')+'" aria-pressed="'+on+'" data-v="'+esc(o)+'">'+esc(o)+'</button>'; }).join('')+'</div>'+hint+'</div>';
    }
    return '<div class="pl-q" data-q="'+esc(qn.id)+'" data-type="'+qn.type+'">'+lab+(qn.type==='long'
      ?'<textarea class="textarea" id="'+id+'" rows="3" maxlength="1500">'+esc(v||'')+'</textarea>'
      :'<input class="input" id="'+id+'" maxlength="200" value="'+esc(v||'')+'">')+hint+'</div>';
  }
  function briefCard(p){
    var bp=p.brief_progress, a=p.brief||{}, lock=F.OPEN.indexOf(p.status)<0;
    if(!OPEN.brief&&bp.pct<100&&!lock){ var firstOpen=F.SECTIONS.filter(function(s){ return s.q.some(function(x){ return x.core&&!F.answered(a[x.id]); }); })[0]; OPEN.brief=firstOpen?firstOpen.id:''; }
    return '<section class="hc-card pl-sec" id="pl-brief"><h2>행사 브리프 <small id="pl-brief-state">'+(bp.pct>=100?'필수 질문을 모두 채웠습니다':'필수 '+bp.done+' / '+bp.total)+'</small></h2>'
      +'<div class="pl-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+bp.pct+'" aria-label="브리프 작성률"><i style="width:'+bp.pct+'%"></i></div>'
      +'<p class="pf-help">고르는 대로 바로 저장됩니다. 한 번에 다 채우지 않아도 되고, 모르는 것은 비워 두세요. 통화로 알려 주셔도 됩니다.</p>'
      +F.SECTIONS.map(function(s, i){ var sp=F.sectionProgress(s, a), need=s.q.filter(function(x){ return x.core&&!F.answered(a[x.id]); }).length;
        return '<details class="pl-bsec" data-sec="'+esc(s.id)+'"'+(OPEN.brief===s.id?' open':'')+'><summary><span><b>'+(i+1)+'. '+esc(s.label)+'</b>'+(need?'<em>필수 '+need+'개 남음</em>':sp.done?'<em class="ok">'+sp.done+'개 답함</em>':'')+'</span></summary>'
          +'<div class="pl-bbody">'+(s.lead?'<p class="pl-lead">'+esc(s.lead)+'</p>':'')+'<fieldset'+(lock?' disabled':'')+'>'+s.q.map(function(x){ return field(x, a[x.id]); }).join('')+'</fieldset>'
          +(lock?'':'<div class="hc-acts"><button class="btn btn-light btn-sm" type="button" data-next="'+esc((F.SECTIONS[i+1]||{}).id||'')+'">'+(F.SECTIONS[i+1]?'다음: '+esc(F.SECTIONS[i+1].label):'브리프 닫기')+'</button></div>')+'</div></details>'; }).join('')+'</section>';
  }
  /* 준비 일정 */
  function tasksCard(p){
    if(!p.tasks||!p.tasks.length) return '';
    function row(t, mine){ var dd=t.due?t.when+' · '+md(t.due):t.when;
      return '<li class="'+(t.done?'done':t.late?'late':'')+'">'+(mine?'<label><input type="checkbox" data-task="'+esc(t.id)+'"'+(t.done?' checked':'')+(['won','preparing'].indexOf(p.status)<0?' disabled':'')+'><span><b>'+esc(t.label)+'</b>'+(t.detail?'<small>'+esc(t.detail)+'</small>':'')+'</span></label>'
        :'<div><i aria-hidden="true">'+(t.done?'✓':'')+'</i><span><b>'+esc(t.label)+'</b></span></div>')+'<time>'+esc(t.done?'완료':dd)+'</time></li>'; }
    var mine=p.tasks.filter(function(t){ return t.who==='customer'; }), ours=p.tasks.filter(function(t){ return t.who==='team'; });
    return '<section class="hc-card pl-sec" id="pl-tasks"><h2>준비 일정 <small>'+(p.date?esc(F.kdate(p.date))+' 행사 기준':'행사일이 정해지면 날짜가 채워집니다')+'</small></h2>'
      +'<h3>고객님이 확인하실 일</h3><ul class="pl-tasks">'+mine.map(function(t){ return row(t, true); }).join('')+'</ul>'
      +'<h3>메가스팟이 챙기는 일</h3><ul class="pl-tasks team">'+ours.map(function(t){ return row(t, false); }).join('')+'</ul>'
      +'<p class="pf-help">끝낸 일은 체크해 두시면 담당자도 함께 봅니다. 날짜는 행사일 기준 권장 시점이며, 일정이 촉박하면 담당자가 순서를 조정해 안내드립니다.</p></section>';
  }
  /* 담당자에게 남기기 */
  function talkCard(p){
    var KIND={ change:'수정 요청', accept:'진행 결정' };
    return '<section class="hc-card pl-sec" id="pl-talk"><h2>담당자에게 남기기</h2>'
      +(p.messages.length?'<ul class="pl-msgs">'+p.messages.map(function(m){ return '<li class="'+(m.who==='team'?'team':'me')+'"><p>'+(KIND[m.kind]?'<em>'+KIND[m.kind]+'</em>':'')+nl(m.body)+'</p><time>'+(m.who==='team'?'메가스팟 · ':'')+esc(kst(m.at))+'</time></li>'; }).join('')+'</ul>':'')
      +(p.status==='closed'?'':'<form id="pl-talk-form"><label class="sr-only" for="pl-talk-text">전할 내용</label><textarea class="textarea" id="pl-talk-text" rows="3" maxlength="1500" placeholder="바뀐 일정이나 인원, 궁금한 점을 남겨 주세요. 담당자가 확인하고 연락드립니다."></textarea><div class="hc-acts"><button class="btn btn-primary btn-sm" type="submit">남기기</button><a class="btn btn-light btn-sm" href="https://pf.kakao.com/_LnxbmX/chat" target="_blank" rel="noopener" data-kakao>카카오톡으로 문의</a></div></form>')
      +'</section>';
  }
  function infoCard(p){
    var doc=AUTH.k?'/docs/?type=plan&pl='+encodeURIComponent(p.ref)+'&k='+encodeURIComponent(AUTH.k):'';
    return '<details class="hc-card pl-sec pl-info"><summary><h2>처음 맡긴 내용</h2></summary><dl class="hc-kv mt-2"><dt>행사</dt><dd>'+esc(p.purpose_label||'미정')+'</dd><dt>날짜</dt><dd>'+esc([p.date?S.kdate(p.date):'', p.date_note].filter(Boolean).join(' · ')||'협의')+'</dd>'
      +(p.event_location?'<dt>행사 장소</dt><dd>'+esc(p.event_location)+'</dd>':'')+(p.start_time?'<dt>시작 시간</dt><dd>'+esc(p.start_time)+'</dd>':'')
      +(p.meal_time?'<dt>식사 시작</dt><dd>'+esc(p.meal_time)+'</dd>':'')+(p.cocktail_time?'<dt>칵테일 시작</dt><dd>'+esc(p.cocktail_time)+'</dd>':'')
      +'<dt>인원</dt><dd>'+(p.people?p.people+'명':'협의')+'</dd><dt>1인 예산</dt><dd>'+(p.budget_pp?esc(won(p.budget_pp))+(p.budget_total?' · 전체 약 '+esc(S.man(p.budget_total)):''):'협의')+'</dd><dt>지역</dt><dd>'+esc(p.region_label||'어디든')+'</dd>'
      +'<dt>맡긴 항목</dt><dd>'+esc(p.needs.join(' · ')||'상담 후 정함')+'</dd>'+(p.message?'<dt>요청 내용</dt><dd>'+esc(p.message)+'</dd>':'')+'</dl>'
      +(doc?'<div class="hc-acts mt-2"><a class="btn btn-light btn-sm" href="'+esc(doc)+'" target="_blank" rel="noopener">'+(p.proposal?'행사기획서 PDF':'요청 내용 PDF')+'</a></div>':'')+'</details>';
  }
  function draw(first){
    var p=IT, title=(p.brief&&p.brief.title)||((p.purpose_label||'행사')+' 준비');
    var order=p.status==='new'||p.status==='planning'?[briefCard, quoteCard, tasksCard]:[quoteCard, tasksCard, briefCard];
    root.innerHTML='<header class="vb-head"><div>'+S.st(p.status, p.status_label)+'<h1>'+esc(title)+'</h1><p>'+esc([p.date?S.kdate(p.date):p.date_note||'날짜 협의', p.people?p.people+'명':'', p.event_location||p.region_label].filter(Boolean).join(' · '))+'</p><p class="small muted">접수번호 '+esc(p.ref)+' · '+esc(kstDay(p.created_at))+' 접수</p></div></header>'
      +steps(p)+nowCard(p)+order.map(function(f){ return f(p); }).join('')+talkCard(p)+infoCard(p)
      +'<p class="pf-help mt-2">급한 일은 전화 <a class="pf-link" href="tel:01023849580" data-phone>010-2384-9580</a> 또는 <a class="pf-link" href="https://pf.kakao.com/_LnxbmX/chat" target="_blank" rel="noopener" data-kakao>카카오톡</a>으로 접수번호와 함께 알려 주세요. 평일 10:00~19:00에 답변드립니다.</p>';
    $('#ps-loading').hidden=true; $('#ps-find').hidden=true; root.hidden=false;
    document.title=title+' · 행사 준비 현황 | 메가스팟';
    if(first&&q.get('go')) go(q.get('go'));
  }
  function go(id){ var map={ brief:'#pl-brief', quote:'#pl-quote', tasks:'#pl-tasks', talk:'#pl-talk' }, el=$(map[id]||''); if(!el) return;
    if(id==='brief'&&!$('details[open]', el)){ var d=$('details.pl-bsec', el); if(d) d.open=true; }
    el.scrollIntoView({ block:'start', behavior:'smooth' }); if(id==='talk'){ var t=$('#pl-talk-text'); if(t) setTimeout(function(){ t.focus({ preventScroll:true }); }, 400); } }

  /* ---------- 브리프 저장 (고르는 대로 조금 뒤 저장) ---------- */
  function readQ(box){ var id=box.getAttribute('data-q'), type=box.getAttribute('data-type');
    if(type==='one'){ var on=$('.pl-chip.on', box); return [id, on?on.getAttribute('data-v'):'']; }
    if(type==='many') return [id, $$('.pl-chip.on', box).map(function(b){ return b.getAttribute('data-v'); })];
    return [id, ($('input,textarea', box)||{}).value||'']; }
  function queue(box){ var r=readQ(box); pending[r[0]]=r[1]; IT.brief[r[0]]=r[1]; var st=$('#pl-brief-state'); if(st) st.textContent='저장하는 중…'; clearTimeout(saveTimer); saveTimer=setTimeout(flush, 900); }
  function flush(){
    clearTimeout(saveTimer); var send=pending; pending={}; if(!Object.keys(send).length) return Promise.resolve();
    return M.api('/planning', { method:'PUT', body:authBody({ answers:send }) }).then(function(r){
      IT=r.item; var bp=IT.brief_progress, st=$('#pl-brief-state'), bar=$('.pl-bar i'), now=$('.pl-now');
      if(st) st.textContent=(bp.pct>=100?'필수 질문을 모두 채웠습니다':'필수 '+bp.done+' / '+bp.total)+' · 저장됨';
      if(bar){ bar.style.width=bp.pct+'%'; bar.parentNode.setAttribute('aria-valuenow', bp.pct); }
      if(now) now.outerHTML=nowCard(IT);
      F.SECTIONS.forEach(function(s){ var em=$('.pl-bsec[data-sec="'+s.id+'"] summary em'), sum=$('.pl-bsec[data-sec="'+s.id+'"] summary span'); if(!sum) return;
        var need=s.q.filter(function(x){ return x.core&&!F.answered(IT.brief[x.id]); }).length, sp=F.sectionProgress(s, IT.brief), html=need?'<em>필수 '+need+'개 남음</em>':sp.done?'<em class="ok">'+sp.done+'개 답함</em>':'';
        if(em) em.remove(); sum.insertAdjacentHTML('beforeend', html); });
    }).catch(function(x){ Object.keys(send).forEach(function(k){ if(!(k in pending)) pending[k]=send[k]; }); var st=$('#pl-brief-state'); if(st) st.textContent='저장하지 못했습니다'; fail(x); });
  }
  // 화면을 떠날 때 아직 보내지 못한 답이 있으면 마저 보냅니다
  window.addEventListener('pagehide', function(){ var keys=Object.keys(pending); if(!keys.length) return; var send=pending; pending={};
    try{ fetch('/api/planning', { method:'PUT', keepalive:true, headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(authBody({ answers:send })) }); }catch(x){} });

  /* ---------- 동작 ---------- */
  function post(body, done){ return flush().then(function(){ return M.api('/planning', { method:'POST', body:authBody(body) }); }).then(function(r){ IT=r.item; draw(false); if(done) done(); }).catch(fail); }
  root.addEventListener('click', function(ev){
    var t=ev.target, b;
    if((b=t.closest('[data-go]'))){ go(b.getAttribute('data-go')); return; }
    if((b=t.closest('.pl-chip'))){ var box=b.closest('.pl-q'); if(b.closest('fieldset[disabled]')) return;
      if(box.getAttribute('data-type')==='one'){ var was=b.classList.contains('on'); $$('.pl-chip', box).forEach(function(x){ x.classList.remove('on'); x.setAttribute('aria-pressed','false'); }); if(!was){ b.classList.add('on'); b.setAttribute('aria-pressed','true'); } }
      else{ var on=b.classList.toggle('on'); b.setAttribute('aria-pressed', on); }
      queue(box); return; }
    if((b=t.closest('[data-next]'))){ var cur=b.closest('details'), id=b.getAttribute('data-next'), nx=id?$('.pl-bsec[data-sec="'+id+'"]'):null; cur.open=false; OPEN.brief=id; if(nx){ nx.open=true; nx.scrollIntoView({ block:'start', behavior:'smooth' }); } else $('#pl-brief').scrollIntoView({ block:'start', behavior:'smooth' }); return; }
    if((b=t.closest('[data-opt]'))){ OPEN.quote=b.getAttribute('data-opt'); var y=window.scrollY; draw(false); window.scrollTo(0, y); return; }
    if(t.closest('#pl-change')){ var f=$('#pl-change-form'); f.hidden=!f.hidden; if(!f.hidden) $('#pl-change-text').focus(); return; }
    if(t.closest('#pl-accept')){
      var opt=IT.quote?(IT.quote.options.filter(function(o){ return o.id===OPEN.quote; })[0]||IT.quote.options[0]):null;
      if(!window.confirm((opt?'‘'+opt.name+'’ 구성'+(opt.sum.total?'('+won(opt.sum.total)+')':'')+'으로':'이 제안대로')+' 진행하시겠습니까?\n담당자가 계약서와 예약금 안내를 보내 드립니다.')) return;
      post({ action:'accept', option:opt?opt.id:'' }, function(){ M.toast('진행을 정했습니다. 담당자가 곧 연락드립니다.'); window.scrollTo({ top:0, behavior:'smooth' }); }); return; }
  });
  root.addEventListener('input', function(ev){ var box=ev.target.closest('.pl-q'); if(box&&/^(text|long)$/.test(box.getAttribute('data-type'))) queue(box); });
  root.addEventListener('toggle', function(ev){ var d=ev.target; if(d.classList&&d.classList.contains('pl-bsec')&&d.open){ OPEN.brief=d.getAttribute('data-sec'); $$('.pl-bsec[open]', root).forEach(function(x){ if(x!==d) x.open=false; }); } }, true);
  root.addEventListener('change', function(ev){ var c=ev.target.closest('[data-task]'); if(!c) return; post({ action:'task', id:c.getAttribute('data-task'), done:c.checked }); });
  root.addEventListener('submit', function(ev){
    var f=ev.target; ev.preventDefault();
    if(f.id==='pl-change-form'){ var v=$('#pl-change-text').value.trim(); if(!v){ M.toast('바꾸고 싶은 점을 적어 주세요.'); return; } post({ action:'message', kind:'change', body:v }, function(){ M.toast('수정 요청을 보냈습니다. 담당자가 확인하고 연락드립니다.'); go('talk'); }); }
    if(f.id==='pl-talk-form'){ var w=$('#pl-talk-text').value.trim(); if(!w){ M.toast('내용을 적어 주세요.'); return; } post({ action:'message', body:w }, function(){ M.toast('담당자에게 전했습니다.'); go('talk'); }); }
  });

  if(/^PL-[A-Z0-9-]+$/.test(AUTH.ref) && AUTH.k) load(); else finder('');
})();
