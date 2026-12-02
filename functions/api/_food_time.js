import Time from '../../assets/js/food-time.js';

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
