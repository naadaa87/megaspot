/* The event uses the existing /univ/ form and referral tags.
   No quote, reservation or contact data is submitted here. */
(function () {
  'use strict';
  const key = 'ms_univ_selection_v1';
  const byId = id => document.getElementById(id);
  const form = byId('un-form');
  const halls = ['megaspot-gundae', 'megaspot-gundae-2'];
  if (!form) {
    document.addEventListener('click', event => {
      const link = event.target.closest('a[href^="/univ/?ref=ms-"]');
      if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const day = byId('df-date') || document.querySelector('[data-price="estimator"] input[type="date"]');
      const count = byId('df-people') || document.querySelector('[data-price="estimator"] input[id$="-people"]');
      const selected = document.querySelector('#space-switch [data-space][aria-selected="true"]');
      const space = selected ? selected.dataset.space : location.pathname.split('/')[2];
      const choice = {
        ref: new URL(link.href).searchParams.get('ref'), time: Date.now(),
        date: day && day.validity.valid ? day.value : '',
        people: count && count.validity.valid ? count.value : '',
        space: halls.includes(space) ? space : ''
      };
      try { sessionStorage.setItem(key, JSON.stringify(choice)); } catch (_) { /* Optional */ }
    });
    return;
  }
  const date = byId('un-date'), people = byId('un-people'), venue = byId('un-space');
  if (!date || !people || !venue) return;
  const url = new URLSearchParams(location.search);
  try {
    const choice = JSON.parse(sessionStorage.getItem(key) || 'null');
    sessionStorage.removeItem(key);
    if (choice && choice.ref && choice.ref === url.get('ref') && Date.now() - choice.time < 120000) {
      if (!date.value && /^\d{4}-\d{2}-\d{2}$/.test(choice.date) && choice.date >= new Date(Date.now()+32400000).toISOString().slice(0,10)) date.value = choice.date;
      if (!people.value && /^\d{1,3}$/.test(choice.people) && +choice.people > 0 && +choice.people <= 500) people.value = choice.people;
      if (!venue.value && !url.has('space') && halls.includes(choice.space)) venue.value = choice.space;
    }
  } catch (_) { /* Direct visits and private browsing still work. */ }
  const tip = document.createElement('p');
  tip.className = 'ms-discount-tip';
  tip.id = 'ms-benefit-day';
  tip.setAttribute('aria-live', 'polite');
  date.closest('.field-row').after(tip);
  date.setAttribute('aria-describedby', tip.id);
  function showRate() {
    const stamp = date.valueAsNumber;
    tip.hidden = !Number.isFinite(stamp) || !date.validity.valid;
    if (tip.hidden) { tip.textContent = ''; return; }
    const day = new Date(stamp).getUTCDay();
    const max = day >= 1 && day <= 4 ? 40 : 20;
    tip.textContent = '일월화수목금토'[day] + '요일 행사 · 학기 중 대학(원)생 단체 최대 ' + max +
      '% 할인. 실제 할인율은 날짜와 이용 시간, 인원에 따라 상담 후 확정됩니다.';
  }
  date.addEventListener('input', showRate);
  date.addEventListener('change', showRate);
  window.addEventListener('pageshow', showRate);
  showRate();
}());
