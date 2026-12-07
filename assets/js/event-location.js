(function(root, factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MEGASPOT_EVENT_LOCATION=factory(root);
})(typeof window!=='undefined'?window:globalThis,function(root){
  'use strict';
  var spaces={'megaspot-gundae':'메가스팟 건대 1호점','megaspot-gundae-2':'메가스팟 건대 2호점'};
  var services={
    catering:{name:'출장뷔페',path:'/catering/#calc'},
    reception:{name:'케이터링',path:'/reception/#reception-calc'},
    cocktail:{name:'출장 칵테일',path:'/cocktail/#cocktail-calc'}
  };
  function getService(kind){return Object.hasOwn(services,kind)?services[kind]:null;}
  function normalize(value, allowUndecided){
    var id=value?.id;
    if(Object.hasOwn(spaces,id))return {id:id,detail:''};
    if(id==='other'&&typeof value.detail==='string'&&value.detail.trim())return {id:id,detail:value.detail.trim().slice(0,200)};
    if(id==='tbd'&&allowUndecided)return {id:id,detail:''};
    return null;
  }
  function label(value){
    var place=normalize(value,true);
    return place?(spaces[place.id]||place.detail||'아직 미정'):'';
  }
  function fields(id, value, allowUndecided){
    var place=normalize(value,allowUndecided)||(value?.id==='other'?{id:'other'}:{});
    var choices=Object.entries(spaces).concat([['other','직접 입력']],allowUndecided?[['tbd','아직 미정']]:[]);
    var esc=root.MEGASPOT.esc;
    return '<div class="f"><label for="'+id+'-place">행사 장소 <small class="muted">(필수)</small></label>'
      +'<select class="select" id="'+id+'-place" required><option value="">장소 선택</option>'
      +choices.map(function(option){return '<option value="'+option[0]+'"'+(option[0]===place.id?' selected':'')+'>'+option[1]+'</option>';}).join('')
      +'</select></div><div class="f" id="'+id+'-detail-wrap"'+(place.id==='other'?'':' hidden')+'>'
      +'<label for="'+id+'-detail">행사장 이름 또는 주소 <small class="muted">(필수)</small></label>'
      +'<input class="input" id="'+id+'-detail" maxlength="200" placeholder="예: 서울 성동구 ○○컨벤션" value="'+esc(place.detail||'')+'"></div>';
  }
  function bind(id, allowUndecided){
    var select=root.document.getElementById(id+'-place'), detail=root.document.getElementById(id+'-detail');
    var group=root.document.getElementById(id+'-detail-wrap');
    function sync(){
      group.hidden=detail.disabled=select.value!=='other';
      detail.required=!detail.disabled;
      detail.setCustomValidity(detail.required&&detail.value&&!detail.value.trim()?'행사장 이름 또는 주소를 입력해 주세요.':'');
    }
    select.addEventListener('change',sync);
    detail.addEventListener('input',sync);
    sync();
    function value(){return {id:select.value,detail:detail.value};}
    function read(){return normalize(value(),allowUndecided);}
    return {value:value,sync:sync,read:read,report:function(){sync();return select.reportValidity()&&detail.reportValidity();}};
  }
  function load(kind){
    try{return JSON.parse(root.sessionStorage.getItem('ms_service_inquiry_'+kind)||'null');}catch(e){return null;}
  }
  function openInquiry(kind, place, selection){
    try{root.sessionStorage.setItem('ms_service_inquiry_'+kind,JSON.stringify({place:place,selection:selection}));}
    catch(e){root.MEGASPOT.toast('브라우저에 문의 내용을 저장하지 못했습니다. 내용을 복사해 카카오톡으로 보내 주세요.');return '';}
    return '/inquiry/?service='+kind;
  }
  return {normalize:normalize,label:label,fields:fields,bind:bind,getService:getService,load:load,openInquiry:openInquiry};
});
