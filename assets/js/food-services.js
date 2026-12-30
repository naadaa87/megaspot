/* Saved buffet and cocktail selections shared by admin quotes and documents. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MEGASPOT_FOOD_SERVICES=factory();})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  var types=['catering','cocktail'];
  var cateringPolicy={
    setup:'식사 시작 2시간 전부터 행사 진행에 방해되지 않도록 순차적으로 세팅합니다.',
    meal:'식사 시간은 시작부터 최대 3시간입니다.',
    clearing:'식사가 끝나면 모든 식기류와 기물을 철수합니다.',
    tableware:'접시, 그릇, 수저, 젓가락 등 식사에 필요한 모든 식기류를 기본으로 제공합니다.'
  };
  var bbqExtraLabels={
    vegetables:['통돼지 바베큐용 야채 1세트 (40인)','세트'],
    sausage:['소세지 1kg(10개)','봉'],
    pineapple:['파인애플 1개','개']
  };
  function bbqExtras(value){
    var chosen={};
    if(value?.bbq){
      Object.keys(bbqExtraLabels).forEach(function(id){
        var qty=Number(value.bbq_extras?.[id]);
        if(Number.isSafeInteger(qty)&&qty>0)chosen[id]=qty;
      });
    }
    return chosen;
  }
  // 관리자가 직접 입력한 추가 품목 (이름·수량·단가, 부가세 별도) — 출장뷔페·칵테일·케이터링 공통 (2026-12-30)
  var CUSTOM_MAX=10;
  function customItems(raw){
    var out=[];if(!Array.isArray(raw))return out;
    raw.forEach(function(item){
      if(!item||typeof item!=='object'||out.length>=CUSTOM_MAX)return;
      var name=String(item.name==null?'':item.name).replace(/\s+/g,' ').trim().slice(0,40);
      var qty=Number(item.qty),price=Number(item.unit_price);
      if(!name||!Number.isSafeInteger(qty)||qty<1||qty>9999||!Number.isSafeInteger(price)||price<0||price>100000000)return;
      out.push({name:name,qty:qty,unit_price:price});
    });
    return out;
  }
  function customLines(raw){return customItems(raw).map(function(item,i){return {key:'custom.'+(i+1),label:item.name,qty:item.qty+'개',unitPrice:item.unit_price,amount:item.qty*item.unit_price,custom:true};});}
  function customTotal(raw){return customItems(raw).reduce(function(sum,item){return sum+item.qty*item.unit_price;},0);}
  function customText(raw){return customItems(raw).map(function(item){return item.name+' '+item.qty+'개';}).join(' · ');}
  function bbqExtraRows(value){
    var lines=Array.isArray(value?.lines)?value.lines:[];
    return Object.entries(bbqExtras(value)).map(function(entry){
      var id=entry[0],key='bbqExtra.'+id,saved=lines.find(function(row){return row?.key===key;});
      var qty=entry[1],unit=bbqExtraLabels[id][1],suffix=' · '+qty+unit;
      var label=typeof saved?.label==='string'&&saved.label?saved.label:bbqExtraLabels[id][0];
      if(label.endsWith(suffix))label=label.slice(0,-suffix.length);
      return {key:key,label:label,qty:qty,unit:unit};
    });
  }
  function amount(kind,value){if(!value||value.status==='cancelled'||value.removed)return 0;return Math.max(0,Number(kind==='cocktail'?(value.vat_excluded===true?value.total:value.price):value.total)||0);}
  function key(kind,value){
    if(!value)return '';
    var fields=kind==='catering'
      ? ['course','people','bill_people','tier_people','bbq','beer','soju','fee','total','status','note','meal_time','removed']
      : ['cups','price','bartender_fee','subtotal','vat','total','vat_excluded','pricing_version','pricing_revision','menus','nonalcohol','note','status','meal_time','removed'];
    // Presence-only terms keep historical identities valid for existing quotes.
    if(kind==='catering'&&value.ice)fields.push('ice');
    if(kind==='catering'&&Number(value.canned_beer)>0)fields.push('canned_beer');
    var identity=fields.map(function(k){var v=value[k];return k==='status'?(v||'pending'):(k==='soju'||k==='canned_beer')?(Number(v)||0):v==null?'':v;});
    var extras=kind==='catering'?Object.entries(bbqExtras(value)):[];
    if(extras.length)identity.push(extras);
    var custom=customItems(value.custom_items);if(custom.length)identity.push(['custom',custom]);
    return JSON.stringify(identity);
  }
  function isRow(kind,row){return row.kind===kind||(kind==='catering'&&/^출장뷔페 ·/.test(row.label||''));}
  function publicCocktail(value){var out={};['cups','price','bartender_fee','subtotal','vat','total','vat_excluded','pricing_version','pricing_revision','unit','menus','menu_names','nonalcohol','note','summary','status','meal_time','by','kind','amount','included','removed','custom_items'].forEach(function(k){if(Object.prototype.hasOwnProperty.call(value,k))out[k]=value[k];});return out;}
  function extra(kind,value){var row={kind:kind,label:(kind==='catering'?'출장뷔페 · ':'출장 칵테일 · ')+(value.summary||'저장 구성'),amount:amount(kind,value)};row[kind]=JSON.parse(JSON.stringify(kind==='cocktail'?publicCocktail(value):value));return row;}
  function state(data){return JSON.stringify(types.map(function(kind){return [key(kind,data[kind]),!!data[kind+'_in_quote'],Number(data['included_'+kind+'_amount'])||0];}));}
  function syncQuote(input,data,fresh){
    var out=JSON.parse(JSON.stringify(input||{}));out.extras=Array.isArray(out.extras)?out.extras:[];out.note=String(out.note||'');out.reception_revision=Number(data.reception_revision)||0;out.food_state=state(data);
    types.forEach(function(kind){var value=data[kind],had=out.extras.some(function(x){return isRow(kind,x);}),prefix=kind==='catering'?'출장뷔페 상태: ':'칵테일 상태: ';
      var include=!out[kind+'Excluded']&&(fresh||data[kind+'_in_quote']||had||out[kind+'Requested']);out[kind+'Requested']=!!(include&&value);if(!value)return;
      out.extras=out.extras.filter(function(x){return !isRow(kind,x);});out.note=out.note.split('\n').filter(function(x){return x.indexOf(prefix)!==0;}).join('\n');
      if(value.status==='cancelled'||value.removed)out.note+=(out.note?'\n':'')+prefix+'취소 · 합계 제외';
      else if(include&&amount(kind,value)>0)out.extras.push(extra(kind,value));
      else if(include)out.note+=(out.note?'\n':'')+prefix+'상담 후 견적 · 금액 미정';
    });return out;
  }
  function current(input,data){
    if(input&&input.reception_revision!=null&&Number(input.reception_revision)!==(Number(data.reception_revision)||0))return false;if(input&&input.food_state!=null)return input.food_state===state(data);
    return types.every(function(kind){var row=(input&&input.extras||[]).find(function(x){return isRow(kind,x);}),value=data[kind];if(!row)return !(data[kind+'_in_quote']&&amount(kind,value)>0);return amount(kind,value)===Number(row.amount)&&(!row[kind]||key(kind,row[kind])===key(kind,value));});
  }
  function documents(data,total){return types.filter(function(kind){return !!data[kind]&&!data[kind].removed;}).map(function(kind){var value=data[kind];return {...JSON.parse(JSON.stringify(kind==='cocktail'?publicCocktail(value):value)),kind:kind,amount:kind==='cocktail'?Number(value.vat_excluded===true?value.total:value.price)||null:Number(value.total)||null,included:amount(kind,value)>0&&Number(data['included_'+kind+'_amount'])===amount(kind,value)&&total!=null&&Number(total)>=amount(kind,value)};});}
  function rows(value,show){
    var kind=value.kind,label=kind==='catering'?'출장뷔페':'출장 칵테일',out=[],won=function(n){return Number(n).toLocaleString('ko-KR')+'원';};
    var cancelled=value.status==='cancelled'||value.removed;
    if(kind==='catering'){
      out.push(['코스 · 식사 인원',(value.course_name||'옵션 구성')+' · '+(value.people?value.people+'명':'인원 협의')+(value.bill_people&&value.bill_people!==value.people?' (계산 '+value.bill_people+'명)':'')]);
      if(value.tier_people)out.push(['계산 기준',value.tier_people+'인 코스 단가 × '+(value.bill_people||value.people)+'명']);
      var parts=[value.bbq_name?'바베큐 '+value.bbq_name:'',value.beer?'생맥주 '+value.beer+'통':'',value.soju?'소주 '+value.soju+'병':'',value.canned_beer?'캔맥주 355ml '+value.canned_beer+'캔':'',value.ice_name||''].filter(Boolean);
      if(parts.length)out.push(['추가 구성',parts.join(' · ')]);
      if(!cancelled&&show!==false){
        var lines=Array.isArray(value.lines)?value.lines:[];
        [['soju','소주','병'],['canned_beer','캔맥주 355ml','캔']].forEach(function(item){
          var key=item[0],count=Number(value[key]),line=lines.find(function(row){return row?.key===key;});
          if(count>0&&Number.isSafeInteger(line?.unitPrice)&&line.unitPrice*count===line.amount){
            out.push([item[1],count+item[2]+' × '+won(line.unitPrice)+' = '+won(line.amount)+' (부가세 별도)']);
          }
        });
      }
      var bbqItems=bbqExtraRows(value).map(function(row){return row.label+' · '+row.qty+row.unit;});
      if(bbqItems.length)out.push(['바베큐 추가 신청',bbqItems.join(' · ')]);
    }else{out.push(['패키지',value.cups+'잔']);var names=value.menu_names||(value.menus||[]).map(function(id){return typeof window!=='undefined'&&window.MEGASPOT_COCKTAIL_CALC?window.MEGASPOT_COCKTAIL_CALC.names[id]||id:id;});if(names.length)out.push(['희망 메뉴',names.join(', ')]);if(value.nonalcohol)out.push(['논알코올','논알코올 구성 상담']);}
    if(customItems(value.custom_items).length)out.push(['직접 추가 품목',customItems(value.custom_items).map(function(item){return item.name+' '+item.qty+'개'+(show!==false&&!cancelled?' × '+won(item.unit_price)+' = '+won(item.qty*item.unit_price)+' (부가세 별도)':'');}).join(' · ')]);
    if(!cancelled&&value.meal_time)out.push([kind==='catering'?'식사 시작 시간':'제공 시작 시간',value.meal_time]);
    out.push(['진행 상태',cancelled?'취소 · 합계 제외':value.status==='confirmed'?'확정':'대기']);
    if(!cancelled&&kind==='catering'&&(value.course||value.course_name)){
      out.push(['세팅',cateringPolicy.setup],['식사·철수',cateringPolicy.meal+' '+cateringPolicy.clearing],['식기류',cateringPolicy.tableware]);
    }
    if(!cancelled){var included=value.included?'확정 금액에 포함':'확정 금액과 별도 · 합계 미포함';if(show!==false){out.push([label+' 금액',(value.amount==null?'상담 후 견적':won(value.amount))+' · '+included+(kind==='cocktail'?(value.vat_excluded===true?' · 부가세 포함':' · 이전 저장 금액 · 부가세 조건 확인 필요'):' · 부가세 포함')]);if(kind==='cocktail'&&value.vat_excluded===true)out.push(['판매가 · 부가세','판매가 '+won(value.price)+(value.bartender_fee!=null?' + 바텐더 출장 및 제조 '+won(value.bartender_fee):'')+' (부가세 별도) + 부가세 '+won(value.vat)]);if(kind==='catering'&&value.supply!=null&&value.vat!=null)out.push(['산출 내역','공급가 '+won(value.supply)+(value.fee!=null?' (출장·세팅비 '+won(value.fee)+' 포함)':'')+' + 부가세 '+won(value.vat)]);}else out.push(['확정 범위',included]);}
    if(value.note)out.push(['요청·안내',value.note]);return out;
  }
  function documentRows(doc){var out=[];(doc.food_services||[]).forEach(function(value){rows(value,doc.show_amount).forEach(function(row){out.push([(value.kind==='catering'?'출장뷔페 ':'칵테일 ')+row[0],row[1]]);});});return out;}
  return {customItems:customItems,customLines:customLines,customTotal:customTotal,customText:customText,bbqExtras:bbqExtras,bbqExtraRows:bbqExtraRows,publicCocktail:publicCocktail,types:types,cateringPolicy:cateringPolicy,amount:amount,key:key,isRow:isRow,extra:extra,state:state,syncQuote:syncQuote,current:current,documents:documents,rows:rows,documentRows:documentRows};
});
