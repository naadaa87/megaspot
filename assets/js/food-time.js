/* Shared half-hour start options for food services. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MEGASPOT_FOOD_TIME=factory();
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  function valid(value){
    return typeof value==='string'&&/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(value);
  }
  function label(kind){
    return kind==='cocktail'?'칵테일 제공 시작 시간':'식사 시작 시간';
  }
  function escape(value){
    return String(value).replace(/[&<>"']/g,function(ch){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch];
    });
  }
  function options(selected,placeholder){
    var html='<option value="">'+escape(placeholder||'시간 미정')+'</option>';
    if(selected&&!valid(selected)){
      html+='<option value="'+escape(selected)+'" selected>'+escape(selected)+' (기존 입력)</option>';
    }
    for(var hour=0;hour<24;hour++){
      var hh=String(hour).padStart(2,'0');
      ['00','30'].forEach(function(minutes){
        var value=hh+':'+minutes;
        html+='<option value="'+value+'"'+(value===selected?' selected':'')+'>'+value+'</option>';
      });
    }
    return html;
  }
  return {valid:valid,label:label,options:options};
});
