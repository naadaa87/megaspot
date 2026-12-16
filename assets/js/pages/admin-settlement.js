/* 수납·환불 원본을 보존하고 사유와 함께 정정·취소합니다. 실제 이체는 실행하지 않습니다. */
(function(){
 'use strict';
 var X=window.MEGASPOT_ADMIN,M=window.MEGASPOT,S=window.MEGASPOT_SETTLEMENT,R=window.MEGASPOT_ADMIN_SAVE;if(!X||!M||!S||!R)return;
 var dialog=document.createElement('dialog');dialog.className='rf-modal adm-pop adm-pop-drawer';dialog.id='payment-dialog';
 dialog.innerHTML=`<div class="rf-modal-head"><h2 id="payment-title">이용료 수납·정산</h2><button class="btn btn-light btn-sm" type="button" id="payment-close">닫기</button></div>
 <div class="rf-modal-body"><div id="payment-overview" class="payment-overview"></div>
 <section class="payment-details" id="payment-schedule-section"><h3>이용료 잔금 기한</h3><div class="field-row"><div class="f"><label for="payment-due">잔금 납부일</label><input class="input" type="date" id="payment-due"></div><button class="btn btn-light" id="payment-due-save" type="button">기한 저장</button></div><p class="small muted">기본은 이용일 15일 전이며 그 이후에 확정되면 확정일입니다. 미납 안내는 이용일 22일 전부터 발송합니다. 별도로 지정한 잔금 기한은 7일 전부터 안내합니다.</p><p id="payment-due-status" role="status"></p></section>
 <section id="payment-result" class="payment-result" tabindex="-1" aria-label="합산 입금 처리 결과" hidden>
  <h3>합산 입금 처리 완료</h3><p id="payment-result-summary" aria-live="polite"></p>
  <div class="payment-result-stage"><b>예약확정서</b><span id="payment-document-state"></span><button class="btn btn-light" type="button" id="payment-document">최신 확정서 보기</button></div>
  <div class="payment-result-stage"><b>환급 계좌 등록 알림톡</b><span id="payment-notice-state" aria-live="polite"></span><div class="payment-result-actions"><button class="btn btn-light" type="button" id="payment-notice-refresh">발송 상태 새로고침</button><button class="btn btn-light" type="button" id="payment-notice-history">알림톡 이력 보기</button></div></div>
  <button class="btn btn-light" type="button" id="payment-another">다른 수납·환불 기록</button>
 </section>
 <form id="payment-form"><h3 id="payment-mode">새 완료 내역 기록</h3><p class="small muted" id="payment-inquiry-help" hidden>이미 처리한 입금·환불을 기록하세요. 잘못 입력했다면 아래 수기 기록에서 정정하거나 취소할 수 있습니다.</p><div class="field-row"><div class="f"><label for="payment-kind">기록 종류</label><select class="select" id="payment-kind"><option value="receipt">이용료 입금 완료</option><option value="combined">이용료 + 보증금 합산 입금</option><option value="refund">이용료 환불 완료</option></select></div><div class="f"><label for="payment-amount">처리 금액 (원)</label><input class="input" id="payment-amount" type="number" inputmode="numeric" min="1" step="1" required></div></div>
 <div class="field-row" id="payment-processing-fields" hidden><div class="f"><label for="payment-processing-date">처리일</label><input class="input" id="payment-processing-date" type="date"></div><div class="f"><label for="payment-processing-method">처리 수단</label><select class="select" id="payment-processing-method"><option value="">미확인</option>${S.manualPaymentMethods.map(function(method){return '<option>'+method+'</option>';}).join('')}</select></div><div class="f" id="payment-processing-account-field" hidden><label for="payment-processing-account">계좌 유형 (선택)</label><select class="select" id="payment-processing-account">${S.manualPaymentAccountOptions()}</select></div></div>
 <div class="f"><label for="payment-note">메모 (입금자·환불 사유)</label><input class="input" id="payment-note" maxlength="300"></div>
 <div id="payment-combined" class="payment-combined" hidden><div id="payment-split" aria-live="polite"></div><label class="chk"><input type="checkbox" id="payment-combined-confirm">실제 입금액과 위 이용료·보증금 구분을 확인했습니다.</label></div>
 <div class="f" id="payment-reason-wrap" hidden><label for="payment-reason">정정·취소 사유 (필수)</label><input class="input" id="payment-reason" maxlength="300"></div>
 <div class="payment-actions"><button class="btn btn-primary" id="payment-save" type="submit">완료 내역 기록</button><button class="btn btn-light" type="button" id="payment-new" hidden>새 기록으로 전환</button></div></form>
 <div id="payment-msg" role="status"></div>
 <details class="payment-details" id="payment-history-details"><summary>기존 수납·환불 내역 자세히</summary><button class="btn btn-light btn-sm" type="button" id="payment-refresh">페이앱·수납 내역 새로고침</button><div id="payment-summary"></div><div id="payment-channels"></div><h3>페이앱 자동 수납·환불 <small>읽기 전용 · 최근 결제 90건</small></h3><div id="payment-online"></div><h3>수기 기록 · 정정 이력</h3><div id="payment-history"></div><button class="btn btn-light btn-sm" type="button" id="payment-more" hidden>이전 기록 더 보기</button><button class="btn btn-light btn-sm" type="button" id="payment-cancellation">취소 수수료·환불 정산</button></details>
 <details class="payment-details" id="payment-deposit-help"><summary>수납·보증금 처리 안내</summary><p class="small muted">페이앱은 자동 수납·환불 내역에 없는 거래만 수기로 기록하세요. 별도로 받은 이용료 또는 완료한 계좌 환불을 기록하세요. 보증금을 함께 받았다면 ‘이용료 + 보증금 합산 입금’을 선택하세요. 잘못 입력한 기록은 기존 수납 내역에서 정정·취소할 수 있습니다. 기록 정정·취소는 실제 입금·송금을 되돌리지 않습니다.</p></details></div>`;
 document.body.appendChild(dialog);
 var $=function(s){return dialog.querySelector(s);},state={code:'',inquiry:false,data:null,busy:false,dirty:false,request:0,pending:null,editing:null,result:null};
 var kindLabel=function(k){return k==='receipt'?'입금':'환불';},won=function(n){return Number(n).toLocaleString('ko-KR')+'원';};
 function error(e){if(!X.guard(e))$('#payment-msg').textContent=e.message||'처리하지 못했습니다.';$('#payment-msg').tabIndex=-1;$('#payment-msg').focus();$('#payment-msg').scrollIntoView({block:'nearest'});}
 function settlementPath(suffix){
  return (state.inquiry?'/inquiries/':'/bookings/')+encodeURIComponent(state.code)+'/settlement'+(suffix||'');
 }
 function readOnly(){return state.inquiry&&state.data?.editable===false;}
 function canEditHistory(){return !readOnly()||state.data?.history_editable===true;}
 function formReadOnly(){return readOnly()&&(!state.editing||!canEditHistory());}
 function foodBooking(){return (state.inquiry?state.data?.settlement?.space_id:state.data?.deposit?.space_id)==='food-only';}
 function settlementTitle(){$('#payment-title').textContent=(state.inquiry?'문의 수납·환불 · ':'이용료 수납·정산 · ')+state.code;}
 async function readSettlement(suffix){
  var r=await X.A(settlementPath(suffix));
  if(!state.inquiry||!r.booking_code)return r;
  state.inquiry=false;state.code=r.booking_code;state.data=null;settlementTitle();reset();
  return X.A(settlementPath());
 }
 function saved(){
  window.dispatchEvent(new CustomEvent('admin-settlement-saved',{detail:state.inquiry?{ref:state.code}:{code:state.code}}));
 }
 function editor(){
  var e=state.editing,isVoid=e&&e.action==='void',food=foodBooking(),noDeposit=state.inquiry||food;
  var refundOnly=state.inquiry&&state.data?.refund_only&&!e;
  $('#payment-form').hidden=!!state.result||formReadOnly();
  if(refundOnly)$('#payment-kind').value='refund';
  dialog.classList.toggle('food-payment-dialog',food);
  $('#payment-processing-fields').hidden=!!isVoid;
  $('#payment-processing-account-field').hidden=$('#payment-processing-method').value!=='계좌이체';
  $('#payment-schedule-section').hidden=noDeposit;
  $('#payment-deposit-help').hidden=noDeposit;
  $('#payment-inquiry-help').hidden=!state.inquiry||!!e;
  $('#payment-cancellation').hidden=state.inquiry;
  $('#payment-kind option[value=combined]').hidden=noDeposit;
  $('#payment-kind option[value=receipt]').hidden=!!refundOnly;
  $('#payment-kind option[value=receipt]').disabled=!!refundOnly;
  ['#payment-processing-date','#payment-processing-method','#payment-processing-account'].forEach(function(sel){$(sel).disabled=state.busy||!!isVoid;});
  $('#payment-reason-wrap').hidden=!e;$('#payment-reason').required=!!e;$('#payment-new').hidden=!e;
  $('#payment-new').textContent=readOnly()?'정정 닫기':'새 기록으로 전환';
  $('#payment-mode').textContent=e?(isVoid?'기록 #'+e.id+' 취소':'기록 #'+e.id+' 정정·복원'):({balance:'잔금 입금 기록',refund:'환불 기록'}[state.shortcut]||'새 완료 내역 기록');
  $('#payment-save').textContent=e?(isVoid?'이 기록 취소':'정정 내용 저장'):$('#payment-kind').value==='combined'?'합산 입금 처리 · 계좌 등록 안내':'완료 내역 기록';
  $('#payment-kind option[value=combined]').disabled=noDeposit||!!e||!!state.data?.deposit?.reason;splitView();
  ['#payment-kind','#payment-amount','#payment-note','#payment-combined-confirm'].forEach(function(s){$(s).disabled=state.busy||!!isVoid;});
 }
 function splitView(){
  var kind=$('#payment-kind').value,combined=!state.editing&&kind==='combined',d=state.data&&state.data.deposit;
  $('#payment-combined').hidden=!combined;$('#payment-combined-confirm').required=combined;
  dialog.querySelector('label[for=payment-amount]').textContent=combined?'실제 총 입금액 (이용료 + 보증금 · 원)':kind==='refund'?'이번 환불액 (원)':'이번 입금액 (원)';
  dialog.querySelector('label[for=payment-processing-date]').textContent=kind==='refund'?'환불일':'입금일';
  if(!combined||!d)return;
  var total=Number($('#payment-amount').value),fee=total-d.amount,valid=Number.isSafeInteger(total)&&fee>0&&state.data.settlement.balance!=null&&fee<=state.data.settlement.balance&&!d.reason;
  $('#payment-split').innerHTML='<b>총 입금 '+won(total||0)+'</b><dl><div><dt>이용료 수납</dt><dd>'+won(Math.max(0,fee))+'</dd></div><div><dt>반환 보증금</dt><dd>'+won(d.amount)+'</dd></div></dl><p class="small">'+M.esc(d.reason||(!valid?'총 입금액에서 보증금을 뺀 금액이 남은 이용료 잔금 이내인지 확인해 주세요.':d.automatic?'저장하면 보증금 입금 확인과 최신 수납 내역의 확정서 발급을 함께 처리하고, 환급 계좌 등록 알림톡을 준비합니다. 이미 계좌를 등록한 고객은 재요청하지 않습니다. 발송 시간은 09:00–21:00입니다.':'현재 계좌 등록 알림 자동 발송이 꺼져 있습니다. 입금은 저장되며 계좌 등록 안내는 별도로 전달해 주세요.'))+'</p>';
 }
 $('#payment-processing-method').addEventListener('change',editor);
 $('#payment-kind').addEventListener('change',function(){if(this.value==='combined'&&state.data){$('#payment-amount').value=state.data.settlement.balance+state.data.deposit.amount;$('#payment-combined-confirm').checked=false;}editor();});
 $('#payment-amount').addEventListener('input',function(){$('#payment-combined-confirm').checked=false;splitView();});
 function resultView(){
  var r=state.result;$('#payment-result').hidden=!r;$('#payment-form').hidden=!!r||formReadOnly();if(!r)return;
  $('#payment-result-summary').textContent='이용료 '+won(r.combined_receipt.fee)+' 수납 · 보증금 '+won(r.combined_receipt.deposit)+' 입금 확인';
  $('#payment-document-state').textContent=r.confirmation&&r.confirmation.current?'최신 수납 내역으로 자동 발급 완료':'후속 변경이 있어 최신 내용을 확인해 주세요.';
  $('#payment-document').disabled=state.busy||!(r.confirmation&&r.confirmation.issued);
  var n=r.deposit_notice,labels={queued:'발송 대기 · 09:00–21:00에 자동 발송',sending:'전송 요청 중 · 재발송하지 마세요',accepted:'접수 완료 · 수신 결과 확인 중',delivered:'수신 성공',failed:'발송 실패 · 이력에서 사유를 확인해 주세요',unknown:'결과 확인 필요 · 재발송 보류',review:'최신 예약 내용 검토 필요',cancelled:'발송 중지 · 이력에서 사유를 확인해 주세요'};
  $('#payment-notice-state').textContent=n?(labels[n.status]||'발송 이력을 확인해 주세요'):'계좌 기등록 또는 자동 발송 설정을 확인해 주세요.';
 }
 function finishCombined(r){state.result=r;resultView();$('#payment-result').focus();$('#payment-result').scrollIntoView({block:'start'});}
 $('#payment-document').onclick=function(){if(state.busy)return;var code=state.code;close();window.dispatchEvent(new CustomEvent('admin-confirmation-open',{detail:{code:code}}));};
 $('#payment-notice-history').onclick=function(){if(state.busy)return;close();X.go('deposit-notifications');};
 $('#payment-notice-refresh').onclick=async function(){if(state.busy)return;var code=state.code,id=state.request;this.disabled=true;try{await X.A('/deposit-notifications/refresh',{method:'POST',body:{}});var r=await X.A('/deposit-notifications');if(code!==state.code||id!==state.request||!state.result)return;state.result.deposit_notice=r.items.find(function(n){return n.mode==='live'&&n.kind==='account'&&n.booking_code===code;})||null;resultView();}catch(e){error(e);}finally{this.disabled=false;}};
 $('#payment-another').onclick=function(){state.result=null;reset();resultView();$('#payment-kind').focus();};
 function reset(){state.editing=null;state.pending=null;state.dirty=false;$('#payment-form').reset();$('#payment-processing-date').value=new Date(Date.now()+9*3600000).toISOString().slice(0,10);editor();}
 function paintOnline(orders){
  $('#payment-online').innerHTML=(orders||[]).map(function(o){
   return '<article class="payment-online"><p><b>'+M.esc(o.title)+' · '+M.esc(o.oid)+'</b></p><p>수납 '+won(o.price)+' · 환불 완료 '+won(o.refunded)+' · 남은 수납 '+won(Math.max(0,o.price-o.refunded))+'</p><p class="tiny muted">원거래 '+M.esc(o.mul_no||'')+' · '+M.esc(o.paid_at||'승인일 미수신')+'</p>'+(o.events||[]).map(function(e){
    var label=e.event_type==='baseline'?'기존 PG 환불 누계':e.event_type==='full'?'전체 환불':'부분 취소';
    var detail=e.effective_amount>0?'반영 '+won(e.effective_amount):'기존 환불에 포함 · 추가 합산 없음';
    return '<p class="small">'+M.esc(e.provider_at||e.created_at)+' · '+label+' · '+detail+(e.event_type==='baseline'?'':'<small> (통보 금액 '+won(e.raw_amount)+')</small>')+(e.refund_no?' · 취소번호 '+M.esc(e.refund_no):'')+'</p>';
   }).join('')+'</article>';
  }).join('')||'<p class="small muted">연결된 페이앱 결제 내역이 없습니다.</p>';
 }
 function paintChannels(s){
  $('#payment-channels').innerHTML='<h3>결제 방식별 합계</h3>'+[['online','페이앱·온라인 자동',s.pg_received,s.pg_refunded],['manual','계좌·수기 기록',s.manual_received,s.manual_refunded]].map(function(row){
   return '<section class="payment-channel" data-payment-source="'+row[0]+'"><h4>'+row[1]+'</h4><dl>'+[['누적 입금',row[2]],['환불 완료',row[3]],['현재 수납',row[2]-row[3]]].map(function(value){return '<div><dt>'+value[0]+'</dt><dd>'+won(value[1])+'</dd></div>';}).join('')+'</dl></section>';
  }).join('')+'<p class="tiny muted">계좌로 온라인 결제분을 환불했다면 계좌·수기 현재 수납이 음수일 수 있습니다. 위 전체 합계를 기준으로 잔금·환불 필요액을 계산합니다.</p>';
 }
 function paint(r,append){
  if(append&&state.data){r.entries=state.data.entries.concat(r.entries);var history=state.data.history.concat(r.history),seen={};r.history=history.filter(function(h){if(seen[h.id])return false;seen[h.id]=true;return true;});}
  state.data=r;$('#payment-due').value=r.schedule?.due_date||'';$('#payment-due-status').textContent=r.schedule?.custom?'예약별 지정 기한':'기본 기한';paintOnline(r.online);paintChannels(r.settlement);
  $('#payment-summary').innerHTML='<dl>'+S.rows(r.settlement).map(function(row){return '<div><dt>'+M.esc(row[0])+'</dt><dd><b>'+M.esc(row[1])+'</b></dd></div>';}).join('')+'</dl>';
  $('#payment-history').innerHTML=(r.entries||[]).map(function(e){
   var history=(r.history||[]).filter(function(h){return h.entry_id===e.id;}).sort(function(a,b){return a.id-b.id;});
   var fields=S.manualPaymentParts(e.note),day=fields.date||kindLabel(e.kind)+'일 미기록';
   var original='원본 · '+e.created_at+' · '+kindLabel(e.original_kind)+' '+won(e.original_amount)+(e.original_note?' · '+e.original_note:'');
   var controls=canEditHistory()?'<div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn btn-light btn-xs" type="button" data-payment-edit="'+e.id+'">'+(e.state==='void'?'복원·정정':'정정')+'</button>'+(e.state==='void'?'':'<button class="btn btn-light btn-xs" type="button" data-payment-void="'+e.id+'">기록 취소</button>')+'</div>':'';
   var details=[fields.method,fields.account&&S.manualPaymentAccounts[fields.account]?.label,fields.memo].filter(Boolean).join(' · ');
   return '<article class="payment-entry'+(e.state==='void'?' is-void':'')+'" data-payment-entry="'+e.id+'"><p class="small"><b>'+M.esc(day)+' · '+kindLabel(e.kind)+' '+won(e.amount)+'</b> · #'+e.id+(e.state==='void'?' · 기록 취소됨':e.version?' · 정정됨':'')+(details?' · '+M.esc(details):'')+'</p>'+controls+'<details><summary>원본·변경 이력 ('+history.length+')</summary><p>'+M.esc(original)+'</p>'+history.map(function(h){return '<p>'+M.esc(h.created_at)+' · '+(h.action==='void'?'기록 취소':kindLabel(h.kind)+' '+won(h.amount)+(h.note?' · '+M.esc(h.note):''))+'<br>사유: '+M.esc(h.reason)+'</p>';}).join('')+'</details></article>';
  }).join('')||'<p class="small muted">수기 기록이 없습니다. 온라인 결제 내역은 주문·결제에서 확인할 수 있습니다.</p>';
  if(r.history_truncated)$('#payment-history').insertAdjacentHTML('beforeend','<p class="tiny muted">변경 이력은 최근 1,000건을 표시합니다.</p>');
  $('#payment-more').hidden=!r.has_more;$('#payment-save').disabled=state.busy;editor();
  $('#payment-overview').innerHTML='<div><span>남은 이용료</span><b>'+M.esc(r.settlement.balance==null?'정산 확인 필요':won(r.settlement.balance))+'</b></div>'+(state.inquiry?'<div><span>환불 필요액</span><b>'+M.esc(r.settlement.refund_due==null?'정산 확인 필요':won(r.settlement.refund_due))+'</b></div>':foodBooking()?'':'<div><span>반환 보증금</span><b>'+won(r.deposit.amount)+(r.deposit.paid?' · 입금 확인':' · 확인 전')+'</b></div>');resultView();
 }
 function busy(on){state.busy=on;dialog.querySelectorAll('input,select,button').forEach(function(el){el.disabled=on;});editor();$('#payment-save').disabled=on||!state.data;resultView();}
 function applyFoodPaymentChoice(action){
  if(!action||!foodBooking())return;
  if(action==='history'){$('#payment-history-details').open=true;return;}
  if(action==='refund'){$('#payment-kind').value='refund';return;}
  if(action==='receipt')return;
  var amount=state.data.settlement.balance;
  if(amount>0){
   $('#payment-amount').value=amount;
   $('#payment-msg').textContent='실제 입금액과 처리 수단을 확인한 뒤 기록해 주세요.';
  }else{
   $('#payment-msg').textContent=amount===0?'남은 잔금이 없습니다. 기존 수납 내역을 확인해 주세요.':'확정 금액과 남은 잔금을 확인해 주세요.';
  }
 }
 function load(code,action,inquiry){
  if(state.busy)return;if(state.dirty&&!confirm('입력 중인 내용을 버리고 수납 내역을 불러올까요?'))return;
  state.code=code;state.inquiry=!!inquiry;state.data=null;state.result=null;state.shortcut=action||'';reset();resultView();settlementTitle();
  $('#payment-overview').textContent='불러오는 중…';$('#payment-summary').textContent='불러오는 중…';$('#payment-history').innerHTML='';$('#payment-online').innerHTML='';$('#payment-channels').innerHTML='';$('#payment-more').hidden=true;$('#payment-msg').textContent='';
  if(!dialog.open)dialog.showModal();dialog.scrollTop=0;busy(true);var n=++state.request;
  readSettlement().then(function(r){
   if(n!==state.request)return;
   paint(r);$('#payment-history-details').open=!!inquiry||action==='history';
   if(readOnly())$('#payment-msg').textContent=canEditHistory()?'보관된 문의의 기존 수납·환불을 정정하거나 기록 취소할 수 있습니다.':'문의 상태를 확인해 주세요. 현재 수납·환불 내역을 조회할 수 있습니다.';
   if(!state.inquiry)applyFoodPaymentChoice(action);
  }).catch(error).finally(function(){if(n===state.request)busy(false);});
 }
 function close(){if(state.busy)return;if(state.dirty&&!confirm('입력한 내용을 버리고 닫을까요?'))return;dialog.close();state.dirty=false;}
 $('#payment-due-save').onclick=async function(){if(state.busy||!state.data)return;busy(true);try{var schedule=await X.A('/bookings/'+encodeURIComponent(state.code)+'/payment-schedule',{method:'PUT',body:{due_date:$('#payment-due').value||null,version:state.data.schedule.version}});state.data.schedule=schedule;$('#payment-due').value=schedule.due_date;$('#payment-due-status').textContent='잔금 기한을 저장했습니다.';}catch(e){error(e);}finally{busy(false);}};
 $('#payment-cancellation').onclick=function(){var code=state.code;close();if(!dialog.open)window.dispatchEvent(new CustomEvent('admin-cancellation-open',{detail:{codes:[code]}}));};
 $('#payment-refresh').onclick=function(){load(state.code,'history',state.inquiry);};
 $('#payment-close').onclick=close;dialog.addEventListener('cancel',function(e){e.preventDefault();close();});
 ['input','change'].forEach(function(name){$('#payment-form').addEventListener(name,function(){state.dirty=true;state.pending=null;});});
 $('#payment-new').onclick=function(){if(state.dirty&&!confirm('입력 중인 정정 내용을 버리고 새 기록을 만들까요?'))return;reset();};
 $('#payment-history').onclick=function(event){
  if(state.busy||!state.data||!canEditHistory())return;var b=event.target.closest('[data-payment-edit],[data-payment-void]');if(!b)return;
  if(state.dirty&&!confirm('입력 중인 내용을 바꾸고 이 기록을 선택할까요?'))return;
  var id=Number(b.dataset.paymentEdit||b.dataset.paymentVoid),e=state.data.entries.find(function(x){return x.id===id;});if(!e)return;
  state.result=null;resultView();reset();state.editing={id:id,version:e.version,action:b.hasAttribute('data-payment-void')?'void':'correct'};
  $('#payment-kind').value=e.kind;$('#payment-amount').value=e.amount;$('#payment-note').value=e.note;
  var parts=S.manualPaymentParts(e.note);
  $('#payment-processing-date').value=parts.date;
  $('#payment-processing-method').value=parts.method;
  $('#payment-processing-account').value=parts.account||'';
  $('#payment-note').value=parts.memo;
  $('#payment-msg').textContent='';editor();$('#payment-reason').focus();
 };
 $('#payment-more').onclick=function(){
  if(state.busy||!state.data||!state.data.has_more)return;
  var code=state.code;busy(true);
  readSettlement('?before='+state.data.next_before).then(function(r){paint(r,code===state.code);}).catch(error).finally(function(){busy(false);});
 };
 $('#payment-form').addEventListener('submit',function(event){
  event.preventDefault();if(state.busy||!state.data||formReadOnly())return;
  var edit=state.editing,amount=Number($('#payment-amount').value),reason=$('#payment-reason').value.trim();
  if(!Number.isSafeInteger(amount)||amount<=0){error(Error('금액을 확인해 주세요.'));return;}if(edit&&!reason){error(Error('정정·취소 사유를 입력해 주세요.'));return;}
  var combined=!edit&&$('#payment-kind').value==='combined';if(combined&&(!$('#payment-combined-confirm').checked||state.data.deposit.reason||amount<=state.data.deposit.amount||state.data.settlement.balance==null||amount-state.data.deposit.amount>state.data.settlement.balance)){error(Error('실제 입금액과 이용료·보증금 구분을 다시 확인해 주세요.'));return;}
  var paymentNote=$('#payment-note').value.trim();
  if(edit?.action!=='void'){
   var day=$('#payment-processing-date').value, method=$('#payment-processing-method').value;
   if(!edit&&!day){error(Error('실제 '+($('#payment-kind').value==='refund'?'환불일':'입금일')+'을 선택해 주세요.'));$('#payment-processing-date').focus();return;}
   if(foodBooking()&&(!day||!method)){error(Error('처리일과 처리 수단을 선택해 주세요.'));return;}
   paymentNote=S.manualPaymentNote(day,method,paymentNote,$('#payment-processing-account').value);
   if(paymentNote.length>300){error(Error('메모를 조금 줄여 주세요.'));return;}
  }
  var body=state.pending||{kind:combined?'receipt':$('#payment-kind').value,amount:amount,note:paymentNote,expected_revision:state.data.settlement.revision,request_id:crypto.randomUUID()};
  if(combined){body.combined=true;body.confirm_combined=true;body.deposit_amount=state.data.deposit.amount;body.deposit_revision=state.data.deposit.revision;}
  if(edit){body.action=edit.action;body.entry_version=edit.version;body.reason=reason;}
  state.pending=body;busy(true);$('#payment-msg').textContent='';
  var path=settlementPath(edit?'/entries/'+edit.id:'');
  var kind=state.inquiry?'inquiry-payment':'payment',code=state.code;
  window.MEGASPOT_RECEIPT_REVIEW.submit(body,function(payload){
   return R.submit(kind,code,path,payload);
  }).then(function(result){
   state.shortcut='';reset();state.data=null;if(result.combined_receipt){state.result=result;}$('#payment-msg').textContent=state.inquiry?'문의 수납·환불 내역을 저장했습니다.':result.combined_receipt?'합산 입금을 저장했습니다. 이용료 '+won(result.combined_receipt.fee)+' · 보증금 '+won(result.combined_receipt.deposit)+' 입금 확인. '+(result.deposit_notice?({queued:'환급 계좌 등록 알림톡 발송 대기.',accepted:'계좌 등록 알림톡 접수 완료.',delivered:'계좌 등록 알림톡 수신 성공.',review:'계좌 안내의 최신 예약 내용 확인이 필요합니다.'}[result.deposit_notice.status]||'계좌 등록 알림톡 이력을 확인해 주세요.'):'환급 계좌가 이미 등록되었거나 자동 발송 설정 확인이 필요합니다.')+(result.confirmation&&result.confirmation.current?' 확정서를 최신 수납 내역으로 자동 발급했습니다.':' 후속 변경이 있어 현재 확정서를 확인해 주세요.'):result.confirmation&&result.confirmation.current?'수납 내역을 저장하고 예약확정서를 최신 내역으로 자동 갱신했습니다. 기존 통합 링크에서도 확인할 수 있습니다.':'수납 내역을 저장했습니다. 예약 상태와 총 이용료를 확인해 주세요. 확정·이용 완료 예약의 이용료가 정해져 있으면 확정서를 자동 갱신합니다.';
   saved();if(result.combined_receipt){$('#payment-msg').textContent='';finishCombined(result);}
   return readSettlement().then(function(r){paint(r);}).catch(function(){$('#payment-msg').textContent='저장은 완료되었습니다. 최신 수납·환불 내역을 다시 불러와 주세요.';});
  }).catch(function(e){
   if(e.code==='RECEIPT_REVIEW_DECLINED'){state.pending=null;error(e);return;}
   if(e.code==='PAYMENT_CHANGED'||e.code==='DEPOSIT_CHANGED'){
    state.data=null;reset();return readSettlement().then(function(r){paint(r);}).catch(error).then(function(){error(e);});
   }
   error(e);
  }).finally(function(){busy(false);});
 });
 document.addEventListener('change',function(e){
  var select=e.target.closest('[data-food-payment]');if(!select||!select.value)return;
  e.stopPropagation();var action=select.value,code=select.dataset.foodPayment;select.value='';
  if(action==='reservation'){
   window.dispatchEvent(new CustomEvent('admin-payment-editor-open',{detail:{target:'booking/'+code,status:'reservation_paid',trigger:select}}));
   return;
  }
  load(code,action);
 },true);
 document.addEventListener('click',function(e){
  var b=e.target.closest('[data-settlement-code],[data-inquiry-settlement]');if(!b)return;
  var ref=b.dataset.inquirySettlement,code=b.dataset.settlementCode;if(!ref&&!code)return;
  e.preventDefault();e.stopPropagation();load(ref||code,'',!!ref);
 },true);
 window.addEventListener('admin-inquiry-settlement-open',function(e){if(e.detail?.ref)load(e.detail.ref,'',true);});
 window.addEventListener('admin-save-recovered',function(e){
  var inquiry=e.detail.kind==='inquiry-payment';if(!inquiry&&e.detail.kind!=='payment')return;
  state.dirty=false;state.pending=null;load(e.detail.code,'',inquiry);saved();
 });
 window.addEventListener('beforeunload',function(e){if(state.dirty){e.preventDefault();e.returnValue='';}});
 new MutationObserver(function(){if(!document.body.classList.contains('adm-on')&&dialog.open){dialog.close();state.dirty=false;state.data=null;}}).observe(document.body,{attributes:true,attributeFilter:['class']});
})();
