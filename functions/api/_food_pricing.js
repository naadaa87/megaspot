import {CATERING} from './_catalog.js';
import RECEPTION from '../../assets/js/data/reception-quote.js';
import ITEMS from '../../assets/js/data/reception-items.js';
import P from '../../assets/js/food-pricing.js';
import {RECEPTION_COURSE_SUPPLY,RECEPTION_FEE_SUPPLY,receptionMenuSupply} from './_reception_supplier_prices.js';
export const SERVICES=['catering','reception'];
const RECEPTION_VALUE_A_ID='cf-value-10000';
const PREVIOUS_RECEPTION_PRICE_POLICY='cafefriends-confirmed-20261105';
const CATERING_DRINK_PRICE_POLICY='buffet-drinks-20261211';
const storedRevision=Symbol('storedRevision');
const pricePolicy=service=>service==='reception'?RECEPTION.activeCatalog.pricePolicy:CATERING_DRINK_PRICE_POLICY;
// The 2026-11-04 buffet increase changes sale prices only; preserve legacy supplier costs.
function currentReceptionRows(){
 const c=RECEPTION.activeCatalog;if(!c)return [];
 return [
  ...c.offerings.concat(c.retiredOfferings||[]).filter(x=>x.id!=='cf-custom').map(x=>{
   const supplierPrice=x.id===RECEPTION_VALUE_A_ID?5000:x.price-5000;
   return {id:'course.'+x.id,name:x.name,unit:'1인',sale_price:x.price,
    vendor_supply:x.retired||x.price==null?null:supplierPrice,nullable:true,provider:c.provider,retired:!!x.retired};
  }),
  ...Object.entries(c.feesByFormat).flatMap(([f,b])=>b.map(x=>({id:'fee.cf-'+f+'.'+x.upto,name:c.formats.find(k=>k.id===f).name+' · '+x.label,unit:'1건',sale_price:x.price,vendor_supply:x.price,nullable:true,provider:c.provider}))),
  {id:'fee.cf-table.step50',name:'테이블 세팅 · 300명 초과 50명당 추가',unit:'50명 구간',sale_price:c.tableFeeIncrement.price,vendor_supply:c.tableFeeIncrement.price,nullable:true,provider:c.provider},
  ...c.items.map(x=>({id:x.id,name:x.name,unit:'메뉴별 협의',sale_price:null,vendor_supply:null,nullable:true,provider:c.provider}))
 ];
}
export function definitions(service,markup=5000){
 if(service==='catering'){
  // Supplier base packages confirmed from Yes small-party menus on 2026-11-16.
  const smallSupply={
   'small-basic':{20:850000,30:1200000},
   'small-special':{20:1050000,30:1500000}
  };
  const courses=CATERING.courses.flatMap(c=>{
   if(c.tiers)return c.tiers.map(t=>({
    id:'course.'+c.id+'.'+t.people,name:c.name+' '+t.people+'인 기준',
    unit:c.kind==='tiered'?'기준 코스':'정액',sale_price:t.price,
    vendor_supply:c.kind==='tiered'?smallSupply[c.id][t.people]:Math.max(0,t.price-(markup+5000)*t.people),
    retired:!!c.retired
   }));
   return [{id:'course.'+c.id,name:c.name,unit:'1인',sale_price:c.price,vendor_supply:Math.max(0,c.price-markup-5000)}];
  });
  return [...courses,...CATERING.bbq.rows.map(b=>({id:'bbq.'+b.id,name:'바베큐 '+b.size,unit:'1건',sale_price:b.price,vendor_supply:Math.max(0,b.price-markup*b.pmax)})),
    ...CATERING.bbq.extras.map(row=>({id:'bbqExtra.'+row.id,name:row.name,unit:'1'+row.unit,sale_price:row.price,vendor_supply:null})),
    {id:'beer',name:'생맥주',unit:'1통',sale_price:CATERING.beer.price,vendor_supply:CATERING.beer.price},
    ...['soju','cannedBeer'].map(id=>({id,name:CATERING[id].name,unit:CATERING[id].unit,sale_price:CATERING[id].price,vendor_supply:null})),
    ...CATERING.ice.rows.map(row=>({id:'ice.'+row.id,name:row.name,unit:'1세트',sale_price:row.price,vendor_supply:null})),
    {id:'delivery',name:'출장·세팅비',unit:'1건',sale_price:CATERING.delivery.fee,vendor_supply:CATERING.delivery.fee}];
 }
 if(service==='reception')return [...RECEPTION.courses.map(c=>({id:'course.'+c.id,name:c.name,unit:'1인',sale_price:c.price,vendor_supply:RECEPTION_COURSE_SUPPLY[c.id]??null})),...Object.entries(RECEPTION.feesByFormat).flatMap(([f,bands])=>bands.map(b=>({id:'fee.'+f+'.'+b.upto,name:RECEPTION.formats[f]+' · '+b.label,unit:'1건',sale_price:b.price,vendor_supply:RECEPTION_FEE_SUPPLY[f]?.[b.upto]??null}))),...ITEMS.map(i=>({id:i.id,name:i.name,unit:i.unit,sale_price:i.price,vendor_supply:receptionMenuSupply(i)})),...currentReceptionRows()];
 throw Error('서비스를 확인해 주세요.');
}
export function publicFoodPricing(config){return {prices:Object.fromEntries(config.rows.map(r=>[r.id,r.sale_price])),revision:config.revision||0,updated_at:config.updated_at||'',vat_rate:0.1};}
export function adminFoodPricing(config){return {ok:true,service:config.service,revision:config.revision||0,updated_at:config.updated_at||'',rows:config.rows.map(r=>{const margin=r.vendor_supply===null||r.sale_price===null?null:r.sale_price-r.vendor_supply,vat=r.sale_price===null?null:Math.round(r.sale_price/10);return {...r,margin,margin_rate:margin===null||!r.sale_price?null:margin/r.sale_price,vat,total:vat===null?null:r.sale_price+vat};}),public:publicFoodPricing(config)};}
function validate(service,rows){const defs=definitions(service);if(!Array.isArray(rows)||rows.length!==defs.length)throw Error('모든 가격 항목을 입력해 주세요.');return defs.map(d=>{const matches=rows.filter(r=>r?.id===d.id);if(matches.length!==1)throw Error('가격 항목을 확인해 주세요.');const r=matches[0];if(r.vendor_supply!==null&&(!Number.isSafeInteger(r.vendor_supply)||r.vendor_supply<0||r.vendor_supply>1e7))throw Error('공급가는 0~10,000,000원의 정수 또는 미입력으로 저장해 주세요.');if(!(d.nullable&&r.sale_price===null)&&(!Number.isSafeInteger(r.sale_price)||r.sale_price<0||r.sale_price>1e7||(!d.id.startsWith('fee.')&&d.id!=='delivery'&&r.sale_price===0)))throw Error('판매가는 1~10,000,000원으로 입력해 주세요. 출장비는 0원도 가능합니다.');return {...d,vendor_supply:r.vendor_supply,sale_price:r.sale_price};});}
function migrateReceptionRows(rows,previousPolicy){
 const defs=currentReceptionRows();
 const completeRows=[...rows,...defs.filter(d=>!rows.some(r=>r.id===d.id))];
 if(previousPolicy===RECEPTION.activeCatalog.pricePolicy)return completeRows;
 if(previousPolicy===PREVIOUS_RECEPTION_PRICE_POLICY){
  // The December price increase applies to the value A sale price only.
  const valueA=defs.find(d=>d.id==='course.'+RECEPTION_VALUE_A_ID);
  return completeRows.map(r=>r.id===valueA.id?{...r,sale_price:valueA.sale_price}:r);
 }
 return completeRows.map(r=>{
  const d=defs.find(x=>x.id===r.id);
  return d&&!d.retired&&!d.id.startsWith('cf-menu-')?{...r,sale_price:d.sale_price,vendor_supply:d.vendor_supply}:r;
 });
}
export async function readFoodPricing(env,service){
 if(!SERVICES.includes(service))throw Error('서비스를 확인해 주세요.');
 const row=env?.DB?await env.DB.prepare('SELECT value FROM settings WHERE key=?').bind(service+'_pricing').first():null;
 if(row){
  const c=JSON.parse(row.value);
  if(!Number.isSafeInteger(c.revision)||c.revision<1)throw Error('가격표 버전을 확인해 주세요.');
  let rows=c.rows;
  let changedPricePolicy=service==='reception'&&c.price_policy===PREVIOUS_RECEPTION_PRICE_POLICY;
  if(service==='catering'){
   const defs=definitions(service);
   changedPricePolicy=c.price_policy!==CATERING_DRINK_PRICE_POLICY&&rows.some(r=>r.id==='soju'&&r.sale_price!==CATERING.soju.price);
   if(changedPricePolicy)rows=rows.map(r=>r.id==='soju'?{...r,sale_price:CATERING.soju.price}:r);
   rows=[...rows,...defs.filter(d=>!rows.some(r=>r.id===d.id))];
  }
  if(service==='reception')rows=migrateReceptionRows(rows,c.price_policy);
  const config={...c,service,price_policy:pricePolicy(service),rows:validate(service,rows)};
  if(changedPricePolicy){
   // An editor opened before this policy must reload. Keep the D1 revision for the first write.
   config[storedRevision]=c.revision;
   config.revision=c.revision+1;
  }
  return config;
 }
 let markup=5000;if(service==='catering'&&env?.DB){const old=await env.DB.prepare('SELECT value FROM settings WHERE key=?').bind('catering').first();if(old){const v=JSON.parse(old.value);if(Number.isFinite(Number(v.markup)))markup=Math.max(0,Number(v.markup));}}
 return {service,revision:0,price_policy:pricePolicy(service),rows:definitions(service,markup)};}
