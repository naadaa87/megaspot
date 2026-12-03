(function(){
 'use strict';var M=window.MEGASPOT,X=window.MEGASPOT_ADMIN;if(!M||!X)return;
 var esc=M.esc,settings=null,busy=false,dirty=false,labels={payment:'보증금 입금 안내',account:'환급 계좌 등록 요청',refunded:'환급 완료 안내'},states={review:'예약 변경 · 재안내 확인 필요',queued:'발송 대기',sending:'접수 결과 확인 중',accepted:'접수 완료 · 도착 확인 중',delivered:'수신 성공',failed:'실패',unknown:'결과 불명 · 재발송 보류',cancelled:'상태 변경·발송 중지'};
 var nav=document.createElement('button');nav.type='button';nav.dataset.view='deposit-notifications';nav.textContent='보증금 알림톡';document.querySelector('#adm-nav [data-view="deposit-refunds"]').after(nav);
 var view=document.createElement('section');view.id='view-deposit-notifications';view.className='adm-view';view.hidden=true;view.innerHTML='<header class="adm-head"><div><h1>보증금 알림톡</h1><p class="small muted">예약 확정 → 입금 안내 / 보증금 입금 확인 → 환급 계좌 등록 요청 / 실제 환급 완료 기록 → 완료 안내</p></div><button class="btn btn-light btn-sm" id="dn-refresh">새로고침·도착 확인</button></header><div id="dn-error" class="rf-error" role="alert" hidden></div><div id="dn-status" class="rf-callout" role="status"></div><div class="rf-callout">자동 발송을 켠 이후의 <b>새 상태 변경</b>부터 기록합니다. 기존 예약 전체에 소급 발송하지 않습니다. 이미 입금된 고객에게 입금 안내, 계좌 등록을 마친 고객에게 등록 요청은 보내지 않습니다. 고객 발송은 <b>매일 09:00–21:00</b>이며 이외 시간은 다음 발송 시간까지 대기합니다. 문자는 별도로 대체 발송하지 않습니다.</div><div id="dn-templates" class="rf-list"></div><div class="adm-card mt-3"><h2 style="font-size:18px">운영자 시험 수신</h2><p class="rf-small">승인 후 종류별 시험 알림톡이 실제 도착해야 자동 발송을 켤 수 있습니다. 운영자 번호로 실제 1건이 발송되며 발송 요금이 차감됩니다. 예시 예약으로 시험하므로 고객 개인정보는 포함하지 않습니다. 계좌 등록 시험 버튼은 예시 링크입니다.</p><div class="rf-toolbar"><select class="select" id="dn-test-kind" aria-label="시험 알림 종류"><option value="payment">보증금 입금 안내</option><option value="account">환급 계좌 등록 요청</option><option value="refunded">환급 완료 안내</option></select><input class="input" type="tel" id="dn-test-phone" aria-label="시험 수신 운영자 휴대폰 번호" placeholder="운영자 휴대폰 번호"><button class="btn btn-light" id="dn-test">선택한 알림 시험 발송</button></div></div><div class="adm-card mt-3"><label class="chk"><input type="checkbox" id="dn-enabled">선택한 보증금 알림 자동 발송 활성화</label><p class="rf-small">템플릿 승인·본문·버튼 일치와 종류별 실제 시험 수신이 필요합니다. 서버 고객 발송 잠금은 기존 알리고 연결 설정에서 관리합니다.</p><div class="rf-actions"><button class="btn btn-primary" id="dn-save">설정 저장</button><button class="btn btn-light" id="dn-check">3종 승인 상태 확인</button><a class="btn btn-light" href="https://smartsms.aligo.in/shop/kakaotemplate.html" target="_blank" rel="noopener">알리고 템플릿 관리 ↗</a></div><div class="rf-small mt-2" id="dn-approval"></div></div><h2 class="mt-4" style="font-size:20px">발송 이력</h2><p class="rf-small">최근 100건입니다. 알리고 접수와 실제 수신 성공은 구분합니다. 결과 불명은 자동 재발송하지 않습니다.</p><div id="dn-history" class="rf-list"></div>';
 document.querySelector('.adm-main').appendChild(view);var $=function(s){return view.querySelector(s);};
 var paymentButton=document.createElement('section');
 paymentButton.className='rf-section';
 paymentButton.innerHTML='<h2>입금 후 환급 계좌 등록 버튼</h2>'
  +'<p class="rf-small">새 입금 안내에는 예약별 등록 버튼이 들어갑니다. 검수와 시험 수신을 마친 뒤 다음 입금 안내부터 적용할 수 있습니다.</p>'
  +'<p id="dn-payment-button-status" role="status">새 템플릿 확인 중</p>'
  +'<div class="rf-actions"><button class="btn btn-light" type="button" id="dn-payment-button-check">승인·도착 상태 확인</button>'
  +'<button class="btn btn-light" type="button" id="dn-payment-button-test" hidden>새 버튼 시험 발송</button>'
  +'<button class="btn btn-primary" type="button" id="dn-payment-button-activate" hidden>새 버튼 운영 적용</button></div>';
 view.querySelector('.adm-head').after(paymentButton);
 function paymentButtonStatus(){
  return api('/payment-button/check',{}).then(function(r){
   var approvals={REQ:'카카오 검수 중',APR:'카카오 승인',REJ:'카카오 검수 반려',REG:'등록됨'};
   var review=approvals[r.review]||'승인 상태 확인 필요';
   $('#dn-payment-button-status').textContent=r.code+' · '+review+' · '+(r.active?'운영 적용 중':r.tested?'시험 수신 확인':'시험 수신 전');
   $('#dn-payment-button-test').hidden=r.active||!r.approved||r.tested;
   $('#dn-payment-button-activate').hidden=r.active||!r.approved||!r.tested;
  });
 }

 function api(path,body,method){return X.A('/deposit-notifications'+path,body?{method:method||'POST',body:body}:{});}
 function error(e){if(X.guard(e))return;$('#dn-error').textContent=e.message||'처리하지 못했습니다.';$('#dn-error').hidden=false;}
 function stamp(s){if(!s)return '';var d=new Date(s.replace(' ','T')+'Z');return isNaN(d)?s:d.toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false});}
 function render(r,keep){settings=r;if(!keep){$('#dn-enabled').checked=r.enabled;$('#dn-templates').innerHTML=Object.keys(labels).map(function(k){var t=r.templates[k];return '<article class="rf-row"><div class="rf-row-head"><h2>'+esc(labels[k])+'</h2><span class="rf-tag '+(r.tested[k]?'ok':'warn')+'">'+(r.tested[k]?'시험 수신 성공':'시험 수신 필요')+'</span></div><p>'+esc(t.name)+'</p><label>알리고 템플릿 코드<input class="input" data-dn-code="'+k+'" value="'+esc(r.codes[k])+'" maxlength="60" placeholder="승인 신청한 템플릿 코드"></label><label class="chk mt-2"><input type="checkbox" data-dn-type="'+k+'"'+(r.types[k]?' checked':'')+'>이 단계 자동 발송</label><details class="mt-2"><summary>템플릿 문구·버튼</summary><pre style="white-space:pre-wrap;font:inherit;font-size:14px">'+esc(t.content)+'</pre><p class="rf-small">'+esc(t.buttons.length?'버튼: '+t.buttons[0].name+' · 예약별 계좌 등록 전용 링크':'버튼 없음')+'</p><button class="btn btn-light btn-sm" data-dn-copy="'+k+'">본문 복사</button></details></article>';}).join('');}
  $('#dn-status').textContent=(r.enabled?'보증금 자동 발송 활성화':'보증금 자동 발송 OFF · 준비 중')+' / '+(r.configured?'알리고·계좌 암호화 연결됨':'서버 연결 확인 필요')+' / '+(r.live_allowed?'서버 고객 발송 허용':'서버 고객 발송 잠금');
  $('#dn-history').innerHTML=r.items.length?r.items.map(function(e){return '<article class="rf-row"><div class="rf-row-head"><h2>'+esc(labels[e.kind])+' · '+esc(e.mode==='test'?'운영자 시험':e.name||e.booking_code)+'</h2><span class="rf-tag '+(e.status==='delivered'?'ok':e.status==='unknown'?'warn':'')+'">'+esc(states[e.status]||e.status)+'</span></div><p>'+esc(e.mode==='test'?'예시 예약':e.booking_code+' · '+(e.date||''))+'<br>'+(e.receiver?esc(e.receiver)+' · ':'')+esc(stamp(e.occurred_at))+(e.provider_mid?' · 알리고 ID '+esc(e.provider_mid):'')+'</p>'+(e.error?'<p class="rf-error">'+esc(e.error)+'</p>':'')+(e.review?'<div class="rf-callout"><b>변경된 예약의 최신 안내</b><p>'+esc(e.review.name||'')+' · '+esc(e.review.phone||'')+'</p><pre style="white-space:pre-wrap;font:inherit">'+esc(e.review.message||'')+'</pre>'+(e.review.blocked?'<p class="rf-error">'+esc(e.review.blocked)+'</p>':'<button class="btn btn-light btn-sm" data-dn-act="review" data-id="'+e.id+'">최신 내용 확인 후 발송 대기</button>')+'</div>':'')+(e.mode==='live'&&['failed','unknown','sending'].includes(e.status)?'<button class="btn btn-light btn-sm" data-dn-act="'+(e.status==='failed'?'retry':'not-sent')+'" data-id="'+e.id+'">'+(e.status==='failed'?'실패 확인 후 재시도':'알리고 미접수 확인 기록')+'</button>':'')+'</article>';}).join(''):'<div class="empty">아직 발송 이력이 없습니다.</div>';
 }
 function load(keep){return api('').then(function(r){render(r,keep||dirty);}).catch(error);}
 function run(b,fn){if(busy)return;busy=true;b.disabled=true;$('#dn-error').hidden=true;Promise.resolve().then(fn).catch(error).finally(function(){busy=false;b.disabled=false;});}
 $('#dn-save').onclick=function(){run(this,function(){var d={enabled:$('#dn-enabled').checked,types:{},codes:{}};Object.keys(labels).forEach(function(k){d.types[k]=$('[data-dn-type="'+k+'"]').checked;d.codes[k]=$('[data-dn-code="'+k+'"]').value;});return api('/settings',d,'PUT').then(function(){dirty=false;M.toast('설정을 저장했습니다.');return load();});});};
 $('#dn-check').onclick=function(){run(this,function(){if(dirty)throw Error('입력한 설정을 먼저 저장해 주세요.');return api('/check',{}).then(function(r){$('#dn-approval').textContent=r.items.map(function(x){return labels[x.kind]+': '+x.review+' / '+(x.matches?'본문·버튼 일치':'본문·버튼 확인 필요');}).join(' · ');});});};
 $('#dn-test').onclick=function(){if(dirty){error(Error('템플릿 코드를 먼저 저장해 주세요.'));return;}var phone=$('#dn-test-phone').value;if(!confirm(phone+' 번호로 '+labels[$('#dn-test-kind').value]+' 시험 알림톡 1건을 실제 발송할까요? 발송 요금이 차감됩니다.'))return;run(this,function(){return api('/test',{phone:phone,kind:$('#dn-test-kind').value,confirm_test:true}).then(function(){M.toast('시험 발송이 접수되었습니다. 새로고침으로 실제 도착 결과를 확인해 주세요.');return load(true);});});};

 $('#dn-payment-button-check').onclick=function(){run(this,function(){return api('/refresh',{}).then(paymentButtonStatus);});};
 $('#dn-payment-button-test').onclick=function(){
  var phone=$('#dn-test-phone').value.trim();
  if(!phone){$('#dn-test-phone').focus();return error(Error('아래 운영자 시험 수신 번호에 등록된 담당자 번호를 입력해 주세요.'));}
  if(!confirm(phone+' 번호로 새 보증금 안내 알림톡 1건을 시험 발송할까요? 실제 발송 요금이 차감됩니다.'))return;
  run(this,function(){return api('/payment-button/test',{phone:phone,confirm_test:true}).then(function(){M.toast('시험 발송을 요청했습니다. 도착 상태를 확인해 주세요.');return load(dirty);});});
 };
 $('#dn-payment-button-activate').onclick=function(){
  run(this,function(){return api('/payment-button/activate',{}).then(function(){dirty=false;M.toast('새 입금 안내 버튼을 운영에 적용했습니다.');return Promise.all([load(false),paymentButtonStatus()]);});});
 };
 $('#dn-refresh').onclick=function(){run(this,function(){return api('/refresh',{}).then(function(){return load(dirty);});});};
 view.addEventListener('change',function(e){if(e.target.matches('[data-dn-code],[data-dn-type],#dn-enabled'))dirty=true;});view.addEventListener('input',function(e){if(e.target.matches('[data-dn-code]'))dirty=true;});
 view.addEventListener('click',function(e){var c=e.target.closest('[data-dn-copy]');if(c){M.copy(settings.templates[c.dataset.dnCopy].content).then(function(ok){M.toast(ok?'본문을 복사했습니다.':'복사하지 못했습니다.');});return;}var b=e.target.closest('[data-dn-act]');if(!b)return;var review=b.dataset.dnAct==='review',item=settings.items.find(function(x){return String(x.id)===b.dataset.id;}),reason=prompt(review?'화면의 최신 수신번호·문구를 확인한 재안내 사유를 입력해 주세요.':'알리고에서 확인한 결과와 처리 사유를 입력해 주세요.');if(!reason)return;if(!confirm(review?'화면의 변경된 예약·수신번호·문구를 확인했으며 발송 대기에 추가할까요?':'실제 전송 내역을 대조했으며 중복 발송되지 않음을 확인했나요?'))return;run(b,function(){return api('/'+b.dataset.id+'/'+(review?'retry':b.dataset.dnAct),{reason:reason,confirm_retry:true,confirm_not_sent:true,review_hash:review&&item&&item.review?item.review.hash:undefined}).then(function(){return load(dirty);});});});
 X.register('deposit-notifications',function(){load(dirty);paymentButtonStatus().catch(error);});if(location.hash==='#deposit-notifications'&&X.visible())X.go('deposit-notifications');setInterval(function(){if(!view.hidden&&!document.hidden&&!busy)load(dirty);},60000);
})();
