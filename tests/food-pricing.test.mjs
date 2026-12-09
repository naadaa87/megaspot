import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {fixture,saveQuote,quoteInput} from './helpers/admin-fixture.mjs';
import {quoteUi} from './helpers/admin-quote-fixture.mjs';
import {readFoodPricing,publicFoodPricing,foodPricingData,saveFoodPricing} from '../functions/api/_food_pricing.js';
import {foodHtml} from '../functions/api/_food_html.js';
import {cateringQuote} from '../functions/api/_catering.js';
import {receptionAdmin} from '../functions/api/_reception.js';
import {buildFoodPdf} from '../functions/api/_food_pdf.js';
import {onRequestGet as cateringPublic} from '../functions/api/catering/pricing.js';
import {onRequestGet as receptionPublic} from '../functions/api/reception/pricing.js';
import F from '../assets/js/food-services.js';
function change(config,id,price,cost){return {...config,rows:config.rows.map(r=>r.id===id?{...r,sale_price:price,...(cost===undefined?{}:{vendor_supply:cost})}:r)};}
for(const service of ['catering','reception']){
 test(service+': private supplier editor, validation, persistence, conflicts and public price privacy',async()=>{
  const f=fixture(),initial=await f.api(service+'/pricing');assert.equal(initial.revision,0);assert(initial.rows.length>20);
  const input=change(initial,'course.classic',41234,31234),saved=await f.api(service+'/pricing','PUT',input);assert.equal(saved.revision,1);const row=saved.rows.find(r=>r.id==='course.classic');assert.equal(row.margin,10000);assert.equal(row.margin_rate,10000/41234);assert.equal(row.vat,4123);
  assert.equal((await f.api(service+'/pricing')).rows.find(r=>r.id==='course.classic').sale_price,41234);
  await f.api(service+'/pricing','PUT',input,409);
  for(const invalid of [{...saved,rows:saved.rows.slice(1)},change(saved,'course.classic',-1),change(saved,'course.classic',1.5),change(saved,'course.classic',10000001),change(saved,'course.classic',50000,-1)])await f.api(service+'/pricing','PUT',invalid,400);
  const response=await (service==='catering'?cateringPublic:receptionPublic)({env:f.env}),text=await response.text();assert.equal(response.headers.get('cache-control'),'no-store');assert(!/vendor_supply|margin|31234/.test(text));assert.equal(JSON.parse(text).prices['course.classic'],41234);
  const unauth=await f.handle(new Request('https://local.test/api/admin/'+service+'/pricing'));assert.equal(unauth.status,401);
  const current=await readFoodPricing(f.env,service),a=change(current,'course.classic',42222),b=change(current,'course.classic',43333),r=await Promise.all([saveFoodPricing(f.env,service,a),saveFoodPricing(f.env,service,b)]);assert.equal(r.filter(x=>x.conflict).length,1);
 });
}
test('legacy buffet supplier markup initializes correct item costs without changing sales',async()=>{const f=fixture();await f.api('settings/catering','PUT',{value:{markup:7000}});const c=await readFoodPricing(f.env,'catering');assert.equal(c.rows.find(r=>r.id==='course.classic').vendor_supply,33000);assert.equal(c.rows.find(r=>r.id==='course.small.20').vendor_supply,960000);assert.equal(c.rows.find(r=>r.id==='bbq.half').vendor_supply,500000);assert.equal(publicFoodPricing(c).prices['course.classic'],45000);});
test('browser, server, public HTML and all guide slots use the same new prices',async()=>{
 const f=fixture(),rates={};for(const service of ['catering','reception']){let c=await readFoodPricing(f.env,service);c={...c,rows:c.rows.map((r,i)=>({...r,sale_price:r.sale_price+101+i}))};const saved=await saveFoodPricing(f.env,service,c);rates[service]=publicFoodPricing(saved.config);
 const pdf=buildFoodPdf(readFileSync(new URL('../assets/docs/megaspot-'+service+'-pricing-template.pdf',import.meta.url)),service,rates[service]);assert.equal(pdf.length,readFileSync(new URL('../assets/docs/megaspot-'+service+'-pricing-template.pdf',import.meta.url)).length);assert(!Buffer.from(pdf).includes(Buffer.from('vendor_supply')));
 }
 const ctx={window:{MEGASPOT_FOOD_RATES:rates}};vm.createContext(ctx);for(const path of ['food-pricing','data/catering','catering-calc','data/reception-quote','reception-calc'])vm.runInContext(readFileSync(new URL('../assets/js/'+path+'.js',import.meta.url),'utf8'),ctx);
 const cb=ctx.window.MEGASPOT_CATERING_CALC.quote({course:'classic',people:60,bbq:'kg40',beer:2}),cs=cateringQuote({course:'classic',people:60,bbq:'kg40',beer:2},undefined,foodPricingData('catering',await readFoodPricing(f.env,'catering')));assert.equal(cb.total,cs.total);
 const rb=ctx.window.MEGASPOT_RECEPTION_CALC.quote(51,'box','classic'),rs=receptionAdmin({course:'classic',people:51,format:'box',status:'confirmed'},foodPricingData('reception',await readFoodPricing(f.env,'reception')));assert.equal(rb.total,rs.total);
 for(const service of ['catering','reception']){const html=foodHtml(readFileSync(new URL('../'+service+'/index.html',import.meta.url),'utf8'),'/'+service+'/',rates);assert(!html.includes('@@FOODPRICE'));assert(!/vendor_supply|margin_rate/.test(html));if(service==='catering')assert(html.replace(/<[^>]*>/g,'').includes(rates[service].prices['course.classic'].toLocaleString('ko-KR')+'원'));else assert(html.includes('data-reception-provider="cafefriends"')); }
 // Server clones prevent one concurrent request's prices leaking into another.
 assert.equal(cateringQuote({course:'classic',people:60}).supply,2800000);assert.equal(receptionAdmin({course:'classic',people:50,format:'table'}).total,2145000);
});
test('new buffet orders and reception saves use persisted prices; stored quotes keep their snapshots',async()=>{
 const f=fixture();let bc=await f.api('catering/pricing');await f.api('catering/pricing','PUT',change(bc,'course.classic',41000));
 const order=await f.api('catering/orders','POST',{inquiry_ref:'MS-TEST',config:{course:'classic',people:60},status:'pending'});assert.equal(order.item.supply,2560000);assert.equal(order.item.total,2816000);
 let rc=await f.api('reception/pricing');await f.api('reception/pricing','PUT',change(rc,'course.classic',36000));
 const rec=await f.api('inquiries/MS-TEST','PATCH',{reception:{course:'classic',people:50,format:'table',status:'confirmed'}});assert.equal(rec.reception.total,2200000);
 const data=JSON.parse(f.db.prepare("SELECT data FROM inquiries WHERE ref='MS-TEST'").get().data),r=data.reception,c=data.catering;
 const extras=[{kind:'reception',label:'케이터링',amount:r.total,reception:r},{kind:'catering',label:'출장뷔페',amount:c.total,catering:c}];
 await saveQuote(f.api,{total:6000000,input:quoteInput({extras}),extras});
 bc=await f.api('catering/pricing');rc=await f.api('reception/pricing');await f.api('catering/pricing','PUT',change(bc,'course.classic',50000));await f.api('reception/pricing','PUT',change(rc,'course.classic',45000));
 await saveQuote(f.api,{total:6000000,input:quoteInput({extras,reception_revision:JSON.parse(f.db.prepare("SELECT data FROM inquiries WHERE ref='MS-TEST'").get().data).reception_revision}),extras});
 const after=JSON.parse(f.db.prepare("SELECT data FROM inquiries WHERE ref='MS-TEST'").get().data);assert.equal(after.reception.total,2200000);assert.equal(after.catering.total,2816000);
});

