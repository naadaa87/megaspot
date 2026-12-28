/* Compare confirmed occupancy and estimated room fees for the same conditions. */
(function () {
  const M = window.MEGASPOT;
  const price = window.MEGASPOT_PRICE;
  const form = document.getElementById('df-form');
  const result = document.getElementById('df-result');
  if (!M || !form || !result) return;

  const dateField = document.getElementById('df-date');
  const startField = document.getElementById('df-start');
  const endField = document.getElementById('df-end');
  const peopleField = document.getElementById('df-people');
  const venues = [
    { id: 'megaspot-gundae', name: '건대 1호', size: '190평' },
    { id: 'megaspot-gundae-2', name: '건대 2호', size: '400평' }
  ];
  const firstHour = 5;
  const closingHour = 31;
  let requestId = 0;

  function setDateBounds() {
    const koreaClock = Date.now() + 9 * 36e5;
    dateField.min = new Date(koreaClock).toISOString().slice(0, 10);
    // The calendar checks through two days after the selected date.
    dateField.max = new Date(koreaClock + 398 * 864e5).toISOString().slice(0, 10);
  }

  function timeLabel(hour) {
    return (hour >= 24 ? '다음 날 ' : '') + String(hour % 24).padStart(2, '0') + ':00';
  }

  function fillEnds() {
    const previous = endField.value;
    const earliest = Number(startField.value || firstHour) + 1;
    endField.replaceChildren(new Option('종료 시간 선택', ''));
    for (let hour = earliest; hour <= closingHour; hour++) {
      endField.add(new Option(timeLabel(hour), hour));
    }
    // Keep the chosen end time unless the new start time has passed it.
    endField.value = Number(previous) >= earliest ? previous : '';
  }

  startField.replaceChildren(new Option('시작 시간 선택', ''));
  for (let hour = firstHour; hour < closingHour; hour++) {
    startField.add(new Option(timeLabel(hour), hour));
  }
  setDateBounds();
  fillEnds();
  startField.addEventListener('change', fillEnds);

  function clearResult() {
    requestId++;
    result.replaceChildren();
  }

  form.addEventListener('input', clearResult);
  form.addEventListener('change', clearResult);

  async function checkVenue(venue, choice, people) {
    const contact = { href: '#help', label: '예약 상담 안내' };
    const schedule = { space: venue.id, ...choice };
    const query = new URLSearchParams({ ...schedule, people });
    const action = { href: '/inquiry/?' + query + '#reserve', label: '이 조건으로 견적 보기', primary: true };
    let max, quote;
    try {
      const engine = price.forSpace(venue.id);
      const data = engine.data();
      max = data.people.max;
      if (choice.start < data.openFrom || choice.end > data.openTo || choice.end - choice.start < data.minHours) {
        return { venue, max, kind: 'no', label: '이용 시간 확인', detail: '운영 시간에 맞춰 시작 시간과 종료 시간을 다시 선택해 주세요.' };
      }
      quote = engine.quote({ ...choice, people });
      if (!quote || !Number.isSafeInteger(quote.total)) throw new Error('Quote unavailable');
    } catch {
      return { venue, max, kind: 'ask', label: '금액 확인 필요', detail: '예상 금액을 계산하지 못했습니다. 다시 확인하거나 운영팀에 문의해 주세요.', action: contact };
    }

    if (people > max) {
      return { venue, max, quote, kind: 'over', label: '이용 상담 필요',
        detail: '입력하신 인원으로 요금을 계산했습니다. 공간 이용 가능 여부는 상담에서 확인합니다.', action };
    }
    let status;
    try {
      status = await M.reservations.checkRange(schedule, true);
    } catch {
      return { venue, max, quote, kind: 'ask', label: '예약 현황 확인 필요', detail: '예약 현황을 불러오지 못했습니다. 다시 확인하거나 운영팀에 문의해 주세요.', action: contact };
    }
    if (status.invalid || status.closed) {
      return { venue, max, kind: 'no', label: '선택한 일정으로 신청 불가', detail: '이용일과 시간을 다시 선택해 주세요.' };
    }
    if (status.conflict) {
      return { venue, max, kind: 'no', label: '확정 예약과 겹침', detail: '다른 시간이나 호점을 확인해 주세요.' };
    }
    if (status.unknown) {
      return { venue, max, quote, kind: 'ask', label: '예약 시간 확인 필요', detail: '확정 예약이 있어 운영팀의 시간 확인이 필요합니다.', action: contact };
    }
    return { venue, max, quote, kind: 'ok', label: '겹치는 확정 예약 없음', detail: '최종 이용 가능 여부는 상담 시 확인합니다.', action };
  }

  function renderVenue(row) {
    const esc = M.esc;
    const size = row.venue.size + (row.max ? ' · 최대 ' + row.max + '명' : '');
    const quote = row.quote;
    const amount = quote ? '<p class="df-price"><span class="df-price-k">예상 금액</span>' + esc(price.won(quote.total))
      + (quote.pkg ? ' <small>' + esc(quote.pkg.label) + ' 적용</small>' : '') + '</p>' : '';
    const deposit = quote && quote.deposit ? ' 보증금 ' + esc(price.man(quote.deposit)) + '은 별도입니다.' : '';
    const action = row.action ? '<div class="df-acts"><a class="btn ' + (row.action.primary ? 'btn-primary' : 'btn-light') + '" href="' + esc(row.action.href) + '">' + esc(row.action.label) + '</a></div>' : '';
    return '<article class="df-row df-' + row.kind + '"><div class="df-row-h"><b>' + esc(row.venue.name) + '</b><small>' + esc(size)
      + '</small><em>' + esc(row.label) + '</em></div>' + amount + '<p class="small muted">' + esc(row.detail) + deposit + '</p>' + action + '</article>';
  }

  // Same card as renderVenue, with bars where the pending values will appear.
  function renderLoading(venue) {
    return '<div class="df-row df-loading"><div class="df-row-h"><b>' + M.esc(venue.name) + '</b><small>' + M.esc(venue.size)
      + '</small><span class="df-sk df-sk-state"></span></div><span class="df-sk df-sk-price"></span><span class="df-sk df-sk-text"></span>'
      + '<div class="df-acts"><span class="df-sk df-sk-btn"></span></div></div>';
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    setDateBounds();
    if (!form.reportValidity()) return;

    const date = dateField.value;
    const start = Number(startField.value);
    const end = Number(endField.value);
    const people = peopleField.valueAsNumber;
    if (!Number.isSafeInteger(people) || people < 1) {
      result.innerHTML = '<p class="small" role="alert">참석 인원을 1명 이상의 정수로 입력해 주세요.</p>';
      peopleField.focus();
      return;
    }
    const id = ++requestId;
    const timing = (price ? price.kdateY(date) : date) + ' · ' + timeLabel(start) + '–' + timeLabel(end) + ' (' + (end - start) + '시간) · ' + people + '명';
    const summary = '<p class="small df-summary"><strong>' + M.esc(timing) + '</strong></p>';
    result.innerHTML = summary + '<p class="sr-only">예약 현황과 예상 금액을 확인하는 중입니다…</p>'
      + '<div class="df-rows" aria-hidden="true">' + venues.map(renderLoading).join('') + '</div>';

    const rows = await Promise.all(venues.map(venue => checkVenue(venue, { date, start, end }, people)));
    if (id !== requestId) return;
    result.innerHTML = summary
      + '<div class="df-rows">' + rows.map(renderVenue).join('') + '</div>'
      + (rows.some(row => row.quote) ? '<p class="small muted mt-1">예상 금액에는 공간료와 추가 인원 요금이 포함됩니다. 식음료와 옵션은 견적 화면에서 더할 수 있습니다.</p>' : '');
  });
})();
