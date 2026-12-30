/* Read-only summary of the saved room and food estimates. Never changes billing totals. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./food-services.js'));
  else root.MEGASPOT_INQUIRY_OVERVIEW=factory(root.MEGASPOT_FOOD_SERVICES);
})(typeof window!=='undefined'?window:globalThis,function(foodServices){
  'use strict';
  function amount(v){return v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;}
  function money(v){return Number(v).toLocaleString('ko-KR')+'원';}
  function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function copyLine(value){return typeof value==='string'?value.replace(/\s+/g,' ').trim():'';}
  function priceLine(label,value){return label+' '+(value<0?'−':'')+money(Math.abs(value));}
  function parseMoney(value){return amount(value?.replace(/,/g,''));}
  function timeLine(label,time){return /^\d{2}:\d{2}$/.test(time||'')?label+' '+time:'';}
  function unitLine(unit,count,measure,total){
    unit=amount(unit);
    return unit!==null&&count>0&&unit*count===total?'1'+(measure==='명'?'인':measure)+'당 '+money(unit)+' × '+count.toLocaleString('ko-KR')+measure:'';
  }
  function taxBreakdown(supply,vat,total,taxRate){
    supply=amount(supply);vat=amount(vat);
    return supply!==null&&vat!==null&&supply+vat===total?[priceLine('공급가액',supply),priceLine('부가세'+(taxRate?' '+taxRate+'%':''),vat)]:[];
  }
  function taxLabel(note){
    if(/부가세\s*(?:10%\s*)?포함/.test(note||''))return '부가세 포함';
    if(/부가세\s*(?:10%\s*)?별도/.test(note||''))return '부가세 별도';
    return '';
  }
  function roomQuoteBreakdown(quote,total){
    quote=quote?.data||quote;
    if(!Array.isArray(quote?.lines)||!quote.lines.length)return null;
    var extras=(quote.extras||[]).filter(function(row){
      return row&&!['catering','cocktail','reception'].includes(row.kind)&&!row.catering&&!row.cocktail&&!row.reception&&!/^(?:출장뷔페|출장 칵테일|도시락·핑거푸드 케이터링)\s*·/.test(row.label||'');
    });
    var discount=amount(quote.discount)||0,rows=quote.lines.concat(extras);
    if(rows.some(function(row){return !row||row.amount===undefined||(row.amount===null&&!row.desc?.endsWith(' · 협의 금액에 포함'))||row.amount===''||!Number.isFinite(Number(row.amount));}))return null;
    if(rows.reduce(function(sum,row){return sum+Number(row.amount);},0)-discount!==total)return null;
    var lines=quote.lines.map(function(row){
      var label=copyLine(row.label)||'공간 요금';
      return (row.amount===null?label+' 개별 금액 확인 필요':priceLine(label,Number(row.amount)))+(row.desc?' · '+copyLine(row.desc):'');
    });
    if(discount)lines.push(priceLine(/^\d+(?:\.\d+)?% 할인$/.test(quote.discountLabel)?quote.discountLabel:'할인',-discount));
    extras.forEach(function(row){lines.push(priceLine(copyLine(row.label)||'추가 항목',Number(row.amount)));});
    return {lines:lines,tax:taxLabel(quote.taxNote),deposit:amount(quote.deposit)};
  }
  function roomEstimateBreakdown(estimate,total){
    var block=String(estimate||'').trim().split(/^[-]{10,}\s*$/m);
    if(block.length!==3||!/^\[메가스팟[^\n]* (?:예상 금액|견적 계산 내역)\]/.test(block[0]))return null;
    var summary=block[2].match(/^합계 ([\d,]+)원(?: \((부가세(?: 10%)? (?:포함|별도))\))?\s*$/m);
    if(!summary||parseMoney(summary[1])!==total)return null;
    var lines=[],sub=0,hasRoomFee=false;
    for(var raw of block[1].trim().split('\n')){
      var line=raw.trim();
      var room=line.match(/^공간료(?: [가-힣 ]+)? ([\d,]+)원(?: \(시간 요금 [\d,]+원 → \d+% 할인\))?$/);
      var option=line.match(/^(?:인원 추가|현장 매니저|뒷정리·청소 지원|테이블 세팅|1회용 세트|현수막 제작|X배너 제작) [\d,]+(?:[명회장개]|테이블)?(?: × [\d,]+원| × [\d,]+시간)? = ([\d,]+)원$/);
      if(room||option){sub+=parseMoney((room||option)[1]);hasRoomFee=hasRoomFee||!!room;lines.push(line);continue;}
      if(/^· (?:아침|낮|저녁|심야)(?:[^\d\n]*)? (?:다음 날 )?\d{2}:00–(?:다음 날 )?\d{2}:00 \d+시간 × [\d,]+원$/.test(line)||/^· (?:성수기 포함 인원 \d+명 가산|기본 인원 가산액\(\d+명 포함 · 1건당\)) [\d,]+원$/.test(line)||line==='· 테이블보·의자보·무드등')lines.push('  '+line);
    }
    var discount=block[2].match(/^(할인|\d+(?:\.\d+)?% 할인) −([\d,]+)원(?: \([^\n]*\))?$/m);
    if(!hasRoomFee||sub-(discount?parseMoney(discount[2]):0)!==total)return null;
    if(discount)lines.push(priceLine(discount[1],-parseMoney(discount[2])));
    var deposit=block[2].match(/^보증금 ([\d,]+)원 별도 \(이용 뒤 반환\)$/m);
    return {lines:lines,tax:taxLabel(summary[2]),deposit:parseMoney(deposit?.[1])};
  }
  function roomBreakdown(total,opts){
    var saved=total===null?null:roomQuoteBreakdown(opts.roomQuote,total)||roomEstimateBreakdown(opts.roomCalculation,total);
    var lines=[copyLine(opts.spaceName),copyLine(opts.conditions)];
    var after=[];
    if(total!==null&&!saved)after.push('현재 저장된 공간 금액을 안내드립니다. 세부 계산과 세금 조건은 확인 후 안내드립니다.');
    if(saved?.deposit>0)after.push(priceLine('반환 보증금 별도',saved.deposit));
    return {lines:saved?lines.concat(saved.lines):lines,tax:saved?.tax,after:after};
  }
  function bbqExtras(c){return foodServices?.bbqExtraRows?.(c)||[];}
  function customRows(c){return (foodServices?.customItems?.(c?.custom_items)||[]).map(function(item,i){return {key:'custom.'+(i+1),label:copyLine(item.name),qty:item.qty,unit:'개',on:true,itemTax:true};});}
  function cateringQuoteAmounts(c,total,bbqLabel){
    var supply=amount(c.supply),vat=amount(c.vat),taxed=supply!==null&&vat!==null&&supply+vat===total;
    var parsed=Array.isArray(c.lines)?c.lines:[];
    var fee=amount(c.fee),people=amount(c.people),bill=amount(c.bill_people)||people,beer=amount(c.beer),soju=amount(c.soju);
    var course=copyLine(c.course_name),bbq=copyLine(c.bbq_name),tier=amount(c.tier_people),cannedBeer=amount(c.canned_beer);
    var addOns=bbqExtras(c);
    var selected=[
      {key:'course',label:course||'뷔페 코스',qty:bill,unit:'명',on:!!(course||c.course)},
      {key:'bbq',label:(bbqLabel||'바베큐')+(bbq?' '+bbq:''),on:!!(bbq||c.bbq)},
      ...addOns.map(function(row){return {...row,label:copyLine(row.label),on:true,itemTax:true};}),
      {key:'beer',label:'생맥주',qty:beer,unit:'통',on:beer>0},
      {key:'soju',label:'소주',qty:soju,unit:'병',on:soju>0,itemTax:true},
      {key:'canned_beer',label:'캔맥주 355ml',qty:cannedBeer,unit:'캔',on:cannedBeer>0,itemTax:true},
      {key:'ice',label:copyLine(c.ice_name)||'식용 얼음 + 바스켓',qty:1,unit:'세트',on:!!c.ice,itemTax:true},
      ...customRows(c),
      {key:'delivery',label:'출장·세팅비',on:fee>0}
    ].filter(function(row){return row.on;});
    var taxRate=taxed&&Math.round(supply/10)===vat&&selected.some(function(row){return row.itemTax;})?10:null;
    var valid=taxed&&parsed.length===selected.length&&parsed.reduce(function(sum,row){return sum+(amount(row?.amount)??NaN);},0)===supply&&selected.every(function(row){
      return parsed.filter(function(saved){return saved.key===row.key&&(row.key!=='delivery'||amount(saved.amount)===fee);}).length===1;
    });
    // Older records have only aggregate amounts. A single item can be isolated from a saved delivery fee.
    var single=taxed&&fee!==null&&fee<=supply&&selected.filter(function(row){return row.key!=='delivery';}).length===1;
    var conditions=[people>0?people.toLocaleString('ko-KR')+'명'+(bill>0&&people!==bill?' · 계산 인원 '+bill.toLocaleString('ko-KR')+'명':''):'',tier>0?tier+'인 코스 단가 적용':'',timeLine('식사 시작 시간',c.meal_time)].filter(Boolean);
    var items=selected.map(function(row){
      var saved=valid?parsed.find(function(line){return line.key===row.key;}):null;
      var price=amount(saved?.amount),unit=amount(saved?.unitPrice);
      if(price===null&&row.key==='delivery'&&taxed&&fee<=supply)price=fee;
      if(price===null&&single&&row.key!=='delivery')price=supply-fee;
      if(unit===null&&price!==null&&row.qty>0&&price%row.qty===0)unit=price/row.qty;
      var detail=unitLine(unit,row.qty,row.unit,price);
      var qty=row.qty>0?row.qty.toLocaleString('ko-KR')+row.unit:'';
      var item={label:row.label,detail:detail||qty,amount:price};
      // Only show an item VAT share when it can be separated without allocating rounding differences.
      if(row.itemTax&&saved&&taxRate&&Number.isSafeInteger(price)&&price%10===0){
        item.vat=price/10;
        if(row.key==='soju'||row.key==='canned_beer')item.gross=price+item.vat;
      }
      return item;
    });
    var after=[];
    if(total!==null&&!valid&&!single&&selected.some(function(row){return row.key!=='delivery';}))after.push('개별 품목 금액은 확인 후 안내드립니다.');
    if(total!==null&&!taxed)after.push('부가세·출장·세팅비 세부 조건은 확인 후 안내드립니다.');
    return {conditions:conditions,items:items,supply:taxed?supply:null,vat:taxed?vat:null,total:total,after:after,...(taxRate?{taxRate:taxRate}:{})};
  }
  function quoteServiceCopyLines(summary){
    var details=summary.items.map(function(row){
      var label=row.label+(row.detail?' · '+row.detail:'');
      var tax=row.vat!=null?' (부가세 '+money(row.vat)+(row.gross!=null?' · 부가세 포함 '+money(row.gross):'')+')':'';
      return row.amount===null?label:priceLine(label+(row.detail.includes(' × ')?' =':''),row.amount)+tax;
    });
    var basis=summary.taxRate?['품목별 금액은 부가세 별도입니다.'] : [];
    return summary.conditions.concat(basis,details,taxBreakdown(summary.supply,summary.vat,summary.total,summary.taxRate));
  }
  function cateringBreakdown(c,total){
    var summary=cateringQuoteAmounts(c,total);
    return {lines:quoteServiceCopyLines(summary),tax:summary.supply===null?'':'부가세 포함',after:summary.after};
  }
  function buffetQuoteBreakdown(c){
    var total=amount(c?.amount);
    if(!c||c.removed||c.status==='cancelled'||!(total>0))return null;
    return cateringQuoteAmounts(c,total,'통돌이 바비큐');
  }
  function buffetQuoteText(c){
    var summary=buffetQuoteBreakdown(c);
    if(!summary)return '';
    return ['[메가스팟 출장뷔페 세부 견적 안내]',...quoteServiceCopyLines(summary),
      priceLine('출장뷔페 총합',summary.total)+(summary.supply===null?'':' (부가세 포함)'),...summary.after].join('\n');
  }
  function savedReceptionBreakdown(d,total){
    var block=String(d.message||'').match(/\[출장 케이터링 (라이트|클래식|프리미엄|시그니처) 상담\][^\n]*(?:\n(?!\s*$)[^\n]*)*/);
    var text=block?.[0]||'';
    var menu=text.match(/^· 메뉴: 1인 ([\d,]+)원 × (\d+)명 = ([\d,]+)원$/m);
    var fee=text.match(/^· (출장·세팅(?:·철수)? 비용|배달 비용|배송비|출장세팅비): ([\d,]+)원$/m);
    var format=text.match(/^· 희망 제공 방식: (박스 케이터링|테이블 세팅 케이터링) \(/m);
    var supply=text.match(/^· 공급가액 \(부가세 별도\): ([\d,]+)원$/m);
    var vat=text.match(/^· 부가세 10%: ([\d,]+)원$/m);
    var savedTotal=text.match(/^· 예상 금액: ([\d,]+)원 \(부가세 포함 · 공간 대관료 별도\)$/m);
    if(!menu||!fee||!supply||!vat||!savedTotal||parseMoney(savedTotal[1])!==total)return null;
    return {courseName:block[1],formatName:format?.[1],people:amount(menu[2]),unitPrice:parseMoney(menu[1]),food:parseMoney(menu[3]),feeName:fee[1],fee:parseMoney(fee[2]),supply:parseMoney(supply[1]),vat:parseMoney(vat[1]),vat_excluded:true};
  }
  function receptionBreakdown(d,total){
    var r=d.reception||savedReceptionBreakdown(d,total)||{};
    var taxes=r.vat_excluded===true?taxBreakdown(r.supply,r.vat,total):[];
    var food=amount(r.food),fee=amount(r.fee),people=amount(r.people);
    var detail=[copyLine(r.courseName),people>0?people.toLocaleString('ko-KR')+'명':'',copyLine(r.formatName)].filter(Boolean).join(' · ');
    var lines=[detail,timeLine('식사 시작 시간',r.meal_time)];
    if(food!==null&&fee!==null&&food+fee===(r.vat_excluded===true?taxes.length?amount(r.supply):null:total)){
      var unit=unitLine(r.unitPrice??r.unit_price,people,'명',food);
      lines.push(priceLine('메뉴'+(unit?' · '+unit+' =':''),food),priceLine(copyLine(r.feeName)||'출장·세팅비',fee));
    }
    var after=r.price_basis==='budget'?['예산 기준 예상 금액이며 메뉴와 제공량은 상담 후 확정합니다.']:[];
    if(total!==null&&!taxes.length)after.push('부가세·최소 주문 조건은 확인 후 안내드립니다.');
    return {lines:lines.concat(taxes),tax:taxes.length?'부가세 포함':'',after:after};
  }
  function cocktailBreakdown(ck,total){
    var price=amount(ck.price),fee=amount(ck.bartender_fee),cups=amount(ck.cups);
    var taxes=ck.vat_excluded===true?taxBreakdown(ck.subtotal,ck.vat,total):[];
    var title=cups>0?cups.toLocaleString('ko-KR')+'잔 패키지':'칵테일 패키지';
    var lines=[timeLine('칵테일 제공 시작 시간',ck.meal_time)],after=[];
    var custom=foodServices?.customLines?.(ck.custom_items)||[],customSum=custom.reduce(function(sum,line){return sum+line.amount;},0);
    if(price!==null&&taxes.length&&price+(fee??0)+customSum===amount(ck.subtotal)){
      var unit=unitLine(ck.unit,cups,'잔',price);
      lines.push(priceLine(title+(unit?' · '+unit+' =':''),price));
      if(fee!==null)lines.push(priceLine('바텐더 출장·제조비',fee));
      custom.forEach(function(line){lines.push(priceLine(copyLine(line.label)+' · '+line.qty,line.amount));});
    }else lines.push(title);
    if(total!==null&&!taxes.length)after.push('부가세·출장·운영 조건은 확인 후 안내드립니다.');
    return {lines:lines.concat(taxes),tax:taxes.length?'부가세 포함':'',after:after};
  }
  function quoteFoodBreakdown(kind,value,total){
    if(kind==='catering')return buffetQuoteBreakdown(value&&Object.assign({},value,{amount:total}));
    total=amount(total);
    if(!value||value.removed||value.status==='cancelled'||!(total>0)||!['reception','cocktail'].includes(kind))return null;
    var reception=kind==='reception', supply=amount(reception?value.supply:value.subtotal), vat=amount(value.vat);
    var taxed=value.vat_excluded===true&&taxBreakdown(supply,vat,total).length===2;
    var main=amount(reception?value.food:value.price), fee=amount(reception?value.fee:value.bartender_fee);
    var custom=foodServices?.customLines?.(value.custom_items)||[],customSum=custom.reduce(function(sum,line){return sum+line.amount;},0);
    var savedParts=main!==null&&main+(fee??0)+customSum===(taxed?supply:value.vat_excluded===true?null:total);
    var qty=amount(reception?value.people:value.cups), measure=reception?'명':'잔';
    var unit=amount(reception?value.unitPrice??value.unit_price:value.unit);
    if(unit===null&&savedParts&&qty>0&&main%qty===0)unit=main/qty;
    var detail=savedParts?unitLine(unit,qty,measure,main):'';
    if(reception)detail=detail.replace(/^1인당 /,'1인 ');
    var items=[{
      label:reception?(copyLine(value.courseName)||'케이터링 메뉴'):'칵테일 패키지',
      detail:detail||(qty>0?qty.toLocaleString('ko-KR')+measure:''),
      amount:savedParts?main:null
    }];
    if(fee!==null)items.push({label:reception?(copyLine(value.feeName)||'출장·세팅비'):'바텐더 출장·제조비',detail:'',amount:savedParts?fee:null});
    (foodServices?.customItems?.(value.custom_items)||[]).forEach(function(item){var price=item.qty*item.unit_price;items.push({label:copyLine(item.name),detail:(savedParts?unitLine(item.unit_price,item.qty,'개',price):'')||item.qty+'개',amount:savedParts?price:null});});
    var conditions=[reception?copyLine(value.formatName):'',timeLine(reception?'식사 시작 시간':'칵테일 제공 시작 시간',value.meal_time)].filter(Boolean);
    var after=[],menus=value.menuNames||value.menu_names||[];
    if(menus.length)after.push('희망 메뉴 '+menus.join(', '));
    if(value.nonalcohol)after.push('논알코올 구성 상담');
    if(value.price_basis==='budget')after.push('예산 기준 예상 금액 · 메뉴·제공량 상담 후 확정');
    if(value.price_basis==='manual')after.push('직접 입력한 1인 금액 기준');
    if(value.request_note||value.note)after.push([value.request_note,value.note].filter(Boolean).join(' · '));
    if(!savedParts)after.push('개별 품목 금액은 확인 후 안내드립니다.');
    if(!taxed)after.push('부가세 조건은 확인 후 안내드립니다.');
    return {conditions:conditions,items:items,supply:taxed?supply:null,vat:taxed?vat:null,total:total,after:after};
  }
  function quoteFoodText(kind,summary){
    var title=kind==='catering'?'출장뷔페':kind==='reception'?'케이터링':'출장 칵테일';
    return [title+' 세부 견적',...quoteServiceCopyLines(summary),
      priceLine(title+' 총합',summary.total)+(summary.supply===null?'':' (부가세 포함)'),...summary.after];
  }
  // Earlier inquiries saved reception selections in message / summary, rather than a separate object.
  function reception(d){
    if(d.reception&&d.reception.removed)return null;
    if(d.reception){var r=d.reception;return {title:'도시락·핑거푸드 케이터링',detail:r.summary||[r.courseName||'클래식',r.people?r.people+'명':'',r.formatName||''].filter(Boolean).join(' · '),amount:amount(r.total),cancelled:r.status==='cancelled',note:[r.price_basis==='budget'?'예산 기준 예상 금액 · 메뉴·제공량 상담 후 확정':'',r.status==='confirmed'?'진행 상태: 확정':r.status==='cancelled'?'진행 상태: 취소':'진행 상태: 대기',r.vat_excluded===true&&r.total==null?'메뉴·출장·세팅비 부가세 별도 · 최종 합계에 부가세 10% 추가':r.vat_excluded===true?'공급가액 '+money(r.supply)+' + 부가세 10% '+money(r.vat)+' 포함 · 최소 주문 조건 확인':'이전 저장 금액 · 부가세·최소 주문 조건 확인 필요',r.menuNames&&r.menuNames.length?'희망 메뉴: '+r.menuNames.join(', '):'',r.budget_per_person?'희망 1인 예산 '+money(r.budget_per_person)+' (확정 가격 아님)':'',r.request_note||'',r.menuNote||''].filter(Boolean).join('\n'),customerNote:[r.price_basis==='budget'?'예산 기준 예상 금액 · 메뉴·제공량 상담 후 확정':'',r.vat_excluded===true&&r.total==null?'메뉴·출장·세팅비 부가세 별도 · 최종 합계에 부가세 10% 추가':r.vat_excluded===true?'공급가액 '+money(r.supply)+' + 부가세 10% '+money(r.vat)+' 포함 · 최소 주문 조건 확인':'이전 저장 금액 · 부가세·최소 주문 조건 확인 필요',r.menuNames&&r.menuNames.length?'희망 메뉴: '+r.menuNames.join(', '):'',r.budget_per_person?'희망 1인 예산 '+money(r.budget_per_person)+' (확정 가격 아님)':'',r.request_note||'',r.menuNote||'',r.note||''].filter(Boolean).join('\n'),uncertain:r.vat_excluded!==true||r.total==null};}
    var line=String(d.summary||'').split('\n').find(function(s){return /^도시락·핑거푸드[^\n]*: (?:[\d,]+원|상담 후 안내)/.test(s);});
    if(line){var m=line.match(/^(.*?): ([\d,]+원|상담 후 안내)(?: \((.*)\))?$/);if(m)return {title:'도시락·핑거푸드 케이터링',detail:m[1].replace(/^도시락·핑거푸드 /,''),amount:m[2]==='상담 후 안내'?null:amount(m[2].replace(/[,원]/g,'')),note:m[3]||'부가세·최소 주문 조건 확인 필요',uncertain:true};}
    var text=String(d.message||''),start=text.search(/\[출장 케이터링 (?:라이트|클래식|프리미엄|시그니처) 상담\]/);
    if(start>=0){
      var block=text.slice(start).split(/\n\s*\n/)[0],price=block.match(/· 예상 금액: ([\d,]+)원/);
      return {title:'도시락·핑거푸드 케이터링',detail:block.split('\n').filter(function(s){return /^\[출장 케이터링|희망 제공 방식:|· 인원:|· 메뉴:|· 출장/.test(s);}).join('\n').replace(/^\[출장 케이터링 (.+) 상담\]/,'$1')||'케이터링 상담',amount:price?amount(price[1].replace(/,/g,'')):null,note:/부가세 10%/.test(block)?'부가세 10% 포함 · 최소 주문 조건 확인':'이전 저장 금액 · 부가세·최소 주문 조건 확인 필요',uncertain:!price||!/부가세 10%/.test(block)};
    }
    var request=text.match(/^(?:도시락·핑거푸드 케이터링 (?:코스 미정|라이트|프리미엄|시그니처) · \d+명 · [^\n]*|출장 케이터링 (?:라이트|클래식|프리미엄|시그니처) \d+명 구성의 별도 견적을 상담받고 싶습니다\.)/m);
    if(request)return {title:'도시락·핑거푸드 케이터링',detail:request[0],amount:null,note:'상담 후 견적',uncertain:true};
    return null;
  }
  function build(it,opts){
    opts=opts||{};var d=it.data||{},rows=[],room=amount(opts.roomAmount);
    if(opts.includeRoom!==false){
      var space={kind:'space',title:'공간 대관',detail:opts.spaceName||d.space_id||it.space_id||'공간 미정',amount:room,note:[opts.conditions,opts.roomNote||'현재 공간 금액 기준 · 식음료 별도'].filter(Boolean).join('\n')};
      space.breakdown=roomBreakdown(room,{...opts,spaceName:space.detail});
      rows.push(space);
    }
    var c=d.catering;
    if(c&&!c.removed){var cancelled=c.status==='cancelled'||c.removed,status=c.removed?'저장 구성 삭제':({pending:'확정 대기',confirmed:'확정',ordered:'발주 완료',completed:'제공 완료',cancelled:'취소'}[c.status]||c.status);
      var policy=foodServices&&foodServices.cateringPolicy,terms=!cancelled&&c.total>0&&(c.course||c.course_name)&&policy?[policy.setup,policy.meal,policy.clearing,policy.tableware]:[];
      rows.push({kind:'catering',title:'출장뷔페',detail:c.summary?String(c.summary).replace(/\s*—\s*예상.*$/,''): [c.course_name||'코스 상담 후 결정',c.people?c.people+'명':'',c.bbq_name?'바베큐 '+c.bbq_name:'',c.beer?'생맥주 '+c.beer+'통':'',c.soju?'소주 '+c.soju+'병':'',c.canned_beer?'캔맥주 355ml '+c.canned_beer+'캔':'',c.ice_name||''].concat(bbqExtras(c).map(function(row){return row.label+' · '+row.qty+row.unit;})).filter(Boolean).join(' · '),amount:amount(c.total),cancelled:cancelled,
        customerNote:[c.total>0?'부가세·출장·세팅비 포함':'코스·인원 상담 후 견적',c.meal_time?'식사 시작 시간 '+c.meal_time:'',...terms].filter(Boolean).join('\n'),
        note:[status?'진행 상태: '+status:'',c.total>0?'부가세·출장·세팅비 포함':'코스·인원 상담 후 견적',c.meal_time?'식사 시작 시간 '+c.meal_time:'',c.note?'메모: '+c.note:''].filter(Boolean).join('\n')});
      // A zero from an undecided buffet is a missing quote, rather than a free service.
      if(!c.course&&!c.bbq&&!c.beer&&!c.soju&&!c.canned_beer&&!c.ice&&!c.total)rows[rows.length-1].amount=null;
      rows[rows.length-1].breakdown=cateringBreakdown(c,rows[rows.length-1].amount);
      if(c.course){rows[rows.length-1].menuCourse=String(c.course);rows[rows.length-1].menuPeople=Number(c.bill_people||c.people)||0;}
    }
    var rec=reception(d),receptionNeedsQuote=!!(opts.editable&&d.reception&&rec&&!rec.cancelled&&rec.amount>0&&!d.reception_in_quote&&!(Number(d.included_reception_amount)>0));
    if(rec){
      rec.kind='reception';rec.timeEditable=!!d.reception;
      if(!rec.cancelled&&d.reception?.meal_time){
        var start='식사 시작 시간 '+d.reception.meal_time;
        rec.note=start+'\n'+rec.note;
        rec.customerNote=start+'\n'+rec.customerNote;
      }
      if(receptionNeedsQuote)rec.note='현재 견적에 미반영 · 상담 구성으로 저장됨\n'+rec.note;
      rec.breakdown=receptionBreakdown(d,rec.amount);
      rows.push(rec);
    }
    var ck=d.cocktail;
    if(ck&&!ck.removed){var names=opts.cocktailNames||{},menus=(Array.isArray(ck.menus)?ck.menus:[]).map(function(id){return names[id]||id;});
      rows.push({kind:'cocktail',title:'출장 칵테일',detail:[ck.cups?ck.cups+'잔 패키지':'패키지 상담 후 결정',menus.length?'희망 메뉴: '+menus.join(', '):'',ck.nonalcohol?'논알코올 구성 상담':'',ck.note?'요청: '+ck.note:''].filter(Boolean).join('\n'),amount:amount(ck.vat_excluded===true?ck.total:ck.price),cancelled:ck.status==='cancelled',note:(ck.status!=='cancelled'&&ck.meal_time?'칵테일 제공 시작 시간 '+ck.meal_time+'\n':'')+(ck.vat_excluded===true?'판매가 '+Number(ck.price).toLocaleString('ko-KR')+'원 + 부가세 '+Number(ck.vat).toLocaleString('ko-KR')+'원 포함 · 출장·운영 조건 확인 필요':'이전 저장 금액 · 부가세·출장·운영 조건 확인 전'),uncertain:true});
      rows[rows.length-1].breakdown=cocktailBreakdown(ck,rows[rows.length-1].amount);
    }
    var active=rows.filter(function(r){return !r.cancelled;}),total=active.reduce(function(sum,r){return sum+(r.amount===null?0:r.amount);},0);
    return {conditions:opts.conditions||'',rows:rows,total:total,hasAmount:active.some(function(r){return r.amount!==null;}),incomplete:active.some(function(r){return r.amount===null||r.uncertain;}),pending:active.filter(function(r){return r.amount===null;}).map(function(r){return r.title;}),hasCatering:!!(c&&!c.removed),manageCatering:opts.manageCatering!==false,includeRoom:opts.includeRoom!==false,editable:!!opts.editable,inquiryRef:opts.inquiryRef||'',savedAmount:amount(opts.savedAmount),receptionNeedsQuote:receptionNeedsQuote};
  }
  function customerText(m){
    var lines=['[메가스팟 '+(m.includeRoom?'공간·':'')+'식음료 예상 견적]','안녕하세요, 메가스팟입니다. 문의하신 구성의 예상 견적을 안내드립니다.'];
    m.rows.filter(function(r){return !r.cancelled;}).forEach(function(r,i){
      lines.push('',(i+1)+'. '+r.title,r.detail);
      if(r.kind==='space'&&m.conditions)lines.push(m.conditions);
      lines.push('· 예상 금액: '+(r.amount===null?'상담 후 안내':money(r.amount)));
      var note=r.kind==='space'?'':r.customerNote!==undefined?r.customerNote:r.note;
      if(note)lines.push(note);
    });
    lines.push('',(m.incomplete?'[현재 계산 가능한 소계]':'[전체 예상 견적]'),m.hasAmount?money(m.total):'상담 후 안내');
    if(m.pending.length)lines.push('※ '+m.pending.join(' · ')+' 금액은 미정이며 소계에 포함되지 않았습니다.');
    if(m.incomplete)lines.push('※ 미확정 부가세·출장·운영 조건은 상담 후 최종 확인합니다.');
    if(m.includeRoom)lines.push('※ 반환 보증금은 별도이며 위 합계에 포함되지 않습니다.');
    lines.push('일정과 제공 가능 여부를 확인한 후 최종 견적을 안내드립니다.');
    return lines.join('\n');
  }
  var copyLabels={space:'요금표 계산 내역 복사',catering:'출장뷔페 계산 내역 복사',reception:'케이터링 계산 내역 복사',cocktail:'칵테일 계산 내역 복사',all:'전체 계산 내역 복사'};
  function breakdownText(model,kind){
    var active=model.rows.filter(function(row){return !row.cancelled;});
    var rows=kind==='all'?active:active.filter(function(row){return row.kind===kind;});
    if(!rows.length)return '';
    var sections=rows.map(function(row){
      var details=row.breakdown,title=row.kind==='space'?'공간 대관 요금표':row.title;
      var tax=details.tax?' ('+details.tax+')':'';
      return ['['+title+' 계산 내역]',...details.lines,row.title+' 합계 '+(row.amount===null?'상담 후 안내':money(row.amount)+tax),...details.after].filter(Boolean).join('\n');
    });
    if(kind==='all'&&rows.length>1){
      var title=model.pending.length?'[현재 계산 가능한 소계]':'[전체 예상 견적]';
      var total=model.hasAmount?money(model.total):'상담 후 안내';
      var summary=[title,total];
      if(model.pending.length)summary.push(model.pending.join(' · ')+' 금액은 상담 후 합산합니다.');
      if(model.savedAmount!==null&&model.savedAmount!==model.total)summary.push('현재 상담 중인 구성을 포함한 예상 금액입니다.');
      sections.push(summary.join('\n'));
    }
    return sections.join('\n\n');
  }
  function copyButton(kind){
    return '<button type="button" class="btn btn-light btn-sm" data-breakdown-copy="'+kind+'">'+copyLabels[kind]+'</button>';
  }
  function serviceActions(row, model){
    var copy=row.cancelled?'':copyButton(row.kind);
    var editable=model.editable&&row.kind!=='space';
    var time=editable&&model.inquiryRef&&!row.cancelled&&row.timeEditable!==false
      ?'<button type="button" class="btn btn-light btn-sm" data-service-target="inquiry/'+esc(model.inquiryRef)+'/'+row.kind+'" aria-haspopup="dialog" aria-expanded="false" aria-label="'+esc(row.title)+' 시작 시간 변경">시작 시간 변경</button>':'';
    var remove=editable?'<button type="button" class="btn btn-light btn-sm" data-food-remove="'+row.kind+'" aria-label="'+esc(row.title)+' 삭제">이 구성 삭제</button>':'';
    // 출장뷔페 코스 메뉴 복사 (관리자 화면이 data-menu-copy 클릭을 처리합니다, 2026-12-30)
    var menu=row.kind==='catering'&&row.menuCourse&&!row.cancelled?'<button type="button" class="btn btn-light btn-sm" data-menu-copy="catering" data-menu-course="'+esc(row.menuCourse)+'" data-menu-people="'+esc(row.menuPeople||'')+'">코스 메뉴 복사</button>':'';
    return copy||menu||time||remove?'<div class="dr-plan-service-actions">'+copy+menu+time+remove+'</div>':'';
  }
  function render(m){
    var heading=(m.includeRoom?'공간·':'')+'식음료 견적 요약';
    return '<section class="dr-sec dr-plan" aria-label="'+heading+'"><div class="dr-plan-heading"><h3>'+heading+'</h3></div>'
      +(m.savedAmount!==null?'<p class="dr-plan-saved">현재 저장 견적·예약 기준 <b>'+esc(money(m.savedAmount))+'</b>'+(m.savedAmount!==m.total?'<small>아래 예상 합계에는 현재 견적에 미반영된 상담 구성도 포함될 수 있습니다.</small>':'')+'</p>':'')
      +'<div class="dr-plan-rows">'+m.rows.map(function(r){return '<div class="dr-plan-row'+(r.cancelled?' is-cancelled':'')+'"><div class="dr-plan-desc"><h4>'+esc(r.title)+(r.cancelled?' <span>취소 · 합계 제외</span>':'')+'</h4><p>'+esc(r.detail)+'</p><small>'+esc(r.note)+'</small>'+serviceActions(r,m)+'</div><b class="dr-plan-price">'+esc(r.amount===null?'상담 후 안내':money(r.amount))+'</b></div>';}).join('')+'</div>'
      +(m.rows.length===1&&m.rows[0].kind==='space'?'<p class="dr-plan-empty">선택한 식음료가 없습니다.</p>':'')
      +'<div class="dr-plan-total"><span>'+(m.incomplete?'계산 가능한 소계':'전체 예상 견적')+'</span><strong>'+(m.hasAmount?esc(money(m.total)):'상담 후 안내')+'</strong></div>'
      +(m.pending.length||m.incomplete||m.includeRoom?'<p class="dr-plan-note">'+(m.pending.length?esc(m.pending.join(' · '))+' 금액은 미정이며 소계에 포함되지 않았습니다. ':'')+(m.incomplete?'미확정 부가세·출장·운영 조건은 상담 후 최종 확인합니다. ':'')+(m.includeRoom?'반환 보증금은 합계에서 제외됩니다. 공간 금액을 수정하면 합계에도 반영됩니다.':'')+'</p>':'')
      +'<div class="dr-plan-actions">'+(m.receptionNeedsQuote?'<button type="button" class="btn btn-primary btn-sm" data-food-quote="reception">케이터링을 견적에 넣기 →</button>':'')+'<button type="button" class="btn '+(m.receptionNeedsQuote?'btn-light':'btn-primary')+' btn-sm" id="dr-plan-copy">고객 안내 내용 복사</button>'
      +(m.rows.filter(function(row){return !row.cancelled;}).length>1?copyButton('all'):'')
      +(m.hasCatering&&m.manageCatering?'<button type="button" class="btn btn-light btn-xs" id="dr-cat-go">출장뷔페 구성 관리 →</button>':'')+'</div><div id="dr-plan-copy-fallback" hidden><label for="dr-plan-copy-text">자동 복사가 안 되면 아래 내용을 직접 복사해 주세요.</label><textarea class="textarea" id="dr-plan-copy-text" readonly></textarea></div></section>';
  }
  return {build:build,render:render,reception:reception,customerText:customerText,breakdownText:breakdownText,buffetQuoteBreakdown:buffetQuoteBreakdown,buffetQuoteText:buffetQuoteText,quoteFoodBreakdown:quoteFoodBreakdown,quoteFoodText:quoteFoodText};
});
