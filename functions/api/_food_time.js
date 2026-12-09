import Time from '../../assets/js/food-time.js';
import F from '../../assets/js/food-services.js';

export const FOOD_TIME_ERROR = '식음료 제공 시간은 30분 단위로 선택해 주세요.';

export function foodTimeFields(value, previous, original) {
  const time = value?.meal_time;
  if (time === undefined) {
    const saved = previous?.meal_time ?? original?.meal_time;
    return typeof saved === 'string' ? {meal_time: saved} : {};
  }
  if (time !== '' && !Time.valid(time) &&
      !(typeof time === 'string' && (time === previous?.meal_time || time === original?.meal_time))) return null;
  return {meal_time: time};
}

// Compare the editable composition, ignoring price fields populated by the current rate table.
export function preserveTimeOnlyPrice(kind, value, previous) {
  if (!previous || !value || previous.removed || value.meal_time === undefined ||
      (previous.meal_time || '') === value.meal_time) return value;
  const fields = {
    catering:['course','people','bbq','bbq_extras','beer','soju','ice','fee'],
    reception:['course','people','format','unit_price','menu_ids','request_note','budget_per_person'],
    cocktail:['cups','menus','nonalcohol'],
  };
  const comparable = (entry, key) => {
    if (key === 'bbq_extras') return JSON.stringify(F.bbqExtras(entry));
    if (key === 'status') return entry.status || 'pending';
    if (key === 'budget_per_person' && /^cf-budget-/.test(entry.course || '')) return '';
    if (key === 'nonalcohol') return String(!!entry.nonalcohol);
    if (key === 'soju' || key === 'beer') return String(Number(entry[key]) || 0);
    return String(entry[key] ?? '');
  };
  if (!fields[kind].concat('status','note').every(key => comparable(value,key) === comparable(previous,key))) return value;
  return {...previous, meal_time:value.meal_time};
}
