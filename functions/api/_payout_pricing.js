import { CATERING } from './_catalog.js';
import { cateringQuote } from './_catering.js';
import { cocktailPricing, readCocktailPricing } from './_cocktail_pricing.js';
import { readFoodPricing } from './_food_pricing.js';
import RECEPTION from '../../assets/js/data/reception-quote.js';

const money = value => Number.isSafeInteger(value) && value >= 0 && value <= 1000000000;
const positive = value => money(value) && value > 0;

export async function payoutPrices(env, kinds) {
  const entries = await Promise.all([...new Set(kinds)].map(async kind => {
    try {
      if (kind === 'cocktail') {
        return [kind, new Map(cocktailPricing(await readCocktailPricing(env)).map(row => [row.cups, row.vendor_supply]))];
      }
      const { rows } = await readFoodPricing(env, kind);
      return [kind, new Map(rows.map(row => [row.id, row.vendor_supply]))];
    } catch {
      // A missing or invalid vendor price table must not block the work list or existing agreements.
      return [kind, null];
    }
  }));
  return Object.fromEntries(entries);
}

function buffetSupply(saved, prices) {
  const course = CATERING.courses.find(row => row.id === saved.course);
  if ((saved.course && !course) || (saved.bbq && !CATERING.bbq.rows.some(row => row.id === saved.bbq))
      || (saved.ice && !CATERING.ice.rows.some(row => row.id === saved.ice))
      || !money(saved.fee)) return null;
  const {beer=0,soju=0,canned_beer: cannedBeer=0} = saved;
  if (![beer??0,soju??0,cannedBeer??0].every(money) || beer>20 || soju>999 || cannedBeer>999) return null;
  const people = saved.people ?? saved.bill_people;
  if (course && (!positive(people) || people > 999 || (course.max && people > course.max))) return null;
  const quote = cateringQuote({ ...saved, people }, saved.fee);
  if (!quote?.lines?.length) return null;
  const billed = saved.bill_people ?? quote.bill_people;
  if (course && (!positive(billed) || billed > 999 || billed < people)) return null;
  const tier = course?.tiers?.find(row => row.people === (saved.tier_people ?? quote.tier_people ?? quote.bill_people));
  let total = 0;
  for (const line of quote.lines) {
    let key = line.key, count = 1;
    if (key === 'course') {
      if (course.tiers && !tier) return null;
      key = 'course.' + course.id + (tier ? '.' + tier.people : '');
      count = tier ? billed / tier.people : billed;
    } else if (key === 'bbq') key = 'bbq.' + quote.bbq;
    else if (key === 'ice') key = 'ice.' + quote.ice;
    else if (key === 'beer' || key === 'soju') count = quote[key];
    else if (key === 'canned_beer') { key = 'cannedBeer'; count = quote.canned_beer; }
    else if (key.startsWith('bbqExtra.')) {
      count = quote.bbq_extras?.[key.slice('bbqExtra.'.length)];
      if (!positive(count)) return null;
    }
    const supply = prices.get(key);
    if (!money(supply)) return null;
    total += Math.round(supply * count);
  }
  return total;
}

function receptionSupply(saved, prices) {
  const { course, people, format } = saved;
  if (typeof course !== 'string' || !positive(people) || typeof format !== 'string') return null;
  const unit = prices.get('course.' + course);
  if (!money(unit)) return null;
  const isCurrent = course.startsWith('cf-');
  const catalog = isCurrent ? RECEPTION.activeCatalog : RECEPTION;
  if (!Object.hasOwn(catalog.feesByFormat, format)) return null;
  const bands = catalog.feesByFormat[format];
  const band = isCurrent && format !== 'table' ? bands[0] : bands.find(row => people <= row.upto);
  const key = 'fee.' + (isCurrent ? 'cf-' : '') + format + '.';
  if (band) {
    const fee = prices.get(key + band.upto);
    return money(fee) ? unit * people + fee : null;
  }
  if (isCurrent && format === 'table' && catalog.tableFeeIncrement) {
    const last = bands.at(-1), base = prices.get(key + last.upto), step = prices.get(key + 'step50');
    if (money(base) && money(step)) {
      return unit * people + base + Math.ceil((people - last.upto) / catalog.tableFeeIncrement.people) * step;
    }
  }
  return null;
}

export function suggestedPayout(kind, saved, prices) {
  const rates = prices[kind];
  if (!rates || saved.requires_consultation || saved.removed) return null;
  const supply = kind === 'catering' ? buffetSupply(saved, rates)
    : kind === 'reception' ? receptionSupply(saved, rates)
    : rates.get(saved.cups);
  if (!money(supply)) return null;
  const total = supply + Math.round(supply / 10);
  return money(total) ? total : null;
}