test('both small tiers retain flat prices and copy the Basic menu and supplier code, including legacy settings', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  const defaults = await f.api('settings/catering');
  assert.equal(defaults.value.codes.small, 'B코스');

  f.db.prepare('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?)').run(
    'catering',
    JSON.stringify({ codes: { small: '소수 스페셜', basic: '업체 베이직' } }),
    new Date().toISOString()
  );
  const settings = await f.api('settings/catering');
  assert.equal(settings.value.codes.small, '업체 베이직');
  const saved = await f.api('settings/catering', 'PUT', { value: { codes: { small: '스페셜코스', basic: 'B코스' } } });
  assert.equal(saved.value.codes.small, 'B코스');

  const source = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const ctx = vm.createContext({ window: {}, CT: { space: 'megaspot-gundae' }, CSET: settings.value,
    CT_GUIDE: Object.values(F.cateringPolicy), ctVendorLines: () => null,
    spaceName: () => '건대 1호', spaceOk: id => id, M: { CONFIG: {} } });
  for (const file of ['assets/js/data/catering.js', 'assets/js/catering-calc.js']) vm.runInContext(source(file), ctx);
  ctx.CC = ctx.window.MEGASPOT_CATERING_CALC;
  ctx.CD = ctx.CC.data;
  ctx.won = ctx.CC.won;
  const admin = source('assets/js/pages/admin.js');
  vm.runInContext(admin.slice(admin.indexOf('  function ctMenuText(){'), admin.indexOf('  function ctCopy(t, msg){')), ctx);
  const basic = ctx.CC.course('basic');

  for (const [people, price, gross] of [[20, 1200000, 1320000], [30, 1500000, 1650000], [34, 1700000, 1870000]]) {
    ctx.CT.people = people;
    ctx.CR = ctx.CC.quote({ course: 'small', people, fee: 0 });
    assert.equal(ctx.CR.billPeople, people);
    assert.equal(ctx.CR.supply, price);
    assert.equal(ctx.CR.total, gross);
    assert.equal(cateringQuote({ course: 'small', people }, 0).total, ctx.CR.total);
    assert.equal(ctx.CR.course.menu, basic.menu);
    const menu = ctx.ctMenuText();
    assert.match(menu, /베이직 코스 메뉴 · 30종/);
    for (const item of Object.values(basic.menu).flat()) assert(menu.includes(item), item);
    assert.doesNotMatch(menu, /왕새우치즈구이|40종/);
    assert.match(ctx.ctOrderText(), new RegExp('· 코스: 업체 베이직 ' + people + '명'));
  }
  ctx.window.MEGASPOT_FOOD_ADMIN_PRICES = { catering: (await readFoodPricing(f.env, 'catering')).rows };
  vm.runInContext(admin.slice(admin.indexOf('  function ctVendorLines(){'), admin.indexOf('  function ctInternal(){')), ctx);
  ctx.CT.people = 34;
  ctx.CR = ctx.CC.quote({ course: 'small', people: 34 });
  assert.equal(ctx.ctVendorLines().unknown, true);
  assert.equal(ctx.ctVendorLines().lines.find(row => row.key === 'course').vendor, null);
  assert.match(ctx.ctOrderText(), /업체 베이직 34명 \(공급가 확인 필요\)/);
});

