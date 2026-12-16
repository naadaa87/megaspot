/* A potential duplicate must be reviewed before a manual receipt is saved. */
(function(){
 'use strict';
 var X=window.MEGASPOT_ADMIN;if(!X)return;
 var dialog=document.createElement('dialog');
 dialog.id='receipt-review-dialog';
 dialog.className='rf-modal adm-pop adm-pop-confirm';
 dialog.setAttribute('aria-labelledby','receipt-review-title');
 dialog.setAttribute('aria-describedby','receipt-review-help');
 dialog.innerHTML='<div class="rf-modal-head"><h2 id="receipt-review-title">중복 입금 확인</h2></div>'
  +'<div class="receipt-review-body"><p id="receipt-review-help">같은 금액의 기존 입금이 있습니다. 통장이나 결제 내역을 대조해 주세요. 같은 입금이면 저장을 취소하고, 별도로 받은 입금이면 계속 저장하세요.</p>'
  +'<ul class="receipt-review-list" aria-label="기존 입금 기록"></ul>'
  +'<p class="receipt-review-count" hidden></p>'
  +'<div class="receipt-review-actions"><button class="btn btn-light" type="button" data-receipt-skip autofocus>저장 취소</button>'
  +'<button class="btn btn-primary" type="button" data-receipt-confirm>별도 입금으로 저장</button></div></div>';
 document.body.appendChild(dialog);
 var list=dialog.querySelector('.receipt-review-list'),skip=dialog.querySelector('[data-receipt-skip]');
 var count=dialog.querySelector('.receipt-review-count');
 var methods={bank_corp:'법인계좌 이체',bank_personal:'개인계좌 이체',bank_unspecified:'계좌이체',payapp:'페이앱',pos:'현장 카드',cash:'현금',other:'기타'};
 var matches={same_reference:'거래번호 일치',same_owner:'같은 문의·예약',same_phone:'연락처 일치',same_contact:'고객 정보 일치',same_event:'행사 정보 일치'};
 var resolveChoice=null;

 function finish(proceed){
  if(!resolveChoice)return;
  var resolve=resolveChoice;resolveChoice=null;
  if(dialog.open)dialog.close();
  list.replaceChildren();
  resolve(proceed);
 }
 skip.onclick=function(){finish(false);};
 dialog.querySelector('[data-receipt-confirm]').onclick=function(){finish(true);};
 dialog.addEventListener('keydown',function(e){if(e.key==='Escape')e.stopPropagation();});
 dialog.addEventListener('cancel',function(e){e.preventDefault();finish(false);});
 dialog.addEventListener('close',function(){if(!dialog.open)finish(false);});

 function choose(candidates,total){
  if(resolveChoice)return Promise.reject(new Error('다른 입금의 중복 여부를 확인하는 중입니다.'));
  list.innerHTML=candidates.map(function(r){
   var target=r.target_type==='inquiry'?(r.status==='삭제됨'?'보관된 문의':'문의'):(r.status==='cancelled'?'취소된 예약':'예약');
   var amount=Number(r.amount).toLocaleString('ko-KR')+'원';
   var details=[r.paid_on?(r.date_estimated?'기록일 ':'입금일 ')+r.paid_on:'입금일 미확인',
    r.event_date?'이용일 '+r.event_date:'',r.method_label||methods[r.method]||'수단 미확인',matches[r.evidence]].filter(Boolean).join(' · ');
   return '<li><strong>'+X.esc(amount)+'</strong><span>'+X.esc([r.name,target+' '+r.target_ref].filter(Boolean).join(' · '))
    +'</span><small>'+X.esc(details)+'</small></li>';
  }).join('');
  count.hidden=!(total>candidates.length);
  if(!count.hidden)count.textContent='후보 '+total+'건 중 '+candidates.length+'건을 표시합니다.';
  dialog.showModal();
  skip.focus({preventScroll:true});
  return new Promise(function(resolve){resolveChoice=resolve;});
 }

 async function submit(body,send){
  for(;;){
   try{return await send(body);}
   catch(e){
    var detail=e.detail,token=detail?.duplicate_confirmation,candidates=detail?.candidates;
    if(e.code!=='RECEIPT_DUPLICATE_REVIEW'||!token||token===body.duplicate_confirmation||!Array.isArray(candidates)||!candidates.length)throw e;
    if(!await choose(candidates,detail.candidate_count)){
     var declined=new Error('입금을 저장하지 않았습니다.');declined.code='RECEIPT_REVIEW_DECLINED';throw declined;
    }
    body.duplicate_confirmation=token;
   }
  }
 }
 window.MEGASPOT_RECEIPT_REVIEW={submit:submit};
})();
