/* Shared event journey: room conditions, food, visit and a transparent combined estimate. */
(function(){
  'use strict';
  var M=window.MEGASPOT,CC=window.MEGASPOT_CATERING_CALC,CK=window.MEGASPOT_COCKTAIL_CALC,RC=window.MEGASPOT_RECEPTION_CALC;
  if(!M)return;
  var esc=M.esc,foodTime=window.MEGASPOT_FOOD_TIME,key='ms_event_plan_v1',saved={},transient=null,form={};
  try{var raw=JSON.parse(sessionStorage.getItem(key)||'null');if(raw&&Date.now()-raw.t<6*3600e3)saved=raw;}catch(e){}
  form=saved.form||{};
  var q=new URLSearchParams(location.search);
  function won(v){return Math.round(v).toLocaleString('ko-KR')+'원';}
  function persist(){saved.t=Date.now();try{sessionStorage.setItem(key,JSON.stringify(saved));}catch(e){}}
  function capture(root){var data={};if(!root)return data;root.querySelectorAll('input[name],select[name],textarea[name]').forEach(function(x){if(x.type==='checkbox'){if(!data[x.name])data[x.name]=[];if(x.checked)data[x.name].push(x.value);}else data[x.name]=x.value;});return data;}
  function restore(root,data){if(!root||!data)return;root.querySelectorAll('[name]').forEach(function(x){if(!Object.prototype.hasOwnProperty.call(data,x.name))return;if(x.type==='checkbox')x.checked=Array.isArray(data[x.name])?data[x.name].indexOf(x.value)>=0:!!data[x.name];else x.value=data[x.name];});}
  function initial(params,space){var state=transient?transient.state:saved.state||{};var res=Object.assign({},state,params);if(transient)res=Object.assign(res,transient.state);res.opt=state.opt;if(!transient&&params.people!=null&&params.people!=='')res.requestedPeople=params.people;if(res.requestedPeople)res.people=res.requestedPeople;return res;}
  function syncFoodTimeRequirements(root){
    if(!foodTime)return;
    var dated=!!root.querySelector('input[name="date"]')?.value&&!root.querySelector('[name="event_date_unknown"]:checked');
    root.querySelectorAll('[data-food-service-time]').forEach(function(field){
      var kind=field.dataset.foodServiceTime,checkName=kind==='catering'?'rv_cat_on':kind+'_on';
      var required=dated&&q.has(kind)&&!!root.querySelector('[name="'+checkName+'"]:checked');
      field.required=required;
      field.options[0].textContent=required?'시작 시간 선택':'상담 후 결정';
      field.parentElement.querySelector('[data-food-time-note]').textContent=required?'(필수)':'(선택)';
    });
  }
  function receptionFields(){var d=RC&&RC.data.activeCatalog;if(!d)return '';return '<div class="f plan-reception"><label class="chk"><input type="checkbox" name="reception_on" value="1"><span><b>출장 케이터링</b><small>테이블 / 박스 / 다과 / 도시락</small></span></label><div data-reception-body hidden><div class="field-row"><div class="f"><label for="plan-format">제공 방식</label><select class="select" id="plan-format" name="reception_format"><option value="">상담 후 결정</option>'+d.formats.map(function(f){return '<option value="'+f.id+'">'+esc(f.name)+'</option>';}).join('')+'</select></div><div class="f"><label id="plan-choice-label" for="plan-course">희망 구성 · 참고 코스</label><select class="select" id="plan-course" name="reception_course">'+RC.activeCourses().map(function(c){return '<option value="'+c.id+'"'+(c.id==='cf-custom'?' selected':'')+'>'+esc(c.name)+(c.price!=null?' · 1인 '+won(c.price):' · 상담 후 견적')+'</option>';}).join('')+'</select><p class="hint" id="plan-choice-hint"></p></div></div><div class="field-row"><div class="f"><label for="plan-food-people">케이터링 인원</label><input class="input" id="plan-food-people" name="reception_people" type="number" min="1" max="100000" placeholder="비워 두면 대관 인원과 같음"></div><div class="f" id="plan-budget-group"><label for="plan-food-budget">희망 1인 예산 (원, 선택)</label><input class="input" id="plan-food-budget" name="reception_budget" type="number" min="1" max="10000000" inputmode="numeric" placeholder="확정 가격으로 합산하지 않습니다"></div></div>'+(foodTime?'<div class="f"><label for="plan-food-meal-time">'+foodTime.label('reception')+' <small class="muted" data-food-time-note>(선택)</small></label><select class="select" id="plan-food-meal-time" name="reception_meal_time" data-food-service-time="reception">'+foodTime.options('','상담 후 결정')+'</select></div>':'')+'<details class="plan-food-menu"><summary>희망 메뉴 선택 · 변경 (선택사항)</summary><div class="plan-food-menu-grid">'+d.items.map(function(m){return '<label class="chk"><input type="checkbox" name="reception_menu" value="'+m.id+'"><span>'+esc(m.name)+'</span></label>';}).join('')+'</div></details><div class="f"><label for="plan-food-note">케이터링 추가 요청 (선택)</label><textarea class="textarea" id="plan-food-note" name="reception_note" maxlength="500" placeholder="알레르기·제공량·희망 세팅 등"></textarea></div><p class="small" data-reception-sum></p><p class="hint">추천 구성과 메뉴는 상담 예시입니다. 메뉴·제공량·가격은 상담 후 확정하며 미확정 금액은 합계에서 제외합니다. 메뉴·출장·세팅비는 부가세 별도이며 최종 공급가액에 부가세 10%를 더합니다.</p><a href="/reception/" class="plan-detail">케이터링 메뉴·제공 방식 보기 →</a></div></div>';}
  function fields(){
    return '<div class="plan-fields">'
      + '<section class="rv-step plan-services" id="event-food"><h4><span>3</span>식음료 선택</h4>'
      + '<p class="hint">행사에 필요한 식사와 음료를 선택해 주세요.</p>'
      + (CC ? CC.formBlock('rv_cat') : '') + receptionFields() + (CK ? CK.formBlock('rv') : '')
      + '<div class="plan-service-links">'
      + '<a href="/catering/">출장뷔페 메뉴 <span aria-hidden="true">→</span></a>'
      + '<a href="/cocktail/">칵테일 사진·맛 안내 <span aria-hidden="true">→</span></a>'
      + '</div><a class="plan-step-link" href="#event-visit">답사 옵션 보기 <span aria-hidden="true">↓</span></a></section>'
      + '<section class="rv-step plan-visit" id="event-visit"><h4><span>4</span>답사 신청 <em>공간을 보고 결정해도 됩니다</em></h4>'
      + (M.visitAsk ? M.visitAsk('rv_visit') : '')
      + '<label class="chk plan-unknown-date"><input type="checkbox" name="event_date_unknown" value="1"><span>행사 일정은 상담 후 정할게요</span></label>'
      + '<p class="hint">답사일과 행사일은 별개입니다. 답사 일정은 담당자가 확인 후 확정합니다.</p>'
      + '<button type="button" class="btn btn-primary plan-next" data-act="review">전체 견적 확인 <span aria-hidden="true">→</span></button>'
      + '</section></div>';
  }
  function reception(root,people){var f=function(n){return root.querySelector('[name="'+n+'"]');};if(!f('reception_on')||!f('reception_on').checked||!RC)return null;var n=f('reception_people').value||people,c=f('reception_course').value,fmt=f('reception_format').value,ids=root.querySelectorAll?Array.from(root.querySelectorAll('[name="reception_menu"]:checked')).map(function(x){return x.value;}):[];
    var rec=RC.selection({course:c,people:n,format:fmt,menu_ids:ids,budget_per_person:f('reception_budget')?f('reception_budget').value:null,request_note:f('reception_note')?f('reception_note').value:'',meal_time:f('reception_meal_time')?.value}),co=RC.course(c),r=co?RC.quote(n,fmt,c):{ok:false,message:'상담 후 견적'};
    var active=RC.isActive(c);return {selection:rec,total:r.ok?r.total:null,summary:active?RC.requestText(rec)||'케이터링 입력 내용을 확인해 주세요.':RC.inquiryText(n,fmt,c)||'도시락·핑거푸드 케이터링 상담',label:'도시락·핑거푸드 '+(co?co.name:'코스 미정')+' '+n+'명'+(RC.formatLabel(fmt)?' · '+RC.formatLabel(fmt):''),note:r.ok?(RC.isBudget(c)?'예산 기준 예상 금액 · ':'')+'메뉴 '+won(r.food)+' + '+r.feeName+' '+won(r.fee)+' · 공급가액 '+won(r.supply)+' + 부가세 10% '+won(r.vat)+' 포함':active?'상담 후 견적 · 희망 메뉴 '+(rec&&rec.menuNames.length?rec.menuNames.join(', '):'상담 후 결정')+(rec&&rec.budget_per_person?' · 희망 1인 예산 '+won(rec.budget_per_person)+' (확정 가격 아님)':''):r.message};
  }
  function quote(root,r){syncFoodTimeRequirements(root);var rows=[],pending=[],unknown=!!root.querySelector('[name="event_date_unknown"]:checked');
    rows.push({label:(saved.space==='megaspot-gundae-2'?'건대 2호':'건대 1호')+' 대관 · '+r.people+'명',amount:unknown?null:r.total,note:unknown?'날짜·시간 상담 후 산정':(r.pkg&&r.pkg.id==='full-day'?r.pkg.label+' '+r.pkg.time+' · ':'')+'부가세 포함 · 공간 옵션 포함'});
    var cat=CC&&CC.read(root,'rv_cat',r.people);if(cat)rows.push({label:'출장뷔페 · '+CC.parts(CC.quote(cat)),amount:cat.total||null,note:[cat.meal_time?foodTime.label('catering')+' '+cat.meal_time:'',cat.requires_consultation?'인원에 맞는 코스 상담 필요 · 합계 미포함':'부가세·출장비 포함'].filter(Boolean).join(' · ')});
    var rec=reception(root,r.people);if(rec)rows.push({label:rec.label,amount:rec.total,note:(rec.selection?.meal_time&&foodTime?foodTime.label('reception')+' '+rec.selection.meal_time+' · ':'')+rec.note});
    var ck=CK&&CK.read(root);if(ck)rows.push({label:'출장 칵테일 '+ck.cups+'잔',amount:(ck.vat_excluded===true?ck.total:ck.price)||null,note:[ck.meal_time?foodTime.label('cocktail')+' '+ck.meal_time:'',ck.menus&&ck.menus.length?'희망 메뉴 '+ck.menus.map(function(id){return CK.names[id];}).join(', '):'',ck.nonalcohol?'논알코올 구성 상담':'',ck.note?'요청 '+ck.note:'',ck.vat_excluded===true?'패키지 판매가 '+won(ck.price)+(ck.bartender_fee!=null?' + 바텐더 출장 및 제조 '+won(ck.bartender_fee):'')+' + 부가세 '+won(ck.vat)+' 포함 · 출장·운영 조건 확인 필요':'이전 저장 금액 · 부가세·출장·운영 조건 확인 전'].filter(Boolean).join(' · ')});
    var total=0;rows.forEach(function(x){if(x.amount==null)pending.push(x.label);else total+=x.amount;});
    var incomplete=unknown||pending.length>0||!!rec||!!ck;
    var visit=M.visitRead?M.visitRead(root,'rv_visit'):null;
    var visitText=visit&&M.visitLabel?'현장답사 희망: '+M.visitLabel(visit):'';
    var html='<dl class="plan-costs">'+rows.map(function(x){return '<div><dt>'+esc(x.label)+'<small>'+esc(x.note)+'</small></dt><dd>'+esc(x.amount==null?'상담 후 안내':won(x.amount))+'</dd></div>';}).join('')+'</dl>'+(visitText?'<p class="plan-visit-summary">'+esc(visitText)+'<small>담당자 확인 후 답사 일정이 확정됩니다.</small></p>':'')+'<div class="plan-total"><span>'+(incomplete?'현재 계산 가능한 소계':'전체 예상 금액')+'</span><b>'+(unknown&&total===0?'상담 후 안내':won(total))+'</b></div><p class="hint">'+(incomplete?'상담 항목과 미확정 부가세·출장 조건은 소계에 포함되지 않았습니다. ':'')+'반환 보증금 '+won(r.deposit)+' 별도. 일정·제공 가능 여부 확인 후 최종 견적을 안내합니다.</p>';
    var text=rows.map(function(x){return x.label+': '+(x.amount==null?'상담 후 안내':won(x.amount))+' ('+x.note+')';}).join('\n')+'\n'+(incomplete?'계산 가능한 소계':'전체 예상 금액')+': '+won(total)+'\n반환 보증금 '+won(r.deposit)+' 별도';
    if(visitText)text+='\n'+visitText;
    return {html:html,total:total,text:text,unknownDate:unknown,incomplete:incomplete,hasFood:!!(cat||rec||ck)};
  }
  function paint(root,r){var head=root.querySelector('[data-out="head"]');if(head){var b=head.querySelector('.plan-summary');if(!b){b=document.createElement('div');b.className='plan-summary';head.appendChild(b);}b.innerHTML='<h4>선택한 행사 구성</h4>'+r.plan.html;}
    var rec=reception(root,r.people),rs=root.querySelector('[data-reception-sum]');if(rs)rs.textContent=rec?(rec.label+' · '+(rec.total==null?rec.note:won(rec.total)+' ('+rec.note+')')):'';
    root.querySelectorAll('.rv-total').forEach(function(b){b.hidden=true;});
  }
  function mergeFields(previous,incoming,params){
    var merged=Object.assign({},previous||{});
    Object.keys(incoming).forEach(function(name){
      if((params.has('catering')&&name.indexOf('rv_cat_')===0)||(params.has('cocktail')&&name.indexOf('cocktail_')===0))merged[name]=incoming[name];
    });
    return merged;
  }
  function bind(root,calc,getPeople){var box=root.querySelector('.plan-fields'),incoming=capture(box),moving=!!transient,recovered=moving?transient.fields:mergeFields(saved.fields,incoming,q),selectedCourse=!moving&&q.has('reception')?q.get('reception'):recovered.reception_course;restore(box,recovered);
    if(!moving&&q.has('reception')){root.querySelector('[name="reception_on"]').checked=true;root.querySelector('[name="reception_course"]').value=RC.isActive(q.get('reception'))?q.get('reception'):'cf-custom';var format=q.get('reception_format')||'';root.querySelector('[name="reception_format"]').value=format==='lunchbox'?'sandwichbox':format;root.querySelector('[name="reception_people"]').value=q.get('reception_people')||'';root.querySelector('[name="reception_budget"]').value=q.get('reception_budget')||'';root.querySelector('[name="reception_note"]').value=q.get('reception_note')||'';var time=root.querySelector('[name="reception_meal_time"]'),requestedTime=q.get('reception_meal_time');if(time)time.value=foodTime.valid(requestedTime)?requestedTime:'';var ids=(q.get('reception_menus')||'').split(',');root.querySelectorAll('[name="reception_menu"]').forEach(function(x){x.checked=ids.indexOf(x.value)>=0;});}
    if(RC&&RC.data.activeCatalog&&!RC.isActive(root.querySelector('[name="reception_course"]').value))root.querySelector('[name="reception_course"]').value='cf-custom';
    if(!moving&&q.get('visit')==='1'){root.querySelector('[name="rv_visit_on"]').checked=true;if(!(q.has('date')&&q.has('start')&&q.has('end')))root.querySelector('[name="event_date_unknown"]').checked=true;}
    var receptionChoices=window.MEGASPOT_RECEPTION_CHOICES.bind({format:box.querySelector('[name="reception_format"]'),course:box.querySelector('[name="reception_course"]'),budget:box.querySelector('[name="reception_budget"]'),budgetGroup:box.querySelector('#plan-budget-group'),label:box.querySelector('#plan-choice-label'),hint:box.querySelector('#plan-choice-hint'),esc:esc});
    receptionChoices.load(selectedCourse||box.querySelector('[name="reception_course"]').value);
    if(CC)CC.bind(box,'rv_cat',getPeople);if(CK)CK.bind(box);if(M.visitBind)M.visitBind(box,'rv_visit');
    function sync(){receptionChoices.sync();var body=box.querySelector('[data-reception-body]');body.hidden=!box.querySelector('[name="reception_on"]').checked;var vb=box.querySelector('.visit-ask-body');if(vb)vb.hidden=!box.querySelector('[name="rv_visit_on"]').checked;saved.fields=capture(box);persist();}
    // Text input is already priced as it is typed; its blur/change must not replace a clicked action.
    var lastFields='';
    box.addEventListener('change',function(){sync();var next=JSON.stringify(capture(box));if(next!==lastFields){lastFields=next;calc();}});
    box.addEventListener('input',function(){sync();lastFields=JSON.stringify(capture(box));calc();});sync();lastFields=JSON.stringify(capture(box));
    root.addEventListener('input',function(e){if(e.target.closest('.rv-apply')){form=capture(root.querySelector('.rv-apply'));saved.form=Object.assign({},form);delete saved.form.rv_agree;persist();}});
    root.addEventListener('change',function(e){if(e.target.closest('.rv-apply')){form=capture(root.querySelector('.rv-apply'));saved.form=Object.assign({},form);delete saved.form.rv_agree;persist();}});
    transient=null;
  }
  function keep(draft){transient=draft;form=draft.form;}
  function saveSpace(st,space){saved.state=JSON.parse(JSON.stringify(st));saved.space=space;persist();}
  function clear(){saved={};transient=null;form={};try{sessionStorage.removeItem(key);sessionStorage.removeItem('ms_catering');sessionStorage.removeItem('ms_cocktail');}catch(e){}}
  function validate(root){syncFoodTimeRequirements(root);var food=reception(root,1);if(food&&!food.selection)return false;var invalid=Array.from(root.querySelectorAll('.plan-fields input, .plan-fields select[data-food-service-time]')).find(function(x){return x.offsetParent!==null&&!x.checkValidity();});if(invalid){invalid.reportValidity();return false;}return true;}
  M.eventPlan={mergeFields:mergeFields,validate:validate,initial:initial,fields:fields,reception:reception,quote:quote,paint:paint,bind:bind,capture:capture,restore:restore,keep:keep,saveSpace:saveSpace,formDraft:function(){return form;},space:function(){return saved.space;},clear:clear};
})();
