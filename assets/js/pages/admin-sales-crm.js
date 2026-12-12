/* Direct customers, agency contacts and the next step for each booking opportunity. */
(function () {
  'use strict';

  const admin = window.MEGASPOT_ADMIN;
  const view = document.getElementById('view-sales-crm');
  if (!admin || !view) return;

  const endpoint = '/sales-crm';
  const esc = admin.esc;
  const select = (selector) => view.querySelector(selector);
  const types = { agency: '대행사', direct: '직접 고객' };
  const directions = { outbound: '발신', inbound: '수신', internal: '내부 기록' };
  const channels = { email: '이메일', phone: '전화', form: '문의폼', meeting: '미팅·답사', note: '메모', sms: '문자', kakao: '카카오톡', other: '기타' };
  const customerCategories = [
    '대학·학교·교육', '의료·보건·전문직', '기업·보험·산업', '공공·복지·국제',
    '종교·팬덤·문화', '예식·가족행사', '미디어·촬영', '기타'
  ];
  const eventFormats = [
    '해커톤', '패션쇼·쇼룸', '박람회·상담회', '웨딩·피로연', '로케이션·촬영', '시험·선발',
    '발표·시상', '학술대회·세미나', '연수·워크숍', '총회·교류회', '팬미팅·공연', '팝업·전시', '기타'
  ];
  const activeStatuses = new Set(['연락 완료', '회신', '답사 협의', '답사 완료', '견적 발송']);
  const defaults = {
    statuses: ['미접촉', ...activeStatuses, '예약 확정', '행사 완료', '재문의', '보류', '종료'],
    priorityOptions: ['높음', '보통', '낮음'],
    venueOptions: ['미정', '건대 1호점', '건대 2호점', '건대 1·2호점'],
    leadTypes: ['신규', '재문의', '재예약']
  };
  let catalog = defaults;
  let page = 0;
  let lastPage = 0;
  let listRequest = 0;
  let detailRequest = 0;
  let detail = null;
  let tab = 'customer';
  let opportunityId = '';
  let dirty = false;
  let saving = false;
  let importFileVersion = 0;
  let importBatches = [];
  let importing = false;

  view.innerHTML = `
    <header class="adm-head sc-head">
      <div><h1>고객·영업</h1><p class="small muted">고객별 대관 제안과 다음 연락을 한곳에서 관리합니다.</p></div>
      <div class="sc-actions">
        <button type="button" class="btn btn-light" data-crm-action="refresh">새로고침</button>
        <button type="button" class="btn btn-primary" data-crm-action="new-customer">고객 추가</button>
      </div>
    </header>
    <div class="sc-summary" data-crm-summary role="group" aria-label="영업 현황 필터"></div>
    <details class="sc-import">
      <summary>기존 목록 가져오기</summary>
      <div class="sc-import-controls">
        <label>기존 고객 목록 JSON<input class="input" type="file" data-crm-import-file accept=".json,application/json"></label>
        <button class="btn btn-primary btn-sm" type="button" data-crm-action="import" disabled>목록 가져오기</button>
        <p class="sc-message" data-crm-import-notice role="status" hidden></p>
      </div>
    </details>
    <section class="adm-card sc-board" aria-labelledby="sc-list-heading">
      <div class="sc-list-heading"><h2 id="sc-list-heading">고객 목록</h2><span class="small muted" data-crm-result role="status"></span></div>
      <form class="sc-filters" data-crm-form="filters">
        <label>고객 검색<input class="input" name="q" type="search" maxlength="120" placeholder="이름·부서·행사·이메일"></label>
        <label>고객 유형<select class="select" name="type"><option value="">전체 유형</option><option value="agency">대행사</option><option value="direct">직접 고객</option></select></label>
        <label>진행 상태<select class="select" name="status"></select></label>
        <label class="sc-check"><input type="checkbox" name="due"> 오늘까지 연락</label>
        <button type="submit" class="btn btn-light">조회</button>
      </form>
      <p class="sc-message" data-crm-list-message role="alert" hidden></p>
      <div class="sc-customers" data-crm-customers aria-busy="false"></div>
      <nav class="sc-pagination" aria-label="고객 목록 페이지">
        <button type="button" class="btn btn-light btn-sm" data-crm-action="prev" disabled>이전</button>
        <span class="small muted" data-crm-page></span>
        <button type="button" class="btn btn-light btn-sm" data-crm-action="next" disabled>다음</button>
      </nav>
    </section>
    <dialog class="sc-dialog" aria-labelledby="sc-dialog-title">
      <datalist id="sc-customer-categories">${options(customerCategories, '')}</datalist>
      <datalist id="sc-event-formats">${options(eventFormats, '')}</datalist>
      <div class="sc-dialog-head"><div><h2 id="sc-dialog-title">고객 상세</h2><p class="small muted" data-crm-caption></p></div><button class="btn btn-light btn-sm" type="button" data-crm-action="close">닫기</button></div>
      <div class="sc-dialog-main" data-crm-dialog-main></div>
    </dialog>`;

  const filterForm = select('[data-crm-form="filters"]');
  const dialog = select('.sc-dialog');
  const dialogMain = select('[data-crm-dialog-main]');

  function options(values, selected) {
    return values.map((item) => {
      const [value, label] = Array.isArray(item) ? item : [item, item];
      return `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`;
    }).join('');
  }

  function refreshStatusOptions() {
    const control = filterForm.elements.status;
    control.innerHTML = options([['', '전체 상태'], '진행 중', ...catalog.statuses], control.value);
  }

  function notice(element, message, kind = 'error') {
    element.hidden = !message;
    element.textContent = message || '';
    element.dataset.kind = kind;
  }

  function fmtDate(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value.replace(/-/g, '.') : String(value || '');
  }

  function today() {
    return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  }

  function dateTime(value) {
    if (!value) return '';
    const input = /^\d{4}-\d{2}-\d{2} \d\d:\d\d/.test(value) ? value.replace(' ', 'T') + 'Z' : value;
    const date = new Date(input);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short'
    }).format(date);
  }

  function localTimeInput() {
    return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 16);
  }

  function setBusy(element, busy) {
    element.setAttribute('aria-busy', String(busy));
  }

  function tag(state) {
    let tone = 'base';
    if (state === '예약 확정' || state === '행사 완료') tone = 'good';
    if (activeStatuses.has(state)) tone = 'active';
    if (state === '재문의') tone = 'return';
    return `<span class="sc-badge sc-badge-${tone}">${esc(state || '미접촉')}</span>`;
  }

  function safeLink(value) {
    try {
      const url = new URL(String(value || ''));
      return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
    } catch (_) {
      return '';
    }
  }

  function externalLink(value, text) {
    const url = safeLink(value);
    return url ? `<a class="sc-text-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : '';
  }

  function telLink(value) {
    const text = String(value || '');
    const number = text.replace(/[^0-9+]/g, '');
    if (!number) return '';
    return `<a class="sc-text-link" href="tel:${esc(number)}">${esc(text)}</a>`;
  }

  function summaryButtons(counts) {
    const status = filterForm.elements.status.value;
    const due = filterForm.elements.due.checked;
    const by = counts.byStatus || {};
    const summary = select('[data-crm-summary]');
    const focused = summary.contains(document.activeElement) ? document.activeElement.dataset.crmSummaryFilter : '';
    const entries = [
      ['all', '전체 고객', counts.customers || 0, !status && !due],
      ['미접촉', '미접촉', by['미접촉'] || 0, status === '미접촉' && !due],
      ['진행 중', '진행 중', counts.inProgress || 0, status === '진행 중' && !due],
      ['예약 확정', '예약 확정', by['예약 확정'] || 0, status === '예약 확정' && !due],
      ['재문의', '재문의', by['재문의'] || 0, status === '재문의' && !due],
      ['due', '오늘까지 연락', counts.due || 0, due && !status]
    ];
    summary.innerHTML = entries.map(([key, title, count, active]) =>
      `<button type="button" class="sc-stat" data-crm-summary-filter="${esc(key)}" aria-pressed="${active}"><span>${esc(title)}</span><strong>${esc(count)}</strong></button>`
    ).join('');
    if (focused) Array.from(summary.children).find((button) => button.dataset.crmSummaryFilter === focused)?.focus();
  }

  function customerRow(item) {
    const opportunity = item.opportunity || {};
    const nextDate = opportunity.nextContactDate;
    const meta = [types[item.type], item.organizationUnit, item.category, item.region].filter(Boolean).join(' · ');
    const event = opportunity.eventType || item.representativeEvent;
    const next = nextDate ? `다음 연락 ${fmtDate(nextDate)}` : '';
    return `<button class="sc-customer" type="button" data-crm-customer="${esc(item.id)}" data-crm-opportunity="${esc(opportunity.id || '')}">
      <span class="sc-customer-main"><strong>${esc(item.name)}</strong>${meta ? `<span class="sc-meta">${esc(meta)}</span>` : ''}${event ? `<span class="sc-event">${esc(event)}</span>` : ''}</span>
      <span class="sc-customer-next">${next ? `<span class="sc-date${nextDate <= today() ? ' sc-due' : ''}">${esc(next)}</span>` : ''}${opportunity.nextAction ? `<span class="sc-meta">${esc(opportunity.nextAction)}</span>` : ''}</span>
      <span class="sc-customer-status">${tag(opportunity.status || '미접촉')}${opportunity.leadType && opportunity.leadType !== '신규' && opportunity.leadType !== opportunity.status ? `<span class="sc-meta">${esc(opportunity.leadType)}</span>` : ''}${opportunity.priority === '높음' ? '<span class="sc-priority">우선 연락</span>' : ''}</span>
    </button>`;
  }

  async function loadList() {
    const request = ++listRequest;
    const list = select('[data-crm-customers]');
    const result = select('[data-crm-result]');
    const error = select('[data-crm-list-message]');
    const previous = select('[data-crm-action="prev"]');
    const next = select('[data-crm-action="next"]');
    const query = new URLSearchParams({
      q: filterForm.elements.q.value.trim(), type: filterForm.elements.type.value,
      status: filterForm.elements.status.value, due: filterForm.elements.due.checked ? '1' : '',
      page: String(page), limit: '20'
    });
    notice(error, '');
    setBusy(list, true);
    list.innerHTML = '<p class="sc-empty small">고객을 불러오는 중입니다.</p>';
    result.textContent = '';
    previous.disabled = true;
    next.disabled = true;
    try {
      const data = await admin.A(`${endpoint}?${query}`);
      if (request !== listRequest) return;
      catalog = Object.fromEntries(Object.keys(defaults).map((key) => [key, Array.isArray(data[key]) && data[key].length ? data[key] : defaults[key]]));
      refreshStatusOptions();
      summaryButtons(data.counts || {});
      const total = Number(data.total) || 0;
      lastPage = Math.max(0, Math.ceil(total / (Number(data.limit) || 20)) - 1);
      if (page > lastPage) {
        page = lastPage;
        return loadList();
      }
      result.textContent = `${total.toLocaleString('ko-KR')}곳`;
      select('[data-crm-page]').textContent = total ? `${page + 1} / ${lastPage + 1}` : '';
      previous.disabled = page === 0;
      next.disabled = page >= lastPage;
      list.innerHTML = data.items?.length ? data.items.map(customerRow).join('') : '<p class="sc-empty small">조건에 맞는 고객이 없습니다.</p>';
    } catch (err) {
      if (request !== listRequest || admin.guard(err)) return;
      list.replaceChildren();
      select('[data-crm-summary]').replaceChildren();
      select('[data-crm-page]').textContent = '';
      notice(error, err.message || '고객 목록을 불러오지 못했습니다.');
    } finally {
      if (request === listRequest) setBusy(list, false);
    }
  }

  function parseImport(value) {
    const customers = value?.customers;
    if (!Array.isArray(customers) || !customers.length || customers.length > 2000) throw new Error('고객 1~2,000곳이 담긴 JSON 파일을 선택해 주세요.');
    const ids = new Set();
    const batches = [];
    const encoder = new TextEncoder();
    let batch = [];
    let operations = 0;
    let size = 20;
    for (const customer of customers) {
      if (typeof customer?.id !== 'string' || !/^MS-\d{3,8}$/.test(customer.id) || ids.has(customer.id) ||
          typeof customer.name !== 'string' || !customer.name.trim() || !Object.hasOwn(types, customer.type) ||
          (customer.opportunities !== undefined && !Array.isArray(customer.opportunities)) ||
          (customer.activities !== undefined && !Array.isArray(customer.activities))) {
        throw new Error('기존 업체 번호, 고객 이름, 유형 또는 기록 목록을 확인해 주세요.');
      }
      ids.add(customer.id);
      const count = 1 + (customer.opportunities?.length || 0) + (customer.activities?.length || 0);
      const bytes = encoder.encode(JSON.stringify(customer)).length + 1;
      if (count > 60 || bytes > 230 * 1024) throw new Error(`고객 ${customer.id}의 기록이 너무 많습니다.`);
      if (batch.length === 15 || operations + count > 60 || size + bytes > 230 * 1024) {
        batches.push(batch);
        batch = [];
        operations = 0;
        size = 20;
      }
      batch.push(customer);
      operations += count;
      size += bytes;
    }
    if (batch.length) batches.push(batch);
    return { batches, total: customers.length };
  }

  async function readImport(file) {
    const version = ++importFileVersion;
    const button = select('[data-crm-action="import"]');
    const message = select('[data-crm-import-notice]');
    importBatches = [];
    button.disabled = true;
    notice(message, '');
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('파일은 최대 2MB까지 가져올 수 있습니다.');
      notice(message, '데이터를 확인하고 있습니다.', 'info');
      const parsed = parseImport(JSON.parse((await file.text()).replace(/^\uFEFF/, '')));
      if (version !== importFileVersion) return;
      importBatches = parsed.batches;
      notice(message, `가져올 고객 ${parsed.total}곳을 확인했습니다.`, 'info');
      button.disabled = false;
    } catch (err) {
      if (version === importFileVersion) notice(message, err instanceof SyntaxError ? 'JSON 파일 형식을 확인해 주세요.' : err.message);
    }
  }

  async function importCustomers() {
    if (importing || !importBatches.length) return;
    const button = select('[data-crm-action="import"]');
    const fileInput = select('[data-crm-import-file]');
    const message = select('[data-crm-import-notice]');
    let submitted = 0;
    let customers = 0;
    let opportunities = 0;
    let activities = 0;
    importing = true;
    button.disabled = fileInput.disabled = true;
    try {
      for (const batch of importBatches) {
        notice(message, `${submitted}곳 확인 완료. 목록을 가져오고 있습니다.`, 'info');
        const result = await admin.A(`${endpoint}/import`, { method: 'POST', body: { customers: batch } });
        submitted += result.submitted;
        customers += result.inserted.customers;
        opportunities += result.inserted.opportunities;
        activities += result.inserted.activities;
      }
      notice(message, `고객 ${customers}곳 등록 · 기존 고객 ${submitted - customers}곳 · 대관 기회 ${opportunities}건 · 연락 이력 ${activities}건`, 'success');
      importBatches = [];
      fileInput.value = '';
    } catch (err) {
      if (!admin.guard(err)) notice(message, `${submitted}곳까지 처리 결과를 확인했습니다. 새 고객 ${customers}곳, 대관 기회 ${opportunities}건, 연락 이력 ${activities}건입니다. ${err.message || '가져오기를 완료하지 못했습니다.'}`);
    } finally {
      importing = false;
      fileInput.disabled = false;
      button.disabled = !importBatches.length;
      if (admin.visible()) refreshFilters();
    }
  }

  function input(label, name, value, config = {}) {
    const { type = 'text', max = 200, required = false, wide = false, placeholder = '', list = '', inputMode = '' } = config;
    return `<label class="${wide ? 'sc-wide' : ''}">${esc(label)}<input class="input" type="${type}" name="${name}" value="${esc(value ?? '')}" ${type === 'number' ? 'min="1" max="100000"' : `maxlength="${max}"`}${required ? ' required' : ''}${placeholder ? ` placeholder="${esc(placeholder)}"` : ''}${list ? ` list="${list}"` : ''}${inputMode ? ` inputmode="${inputMode}"` : ''}></label>`;
  }

  function picker(label, name, values, current) {
    return `<label>${esc(label)}<select class="select" name="${name}">${options(values, current)}</select></label>`;
  }

  function textarea(label, name, value, rows, max, required = false) {
    const content = esc(value || '');
    return `<label class="sc-wide">${esc(label)}<textarea class="input" name="${name}" rows="${rows}" maxlength="${max}"${required ? ' required' : ''}>${content.startsWith('\n') ? '\n' : ''}${content}</textarea></label>`;
  }

  function formFooter(label) {
    return `<div class="sc-form-foot sc-wide"><p class="sc-message" data-crm-form-message role="status" hidden></p><button class="btn btn-primary" type="submit">${esc(label)}</button></div>`;
  }

  function customerForm(customer) {
    return `<form class="sc-form" data-crm-form="customer">
      ${input('기관·브랜드명', 'name', customer.name, { required: true })}
      ${picker('고객 유형', 'type', Object.entries(types), customer.type || 'direct')}
      ${input('담당 부서·모임', 'organizationUnit', customer.organizationUnit)}
      ${input('주최자 분류', 'category', customer.category, { list: 'sc-customer-categories', placeholder: '예: 대학·교육 › 창업지원단' })}
      ${input('소재 지역', 'region', customer.region)}
      ${input('공개 업무 이메일', 'email', customer.email, { type: 'email' })}
      ${input('공개 업무 전화', 'contactPhone', customer.phone, { inputMode: 'tel', max: 120 })}
      ${input('담당자 이름', 'contactName', customer.contactName)}
      ${input('담당 팀·직책', 'contactRole', customer.contactRole)}
      ${input('공식 홈페이지', 'websiteUrl', customer.websiteUrl, { type: 'url', max: 2048 })}
      ${input('업무 문의 페이지', 'contactUrl', customer.contactUrl, { type: 'url', max: 2048 })}
      ${input('연락처 출처', 'contactSourceUrl', customer.contactSourceUrl, { type: 'url', max: 2048 })}
      ${input('정보 확인일', 'verifiedAt', customer.verifiedAt, { type: 'date' })}
      <label class="sc-check sc-wide"><input type="checkbox" name="emailPermission" ${customer.emailPermission ? 'checked' : ''}> 메일 발송 근거 확인</label>
      <div class="sc-form-divider sc-wide"><h3>대표 행사와 근거</h3></div>
      ${input('대표 행사명', 'representativeEvent', customer.representativeEvent)}
      ${input('대표 행사 시기', 'representativeEventDate', customer.representativeEventDate, { placeholder: '예: 2026-10' })}
      ${input('대표 행사 출처', 'representativeEventUrl', customer.representativeEventUrl, { type: 'url', max: 2048 })}
      ${input('추가 조사 출처', 'sourceUrl', customer.sourceUrl, { type: 'url', max: 2048 })}
      ${textarea('조사·고객 메모', 'notes', customer.notes, 4, 5000)}
      ${formFooter(customer.id ? '고객 정보 저장' : '고객 등록')}
    </form>`;
  }

  function selectedOpportunity() {
    return detail?.opportunities?.find((item) => item.id === opportunityId) || {};
  }

  function opportunityForm() {
    const existing = detail.opportunities || [];
    const opp = selectedOpportunity();
    const rows = existing.map((item) => [item.id, item.title]);
    const opening = opp.inquiryRef || opp.bookingCode;
    return `<div class="sc-opportunity-select">${picker('대관 기회', 'opportunityChoice', [...rows, ['', '새 대관 기회']], opp.id || '')}</div>
      ${opening ? `<div class="sc-links">
        ${opp.inquiryRef ? `<button type="button" class="linkish" data-crm-inquiry="${esc(opp.inquiryRef)}">문의 ${esc(opp.inquiryRef)} 열기</button>` : ''}
        ${opp.bookingCode ? `<button type="button" class="linkish" data-crm-booking="${esc(opp.bookingCode)}">예약 ${esc(opp.bookingCode)} 찾기</button>` : ''}</div>` : ''}
      <form class="sc-form" data-crm-form="opportunity">
        ${input('제안 행사명', 'title', opp.title, { required: true, wide: true })}
        ${input('행사 형식', 'eventType', opp.eventType, { list: 'sc-event-formats', placeholder: '예: 기업·기관 세미나' })}
        ${picker('진행 상태', 'status', catalog.statuses, opp.status || '미접촉')}
        ${picker('신규·재문의·재예약', 'leadType', catalog.leadTypes, opp.leadType || '신규')}
        ${picker('연락 우선순위', 'priority', catalog.priorityOptions, opp.priority || '보통')}
        ${picker('추천 지점', 'venue', catalog.venueOptions, opp.venue || '미정')}
        ${input('예상 동시 인원', 'headcount', opp.headcount, { type: 'number' })}
        ${input('행사일', 'eventDate', opp.eventDate, { type: 'date' })}
        ${input('다음 연락일', 'nextContactDate', opp.nextContactDate, { type: 'date' })}
        ${input('다음 할 일', 'nextAction', opp.nextAction, { wide: true })}
        ${input('내부 담당자', 'owner', opp.owner)}
        ${input('연결 문의번호', 'inquiryRef', opp.inquiryRef)}
        ${input('연결 예약번호', 'bookingCode', opp.bookingCode)}
        ${textarea('공간 조건·제안 메모', 'notes', opp.notes, 3, 5000)}
        <div class="sc-form-divider sc-wide"><h3>메일 문안</h3>${opp.lastSentAt ? `<p class="sc-meta">기록된 최근 발송 ${esc(dateTime(opp.lastSentAt))}</p>` : ''}</div>
        ${input('메일 제목', 'subject', opp.subject, { wide: true, max: 250 })}
        ${textarea('메일 본문', 'body', opp.body, 10, 20000)}
        <div class="sc-actions sc-wide">
          <a class="btn btn-light" data-crm-gmail target="_blank" rel="noopener noreferrer" hidden>Gmail에서 작성</a>
          <button type="button" class="btn btn-light" data-crm-action="copy-body" hidden>본문 복사</button>
          <span class="small muted" data-crm-gmail-hint hidden></span>
        </div>
        ${formFooter(opp.id ? '대관 기회 저장' : '대관 기회 등록')}
      </form>`;
  }

  function activityView() {
    const byId = Object.fromEntries((detail.opportunities || []).map((item) => [item.id, item.title]));
    const history = detail.activities || [];
    return `<form class="sc-form" data-crm-form="activity">
      ${picker('기록 유형', 'direction', Object.entries(directions), 'outbound')}
      ${picker('연락 채널', 'channel', Object.entries(channels), 'email')}
      ${picker('연결 대관 기회', 'opportunityId', [['', '고객 공통'], ...Object.entries(byId)], opportunityId)}
      ${input('연락 일시', 'localAt', localTimeInput(), { type: 'datetime-local', required: true })}
      ${textarea('연락 내용·결과', 'note', '', 3, 3000, true)}
      ${input('원문·관련 자료 링크', 'link', '', { wide: true, type: 'url', max: 2048 })}
      ${formFooter('연락 기록 추가')}
    </form><div class="sc-history" aria-label="최근 연락 이력">${history.length ? history.map((item) => `<article>
      <div><strong>${esc([directions[item.direction], channels[item.channel]].filter(Boolean).join(' · '))}</strong><span class="sc-meta">${esc(dateTime(item.at || item.createdAt))}</span></div>
      ${byId[item.opportunityId] ? `<span class="sc-meta">${esc(byId[item.opportunityId])}</span>` : ''}
      <p>${esc(item.note)}</p>${externalLink(item.link, '원문·관련 자료')}
    </article>`).join('') : '<p class="sc-empty small">아직 기록된 연락이 없습니다.</p>'}</div>`;
  }

  function contactSummary(customer) {
    const links = [externalLink(customer.websiteUrl, '홈페이지'), externalLink(customer.contactUrl, '공식 문의'), telLink(customer.phone)].filter(Boolean);
    const references = [externalLink(customer.representativeEventUrl, '실적 출처'), externalLink(customer.contactSourceUrl, '연락처 출처')].filter(Boolean);
    return `<div class="sc-contact-card">
      ${customer.email ? `<span>${esc(customer.email)}</span>` : ''}${links.join('')}
      ${customer.representativeEvent ? `<p class="sc-case"><span class="sc-meta">대표 행사</span> ${esc(customer.representativeEvent)}${customer.representativeEventDate ? ` · ${esc(customer.representativeEventDate)}` : ''}</p>` : ''}
      ${references.length ? `<div class="sc-links">${references.join('')}</div>` : ''}
    </div>`;
  }

  function gmailUrl(email, subject, body) {
    const address = String(email || '').trim();
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(address) || !subject.trim() || !body.trim()) return '';
    const url = new URL('https://mail.google.com/mail/');
    url.search = new URLSearchParams({ view: 'cm', fs: '1', to: address, su: subject, body }).toString();
    return url.href;
  }

  function updateComposeLinks() {
    const form = select('[data-crm-form="opportunity"]');
    if (!form) return;
    const body = form.elements.body.value;
    const url = gmailUrl(detail.customer.email, form.elements.subject.value, body);
    const link = form.querySelector('[data-crm-gmail]');
    const hint = form.querySelector('[data-crm-gmail-hint]');
    const tooLong = url.length > 7500;
    const permitted = detail.customer.emailPermission === true;
    link.hidden = !permitted || !url || tooLong;
    if (link.hidden) link.removeAttribute('href');
    else link.href = url;
    form.querySelector('[data-crm-action="copy-body"]').hidden = !body.trim();
    hint.hidden = !url;
    hint.textContent = !permitted ? '고객 정보에서 메일 발송 근거를 확인한 뒤 작성할 수 있습니다.' : tooLong ? '긴 본문은 복사해서 Gmail에 붙여넣어 주세요.' : 'Gmail에서 수신자와 내용을 확인한 뒤 발송할 수 있습니다.';
  }

  function renderDetail() {
    const customer = detail.customer;
    select('#sc-dialog-title').textContent = customer.name || '고객 추가';
    select('[data-crm-caption]').textContent = customer.id ? [types[customer.type], customer.organizationUnit, customer.region].filter(Boolean).join(' · ') : '';
    const tabs = [['customer', '고객 정보'], ['opportunity', '대관 기회'], ['activity', '연락 이력']];
    const navigation = customer.id ? `<div class="sc-detail-tabs" role="group" aria-label="고객 상세 보기">${tabs.map(([id, label]) => `<button class="btn btn-light btn-sm" data-crm-tab="${id}" type="button" aria-pressed="${id === tab}">${label}</button>`).join('')}</div>` : '';
    const body = tab === 'opportunity' ? opportunityForm() : tab === 'activity' ? activityView() : customerForm(customer);
    dialogMain.innerHTML = `${customer.id && (customer.email || customer.phone || customer.websiteUrl || customer.contactUrl || customer.representativeEvent) ? contactSummary(customer) : ''}${navigation}${body}`;
    dirty = false;
    updateComposeLinks();
  }

  async function loadDetail(id) {
    const request = ++detailRequest;
    setBusy(dialogMain, true);
    try {
      const data = await admin.A(`${endpoint}/customers/${encodeURIComponent(id)}`);
      if (request !== detailRequest) return false;
      detail = data;
      if (opportunityId && !data.opportunities.some((item) => item.id === opportunityId)) opportunityId = '';
      renderDetail();
      return true;
    } catch (err) {
      if (request !== detailRequest) return false;
      if (admin.guard(err)) {
        dialog.close();
        return false;
      }
      if (!detail) dialogMain.innerHTML = `<p class="sc-message" role="alert">${esc(err.message || '고객 상세 정보를 읽지 못했습니다.')}</p>`;
      else window.MEGASPOT.toast(err.message || '저장한 내용을 새로 읽지 못했습니다.');
      return false;
    } finally {
      if (request === detailRequest) setBusy(dialogMain, false);
    }
  }

  function openCustomer(id, opportunity) {
    opportunityId = opportunity || '';
    tab = opportunity ? 'opportunity' : 'customer';
    dirty = false;
    detail = null;
    select('#sc-dialog-title').textContent = id ? '고객 상세' : '고객 추가';
    select('[data-crm-caption]').textContent = '';
    if (!dialog.open) dialog.showModal();
    if (id) {
      dialogMain.innerHTML = '<p class="sc-empty small">고객 정보를 불러오는 중입니다.</p>';
      loadDetail(id);
      return;
    }
    detail = { customer: { type: 'direct' }, opportunities: [], activities: [] };
    renderDetail();
    select('[name="name"]').focus();
  }

  function canLeave() {
    return !saving && (!dirty || window.confirm('입력한 내용을 저장하지 않고 이동할까요?'));
  }

  function refreshFilters() {
    page = 0;
    loadList();
  }

  function transitionTo(tabName) {
    if (tab === tabName || !canLeave()) return;
    if (tabName === 'opportunity' && !opportunityId) opportunityId = detail.opportunities?.[0]?.id || '';
    tab = tabName;
    renderDetail();
    select(`[data-crm-tab="${tabName}"]`)?.focus();
  }

  function readMutation(form) {
    const body = Object.fromEntries(new FormData(form));
    const kind = form.dataset.crmForm;
    if (kind === 'customer') {
      const customer = detail.customer;
      body.emailPermission = form.elements.emailPermission.checked;
      body.phone = body.contactPhone;
      delete body.contactPhone;
      if (customer.updatedAt) body.expectedUpdatedAt = customer.updatedAt;
      return { url: `/customers${customer.id ? `/${encodeURIComponent(customer.id)}` : ''}`, method: customer.id ? 'PATCH' : 'POST', body };
    }
    body.customerId = detail.customer.id;
    if (kind === 'opportunity') {
      const opportunity = selectedOpportunity();
      body.headcount = body.headcount ? Number(body.headcount) : null;
      if (opportunity.updatedAt) body.expectedUpdatedAt = opportunity.updatedAt;
      return { url: `/opportunities${opportunity.id ? `/${encodeURIComponent(opportunity.id)}` : ''}`, method: opportunity.id ? 'PATCH' : 'POST', body };
    }
    body.at = new Date(`${body.localAt}:00+09:00`).toISOString();
    delete body.localAt;
    return { url: '/activities', method: 'POST', body };
  }

  async function save(form) {
    if (saving) return;
    const button = form.querySelector('[type="submit"]');
    const formNotice = form.querySelector('[data-crm-form-message]');
    let editable = [];
    let completed = false;
    saving = true;
    button.disabled = true;
    setBusy(form, true);
    notice(formNotice, '저장하고 있습니다.', 'info');
    try {
      const req = readMutation(form);
      editable = Array.from(form.elements).filter((control) => !control.disabled);
      editable.forEach((control) => { control.disabled = true; });
      const response = await admin.A(endpoint + req.url, { method: req.method, body: req.body });
      completed = true;
      dirty = false;
      const id = response.customer?.id || detail.customer.id;
      if (response.opportunity?.id) opportunityId = response.opportunity.id;
      const rendered = await loadDetail(id);
      if (rendered) notice(select('[data-crm-form-message]'), '저장했습니다.', 'success');
      else if (dialog.open) notice(formNotice, '저장했습니다. 다시 열어 현재 내용을 확인해 주세요.', 'info');
      loadList();
    } catch (err) {
      if (admin.guard(err)) dialog.close();
      else notice(formNotice, err.message || '저장하지 못했습니다. 입력 내용을 확인해 주세요.');
    } finally {
      saving = false;
      if (form.isConnected) {
        editable.forEach((control) => { control.disabled = false; });
        button.disabled = completed;
        setBusy(form, false);
      }
    }
  }

  view.addEventListener('submit', (event) => {
    const form = event.target.closest('form[data-crm-form]');
    if (!form) return;
    event.preventDefault();
    if (form === filterForm) refreshFilters();
    else if (form.reportValidity()) save(form);
  });

  view.addEventListener('change', (event) => {
    const control = event.target;
    if (control.matches('[data-crm-import-file]')) return readImport(control.files[0]);
    if (control.form === filterForm && control.name !== 'q') refreshFilters();
    if (control.name !== 'opportunityChoice') return;
    if (!canLeave()) {
      control.value = opportunityId;
      return;
    }
    opportunityId = control.value;
    renderDetail();
    select('[name="opportunityChoice"]').focus();
  });

  dialog.addEventListener('input', (event) => {
    if (event.target.form?.dataset.crmForm) dirty = true;
    if (event.target.name === 'email' && event.target.form?.dataset.crmForm === 'customer') event.target.form.elements.emailPermission.checked = false;
    if (['subject', 'body'].includes(event.target.name)) updateComposeLinks();
  });

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (canLeave()) dialog.close();
  });

  dialog.addEventListener('close', () => {
    detailRequest++;
    detail = null;
    dirty = false;
    dialogMain.replaceChildren();
  });

  view.addEventListener('click', (event) => {
    const summary = event.target.closest('[data-crm-summary-filter]');
    if (summary) {
      const filter = summary.dataset.crmSummaryFilter;
      filterForm.elements.status.value = ['all', 'due'].includes(filter) ? '' : filter;
      filterForm.elements.due.checked = filter === 'due';
      refreshFilters();
      return;
    }
    const customer = event.target.closest('[data-crm-customer]');
    if (customer) {
      openCustomer(customer.dataset.crmCustomer, customer.dataset.crmOpportunity);
      return;
    }
    const tabButton = event.target.closest('[data-crm-tab]');
    if (tabButton) {
      transitionTo(tabButton.dataset.crmTab);
      return;
    }
    const inquiry = event.target.closest('[data-crm-inquiry]');
    if (inquiry && canLeave()) {
      dialog.close();
      admin.openInquiry(inquiry.dataset.crmInquiry);
      return;
    }
    const booking = event.target.closest('[data-crm-booking]');
    if (booking && canLeave()) {
      dialog.close();
      admin.go('bookings');
      const queryInput = document.getElementById('bk-q');
      if (queryInput) {
        queryInput.value = booking.dataset.crmBooking;
        queryInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }
    const action = event.target.closest('[data-crm-action]')?.dataset.crmAction;
    if (action === 'refresh') loadList();
    if (action === 'import') importCustomers();
    if (action === 'new-customer') openCustomer('');
    if (action === 'close' && canLeave()) dialog.close();
    if (action === 'prev' && page > 0) { page--; loadList(); }
    if (action === 'next' && page < lastPage) { page++; loadList(); }
    if (action === 'copy-body') {
      const body = select('[data-crm-form="opportunity"] textarea[name="body"]');
      const copy = navigator.clipboard ? navigator.clipboard.writeText(body.value) : Promise.reject();
      copy.then(() => window.MEGASPOT.toast('메일 본문을 복사했습니다.')).catch(() => {
        body.focus();
        body.select();
        window.MEGASPOT.toast('선택한 본문을 복사해 주세요.');
      });
    }
  });

  refreshStatusOptions();
  admin.register('sales-crm', loadList);
  if (admin.current() === 'sales-crm' && admin.visible()) admin.go('sales-crm');
})();