export async function saveFoodPricing(env,service,input){
 const revision=input?.revision;
 if(!Number.isSafeInteger(revision)||revision<0)throw Error('가격표를 다시 불러온 뒤 저장해 주세요.');
 const current=await readFoodPricing(env,service);
 if(current.revision!==revision)return {conflict:true};
 const rows=validate(service,input?.rows),pick=rs=>rs.map(({id,vendor_supply,sale_price})=>({id,vendor_supply,sale_price}));
 if(JSON.stringify(pick(current.rows))===JSON.stringify(pick(rows)))return {config:current,unchanged:true};
 const config={service,price_policy:pricePolicy(service),revision:revision+1,updated_at:new Date().toISOString(),rows};
 const value=JSON.stringify({...config,rows:pick(rows)}),key=service+'_pricing';
 const result=revision===0
  ?await env.DB.prepare('INSERT OR IGNORE INTO settings(key,value,updated_at) VALUES(?,?,?)').bind(key,value,config.updated_at).run()
  :await env.DB.prepare("UPDATE settings SET value=?,updated_at=? WHERE key=? AND json_extract(value,'$.revision')=?").bind(value,config.updated_at,key,current[storedRevision]??revision).run();
 return Number(result.meta?.changes??result.changes)===1?{config}:{conflict:true};
}
export function foodPricingData(service,config){return P.apply(service,JSON.parse(JSON.stringify(service==='catering'?CATERING:RECEPTION)),publicFoodPricing(config));}