test('catering targets identify an admin quote with a small package before an order exists', async t => {
  for (const [people, total] of [[20, 1430000], [30, 1760000]]) {
    const f = fixture();
    t.after(() => f.db.close());
    const catering = cateringQuote({ course: 'small', people });
    const extras = [{ kind: 'catering', label: '출장뷔페', amount: total, catering }];
    await saveQuote(f.api, { total: 700000 + total, input: quoteInput({ people: people + 5, extras }), extras });

    const { items } = await f.api('catering/targets');
    const target = items.find(item => item.ref === 'MS-TEST');
    assert.equal(target.order, null);
    assert.equal(target.request, '');
    assert.match(target.saved_catering, new RegExp('소규모 스페셜 ' + people + '명'));
    const { item } = await f.api('inquiries/MS-TEST');
    assert.equal(item.data.catering.course, 'small');
    assert.equal(item.data.catering.people, people);
    assert.equal(item.data.catering.total, total);
  }
});

test('changing a saved standalone buffet quote replaces only its buffet charge in both directions', () => {
  const source = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const ctx = vm.createContext({ window: {}, E: {}, D: {}, spaceOk: id => id, quoteSaving: false, quoteRevision: null,
    fillForm() {}, go() {}, setQuoteHistorical() {}, M: { toast() {} } });
  for (const file of ['food-services', 'data/catering', 'catering-calc']) {
    vm.runInContext(source('assets/js/' + file + '.js'), ctx);
  }
  ctx.CC = ctx.window.MEGASPOT_CATERING_CALC;
  ctx.won = ctx.CC.won;
  vm.runInContext('function invalidateQuote(reprice){ Q.quoteNo=""; if(reprice!==false) savedQuoteSnapshot=null; }', ctx);
  const admin = source('assets/js/pages/admin.js');
  vm.runInContext(admin.slice(admin.indexOf('  function activeQuoteRevision('), admin.indexOf('  function quoteBookingState(')), ctx);
  vm.runInContext(admin.slice(admin.indexOf('  function ctMatchesSaved('), admin.indexOf('  /* ---- 예약·문의 불러오기')), ctx);

  for (const [before, after, oldTotal, newTotal] of [[20, 30, 1924500, 2254500], [30, 20, 2254500, 1924500], [30, 34, 2254500, 2474500], [34, 30, 2474500, 2254500]]) {
    const oldBuffet = ctx.CC.quote({ course: 'small', people: before, fee: 75000 });
    const equipment = { label: '추가 장비', amount: 22000 };
    const extras = [{ kind: 'catering', label: '사용자가 이름을 바꾼 식사 항목', amount: oldBuffet.total }, equipment];
    const lines = [{ label: '공간료', amount: 550000 }];
    ctx.Q = { ref: '', quoteNo: 'Q-SAVED', space: 'megaspot-gundae', date: '2026-11-29', customer: '테스트', people: 35, extras };
    ctx.CT = { ref: '', space: ctx.Q.space, date: ctx.Q.date, customer: ctx.Q.customer, course: 'small', people: after, fee: 75000, standaloneQuote: ctx.Q };
    ctx.savedQuoteSnapshot = { lines, subtotal: 550000, discount: 50000, extras, total: oldTotal };
    ctx.CR = ctx.CC.quote(ctx.CT);
    ctx.ctToQuote();
    assert.equal(ctx.savedQuoteSnapshot.total, newTotal);
    assert.equal(ctx.savedQuoteSnapshot.lines, lines);
    assert.equal(ctx.savedQuoteSnapshot.discount, 50000);
    assert.equal(ctx.Q.people, 35);
    assert.equal(ctx.Q.quoteNo, '');
    assert.equal(ctx.Q.extras.length, 2);
    assert.equal(ctx.Q.extras[0], equipment);
    assert.equal(ctx.Q.extras[1].catering.people, after);
    assert.equal(ctx.Q.extras[1].amount, newTotal - 522000);
  }
});

