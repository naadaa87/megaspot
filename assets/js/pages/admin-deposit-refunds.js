(function(){
 'use strict';var M=window.MEGASPOT,X=window.MEGASPOT_ADMIN;if(!M||!X)return;
 var esc=M.esc,items=[],current=null,dirty=false,busy=false,requestId=0,selected=new Set(),reminder=null,reminderRequest=0,reminderSending=false,ST={pending:'환급 대기',processing:'송금 처리 중',completed:'환급 완료',hold:'보류 · 확인 필요'};
 var nav=document.createElement('button');nav.type='button';nav.dataset.view='deposit-refunds';nav.textContent='보증금 환급 관리';document.querySelector('#adm-nav').insertBefore(nav,document.querySelector('#adm-nav [data-view="calendar"]'));
 var view=document.createElement('section');view.id='view-deposit-refunds';view.className='adm-view';view.hidden=true;view.innerHTML='<header class="adm-head"><div><h1>보증금 환급 관리</h1><p class="small muted">결제수단 기록 · 계좌 송금 관리 · 카드 취소 결과</p></div><button type="button" class="btn btn-light btn-sm" id="rf-missing">계좌 미등록 고객</button><button type="button" class="btn btn-light btn-sm" id="rf-refresh">새로고침</button></header><div class="rf-callout">이용 종료일이 속한 주의 <b>다음 주 수요일</b>에 환급합니다. 목록은 차기 수요일까지의 미완료 건을 우선 표시합니다. <b>실제 송금은 은행에서 직접 진행</b>한 뒤 완료 처리해 주세요. 기존 반환 체크가 있는 예약은 중복 처리하지 않습니다.</div><div id="rf-config" class="rf-small"></div><div class="rf-toolbar"><select class="select" id="rf-filter" aria-label="환급 상태"><option value="due">차기 수요일까지 · 미완료</option><option value="missing">계좌 미등록 · 입금 확인</option><option value="processing">송금 처리 중</option><option value="hold">보류</option><option value="completed">환급 완료·기존 반환</option><option value="all">전체 예약</option></select><input class="input" type="date" id="rf-due" aria-label="환급 예정일"><input class="input" id="rf-q" placeholder="예약자·예약번호·연락처" aria-label="환급 예약 검색"><button class="btn btn-light" id="rf-search" type="button">검색</button></div><div class="rf-toolbar"><label class="rf-small">이용일 시작<input class="input" type="date" id="rf-from"></label><label class="rf-small">이용일 종료<input class="input" type="date" id="rf-to"></label><label class="rf-small">예약번호로 바로 열기<input class="input" id="rf-code" placeholder="예약번호"></label><button class="btn btn-light" id="rf-open" type="button">예약 열기</button></div><p id="rf-error" class="rf-error" role="alert" hidden></p><p id="rf-stats" class="rf-small" role="status"></p><div id="rf-reminder-tools" class="rf-reminder-tools" hidden><label class="rf-reminder-filter">알림톡 발송 상태<select class="select" id="rf-reminder-status" aria-label="알림톡 발송 상태"><option value="all">전체 계좌 미등록 고객</option><option value="unsent">미발송 · 요청 이력 없음</option><option value="failed">최근 발송 실패</option><option value="pending">발송 대기·처리 중</option><option value="needs_check">결과 확인 필요</option></select></label><p>보증금 입금 확인·환급 미완료·계좌 미등록 고객입니다. 처리 중이거나 최근 1시간 내 수신 성공한 계좌 안내는 중복 요청하지 않습니다. 누적 요청은 대기·실패를 포함하며 발송 취소와 시험 발송은 제외합니다. 시각은 한국 시간입니다. 발송 대기·결과 확인 필요는 이전 요청의 미완료 이력도 포함합니다.</p><p id="rf-reminder-filter-help" class="rf-small" role="status"></p><div class="rf-actions" id="rf-reminder-selection"><b id="rf-reminder-count" role="status">0명 선택</b><button class="btn btn-light" type="button" id="rf-reminder-select">발송 가능한 20명 선택</button><button class="btn btn-primary" type="button" id="rf-reminder-preview" disabled>선택 고객 미리보기</button></div></div><p id="rf-refresh-result" class="rf-callout" role="status" tabindex="-1" hidden></p><div id="rf-list" class="rf-list"></div>';
 document.querySelector('.adm-main').appendChild(view);
 var intakePanel=document.createElement('details');
 intakePanel.className='rf-intake';
 intakePanel.innerHTML='<summary>입금 확인 대기 <span class="tag-sp" id="rf-intake-count">–</span></summary>'
  +'<p class="rf-small">고객이 제출한 입금자명으로 블랭크 계좌의 실제 거래를 확인해 주세요. 최신 접수·수정 순으로 표시합니다.</p>'
  +'<form id="rf-intake-form" class="rf-toolbar"><label>접수 상태 <select id="rf-intake-status" class="select"><option value="waiting">입금 확인 대기</option><option value="mismatch">불일치·확인 필요</option><option value="paid">입금 완료</option><option value="refunded">환급 완료</option><option value="all">전체 접수</option></select></label>'
  +'<label>검색 <input id="rf-intake-q" class="input" placeholder="예약번호·예약자·정확한 입금자명" maxlength="100"></label><button class="btn btn-light" type="submit">검색</button></form>'
  +'<p id="rf-intake-message" class="rf-small" role="status"></p><div id="rf-intake-table" class="rf-intake-scroll" tabindex="0" aria-label="보증금 접수 목록"></div>'
  +'<div class="rf-actions"><button type="button" class="btn btn-light" id="rf-intake-prev" disabled>이전</button><button type="button" class="btn btn-light" id="rf-intake-next" disabled>다음</button></div>'
  +'<details class="rf-bank-import"><summary>블랭크 계좌 거래내역 CSV 대조</summary>'
  +'<p class="rf-small">거래일시, 입금자명, 입금액 열이 있는 CSV를 선택해 주세요. 거래번호가 있으면 중복 사용을 검증합니다. 한 번에 입금 거래 300건까지 대조할 수 있습니다.</p>'
  +'<form id="rf-bank-form"><div class="rf-actions"><label>거래내역 파일 <input type="file" id="rf-bank-file" accept=".csv,text/csv" required></label><button class="btn btn-light" type="submit">일치 후보 보기</button></div>'
  +'<label class="chk"><input type="checkbox" id="rf-bank-blank" required>블랭크 하나은행 계좌의 실제 거래내역입니다.</label></form>'
  +'<p id="rf-bank-message" class="rf-small" role="status"></p><div id="rf-bank-preview" class="rf-intake-scroll"></div></details>';

 view.querySelector('.adm-head').after(intakePanel);

 var modal=document.createElement('dialog');modal.className='rf-modal adm-pop adm-pop-drawer';modal.id='rf-dialog';modal.setAttribute('aria-labelledby','rf-title');modal.innerHTML='<div class="rf-modal-head"><h2 id="rf-title">보증금 환급 상세</h2><button class="btn btn-light btn-sm" type="button" id="rf-close">닫기 ×</button></div><div class="rf-detail" id="rf-detail"></div>';document.body.appendChild(modal);
 var $=function(s){return document.querySelector(s);},won=function(n){return Number(n||0).toLocaleString('ko-KR')+'원';};
 function noticeApi(path,body){return X.A('/deposit-notifications/account-reminders'+path,body?{method:'POST',body:body}:{});}
 function api(path,body){return X.A('/deposit-refunds'+path,body?{method:'POST',body:body}:{});}
 function fail(e){if(X.guard(e)){modal.close();$('#rf-detail').innerHTML='';return;}var box=modal.open?$('#rf-detail-error'):$('#rf-error');if(box){box.hidden=false;box.textContent=e.message||'처리하지 못했습니다.';box.scrollIntoView({block:'nearest'});}}
 function status(p){return p.legacy_returned&&p.state!=='completed'?'기존 체크리스트 반환 완료':ST[p.state]||p.state;}
 function noticeStatus(s){return ({queued:'발송 대기',sending:'발송 처리 중',accepted:'접수 완료 · 결과 확인 중',unknown:'결과 확인 필요',delivered:'수신 성공',failed:'발송 실패',cancelled:'발송 취소',review:'예약 변경 · 확인 필요'})[s]||s;}

 var intakePage=1,intakeRequest=0;
 var mismatchReasons={not_found:'입금 내역 없음',amount:'금액 불일치',ambiguous:'일치 내역 여러 건',combined:'이용료와 합산 입금'};
 function refreshIntake(){
  var request=++intakeRequest,filters={status:$('#rf-intake-status').value,q:$('#rf-intake-q').value,page:intakePage};
  return api('/intake',intakePanel.open?filters:null).then(function(r){
   if(request!==intakeRequest)return;
   $('#rf-intake-count').textContent=r.pending+'건';
   if(!intakePanel.open)return;
   $('#rf-intake-message').textContent=(r.items.length?'접수 목록 · '+r.page+'쪽':'조건에 맞는 접수가 없습니다.')+(r.staff_recipients?'':' · 담당자 문자 수신번호 미설정');
   $('#rf-intake-prev').disabled=r.page<=1;$('#rf-intake-next').disabled=!r.has_more;
   $('#rf-intake-table').innerHTML=r.items.length?'<table><thead><tr><th>최종 접수</th><th>예약자·예약번호</th><th>이용일·호점</th><th>입금자명</th><th>보증금</th><th>입금 확인</th><th>환급 상태</th><th>담당자</th><th></th></tr></thead><tbody>'+r.items.map(function(p){
    var stage=p.paid?'입금 완료':mismatchReasons[p.mismatch_code]||(!p.active?'대상 확인':'확인 대기');
    return '<tr><td>'+esc(noticeTime(p.latest_at))+(p.latest_at!==p.submitted_at?' <small>수정</small>':'')+'</td><td><b>'+esc(p.name)+'</b><br><small>'+esc(p.code)+'</small></td><td>'+esc(p.date)+'<br><small>'+esc(p.space)+'</small></td><td>'+esc(p.depositor|| (p.payer_status==='expired'?'조회기간 종료':'미수집'))+'</td><td>'+esc(won(p.amount))+'</td><td>'+esc(stage)+'</td><td>'+esc(status({...p,legacy_returned:p.returned}))+'</td><td>'+esc(p.operator||'–')+'</td><td><button type="button" class="btn btn-light btn-xs" data-refund-code="'+esc(p.code)+'">상세</button></td></tr>';
   }).join('')+'</tbody></table>':'';
  }).catch(function(e){if(request===intakeRequest&&!X.guard(e))$('#rf-intake-message').textContent=e.message;});
 }
 intakePanel.addEventListener('toggle',refreshIntake);
 $('#rf-intake-form').onsubmit=function(e){e.preventDefault();intakePage=1;refreshIntake();};
 $('#rf-intake-status').onchange=function(){intakePage=1;refreshIntake();};
 $('#rf-intake-prev').onclick=function(){if(intakePage>1){intakePage--;refreshIntake();}};
 $('#rf-intake-next').onclick=function(){intakePage++;refreshIntake();};

 var bankCandidates=[];
 function bankCsv(csv){
  var rows=[],row=[],cell='',quoted=false;
  for(var i=0;i<csv.length;i++){
   var c=csv[i];
   if(quoted){if(c==='"'&&csv[i+1]==='"'){cell+='"';i++;}else if(c==='"')quoted=false;else cell+=c;continue;}
   if(c==='"'&&!cell){quoted=true;continue;}
   if(c===','){row.push(cell);cell='';continue;}
   if(c==='\n'||c==='\r'){
    if(c==='\r'&&csv[i+1]==='\n')i++;
    row.push(cell);rows.push(row);row=[];cell='';continue;
   }
   cell+=c;
  }
  if(quoted)throw Error('CSV의 따옴표를 확인해 주세요.');
  if(row.length||cell)rows.push(row.concat(cell));
  return rows.filter(function(r){return r.some(function(v){return v.trim();});});
 }
 function bankLines(csv){
  var rows=bankCsv(csv.replace(/^\uFEFF/,'')),columns;
  for(var index=0;index<Math.min(rows.length,10);index++){
   var header=rows[index].map(function(x){return x.trim().replace(/\s/g,'');});
   var find=function(names){return header.findIndex(function(name){return names.includes(name);});};
   columns={at:find(['거래일시','거래일자','거래일','거래일시(한국시간)']),time:find(['거래시간','시간']),
    name:find(['입금자명','입금자','보낸분','보낸이','의뢰인','거래기록사항','적요']),amount:find(['입금액','입금금액','맡기신금액','입금액(원)']),
    ref:find(['거래번호','거래고유번호','거래ID','거래일련번호'])};
   if(columns.at>=0&&columns.name>=0&&columns.amount>=0)break;
  }
  if(index===Math.min(rows.length,10))throw Error('CSV에 거래일시, 입금자명, 입금액 열이 필요합니다.');
  var lines=[];
  rows.slice(index+1).forEach(function(row){
   var raw=(row[columns.amount]||'').trim().replace(/[,원\s]/g,'');
   if(!raw||raw==='-'||raw==='0')return;
   var at=(row[columns.at]||'').trim().replace(/^(\d{4})[./](\d{1,2})[./](\d{1,2})\.?/,function(_,y,m,d){return y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0');});
   var time=columns.time>=0?(row[columns.time]||'').trim():'';
   if(!at.includes(' ')&&time)at+=' '+time;
   var amount=/^\d+$/.test(raw)?Number(raw):null;
   lines.push({at:at,name:(row[columns.name]||'').trim(),amount:amount,ref:columns.ref>=0?(row[columns.ref]||'').trim():''});
  });
  return lines;
 }
 $('#rf-bank-form').onsubmit=async function(e){
  e.preventDefault();var box=$('#rf-bank-message'),table=$('#rf-bank-preview'),file=$('#rf-bank-file').files[0],button=e.submitter;
  if(!file||!$('#rf-bank-blank').checked)return;
  bankCandidates=[];table.innerHTML='';box.textContent='거래내역을 대조하고 있습니다…';button.disabled=true;
  try{
   if(file.size>1024*1024)throw Error('CSV 파일은 1MB 이하로 선택해 주세요.');
   var bytes=await file.arrayBuffer(),text;
   try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{text=new TextDecoder('euc-kr').decode(bytes);}
   var r=await api('/intake/bank-preview',{blank_account:true,rows:bankLines(text)});
   bankCandidates=r.items;
   var labels={candidate:'일치 후보',ambiguous:'여러 건 일치',used:'연결된 거래',unmatched:'일치 없음',no_reference:'일치 후보 · 거래번호 없음'};
   box.textContent='입금 거래 '+r.items.length+'건을 대조했습니다. 실제 입금 확인 후 저장해 주세요.';
   table.innerHTML='<table><thead><tr><th>거래일시</th><th>입금자명</th><th>입금액</th><th>결과</th><th>예약</th><th></th></tr></thead><tbody>'+r.items.map(function(p,index){
    return '<tr><td>'+esc(p.at)+'</td><td>'+esc(p.name)+'</td><td>'+esc(won(p.amount))+'</td><td>'+esc(labels[p.status])+'</td><td>'+(p.match?esc(p.match.name+' · '+p.match.code):'–')+'</td><td>'+(p.match?'<button type="button" class="btn btn-light btn-xs" data-bank-candidate="'+index+'">예약 확인</button>':'')+'</td></tr>';
   }).join('')+'</tbody></table>';
  }catch(err){if(!X.guard(err))box.textContent=err.message;}
  finally{button.disabled=false;$('#rf-bank-file').value='';}
 };
 $('#rf-bank-preview').addEventListener('click',function(e){
  var button=e.target.closest('[data-bank-candidate]');
  if(button){var match=bankCandidates[Number(button.dataset.bankCandidate)];if(match&&match.match)open(match.match.code,match);}
 });
 function noticeTime(s){var d=new Date(String(s).replace(' ','T')+'Z');if(!Number.isFinite(d.getTime()))return s;var parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d),v={};parts.forEach(function(p){v[p.type]=p.value;});return v.year+'.'+v.month+'.'+v.day+' '+v.hour+':'+v.minute;}
 function reminderSummary(r){var outstanding=(r.pending_count?'<span class="rf-notice-state" data-status="queued">발송 대기·처리 중 '+esc(r.pending_count)+'건</span>':'')+(r.check_count?'<span class="rf-notice-state" data-status="unknown">결과 확인 필요 '+esc(r.check_count)+'건</span>':'');return '<div class="rf-notice-summary"><b>계좌 등록 요청 알림톡</b>'+(outstanding?'<div class="rf-notice-outstanding"><strong>미완료 이력</strong>'+outstanding+'<small>최근 결과와 별개로 남아 있는 요청입니다. 중복 발송이 제한됩니다.</small></div>':'')+'<dl><div><dt>마지막 요청</dt><dd>'+esc(r.last_requested_at?noticeTime(r.last_requested_at):'요청 이력 없음')+'</dd></div><div><dt>누적 횟수</dt><dd class="rf-notice-count"><span>요청 '+esc(r.request_count)+'회</span><span>수신 성공 '+esc(r.delivered_count)+'회</span></dd></div><div><dt>최근 결과</dt><dd><span class="rf-notice-state" data-status="'+esc(r.last_status||'none')+'">'+esc(r.last_status?noticeStatus(r.last_status):'미발송')+'</span></dd></div>'+(r.last_at?'<div><dt>결과 갱신</dt><dd>'+esc(noticeTime(r.last_at))+'</dd></div>':'')+'</dl>'+(r.last_error?'<p class="rf-error">'+esc(r.last_error)+'</p>':'')+'<p class="rf-small">'+esc(r.reason||'계좌 미등록 · 계좌 안내 재요청 가능')+'</p></div>';}
 function row(p){return '<article class="rf-row">'+(p.reminder?'<label class="chk rf-reminder-choice"><input type="checkbox" data-rf-reminder="'+esc(p.code)+'"'+(!p.reminder.eligible?' disabled':'')+'>'+esc(p.name)+' 계좌 요청 선택</label>':'')+'<div class="rf-row-head"><h2>'+esc(p.name)+' <span class="tag-sp">'+esc(p.space)+'</span></h2><span class="rf-tag '+(p.state==='completed'||p.legacy_returned?'ok':p.state==='hold'?'warn':'')+'">'+esc(status(p))+'</span></div><p>이용일 '+esc(p.date)+' · 환급 예정 '+esc(p.refund_date||'이용 시간 확인 필요')+'<br>'+esc(p.code)+' · '+esc(p.phone)+'</p><div class="rf-stats"><span>'+esc(p.paid?'보증금 입금 확인':'입금 확인 전')+'</span><span>'+esc(p.payment_method==='card'?'카드':p.registered?p.bank+' '+p.account_mask:p.payment_method==='bank'?'계좌이체 · 계좌 미등록':p.purged?'계좌 보유기간 종료':'계좌 미등록')+(p.account_version>1?' · 변경 이력 있음':'')+'</span><b>'+esc(won(p.refund_amount))+'</b></div>'+(p.reminder?reminderSummary(p.reminder):'')+'<div class="rf-actions">'+(p.reminder&&p.reminder.check_count?'<button type="button" class="btn btn-light rf-result-button" data-rf-result="'+esc(p.code)+'">발송 결과 다시 조회</button>':'')+'<button type="button" class="btn btn-light btn-sm" data-refund-code="'+esc(p.code)+'">환급 상세</button> '+(p.reminder?'<button type="button" class="btn btn-primary btn-sm" data-rf-remind="'+esc(p.code)+'"'+(!p.reminder.eligible?' disabled':'')+'>계좌 요청 다시 보내기 · 미리보기</button>':'')+'</div></article>';}
 function load(){refreshIntake();var filter=$('#rf-reminder-status').value,tracking=['pending','needs_check'].includes(filter);$('#rf-reminder-selection').hidden=tracking;$('#rf-reminder-filter-help').textContent=filter==='pending'?'발송 대기 또는 처리 중인 요청이 남아 있는 고객입니다. 결과 확인 후 목록을 새로고침해 주세요.':filter==='needs_check'?'접수 결과·예약 변경을 확인해야 하는 요청이 남아 있는 고객입니다. 고객 카드의 미완료 이력을 먼저 확인해 주세요.':'';var id=++requestId;selected.clear();items=[];reminderCount();$('#rf-list').innerHTML='<p role="status">고객 목록을 불러오고 있습니다…</p>';$('#rf-error').hidden=true;$('#rf-stats').textContent='목록을 불러오고 있습니다…';var params=new URLSearchParams();['filter','due','q','from','to'].forEach(function(k){params.set(k,$('#rf-'+k).value);});params.set('reminder_status',$('#rf-reminder-status').value);return ($('#rf-filter').value==='missing'?noticeApi('?'+params):api('?'+params)).then(function(r){if(id!==requestId)return;items=r.items;$('#rf-reminder-tools').hidden=$('#rf-filter').value!=='missing';reminderCount();$('#rf-list').innerHTML=items.length?items.map(row).join(''):($('#rf-filter').value==='missing'?'<div class="empty"><p>현재 발송 상태·검색 조건에 맞는 계좌 미등록 고객이 없습니다.</p><p>처리 상태가 바뀐 고객은 현재 필터에서 제외될 수 있습니다. 전체 목록에서 최신 상태를 확인해 주세요.</p><button type="button" class="btn btn-light" id="rf-reminder-all">전체 계좌 미등록 고객 보기</button></div>':'<div class="empty">해당하는 예약이 없습니다. 전체 예약 또는 다른 날짜로 검색해 주세요.</div>');$('#rf-stats').textContent=items.length+'건 · 목록 내 미완료 환급 예정액 '+won(items.filter(function(p){return p.state!=='completed'&&!p.legacy_returned;}).reduce(function(n,p){return n+p.refund_amount;},0))+(r.truncated?' · 결과가 많아 1,000건까지만 표시합니다. 이용일을 좁혀 주세요.':'');$('#rf-config').textContent=r.key_ready?'계좌 암호화 설정 완료 · 계좌는 기간이 지나도 지우지 않고 암호화해 보관합니다':'계좌 암호화 키가 준비되지 않았습니다. 운영 설정 후 링크를 발급할 수 있습니다.';return true;}).catch(function(e){fail(e);return false;});}
 var reminderModal=document.createElement('dialog');reminderModal.className='rf-modal adm-pop adm-pop-confirm';reminderModal.id='rf-reminder-dialog';reminderModal.setAttribute('aria-labelledby','rf-reminder-title');reminderModal.innerHTML='<div class="rf-modal-head"><h2 id="rf-reminder-title">환급 계좌 등록 요청 미리보기</h2><button class="btn btn-light" type="button" id="rf-reminder-close">닫기</button></div><div class="rf-detail"><p class="rf-small">선택한 고객에게만 기존 승인 문구로 안내합니다. 전용 계좌 등록 링크는 발송할 때 연결하며, 이미 등록된 고객은 발송 직전에 제외합니다. 고객 발송은 09:00–21:00에 진행됩니다.</p><p id="rf-reminder-error" class="rf-error" role="alert" hidden></p><div id="rf-reminder-items"></div><label class="chk rf-reminder-choice" id="rf-reminder-confirm-wrap"><input type="checkbox" id="rf-reminder-confirm">표시된 고객·수신번호·안내 문구를 확인했습니다.</label><button class="btn btn-primary rf-main-action" id="rf-reminder-send" type="button" disabled>확인한 고객에게 계좌 등록 요청</button><button class="btn btn-light rf-main-action" id="rf-reminder-history" type="button" hidden>발송 이력 보기</button></div>';document.body.appendChild(reminderModal);
 function reminderCount(){$('#rf-reminder-count').textContent=selected.size+'명 선택';$('#rf-reminder-preview').disabled=!selected.size;$('#rf-reminder-select').disabled=!items.some(function(p){return p.reminder&&p.reminder.eligible;});}
 function reminderFail(e){if(X.guard(e)){reminderModal.close();return;}var box=$('#rf-reminder-error');box.hidden=false;box.textContent=e.message||'계좌 안내를 준비하지 못했습니다.';box.scrollIntoView({block:'nearest'});}
 function reminderClose(){if(reminderSending)return;++reminderRequest;reminderModal.close();reminder=null;}
 function reminderPreview(codes){
  var id=++reminderRequest;reminder=null;$('#rf-reminder-error').hidden=true;$('#rf-reminder-items').textContent='최신 계좌 등록 여부와 발송 이력을 확인하고 있습니다…';$('#rf-reminder-confirm').checked=false;$('#rf-reminder-confirm-wrap').hidden=false;$('#rf-reminder-send').hidden=false;$('#rf-reminder-send').disabled=true;$('#rf-reminder-history').hidden=true;reminderModal.showModal();
  noticeApi('/preview',{codes:codes}).then(function(r){if(id!==reminderRequest||!reminderModal.open)return;reminder=r;$('#rf-reminder-items').innerHTML=r.items.map(function(p){return '<article class="rf-reminder-preview"><h3>'+esc(p.name)+'</h3><p>'+esc(p.phone)+' · '+esc(p.date)+'<br>'+esc(p.code)+'</p><pre>'+esc(p.message)+'</pre><p class="rf-small">버튼: '+esc(p.button_name)+' · 예약자 전용 링크</p></article>';}).join('')+r.excluded.map(function(p){return '<p class="rf-error">'+esc(p.code)+' · 제외: '+esc(p.reason)+'</p>';}).join('')+(!r.items.length?'<p class="rf-small">지금 요청할 수 있는 고객이 없습니다. 최신 목록을 확인해 주세요.</p>':'');$('#rf-reminder-send').textContent='확인한 '+r.items.length+'명에게 계좌 등록 요청';}).catch(reminderFail);
 }
 view.addEventListener('click',async function(e){var b=e.target.closest('[data-rf-result]');if(!b||b.disabled)return;b.disabled=true;b.textContent='결과 조회 중…';b.setAttribute('aria-busy','true');var code=b.dataset.rfResult,box=$('#rf-refresh-result');box.hidden=false;box.textContent='기존 알림톡의 발송 결과를 조회하고 있습니다… 새 메시지는 발송하지 않습니다.';
  try{var r=await noticeApi('/refresh',{code:code});var loaded=await load();box.textContent=code+' · '+(r.items.length?r.items.map(function(p){return noticeStatus(p.status)+': '+p.reason;}).join(' / '):'다시 조회할 미완료 발송 이력이 없습니다.')+(loaded?' 목록을 최신 상태로 갱신했습니다. 미완료 이력이 없어진 고객은 결과 확인 필요 목록에서 제외됩니다.':' 조회는 완료했지만 목록을 불러오지 못했습니다. 새로고침해 주세요.')+(r.truncated?' · 이력이 많아 20건까지 조회했습니다. 남은 이력은 보증금 안내 내역에서 확인해 주세요.':'');}
  catch(err){box.textContent='발송 결과를 갱신하지 못했습니다. '+(err.message||'잠시 후 다시 조회해 주세요.');if(X.guard(err))box.hidden=true;}
  finally{b.disabled=false;b.textContent='발송 결과 다시 조회';b.removeAttribute('aria-busy');if(!box.hidden){box.focus({preventScroll:true});box.scrollIntoView({block:'nearest',behavior:'instant'});}}
 });
 $('#rf-reminder-status').onchange=load;
 $('#rf-missing').onclick=function(){$('#rf-filter').value='missing';$('#rf-reminder-status').value='all';$('#rf-due').value='';load();};
 $('#rf-reminder-preview').onclick=function(){reminderPreview(Array.from(selected));};
 $('#rf-reminder-select').onclick=function(){selected=new Set(items.filter(function(p){return p.reminder&&p.reminder.eligible;}).slice(0,20).map(function(p){return p.code;}));view.querySelectorAll('[data-rf-reminder]').forEach(function(c){c.checked=selected.has(c.dataset.rfReminder);});reminderCount();};
 view.addEventListener('change',function(e){var c=e.target.closest('[data-rf-reminder]');if(!c)return;if(c.checked){if(selected.size>=20){c.checked=false;M.toast('한 번에 20명까지 선택해 주세요.');return;}selected.add(c.dataset.rfReminder);}else selected.delete(c.dataset.rfReminder);reminderCount();});
 view.addEventListener('click',function(e){if(e.target.closest('#rf-reminder-all')){$('#rf-reminder-status').value='all';load();return;}var b=e.target.closest('[data-rf-remind]');if(b)reminderPreview([b.dataset.rfRemind]);});
 $('#rf-reminder-confirm').onchange=function(){$('#rf-reminder-send').disabled=!this.checked||!reminder||!reminder.items.length;};
 $('#rf-reminder-send').onclick=async function(){
  if(reminderSending||!reminder||!$('#rf-reminder-confirm').checked)return;reminderSending=true;this.disabled=true;$('#rf-reminder-close').disabled=true;$('#rf-reminder-confirm').disabled=true;
  try{var r=await noticeApi('/send',{preview_id:reminder.preview_id,confirm_send:true});$('#rf-reminder-items').innerHTML='<h3>계좌 등록 요청 '+r.items.length+'건 준비'+(r.duplicate?' · 중복 요청 없이 이전 결과 확인':'')+'</h3>'+r.items.map(function(p){return '<p>'+esc(p.booking_code)+' · '+esc(noticeStatus(p.status))+'</p>';}).join('')+r.excluded.map(function(p){return '<p class="rf-error">'+esc(p.code)+' · 제외: '+esc(p.reason)+'</p>';}).join('')+'<p class="rf-small">발송 대기 등록과 실제 수신 성공은 다릅니다. 이력에서 최종 결과를 확인해 주세요.</p>';$('#rf-reminder-confirm-wrap').hidden=true;$('#rf-reminder-send').hidden=true;$('#rf-reminder-history').hidden=false;load();}
  catch(e){reminderFail(e);}finally{reminderSending=false;$('#rf-reminder-close').disabled=false;$('#rf-reminder-confirm').disabled=false;if(!$('#rf-reminder-send').hidden)this.disabled=false;}
 };
 $('#rf-reminder-close').onclick=reminderClose;reminderModal.addEventListener('cancel',function(e){e.preventDefault();reminderClose();});$('#rf-reminder-history').onclick=function(){reminderClose();X.go('deposit-notifications');};
 var required='<span class="rf-required">필수</span>';
 function field(label,name,value,type,extra,req){return '<label class="rf-field"><span class="rf-label">'+label+(req?required:'')+'</span><input class="input" name="'+name+'" type="'+(type||'text')+'" value="'+esc(value)+'" '+(extra||'')+(req?' required aria-required="true"':'')+'></label>';}
 function check(label,name,checked,disabled,req){return '<label class="chk rf-check"><input type="checkbox" name="'+name+'"'+(checked?' checked':'')+(disabled?' disabled':'')+(req?' required aria-required="true"':'')+'><span>'+label+(req?required:'')+'</span></label>';}
 function textarea(label,name,value,max,disabled,req){return '<label class="rf-field rf-wide"><span class="rf-label">'+label+(req?required:'')+'</span><textarea class="textarea" name="'+name+'" maxlength="'+max+'"'+(disabled?' disabled':'')+(req?' required aria-required="true"':'')+'>'+esc(value)+'</textarea></label>';}
 function requirements(p){return [[p.paid,'보증금 입금 확인 저장'],[p.ended,'이용 종료'],[p.inspected,'시설 확인 저장'],[!!p.operator,'처리 담당자 저장'],[p.registered||p.refund_amount===0,p.refund_amount===0?'전액 차감 정산':'고객 환급 계좌 등록']];}
 function syncDeduction(){var area=$('#rf-deduction-fields'),input=$('#rf-fields [name="deduction"]');if(!area||!input)return;var on=Number(input.value)>0;area.hidden=!on;area.querySelectorAll('textarea,input').forEach(function(el){el.disabled=input.disabled||!on;el.required=on;el.setAttribute('aria-required',String(on));});}
 function paymentMethod(p){
  var method=p.payment_method,card=method==='card',tx=p.transaction_no;
  var label=card?'카드':method==='bank'?'계좌이체':'미기록';
  var cardState=card?'<p class="rf-small">'+(p.state==='completed'?'카드 취소 완료 · '+esc(won(p.refund_amount)):
   tx?(p.card_cancellation_received?'카드 취소 통보 수신 · 전체 취소 금액 확인 중':'페이앱 취소 통보 대기'):'페이앱 원거래 미연결')+'</p>':'';
  var form=p.method_editable?'<div class="rf-stack"><label class="rf-field"><span class="rf-label">결제수단</span><select class="select" name="payment_method"><option value="">선택해 주세요</option>'+[['bank','계좌이체'],['card','카드']].map(function(a){return '<option value="'+a[0]+'"'+(a[0]===method?' selected':'')+'>'+a[1]+'</option>';}).join('')+'</select></label>'
   +'<div class="rf-stack" id="rf-card-fields"'+(card?'':' hidden')+'><p class="rf-small">자동 연동하려면 보증금 단독 페이앱 거래를 연결하세요. 영수증의 결제요청번호와 보증금 '+esc(won(p.amount))+'을 대조해 주세요.</p>'
   +'<label class="rf-field"><span class="rf-label">페이앱 판매자 계정</span><select class="select" name="payapp_account"><option value="">연결 안 함</option>'+p.payapp_accounts.map(function(a){return '<option value="'+esc(a.id)+'"'+(a.id===p.payapp_account?' selected':'')+'>'+esc(a.label)+'</option>';}).join('')+'</select></label>'
   +field('페이앱 결제요청번호','transaction_no',tx,'text','inputmode="numeric" maxlength="30"')
   +check('보증금 단독 거래인지 확인했고 결제요청번호와 금액을 대조했습니다.','confirm_transaction',false,false,false)+'</div>'
   +'<button class="btn btn-primary rf-main-action" type="button" data-rfact="payment-method">결제수단 저장</button></div>':'';
  return '<section class="rf-section"><h3>보증금 결제수단 · '+label+'</h3>'+cardState+form+'</section>';
 }
 function intakeDetail(p){
  if(!p.intake)return '';
  var guidance=p.intake.mismatch_code?'<p class="rf-small">최근 확인 결과 · '+esc(mismatchReasons[p.intake.mismatch_code]||'확인 필요')+'</p>':'';
  var form=!p.paid&&p.state==='pending'&&['confirmed','completed'].includes(p.booking_status)?
   '<p class="rf-small">블랭크 계좌에서 실제 입금자와 거래액을 확인해 주세요. 합산·분할 입금 또는 일치 후보가 여러 건이면 확인 필요로 남겨 주세요.</p>'
   +field('은행에서 확인한 보증금액 (원)','intake_received','','number','min="1" max="10000000" step="1"')
   +check('블랭크 계좌의 실제 입금 내역을 확인했습니다.','confirm_bank_deposit',false,false,true)
   +'<button type="button" class="btn btn-primary" data-rfact="intake-confirm">입금 완료 저장</button>'
   +'<div class="rf-actions"><select name="intake_mismatch" class="select" aria-label="확인 필요 사유"><option value="">확인 필요 사유</option>'+Object.keys(mismatchReasons).map(function(code){return '<option value="'+esc(code)+'">'+esc(mismatchReasons[code])+'</option>';}).join('')+'</select><button type="button" class="btn btn-light" data-rfact="intake-mismatch">확인 필요 저장</button></div>':'';
  return '<section class="rf-section"><h3>보증금 입금 대조</h3><p>고객이 입력한 입금자명 <b>'+esc(p.intake.depositor)+'</b> · 보증금 '+esc(won(p.amount))+'</p>'+guidance+form+'</section>';
 }
 function detail(p){
  current=p;dirty=false;var done=p.state==='completed'||p.legacy_returned,editable=p.has_record&&p.state==='pending'&&!done,needs=requirements(p),ready=needs.every(function(x){return x[0];}),card=p.payment_method==='card';
  var canConfirmDeposit=!done&&['confirmed','completed'].includes(p.booking_status)&&(!p.has_record||editable);
  $('#rf-detail').innerHTML='<h2>'+esc(p.name)+' · '+esc(p.space)+'</h2><p class="rf-small">'+esc(p.code)+' · '+esc(p.phone)+'<br>이용일 '+esc(p.date)+' · 환급 예정일 '+esc(p.refund_date||'예약의 이용 시간을 먼저 확인해 주세요.')+'</p><div class="rf-callout"><b>'+esc(status(p))+'</b><br>'+esc(p.paid?'보증금 입금 확인 완료':'보증금 입금 확인 전')+' · '+esc(card?'카드 결제':p.registered?p.bank+' '+p.account_mask:p.purged?'계좌 보유기간 종료':'환급 계좌 미등록')+(p.account_version>1?'<br><b>고객이 계좌를 변경한 이력이 있습니다.</b>':'')+'</div><p id="rf-detail-error" class="rf-error" role="alert" hidden></p>'
   +paymentMethod(p)+(!card?intakeDetail(p):'')
   +(!card?(
   (!done?'<div class="rf-actions"><button type="button" class="btn btn-primary btn-sm" data-rfact="link">고객 전용 링크 복사</button><button type="button" class="btn btn-light btn-sm" data-rfact="message">고객 안내문 복사</button>'+(p.has_record&&p.state!=='processing'?'<button type="button" class="btn btn-light btn-sm" data-rfact="rotate-link">기존 링크 폐기·재발급</button>':'')+'</div><div id="rf-link-result" class="rf-small"></div>':'')
   +(p.registered?'<div class="rf-actions"><button type="button" class="btn btn-light btn-sm" data-rfact="reveal">은행·전체 계좌·예금주 확인</button><button type="button" class="btn btn-light btn-sm" data-rfact="copy-account">계좌번호 복사</button></div><div id="rf-revealed" class="rf-callout" hidden></div>':'')
   +(canConfirmDeposit&&(p.paid||!p.intake)?'<section class="rf-section"><h3>1. 보증금 입금 확인 '+required+'</h3>'+(p.paid?'<p class="rf-small rf-success">입금 확인이 저장되어 있습니다.</p>':'<p class="rf-small">계좌 등록과 입금 확인은 별개입니다. 은행에서 실제 입금을 확인한 뒤 저장해 주세요.</p>'+check('실제 보증금 입금을 확인했습니다.','confirm_deposit_paid',false,false,true)+'<div class="rf-actions"><button type="button" class="btn btn-light" data-rfact="deposit-paid">입금 확인 저장</button><button type="button" class="btn btn-light" data-rfact="deposit-paid-silent">알림톡 없이 입금 확인 저장</button></div>')+'</section>':'')
   +(p.has_record?'<section class="rf-section"><h3>2. 금액·시설 확인</h3><p class="rf-small">필수 항목을 입력한 뒤 저장해 주세요. 차감이 없으면 0원을 입력합니다.</p><div class="rf-fields" id="rf-fields">'+field('보증금액 (원)','amount',p.amount,'number','min="0" max="10000000" step="1"'+(!editable?' disabled':''),true)+field('차감액 (원)','deduction',p.deduction,'number','min="0" max="10000000" step="1"'+(!editable?' disabled':''),true)+'<div id="rf-deduction-fields" class="rf-wide rf-stack">'+textarea('차감 사유','deduction_reason',p.deduction_reason,500,!editable,true)+check('차감 사유와 금액을 고객에게 사전 안내했습니다.','deduction_notified',p.deduction_notified,!editable,true)+'</div><div class="rf-wide">'+field('처리 담당자','operator',p.operator,'text','maxlength="40"'+(!editable?' disabled':''),true)+'</div><div class="rf-wide">'+check('이용 종료 후 시설 상태와 정리를 확인했습니다.','inspected',p.inspected,!editable,true)+'</div>'+textarea('운영 메모 (선택)','note',p.note,1000,!editable,false)+'</div><div class="rf-callout rf-amount"><span>최종 환급액</span><b>'+esc(won(p.refund_amount))+'</b>'+(p.completed_at?'<small>완료 기록 '+esc(p.completed_at)+' UTC</small>':'')+'</div>'+(editable?'<button type="button" class="btn btn-primary rf-main-action" data-rfact="settlement">금액·시설 확인 저장</button>':'')+'</section>':'<p class="rf-small">고객 전용 링크를 발급하면 예약별 환급 관리가 시작됩니다. 아직 고객에게 발송되지는 않습니다.</p>')
   +(editable?'<section class="rf-section"><h3>3. 송금 처리 시작</h3><ul class="rf-checklist">'+needs.map(function(x){return '<li class="'+(x[0]?'is-done':'is-missing')+'"><span>'+esc(x[1])+'</span><b>'+(x[0]?'확인 완료':'확인 필요')+'</b></li>';}).join('')+'</ul>'+(!ready?'<p class="rf-small">위의 확인 필요 항목을 완료하면 송금을 시작할 수 있습니다.</p>':'')+check('입금·시설·차감 안내를 확인했고, 지금 은행 송금을 처리하겠습니다.','confirm_start',false,false,true)+'<button type="button" class="btn btn-primary rf-main-action" data-rfact="claim"'+(!ready?' disabled':'')+'>송금 처리 시작 · 계좌 수정 잠금</button></section>':'')
   +(p.state==='processing'?'<section class="rf-section"><h3>3. 실제 송금·완료 기록</h3><div class="rf-callout">고객의 계좌 수정과 다른 화면의 중복 처리가 잠겨 있습니다. 은행에서 계좌·예금주·금액을 확인하고 직접 송금해 주세요. <b>결과가 불확실하면 완료 처리하지 말고 보류하세요.</b></div><div class="rf-stack">'+field('실제 송금액 재입력 (원)','paid_amount','','number','min="0" max="10000000" step="1"',true)+field('은행 이체 식별번호·메모 (선택)','reference','','text','maxlength="100"')+check('은행 화면의 예금주와 위 계좌 정보를 대조했습니다. (환급액 0원은 차감 내역 대조)','confirm_payee',false,false,true)+check('은행 송금 성공을 확인했습니다. (환급액 0원은 전액 차감 정산 확인)','confirm_transfer',false,false,true)+'</div><button type="button" class="btn btn-primary rf-main-action" data-rfact="complete">'+(p.refund_amount===0?'전액 차감 정산 완료':'송금 확인 · 환급 완료 기록')+'</button></section>':'')
   +(p.can_resume&&!done?'<details class="rf-section"><summary>로그인 만료·담당자 변경 시 처리 이어받기</summary><p class="rf-small">은행의 기존 송금 결과를 먼저 확인해 주세요. 송금 성공 건에는 다시 송금하지 말고 완료 기록만 진행하세요.</p><div class="rf-stack">'+field('이어받을 담당자','operator_resume','','text','maxlength="40"',true)+textarea('이어받기 사유','resume_reason','',500,false,true)+check('은행의 기존 송금 결과와 처리 내역을 대조했습니다.','confirm_reconciled',false,false,true)+'</div><button type="button" class="btn btn-light rf-main-action" data-rfact="resume">수정 잠금을 유지하고 처리 이어받기</button></details>':'')
   +(!done&&p.has_record?'<details class="rf-section"><summary>보류·오류 복구</summary><p class="rf-small">송금 결과가 불명확하면 보류 상태를 유지하세요. 대기로 복구하면 고객이 계좌를 다시 수정할 수 있습니다.</p>'+textarea('처리 사유 (보류·복구 시)','reason','',500,false,true)+'<button type="button" class="btn btn-light rf-main-action" data-rfact="hold">확인 필요로 보류</button><div class="rf-restore">'+check('은행에서 송금되지 않았음을 확인했습니다. (대기로 복구 시)','confirm_not_transferred',false,false,true)+'<button type="button" class="btn btn-light rf-main-action" data-rfact="release">대기로 복구 · 시설 재확인</button></div></details>':'')
   ):'')
   +'<details class="mt-3"><summary>처리 이력</summary><button type="button" class="btn btn-light btn-sm mt-2" data-rfact="history">이력 조회</button><div class="rf-history" id="rf-history"></div></details>';
  syncDeduction();
 }
 function open(code,bankMatch){
  if(busy)return;
  api('/bookings/'+encodeURIComponent(code)).then(function(r){
   detail(r.item);
   if(bankMatch&&!current.paid&&current.intake){
    current.bankEvidence=bankMatch.evidence;
    var input=$('#rf-detail [name="intake_received"]');
    if(input){
     input.value=bankMatch.amount;
     var hint=document.createElement('p');hint.className='rf-callout';
     hint.textContent='대조한 거래 '+bankMatch.at+' · '+bankMatch.name+' · '+won(bankMatch.amount)+(bankMatch.evidence?'':' · 거래번호 없음, 수동 확인');
     input.closest('.rf-field').before(hint);
    }
   }
   if(!modal.open)modal.showModal();
  }).catch(fail);
 }
 function values(){var d={revision:current.revision};$('#rf-detail').querySelectorAll('input[name],textarea[name],select[name]').forEach(function(el){d[el.name]=el.type==='checkbox'?el.checked:el.type==='number'?el.value===''?null:Number(el.value):el.value;});return d;}
 async function copy(text){var ok=await M.copy(text);M.toast(ok?'복사했습니다.':'복사하지 못했습니다. 화면의 내용을 직접 복사해 주세요.');}
 function requireValue(name,ok,message){if(ok)return;var input=$('#rf-detail [name="'+name+'"]');if(input){input.setAttribute('aria-invalid','true');input.focus();}throw Error(message);}
 function validate(act,d){
  if(act==='deposit-paid'||act==='deposit-paid-silent')requireValue('confirm_deposit_paid',d.confirm_deposit_paid===true,'은행에서 실제 보증금 입금을 확인한 뒤 필수 항목을 체크해 주세요.');
  if(act==='settlement'){
   requireValue('amount',Number.isSafeInteger(d.amount)&&d.amount>=0&&d.amount<=10000000,'보증금액을 0~10,000,000원 사이의 정수로 입력해 주세요.');
   requireValue('deduction',Number.isSafeInteger(d.deduction)&&d.deduction>=0&&d.deduction<=d.amount,'차감액을 입력해 주세요. 차감이 없으면 0원이며, 보증금액을 넘을 수 없습니다.');
   requireValue('operator',!!d.operator.trim(),'처리 담당자 이름은 필수입니다.');
   if(d.deduction>0){requireValue('deduction_reason',!!d.deduction_reason.trim(),'차감 시 차감 사유를 입력해 주세요.');requireValue('deduction_notified',d.deduction_notified,'차감 사유와 금액을 고객에게 사전 안내했는지 확인해 주세요.');}
  }
  if(act==='claim')requireValue('confirm_start',d.confirm_start===true,'송금 처리 시작 전 필수 확인 항목을 체크해 주세요.');
  if(act==='complete'){
   requireValue('paid_amount',d.paid_amount===current.refund_amount,'실제 송금액을 최종 환급액과 동일하게 입력해 주세요.');
   requireValue('confirm_payee',d.confirm_payee===true,'예금주와 계좌 정보를 대조한 뒤 필수 항목을 체크해 주세요.');
   requireValue('confirm_transfer',d.confirm_transfer===true,'은행의 송금 성공을 확인한 뒤 필수 항목을 체크해 주세요.');
  }
 }
 $('#rf-detail').addEventListener('change',function(e){
  if(e.target.name==='payment_method')$('#rf-card-fields').hidden=e.target.value!=='card';
 });
 $('#rf-detail').addEventListener('input',function(e){e.target.removeAttribute('aria-invalid');if(e.target.closest('#rf-fields')){dirty=true;syncDeduction();var a=$('#rf-fields [name="amount"]'),d=$('#rf-fields [name="deduction"]'),n=Number(a.value)-Number(d.value);if(a.value!==''&&d.value!==''&&Number.isSafeInteger(n)&&n>=0)$('#rf-detail .rf-amount b').textContent=won(n);}});
 $('#rf-detail').addEventListener('click',async function(e){var b=e.target.closest('[data-rfact]');if(!b||busy)return;var act=b.dataset.rfact,code=current.code,data=values();$('#rf-detail-error').hidden=true;
  if(['claim','complete','link','message','rotate-link','deposit-paid','deposit-paid-silent','payment-method','intake-confirm','intake-mismatch'].includes(act)&&dirty){fail(Error('수정한 금액·시설 확인 내용을 먼저 저장해 주세요.'));return;}
  if(act==='rotate-link'&&!confirm('기존 고객 링크를 사용할 수 없게 바꾸고 새 링크를 발급할까요? 기존 계좌 등록 정보는 유지됩니다.'))return;
  busy=true;b.disabled=true;
  try{
   validate(act,data);
   if(act==='payment-method'){
    var saved=await api('/bookings/'+code+'/payment-method',{revision:current.revision,method_version:current.payment_method_version,
     payment_method:data.payment_method,payapp_account:data.payapp_account,transaction_no:data.transaction_no,confirm_transaction:data.confirm_transaction});
    detail(saved.item);if(X.current()==='deposit-refunds')load();
    window.dispatchEvent(new CustomEvent('admin-deposit-method-saved'));M.toast('보증금 결제수단을 저장했습니다.');return;
   }
   if(act==='intake-confirm'||act==='intake-mismatch'){
    var confirmIntake=act==='intake-confirm';
    if(confirmIntake){
     requireValue('intake_received',Number.isInteger(data.intake_received)&&data.intake_received===current.amount,'은행에서 확인한 보증금액을 입력해 주세요.');
     requireValue('confirm_bank_deposit',data.confirm_bank_deposit===true,'은행에서 실제 입금을 확인해 주세요.');
    }else requireValue('intake_mismatch',!!data.intake_mismatch,'확인 필요 사유를 선택해 주세요.');
    await api('/bookings/'+code+'/intake-review',{action:confirmIntake?'confirm':'mismatch',reason:data.intake_mismatch,
     received:data.intake_received,bank_confirmed:data.confirm_bank_deposit,evidence:current.bankEvidence,revision:current.revision,account_version:current.account_version});
    detail((await api('/bookings/'+code)).item);load();M.toast(confirmIntake?'보증금 입금 완료로 저장했습니다.':'확인 필요로 저장했습니다.');return;
   }
   if(act==='deposit-paid'||act==='deposit-paid-silent'){
    var silent=act==='deposit-paid-silent';
    var receipt=await X.A('/bookings/'+encodeURIComponent(code)+'/deposit-paid',{method:'PUT',body:{paid:true,notify:!silent}});
    var refreshed=await api('/bookings/'+code);detail(refreshed.item);load();
    M.toast(silent?'새 알림톡 없이 입금 확인을 저장했습니다.':'보증금 입금 확인을 저장했습니다.');
    if(receipt.previously_processing)fail(Error('이미 처리 중이던 알림톡이 있습니다. 보증금 알림톡에서 기존 발송 결과를 확인해 주세요.'));
    return;
   }
   var r;if(act==='history'){r=await api('/bookings/'+code+'/history');$('#rf-history').textContent=r.items.map(function(h){return h.created_at+' UTC · '+h.actor+' · '+h.kind+'\n'+h.detail;}).join('\n\n')||'아직 처리 이력이 없습니다.';return;}
   if(act==='reveal'||act==='copy-account'){r=await api('/bookings/'+code+'/reveal',{revision:current.revision});var box=$('#rf-revealed');box.hidden=false;box.innerHTML='<b>'+esc(r.account.bank_name)+'</b><div class="rf-account-reveal">'+esc(r.account.account)+'</div><span>예금주 '+esc(r.account.holder)+'</span><p class="rf-small">은행의 예금주 조회 결과와 대조해 주세요.</p>';if(act==='copy-account')await copy(r.account.account);return;}
   if(act==='message'||act==='link'||act==='rotate-link'){
    r=await api('/bookings/'+code+'/'+(act==='rotate-link'?'rotate-link':'link'),{revision:current.revision,confirm_revoke:act==='rotate-link'});detail(r.item);var text=act==='message'?'[메가스팟 보증금 환급 계좌 등록]\n'+r.item.name+'님, 보증금 환급을 위해 아래 예약자 전용 링크에서 은행·계좌번호·예금주를 등록해 주세요.\n이용일: '+r.item.date+'\n환급 예정일: '+(r.item.refund_date||'관리자 확인 후 안내')+'\n'+r.url+'\n예약 담당자 전용 링크이므로 다른 분께 공유하지 말아 주세요.':r.url;await copy(text);var out=$('#rf-link-result');out.textContent=act==='message'?'안내문과 전용 링크를 복사했습니다. 고객에게 직접 전달해 주세요.':'전용 링크를 고객에게 직접 전달해 주세요.';var input=document.createElement('input');input.className='input';input.readOnly=true;input.value=r.url;input.setAttribute('aria-label','예약자 전용 안내 링크');out.appendChild(input);load();return;
   }
   if(act==='complete'&&data.paid_amount===null)throw Error('은행에서 실제 송금한 금액을 입력해 주세요.');
   if(act==='resume'){data.operator=data.operator_resume;data.reason=data.resume_reason;}
   r=await api('/bookings/'+code+'/'+act,data);detail(r.item);load();M.toast(act==='claim'?'계좌 수정이 잠겼습니다. 은행에서 직접 송금해 주세요.':act==='complete'?'환급 완료를 기록했습니다.':'저장했습니다.');
  }catch(err){fail(err);}finally{busy=false;b.disabled=false;}
 });
 function close(){if(busy)return;if(dirty&&!confirm('저장하지 않은 수정 내용을 닫을까요?'))return;modal.close();$('#rf-detail').innerHTML='';current=null;dirty=false;}
 $('#rf-close').onclick=close;modal.addEventListener('cancel',function(e){e.preventDefault();close();});modal.addEventListener('close',function(){$('#rf-detail').innerHTML='';});
 document.addEventListener('click',function(e){var b=e.target.closest('[data-refund-code]');if(b){e.preventDefault();e.stopPropagation();open(b.dataset.refundCode);}});
 $('#rf-refresh').onclick=load;$('#rf-search').onclick=load;$('#rf-filter').onchange=load;$('#rf-due').onchange=load;$('#rf-q').onkeydown=function(e){if(e.key==='Enter')load();};$('#rf-open').onclick=function(){var code=$('#rf-code').value.trim().toUpperCase();if(!/^[A-Z0-9-]+$/.test(code)){fail(Error('예약번호를 입력해 주세요.'));return;}open(code);};
 new MutationObserver(function(){if(!document.body.classList.contains('adm-on')){bankCandidates=[];$('#rf-bank-preview').innerHTML='';$('#rf-intake-table').innerHTML='';if(modal.open)modal.close();if(reminderModal.open)reminderClose();$('#rf-detail').innerHTML='';current=null;dirty=false;}}).observe(document.body,{attributes:true,attributeFilter:['class']});
 window.addEventListener('pagehide',function(){if(reminderModal.open)reminderClose();if(modal.open)modal.close();$('#rf-detail').innerHTML='';});
 X.register('deposit-refunds',load);if(location.hash==='#deposit-refunds'&&document.body.classList.contains('adm-on'))X.go('deposit-refunds');
})();
