/* 행사 준비 맡기기 — 진행 단계 · 행사 브리프 질문 · 준비 일정 · 다음 할 일 · 안내문 (2026-12-15)
   고객 화면(/planning/status/), 관리자 화면(행사 준비 요청), 서버(functions/api/_planning.js)가 같은 파일을 씁니다.
   질문이나 준비 일정을 바꾸려면 이 파일만 고치면 됩니다. 바꾼 뒤 node tools/asset-version.mjs 를 실행하세요. */
(function(root, factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MEGASPOT_PLANNING_FLOW=factory();
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';

  /* ---------- 진행 단계 ---------- */
  // 상태(status) 하나가 단계 하나입니다. closed(종료)는 단계 밖입니다.
  var STAGES=[
    {id:'new',       label:'접수',  long:'요청 접수',        desc:'날짜·인원·예산과 맡길 항목을 남깁니다.'},
    {id:'planning',  label:'상담',  long:'상담·행사 브리프', desc:'담당자가 연락드리고, 행사 브리프로 세부 내용을 맞춥니다.'},
    {id:'proposed',  label:'제안',  long:'구성·견적 제안',   desc:'공간·식음료·진행·제작물을 항목별 견적으로 제안합니다.'},
    {id:'won',       label:'계약',  long:'확정·계약',        desc:'구성을 정하고 계약서 서명과 예약금 결제로 일정을 확정합니다.'},
    {id:'preparing', label:'준비',  long:'행사 준비',        desc:'행사일에 맞춘 준비 일정대로 하나씩 확정합니다.'},
    {id:'done',      label:'완료',  long:'행사·마무리',      desc:'당일 현장 진행 뒤 정산·증빙·후기로 마무리합니다.'}
  ];
  var STATUS={'new':'접수',planning:'상담·기획 중',proposed:'제안 발송',won:'진행 확정',preparing:'준비 중',done:'완료',closed:'종료'};
  var OPEN=['new','planning','proposed','won','preparing'];
  function stageIndex(status){ for(var i=0;i<STAGES.length;i++) if(STAGES[i].id===status) return i; return -1; }

  /* ---------- 접수 경로 (관리자 직접 등록) ---------- */
  var CHANNELS=[['web','홈페이지'],['kakao','카카오톡'],['phone','전화'],['sms','문자'],['email','이메일'],['insta','인스타그램'],['visit','방문'],['etc','기타']];

  /* ---------- 행사 브리프 ---------- */
  // type: one(하나 고르기) · many(여러 개 고르기) · text(한 줄) · long(여러 줄)
  // core: true 인 질문은 제안서를 쓰는 데 꼭 필요한 질문입니다(작성률 계산 기준).
  var SECTIONS=[
    {id:'goal', label:'행사 개요', lead:'어떤 행사인지 알면 구성이 달라집니다.', q:[
      {id:'title', label:'행사 이름', type:'text', core:true, hint:'가칭이어도 괜찮습니다. 예: 2026 송년의 밤'},
      {id:'host', label:'주최 (회사·단체·모임 이름)', type:'text'},
      {id:'goal', label:'이 행사를 여는 이유', type:'long', core:true, hint:'한두 줄이면 충분합니다. 예: 한 해를 마무리하며 임직원이 함께 식사하고 우수 사원을 시상합니다.'},
      {id:'mood', label:'원하는 분위기', type:'many', options:['격식 있게','편안하게','활기차게','차분하게','축제처럼','아직 모르겠어요']},
      {id:'repeat', label:'이 행사를 열어 본 적이 있나요', type:'one', options:['처음입니다','해마다(정기적으로) 엽니다','다른 곳에서 열어 봤습니다']},
      {id:'pain', label:'지난 행사에서 아쉬웠던 점, 이번에 꼭 챙기고 싶은 점', type:'long'}
    ]},
    {id:'guest', label:'참석자', lead:'누가, 얼마나 오는지에 따라 공간과 식음료가 정해집니다.', q:[
      {id:'who', label:'누가 오시나요', type:'many', core:true, options:['임직원','고객·거래처','회원·동호인','학생','가족·지인','모집하는 일반 참가자','내빈·VIP']},
      {id:'swing', label:'참석 인원은 얼마나 달라질 수 있나요', type:'one', core:true, options:['거의 확정입니다','10% 안팎','30% 안팎','아직 모릅니다']},
      {id:'age', label:'주 연령대', type:'many', options:['20대','30대','40대','50대 이상','어린이 동반','다양합니다']},
      {id:'care', label:'따로 챙겨야 할 분', type:'many', options:['내빈 의전','외국인 (통역)','휠체어 이용','어린이·유아','없습니다']},
      {id:'rsvp', label:'참석 확인은 어떻게 하시나요', type:'one', options:['명단이 이미 있습니다','모바일 초대장으로 받고 싶습니다','직접 받겠습니다','아직 정하지 않았습니다'], hint:'메가스팟 모바일 초대장은 참석 여부·인원·차량을 한 번에 받아 줍니다.'}
    ]},
    {id:'program', label:'일정·프로그램', lead:'대략의 흐름만 알려 주시면 진행표 초안은 메가스팟이 잡습니다.', q:[
      {id:'date_fixed', label:'날짜는 확정인가요', type:'one', core:true, options:['확정입니다','다른 날도 가능합니다','아직 조율 중입니다']},
      {id:'alt_dates', label:'가능한 다른 날짜', type:'text', hint:'예: 12월 18일, 19일도 가능'},
      {id:'time', label:'참석자 입장부터 끝나는 시간까지', type:'text', core:true, hint:'예: 18:00 입장, 21:30 종료'},
      {id:'setup', label:'준비·세팅은 언제부터 필요한가요', type:'one', options:['행사 1~2시간 전','반나절 전','전날','맡기겠습니다']},
      {id:'parts', label:'넣고 싶은 순서', type:'many', core:true, options:['개회·인사말','강연·발표','시상·수료','공연','레크리에이션·게임','식사','네트워킹','경품 추첨','영상 상영','기념 촬영','아직 모르겠어요']},
      {id:'cue', label:'진행표(큐시트)', type:'one', options:['메가스팟이 초안을 잡아 주세요','이미 가지고 있습니다','필요 없습니다']},
      {id:'program_note', label:'정해진 순서나 꼭 들어가야 할 순서', type:'long'}
    ]},
    {id:'space', label:'공간·배치', lead:'공간이 정해졌든 아니든 괜찮습니다.', q:[
      {id:'venue', label:'공간은 어떻게 할까요', type:'one', core:true, options:['메가스팟 건대 1호·2호를 쓰고 싶습니다','조건에 맞는 곳을 추천받고 싶습니다','이미 정한 곳이 있습니다']},
      {id:'area', label:'선호하는 지역·역', type:'text', hint:'추천받는 경우에만 적어 주세요.'},
      {id:'layout', label:'좌석 배치', type:'many', core:true, options:['원탁 (연회식)','극장식','교실식','스탠딩','섞어서','추천해 주세요']},
      {id:'zones', label:'따로 필요한 자리', type:'many', options:['무대·단상','포토존','등록 데스크','대기실','물품 보관','없습니다']},
      {id:'parking', label:'예상 차량', type:'one', options:['거의 없습니다','10대 이하','10~30대','30대 이상','모릅니다']},
      {id:'visit', label:'사전답사', type:'one', options:['답사를 원합니다','3D 투어로 충분합니다','이미 가 봤습니다']}
    ]},
    {id:'food', label:'식음료', lead:'식사 시간과 형태가 전체 예산의 큰 부분을 정합니다.', q:[
      {id:'meal', label:'식사는 어떻게 할까요', type:'one', core:true, options:['뷔페','도시락','다과·핑거푸드','필요 없습니다','추천해 주세요']},
      {id:'drink', label:'음료·주류', type:'many', options:['음료만','맥주·와인','칵테일 바','주류 없이','아직 정하지 않았습니다']},
      {id:'diet', label:'식단에서 챙길 것', type:'many', options:['채식','알레르기','할랄','없습니다','확인해 보겠습니다']},
      {id:'food_budget', label:'식음료 1인 예산', type:'one', options:['2만 원 이하','3만 원대','4만 원대','5만 원 이상','전체 예산 안에서 맞춰 주세요']}
    ]},
    {id:'staff', label:'진행·연출', lead:'누가 마이크를 잡는지, 현장에 누가 있어야 하는지 정합니다.', q:[
      {id:'mc', label:'사회자', type:'one', core:true, options:['전문 사회자가 필요합니다','내부에서 진행합니다','추천을 받아 보고 정하겠습니다']},
      {id:'talent', label:'섭외가 필요한 분', type:'many', options:['강연자','공연팀','레크리에이션 강사','통역','없습니다']},
      {id:'crew', label:'현장 인력', type:'many', options:['현장 매니저','안내·등록 스태프','사진 촬영','영상 촬영','없습니다']},
      {id:'games', label:'스크린 게임·경품 추첨 (메가스팟 플레이)', type:'one', options:['쓰고 싶습니다','필요 없습니다','설명을 듣고 정하겠습니다']}
    ]},
    {id:'av', label:'장비', lead:'빔프로젝터·음향·마이크는 메가스팟 직영 공간에 기본으로 있습니다.', q:[
      {id:'screen', label:'화면에 띄울 것', type:'many', options:['발표 자료','영상','행사 타이틀 화면','없습니다']},
      {id:'mic', label:'마이크', type:'one', options:['1~2개','3~4개','5개 이상','모릅니다']},
      {id:'laptop', label:'노트북', type:'one', options:['직접 가져옵니다 (윈도우)','직접 가져옵니다 (맥)','준비해 주세요']},
      {id:'extra', label:'더 필요한 것', type:'many', options:['온라인 중계','녹화','조명 연출','배경 음악','없습니다']}
    ]},
    {id:'design', label:'제작물', lead:'제작물은 시안 확인과 제작에 시간이 걸려 일찍 정할수록 좋습니다.', q:[
      {id:'items', label:'필요한 제작물', type:'many', options:['현수막','X배너','포토월','명찰','리플렛·순서지','기념품','없습니다']},
      {id:'logo', label:'로고·디자인 파일', type:'one', options:['있습니다','없습니다 (제작 필요)','확인해 보겠습니다']},
      {id:'copy', label:'들어갈 문구', type:'text', hint:'행사 이름·날짜·슬로건'}
    ]},
    {id:'budget', label:'예산·결제', lead:'예산과 결재 일정을 알면 처음부터 맞는 안으로 제안할 수 있습니다.', q:[
      {id:'total', label:'전체 예산', type:'one', core:true, options:['300만 원 이하','300~500만 원','500~1,000만 원','1,000~2,000만 원','2,000만 원 이상','아직 정하지 않았습니다']},
      {id:'priority', label:'예산을 가장 쓰고 싶은 곳', type:'one', options:['공간','식음료','진행·연출','고르게']},
      {id:'pay', label:'결제 방법', type:'one', core:true, options:['법인카드','계좌이체 (세금계산서)','개인카드','행사 뒤 결제가 필요합니다','아직 정하지 않았습니다']},
      {id:'docs', label:'필요한 서류', type:'many', options:['견적서','사업자등록증·통장 사본','계약서','세금계산서','없습니다']},
      {id:'deadline', label:'언제까지 견적이 필요한가요', type:'text', core:true, hint:'내부 결재나 확정 예정일. 예: 12월 20일까지'},
      {id:'decider', label:'최종 결정은', type:'one', options:['제가 정합니다','상사·대표 승인이 필요합니다','여러 명이 함께 정합니다']}
    ]},
    {id:'etc', label:'그 밖에', lead:'', q:[
      {id:'must', label:'꼭 지켜야 할 것, 피하고 싶은 것', type:'long'},
      {id:'ref', label:'참고할 자료 주소', type:'text', hint:'지난 행사 사진이나 기획안 링크'}
    ]}
  ];
  var QUESTIONS={};
  SECTIONS.forEach(function(s){ s.q.forEach(function(q){ QUESTIONS[q.id]=q; }); });
  var TEXT_MAX={text:200,long:1500};
  function answered(v){ return Array.isArray(v)?v.length>0:typeof v==='string'&&v.trim()!==''; }
  // 받은 답을 질문 정의에 맞춰 정리합니다. 정의에 없는 질문·보기는 버립니다.
  function cleanBrief(input){
    var out={}, src=input&&typeof input==='object'?input:{};
    Object.keys(QUESTIONS).forEach(function(id){
      var q=QUESTIONS[id], v=src[id];
      if(q.type==='many'){ var l=(Array.isArray(v)?v:[]).filter(function(x,i,a){ return q.options.indexOf(x)>=0&&a.indexOf(x)===i; }); if(l.length) out[id]=l; }
      else if(q.type==='one'){ if(q.options.indexOf(v)>=0) out[id]=v; }
      else if(typeof v==='string'&&v.trim()) out[id]=v.trim().slice(0,TEXT_MAX[q.type]||200);
    });
    return out;
  }
  // 작성률 — 꼭 필요한 질문(core) 기준. missing 은 아직 답하지 않은 필수 질문입니다.
  function briefProgress(answers){
    var a=answers||{}, total=0, done=0, missing=[], all=0, allDone=0;
    SECTIONS.forEach(function(s){ s.q.forEach(function(q){
      all++; var ok=answered(a[q.id]); if(ok) allDone++;
      if(q.core){ total++; if(ok) done++; else missing.push({id:q.id, section:s.label, label:q.label}); }
    }); });
    return {done:done, total:total, pct:total?Math.round(done/total*100):0, missing:missing, answered:allDone, all:all};
  }
  function sectionProgress(section, answers){
    var a=answers||{}, n=0; section.q.forEach(function(q){ if(answered(a[q.id])) n++; });
    return {done:n, total:section.q.length};
  }
  function answerText(v){ return Array.isArray(v)?v.join(', '):String(v||''); }

  /* ---------- 준비 일정 (행사일 기준 역산) ---------- */
  // d: 행사일 며칠 전(음수는 행사 뒤). who: customer(고객이 할 일) · team(메가스팟이 할 일). needs: 그 항목을 맡긴 경우에만.
  var TASKS=[
    {id:'contract',  d:null, who:'customer', label:'계약서 서명', detail:'담당자가 보낸 계약서 링크에서 내용을 확인하고 서명합니다.'},
    {id:'deposit',   d:null, who:'customer', label:'예약금 결제', detail:'예약금이 확인되면 날짜와 구성이 확정됩니다.'},
    {id:'hold',      d:null, who:'team', label:'공간 예약 확정·달력 반영'},
    {id:'vendors',   d:null, who:'team', label:'식음료·진행 인력 일정 확보', needs:['buffet','catering','cocktail','mc','manager']},
    {id:'cue1',      d:30, who:'team', label:'진행표(큐시트) 초안 전달'},
    {id:'talent',    d:30, who:'team', label:'사회자·강연자 섭외 확정', needs:['mc']},
    {id:'copy',      d:21, who:'customer', label:'제작물에 넣을 문구·로고 전달', needs:['design'], detail:'행사 이름·날짜·슬로건과 로고 파일(AI·PNG)을 보내 주세요.'},
    {id:'design1',   d:18, who:'team', label:'제작물 시안 전달', needs:['design']},
    {id:'invite',    d:14, who:'customer', label:'참석자에게 초대장 보내기', detail:'메가스팟 모바일 초대장으로 참석 여부와 차량을 함께 받을 수 있습니다.'},
    {id:'menu',      d:14, who:'customer', label:'식음료 메뉴 확정', needs:['buffet','catering','cocktail']},
    {id:'design2',   d:14, who:'customer', label:'제작물 시안 확정', needs:['design'], detail:'확정 뒤에는 제작에 들어가 수정이 어렵습니다.'},
    {id:'count1',    d:14, who:'customer', label:'참석 인원 1차 확인'},
    {id:'order',     d:12, who:'team', label:'제작물 발주', needs:['design']},
    {id:'count2',    d:7,  who:'customer', label:'최종 인원 확정', detail:'식음료 수량과 좌석 수를 이 인원으로 준비합니다.'},
    {id:'files',     d:7,  who:'customer', label:'발표 자료·영상·음원 전달'},
    {id:'cue2',      d:7,  who:'team', label:'진행표 최종본·좌석 배치도 전달'},
    {id:'foodorder', d:7,  who:'team', label:'식음료 최종 수량 발주', needs:['buffet','catering','cocktail']},
    {id:'parking',   d:5,  who:'customer', label:'주차가 필요한 차량 안내', detail:'참석자에게 주차 안내 링크를 보내거나 주차권을 미리 준비합니다.'},
    {id:'balance',   d:3,  who:'customer', label:'잔금 결제', detail:'행사 뒤 결제로 정한 경우에는 정한 날짜를 따릅니다.'},
    {id:'contacts',  d:3,  who:'team', label:'당일 연락망·역할 분담 전달'},
    {id:'setup',     d:1,  who:'team', label:'공간 세팅·장비 점검·제작물 설치'},
    {id:'rehearsal', d:1,  who:'customer', label:'리허설 참석 (희망 시)', detail:'사회자·발표자가 미리 오시면 화면과 마이크를 함께 맞춥니다.'},
    {id:'day',       d:0,  who:'team', label:'행사 당일 현장 진행'},
    {id:'settle',    d:-2, who:'team', label:'추가 비용 정산·보증금 반환·증빙 발행'},
    {id:'review',    d:-3, who:'customer', label:'이용 후기 남기기'},
    {id:'report',    d:-5, who:'team', label:'행사 사진·결과 정리 전달'}
  ];
  function addDays(iso, n){ var t=Date.parse(iso+'T00:00:00Z'); if(isNaN(t)) return ''; return new Date(t+n*864e5).toISOString().slice(0,10); }
  function dayDiff(a, b){ var x=Date.parse(a+'T00:00:00Z'), y=Date.parse(b+'T00:00:00Z'); return isNaN(x)||isNaN(y)?null:Math.round((x-y)/864e5); }
  // 요청 한 건의 준비 일정. needs 는 맡긴 항목 id, done 은 {id: 완료한 날짜}.
  // 행사일이 가까워 기한이 이미 지난 일은 '바로' 처리할 일로 올립니다(soon).
  function timeline(eventDate, needs, done, today){
    var has=function(t){ return !t.needs||t.needs.some(function(n){ return (needs||[]).indexOf(n)>=0; }); }, d=done||{};
    return TASKS.filter(has).map(function(t){
      var due=t.d==null||!eventDate?'':addDays(eventDate, -t.d), fin=d[t.id]||'';
      var left=due&&today?dayDiff(due, today):null;
      return {id:t.id, who:t.who, label:t.label, detail:t.detail||'', d:t.d, due:due, done:fin,
        when:t.d==null?'확정 직후':t.d===0?'행사 당일':t.d>0?'D-'+t.d:'행사 뒤 '+(-t.d)+'일',
        late:!fin&&left!=null&&left<0&&t.d!=null&&t.d>0, soon:!fin&&(t.d==null||(left!=null&&left<=3))};
    });
  }

  /* ---------- 견적 ---------- */
  var QUOTE_CATS=[['space','공간'],['food','식음료'],['staff','진행·인력'],['design','제작물'],['av','장비·연출'],['etc','기타']];
  var NEED_LINES={
    space:   [{cat:'space', label:'공간 대관', unit:'식', qty:1}],
    buffet:  [{cat:'food', label:'출장뷔페', unit:'명', people:true},{cat:'food', label:'출장·세팅비', unit:'식', qty:1}],
    catering:[{cat:'food', label:'케이터링', unit:'명', people:true}],
    cocktail:[{cat:'food', label:'출장 칵테일', unit:'잔', people:true},{cat:'staff', label:'바텐더', unit:'명', qty:1}],
    mc:      [{cat:'staff', label:'사회자', unit:'명', qty:1}],
    manager: [{cat:'staff', label:'현장 매니저', unit:'명', qty:1}],
    design:  [{cat:'design', label:'현수막', unit:'장', qty:1},{cat:'design', label:'X배너', unit:'개', qty:1}],
    etc:     [{cat:'etc', label:'그 밖의 준비', unit:'식', qty:1}]
  };
  // 맡긴 항목으로 견적 줄 초안을 만듭니다. 단가는 비워 두고 담당자가 계산기 값을 넣습니다.
  function draftLines(needs, people){
    var out=[]; (needs||[]).forEach(function(n){ (NEED_LINES[n]||[]).forEach(function(l){ out.push({cat:l.cat, label:l.label, qty:l.people?(+people||1):l.qty, unit:l.unit, price:null, note:''}); }); });
    return out;
  }
  function lineAmount(l){ var q=+l.qty||0, p=+l.price||0; return Math.round(q*p); }
  function quoteTotal(lines){ return (lines||[]).reduce(function(s,l){ return s+lineAmount(l); },0); }
  // vat: excluded(부가세 별도 금액으로 적음) · included(부가세 포함 금액으로 적음)
  function quoteSum(option, vat){
    var supply=quoteTotal(option&&option.lines), inc=vat==='included';
    return {lines:supply, vat:inc?0:Math.round(supply*0.1), total:inc?supply:Math.round(supply*1.1), included:inc};
  }
  function cleanLines(list){
    var cats=QUOTE_CATS.map(function(c){ return c[0]; });
    return (Array.isArray(list)?list:[]).slice(0,40).map(function(l){
      var o=l&&typeof l==='object'?l:{}, price=o.price===''||o.price==null?null:Math.round(+o.price), qty=+o.qty;
      return {cat:cats.indexOf(o.cat)>=0?o.cat:'etc', label:String(o.label||'').trim().slice(0,80), qty:isFinite(qty)&&qty>0?Math.min(qty,100000):1,
        unit:String(o.unit||'').trim().slice(0,10), price:isFinite(price)&&price!=null&&Math.abs(price)<=2000000000?price:null, note:String(o.note||'').trim().slice(0,200)};
    }).filter(function(l){ return l.label; });
  }
  function cleanQuote(input){
    var q=input&&typeof input==='object'?input:{}, ids=['A','B','C'];
    var options=(Array.isArray(q.options)?q.options:[]).slice(0,3).map(function(o,i){
      var x=o&&typeof o==='object'?o:{};
      return {id:ids[i], name:String(x.name||'').trim().slice(0,40)||(['기본안','다른 안','다른 안 2'][i]), note:String(x.note||'').trim().slice(0,600), lines:cleanLines(x.lines)};
    }).filter(function(o){ return o.lines.length; }).map(function(o,i){ o.id=ids[i]; return o; });
    var pct=Math.round(+q.deposit_pct);
    return {options:options, vat:q.vat==='included'?'included':'excluded', valid_until:/^\d{4}-\d{2}-\d{2}$/.test(q.valid_until||'')?q.valid_until:'',
      deposit_pct:isFinite(pct)&&pct>=0&&pct<=100?pct:30, terms:String(q.terms||'').trim().slice(0,1000)};
  }

  /* ---------- 다음 할 일 ---------- */
  // 영업일 n일 뒤 (토·일만 건너뜁니다)
  function addBizDays(iso, n){ var d=iso, left=n; while(left>0){ d=addDays(d,1); var w=new Date(d+'T00:00:00Z').getUTCDay(); if(w!==0&&w!==6) left--; } return d; }
  function d10(s){ return String(s||'').slice(0,10); }
  // 관리자 화면: 이 요청에서 지금 해야 할 일과 기한. it 은 서버가 돌려주는 관리자용 요청 한 건입니다.
  function teamNext(it, today){
    var w=it.work||{}, bp=it.brief_progress||{pct:0}, quote=(it.quote&&it.quote.options||[]).length>0;
    if(it.status==='closed') return {label:'종료된 요청', due:'', tone:'done'};
    if(it.unread>0) return {label:'고객이 남긴 글 확인 ('+it.unread+')', due:today, tone:'hot'};
    if(it.status==='new') return w.contacted_at?{label:'상담 진행 → 상태를 ‘상담·기획 중’으로', due:addBizDays(d10(w.contacted_at),1), tone:'do'}
      :{label:'첫 연락 · 접수 확인과 브리프 안내', due:addBizDays(d10(it.created_kst||it.created_at),1), tone:'hot'};
    if(it.status==='planning'){
      if(bp.pct<60) return {label:'브리프 보완 요청 (작성 '+bp.pct+'%)', due:addBizDays(d10(it.updated_kst||it.created_at),1), tone:'do'};
      return {label:quote?'제안 보내기 (견적 저장됨)':'견적·제안서 작성', due:addBizDays(d10(w.consulted_at||it.updated_kst||it.created_at),2), tone:'do'};
    }
    if(it.status==='proposed') return {label:'제안 확인 여부 다시 안내', due:addBizDays(d10((it.proposal||{}).sent_at||it.updated_at),3), tone:'wait'};
    if(it.status==='won') return {label:'계약서·예약금 안내 → 확인되면 ‘준비 중’으로', due:addBizDays(d10((it.accepted||{}).at||it.updated_at),1), tone:'hot'};
    if(it.status==='preparing'){
      var list=timeline(it.date, it.need_ids, w.tasks, today).filter(function(t){ return !t.done; });
      list.sort(function(a,b){ return (a.due||'0')<(b.due||'0')?-1:1; });
      var t=list[0]; if(!t) return {label:'행사 마무리 → 상태를 ‘완료’로', due:'', tone:'do'};
      return {label:(t.who==='customer'?'고객 확인: ':'')+t.label, due:t.due||today, tone:t.late?'hot':'do'};
    }
    return {label:'마무리 완료', due:'', tone:'done'};
  }
  // 고객 화면: 지금 할 일
  function customerNext(it, today){
    var bp=it.brief_progress||{pct:0, total:0, done:0};
    if(it.status==='closed') return {key:'closed', title:'종료된 요청입니다', body:'다시 준비가 필요하면 새로 맡겨 주세요.'};
    if(it.status==='new'||it.status==='planning'){
      if(bp.pct<100) return {key:'brief', title:'행사 브리프를 채워 주세요', body:'꼭 필요한 질문 '+bp.total+'개 가운데 '+bp.done+'개를 답하셨습니다. 채워 주신 만큼 상담이 짧아지고 제안이 정확해집니다. 모르는 것은 비워 두셔도 됩니다.'};
      return {key:'wait', title:'담당자가 구성과 견적을 준비하고 있습니다', body:'브리프를 모두 채워 주셨습니다. 제안이 준비되면 이 화면에 표시됩니다.'};
    }
    if(it.status==='proposed') return {key:'proposal', title:'메가스팟 제안이 도착했습니다', body:'아래 구성과 견적을 확인해 주세요. 그대로 진행하거나, 바꾸고 싶은 점을 남기실 수 있습니다.'};
    if(it.status==='won') return {key:'contract', title:'계약서 서명과 예약금 결제가 남았습니다', body:'담당자가 계약서와 결제 안내를 보내 드립니다. 두 가지가 확인되면 날짜와 구성이 확정됩니다.'};
    if(it.status==='preparing'){
      var mine=(it.tasks||[]).filter(function(t){ return t.who==='customer'&&!t.done; });
      mine.sort(function(a,b){ return (a.due||'0')<(b.due||'0')?-1:1; });
      if(mine[0]) return {key:'task', title:'다음 할 일: '+mine[0].label, body:(mine[0].due?mine[0].when+' ('+mine[0].due.slice(5).replace('-','/')+')까지 · ':'')+(mine[0].detail||'준비 일정에서 확인해 주세요.')};
      return {key:'ready', title:'준비가 순서대로 진행되고 있습니다', body:'고객님이 하실 일은 모두 끝났습니다. 남은 준비는 메가스팟이 챙깁니다.'};
    }
    return {key:'done', title:'행사를 마쳤습니다. 함께해 주셔서 고맙습니다', body:'정산과 증빙을 마무리하고 있습니다. 좋았던 점과 아쉬웠던 점을 아래에 남겨 주시면 다음 행사 준비에 반영하겠습니다.'};
  }

  /* ---------- 단계별 안내문 (카카오톡·문자에 붙여 넣는 글) ---------- */
  function won(n){ return Number(n||0).toLocaleString('ko-KR')+'원'; }
  function kdate(iso){ if(!/^\d{4}-\d{2}-\d{2}$/.test(iso||'')) return ''; var d=new Date(iso+'T00:00:00Z'); return (d.getUTCMonth()+1)+'월 '+d.getUTCDate()+'일('+'일월화수목금토'.charAt(d.getUTCDay())+')'; }
  function messages(it, url){
    var name=it.name||'고객', what=[it.date?kdate(it.date):(it.date_note||''), it.people?it.people+'명':'', it.purpose_label||'행사'].filter(Boolean).join(' · ');
    var bp=it.brief_progress||{missing:[]}, miss=(bp.missing||[]).slice(0,6).map(function(m){ return '· '+m.label; }).join('\n');
    var all=(it.quote&&it.quote.options)||[], picked=it.accepted&&all.filter(function(o){ return o.id===it.accepted.option; })[0];
    var opt=picked||all[0], sum=opt&&quoteTotal(opt.lines)?quoteSum(opt, it.quote.vat):null;
    var tail='\n\n메가스팟 행사 준비팀 드림';
    var list=[
      {id:'hello', stage:'new', label:'접수 확인 · 브리프 안내',
        text:'안녕하세요, '+name+'님. 메가스팟입니다.\n맡겨 주신 행사 준비 요청('+what+')을 잘 받았습니다. 접수번호는 '+it.ref+'입니다.\n\n아래 주소에서 행사 브리프를 채워 주시면 그 내용을 바탕으로 연락드리겠습니다. 3분이면 되고, 모르는 것은 비워 두셔도 됩니다.\n'+url+'\n\n통화가 편한 시간을 알려 주시면 그때 연락드리겠습니다.'+tail},
      {id:'brief', stage:'planning', label:'브리프 보완 요청',
        text:name+'님, 메가스팟입니다.\n제안서를 정확하게 쓰려고 몇 가지만 더 여쭙니다.\n\n'+(miss||'· 행사 브리프의 남은 질문')+'\n\n아래 주소에서 바로 채우실 수 있습니다. 통화로 알려 주셔도 됩니다.\n'+url+tail},
      {id:'consult', stage:'planning', label:'상담 내용 정리',
        text:name+'님, 조금 전 통화 고맙습니다.\n말씀해 주신 내용으로 구성과 견적을 정리해 영업일 2일 안에 보내 드리겠습니다.\n진행 상황은 아래 주소에서 언제든 확인하실 수 있습니다.\n'+url+tail},
      {id:'proposal', stage:'proposed', label:'제안 발송',
        text:name+'님, 메가스팟입니다.\n'+what+' 구성과 견적을 정리해 올렸습니다.'+(sum?'\n\n제안 금액: '+won(sum.total)+' (부가세 포함'+(it.people?', 1인당 약 '+won(Math.round(sum.total/it.people)):'')+')':'')
          +'\n\n아래 주소에서 항목별 내용을 확인하시고, 그대로 진행하시려면 ‘이 구성으로 진행’을, 바꾸고 싶은 점이 있으면 ‘수정 요청’을 눌러 주세요.\n'+url+(it.quote&&it.quote.valid_until?'\n\n이 견적은 '+kdate(it.quote.valid_until)+'까지 유효합니다.':'')+tail},
      {id:'nudge', stage:'proposed', label:'제안 확인 다시 안내',
        text:name+'님, 메가스팟입니다.\n지난번 보내 드린 제안은 살펴보셨을까요? 날짜가 가까워질수록 공간과 인력 일정 잡기가 어려워져 한 번 더 연락드립니다.\n궁금한 점이나 바꾸고 싶은 부분이 있으면 편하게 말씀해 주세요.\n'+url+tail},
      {id:'contract', stage:'won', label:'확정 · 계약·예약금 안내',
        text:name+'님, 진행을 정해 주셔서 고맙습니다.\n일정 확정을 위해 두 가지를 부탁드립니다.\n\n1. 계약서 서명 — 곧 보내 드리는 링크에서 확인 후 서명\n2. 예약금 결제'+(it.quote&&sum?' — '+won(Math.round(sum.total*(it.quote.deposit_pct||30)/100))+' (전체의 '+(it.quote.deposit_pct||30)+'%)':'')
          +'\n\n두 가지가 확인되면 날짜와 구성이 확정되고, 그때부터 준비 일정표에 따라 하나씩 안내드립니다.\n'+url+tail},
      {id:'start', stage:'preparing', label:'준비 시작 안내',
        text:name+'님, 계약과 예약금이 확인되어 준비를 시작합니다.\n아래 주소의 ‘준비 일정’에서 날짜별로 확인하실 일과 메가스팟이 하는 일을 보실 수 있습니다. 때가 되면 저희가 먼저 연락드립니다.\n'+url+tail},
      {id:'d7', stage:'preparing', label:'D-7 최종 확인',
        text:name+'님, 메가스팟입니다. 행사가 일주일 앞으로 다가왔습니다.\n아래 세 가지를 확인 부탁드립니다.\n\n1. 최종 참석 인원\n2. 발표 자료·영상·음원 (파일 또는 링크)\n3. 주차가 필요한 차량 대수\n\n답을 주시면 진행표 최종본과 좌석 배치도를 보내 드리겠습니다.\n'+url+tail},
      {id:'d1', stage:'preparing', label:'D-1 안내',
        text:name+'님, 내일 행사 준비를 마쳤습니다.\n'+(it.event_location?'· 장소: '+it.event_location+'\n':'')+'· 세팅과 장비 점검은 오늘 끝냅니다.\n· 내일 현장에 담당자가 먼저 나와 있겠습니다.\n\n당일 급한 연락은 010-2384-9580으로 주세요.'+tail},
      {id:'thanks', stage:'done', label:'행사 뒤 감사 · 후기 요청',
        text:name+'님, 행사 잘 마치셨는지요. 메가스팟을 믿고 맡겨 주셔서 고맙습니다.\n추가 비용 정산과 증빙은 정리되는 대로 보내 드리겠습니다.\n\n괜찮으시다면 좋았던 점과 아쉬웠던 점을 한 줄씩만 남겨 주세요. 다음 행사 준비에 그대로 반영하겠습니다.\n'+url+tail}
    ];
    return list;
  }

  return {STAGES:STAGES, STATUS:STATUS, OPEN:OPEN, stageIndex:stageIndex, CHANNELS:CHANNELS,
    SECTIONS:SECTIONS, QUESTIONS:QUESTIONS, answered:answered, cleanBrief:cleanBrief, briefProgress:briefProgress, sectionProgress:sectionProgress, answerText:answerText,
    TASKS:TASKS, timeline:timeline, addDays:addDays, dayDiff:dayDiff, addBizDays:addBizDays,
    QUOTE_CATS:QUOTE_CATS, draftLines:draftLines, lineAmount:lineAmount, quoteTotal:quoteTotal, quoteSum:quoteSum, cleanQuote:cleanQuote,
    teamNext:teamNext, customerNext:customerNext, messages:messages, kdate:kdate, won:won};
});