test('quote print and customer copy identify stored buffet headcount even with a custom line label', () => {
  const source = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const print = { innerHTML: '' };
  const ctx = vm.createContext({
    window: {}, foodLabels:{catering:'출장뷔페'}, PUR: {}, M: { CONFIG: {} }, D: { deposit: { label: '보증금' }, included: [] },
    E: { kdateY: value => value, kdate: value => value }, quoteHistorical: false, quoteSettlement: null,
    savedQuoteCreatedAt: '2026-11-09', spaceName: () => '메가스팟 건대 1호', esc: String,
    won: value => Number(value).toLocaleString('ko-KR') + '원',
    quoteVatNote: () => '부가세 포함', quoteLineAmount: line => Number(line.amount).toLocaleString('ko-KR')+'원', quoteSettlementHtml: () => '', $: () => print
  });
  vm.runInContext(source('assets/js/quote-policy.js'), ctx);
  vm.runInContext(source('assets/js/food-services.js'), ctx);
  vm.runInContext(source('assets/js/inquiry-overview.js'), ctx);
  const admin = source('assets/js/pages/admin.js');
  vm.runInContext(admin.slice(admin.indexOf('  function custParts('), admin.indexOf("  $('#q-copy').addEventListener"))
    + admin.slice(admin.indexOf('  function foodQuotePrintRows('), admin.indexOf('  function loadRecentQuotes(){')), ctx);

  for (const [number, people, buffet, total] of [['Q-OLD', 30, 1732500, 2254500], ['Q-NEW', 20, 1402500, 1924500], ['Q-34', 34, 1952500, 2474500]]) {
    const catering = cateringQuote({ course: 'small', people }, 75000);
    ctx.Q = { quoteNo: number, space: 'megaspot-gundae', customer: '검증 고객', purpose: '', note: '' };
    ctx.R = {
      q: { date: '2026-11-29', day: {}, colLabel: '일', range: '10:00–17:00', people: 35 },
      lines: [{ label: '공간료', desc: '', amount: 550000 }], disc: 50000, discLabel: '할인',
      extras: [{ kind: 'catering', label: '행사 식사', amount: buffet, catering }, { label: '추가 장비', amount: 22000 }],
      total, deposit: 150000, refund: [], validUntil: '2026-11-29'
    };
    ctx.renderSheet();
    const guide = ctx.kakaoText();
    assert.match(guide, new RegExp('소규모 스페셜[^\\n]*'+people+'명'));
    assert.match(print.innerHTML, new RegExp('출장뷔페 세부 견적[^<]*<small>'+people+'명'));
    assert.match(print.innerHTML, /class="qp-food-item"><td>소규모 스페셜<\/td>/);
    for (const output of [guide, print.innerHTML]) {
      assert(output.includes(number));
      assert(output.includes('대관 인원'));
      assert(output.includes(ctx.won(buffet)));
      assert(output.includes(ctx.won(total)));
    }
  }
});

