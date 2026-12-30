/* 문의에 저장한 칵테일과 견적의 구성을 함께 관리합니다. */
(function(){
  'use strict';
  var X=window.MEGASPOT_ADMIN,M=window.MEGASPOT,C=window.MEGASPOT_COCKTAIL_CALC,T=window.MEGASPOT_FOOD_TIME,F=window.MEGASPOT_FOOD_SERVICES;
  if(!X||!M||!C||!T||!F)return;
  var CIT=window.MEGASPOT_CUSTOM_ITEMS_UI;
  var $=M.$,state={target:null,foodQuote:null,dirty:false,busy:false,request:0,opening:false,pricing:null,loadingPricing:false,pricingDraft:null,pricingRevision:0,pricingDirty:false,savingPricing:false,saved:null,loadedConfig:null};
  function config(){
    var q=C.quote({cups:$('#ak-cups').value,menus:Array.from($('#ak-menus').selectedOptions).map(function(o){return o.value;}),
      nonalcohol:$('#ak-nonalcohol').checked,note:$('#ak-note').value.trim(),custom_items:CIT?CIT.read($('#ak-custom')):[]});
    q.status=$('#ak-status').value;
    q.summary=C.summary(q);
    q.meal_time=$('#ak-time').value;
    q.menu_names=q.menus.map(function(k){return C.names[k];});
    return q;
  }
  function fillTime(value){$('#ak-time').innerHTML=T.options(value||'','시간 미정');}
  function configKey(value){var key=[value.cups,value.menus,value.nonalcohol,value.note,value.status],custom=F.customItems(value.custom_items);if(custom.length)key.push(custom);return JSON.stringify(key);}
  function remember(saved){
    state.saved=saved&&!saved.removed&&saved.status!=='cancelled'?saved:null;
    state.loadedConfig=state.saved?configKey(config()):null;
  }
  function unchangedConfig(value){return !!state.saved&&configKey(value)===state.loadedConfig;}
  function timeOnly(value){return unchangedConfig(value)&&value.meal_time!==(state.saved.meal_time||'');}
  function pricedSnapshot(value){return unchangedConfig(value)&&F.amount('cocktail',state.saved)>0?{...state.saved,meal_time:value.meal_time}:null;}
  function includedInQuote(){
    var data=state.target?.data;
    return !!(data&&(data.cocktail_in_quote||Number(data.included_cocktail_amount)>0));
  }
  function valid(){return state.target&&$('#ak-ref').value.trim().toUpperCase()===state.target.ref&&['삭제됨','대기 취소','취소·환불'].indexOf(state.target.status)<0;}
  function priceNumber(v){return v===''?NaN:Number(v);}
  function priceValid(){return state.pricingDraft&&state.pricingDraft.every(function(row){var supply=priceNumber(row.vendor_supply),sale=priceNumber(row.sale_price);return Number.isSafeInteger(supply)&&supply>=0&&supply<=100000000&&Number.isSafeInteger(sale)&&sale>0&&sale<=100000000;});}
  function draftRows(rows){return rows.map(function(row){return {cups:row.cups,vendor_supply:String(row.vendor_supply),sale_price:String(row.sale_price)};});}
  function acceptPricing(r){state.pricing=r.packages;state.pricingDraft=draftRows(r.packages);state.pricingRevision=r.revision;state.pricingDirty=false;C.setPricing(r.public);var select=$('#ak-cups'),selected=select.value;select.innerHTML=Object.keys(C.prices).map(function(n){return '<option value="'+n+'">'+n+'잔 · '+C.won(C.prices[n])+'</option>';}).join('');if(selected)select.value=selected;pricingTable();paint();}
  function pricingTable(){
    if(!state.pricingDraft)return;
    var selected=Number($('#ak-cups').value);
    $('#ak-pricing').innerHTML='<div class="ak-price-scroll" tabindex="0" role="region" aria-label="칵테일 패키지 가격표"><table class="ak-price-table"><thead><tr><th scope="col">패키지</th><th scope="col">업체 공급가</th><th scope="col">판매가<br>(부가세 별도)</th><th scope="col">출장·제조비<br>(부가세 별도)</th><th scope="col">패키지 마진</th><th scope="col">마진율<br>(판매가 기준)</th><th scope="col">부가세</th><th scope="col">고객 합계</th></tr></thead><tbody>'+state.pricingDraft.map(function(row){return '<tr data-package="'+row.cups+'"'+(row.cups===selected?' class="is-selected"':'')+'><th scope="row">'+row.cups+'잔</th><td><input class="input ak-price-input" type="number" min="0" max="100000000" step="1" required data-price-field="vendor_supply" aria-label="'+row.cups+'잔 업체 공급가" value="'+M.esc(row.vendor_supply)+'"></td><td><input class="input ak-price-input" type="number" min="1" max="100000000" step="1" required data-price-field="sale_price" aria-label="'+row.cups+'잔 판매가" value="'+M.esc(row.sale_price)+'"></td><td>'+C.won(C.fee())+'</td><td data-price-out="margin"></td><td data-price-out="rate"></td><td data-price-out="vat"></td><td data-price-out="total"></td></tr>';}).join('')+'</tbody></table></div>';
    pricingPreview();
  }
  function pricingPreview(){
    if(!state.pricingDraft)return;
    state.pricingDraft.forEach(function(row){var el=$('#ak-pricing [data-package="'+row.cups+'"]'),supply=priceNumber(row.vendor_supply),sale=priceNumber(row.sale_price),valid=Number.isSafeInteger(supply)&&supply>=0&&Number.isSafeInteger(sale)&&sale>0&&supply<=100000000&&sale<=100000000,margin=sale-supply;
      ['margin','rate','vat','total'].forEach(function(k){var value=k==='margin'?C.won(margin):k==='rate'?(margin/sale*100).toFixed(1)+'%':k==='vat'?C.won(Math.round((sale+C.fee())/10)):C.won(sale+C.fee()+Math.round((sale+C.fee())/10));el.querySelector('[data-price-out="'+k+'"]').textContent=valid?value:'입력 확인';});el.classList.toggle('is-loss',valid&&margin<0);
    });
    $('#ak-pricing-save').disabled=state.savingPricing||state.busy||!state.pricingDirty||!priceValid();$('#ak-pricing-reload').disabled=state.savingPricing;$('#ak-pricing-state').textContent=state.savingPricing?'저장 중…':state.pricingDirty?'수정한 가격이 아직 저장되지 않았습니다.':'패키지 마진은 판매가−공급가입니다. 고객 합계에는 바텐더 출장·제조비 20만원과 부가세가 포함됩니다.';
    $('#ak-pricing').querySelectorAll('input').forEach(function(el){el.disabled=state.savingPricing;});
  }
  function loadPricing(force){
    if((state.pricing&&!force)||state.loadingPricing||state.savingPricing)return Promise.resolve();state.loadingPricing=true;
    return X.A('/cocktail/pricing').then(acceptPricing).catch(function(e){if(!state.pricing)$('#ak-pricing').textContent='가격표를 불러오지 못했습니다. 다시 불러오기를 눌러 주세요.';if(!X.guard(e))X.note($('#ak-pricing-msg'),e.message||'가격표를 불러오지 못했습니다.');}).finally(function(){state.loadingPricing=false;});
  }
  function savePricing(){
    if(!state.pricingDirty||state.savingPricing||state.busy||!priceValid()||!$('#ak-pricing-form').reportValidity())return;
    state.savingPricing=true;pricingPreview();paint();var packages=state.pricingDraft.map(function(row){return {cups:row.cups,vendor_supply:priceNumber(row.vendor_supply),sale_price:priceNumber(row.sale_price)};});
    X.A('/cocktail/pricing',{method:'PUT',body:{revision:state.pricingRevision,packages:packages}}).then(function(r){acceptPricing(r);X.note($('#ak-pricing-msg'),'가격표를 저장했습니다. 홈페이지·PDF·계산기에 적용됩니다. 기존 저장·발행 견적의 금액은 유지됩니다.',true);M.toast('칵테일 가격표를 저장했습니다.');}).catch(function(e){if(!X.guard(e))X.note($('#ak-pricing-msg'),e.message||'가격표를 저장하지 못했습니다.');}).finally(function(){state.savingPricing=false;pricingPreview();paint();});
  }
  function paint(){
    var q=config(),snapshot=pricedSnapshot(q),tooMany=$('#ak-menus').selectedOptions.length>8,foodQuote=!!state.foodQuote;
    var summary=snapshot?snapshot.cups+'잔 패키지 · 저장 금액 '+C.won(F.amount('cocktail',snapshot))+(snapshot.vat_excluded?' (부가세 포함)':' (부가세 조건 확인 필요)'):q.summary;
    $('#ak-result').textContent=tooMany?'희망 메뉴는 최대 8개까지 선택해 주세요.':q.status==='cancelled'?'취소 · 합계 제외':summary+(q.meal_time?' · '+T.label('cocktail')+' '+q.meal_time:'');
    $('#ak-link-fields').hidden=$('#ak-save').hidden=$('#ak-status-field').hidden=foodQuote;
    $('#ak-save').textContent=timeOnly(q)?'시간 변경 저장':'이 문의에 저장';
    var actionLabel=foodQuote?'식음료 견적에 반영 →':'대관 견적에 넣기 →';
    if($('#ak-to-quote').textContent!==actionLabel)$('#ak-to-quote').textContent=actionLabel;
    $('#ak-save').disabled=state.busy||state.savingPricing||!valid()||tooMany;
    $('#ak-to-quote').disabled=state.busy||state.savingPricing||!(foodQuote?(snapshot||state.pricing):valid())||tooMany||q.status==='cancelled';
    $('#ak-open').hidden=!state.target;
    pricingTable();
    var saved=state.saved;
    $('#ak-saved-price').textContent=saved&&(!saved.vat_excluded||saved.price!==C.prices[saved.cups])?'구성을 변경하면 현재 판매가와 부가세를 적용합니다. 시간만 변경하면 저장된 금액을 유지합니다.':'';
    $('#ak-target').textContent=foodQuote?'식음료 단독 견적의 출장 칵테일 구성입니다.':state.target?state.target.ref+' · '+(state.target.name||'')+(state.dirty?' · 변경 내용 미저장':''):'문의관리에서 칵테일 계산·변경을 눌러도 연결됩니다.';
  }
  function fill(q,saved){
    $('#ak-cups').value=q.cups||100;$('#ak-status').value=q.status||'pending';
    $('#ak-note').value=q.note||'';$('#ak-nonalcohol').checked=!!q.nonalcohol;
    if(CIT)CIT.set($('#ak-custom'),F.customItems(q.custom_items));
    fillTime(q.meal_time);
    Array.from($('#ak-menus').options).forEach(function(o){o.selected=(q.menus||[]).indexOf(o.value)>=0;});
    remember(saved);
    $('#ak-msg').hidden=true;paint();
  }
  function busy(on){state.busy=on;$('#ak-form').querySelectorAll('input,select,textarea,button').forEach(function(el){el.disabled=on;});paint();}
  function error(e){if(!X.guard(e))X.note($('#ak-msg'),e.message||'처리하지 못했습니다.');}
  function load(ref){ref=String(ref||'').trim().toUpperCase();if(!/^[A-Z0-9-]{4,20}$/.test(ref)){X.note($('#ak-msg'),'문의번호를 확인해 주세요.');return Promise.resolve(false);}if(state.busy)return Promise.resolve(false);if(state.dirty&&!confirm('저장하지 않은 칵테일 변경 내용을 바꾸고 문의를 불러올까요?'))return Promise.resolve(false);var request=++state.request;busy(true);
    return X.A('/inquiries/'+encodeURIComponent(ref)).then(function(r){
      if(request!==state.request)return false;
      state.target=r.item;state.foodQuote=null;state.dirty=false;$('#ak-ref').value=ref;
      var data=r.item.data||{};
      fill(Object.assign({},data.cocktail,{meal_time:data.cocktail?.meal_time??data.food_request?.cocktail?.time}),data.cocktail);
      return true;
    }).catch(function(e){if(request===state.request)error(e);return false;}).finally(function(){if(request===state.request)busy(false);});
  }
  function saveTime(value,ref,revision){
    var path='inquiry/'+encodeURIComponent(ref)+'/cocktail';
    return X.A('/reservation-services/'+path,{method:'PUT',body:{meal_time:value.meal_time,expected_revision:revision}}).then(function(r){
      state.saved={...state.saved,meal_time:r.meal_time};
      state.target.data={...state.target.data,cocktail:state.saved,reception_revision:r.revision};
      state.dirty=false;
      X.note($('#ak-msg'),'시간을 변경했습니다. 기존 금액이 유지됩니다.'+(r.confirm_doc_invalidated?' 예약확정서를 다시 발급해 주세요.':''),true);
      M.toast('칵테일 시간을 변경했습니다.');
      window.dispatchEvent(new CustomEvent('admin-service-status-saved',{detail:{target:path,inquiry_ref:ref,status:state.saved.status,quote_no:r.quote_no,revision:r.revision}}));
      return true;
    });
  }
  function save(){
    if(!valid()||state.busy||$('#ak-menus').selectedOptions.length>8)return Promise.resolve(false);
    var body=config(),ref=state.target.ref,revision=Number(state.target.data.reception_revision)||0,timing=timeOnly(body);
    if(unchangedConfig(body)&&!timing){state.dirty=false;X.note($('#ak-msg'),'저장된 내용과 같습니다.',true);paint();return Promise.resolve(true);}
    busy(true);
    var pending=timing?saveTime(body,ref,revision):X.A('/inquiries/'+encodeURIComponent(ref),{method:'PATCH',body:{cocktail:body,reception_revision:revision}}).then(function(r){
      state.target.data=Object.assign({},state.target.data,{cocktail:r.cocktail,reception_revision:r.reception_revision});
      remember(r.cocktail);state.dirty=false;
      X.note($('#ak-msg'),'칵테일을 저장했습니다. 견적에 포함한 구성은 예약 금액에도 반영됩니다. 구성이 바뀐 예약은 확정서를 다시 발급해 주세요.',true);M.toast('칵테일 구성을 저장했습니다.');return true;
    });
    return pending.catch(function(e){error(e);return false;}).finally(function(){busy(false);});
  }
  $('#ak-cups').innerHTML=Object.keys(C.prices).map(function(n){return '<option value="'+n+'">'+n+'잔 · '+C.won(C.prices[n])+'</option>';}).join('');$('#ak-menus').innerHTML=Object.keys(C.names).map(function(k){return '<option value="'+k+'">'+M.esc(C.names[k])+'</option>';}).join('');
  fillTime('');
  $('#ak-pricing-form').addEventListener('submit',function(e){e.preventDefault();savePricing();});
  $('#ak-pricing-reload').addEventListener('click',function(){loadPricing(true);});
  $('#ak-pricing').addEventListener('input',function(e){var input=e.target.closest('[data-price-field]');if(!input)return;var cups=Number(input.closest('[data-package]').dataset.package),row=state.pricingDraft.find(function(x){return x.cups===cups;});row[input.dataset.priceField]=input.value;state.pricingDirty=true;pricingPreview();});
  if(CIT){$('#ak-custom').innerHTML=CIT.html('직접 추가 품목');CIT.bind($('#ak-custom'),function(){state.dirty=true;paint();});}
  $('#ak-form').addEventListener('submit',function(e){e.preventDefault();});['input','change'].forEach(function(name){$('#ak-form').addEventListener(name,function(e){if(e.target.id!=='ak-ref')state.dirty=true;paint();});});$('#ak-ref').addEventListener('input',function(){++state.request;$('#ak-load').disabled=false;if(state.target&&this.value.trim().toUpperCase()!==state.target.ref){state.target=null;remember(null);}paint();});$('#ak-ref').addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();load(this.value);}});$('#ak-load').addEventListener('click',function(){load($('#ak-ref').value);});$('#ak-save').addEventListener('click',save);$('#ak-open').addEventListener('click',function(){if(state.target)X.openInquiry(state.target.ref);});
  $('#ak-to-quote').addEventListener('click',function(){
    if(state.foodQuote){
      var q=config(),snapshot=pricedSnapshot(q);
      if(!(snapshot||state.pricing)||state.busy||state.savingPricing||$('#ak-menus').selectedOptions.length>8||q.status==='cancelled')return;
      var previous=snapshot&&state.foodQuote.extras?.find(function(row){return row.kind==='cocktail';});
      var row=previous?{...previous,cocktail:snapshot}:F.extra('cocktail',snapshot||q);
      if(X.setFoodQuoteItem(state.foodQuote,row)){state.dirty=false;state.foodQuote=null;paint();}
      return;
    }
    if(!valid()||state.busy)return;
    var timing=timeOnly(config()),alreadyIncluded=includedInQuote();
    var next=state.dirty||timing?save():Promise.resolve(true);
    next.then(function(ok){if(ok&&!(timing&&alreadyIncluded))return X.foodToQuote(state.target.ref,'cocktail',state.target.data.cocktail||config(),state.target.data.reception_revision||0);}).catch(error);
  });
  window.addEventListener('beforeunload',function(e){if(state.dirty||state.pricingDirty){e.preventDefault();e.returnValue='';}});window.addEventListener('admin-food-saved',function(e){if(state.target&&e.detail.ref===state.target.ref&&!state.dirty)load(state.target.ref);});
  X.openCocktailQuote=function(draft,value){
    if(state.busy||state.dirty&&!confirm('작성 중인 칵테일을 바꾸고 이 견적 조건을 불러올까요?'))return;
    state.foodQuote=draft;state.target=null;state.dirty=false;$('#ak-ref').value='';fill(value||{},draft.extras?.find(function(row){return row.kind==='cocktail';})?.cocktail);
    X.go('cocktail');
  };
  X.openCocktail=function(ref){if(state.busy)return;state.opening=true;X.go('cocktail');state.opening=false;load(ref);};X.register('prices-cocktail',function(){loadPricing();});X.register('cocktail',function(){loadPricing();paint();if(state.opening||state.busy||state.dirty||state.foodQuote)return;var ref=state.target?state.target.ref:X.quoteInquiryRef();if(ref)load(ref);});paint();if(X.visible()&&X.current()==='cocktail')X.go('cocktail');
})();
