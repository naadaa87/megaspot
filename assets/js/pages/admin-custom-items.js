/* 관리자 식음료 견적의 '직접 추가 품목' 입력 칸 — 출장뷔페·칵테일·케이터링이 함께 씁니다 (2026-12-30).
   품목 이름·수량·단가(부가세 별도)를 적으면 견적 합계에 더해집니다. 정리 규칙은 food-services.js customItems() 입니다. */
(function(){
  'use strict';
  var MAX=10;
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function rowHtml(item){
    item=item||{};
    return '<div class="cit-row" data-cit-row>'
      +'<input class="input cit-name" data-cit="name" maxlength="40" placeholder="품목 이름 (예: 얼음 추가)" aria-label="품목 이름" value="'+esc(item.name||'')+'">'
      +'<input class="input cit-qty" data-cit="qty" type="number" inputmode="numeric" min="1" max="9999" step="1" aria-label="수량" value="'+esc(item.qty||1)+'">'
      +'<input class="input cit-price" data-cit="unit_price" type="number" inputmode="numeric" min="0" max="100000000" step="1000" placeholder="단가 (원)" aria-label="단가 (원, 부가세 별도)" value="'+esc(item.unit_price==null?'':item.unit_price)+'">'
      +'<button type="button" class="btn btn-ghost btn-sm cit-del" data-cit-del aria-label="이 품목 지우기">삭제</button>'
      +'</div>';
  }
  function html(title){
    return '<div class="f cit" data-custom-items>'
      +'<label>'+esc(title||'직접 추가 품목')+' <span class="tiny muted">(품목 이름 · 수량 · 단가, 부가세 별도)</span></label>'
      +'<div class="cit-head tiny muted" aria-hidden="true"><span>품목</span><span>수량</span><span>단가 (원)</span><span></span></div>'
      +'<div class="cit-rows" data-cit-rows></div>'
      +'<button type="button" class="btn btn-light btn-sm cit-add" data-cit-add>+ 품목 직접 입력</button>'
      +'<p class="tiny muted cit-hint" data-cit-hint hidden></p>'
      +'</div>';
  }
  function box(root){return root&&(root.matches&&root.matches('[data-custom-items]')?root:root.querySelector('[data-custom-items]'));}
  function rawRows(root){
    var b=box(root);if(!b)return [];
    return Array.from(b.querySelectorAll('[data-cit-row]')).map(function(row){
      var get=function(k){return row.querySelector('[data-cit="'+k+'"]').value;};
      return {name:get('name'),qty:get('qty'),unit_price:get('unit_price')};
    });
  }
  // 이름과 단가가 모두 적힌 줄만 견적에 넣습니다. 빈 줄은 무시하고, 반쯤 적힌 줄은 안내합니다.
  function read(root){
    var out=[];
    rawRows(root).forEach(function(r){
      var name=String(r.name||'').replace(/\s+/g,' ').trim(),qty=Number(r.qty||1),price=r.unit_price===''?NaN:Number(r.unit_price);
      if(!name||!Number.isSafeInteger(qty)||qty<1||qty>9999||!Number.isSafeInteger(price)||price<0||price>100000000)return;
      out.push({name:name.slice(0,40),qty:qty,unit_price:price});
    });
    return out.slice(0,MAX);
  }
  function incomplete(root){
    return rawRows(root).filter(function(r){
      var name=String(r.name||'').trim(),hasPrice=r.unit_price!=='';
      if(!name&&!hasPrice)return false;
      var qty=Number(r.qty||1),price=Number(r.unit_price);
      return !name||!hasPrice||!Number.isSafeInteger(qty)||qty<1||qty>9999||!Number.isSafeInteger(price)||price<0||price>100000000;
    }).length;
  }
  function paint(root){
    var b=box(root);if(!b)return;
    var n=b.querySelectorAll('[data-cit-row]').length,bad=incomplete(root),hint=b.querySelector('[data-cit-hint]');
    b.querySelector('.cit-head').hidden=!n;
    b.querySelector('[data-cit-add]').disabled=n>=MAX;
    hint.hidden=!bad&&n<MAX;
    hint.textContent=bad?'품목 이름과 단가(0원 이상 정수), 수량(1 이상)을 모두 적은 줄만 견적에 들어갑니다.':'직접 추가 품목은 '+MAX+'개까지 넣을 수 있습니다.';
  }
  function set(root,items){
    var b=box(root);if(!b)return;
    b.querySelector('[data-cit-rows]').innerHTML=(Array.isArray(items)?items:[]).slice(0,MAX).map(rowHtml).join('');
    paint(root);
  }
  function bind(root,onChange){
    var b=box(root);if(!b||b.dataset.citBound)return;b.dataset.citBound='1';
    var changed=function(){paint(root);if(onChange)onChange(read(root));};
    b.addEventListener('click',function(e){
      if(e.target.closest('[data-cit-add]')){
        if(b.querySelectorAll('[data-cit-row]').length>=MAX)return;
        b.querySelector('[data-cit-rows]').insertAdjacentHTML('beforeend',rowHtml());
        var rows=b.querySelectorAll('[data-cit-row]');rows[rows.length-1].querySelector('[data-cit="name"]').focus();
        changed();
      }else if(e.target.closest('[data-cit-del]')){
        var row=e.target.closest('[data-cit-row]');row.parentNode.removeChild(row);changed();
      }
    });
    b.addEventListener('input',function(e){if(e.target.closest('[data-cit]'))changed();});
    paint(root);
  }
  window.MEGASPOT_CUSTOM_ITEMS_UI={html:html,bind:bind,read:read,set:set,incomplete:incomplete,max:MAX};
})();
