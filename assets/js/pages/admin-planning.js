/* 관리자 · 행사 준비 요청 (2026-12-15) — 접수 → 상담·브리프 → 제안 → 계약 → 준비 → 완료
   목록(다음 할 일·기한) · 직접 등록 · 상세(진행 / 브리프 / 견적·제안 / 준비 일정 / 안내문 / 기록)
   서버: /api/hq/planning (functions/api/_planning_admin.js). 단계·질문·준비 일정·안내문은 assets/js/planning-flow.js 를 씁니다.
   화면 틀(section#view-hp-planning)은 admin-hostplat.js 가 만들고, 이 파일이 그 안을 채웁니다. */
(function(){
  'use strict';
  var X=window.MEGASPOT_ADMIN, M=window.MEGASPOT, F=window.MEGASPOT_PLANNING_FLOW; if(!X||!M||!F) return;
  var esc=X.esc, mount=document.getElementById('pla'); if(!mount) return;
  function $(s, r){ return (r||document).querySelector(s); }
  function $$(s, r){ return Array.prototype.slice.call((r||document).querySelectorAll(s)); }
  function H(path, opts){ return M.api('/hq'+path, opts||{}); }
  function won(n){ return n==null||n===''?'':Number(n).toLocaleString('ko-KR')+'원'; }
  function kst(s){ var d=new Date(String(s||'').replace(' ','T')+'Z'); return isNaN(d)?String(s||''):new Date(d.getTime()+9*3600e3).toISOString().slice(5,16).replace('-','/').replace('T',' '); }
  function md(iso){ return iso?iso.slice(5,7).replace(/^0/,'')+'/'+iso.slice(8,10).replace(/^0/,''):''; }
  function nl(t){ return esc(t||'').replace(/\n/g,'<br>'); }
  function oops(e){ if(X.guard(e)) return; M.toast((e&&e.message)||'처리하지 못했습니다.'); }
  function opts(pairs, sel, blank){ return (blank!=null?'<option value="">'+esc(blank)+'</option>':'')+pairs.map(function(p){ return '<option value="'+esc(p[0])+'"'+(String(p[0])===String(sel||'')?' selected':'')+'>'+esc(p[1])+'</option>'; }).join(''); }
  function pairs(o){ return Object.keys(o||{}).map(function(k){ return [k, o[k]]; }); }
  function tel(p){ return p?'<a href="tel:'+esc(String(p).replace(/[^0-9+]/g,''))+'">'+esc(p)+'</a>':''; }
  var ST={ 'new':'st-new', planning:'st-quote', proposed:'st-check', won:'st-ok', preparing:'st-ok', done:'st-done', closed:'st-done' };
  function st(s, label){ return '<span class="st '+(ST[s]||'')+'">'+esc(label||s)+'</span>'; }

  var PL={ f:'open', items:[], meta:{}, cur:null, tab:'flow', detail:null };

  /* ---------- 화면 틀 ---------- */
  mount.innerHTML='<div class="row between pla-top"><div class="pf-filter" id="pla-filter" role="group" aria-label="단계"></div><button class="btn btn-primary btn-sm" type="button" id="pla-new">+ 직접 등록</button></div>'
    +'<p class="small muted pla-tip">카카오톡·전화로 들어온 요청도 ‘직접 등록’으로 올리면 같은 순서로 진행합니다. 줄마다 지금 해야 할 일과 기한이 표시되고, 기한이 지난 건이 위로 올라옵니다.</p><div id="pla-list" class="adm-list"></div>';
  var dr=document.createElement('div'); dr.className='adm-drawer'; dr.id='pla-drawer'; dr.hidden=true;
  dr.innerHTML='<div class="adm-drawer-bg" data-close></div><div class="adm-drawer-panel pla-panel" role="dialog" aria-modal="true" aria-labelledby="pla-d-title"><div class="adm-drawer-head"><h2 id="pla-d-title"></h2><button class="btn btn-light btn-sm" type="button" data-close>닫기 ✕</button></div><div class="adm-drawer-body" id="pla-d-body"></div></div>';
  document.body.appendChild(dr);
  dr.addEventListener('click', function(e){ if(e.target.closest('[data-close]')){ X.closeDrawer(dr, true); load(); } });
  function drawer(title, html){ $('#pla-d-title').textContent=title; var b=$('#pla-d-body'); b.innerHTML=html; if(dr.hidden) X.openDrawer('#pla-drawer'); return b; }

  /* ---------- 목록 ---------- */
  function load(){
    var box=$('#pla-list');
    H('/planning'+(PL.f==='all'?'':'?status='+encodeURIComponent(PL.f))).then(function(r){
      PL.items=r.items||[]; PL.meta=r; var c=r.counts||{}, today=r.today;
      var open=F.OPEN.reduce(function(s,k){ return s+(c[k]||0); },0);
      $('#pla-filter').innerHTML=[['open','진행 중',open]].concat(F.STAGES.map(function(s){ return [s.id, F.STATUS[s.id], c[s.id]]; }), [['closed','종료',c.closed],['all','전체',0]]).map(function(x){
        return '<button type="button" class="chip'+(PL.f===x[0]?' on':'')+'" data-f="'+esc(x[0])+'">'+esc(x[1])+(x[2]?' <span class="n">'+x[2]+'</span>':'')+'</button>'; }).join('');
      var rows=PL.items.map(function(p){ return { p:p, n:F.teamNext(p, today) }; });
      rows.sort(function(a,b){ var x=a.n.due||'9999', y=b.n.due||'9999'; return x<y?-1:x>y?1:0; });
      box.innerHTML=rows.length?rows.map(function(o){ var p=o.p, n=o.n, late=n.due&&n.due<today, dday=p.date?F.dayDiff(p.date, today):null;
        return '<div class="adm-row hp-row pla-row" data-pla="'+esc(p.ref)+'" tabindex="0"><div class="r1">'+st(p.status, p.status_label)+'<b>'+esc(p.name)+'</b><span class="small muted">'+esc([p.org, p.phone].filter(Boolean).join(' · '))+'</span>'+(p.unread?'<span class="pla-badge">새 글 '+p.unread+'</span>':'')+'</div>'
          +'<div class="r2">'+esc([p.date?X.kd(p.date)+(dday!=null&&dday>=0?' (D-'+dday+')':''):p.date_note||'날짜 협의', p.people?p.people+'명':'', p.budget_pp?'1인 '+won(p.budget_pp):'', p.purpose_label].filter(Boolean).join(' · '))+'</div>'
          +'<div class="pla-next '+(late||n.tone==='hot'?'hot':n.tone)+'"><b>'+esc(n.label)+'</b>'+(n.due?'<span>'+(late?'기한 지남 · ':'')+esc(md(n.due))+'까지</span>':'')+'</div>'
          +'<div class="r3"><span>'+esc([p.channel_label, '브리프 '+p.brief_progress.pct+'%', p.work.owner?'담당 '+p.work.owner:''].filter(Boolean).join(' · '))+'</span><span>'+esc(p.ref)+' · '+esc(p.created_kst)+'</span></div></div>'; }).join('')
        :X.emptyMsg(PL.f==='open'?'진행 중인 행사 준비 요청이 없습니다.':'해당하는 요청이 없습니다.');
    }).catch(X.fail(box));
  }
  $('#pla-filter').addEventListener('click', function(e){ var c=e.target.closest('[data-f]'); if(c){ PL.f=c.getAttribute('data-f'); load(); } });
  $('#pla-list').addEventListener('click', function(e){ if(e.target.closest('a,button')) return; var r=e.target.closest('[data-pla]'); if(r) open(r.getAttribute('data-pla')); });
  $('#pla-list').addEventListener('keydown', function(e){ if(e.key!=='Enter') return; var r=e.target.closest('[data-pla]'); if(r&&e.target===r) open(r.getAttribute('data-pla')); });

  /* ---------- 직접 등록 ---------- */
  function needChecks(sel){ return pairs(PL.meta.needs).map(function(n){ return '<label class="pla-check"><input type="checkbox" name="needs" value="'+esc(n[0])+'"'+((sel||[]).indexOf(n[0])>=0?' checked':'')+'><span>'+esc(n[1])+'</span></label>'; }).join(''); }
  $('#pla-new').addEventListener('click', function(){
    var b=drawer('행사 준비 요청 직접 등록', '<form class="form" id="pla-new-form"><p class="small muted">카카오톡·전화·문자로 받은 내용을 아는 만큼만 넣으세요. 이름과 연락처만 있어도 등록됩니다. 등록하면 고객에게 보낼 현황 주소와 첫 안내문이 만들어집니다.</p>'
      +'<div class="field-row"><div class="f"><label>받은 경로</label><select class="select" name="channel">'+opts(F.CHANNELS.filter(function(c){ return c[0]!=='web'; }), 'kakao')+'</select></div><div class="f"><label>담당자</label><input class="input" name="owner" maxlength="20" placeholder="예: 줄리"></div></div>'
      +'<div class="field-row"><div class="f"><label>이름 *</label><input class="input" name="name" required maxlength="40"></div><div class="f"><label>휴대폰 *</label><input class="input" name="phone" required inputmode="tel" placeholder="010-0000-0000"></div></div>'
      +'<div class="field-row"><div class="f"><label>회사·단체</label><input class="input" name="org" maxlength="60"></div><div class="f"><label>이메일</label><input class="input" name="email" type="email"></div></div>'
      +'<div class="field-row"><div class="f"><label>행사 날짜</label><input class="input" name="date" type="date"></div><div class="f"><label>날짜 메모</label><input class="input" name="date_note" maxlength="80" placeholder="예: 1월 셋째 주 금요일 저녁"></div></div>'
      +'<div class="field-row"><div class="f"><label>예상 인원</label><input class="input" name="people" type="number" min="1" inputmode="numeric"></div><div class="f"><label>1인 예산 (원)</label><input class="input" name="budget_pp" type="number" min="0" step="1000" inputmode="numeric"></div></div>'
      +'<div class="field-row"><div class="f"><label>행사 종류</label><select class="select" name="purpose">'+opts(pairs(PL.meta.purposes), '', '미정')+'</select></div><div class="f"><label>공간</label><select class="select" name="space">'+opts([['megaspot-gundae','메가스팟 건대 1호점'],['megaspot-gundae-2','메가스팟 건대 2호점']], '', '미정·다른 곳')+'</select></div></div>'
      +'<div class="f"><label>맡길 항목</label><div class="pla-checks">'+needChecks(['space'])+'</div></div>'
      +'<div class="f"><label>문의 내용 (받은 글을 그대로 붙여 넣어도 됩니다)</label><textarea class="textarea" name="message" rows="5" maxlength="2000"></textarea></div>'
      +'<div class="f"><label>운영 메모 (고객에게 보이지 않음)</label><textarea class="textarea" name="memo" rows="2" maxlength="2000"></textarea></div>'
      +'<div class="row" style="gap:6px"><button class="btn btn-primary" type="submit">등록</button></div></form>');
    b.onsubmit=function(e){ e.preventDefault(); var f=e.target, v=function(n){ return f.elements[n].value.trim(); };
      H('/planning', { method:'POST', body:{ channel:v('channel'), owner:v('owner'), name:v('name'), phone:v('phone'), org:v('org'), email:v('email'), date:v('date'), date_note:v('date_note'), people:v('people'), budget_pp:v('budget_pp'), purpose:v('purpose'), space:v('space'),
        needs:$$('input[name=needs]:checked', f).map(function(i){ return i.value; }), message:v('message'), memo:v('memo') } }).then(function(r){ M.toast('등록했습니다. 첫 안내문을 보내 주세요.'); PL.tab='msg'; show(r); load(); }).catch(oops); };
  });

  /* ---------- 상세 ---------- */
  function open(ref){ PL.tab='flow'; H('/planning/'+encodeURIComponent(ref)).then(show).catch(oops); }
  function reload(){ return H('/planning/'+encodeURIComponent(PL.cur.ref)+'?read=0').then(show).catch(oops); }
  function patch(body, msg){ return H('/planning/'+encodeURIComponent(PL.cur.ref), { method:'PATCH', body:body }).then(function(r){ if(msg) M.toast(msg); show(r); return r; }); }
  var TABS=[['flow','진행'],['brief','브리프'],['quote','견적·제안'],['tasks','준비 일정'],['msg','안내문'],['log','기록']];
  function show(r){
    PL.detail=r; PL.cur=r.item; var p=r.item, n=F.teamNext(p, p.today), late=n.due&&n.due<p.today;
    var b=drawer(p.name+' · '+p.ref, '<div class="pla-headline">'+st(p.status, p.status_label)+'<div class="pla-next '+(late||n.tone==='hot'?'hot':n.tone)+'"><b>'+esc(n.label)+'</b>'+(n.due?'<span>'+(late?'기한 지남 · ':'')+esc(md(n.due))+'까지</span>':'')+'</div></div>'
      +'<ol class="pla-steps">'+F.STAGES.map(function(s,i){ return '<li class="'+(i<p.stage?'past':i===p.stage?'now':'')+'">'+esc(s.label)+'</li>'; }).join('')+'</ol>'
      +'<div class="pla-tabs" role="tablist">'+TABS.map(function(t){ var badge=t[0]==='brief'?p.brief_progress.pct+'%':t[0]==='log'&&p.messages.length?String(p.messages.length):t[0]==='quote'&&p.quote&&p.quote.options.length?String(p.quote.options.length):'';
        return '<button type="button" role="tab" aria-selected="'+(PL.tab===t[0])+'" class="'+(PL.tab===t[0]?'on':'')+'" data-tab="'+t[0]+'">'+t[1]+(badge?' <i>'+badge+'</i>':'')+'</button>'; }).join('')+'</div><div id="pla-pane"></div>');
    pane();
    b.onclick=click; b.onsubmit=submit; b.onchange=change; b.oninput=input;
  }
  function pane(){ var el=$('#pla-pane'), p=PL.cur; el.innerHTML=({ flow:flowPane, brief:briefPane, quote:quotePane, tasks:tasksPane, msg:msgPane, log:logPane })[PL.tab](p); if(PL.tab==='quote') recalc(); }

  /* 진행 */
  function flowPane(p){
    var w=p.work, doc=p.customer_url?p.customer_url.replace('/planning/status/?ref=','/docs/?type=plan&pl='):'';
    return '<form class="form" id="pla-flow"><div class="kv hp-kv">'+[['신청자', esc(p.name)+(p.org?' · '+esc(p.org):'')],['연락처', tel(p.phone)+(p.email?' · <a href="mailto:'+esc(p.email)+'">'+esc(p.email)+'</a>':'')+' <span class="small muted">'+({ phone:'전화 선호', kakao:'카카오톡·문자 선호', email:'이메일 선호' }[p.contact_pref]||'')+'</span>'],
        ['받은 경로', esc(p.channel_label)+(p.source==='admin'?' <span class="small muted">직접 등록</span>':'')],['행사', esc(p.purpose_label||'미정')],['날짜', esc([p.date?X.kd(p.date):'', p.date_note, p.hours, p.start_time].filter(Boolean).join(' · ')||'협의')],
        ['인원·예산', esc([p.people?p.people+'명':'', p.budget_pp?'1인 '+won(p.budget_pp):'예산 협의', p.budget_total?'전체 '+won(p.budget_total):''].filter(Boolean).join(' · '))],['장소', esc(p.event_location||p.region_label)],
        ['맡긴 항목', p.needs.length?'<b>'+esc(p.needs.join(' · '))+'</b>':'상담 후 정함'],['식사·칵테일', esc([p.meal_time?'식사 '+p.meal_time:'', p.cocktail_time?'칵테일 '+p.cocktail_time:''].filter(Boolean).join(' · '))],['요청 내용', nl(p.message)]]
        .filter(function(r){ return r[1]; }).map(function(r){ return '<span>'+esc(r[0])+'</span><div>'+r[1]+'</div>'; }).join('')+'</div>'
      +'<div class="field-row mt-2"><div class="f"><label>진행 상태</label><select class="select" name="status">'+opts(pairs(PL.meta.statuses||F.STATUS), p.status)+'</select></div><div class="f"><label>담당자</label><input class="input" name="owner" maxlength="20" value="'+esc(w.owner)+'"></div></div>'
      +'<div class="pla-checks"><label class="pla-check"><input type="checkbox" name="contacted"'+(w.contacted_at?' checked':'')+'><span>첫 연락함'+(w.contacted_at?' <small>'+esc(kst(w.contacted_at))+'</small>':'')+'</span></label>'
      +'<label class="pla-check"><input type="checkbox" name="consulted"'+(w.consulted_at?' checked':'')+'><span>상담함'+(w.consulted_at?' <small>'+esc(kst(w.consulted_at))+'</small>':'')+'</span></label></div>'
      +'<div class="f"><label>상담 메모 (통화에서 들은 내용 · 고객에게 보이지 않음)</label><textarea class="textarea" name="consult_note" rows="4" maxlength="2000" placeholder="결정권자, 예산 상한, 꼭 원하는 것, 걱정하는 것, 다음 통화 약속">'+esc(w.consult_note)+'</textarea></div>'
      +'<div class="f"><label>운영 메모</label><textarea class="textarea" name="memo" rows="2" maxlength="2000">'+esc(p.memo)+'</textarea></div>'
      +'<details class="pla-fold"><summary>기본 정보 고치기 (날짜·인원·예산·맡긴 항목)</summary>'
      +'<div class="field-row"><div class="f"><label>이름</label><input class="input" name="b_name" maxlength="40" value="'+esc(p.name)+'"></div><div class="f"><label>휴대폰</label><input class="input" name="b_phone" value="'+esc(p.phone)+'"></div></div>'
      +'<div class="field-row"><div class="f"><label>회사·단체</label><input class="input" name="b_org" maxlength="60" value="'+esc(p.org)+'"></div><div class="f"><label>이메일</label><input class="input" name="b_email" type="email" value="'+esc(p.email)+'"></div></div>'
      +'<div class="field-row"><div class="f"><label>행사 날짜</label><input class="input" name="b_date" type="date" value="'+esc(p.date)+'"></div><div class="f"><label>날짜 메모</label><input class="input" name="b_date_note" maxlength="80" value="'+esc(p.date_note)+'"></div></div>'
      +'<div class="field-row"><div class="f"><label>인원</label><input class="input" name="b_people" type="number" min="1" value="'+(p.people||'')+'"></div><div class="f"><label>1인 예산 (원)</label><input class="input" name="b_budget" type="number" min="0" step="1000" value="'+(p.budget_pp||'')+'"></div></div>'
      +'<div class="f"><label>행사 종류</label><select class="select" name="b_purpose">'+opts(pairs(PL.meta.purposes), p.purpose, '미정')+'</select></div>'
      +'<div class="f"><label>맡긴 항목</label><div class="pla-checks">'+needChecks(p.need_ids)+'</div></div></details>'
      +'<div class="row pla-acts"><button class="btn btn-primary btn-sm" type="submit">저장</button>'+(p.customer_url?'<button class="btn btn-light btn-sm" type="button" data-copy="'+esc(p.customer_url)+'">고객 현황 주소 복사</button><a class="btn btn-light btn-sm" href="'+esc(p.customer_url)+'" target="_blank" rel="noopener">고객 화면 ↗</a><a class="btn btn-light btn-sm" href="'+esc(doc)+'" target="_blank" rel="noopener">행사기획서 ↗</a>':'')+'</div>'
      +(p.status==='closed'?'<p class="tiny muted mt-2">시험으로 넣은 요청이라면 지울 수 있습니다. <button class="btn btn-light btn-sm" type="button" id="pla-del">이 요청 삭제</button></p>':'')+'</form>';
  }
  /* 브리프 */
  function briefPane(p){
    var bp=p.brief_progress, a=p.brief||{};
    return '<div class="pla-brief-head"><b>필수 질문 '+bp.done+' / '+bp.total+'</b><span class="small muted">전체 '+bp.answered+' / '+bp.all+(p.brief_updated_at?' · '+esc(kst(p.brief_updated_at))+' 고침':'')+'</span></div><div class="pla-bar"><i style="width:'+bp.pct+'%"></i></div>'
      +(bp.missing.length?'<div class="pla-miss"><b>아직 답하지 않은 필수 질문</b><ul>'+bp.missing.map(function(m){ return '<li>'+esc(m.section)+' — '+esc(m.label)+'</li>'; }).join('')+'</ul><button class="btn btn-light btn-sm" type="button" data-tpl="brief">보완 요청 안내문 보기</button></div>':'<p class="pf-msg ok">필수 질문을 모두 채웠습니다. 견적·제안으로 넘어가세요.</p>')
      +F.SECTIONS.map(function(s){ var rows=s.q.filter(function(q){ return F.answered(a[q.id]); });
        return '<div class="pla-bsec"><h3>'+esc(s.label)+' <small>'+rows.length+' / '+s.q.length+'</small></h3>'+(rows.length?'<dl>'+rows.map(function(q){ return '<dt>'+esc(q.label)+'</dt><dd>'+nl(F.answerText(a[q.id]))+'</dd>'; }).join('')+'</dl>':'<p class="small muted">아직 답이 없습니다.</p>')+'</div>'; }).join('')
      +'<p class="tiny muted mt-2">브리프는 고객이 현황 화면에서 직접 채웁니다. 통화로 들은 내용은 ‘진행’의 상담 메모에 적어 두세요.</p>';
  }
  /* 견적·제안 */
  function lineRow(l){
    return '<tr><td><select class="select" data-l="cat">'+opts(F.QUOTE_CATS, l.cat)+'</select></td><td><input class="input" data-l="label" maxlength="80" value="'+esc(l.label)+'" placeholder="항목"><input class="input pla-lnote" data-l="note" maxlength="200" value="'+esc(l.note||'')+'" placeholder="설명 (선택)"></td>'
      +'<td><input class="input" data-l="qty" type="number" min="0" step="any" inputmode="decimal" value="'+esc(l.qty==null?1:l.qty)+'"></td><td><input class="input" data-l="unit" maxlength="10" value="'+esc(l.unit||'')+'"></td>'
      +'<td><input class="input" data-l="price" type="number" step="1000" inputmode="numeric" value="'+(l.price==null?'':l.price)+'" placeholder="단가"></td><td class="amt"></td><td><button class="btn btn-light btn-sm" type="button" data-del-line aria-label="줄 지우기">✕</button></td></tr>';
  }
  function optBox(o, i){
    return '<div class="pla-opt" data-opt="'+i+'"><div class="row between"><input class="input pla-optname" data-o="name" maxlength="40" value="'+esc(o.name||'')+'" placeholder="안 이름 (예: 기본안)">'+(i?'<button class="btn btn-light btn-sm" type="button" data-del-opt>이 안 지우기</button>':'')+'</div>'
      +'<div class="pla-tablewrap"><table class="pla-lines"><thead><tr><th>구분</th><th>항목</th><th>수량</th><th>단위</th><th>단가(원)</th><th>금액</th><th></th></tr></thead><tbody>'+(o.lines||[]).map(lineRow).join('')+'</tbody></table></div>'
      +'<div class="row" style="gap:6px;margin-top:8px"><button class="btn btn-light btn-sm" type="button" data-add-line>+ 줄 추가</button><button class="btn btn-light btn-sm" type="button" data-draft>맡긴 항목으로 줄 채우기</button></div>'
      +'<div class="f mt-1"><label>이 안에 대한 설명 (포함 내용·주의할 점)</label><textarea class="textarea" data-o="note" rows="2" maxlength="600">'+esc(o.note||'')+'</textarea></div><dl class="pla-sum"></dl></div>';
  }
  function quotePane(p){
    var q=p.quote||{ options:[], vat:'excluded', valid_until:'', deposit_pct:30, terms:'' }, pr=p.proposal_raw||{};
    var options=q.options.length?q.options:[{ name:'기본안', lines:F.draftLines(p.need_ids, p.people), note:'' }];
    var sent=pr.sent_at, canMail=PL.detail.mail_ready&&p.email;
    return '<form class="form" id="pla-quote">'
      +'<p class="small muted">항목별로 수량과 단가를 넣으면 합계·부가세·1인당 금액이 계산됩니다. 금액은 기존 계산기 값을 옮겨 적으세요: <a href="/admin/#quote" target="_blank" rel="noopener">대관 견적 계산</a> · <a href="/catering/#calc" target="_blank" rel="noopener">출장뷔페</a> · <a href="/reception/#reception-calc" target="_blank" rel="noopener">케이터링</a> · <a href="/cocktail/#cocktail-calc" target="_blank" rel="noopener">칵테일</a> · <a href="/admin/#talent" target="_blank" rel="noopener">MC·강사</a></p>'
      +'<div id="pla-opts">'+options.map(optBox).join('')+'</div>'
      +'<div class="row" style="gap:6px"><button class="btn btn-light btn-sm" type="button" id="pla-add-opt"'+(options.length>=3?' hidden':'')+'>+ 다른 안 추가 (최대 3개)</button></div>'
      +'<div class="field-row mt-2"><div class="f"><label>단가 기준</label><select class="select" name="vat">'+opts([['excluded','부가세 별도로 적음'],['included','부가세 포함으로 적음']], q.vat)+'</select></div>'
      +'<div class="f"><label>견적 유효기간</label><input class="input" name="valid_until" type="date" value="'+esc(q.valid_until||F.addDays(p.today, 7))+'"></div><div class="f"><label>예약금 (%)</label><input class="input" name="deposit_pct" type="number" min="0" max="100" value="'+esc(q.deposit_pct==null?30:q.deposit_pct)+'"></div></div>'
      +'<div class="f"><label>제안 요약 (고객 화면 맨 위에 보이는 글)</label><textarea class="textarea" name="summary" rows="4" maxlength="3000" placeholder="예: 메가스팟 건대 2호 1일 대관에 출장뷔페 150명, 사회자 1명, 현수막 1장을 묶었습니다. 식사는 18:30 시작 기준입니다.">'+esc(pr.summary||'')+'</textarea></div>'
      +'<div class="f"><label>결제·환불 조건 (선택)</label><textarea class="textarea" name="terms" rows="2" maxlength="1000" placeholder="예: 예약금 30% 결제 시 확정, 잔금은 행사 3일 전까지. 취소·환불은 공간별 환불 규정을 따릅니다.">'+esc(q.terms||'')+'</textarea></div>'
      +'<div class="f"><label>자세한 자료 링크 (https://, 선택)</label><input class="input" name="link" type="url" value="'+esc(pr.link||'')+'"></div>'
      +(sent?'<p class="pf-msg ok">'+esc(kst(sent))+'에 제안을 보냈습니다.'+(p.accepted?' 고객이 '+(p.accepted.name?'‘'+esc(p.accepted.name)+'’으로 ':'')+'진행을 정했습니다.':'')+' 내용을 고쳐 다시 보내면 고객 화면도 바뀝니다.</p>':'<p class="small muted">‘저장’은 초안으로만 남고 고객에게 보이지 않습니다. ‘제안 보내기’를 눌러야 고객 현황 화면에 열리고 상태가 ‘제안 발송’으로 바뀝니다.</p>')
      +(canMail?'<label class="pla-check"><input type="checkbox" name="notify" checked><span>제안을 보낼 때 고객 이메일('+esc(p.email)+')로도 알리기</span></label>':'')
      +'<div class="row pla-acts"><button class="btn btn-light btn-sm" type="submit" data-act="save">저장 (초안)</button><button class="btn btn-primary btn-sm" type="submit" data-act="send">'+(sent?'고쳐서 다시 보내기':'제안 보내기')+'</button></div>'
      +'<p class="tiny muted">보낸 뒤에는 ‘안내문’의 ‘제안 발송’ 글을 복사해 카카오톡·문자로 주소를 함께 보내 주세요.</p></form>';
  }
  function readQuote(){
    var f=$('#pla-quote'); if(!f) return null;
    return { vat:f.elements.vat.value, valid_until:f.elements.valid_until.value, deposit_pct:f.elements.deposit_pct.value, terms:f.elements.terms.value,
      options:$$('.pla-opt', f).map(function(box){ return { name:$('[data-o=name]', box).value, note:$('[data-o=note]', box).value,
        lines:$$('tbody tr', box).map(function(tr){ var g=function(k){ return $('[data-l='+k+']', tr).value; }; return { cat:g('cat'), label:g('label'), note:g('note'), qty:g('qty'), unit:g('unit'), price:g('price') }; }) }; }) };
  }
  function recalc(){
    var f=$('#pla-quote'); if(!f) return; var p=PL.cur, vat=f.elements.vat.value;
    $$('.pla-opt', f).forEach(function(box){
      var lines=$$('tbody tr', box).map(function(tr){ var l={ qty:$('[data-l=qty]', tr).value, price:$('[data-l=price]', tr).value }; $('.amt', tr).textContent=l.price===''?'':won(F.lineAmount(l)); return l; });
      var s=F.quoteSum({ lines:lines }, vat), gap=p.budget_total?p.budget_total-s.total:null;
      $('.pla-sum', box).innerHTML=(s.included?'':'<dt>공급가액</dt><dd>'+won(s.lines)+'</dd><dt>부가세</dt><dd>'+won(s.vat)+'</dd>')+'<dt class="tot">합계 (부가세 포함)</dt><dd class="tot">'+won(s.total)+'</dd>'
        +(p.people?'<dt>1인당</dt><dd>약 '+won(Math.round(s.total/p.people))+'</dd>':'')
        +(gap!=null?'<dt>고객 예산 대비</dt><dd class="'+(gap<0?'over':'under')+'">'+(gap<0?won(-gap)+' 넘음':won(gap)+' 남음')+' <small>예산 '+won(p.budget_total)+'</small></dd>':'');
    });
  }
  /* 준비 일정 */
  function tasksPane(p){
    function row(t){ return '<li class="'+(t.done?'done':t.late?'late':'')+'"><label><input type="checkbox" data-task="'+esc(t.id)+'"'+(t.done?' checked':'')+'><span><b>'+esc(t.label)+'</b><small>'+(t.who==='customer'?'고객':'메가스팟')+(t.detail?' · '+esc(t.detail):'')+'</small></span></label><time>'+esc(t.done?'완료 '+md(t.done):t.due?t.when+' · '+md(t.due):t.when)+'</time></li>'; }
    return (['won','preparing','done'].indexOf(p.status)<0?'<p class="pf-msg warn">고객에게는 ‘진행 확정’부터 이 일정이 보입니다. 지금은 미리 보는 화면입니다.</p>':'')
      +(p.date?'':'<p class="pf-msg warn">행사 날짜가 없어 기한을 계산하지 못했습니다. ‘진행 › 기본 정보 고치기’에서 날짜를 넣어 주세요.</p>')
      +'<ul class="pla-tasks">'+p.tasks.map(row).join('')+'</ul><p class="tiny muted mt-1">체크하면 바로 저장되고 고객 현황 화면에도 반영됩니다. 고객이 직접 체크한 항목도 여기에 표시됩니다. 맡긴 항목에 따라 필요한 일만 나옵니다.</p>';
  }
  /* 안내문 */
  function msgPane(p){
    var list=PL.detail.templates||[], cur=list.filter(function(t){ return t.stage===p.status; }), rest=list.filter(function(t){ return t.stage!==p.status; });
    function card(t, on){ var sms='sms:'+String(p.phone).replace(/[^0-9+]/g,'')+'?&body='+encodeURIComponent(t.text);
      return '<details class="pla-tpl"'+(on?' open':'')+' data-tpl-id="'+esc(t.id)+'"><summary>'+esc(t.label)+'</summary><textarea class="textarea" rows="9">'+esc(t.text)+'</textarea><div class="row" style="gap:6px;margin-top:6px"><button class="btn btn-primary btn-sm" type="button" data-copy-tpl>복사</button><a class="btn btn-light btn-sm" data-sms href="'+esc(sms)+'">문자 앱으로 보내기</a><a class="btn btn-light btn-sm" href="https://business.kakao.com/" target="_blank" rel="noopener">카카오톡 채널 ↗</a></div></details>'; }
    return '<p class="small muted">단계에 맞는 글이 고객 이름·날짜·현황 주소와 함께 채워져 있습니다. 고쳐서 복사한 뒤 카카오톡이나 문자로 보내세요. 여기서 자동으로 보내지는 않습니다.</p>'
      +(cur.length?'<h3 class="pla-h">지금 단계</h3>'+cur.map(function(t,i){ return card(t, PL.tplOpen?PL.tplOpen===t.id:i===0); }).join(''):'')
      +'<h3 class="pla-h">다른 단계</h3>'+rest.map(function(t){ return card(t, PL.tplOpen===t.id); }).join('');
  }
  /* 기록 */
  function logPane(p){
    var KIND={ change:'수정 요청', accept:'진행 결정' }, NAME={ 'planning.created':'접수', 'planning.brief':'브리프 저장', 'planning.updated':'관리자 저장', 'planning.accepted':'고객 진행 결정', 'planning.message':'고객 글', 'planning.task':'고객 할 일 체크', 'planning.mail':'메일 발송' };
    return '<h3 class="pla-h">고객과 주고받은 글</h3>'+(p.messages.length?'<ul class="pla-msgs">'+p.messages.map(function(m){ return '<li class="'+(m.who==='team'?'team':'cust')+'"><p>'+(KIND[m.kind]?'<em>'+KIND[m.kind]+'</em>':'')+nl(m.body)+'</p><time>'+(m.who==='team'?'메가스팟':'고객')+' · '+esc(kst(m.at))+'</time></li>'; }).join('')+'</ul>':'<p class="small muted">아직 주고받은 글이 없습니다.</p>')
      +'<form class="form" id="pla-reply"><div class="f"><label>답글 (고객 현황 화면의 ‘담당자에게 남기기’에 표시됩니다)</label><textarea class="textarea" name="reply" rows="3" maxlength="1500"></textarea></div><div class="row"><button class="btn btn-primary btn-sm" type="submit">답글 남기기</button></div></form>'
      +'<h3 class="pla-h">변경 기록</h3><ul class="pla-log">'+(PL.detail.log||[]).map(function(l){ var d=l.detail||{}; return '<li><time>'+esc(kst(l.at))+'</time><span>'+esc(NAME[l.kind]||l.kind)+(d.status?' · '+esc(F.STATUS[d.status]||d.status):'')+(d.sent?' · 제안 보냄':'')+(d.pct!=null?' · 필수 '+d.pct+'%':'')+(d.kind?' · '+esc(d.kind)+(d.ok===false?' 실패':''):'')+'</span></li>'; }).join('')+'</ul>';
  }

  /* ---------- 동작 ---------- */
  function click(e){
    var t=e.target, b;
    if((b=t.closest('[data-tab]'))){ PL.tab=b.getAttribute('data-tab'); PL.tplOpen=''; $$('.pla-tabs button').forEach(function(x){ var on=x===b; x.classList.toggle('on', on); x.setAttribute('aria-selected', on); }); pane(); return; }
    if((b=t.closest('[data-copy]'))){ M.copy(b.getAttribute('data-copy')).then(function(ok){ M.toast(ok?'주소를 복사했습니다.':'복사하지 못했습니다.'); }); return; }
    if((b=t.closest('[data-tpl]'))){ PL.tab='msg'; PL.tplOpen=b.getAttribute('data-tpl'); $$('.pla-tabs button').forEach(function(x){ var on=x.getAttribute('data-tab')==='msg'; x.classList.toggle('on', on); x.setAttribute('aria-selected', on); }); pane(); return; }
    if((b=t.closest('[data-copy-tpl]'))){ var ta=$('textarea', b.closest('.pla-tpl')); M.copy(ta.value).then(function(ok){ M.toast(ok?'안내문을 복사했습니다.':'복사하지 못했습니다.'); }); return; }
    if((b=t.closest('[data-sms]'))){ var tx=$('textarea', b.closest('.pla-tpl')); b.href='sms:'+String(PL.cur.phone).replace(/[^0-9+]/g,'')+'?&body='+encodeURIComponent(tx.value); return; }
    if((b=t.closest('[data-add-line]'))){ $('tbody', b.closest('.pla-opt')).insertAdjacentHTML('beforeend', lineRow({ cat:'etc', label:'', qty:1, unit:'식', price:null })); return; }
    if((b=t.closest('[data-del-line]'))){ b.closest('tr').remove(); recalc(); return; }
    if((b=t.closest('[data-draft]'))){ var tb=$('tbody', b.closest('.pla-opt')), rows=F.draftLines(PL.cur.need_ids, PL.cur.people); if(!rows.length){ M.toast('맡긴 항목이 없습니다. ‘진행’에서 먼저 골라 주세요.'); return; } tb.insertAdjacentHTML('beforeend', rows.map(lineRow).join('')); recalc(); return; }
    if((b=t.closest('[data-del-opt]'))){ b.closest('.pla-opt').remove(); $('#pla-add-opt').hidden=false; return; }
    if(t.closest('#pla-add-opt')){ var box=$('#pla-opts'), n=$$('.pla-opt', box).length; if(n>=3) return;
      var first=readQuote().options[0]||{ lines:[] }; box.insertAdjacentHTML('beforeend', optBox({ name:n===1?'다른 안':'다른 안 2', lines:first.lines.map(function(l){ return { cat:l.cat, label:l.label, note:l.note, qty:l.qty, unit:l.unit, price:l.price===''?null:l.price }; }), note:'' }, n)); if(n+1>=3) $('#pla-add-opt').hidden=true; recalc(); return; }
    if(t.closest('#pla-del')){ if(!window.confirm(PL.cur.name+' · '+PL.cur.ref+' 요청과 주고받은 글을 모두 지웁니다. 되돌릴 수 없습니다. 삭제할까요?')) return;
      H('/planning/'+encodeURIComponent(PL.cur.ref), { method:'DELETE' }).then(function(){ M.toast('삭제했습니다.'); X.closeDrawer(dr, true); load(); }).catch(oops); return; }
    if((b=t.closest('[data-act]'))) PL.act=b.getAttribute('data-act');
  }
  function input(e){ if(e.target.closest('#pla-quote')&&e.target.matches('[data-l=qty],[data-l=price]')) recalc(); }
  function change(e){
    var c=e.target.closest('[data-task]');
    if(c){ var tasks={}; tasks[c.getAttribute('data-task')]=c.checked; patch({ work:{ tasks:tasks } }).catch(oops); return; }
    if(e.target.name==='vat') recalc();
  }
  function submit(e){
    e.preventDefault(); var f=e.target, p=PL.cur;
    if(f.id==='pla-flow'){ var v=function(n){ return f.elements[n].value; };
      patch({ status:v('status'), memo:v('memo'), work:{ owner:v('owner'), consult_note:v('consult_note'), contacted:f.elements.contacted.checked, consulted:f.elements.consulted.checked },
        basics:{ name:v('b_name'), phone:v('b_phone'), org:v('b_org'), email:v('b_email'), date:v('b_date'), date_note:v('b_date_note'), people:v('b_people'), budget_pp:v('b_budget'), purpose:v('b_purpose'), needs:$$('input[name=needs]:checked', f).map(function(i){ return i.value; }) } }, '저장했습니다.').catch(oops); }
    else if(f.id==='pla-quote'){ var send=PL.act==='send', q=readQuote(); PL.act='';
      if(send&&!window.confirm('제안을 고객 현황 화면에 엽니다. 상태가 ‘제안 발송’으로 바뀝니다. 보낼까요?')) return;
      patch({ quote:q, proposal:{ summary:f.elements.summary.value, link:f.elements.link.value, amount:(p.proposal_raw||{}).amount }, send:send, notify:send&&f.elements.notify?f.elements.notify.checked:false }).then(function(r){
        if(send){ M.toast(r.mailed?'제안을 보냈습니다. 고객 이메일로도 알렸습니다.':'제안을 열었습니다. 안내문을 카카오톡·문자로 보내 주세요.'); PL.tab='msg'; PL.tplOpen='proposal'; show(r); } else M.toast('초안을 저장했습니다.'); }).catch(oops); }
    else if(f.id==='pla-reply'){ var body=f.elements.reply.value.trim(); if(!body){ M.toast('답글을 적어 주세요.'); return; } patch({ reply:body }, '답글을 남겼습니다.').catch(oops); }
  }

  X.register('hp-planning', load);
})();
