import test from 'node:test';
import assert from 'node:assert/strict';
import {DAY, fixture, quoteInput, saveQuote} from './helpers/admin-fixture.mjs';
import {readFoodPricing, saveFoodPricing} from '../functions/api/_food_pricing.js';
import F from '../assets/js/food-services.js';

const iceLine = value => value.lines.find(line => line.key === 'ice');

async function changeIceRates(env, rates) {
  const catalog = await readFoodPricing(env, 'catering');
  const result = await saveFoodPricing(env, 'catering', {...catalog,
    rows: catalog.rows.map(row => rates[row.id] === undefined ? row : {...row, sale_price: rates[row.id]}),
  });
  assert.equal(result.conflict, undefined);
}

const oldRates = {'ice.kg5':25000, 'ice.kg10':40000, 'ice.kg20':60000};
const newRates = {'ice.kg5':31250, 'ice.kg10':50000, 'ice.kg20':75000};

test('saving an existing inquiry buffet preserves its saved price until the selection changes', async t => {
  const f = fixture({booking:true});
  t.after(() => f.db.close());
  await changeIceRates(f.env, oldRates);
  const config = {course:'classic', people:60, ice:'kg10'};
  const orderBody = {inquiry_ref:'MS-TEST', config, meal_time:'18:30'};
  const bookingAmount = async () => (await f.api('reservations?from='+DAY+'&to='+DAY))
    .items.find(row => row.code === 'BK-TEST').amount;
  const original = (await f.api('catering/orders', 'POST', orderBody)).item;
  const origInquiry = (await f.api('inquiries/MS-TEST')).item;
  const input = F.syncQuote(quoteInput(), origInquiry.data, true);
  const saved = await saveQuote(f.api, {total:630000 + original.total, input, extras:input.extras});
  const originalQuote = (await f.api('inquiries/MS-TEST')).quotes.find(row => row.quote_no === saved.quote_no);
  assert.equal(iceLine(original).unitPrice, 40000);

  await changeIceRates(f.env, newRates);
  const before = await f.api('inquiries/MS-TEST');
  const reopened = (await f.api('catering/orders', 'POST', {...orderBody,
    reception_revision:before.item.data.reception_revision,
  })).item;
  assert.equal(reopened.ref, original.ref);
  assert.equal(reopened.total, original.total);
  assert.deepEqual(iceLine(reopened), iceLine(original));
  assert.equal((await f.api('inquiries/MS-TEST')).quotes.length, before.quotes.length);

  await f.api('inquiries/MS-TEST', 'PATCH', {catering:{...config, meal_time:'18:30', note:'수정한 요청 사항'}});
  const updated = await f.api('inquiries/MS-TEST');
  assert.equal(updated.item.data.catering.note, '수정한 요청 사항');
  assert.equal(updated.item.data.catering.total, original.total);
  assert.equal(updated.item.effective_amount, 630000 + original.total);
  assert.equal(await bookingAmount(), 630000 + original.total);
  assert.deepEqual(updated.quotes.find(row => row.quote_no === saved.quote_no), originalQuote);

  const repriced = (await f.api('catering/orders', 'POST', {...orderBody, config:{...config, ice:'kg20'},
    reception_revision:updated.item.data.reception_revision,
  })).item;
  assert.equal(iceLine(repriced).unitPrice, 75000);
  assert.equal(repriced.total - original.total, 38500);
  const after = await f.api('inquiries/MS-TEST');
  assert.equal(await bookingAmount(), 630000 + repriced.total);
  assert.deepEqual(after.quotes.find(row => row.quote_no === saved.quote_no), originalQuote);
});

test('a saved standalone buffet revision keeps historical ice prices and a new quote uses active rates', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  await changeIceRates(f.env, oldRates);
  const selection = {ice:'kg10', fee:0};
  function saveStandalone(catering, source_quote_no, expected = 200) {
    const total = catering.total;
    const extras = [{kind:'catering', catering, amount:total}];
    return f.api('quotes', 'POST', {customer:'검증 고객', event_date:DAY, total, source_quote_no,
      data:{input:{foodOnly:true, extras}, extras, total, validUntil:DAY},
    }, expected);
  }
  const old = await saveStandalone({...selection, total:44000});
  const orig = (await f.api('quotes')).items.find(row => row.quote_no === old.quote_no);
  const savedSelection = orig.data.extras[0].catering;
  assert.equal(iceLine(savedSelection).unitPrice, 40000);

  await changeIceRates(f.env, newRates);
  const revised = await saveStandalone({...savedSelection, meal_time:'18:30', note:'음식 배치 변경'}, old.quote_no);
  const newQuote = await saveStandalone({...selection, total:55000});
  await saveStandalone(savedSelection, undefined, 400);

  const quotes = (await f.api('quotes')).items;
  assert.deepEqual(quotes.find(row => row.quote_no === old.quote_no), orig);
  const revision = quotes.find(row => row.quote_no === revised.quote_no).data.extras[0].catering;
  assert.deepEqual(iceLine(revision), iceLine(savedSelection));
  assert.equal(revision.total, 44000);
  assert.equal(revision.meal_time, '18:30');
  assert.equal(revision.note, '음식 배치 변경');
  const newSelection = quotes.find(row => row.quote_no === newQuote.quote_no).data.extras[0].catering;
  assert.equal(iceLine(newSelection).unitPrice, 50000);
  assert.equal(newSelection.total, 55000);

  f.db.prepare("UPDATE quotes SET data=json_remove(data,'$.extras[0].catering.lines','$.input.extras[0].catering.lines') WHERE quote_no=?")
    .run(revised.quote_no);
  const legacy = (await f.api('quotes')).items.find(row => row.quote_no === revised.quote_no);
  const legacyRevision = await saveStandalone({...legacy.data.extras[0].catering, note:'배치 재확인'}, legacy.quote_no);
  const aggregate = (await f.api('quotes')).items.find(row => row.quote_no === legacyRevision.quote_no).data.extras[0].catering;
  assert.equal(aggregate.total, 44000);
  assert.equal(aggregate.lines, undefined);
});
