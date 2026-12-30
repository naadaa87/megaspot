// 출장뷔페 신청 내용 검증 — 고객이 보낸 코스·인원·바베큐·생맥주·소주·캔맥주·식용 얼음과 관리자가 직접 입력한 추가 품목을 서버에서 다시 계산해 저장합니다.
// 금액은 assets/js/data/catering.js(고객 안내 판매가, 부가세 별도)를 tools/build_site.py 가 _catalog.js 로 옮긴 값을 씁니다.
// 계산 방식은 assets/js/catering-calc.js 의 quote() 와 같습니다.
import { CATERING } from './_catalog.js';
import { foodTimeFields } from './_food_time.js';
import F from '../../assets/js/food-services.js';
const won = n => (Math.round(n) || 0).toLocaleString('ko-KR') + '원';
export function cateringQuote(o, fee, data=CATERING) {   // fee: 관리자가 바꾼 출장·세팅비 (없으면 기본값)
  const D = data; if (!D || !o) return null;
  const course = D.courses.find(x => x.id === String(o.course || '')) || null;
  const bbq = D.bbq.rows.find(x => x.id === String(o.bbq || '')) || null;
  const beer = Math.max(0, Math.min(20, Math.round(+o.beer || 0)));
  const soju = Math.max(0, Math.min(999, Math.round(+o.soju || 0)));
  const cannedBeer = Math.max(0, Math.min(999, Math.round(+o.canned_beer || 0)));
  const cannedBeerFields = cannedBeer ? {canned_beer: cannedBeer} : {};
  const ice = D.ice.rows.find(row => row.id === String(o.ice || '')) || null;
  const iceFields = ice ? {ice: ice.id, ice_name: ice.name} : {};
  const people = Math.max(0, Math.min(999, Math.round(+o.people || 0)));
  const customItems = F.customItems(o.custom_items);
  const customFields = customItems.length ? {custom_items: customItems} : {};
  const extraCounts = o.bbq_extras;
  const bbqExtras = bbq ? D.bbq.extras.flatMap(item => {
    const value = Number(extraCounts?.[item.id]);
    const quantity = Number.isFinite(value) ? Math.max(0, Math.min(999, Math.round(value))) : 0;
    return quantity ? [{...item,quantity}] : [];
  }) : [];
  const bbqExtraFields = bbqExtras.length
    ? {bbq_extras:Object.fromEntries(bbqExtras.map(item => [item.id,item.quantity]))}
    : {};
  if (course && course.max && people > course.max) return {
    course: course.id, course_name: course.name, people, bill_people: null, bbq: bbq ? bbq.id : '', bbq_name: bbq ? bbq.size : '', beer, soju, ...cannedBeerFields, ...iceFields, ...bbqExtraFields, ...customFields,
    fee: null, supply: null, vat: null, total: null, version: D.version, requires_consultation: true,
    summary: course.name + ' ' + people + '명 희망 — 상담 후 견적 (' + course.max + '인 초과 · 인원에 맞는 코스 재선택 필요)'
  };
  const lines = [];
  let bill = 0, tierPeople = null;
  if (course) {
    let price = course.price, divisor = 1;
    if (course.kind === 'tiered' || course.kind === 'flat') {
      const flat = course.kind === 'flat';
      bill = flat ? people : Math.max(people || course.min, course.min);
      const tier = course.tiers[(flat ? people > 20 : bill >= 30) ? 1 : 0];
      bill = flat ? Math.max(tier.people, people) : bill;
      tierPeople = flat ? null : tier.people;
      price = tier.price;
      divisor = tier.people;
    } else {
      bill = Math.max(people || course.min, course.min);
    }
    lines.push({key:'course', label:course.name, qty:bill+'명', amount:Math.round(price * bill / divisor),
      ...(price % divisor === 0 ? {unitPrice:price / divisor} : {})});
  }
  if (bbq) lines.push({key:'bbq', label:'바베큐 '+bbq.size, amount:bbq.price});
  for (const item of bbqExtras) {
    lines.push({key:'bbqExtra.'+item.id,label:item.name,qty:item.quantity+item.unit,
      unitPrice:item.price,amount:item.price*item.quantity});
  }
  if (beer) lines.push({key:'beer', label:'생맥주', qty:beer+'통', unitPrice:D.beer.price, amount:beer * D.beer.price});
  if (soju) lines.push({key:'soju', label:'소주', qty:soju+'병', unitPrice:D.soju.price, amount:soju * D.soju.price});
  if (cannedBeer) lines.push({key:'canned_beer', label:D.cannedBeer.name, qty:cannedBeer+'캔', unitPrice:D.cannedBeer.price, amount:cannedBeer * D.cannedBeer.price});
  if (ice) lines.push({key:'ice', label:ice.name, qty:'1세트', unitPrice:ice.price, amount:ice.price});
  for (const line of F.customLines(customItems)) { delete line.custom; lines.push(line); }
  const dfee = fee != null && fee !== '' && Number.isFinite(+fee) ? Math.max(0, Math.min(1e7, Math.round(+fee))) : D.delivery.fee;
  let supply = lines.reduce((sum, line) => sum + line.amount, 0);
  if (supply && dfee) {
    lines.push({key:'delivery', label:'출장·세팅비', amount:dfee});
    supply += dfee;
  }
  const vat = Math.round(supply * D.vat);
  const parts = [];
  if (course) parts.push(course.name + (course.kind === 'flat' ? '' : ' 코스') + ' ' + bill + '명');
  if (bbq) parts.push('바베큐 ' + bbq.size);
  for (const item of bbqExtras) parts.push(item.name+' · '+item.quantity+item.unit);
  if (beer) parts.push('생맥주 ' + beer + '통');
  if (soju) parts.push('소주 ' + soju + '병');
  if (cannedBeer) parts.push(D.cannedBeer.name+' '+cannedBeer+'캔');
  if (ice) parts.push(ice.name);
  if (customItems.length) parts.push(F.customText(customItems));
  return { course: course ? course.id : '', course_name: course ? course.name : '', people, bill_people: bill, tier_people: tierPeople, bbq: bbq ? bbq.id : '', bbq_name: bbq ? bbq.size : '', beer, soju, ...cannedBeerFields, ...iceFields,
           ...bbqExtraFields, ...customFields, fee: supply ? dfee : 0, supply, vat, total: supply + vat, version: D.version, lines,
           summary: supply ? parts.join(' · ') + ' — 예상 ' + won(supply + vat) + ' (부가세 포함)' : '출장뷔페 상담 희망 (코스 미정' + (people ? ' · ' + people + '명' : '') + ')' };
}
// 신청서에서 '출장뷔페도 함께 상담받기'를 체크한 경우에만 값을 남깁니다.
export function cateringFrom(c,data) {
  if (!c || typeof c !== 'object' || Array.isArray(c) || !c.on) return null;
  const time = foodTimeFields(c);
  const quote = time && cateringQuote({...c, custom_items: undefined},undefined,data);   // 직접 추가 품목은 관리자만 넣습니다
  return quote ? {...quote,...time} : null;
}
// 관리자 화면 '출장뷔페'에서 문의에 저장하는 구성 (출장·세팅비 조정과 메모 포함)
export function cateringAdmin(c,data,previous,original) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  const time = foodTimeFields(c,previous,original);
  const q = time && cateringQuote(c, c.fee,data); if (!q || q.requires_consultation) return null;
  q.note = String(c.note == null ? '' : c.note).slice(0, 300); q.by = 'admin';
  return {...q,...time};
}

