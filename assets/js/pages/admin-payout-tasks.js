/* Administrator work list for supplier transfers and the existing deposit refund flow. */
(function () {
  'use strict';
  const X = window.MEGASPOT_ADMIN, M = window.MEGASPOT;
  if (!X || !M) return;

  const esc = M.esc;
  const labels = { reception: '케이터링', catering: '출장뷔페', cocktail: '칵테일', refund: '보증금 환급' };
  const statuses = { overdue: '기한 초과', today: '오늘 처리', review: '확인 필요', payable: '지급 가능', upcoming: '예정', completed: '완료' };
  const phaseNames = { advance: '예약금', balance: '잔금', full: '업체 대금' };
  const money = value => value == null ? '확인 필요' : Number(value).toLocaleString('ko-KR') + '원';
  const day = value => value || '미정';
  const spaceName = id => id === 'food-only' ? '식음료 단독' : X.spaceName(id);

  const view = document.createElement('section');
  view.id = 'view-payout-tasks';
  view.className = 'adm-view';
  view.hidden = true;
  view.innerHTML = `
    <header class="adm-head"><div><h1>지급·환급 할 일</h1><p class="small muted">업체에 보낸 대금을 기록하고, 고객 보증금의 환급 상태를 확인합니다.</p></div>
      <button type="button" class="btn btn-light btn-sm" id="payout-reload">새로고침</button></header>
    <details class="adm-card payout-account-settings">
      <summary>업체 입금처 관리</summary>
      <div class="payout-account-forms"></div>
      <p class="small muted payout-settings-message" role="status"></p>
    </details>
    <div class="payout-counts" aria-label="처리 상태별 건수"></div>
    <form class="adm-card payout-filters">
      <label>구분<select class="select" name="kind"><option value="">전체</option>${Object.entries(labels).map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>
      <label>공간<select class="select" name="space"><option value="">전체</option><option value="megaspot-gundae">건대 1호</option><option value="megaspot-gundae-2">건대 2호</option><option value="food-only">식음료 단독</option></select></label>
      <label>행사일 범위 시작<input class="input" type="date" name="from"></label>
      <label>행사일 범위 끝<input class="input" type="date" name="to"></label>
      <label>검색<input class="input" type="search" name="q" placeholder="예약자·업체·예약번호"></label>
      <button class="btn btn-primary btn-sm" type="submit">조회</button>
    </form>
    <div class="payout-list-head"><label>상태 <select name="status" class="select"><option value="open">미완료 전체</option><option value="all">완료 포함 전체</option>
      ${Object.entries(statuses).map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>
      <button class="btn btn-light btn-sm" type="button" id="payout-clear-booking" hidden></button>
    </div>
    <p class="small muted" id="payout-result" role="status"></p>
    <div class="payout-service-totals" aria-label="조회 결과 서비스 총액" hidden></div>
    <div class="payout-list"></div>
    <nav class="payout-pages" aria-label="지급·환급 목록 페이지"></nav>`;
  document.querySelector('.adm-main').appendChild(view);

  const modal = document.createElement('dialog');
  modal.className = 'rf-modal payout-modal adm-pop adm-pop-drawer';
  modal.setAttribute('aria-labelledby', 'payout-title');
  modal.innerHTML = '<div class="rf-modal-head"><h2 id="payout-title">업체 지급 기록</h2><button class="btn btn-light btn-sm" type="button" id="payout-close">닫기</button></div>'
    + '<div class="rf-detail"><div id="payout-detail"></div><p id="payout-message" class="payout-message" role="status"></p></div>';
  document.body.appendChild(modal);

  const $ = selector => view.querySelector(selector);
  const $m = selector => modal.querySelector(selector);
  const form = $('.payout-filters'), status = $('[name="status"]');
  const accountsPanel = $('.payout-account-settings'), accountsMessage = $('.payout-settings-message');
  let accountsVersion = '';
  let page = 1, booking = '', request = 0, detailRequest = 0, record = null, busy = false, retry = null;

  function countButtons(counts, dashboard = false) {
    return ['overdue', 'today', 'review', 'payable'].map(key =>
      `<button type="button" class="payout-count" data-payout-filter="${key}" ${dashboard ? 'data-payout-home' : ''}
        data-lane="${key}"><span>${statuses[key]}</span><strong>${esc(counts[key])}건</strong></button>`).join('');
  }

  function timing(stage) {
    const dates = [];
    if (stage.eligible) dates.push('지급 가능 ' + day(stage.eligible));
    if (stage.due) dates.push('마감 ' + day(stage.due));
    return dates.join(' · ');
  }

  function stagesHtml(item, today) {
    return item.stages.map(stage => {
      const elapsed = stage.eligible && !stage.due && stage.remaining && stage.eligible < today
        ? Math.round((Date.parse(today) - Date.parse(stage.eligible)) / 86400000) : 0;
      const subtitle = timing(stage);
      return `<div class="payout-stage"><b>${esc(stage.label)}</b>
        <span>지급 ${money(stage.paid)} · 남은 금액 ${money(stage.request_amount ?? stage.remaining)}</span>
        ${subtitle ? `<small>${esc(subtitle)}${elapsed ? ` · ${elapsed}일 경과` : ''}</small>` : ''}</div>`;
    }).join('');
  }

  const metric = (label, value) => `<span>${label} <b>${money(value)}</b></span>`;

  function serviceTotals(totals) {
    const entries = Object.entries(totals || {});
    if (!entries.length) return '';
    const combined = entries.reduce((sum, [, row]) => ({
      amount: sum.amount + row.amount, priced: sum.priced + row.priced, missing: sum.missing + row.missing,
    }), { amount: 0, priced: 0, missing: 0 });
    const value = row => money(row.priced ? row.amount : null)
      + (row.missing ? ` <small>금액 미확인 ${row.missing}건</small>` : '');
    return `<div><strong>조회 결과 서비스 총액 합계</strong> <b>${value(combined)}</b></div>`
      + entries.map(([kind, row]) => `<span>${esc(labels[kind])} <b>${value(row)}</b></span>`).join('');
  }

  function payoutMetrics(item, detail = false) {
    const estimated = item.amount == null && item.suggested_amount != null;
    const remaining = item.needs_recheck ? null : estimated ? Math.max(0, item.suggested_amount - item.paid) : item.remaining;
    return metric('서비스 총액', item.customer_total)
      + metric(estimated ? '업체 지급 예상액' : detail ? '업체 합의액' : '업체 지급액', item.amount ?? item.suggested_amount)
      + metric('지급 기록', item.paid)
      + (detail || remaining != null ? metric(estimated ? '남은 지급 예상액' : '남은 지급액', remaining) : '');
  }

  function row(item, today) {
    const isRefund = item.kind === 'refund';
    const meta = [day(item.event_date), spaceName(item.space), item.booking || item.inquiry || ''].filter(Boolean).join(' · ');
    const amount = isRefund ? metric('환급액', item.amount) : payoutMetrics(item);
    const shortStatus = item.status_label || statuses[item.lane];
    const urgentBalance = item.kind === 'reception' && item.can_record && item.status_label && ['today', 'overdue'].includes(item.lane);
    return `<article class="adm-card payout-row">
      <div class="payout-row-head"><div><small>${esc(labels[item.kind])}${item.vendor ? ' · ' + esc(item.vendor) : ''}</small>
        <h2>${esc(item.name || '예약자 이름 미등록')}</h2><p class="small muted">${esc(meta)}</p></div>
        <div class="payout-row-status"><span class="payout-state" data-lane="${item.lane}">${esc(shortStatus)}</span>
        ${urgentBalance ? `<small>잔금 ${statuses[item.lane]}</small>` : ''}</div></div>
      <div class="payout-amounts">${amount}
        ${item.due ? `<span>환급 예정 <b>${esc(day(item.due))}</b></span>` : ''}
        ${item.completed_on ? `<span>완료 기록 <b>${esc(item.completed_on)}</b></span>` : ''}
      </div>
      ${item.reason ? `<p class="payout-reason">${esc(item.reason)}</p>` : ''}
      ${item.stages.length ? `<div class="payout-stages">${stagesHtml(item, today)}</div>` : ''}
      <div class="payout-actions">${isRefund
        ? `<button type="button" class="btn btn-light btn-sm" data-refund-code="${esc(item.booking)}">환급 상세 열기</button>`
        : `<button type="button" class="btn btn-light btn-sm" data-payout-key="${esc(item.key)}">업체 지급 열기</button>`}</div>
    </article>`;
  }

  async function load() {
    const seq = ++request;
    const params = new URLSearchParams(new FormData(form));
    params.set('status', status.value);
    params.set('page', page);
    if (booking) params.set('booking', booking);
    const clear = $('#payout-clear-booking');
    clear.hidden = !booking;
    clear.textContent = booking ? '예약 ' + booking + ' 필터 해제' : '';
    const result = $('#payout-result');
    result.textContent = '지급·환급 할 일을 불러오는 중입니다.';
    $('.payout-list').replaceChildren();
    $('.payout-pages').replaceChildren();
    $('.payout-counts').replaceChildren();
    $('.payout-service-totals').hidden = true;
    try {
      const data = await X.A('/payout-tasks?' + params);
      if (seq !== request) return;
      if (!data.items.length && data.total && page > 1) {
        page = Math.ceil(data.total / data.pageSize);
        return load();
      }
      $('.payout-counts').innerHTML = countButtons(data.counts);
      const totals = $('.payout-service-totals');
      totals.innerHTML = serviceTotals(data.service_totals);
      totals.hidden = !totals.innerHTML;
      $('.payout-list').innerHTML = data.items.map(item => row(item, data.today)).join('');
      result.textContent = data.total ? data.total.toLocaleString('ko-KR') + '건' : '조건에 해당하는 지급·환급 건이 없습니다.';
      $('.payout-pages').innerHTML = (page > 1 ? '<button type="button" class="btn btn-light btn-sm" data-payout-page="-1">이전</button>' : '')
        + (page * data.pageSize < data.total ? '<button type="button" class="btn btn-light btn-sm" data-payout-page="1">다음</button>' : '');
    } catch (error) {
      if (seq === request && !X.guard(error)) result.textContent = error.message || '불러오지 못했습니다. 새로고침해 주세요.';
    }
  }

  const field = (label, name, value, type = 'text', attrs = '') =>
    `<label>${label}<input class="input" type="${type}" name="${name}" value="${esc(value ?? '')}" ${attrs}></label>`;
  const actionButton = name => `<button type="submit" class="btn btn-primary btn-sm">${name}</button>`;
  const confirmed = label => `<label class="chk rf-wide"><input type="checkbox" name="confirmed" required><span>${label}</span></label>`;
  const operatorField = () => field('처리 담당자', 'operator', record?.operator || '', 'text', 'required maxlength="60"');
  const memo = (label, value = '') => `<label class="rf-wide">${label}<textarea class="textarea" name="note" rows="2" maxlength="240">${esc(value)}</textarea></label>`;

  function setup(item) {
    const amount = item.amount ?? item.suggested_amount;
    let estimateNote = '';
    if (item.amount == null) {
      estimateNote = item.suggested_amount == null
        ? '저장된 구성과 공급가표에 지급액 계산에 필요한 정보가 부족합니다. 업체 합의액을 입력해 주세요.'
        : '저장된 서비스 구성과 업체 공급가표로 계산한 부가세 포함 예상액입니다. 업체와 합의한 금액으로 수정할 수 있습니다.';
    } else if (item.needs_recheck && item.suggested_amount != null) {
      estimateNote = '현재 서비스 구성으로 계산한 부가세 포함 예상액은 ' + money(item.suggested_amount) + '입니다.';
    }
    return `<details class="payout-detail-section" ${item.lane === 'review' ? 'open' : ''}>
      <summary>${item.plan ? '업체 지급 조건 수정' : '업체 지급 조건 등록'}</summary>
      <form data-payout-action="configure" class="rf-fields">
        ${field('업체명', 'vendor', item.vendor || item.suggested_vendor, 'text', 'required maxlength="100"')}
        ${field('업체와 합의한 총 지급액 (원)', 'amount', amount, 'number', 'required min="0" max="1000000000" step="1"')}
        ${estimateNote ? `<p class="rf-wide small muted">${esc(estimateNote)}</p>` : ''}
        <p class="rf-wide small payout-draft-remaining">입력 기준 남은 지급액 <output>${money(amount == null ? null : Math.max(0, amount - item.paid))}</output></p>
        ${item.kind === 'reception' ? field('예약금 마감일 (선택)', 'advance_due', item.plan?.advance_due, 'date') : ''}
        ${field(item.kind === 'reception' ? '잔금 마감일 (선택)' : '지급 마감일 (선택)', 'due', item.plan?.due, 'date')}
        ${operatorField()}
        ${memo('정산 메모 · 0원 정산은 사유를 입력하세요', item.plan?.note)}
        ${confirmed('업체와 합의한 금액 및 기존 이체 이력을 확인했습니다.')}
        <div class="rf-wide">${actionButton('지급 조건 저장')}</div>
      </form>
    </details>`;
  }

  function transfer(item, today) {
    const active = item.record_stages || item.stages.filter(stage => stage.remaining > 0);
    if (!item.can_record || !active.length) return '';
    return `<details class="payout-detail-section" open>
      <summary>실제 이체 기록</summary>
      <form data-payout-action="record" class="rf-fields">
        <label>지급 단계<select class="select" name="phase">${active.map(stage =>
          `<option value="${stage.phase}" data-remaining="${stage.remaining}">${esc(stage.label)} · 남은 금액 ${money(stage.remaining)}</option>`).join('')}</select></label>
        ${field('실제 이체 금액 (원)', 'amount', active[0].remaining, 'number', 'required min="1" max="1000000000" step="1"')}
        ${field('실제 지급일', 'paid_on', today, 'date', 'required max="' + esc(today) + '"')}
        ${operatorField()}
        ${memo('이체 메모 · 초과 지급은 사유를 입력하세요')}
        <label class="chk rf-wide payout-overage" hidden><input type="checkbox" name="confirm_excess"><span>업체 합의 총액을 넘긴 실제 이체임을 확인했습니다.</span></label>
        ${confirmed('업체 계좌로 실제 송금된 금액을 확인했습니다.')}
        <div class="rf-wide">${actionButton('이체 내역 저장')}</div>
      </form>
    </details>`;
  }

  function requestStages(item) {
    const pending = item.stages.filter(stage => stage.remaining > 0);
    return (item.record_stages || pending).map(stage => {
      const timing = item.stages.find(part => part.phase === stage.phase);
      return { ...timing, ...stage, label: timing ? phaseNames[stage.phase] : stage.label };
    });
  }

  function requestWhen(stage, today) {
    if (stage.eligible && stage.eligible > today) return stage.eligible + '부터';
    return stage.due >= today ? stage.due + '까지' : '';
  }

  function payoutEvent(item) {
    return [item.event_date, spaceName(item.space), item.booking || item.inquiry].filter(Boolean).join(' · ');
  }

  function balanceDraftLines(item, stage) {
    const advances = item.history.filter(payment => !payment.correction)
      .map(payment => ({ paid_on: payment.paid_on,
        amount: payment.phase === 'advance' ? payment.amount : payment.allocation?.advance }))
      .filter(payment => payment.amount > 0)
      .sort((a, b) => a.paid_on.localeCompare(b.paid_on));
    const totalAdvance = advances.reduce((sum, payment) => sum + payment.amount, 0);
    const advanceDate = advances.length === 1 ? ' (' + advances[0].paid_on + ' 지급)' : '';
    return [
      '업체 총 지급액: ' + money(item.amount),
      '이미 지급한 예약금: ' + money(totalAdvance) + advanceDate,
      ...(advances.length > 1 ? advances.map(payment => '· ' + payment.paid_on + ' 지급 ' + money(payment.amount)) : []),
      ...(stage.paid > 0 ? ['이미 지급한 잔금: ' + money(stage.paid)] : []),
      '이번에 보낼 잔금: ' + money(stage.remaining),
    ];
  }

  function draftText(item, stage, today) {
    const account = item.payout_account;
    const when = requestWhen(stage, today);
    const breakdown = item.kind === 'reception' && stage.phase === 'full'
      ? item.stages.filter(part => part.remaining > 0).map(part => {
        const date = requestWhen(part, today);
        return '· ' + phaseNames[part.phase] + ' ' + money(part.remaining) + (date ? ' (' + date + ')' : '');
      })
      : [];
    const event = payoutEvent(item);
    const amounts = stage.phase === 'balance' ? balanceDraftLines(item, stage)
      : [(account ? '보내실 금액: ' : '남은 지급액: ') + money(stage.remaining), ...breakdown];
    return [
      '대표님, 아래 행사 ' + labels[item.kind] + ' ' + stage.label + (account ? ' 이체 부탁드립니다.' : ' 지급 건 확인 부탁드립니다.'),
      '',
      ...(event ? ['행사: ' + event] : []),
      ...(stage.phase === 'balance' ? ['', ...amounts, ''] : amounts),
      ...(account ? ['입금처: ' + account.bank + ' ' + account.number, '예금주: ' + account.vendor + (account.type ? ' (' + account.type + ')' : '')]
        : ['입금처는 확인되는 대로 별도로 안내드리겠습니다.']),
      ...(when ? [(account ? '이체 요청일: ' : '지급 일정: ') + when] : []),
      ...(account ? ['', '이체하시면 알려주세요. 확인 후 지급 완료로 기록하겠습니다.'] : []),
    ].join('\n');
  }

  function payoutStatusDraft(item) {
    const event = payoutEvent(item), completed = item.lane === 'completed';
    return [
      '대표님, 아래 행사 ' + labels[item.kind] + (completed ? ' 업체 지급을 완료했습니다.' : ' 업체 지급 내역 확인 부탁드립니다.'),
      '',
      ...(event ? ['행사: ' + event] : []),
      '현재까지 지급 기록: ' + money(item.paid),
      completed ? '남은 지급액: 0원' : '남은 지급액과 입금처를 확인한 뒤 이체 요청을 다시 드리겠습니다.',
    ].join('\n');
  }

  function payoutRequest(item, today) {
    if (!['catering', 'reception'].includes(item.kind)) return '';
    const pending = item.can_record ? requestStages(item) : [];
    if (!pending.length && !item.paid) return '';
    const first = pending[0];
    const advance = item.stages.find(stage => stage.phase === 'advance');
    const advancePaid = advance?.paid > 0 && !advance.remaining;
    const note = !first ? (item.lane === 'completed' ? '지급 완료 안내문을 복사할 수 있습니다.' : '지급 조건 확인 후 이체 요청 문구를 만들 수 있습니다. 현재 지급 기록은 안내문으로 복사할 수 있습니다.')
      : !item.payout_account ? '업체명과 일치하는 입금처가 확인되면 계좌 정보가 안내문에 표시됩니다.' : '';
    return `<section class="payout-detail-section payout-request">
      <h3>${first ? '대표님께 이체 요청' : '대표님께 지급 안내'}</h3>
      ${first && advancePaid ? `<p class="small muted">예약금 지급 완료 · 남은 잔금 ${money(first.remaining)}</p>` : ''}
      ${note ? `<p class="small muted">${note}</p>` : ''}
      ${pending.length > 1 ? `<label>요청할 지급 단계<select class="select" data-payout-draft-phase>
        ${pending.map(stage => `<option value="${stage.phase}">${esc(stage.label)} · ${money(stage.remaining)}</option>`).join('')}
      </select></label>` : ''}
      <label>카톡 안내문<textarea class="textarea" rows="9" data-payout-draft readonly>${esc(first ? draftText(item, first, today) : payoutStatusDraft(item))}</textarea></label>
      <button type="button" class="btn btn-primary btn-sm" data-payout-copy>카톡 안내문 복사</button>
    </section>`;
  }

  function accountsForm(data) {
    accountsVersion = data.version;
    $('.payout-account-forms').innerHTML = ['catering', 'reception'].map(kind => {
      const value = data.accounts[kind];
      return `<form class="rf-fields" data-payout-account="${kind}">
        <h3 class="rf-wide">${labels[kind]}</h3>
        ${field('예금주', 'vendor', value?.vendor, 'text', 'required maxlength="100"')}
        ${field('은행', 'bank', value?.bank, 'text', 'required maxlength="40"')}
        ${field('계좌번호', 'number', value?.number, 'text', 'required inputmode="tel" maxlength="24"')}
        ${field('계좌 구분 (선택)', 'type', value?.type, 'text', 'maxlength="20"')}
        <div class="rf-wide">${actionButton(labels[kind] + ' 입금처 저장')}</div>
      </form>`;
    }).join('');
  }

  async function loadAccounts() {
    accountsMessage.textContent = '입금처를 불러오는 중입니다.';
    $('.payout-account-forms').replaceChildren();
    try {
      accountsForm(await X.A('/payout-tasks/accounts'));
      accountsMessage.textContent = '';
    } catch (error) {
      if (!X.guard(error)) accountsMessage.textContent = error.message;
    }
  }

  accountsPanel.addEventListener('toggle', () => {
    if (accountsPanel.open) loadAccounts();
    else $('.payout-account-forms').replaceChildren();
  });

  accountsPanel.addEventListener('submit', async event => {
    const form = event.target.closest('[data-payout-account]');
    if (!form) return;
    event.preventDefault();
    const account = Object.fromEntries(new FormData(form));
    const buttons = [...accountsPanel.querySelectorAll('button[type=submit]')];
    for (const button of buttons) button.disabled = true;
    try {
      const data = await X.A('/payout-tasks/accounts', {
        method: 'PUT', body: { account, kind: form.dataset.payoutAccount, version: accountsVersion },
      });
      accountsVersion = data.version;
      accountsMessage.textContent = '입금처를 저장했습니다.';
    } catch (error) {
      if (!X.guard(error)) accountsMessage.textContent = error.message;
    } finally {
      for (const button of buttons) button.disabled = false;
    }
  });

  function historyHtml(history) {
    if (!history.length) return '<p class="small muted">기록한 업체 이체 내역이 없습니다.</p>';
    return history.slice().reverse().map(payment => `<article class="payout-payment">
      <strong>${esc(payment.allocation ? '전체 금액' : phaseNames[payment.phase])} ${money(payment.amount)}</strong> <span>${esc(day(payment.paid_on))} · ${esc(payment.operator)}</span>
      ${payment.allocation ? `<p class="small muted">예약금 ${money(payment.allocation.advance)} · 잔금 ${money(payment.allocation.balance)}</p>` : ''}
      ${payment.note ? `<p>${esc(payment.note)}</p>` : ''}
      ${payment.correction ? `<p class="small"><b>기록 정정</b> · ${esc(payment.correction.reason)} · ${esc(payment.correction.operator)}</p>`
        : `<details><summary>잘못 입력한 기록 정정</summary><form class="rf-fields" data-payout-action="void" data-payment="${payment.id}">
          ${operatorField()}${memo('정정 사유')}${actionButton('기록 정정')}</form></details>`}
    </article>`).join('');
  }

  function display(item, today) {
    record = { item, today, operator: record?.operator || '' };
    $m('#payout-detail').innerHTML = `<h3>${esc(item.name || '예약자 이름 미등록')} · ${esc(labels[item.kind])}</h3>
      <p class="small muted">${esc([day(item.event_date), spaceName(item.space), item.booking || item.inquiry, item.summary].filter(Boolean).join(' · '))}</p>
      <div class="rf-callout"><div class="payout-amounts">${payoutMetrics(item, true)}</div>
        ${item.reason ? '<p class="payout-reason">' + esc(item.reason) + '</p>' : ''}</div>
      ${item.stages.length ? `<div class="payout-stages">${stagesHtml(item, today)}</div>` : ''}
      ${setup(item)}${payoutRequest(item, today)}${transfer(item, today)}
      <section class="payout-detail-section"><h3>지급 이력</h3>${historyHtml(item.history)}</section>`;
  }

  async function open(key) {
    const seq = ++detailRequest;
    retry = null;
    record = null;
    $m('#payout-detail').textContent = '불러오는 중입니다.';
    $m('#payout-message').textContent = '';
    if (!modal.open) modal.showModal();
    try {
      const data = await X.A('/payout-tasks/' + encodeURIComponent(key));
      if (seq === detailRequest && modal.open) display(data.item, data.today);
    } catch (error) {
      if (seq === detailRequest && !X.guard(error)) $m('#payout-detail').textContent = error.message || '지급 정보를 불러오지 못했습니다.';
    }
  }

  async function save(editForm) {
    if (!record || busy) return;
    const values = new FormData(editForm), action = editForm.dataset.payoutAction, item = record.item;
    const text = name => String(values.get(name) || '').trim();
    const body = { action, revision: item.revision, token: item.token, operator: text('operator'), note: text('note') };
    if (action === 'configure') Object.assign(body, {
      vendor: text('vendor'), amount: text('amount') === '' ? null : Number(text('amount')),
      advance_due: text('advance_due'), due: text('due'), confirmed: values.has('confirmed'),
    });
    if (action === 'record') Object.assign(body, {
      phase: text('phase'), amount: Number(text('amount')), paid_on: text('paid_on'),
      confirmed: values.has('confirmed'), confirm_excess: values.has('confirm_excess'),
    });
    if (action === 'void') body.payment = Number(editForm.dataset.payment);
    const signature = JSON.stringify(body);
    if (retry?.signature !== signature) retry = { signature, id: crypto.randomUUID() };

    busy = true;
    const submit = editForm.querySelector('[type="submit"]');
    submit.disabled = true;
    $m('#payout-close').disabled = true;
    const message = $m('#payout-message');
    message.textContent = '';
    try {
      const data = await X.A('/payout-tasks/' + encodeURIComponent(item.key), { method: 'POST', body: { ...body, request_id: retry.id } });
      retry = null;
      if (record) record.operator = body.operator;
      display(data.item, data.today);
      message.textContent = '저장했습니다.';
      M.toast('업체 지급 내역에 반영했습니다.');
      load();
    } catch (error) {
      if (!X.guard(error)) {
        message.textContent = error.message || '저장 결과를 확인하지 못했습니다. 실제 이체 여부를 확인한 뒤 다시 시도해 주세요.';
        if (error.code === 'STALE' || error.status === 409) {
          const refresh = document.createElement('button');
          refresh.type = 'button';
          refresh.textContent = '최신 정보 확인';
          refresh.className = 'btn btn-light btn-sm';
          refresh.addEventListener('click', () => open(item.key));
          message.append(' ', refresh);
        }
      }
    } finally {
      busy = false;
      $m('#payout-close').disabled = false;
      submit.disabled = false;
      if (message.textContent) message.scrollIntoView({ block: 'nearest' });
    }
  }

  form.addEventListener('submit', event => { event.preventDefault(); page = 1; load(); });
  status.addEventListener('change', () => { page = 1; load(); });
  $('#payout-reload').addEventListener('click', load);
  $('#payout-clear-booking').addEventListener('click', () => { booking = ''; page = 1; load(); });
  view.addEventListener('click', event => {
    const detail = event.target.closest('[data-payout-key]');
    if (detail) open(detail.dataset.payoutKey);
    const pager = event.target.closest('[data-payout-page]');
    if (pager) { page += Number(pager.dataset.payoutPage); load(); }
  });
  modal.addEventListener('submit', event => {
    const editForm = event.target.closest('[data-payout-action]');
    if (editForm) { event.preventDefault(); save(editForm); }
  });
  modal.addEventListener('input', event => {
    const configure = event.target.closest('[data-payout-action="configure"]');
    if (configure && event.target.name === 'amount') {
      const amount = event.target.valueAsNumber;
      configure.querySelector('.payout-draft-remaining output').textContent =
        money(event.target.validity.valid && Number.isInteger(amount) ? Math.max(0, amount - record.item.paid) : null);
      return;
    }
    const payout = event.target.closest('[data-payout-action="record"]');
    if (!payout) return;
    const remaining = Number(payout.elements.phase.selectedOptions[0].dataset.remaining);
    if (event.target.name === 'phase') {
      payout.elements.amount.value = remaining;
      payout.elements.confirm_excess.checked = false;
    }
    payout.querySelector('.payout-overage').hidden = Number(payout.elements.amount.value) <= record.item.remaining;
  });
  modal.addEventListener('change', event => {
    if (!event.target.matches('[data-payout-draft-phase]') || !record) return;
    const stage = requestStages(record.item).find(stage => stage.phase === event.target.value);
    if (stage) $m('[data-payout-draft]').value = draftText(record.item, stage, record.today);
  });
  modal.addEventListener('click', async event => {
    if (!event.target.closest('[data-payout-copy]')) return;
    const draft = $m('[data-payout-draft]');
    if (await M.copy(draft.value)) M.toast('카톡 안내문을 복사했습니다.');
    else {
      draft.focus();
      draft.select();
      M.toast('선택한 안내문을 직접 복사해 주세요.');
    }
  });
  $m('#payout-close').addEventListener('click', () => { if (!busy) modal.close(); });
  modal.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  modal.addEventListener('close', () => { ++detailRequest; record = null; retry = null; $m('#payout-detail').replaceChildren(); });
  const refundDialog = document.getElementById('rf-dialog');
  if (refundDialog) refundDialog.addEventListener('close', () => { if (X.current() === 'payout-tasks') load(); });

  document.addEventListener('click', event => {
    const filter = event.target.closest('[data-payout-filter]'), shortcut = event.target.closest('[data-payout-booking]');
    const drawer = shortcut?.closest('#adm-drawer');
    if (shortcut || filter?.hasAttribute('data-payout-home')) {
      if (drawer && !X.closeDrawer(drawer)) return;
      booking = shortcut?.dataset.payoutBooking || '';
      status.value = shortcut ? 'all' : filter.dataset.payoutFilter;
      form.reset();
      page = 1;
      X.go('payout-tasks');
    } else if (filter) {
      status.value = filter.dataset.payoutFilter;
      page = 1;
      load();
    }
  });

  async function loadDashboard() {
    const dashboard = document.querySelector('#dash-payout-counts');
    if (!dashboard) return;
    try {
      const data = await X.A('/payout-tasks?summary=1');
      // 오늘 할 일 칩: 0건인 칸은 보이지 않습니다.
      dashboard.innerHTML = ['overdue', 'today', 'review', 'payable'].filter(key => Number(data.counts[key]) > 0).map(key =>
        `<button type="button" class="dash-chip payout-count${key === 'overdue' ? ' hot' : ''}" data-payout-filter="${key}" data-payout-home data-lane="${key}">지급·환급 ${statuses[key]} <b>${esc(data.counts[key])}</b></button>`).join('');
    } catch (error) {
      if (!X.guard(error)) dashboard.textContent = '처리 건수를 불러오지 못했습니다.';
    }
  }

  X.register('payout-tasks', load);
  X.register('dash', loadDashboard);
})();
