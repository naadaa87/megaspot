/* 테이블·박스·도시락 케이터링: 고객 페이지와 같은 코스별 계산기를 사용합니다. */
(function(){
  'use strict';
  var X=window.MEGASPOT_ADMIN,M=window.MEGASPOT,C=window.MEGASPOT_RECEPTION_CALC,T=window.MEGASPOT_FOOD_TIME;
  if(!X||!M||!C||!T||!window.MEGASPOT_RECEPTION_CHOICES)return;
  var CIT=window.MEGASPOT_CUSTOM_ITEMS_UI,FS=window.MEGASPOT_FOOD_SERVICES;
  var $=M.$,esc=M.esc,state={target:null,dirty:false,busy:false,request:0,initialized:false,foodQuote:null,quoteDraft:null,saved:null,loadedConfig:null};
  function config(){
    return {
      course:$('#ar-course').value,unit_price:C.isManual($('#ar-course').value)?$('#ar-unit-price').value:undefined,
      format:$('#ar-format').value,people:$('#ar-people').value,meal_time:$('#ar-time').value,
      status:$('#ar-status').value,note:$('#ar-note').value.trim(),
      menu_ids:Array.from(document.querySelectorAll('#ar-menu-choices input:checked')).map(function(x){return x.value;}),
      budget_per_person:$('#ar-budget').value,request_note:$('#ar-request-note').value,
      custom_items:CIT?CIT.read($('#ar-custom')):[]
    };
  }
  function fillTime(value){$('#ar-time').innerHTML=T.options(value||'','시간 미정');}
  function configKey(cfg){
    var fields={...cfg};
    delete fields.meal_time;
    if(C.isBudget(cfg.course)||C.isManual(cfg.course))delete fields.budget_per_person;
    return JSON.stringify(fields);
  }
  function remember(saved){
    state.saved=saved&&!saved.removed&&saved.status!=='cancelled'?saved:null;
    state.loadedConfig=state.saved?configKey(config()):null;
  }
  function unchangedConfig(cfg){return !!state.saved&&configKey(cfg)===state.loadedConfig;}
  function timeOnly(cfg){return unchangedConfig(cfg)&&cfg.meal_time!==(state.saved.meal_time||'');}
  function pricedSnapshot(cfg){return unchangedConfig(cfg)&&state.saved.total!=null?{...state.saved,meal_time:cfg.meal_time}:null;}
  function quoteConfig(cfg){
    var snapshot=pricedSnapshot(cfg);
    if(snapshot)return {ok:true,...C.forDocument(snapshot),feeLabel:snapshot.feeLabel};
    var q=C.quote(cfg.people,cfg.format,cfg.course,cfg.unit_price);if(q.ok&&FS)q=C.addCustom(q,FS.customItems(cfg.custom_items));var saved=state.target&&C.fromInquiry(state.target.data);
    if(!q.ok&&saved&&saved.total!=null&&!C.compatible(saved.course,saved.format)&&saved.course===cfg.course&&saved.format===cfg.format&&Number(saved.people)===Number(cfg.people))return Object.assign({ok:true},saved);
    return q;
  }
  function target(){return {ref:state.target?state.target.ref:'',customer:$('#ar-customer').value.trim(),phone:$('#ar-phone').value.trim(),date:$('#ar-date').value,space:$('#ar-space').value,foodQuote:state.foodQuote,quoteDraft:state.quoteDraft};}
  function validTarget(){return !!state.target && $('#ar-ref').value.trim().toUpperCase()===state.target.ref && ['삭제됨','대기 취소','취소·환불'].indexOf(state.target.status)<0;}
  function includedInQuote(){
    var data=state.target?.data;
    return !!(data&&(data.reception_in_quote||Number(data.included_reception_amount)>0));
  }
  function snapshotRows(snapshot){
    return window.MEGASPOT_CONFIRM.receptionRows({reception:{...C.forDocument(snapshot),included:includedInQuote()||!!(state.foodQuote||state.quoteDraft)}});
  }
  function saveTime(cfg){
    var ref=state.target.ref,path='inquiry/'+encodeURIComponent(ref)+'/reception';
    return X.A('/reservation-services/'+path,{method:'PUT',body:{meal_time:cfg.meal_time,expected_revision:C.revision(state.target.data)}}).then(function(r){
      state.saved={...state.saved,meal_time:r.meal_time};
      state.target.data={...state.target.data,reception:state.saved,reception_revision:r.revision};
      state.dirty=false;
      X.note($('#ar-msg'),'시간을 변경했습니다. 기존 금액이 유지됩니다.'+(r.confirm_doc_invalidated?' 예약확정서를 다시 발급해 주세요.':''),true);
      M.toast('케이터링 시간을 변경했습니다.');
      window.dispatchEvent(new CustomEvent('admin-service-status-saved',{detail:{target:path,inquiry_ref:ref,status:state.saved.status,quote_no:r.quote_no,revision:r.revision}}));
      return r;
    });
  }
  function error(e){if(!X.guard(e))X.note($('#ar-msg'),e.message||'처리하지 못했습니다.');}
  function busy(on){state.busy=on;$('#ar-form').querySelectorAll('input,select,textarea,button').forEach(function(el){el.disabled=on;});paint();}
  var choiceUI;
  function paint(){
    if(choiceUI)choiceUI.sync();
    var manual=C.isManual($('#ar-course').value);$('#ar-unit-price-group').hidden=!manual;$('#ar-unit-price').setAttribute('aria-invalid',String(manual&&(!/^\d+$/.test($('#ar-unit-price').value)||Number($('#ar-unit-price').value)<1||Number($('#ar-unit-price').value)>10000000)));
    if(manual)$('#ar-budget-group').hidden=true;
    var cfg=config(),q=quoteConfig(cfg),snapshot=pricedSnapshot(cfg),timing=timeOnly(cfg);
    var cancelled=cfg.status==='cancelled',box=$('#ar-result');
    ['#ar-customer','#ar-phone','#ar-date','#ar-space'].forEach(function(s){$(s).disabled=state.busy||!!state.target;});
    var editingQuote=!!(state.foodQuote||state.quoteDraft);
    ['#ar-link-heading','#ar-link-fields','#ar-customer-fields','#ar-event-fields','#ar-status-field','#ar-save'].forEach(function(id){$(id).hidden=editingQuote;});
    var savesRevision=!!state.quoteDraft&&X.canSaveQuoteMealRevision?.(state.quoteDraft);
    var actionLabel=savesRevision?'변경 적용 및 견적 저장':state.foodQuote?'식음료 견적에 반영 →':state.quoteDraft?'이 견적에 변경 반영 →':'대관 견적에 넣기 →';
    var action=$('#ar-to-quote');
    if(action.textContent!==actionLabel)action.textContent=actionLabel;
    var quoteFirst=savesRevision||(validTarget()&&!includedInQuote()&&q.ok&&!cancelled);
    action.classList.toggle('btn-primary',quoteFirst);action.classList.toggle('btn-light',!quoteFirst);
    var saveButton=$('#ar-save'), saveLabel=timing?'시간 변경 저장':includedInQuote()?'구성·금액 저장':'상담 구성만 저장';
    if(saveButton.textContent!==saveLabel)saveButton.textContent=saveLabel;
    saveButton.classList.toggle('btn-primary',!quoteFirst);saveButton.classList.toggle('btn-light',quoteFirst);
    var rec=C.selection(cfg),timeLine=cfg.meal_time?'<p class="small mt-2">'+esc(T.label('reception'))+' <b>'+esc(cfg.meal_time)+'</b></p>':'';
    $('#ar-save').disabled=state.busy||!validTarget()||(!timing&&(!rec||(!q.ok&&cfg.status==='confirmed')));
    $('#ar-to-quote').disabled=state.busy||(!rec&&!snapshot&&!timing)||cancelled||!q.ok&&!validTarget();
    $('#ar-copy').disabled=(!rec&&!snapshot)||cancelled;$('#ar-open').hidden=!state.target;
    $('#ar-target').textContent=savesRevision?'저장하면 수정한 견적이 연결된 문의와 예약에 반영됩니다.':state.foodQuote?'식음료 단독 견적의 케이터링 구성입니다.':state.quoteDraft?'‘이 견적에 변경 반영’을 누른 뒤 견적 화면에서 저장해 주세요.':state.target?state.target.ref+' · '+(state.target.name||'')+' · '+X.spaceName(state.target.space_id)+(state.dirty?' · 변경 내용 미저장':'')+(validTarget()&&!includedInQuote()?' · 견적 금액에 포함하려면 대관 견적에 넣고 견적을 저장해 주세요.':''):'문의 없이 계산하거나, 문의를 불러와 그 건에 저장할 수 있습니다.';
    var menuCourse=C.course($('#ar-course').value);$('#ar-menu').textContent=manual?'직접 입력한 1인 금액 기준입니다. 희망 메뉴를 선택하거나 요청란에 협의한 구성을 적어 주세요.':C.isBudget($('#ar-course').value)?'선택한 예산을 기준으로 메뉴를 상담합니다. 확정 메뉴 목록이 아닙니다.':(menuCourse?menuCourse.menus.join(' · '):'참고 코스를 선택하면 메뉴를 표시합니다.')+'\n\n'+C.data.activeCatalog.referenceNote;
    if(!q.ok){box.innerHTML='<h2>케이터링 구성 상담</h2><p role="status">'+esc(cancelled?'취소 · 합계 제외':rec?'상담 후 견적 · 미확정 금액은 합계 미포함':q.message)+'</p>'+(rec?'<p class="small mt-2">'+esc(rec.summary)+'</p>'+(rec.budget_per_person?'<p class="small">희망 1인 예산 '+C.won(rec.budget_per_person)+' (확정 가격 아님)</p>':''):'')+(cancelled?'':timeLine);return;}
    if(snapshot){
      var details=snapshotRows(snapshot).filter(function(row){return row[0]!=='식사 시작 시간'&&row[0]!=='케이터링 금액';});
      box.innerHTML='<h2>'+esc(q.formatName)+'</h2><div class="cc-total"><span>저장된 케이터링 금액<small>'+esc(q.vat_excluded?'부가세 포함':'부가세 조건 확인 필요')+'</small></span><b data-ar-total>'+C.won(q.total)+'</b></div>'+timeLine
        +'<table class="q-table"><tbody>'+details.map(function(row){return '<tr><td>'+esc(row[0])+'</td><td>'+esc(row[1])+'</td></tr>';}).join('')+'</tbody></table>';
      return;
    }
    box.innerHTML='<h2>'+esc(q.formatName)+'</h2><div class="cc-total"><span>'+(cancelled?'취소 구성 · 합계 제외':esc(q.courseName)+' 예상 금액')+'<small>'+(C.isBudget(q.course)?'예산 기준 예상 금액 · ':'')+'부가세 10% 포함</small></span><b>'+C.won(q.total)+'</b></div>'
      +'<table class="q-table"><tbody><tr><td>'+esc(q.courseName)+' '+q.people+'명<small>1인 '+C.won(q.unitPrice)+'</small></td><td>'+C.won(q.food)+'</td></tr><tr><td>'+esc(q.feeName)+'<small>'+esc(q.feeLabel)+'</small></td><td data-ar-fee>'+C.won(q.fee)+'</td></tr>'+(q.custom_items||[]).map(function(item){return '<tr><td>'+esc(item.name)+'<small>'+item.qty+'개 × '+C.won(item.unit_price)+' · 직접 추가</small></td><td>'+C.won(item.qty*item.unit_price)+'</td></tr>';}).join('')+'<tr><td>공급가액 (부가세 별도)</td><td data-ar-supply>'+C.won(q.supply)+'</td></tr><tr><td>부가세 10%</td><td data-ar-vat>'+C.won(q.vat)+'</td></tr></tbody><tfoot><tr><td>합계</td><td data-ar-total>'+C.won(q.total)+'</td></tr></tfoot></table>'
      +(cancelled?'':timeLine)+'<p class="tiny muted">테이블은 출장세팅비, 나머지 제공 방식은 인원수와 관계없이 배송비를 적용합니다. 철수 등 포함 범위는 최종 견적에서 확인합니다. 메뉴와 출장·세팅비는 부가세 별도이고 위 합계에 부가세 10%를 반영했습니다. 최소 주문 조건은 최종 견적에서 확인하며, 공간 대관료와 반환 보증금은 별도입니다.</p><p class="small muted">'+esc(C.data.menuNote)+'</p>';
  }
  function load(ref){
    ref=String(ref||'').trim().toUpperCase();
    if(!/^[A-Z0-9-]{4,20}$/.test(ref)){X.note($('#ar-msg'),'문의번호를 확인해 주세요.');return Promise.resolve(false);}
    if(state.dirty&&!confirm('저장하지 않은 케이터링 변경 내용을 바꾸고 문의를 불러올까요?'))return Promise.resolve(false);
    var request=++state.request;$('#ar-load').disabled=true;
    return X.A('/inquiries/'+encodeURIComponent(ref)).then(function(r){
      if(request!==state.request)return false;
      var it=r.item,d=it.data||{},saved=C.fromInquiry(d);state.target=it;state.dirty=false;state.foodQuote=null;state.quoteDraft=null;
      $('#ar-ref').value=it.ref;$('#ar-customer').value=d.name||it.name||'';$('#ar-phone').value=d.phone||it.phone||'';$('#ar-date').value=d.date||it.event_date||'';$('#ar-space').value=it.space_id==='megaspot-gundae-2'?it.space_id:'megaspot-gundae';
      $('#ar-format').value=saved?saved.format:'table';courseOptions(saved&&saved.course);$('#ar-people').value=saved?(saved.people||''):(it.headcount||50);$('#ar-status').value=saved&&saved.status||'pending';$('#ar-note').value=saved&&saved.note||'';if(CIT)CIT.set($('#ar-custom'),FS.customItems(saved&&saved.custom_items));
      fillPreferences(Object.assign({},saved,{meal_time:saved?.meal_time??d.food_request?.reception?.time}));
      remember(d.reception);
      $('#ar-msg').hidden=true;paint();return true;
    }).catch(function(e){if(request===state.request)error(e);return false;}).finally(function(){if(request===state.request)$('#ar-load').disabled=false;});
  }
  function courseOptions(selected){if(choiceUI)choiceUI.load(selected||'cf-custom');}
  function fillPreferences(r){fillTime(r.meal_time);$('#ar-unit-price').value=C.isManual(r.course)?(r.unit_price||r.unitPrice||''):'';$('#ar-budget').value=r.budget_per_person||'';$('#ar-request-note').value=r.request_note||'';$('#ar-menu-choices').querySelectorAll('input').forEach(function(x){x.checked=(r.menu_ids||[]).indexOf(x.value)>=0;});}
  $('#ar-format').innerHTML='<option value="">상담 후 결정</option>'+C.activeFormats().map(function(f){return '<option value="'+f.id+'">'+esc(f.name)+'</option>';}).join('')+'<option value="lunchbox">도시락 · 이전 저장 방식</option>';
  $('#ar-menu-choices').innerHTML=C.data.activeCatalog.items.map(function(m){return '<label class="chk"><input type="checkbox" value="'+m.id+'"><span>'+esc(m.name)+'</span></label>';}).join('');
  choiceUI=window.MEGASPOT_RECEPTION_CHOICES.bind({format:$('#ar-format'),course:$('#ar-course'),budget:$('#ar-budget'),budgetGroup:$('#ar-budget-group'),label:$('#ar-choice-label'),hint:$('#ar-choice-hint'),esc:esc,preserveLegacy:true,allowManual:true});
  courseOptions();fillTime('');
  $('#ar-load').addEventListener('click',function(){load($('#ar-ref').value);});
  $('#ar-ref').addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();load(this.value);}});
  $('#ar-ref').addEventListener('input',function(){++state.request;$('#ar-load').disabled=false;if(state.target&&this.value.trim().toUpperCase()!==state.target.ref){state.target=null;remember(null);}paint();});
  $('#ar-form').addEventListener('submit',function(e){e.preventDefault();});
  if(CIT){$('#ar-custom').innerHTML=CIT.html('직접 추가 품목');CIT.bind($('#ar-custom'),function(){state.dirty=true;paint();});}
  $('#ar-form').addEventListener('input',function(e){if(e.target.id!=='ar-ref')state.dirty=true;paint();});
  $('#ar-form').addEventListener('change',function(e){if(e.target.id!=='ar-ref')state.dirty=true;paint();});
  $('#ar-save').addEventListener('click',function(){
    if(state.busy||!validTarget())return;
    var ref=state.target.ref,body=config();
    if(unchangedConfig(body)){
      if(!timeOnly(body)){state.dirty=false;X.note($('#ar-msg'),'저장된 내용과 같습니다.',true);paint();return;}
      busy(true);saveTime(body).catch(error).finally(function(){busy(false);});return;
    }
    if(!quoteConfig(body).ok&&!(body.status!=='confirmed'&&C.selection(body)))return;
    busy(true);X.A('/inquiries/'+encodeURIComponent(ref),{method:'PATCH',body:{reception:body,reception_revision:C.revision(state.target.data)}}).then(function(r){state.target.data=Object.assign({},state.target.data,{reception:r.reception,reception_revision:r.reception_revision});remember(r.reception);state.dirty=false;X.note($('#ar-msg'),includedInQuote()?'문의 '+ref+'의 케이터링 구성과 금액을 저장했습니다. 연결 예약은 변경된 금액을 확인하고 확정서를 다시 발급해 주세요.':'문의 '+ref+'에 상담 구성을 저장했습니다. 금액도 반영하려면 대관 견적에 넣은 뒤 견적 저장을 눌러 주세요.',true);M.toast('케이터링 구성을 저장했습니다.');}).catch(error).finally(function(){busy(false);});
  });
  $('#ar-to-quote').addEventListener('click',function(){
    if(state.busy)return;var input=config(),snapshot=pricedSnapshot(input),rec=C.selection(input),q=quoteConfig(input);
    if((!rec&&!snapshot&&!timeOnly(input))||input.status==='cancelled')return;
    if($('#ar-ref').value.trim()&&!validTarget()){X.note($('#ar-msg'),'문의 불러오기를 먼저 눌러 연결할 고객을 확인해 주세요.');return;}
    if(!q.ok&&!validTarget()){X.note($('#ar-msg'),'상담 중인 구성은 문의를 불러와 저장한 뒤 견적에 연결해 주세요.');return;}
    var context=target(),timing=state.target&&timeOnly(input),alreadyIncluded=includedInQuote();busy(true);
    if(timing||snapshot){
      var saveTiming=timing?saveTime(input):Promise.resolve();
      saveTiming.then(function(r){
        if(r&&alreadyIncluded)return true;
        if(state.target)context.reception_revision=r?.revision??C.revision(state.target.data);
        return X.receptionToQuote(context,snapshot||input,snapshot||(q.ok?{...q,...rec}:rec));
      }).then(function(added){if(added){state.dirty=false;state.foodQuote=null;state.quoteDraft=null;}}).catch(error).finally(function(){busy(false);});
      return;
    }
    var save=state.target?X.A('/inquiries/'+encodeURIComponent(state.target.ref),{method:'PATCH',body:{reception:input,reception_revision:C.revision(state.target.data)}}).then(function(r){state.target.data=Object.assign({},state.target.data,{reception:r.reception,reception_revision:r.reception_revision});context.reception_revision=r.reception_revision;rec=r.reception;return r;}):Promise.resolve();
    save.then(function(){return X.receptionToQuote(context,input,q.ok?Object.assign(q,rec):rec);}).then(function(added){if(added){state.dirty=false;state.foodQuote=null;state.quoteDraft=null;}}).catch(error).finally(function(){busy(false);});
  });
  $('#ar-copy').addEventListener('click',function(){
    var cfg=config(),snapshot=pricedSnapshot(cfg);
    if(snapshot){
      M.copy('안녕하세요, 메가스팟입니다.\n문의하신 케이터링 구성을 안내드립니다.\n\n'+snapshotRows(snapshot).map(function(row){return '· '+row.join(' ');}).join('\n')).then(function(ok){M.toast(ok?'고객 안내문을 복사했습니다.':'복사하지 못했습니다.');});
      return;
    }
    var active=C.isActive(cfg.course),reply=active?C.customerReply(cfg):C.customerText(cfg.people,cfg.format,cfg.course);
    M.copy(reply+(!active&&cfg.meal_time?'\n\n'+T.label('reception')+' '+cfg.meal_time:'')+(cfg.note?'\n\n요청·안내: '+cfg.note:'')).then(function(ok){M.toast(ok?'고객 안내문을 복사했습니다.':'복사하지 못했습니다.');});
  });
  $('#ar-open').addEventListener('click',function(){if(state.target)X.openInquiry(state.target.ref);});
  window.addEventListener('beforeunload',function(e){if(state.dirty){e.preventDefault();e.returnValue='';}});
  X.openReception=function(ref,context){
    if(state.busy){M.toast('케이터링 저장이 끝난 뒤 다시 열어 주세요.');return;}
    if(!ref){
      if(state.dirty&&!confirm('작성 중인 케이터링을 바꾸고 이 견적 조건을 불러올까요?'))return;
      context=context||{};var saved=context.reception||{};state.target=null;state.foodQuote=context.foodQuote||null;state.quoteDraft=context.quoteDraft||null;state.dirty=false;++state.request;$('#ar-ref').value='';
      $('#ar-customer').value=context.customer||'';$('#ar-phone').value=context.phone||'';$('#ar-date').value=context.date||'';$('#ar-space').value=context.space||'megaspot-gundae';$('#ar-people').value=saved.people||context.people||50;$('#ar-format').value=saved.format||'table';courseOptions(saved.course);fillPreferences(saved);$('#ar-status').value=saved.status||'pending';$('#ar-note').value=saved.note||'';if(CIT)CIT.set($('#ar-custom'),FS.customItems(saved.custom_items));$('#ar-msg').hidden=true;
      remember((state.foodQuote||state.quoteDraft)?.extras?.find(function(row){return row.kind==='reception';})?.reception);
    }
    state.initialized=true;state.opening=true;X.go('reception');state.opening=false;if(ref)load(ref);
  };
  X.register('reception',function(){paint();if(state.opening)return;if(state.target&&!state.dirty&&!state.busy){load(state.target.ref);return;}if(!state.initialized){state.initialized=true;var ref=X.quoteInquiryRef();if(ref)load(ref);}});
  window.addEventListener('food-pricing-updated',function(e){if(e.detail.service!=='reception')return;courseOptions($('#ar-course').value);paint();});
  paint();if(X.visible()&&X.current()==='reception')X.go('reception');
})();
