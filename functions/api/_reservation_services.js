// Admin lists show serving counts separately from venue attendance. Food-only calendars also show the course.
export const SERVICE_DATA_SQL = "json_object('catering',json_extract(i.data,'$.catering'),'reception',json_extract(i.data,'$.reception'),'cocktail',json_extract(i.data,'$.cocktail'))";
export function reservationServices(raw, buffetOrder, foodOnly = false) {
  let data;
  try { data = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { data = null; }
  data = data || {};
  return ['catering', 'reception', 'cocktail'].flatMap(kind => {
    const value = kind === 'catering' && buffetOrder && !foodOnly ? buffetOrder : data[kind];
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.removed || !Object.keys(value).length) return [];
    const status = ['confirmed', 'cancelled'].includes(value.status) ? value.status : 'pending';
    const course = value.courseName || value.course_name || '';
    const people = Number(value.people);
    const mealTime = data[kind]?.meal_time ?? value.meal_time;
    const time = typeof mealTime === 'string' && mealTime ? {meal_time:mealTime} : {};
    return [{kind, status, ...time, ...(foodOnly ? {course,people:people || null} : (kind !== 'cocktail' && people > 0 ? {people} : {}))}];
  });
}