// Rates change independently of saved buffet selections. Keep the stored price
// breakdown when all selections that determine the amount are unchanged.
export function preserveCateringPrice(value, previous) {
  if (!value || !previous || previous.removed) return value;
  const comparable = (selection, key) => {
    if (key === 'bbq_extras') return JSON.stringify(F.bbqExtras(selection));
    if (key === 'custom_items') return JSON.stringify(F.customItems(selection.custom_items));
    if (key === 'beer' || key === 'soju' || key === 'canned_beer') return String(Number(selection[key]) || 0);
    return String(selection[key] ?? '');
  };
  const fields = ['course','people','bbq','bbq_extras','beer','soju','canned_beer','ice','fee','custom_items'];
  if (!fields.every(key => comparable(value,key) === comparable(previous,key))) return value;

  const {supply,vat,total,lines} = previous;
  if (!Number.isSafeInteger(supply) || supply <= 0 || !Number.isSafeInteger(vat) || vat < 0 || total !== supply + vat) return value;
  // Some older quotes stored only totals. Do not fill in past line prices from today's catalog.
  const itemized = Array.isArray(lines) &&
    lines.every(line => Number.isSafeInteger(line?.amount) && line.amount >= 0) &&
    lines.reduce((sum,line) => sum + line.amount, 0) === supply &&
    (!previous.ice || lines.some(line => line.key === 'ice' && line.amount > 0)) &&
    (!previous.canned_beer || lines.some(line => line.key === 'canned_beer' && line.amount > 0));

  const {course_name,bill_people,tier_people,bbq_name,ice_name,summary,version} = previous;
  return {...value,course_name,bill_people,tier_people,bbq_name,ice_name,supply,vat,total,lines:itemized?lines:undefined,summary,version};
}