test('saved buffet and option revisions retain separate snapshots and show quantities, unit prices and VAT', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  const source = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const selection = {course:'basic', people:60, bbq:'kg80', bbq_extras:{vegetables:2,sausage:3,pineapple:4}, ice:'kg10', fee:100000};
  const oldCatalog = change(await readFoodPricing(f.env,'catering'), 'ice.kg10', 40000);
  await saveFoodPricing(f.env,'catering',oldCatalog);
  const oldCatering = cateringQuote(selection, selection.fee, foodPricingData('catering',oldCatalog));
  const row = {kind:'catering', label:'출장뷔페', amount:oldCatering.total, catering:oldCatering};
  const extras = [row], total = 630000 + row.amount;
  const input = quoteInput({extras});
  const original = await f.api('quotes','POST',{customer:input.customer,event_date:input.date,total,
    data:{input,extras,date:input.date,people:input.people,lines:[{label:'공간료',amount:700000}],subtotal:700000,discount:70000,total,validUntil:input.date}});
  const originalQuote = (await f.api('quotes')).items.find(q => q.quote_no === original.quote_no);
  const currentCatalog = change(await readFoodPricing(f.env,'catering'), 'ice.kg10', 50000);
  await saveFoodPricing(f.env,'catering',currentCatalog);

  const ui = quoteUi(), {ctx} = ui;
  ctx.go=()=>{};
  for (const file of ['data/catering','catering-calc']) vm.runInContext(source('assets/js/'+file+'.js'),ctx);
  ctx.CC=ctx.window.MEGASPOT_CATERING_CALC;
  ctx.CD=ctx.CC.data;
  const admin = source('assets/js/pages/admin.js');
  for (const [from,to] of [['  function ctCustText(', '  function ctMenuText('], ['  function ctMatchesSaved(', '  /* ---- 예약·문의 불러오기']]) {
    vm.runInContext(admin.slice(admin.indexOf(from),admin.indexOf(to)),ctx);
  }
  ctx.loadSavedQuote(originalQuote,'');
  ctx.CT = {...selection, standaloneQuote:ctx.Q, savedCatering:originalQuote.data.extras[0].catering, date:input.date, time:'18:30'};
  ctx.CR = ctx.CC.quote(ctx.CT);

  const stored = ui.documents();
  assert.equal(stored.total,total);
  for (const output of [stored.text,stored.html,ctx.ctCustText()]) {
    assert.match(output,/1세트당 40,000원 × 1세트/);
    assert.match(output,/부가세 4,000원/);
    assert.doesNotMatch(output,/1세트당 50,000원 × 1세트/);
    for (const [line,vat] of [
      ['1세트당 60,000원 × 2세트','12,000원'],
      ['1봉당 20,000원 × 3봉','6,000원'],
      ['1개당 15,000원 × 4개','6,000원'],
    ]) {
      assert(output.includes(line));
      assert(output.includes('부가세 '+vat));
    }
    assert.match(output,/부가세 10%/);
  }
  const duplicate = JSON.parse(JSON.stringify(ctx.payload()));
  assert.equal(duplicate.source_quote_no,original.quote_no);
  const copy = await f.api('quotes','POST',duplicate);
  assert.notEqual(copy.quote_no,original.quote_no);
  const quotes = (await f.api('quotes')).items;
  assert.deepEqual(quotes.find(q => q.quote_no === original.quote_no),originalQuote);
  assert.equal(quotes.find(q => q.quote_no === copy.quote_no).data.extras[0].catering.lines.find(line => line.key === 'ice').unitPrice,40000);

  ctx.CT = {...selection, date:input.date, time:'18:30'};
  const freshGuide = ctx.ctCustText();
  assert.match(freshGuide,/1세트당 50,000원 × 1세트/);
  assert.match(freshGuide,/1세트당 60,000원 × 2세트 = 120,000원 \(부가세 12,000원\)/);
  assert.match(freshGuide,/1봉당 20,000원 × 3봉 = 60,000원 \(부가세 6,000원\)/);
  assert.match(freshGuide,/1개당 15,000원 × 4개 = 60,000원 \(부가세 6,000원\)/);
  assert.equal(ctx.ctQuoteRow().amount,oldCatering.total+11000);

  const revisions = [
    {selection:{ice:'kg20'}, delta:35000, lines:[
      ['식용 얼음 20kg', '1세트당 75,000원 × 1세트', '75,000원', '7,500원'],
    ]},
    {selection:{bbq_extras:{vegetables:3,sausage:2,pineapple:5}}, delta:65000, lines:[
      ['식용 얼음 10kg', '1세트당 50,000원 × 1세트', '50,000원', '5,000원'],
      ['통돼지 바베큐용 야채', '1세트당 60,000원 × 3세트', '180,000원', '18,000원'],
      ['소세지 1kg', '1봉당 20,000원 × 2봉', '40,000원', '4,000원'],
      ['파인애플 1개', '1개당 15,000원 × 5개', '75,000원', '7,500원'],
    ]},
  ];
  for (const revision of revisions) {
    ctx.loadSavedQuote(originalQuote,'');
    ctx.CT = {...selection, ...revision.selection, standaloneQuote:ctx.Q, savedCatering:originalQuote.data.extras[0].catering,
      date:ctx.Q.date, customer:ctx.Q.customer, space:ctx.Q.space, time:'18:30'};
    ctx.CR = ctx.CC.quote(ctx.CT);
    const calculatorGuide = ctx.ctCustText();
    ctx.ctToQuote();
    const draft = ui.documents();
    assert.equal(draft.total,total+revision.delta*1.1);
    const revised = await f.api('quotes','POST',JSON.parse(JSON.stringify(ctx.payload())));
    assert.notEqual(revised.quote_no,original.quote_no);
    const recent = (await f.api('quotes')).items;
    assert.deepEqual(recent.find(q => q.quote_no === original.quote_no),originalQuote);
    const reopened = recent.find(q => q.quote_no === revised.quote_no);
    const saved = reopened.data.extras[0].catering;
    assert.equal(saved.supply,oldCatering.supply+revision.delta);
    assert.equal(saved.vat,oldCatering.vat+revision.delta/10);
    ctx.loadSavedQuote(reopened,'');
    const documents = ui.documents();
    assert.equal(documents.total,draft.total);
    for (const [name,quantity,net,vat] of revision.lines) {
      for (const guide of [calculatorGuide,documents.text]) {
        const line = guide.split('\n').find(line => line.includes(name));
        assert(line?.includes(quantity+' = '+net+' (부가세 '+vat+')'),line);
      }
      const printed = documents.html.split('</tr>').find(line => line.includes(name) && line.includes(quantity));
      assert(printed?.includes('부가세 '+vat));
      assert(printed?.endsWith('>'+net+'</td>'));
    }
  }
});
