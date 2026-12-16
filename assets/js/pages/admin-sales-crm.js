/* Customers, the proposal mail sent to them, their replies and the next contact. */
(function () {
  'use strict';

  const admin = window.MEGASPOT_ADMIN;
  const view = document.getElementById('view-sales-crm');
  if (!admin || !view) return;

  const endpoint = '/sales-crm';
  const esc = admin.esc;
  const sortLabels = { '': '우선 연락·다음 연락', next: '다음 연락일', sent: '최근 발송일', name: '이름', created: '최근 등록' };
  const pageSizes = [20, 50, 100];
  const pageSizeKey = 'megaspot.salesCrm.pageSize';
  function pageSize() {
    try {
      const saved = Number(window.localStorage.getItem(pageSizeKey));
      return pageSizes.includes(saved) ? saved : 20;
    } catch {
      return 20;
    }
  }

  // Short results (saved, approved, N changed) at the bottom centre. It sits in the top layer so it shows
  // over an open dialog, stays clear of bars stuck to the bottom, and stays longer for longer text.
  let snackElement = null;
  let snackTimer = 0;
  function snackbar(text) {
    if (!text) return;
    if (!snackElement) {
      snackElement = document.createElement('div');
      snackElement.className = 'sc-snackbar';
      snackElement.setAttribute('role', 'status');
      snackElement.setAttribute('aria-atomic', 'true');
      snackElement.innerHTML = '<span class="sc-snackbar-text"></span><button type="button" class="sc-snackbar-close" aria-label="알림 닫기">✕</button>';
      snackElement.querySelector('button').addEventListener('click', hideSnackbar);
      snackElement.addEventListener('pointerenter', () => clearTimeout(snackTimer));
      snackElement.addEventListener('pointerleave', () => restartSnackbar(2500));
      document.body.appendChild(snackElement);
    }
    snackElement.querySelector('.sc-snackbar-text').textContent = text;
    const covered = Array.from(document.querySelectorAll('.so-draft-foot, #sc-customer-form > .sc-form-foot'))
      .map((bar) => bar.getBoundingClientRect())
      .filter((box) => box.height && box.bottom >= window.innerHeight - 4 && box.top < window.innerHeight)
      .reduce((most, box) => Math.max(most, window.innerHeight - box.top), 0);
    snackElement.style.setProperty('--sc-snack-offset', `${Math.ceil(covered)}px`);
    if (typeof snackElement.showPopover === 'function') {
      snackElement.setAttribute('popover', 'manual');
      if (snackElement.matches(':popover-open')) snackElement.hidePopover();
      snackElement.showPopover();
    } else {
      const open = document.querySelectorAll('dialog[open]');
      const host = open.length ? open[open.length - 1] : document.body;
      if (snackElement.parentNode !== host) host.appendChild(snackElement);
    }
    snackElement.classList.add('sc-snackbar-show');
    restartSnackbar(Math.min(10000, 4000 + text.length * 50));
  }
  function restartSnackbar(ms) {
    clearTimeout(snackTimer);
    snackTimer = setTimeout(hideSnackbar, ms);
  }
  function hideSnackbar() {
    clearTimeout(snackTimer);
    if (!snackElement) return;
    snackElement.classList.remove('sc-snackbar-show');
    if (typeof snackElement.hidePopover === 'function' && snackElement.matches(':popover-open')) snackElement.hidePopover();
  }
  window.MEGASPOT_SALES = { ...(window.MEGASPOT_SALES || {}), snackbar };
  const select = (selector) => view.querySelector(selector);
  const types = { agency: '대행사', direct: '직접 고객' };
  const directions = { outbound: '발신', inbound: '수신', internal: '내부 기록' };
  const channels = { email: '이메일', phone: '전화', form: '문의폼', meeting: '미팅·답사', note: '메모', sms: '문자', kakao: '카카오톡', other: '기타' };
  const contactChannels = { email: '이메일', phone: '전화', form: '문의폼', sns: 'SNS', messenger: '메신저', fax: '팩스', web: '웹사이트', other: '기타' };
  const replyKinds = { reply: '회신', unsubscribe: '수신거부 회신', bounce: '반송', auto_reply: '자동 응답' };
  const jobStates = { scheduled: '발송 예약', sending: '발송 중', uncertain: '발송 결과 확인 필요', failed: '발송 실패', blocked: '발송 중지', canceled: '예약 취소', sent: '발송 완료' };
  const stopReasons = {
    RECIPIENT_REPLIED: '회신이 와서 멈춤', RECIPIENT_UNSUBSCRIBED: '수신거부로 멈춤', recipient_opted_out: '수신거부로 멈춤',
    RECIPIENT_BOUNCED: '반송으로 멈춤', RECIPIENT_AUTO_REPLIED: '자동 응답으로 멈춤', PERMISSION_BLOCKED: '발송 차단으로 멈춤',
    ADMIN_CANCELED: '관리자 취소', OPPORTUNITY_PROGRESSED: '진행 상태가 바뀌어 멈춤', FOLLOWUP_THREAD_ACTIVITY: '대화에 새 메일이 있어 멈춤',
    PREVIOUS_STEP_STOPPED: '앞 메일이 나가지 않아 멈춤', GMAIL_REJECTED: 'Gmail이 거부', GMAIL_NOT_SENT: 'Gmail에 발송 기록 없음', FOLLOWUP_OUTSIDE_REPLY: '고객이 다른 메일로 연락해 멈춤', ATTACHMENT_UNAVAILABLE: '첨부 파일 확인 실패', FOLLOWUP_VARIABLE: '비어 있는 변수가 있어 멈춤',
    FOLLOWUP_OFF: '후속 메일 끔', FOLLOWUP_OFF_APPROVED: '후속 메일 끔',
    SEND_PERMISSION_CHANGED: '발송 조건이 바뀌어 멈춤', SENDER_DISCONNECTED: '발신 계정 연결 해제', SENDER_UNCONFIGURED: '발신자 정보 설정 필요'
  };
  const permissionLabels = { allowed: '발송 가능', blocked: '발송 차단' };
  const contactCoverageLabels = { email: '메일 있음', present: '연락 채널 있음', missing: '연락 채널 미등록' };
  const mailFilterLabels = { reply: '회신 미처리', scheduled: '메일 발송 예약', attention: '메일 확인 필요' };
  const panes = { customers: '고객', mail: '메일 발송', replies: '회신함' };
  const importRecordLabels = { contacts: '연락 채널', events: '행사 실적', opportunities: '영업 기록', activities: '연락 이력' };
  const contactFieldTypes = {
    email: { type: 'email', max: 254 },
    phone: { type: 'tel', max: 120 },
    form: { type: 'url', max: 2000, placeholder: 'https://' },
    sns: { type: 'text', max: 2000, placeholder: 'URL 또는 계정' },
    messenger: { type: 'text', max: 2000, placeholder: 'URL 또는 계정' },
    fax: { type: 'tel', max: 120 },
    web: { type: 'url', max: 2000, placeholder: 'https://' },
    other: { type: 'text', max: 2000 }
  };
  const taxonomyFields = {
    organizer: { label: '주최자 분류', name: 'organizerCategoryId', unspecified: '주최자 미분류', suffix: '곳' },
    event: { label: '행사 형식', name: 'eventCategoryId', unspecified: '행사 형식 미정', suffix: '건' }
  };
  const taxonomyLevels = ['대분류', '중분류', '세분류'];
  // One simple stage per customer. Each covers these stored statuses; a change writes the first one.
  const stageGroups = {
    '미발송': ['미접촉'], '발송함': ['연락 완료'], '회신': ['회신'],
    '상담 중': ['답사 협의', '답사 완료', '견적 발송', '예약 확정', '행사 완료', '재문의'], '종료': ['종료', '보류']
  };
  const stageTones = { '미발송': 'base', '발송함': 'active', '회신': 'active', '상담 중': 'good', '종료': 'base' };
  const stageOf = (status) => Object.keys(stageGroups).find((stage) => stageGroups[stage].includes(status)) || '미발송';
  // The sales record a customer's mail and stage live on. Customers without one get it on their first save.
  const recordTitle = '제안서 발송';
  const defaults = {
    statuses: Object.values(stageGroups).flat(),
    priorityOptions: ['높음', '보통', '낮음'],
    venueOptions: ['미정', '건대 1호점', '건대 2호점', '건대 1·2호점'],
    leadTypes: ['신규', '재문의', '재예약']
  };
  let catalog = defaults;
  let taxonomy = null;
  let taxonomyRequest = null;
  let page = 0;
  let lastPage = 0;
  let listRequest = 0;
  let detailRequest = 0;
  let detail = null;
  // The detail view: one of the four tabs, or 'customer' for the customer form (editing, or a new customer).
  let tab = 'customer';
  let returnTab = 'timeline';
  let opportunityId = '';
  let editingStage = false;
  // Customers picked in the list for proposal drafts, kept across pages: id → name.
  const picked = new Map();
  let pageItems = [];
  let templates = null;
  let composing = false;
  let composeResult = '';
  let historyId = '';
  let editingHistory = false;
  let contactEditorId = null;
  let permissionEditor = '';
  const replyBodies = new Map();
  let dirty = false;
  let pane = 'customers';
  let mailToday = null;
  let countsRequest = 0;
  let countsAt = 0;
  let saving = false;
  let importFileVersion = 0;
  let importBatches = [];
  let importing = false;

  view.innerHTML = `
    <header class="adm-head sc-head">
      <div><h1>고객·영업</h1><p class="small muted">고객에게 제안서 메일을 보내고, 회신과 다음 연락을 한곳에서 관리합니다.</p></div>
      <div class="sc-actions">
        <details class="sc-more">
          <summary class="btn btn-light">더보기</summary>
          <div class="sc-more-menu" aria-label="고객·영업 도구">
            <button type="button" class="btn btn-light" data-crm-action="refresh">목록 새로고침</button>
            <button type="button" class="btn btn-light" data-crm-action="taxonomy">분류 기준</button>
            <button type="button" class="btn btn-light sc-import-toggle" aria-controls="sc-import-panel" aria-expanded="false">기존 목록 가져오기</button>
            <button type="button" class="btn btn-light" data-crm-action="mail-settings">메일 발신 설정</button>
          </div>
        </details>
        <button type="button" class="btn btn-primary" data-crm-action="new-customer">고객 추가</button>
      </div>
    </header>
    <div class="sc-alerts" data-crm-alerts role="alert" tabindex="-1" hidden></div>
    <div class="sc-today" data-crm-today role="group" aria-label="오늘 할 일" hidden></div>
    <nav class="sc-page-tabs" aria-label="고객·영업 화면" data-crm-panes></nav>
    <div data-crm-pane="customers">
    <div class="sc-summary" data-crm-summary role="group" aria-label="영업 현황 필터"></div>
    <section class="adm-card sc-board" aria-labelledby="sc-list-heading">
      <div class="sc-board-head">
        <div class="sc-list-heading"><h2 id="sc-list-heading">고객 목록</h2><span class="small muted" data-crm-result role="status"></span></div>
      </div>
      <div class="sc-import-controls" id="sc-import-panel" hidden>
        <label>기존 고객 목록 JSON<input class="input" type="file" data-crm-import-file accept=".json,application/json"></label>
        <button class="btn btn-primary btn-sm" type="button" data-crm-action="import" disabled>목록 가져오기</button>
        <p class="sc-message" data-crm-import-notice role="status" hidden></p>
      </div>
      <form class="sc-filters" data-crm-form="filters">
        <div class="sc-search-row">
          <label>고객 검색<input class="input" name="q" type="search" maxlength="120" placeholder="고객명·기관·부서·행사·이메일"></label>
          <button type="submit" class="btn btn-light">조회</button>
        </div>
        <div class="sc-list-tools">
          ${picker('정렬', 'sort', Object.entries(sortLabels), '')}
          ${picker('한 페이지', 'limit', pageSizes.map((size) => [String(size), `${size}곳`]), String(pageSize()))}
        </div>
        <div class="sc-filter-panel" role="group" aria-labelledby="sc-filter-heading">
          <h3 id="sc-filter-heading">분류·진행 필터</h3>
          <div class="sc-filter-fields">
            <label>고객 유형<select class="select" name="type"><option value="">전체 유형</option><option value="agency">대행사</option><option value="direct">직접 고객</option></select></label>
            <label>진행 상태<select class="select" name="status"></select></label>
            ${picker('연락 채널', 'contactCoverage', [['', '전체'], ...Object.entries(contactCoverageLabels)], '')}
            ${picker('메일 상태', 'mail', [['', '전체'], ...Object.entries(mailFilterLabels)], '')}
            <label class="sc-check"><input type="checkbox" name="due"> 오늘까지 연락</label>
            <label class="sc-check"><input type="checkbox" name="priority"> 우선 연락만</label>
          </div>
          <div class="sc-filter-taxonomies" data-crm-taxonomy-filters>
            ${taxonomyFieldsHtml('organizer', '', true)}
            ${taxonomyFieldsHtml('event', '', true)}
          </div>
          <p class="sc-meta sc-filter-caption" data-crm-filter-caption></p>
          <p class="sc-message" data-crm-taxonomy-message role="status" hidden></p>
        </div>
      </form>
      <div class="sc-active-filters" data-crm-active-filters aria-label="적용된 필터" hidden></div>
      <div class="sc-pickbar" data-crm-pickbar role="group" aria-label="제안서 메일 보낼 고객"></div>
      <p class="sc-message" data-crm-list-message role="alert" hidden></p>
      <div class="sc-customers" data-crm-customers aria-busy="false"></div>
      <nav class="sc-pagination" aria-label="고객 목록 페이지">
        <button type="button" class="btn btn-light btn-sm" data-crm-action="prev" disabled>이전</button>
        <span class="small muted" data-crm-page></span>
        <button type="button" class="btn btn-light btn-sm" data-crm-action="next" disabled>다음</button>
      </nav>
    </section>
    </div>
    <section class="sc-mail-pane" data-crm-pane="mail" aria-label="메일 발송·회신함" hidden></section>
    <dialog class="sc-dialog sc-customer-dialog adm-pop adm-pop-drawer" aria-labelledby="sc-dialog-title">
      <div class="sc-dialog-head"><div><h2 id="sc-dialog-title">고객 상세</h2><p class="small muted" data-crm-caption></p></div>
        <div class="sc-dialog-actions"><button class="btn btn-light btn-sm sc-edit-button" type="button" data-crm-action="edit-customer" hidden><span aria-hidden="true">✎</span> 정보 수정</button>
        <button class="btn btn-light btn-sm" type="button" data-crm-action="close">닫기</button></div></div>
      <div class="sc-dialog-main" data-crm-dialog-main></div>
    </dialog>
    <dialog class="sc-dialog sc-taxonomy-dialog adm-pop adm-pop-drawer" aria-labelledby="sc-taxonomy-title">
      <div class="sc-dialog-head"><div><h2 id="sc-taxonomy-title">분류 기준</h2><p class="small muted">상위 분류의 숫자는 하위 분류를 포함합니다.</p></div><button class="btn btn-light btn-sm" type="button" data-crm-action="close-taxonomy">닫기</button></div>
      <div class="sc-dialog-main" data-crm-taxonomy-catalog></div>
    </dialog>`;

  const filterForm = select('[data-crm-form="filters"]');
  const dialog = select('.sc-customer-dialog');
  // The mail preview pins itself just below the dialog's sticky header, whatever height the title wraps to.
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(([entry]) => dialog.style.setProperty('--sc-head-h', `${Math.ceil(entry.target.offsetHeight)}px`))
      .observe(dialog.querySelector('.sc-dialog-head'));
  }
  const dialogMain = select('[data-crm-dialog-main]');
  const taxonomyDialog = select('.sc-taxonomy-dialog');
  const importPanel = select('#sc-import-panel');
  const importToggle = select('.sc-import-toggle');
  renderPaneTabs();

  importToggle.addEventListener('click', () => {
    const opening = importPanel.hidden;
    importPanel.hidden = !opening;
    importToggle.setAttribute('aria-expanded', String(opening));
    importToggle.textContent = opening ? '목록 가져오기 닫기' : '기존 목록 가져오기';
    if (opening) importPanel.scrollIntoView({ block: 'nearest' });
  });

  // The header "더보기" menu closes after a choice, on Escape and when clicking elsewhere.
  const moreMenu = select('.sc-more');
  moreMenu.addEventListener('click', (event) => {
    if (event.target.closest('.sc-more-menu button')) moreMenu.open = false;
  });
  moreMenu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && moreMenu.open) {
      moreMenu.open = false;
      moreMenu.querySelector('summary').focus();
    }
  });
  document.addEventListener('click', (event) => {
    if (moreMenu.open && !moreMenu.contains(event.target)) moreMenu.open = false;
  });

  function options(values, selected) {
    return values.map((item) => {
      const [value, label] = Array.isArray(item) ? item : [item, item];
      return `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`;
    }).join('');
  }

  function categoryTrail(axis, id, nodes = taxonomy?.taxonomies?.[axis] || []) {
    if (!id || id === 'unclassified') return [];
    for (const node of nodes) {
      if (node.id === id) return [node];
      const rest = node.children?.length ? categoryTrail(axis, id, node.children) : [];
      if (rest.length) return [node, ...rest];
    }
    return [];
  }

  function categoryLabel(axis, id) {
    return categoryTrail(axis, id).map((node) => node.label).join(' › ');
  }

  function taxonomyOptions(axis, nodes, level, filter, value) {
    const empty = level === 0
      ? filter ? '전체' : taxonomyFields[axis].unspecified
      : filter ? '상위 분류 전체' : '선택하지 않음';
    const choices = [['', empty]];
    if (filter && level === 0) choices.push(['unclassified', taxonomyFields[axis].unspecified]);
    return options([...choices, ...nodes.map((node) => [node.id, node.label])], value);
  }

  function taxonomyFieldsHtml(axis, value, filter = false) {
    const field = taxonomyFields[axis];
    const path = categoryTrail(axis, value);
    const nodesByLevel = [taxonomy?.taxonomies?.[axis] || [], path[0]?.children || [], path[1]?.children || []];
    return `<fieldset class="sc-taxonomy-picker sc-wide" data-crm-taxonomy="${axis}"${filter ? ' data-crm-taxonomy-filter' : ''}>
      <legend>${field.label}</legend>
      <div class="sc-taxonomy-levels">
        ${taxonomyLevels.map((label, i) => `<label>${label}<select class="select" aria-label="${field.label} ${label}" data-crm-taxonomy-level="${i}"${nodesByLevel[i].length ? '' : ' disabled'}>
          ${taxonomyOptions(axis, nodesByLevel[i], i, filter, i === 0 && value === 'unclassified' ? value : path[i]?.id)}</select></label>`).join('')}
      </div>
      <input type="hidden" name="${field.name}" value="${esc(value || '')}">
    </fieldset>`;
  }

  function updateTaxonomyField(fieldset, changed) {
    const axis = fieldset.dataset.crmTaxonomy;
    const filter = fieldset.hasAttribute('data-crm-taxonomy-filter');
    const levels = Array.from(fieldset.querySelectorAll('[data-crm-taxonomy-level]'));
    const index = Number(changed.dataset.crmTaxonomyLevel);
    const chosen = levels.map((control, i) => i <= index ? control.value : '');
    let nodes = taxonomy?.taxonomies?.[axis] || [];
    let value = '';
    levels.forEach((control, i) => {
      if (i > index) {
        control.disabled = !nodes.length;
        control.innerHTML = taxonomyOptions(axis, nodes, i, filter, '');
      }
      if (chosen[i]) value = chosen[i];
      nodes = nodes.find((node) => node.id === chosen[i])?.children || [];
    });
    fieldset.querySelector('[type="hidden"]').value = value;
  }

  function activeFilters() {
    const controls = filterForm.elements;
    const chips = [];
    if (controls.type.value) chips.push(['type', types[controls.type.value]]);
    if (controls.status.value) chips.push(['status', controls.status.value]);
    if (controls.contactCoverage.value) chips.push(['contactCoverage', contactCoverageLabels[controls.contactCoverage.value]]);
    if (controls.due.checked) chips.push(['due', '오늘까지 연락']);
    if (controls.mail.value) chips.push(['mail', mailFilterLabels[controls.mail.value]]);
    if (controls.priority.checked) chips.push(['priority', '우선 연락만']);
    for (const [axis, field] of Object.entries(taxonomyFields)) {
      const value = controls[field.name].value;
      if (!value) continue;
      const label = value === 'unclassified' ? field.unspecified : categoryLabel(axis, value) || field.label;
      chips.push([field.name, label]);
    }
    select('[data-crm-filter-caption]').textContent = '행사 형식은 고객의 개최 이력과 영업 기록에서 함께 찾습니다.';
    const container = select('[data-crm-active-filters]');
    const focused = container.contains(document.activeElement) ? document.activeElement.dataset.crmClearFilter : '';
    container.hidden = !chips.length;
    container.innerHTML = chips.map(([id, label]) => `<button type="button" class="sc-filter-chip"
      data-crm-clear-filter="${id}" aria-label="${esc(label)} 필터 해제">${esc(label)} <span aria-hidden="true">×</span></button>`).join('');
    if (focused) {
      const buttons = Array.from(container.children);
      (buttons.find((button) => button.dataset.crmClearFilter === focused) || buttons[0] || filterForm.elements.q).focus();
    }
  }

  function taxonomyCounts(axis, id, scope) {
    const field = taxonomyFields[axis];
    const kind = axis === 'organizer' ? 'organizer' : scope;
    const unclassified = { organizer: 'unclassifiedOrganizer', event: 'unclassifiedEvent', history: 'unclassifiedHistory' };
    const count = id === 'unclassified'
      ? taxonomy?.counts?.[unclassified[kind]]
      : taxonomy?.counts?.[kind]?.[id];
    return `${(Number(count) || 0).toLocaleString('ko-KR')}${field.suffix}`;
  }

  function taxonomyCountLabel(axis, id) {
    if (axis === 'organizer') return taxonomyCounts(axis, id);
    return `개최 이력 ${taxonomyCounts(axis, id, 'history')}`;
  }

  function taxonomyTree(axis, nodes) {
    return `<ul class="sc-taxonomy-tree">${nodes.map((node) => {
      const counts = `<span class="sc-taxonomy-count">${taxonomyCountLabel(axis, node.id)}</span>`;
      return node.children?.length
        ? `<li><details><summary><span>${esc(node.label)}</span>${counts}</summary>${taxonomyTree(axis, node.children)}</details></li>`
        : `<li><div><span>${esc(node.label)}</span>${counts}</div></li>`;
    }).join('')}</ul>`;
  }

  function renderTaxonomyCatalog() {
    const container = select('[data-crm-taxonomy-catalog]');
    if (!taxonomy) {
      container.innerHTML = '<p class="sc-empty small">분류 기준을 불러오지 못했습니다. 다시 열어 주세요.</p>';
      return;
    }
    container.innerHTML = Object.entries(taxonomyFields).map(([axis, field]) => `<section class="sc-catalog-section">
      <h3>${field.label} <span class="sc-meta">${axis === 'organizer' ? '고객 수' : '개최 이력 건수'}</span></h3>
      <p class="sc-taxonomy-unclassified">${field.unspecified} <strong>${taxonomyCountLabel(axis, 'unclassified')}</strong></p>
      ${taxonomyTree(axis, taxonomy.taxonomies[axis])}
    </section>`).join('');
  }

  function loadTaxonomy(refresh = false) {
    if (taxonomyRequest) return taxonomyRequest;
    if (taxonomy && !refresh) return Promise.resolve();
    const message = select('[data-crm-taxonomy-message]');
    taxonomyRequest = admin.A(`${endpoint}/taxonomy`).then((data) => {
      if (!Array.isArray(data?.taxonomies?.organizer) || !Array.isArray(data?.taxonomies?.event)) {
        throw new Error('분류 목록을 확인할 수 없습니다.');
      }
      if (!taxonomy) {
        taxonomy = data;
        view.querySelectorAll('[data-crm-taxonomy]').forEach((fieldset) => {
          const value = fieldset.querySelector('[type="hidden"]').value;
          fieldset.outerHTML = taxonomyFieldsHtml(fieldset.dataset.crmTaxonomy, value, fieldset.hasAttribute('data-crm-taxonomy-filter'));
        });
      } else {
        taxonomy = data;
      }
      notice(message, '');
    }).catch((err) => {
      if (!admin.guard(err)) notice(message, err.message || '분류 기준을 불러오지 못했습니다.');
    }).finally(() => { taxonomyRequest = null; });
    return taxonomyRequest;
  }

  function refreshStatusOptions() {
    const control = filterForm.elements.status;
    control.innerHTML = options([['', '전체 상태'], ...Object.keys(stageGroups)], control.value);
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

  function tag(status) {
    const stage = stageOf(status || '미접촉');
    return `<span class="sc-badge sc-badge-${stageTones[stage]}"${status && status !== stageGroups[stage][0] ? ` title="${esc(status)}"` : ''}>${esc(stage)}</span>`;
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
    const by = counts.byGroup || {};
    const summary = select('[data-crm-summary]');
    const focused = summary.contains(document.activeElement) ? document.activeElement.dataset.crmSummaryFilter : '';
    const entries = [
      ['all', '전체 고객', counts.customers || 0, !status && !due],
      ...['미발송', '발송함', '회신', '상담 중'].map((stage) => [stage, stage, by[stage] || 0, status === stage && !due])
    ];
    // 요약은 위쪽 '오늘 할 일' 한 줄에만 둡니다(2026-12-16). 여기는 단계별로 거르는 작은 칩 줄입니다.
    // '오늘까지 연락'은 '연락할 고객', '발송 가능 초안'은 오늘 할 일 줄에 있습니다.
    const hints = { 미발송: '아직 메일을 보내지 않은 고객입니다. 이메일이나 초안이 없는 곳도 포함합니다.' };
    summary.innerHTML = entries.map(([key, title, count, active]) =>
      `<button type="button" class="sc-stat" data-crm-summary-filter="${esc(key)}" aria-pressed="${active}"${hints[key] ? ` title="${esc(hints[key])}"` : ''}><span>${esc(title)}</span><strong>${esc(Number(count).toLocaleString('ko-KR'))}</strong></button>`
    ).join('');
    if (focused) Array.from(summary.children).find((button) => button.dataset.crmSummaryFilter === focused)?.focus();
  }

  // The "오늘 할 일" line: each number opens the list or mail screen where that work is done.
  function renderToday(counts) {
    const today = select('[data-crm-today]');
    const focused = today.contains(document.activeElement) ? document.activeElement.dataset.crmToday : '';
    const mail = mailToday;
    const items = [['due', '연락할 고객', counts.due || 0, '']];
    if (mail) {
      items.push(
        ['replies', '미처리 회신', mail.openReplies, mail.openReplies ? 'reply' : ''],
        ['scheduled', '오늘 예약 메일', mail.scheduledToday, '', `오늘 ${mail.usedToday}/${mail.dailyLimit}통`],
        ['attention', '메일 확인 필요', mail.attention, mail.attention ? 'warn' : '']
      );
      if (mail.readyToSend !== undefined) items.push(['ready', '발송 가능 초안', mail.readyToSend, '', '메일 발송 →']);
      if (mail.alerts?.length) items.unshift(['alerts', '메일 자동 발송 경고', mail.alerts.length, 'danger']);
    }
    renderAlerts(mail?.alerts || []);
    today.hidden = false;
    // 0건인 할 일은 숨기고, 하나도 없으면 한 줄 안내만 둡니다.
    const open = items.filter((item) => Number(item[2]) > 0);
    today.innerHTML = `<strong class="sc-today-title">오늘 할 일</strong>${open.length ? '' : '<span class="sc-meta">오늘 처리할 일이 없습니다.</span>'}${open.map(([key, label, count, tone, note]) =>
      `<button type="button" class="sc-today-item${tone ? ` sc-today-${tone}` : ''}" data-crm-today="${key}"><span>${esc(label)}</span> <strong>${esc(count)}</strong>${note ? ` <span class="sc-meta">${esc(note)}</span>` : ''}</button>`).join('')}`;
    if (focused) Array.from(today.querySelectorAll('[data-crm-today]')).find((item) => item.dataset.crmToday === focused)?.focus();
    renderPaneTabs();
  }

  // Problems that stop automatic mail (Gmail connection, the scheduled runner, unknown send results,
  // bounces) stay at the top of the screen until they are fixed.
  function renderAlerts(alerts) {
    const box = select('[data-crm-alerts]');
    box.hidden = !alerts.length;
    const bounces = alerts.some((item) => item.code === 'BOUNCE_SURGE');
    box.innerHTML = alerts.length ? `<strong>메일 자동 발송 확인 필요</strong><ul>${alerts.map((item) => `<li>${esc(item.text)}</li>`).join('')}</ul>
      <div class="sc-alert-actions">${bounces ? '<button type="button" class="btn btn-light btn-sm" data-crm-action="bounced-mail">반송 메일 보기</button><button type="button" class="btn btn-light btn-sm" data-crm-action="bounce-ack" title="지금까지의 반송은 경고에서 빼고, 새 반송이 많아지면 다시 알립니다.">반송 확인함</button>' : ''}<button type="button" class="btn btn-light btn-sm" data-crm-action="mail-settings">메일 발신 설정 열기</button></div>` : '';
  }

  function renderPaneTabs() {
    const replies = mailToday?.openReplies || 0;
    select('[data-crm-panes]').innerHTML = Object.entries(panes).map(([key, label]) =>
      `<button type="button" class="sc-page-tab" data-crm-pane-tab="${key}" aria-pressed="${pane === key}">${esc(label)}${key === 'replies' && replies ? ` <span class="sc-tab-count" aria-label="미처리 ${replies}건">${replies}</span>` : ''}</button>`).join('');
  }

  // Customers stay one pane; the mail and reply screens share the second, which the outreach script fills.
  function showPane(name, options = {}) {
    pane = panes[name] ? name : 'customers';
    select('[data-crm-pane="customers"]').hidden = pane !== 'customers';
    select('[data-crm-pane="mail"]').hidden = pane === 'customers';
    renderPaneTabs();
    window.dispatchEvent(new CustomEvent('megaspot:sales-pane', { detail: { pane, ...options } }));
  }

  function todayAction(key) {
    if (key === 'alerts') {
      const box = select('[data-crm-alerts]');
      box.scrollIntoView({ block: 'nearest' });
      return box.focus({ preventScroll: true });
    }
    const controls = filterForm.elements;
    if (key === 'due' || key === 'attention') {
      controls.status.value = '';
      controls.due.checked = key === 'due';
      controls.mail.value = key === 'attention' ? 'attention' : '';
      showPane('customers');
      refreshFilters();
    } else if (key === 'replies') showPane('replies');
    else showPane('mail', { group: key });
  }

  // Month/day in Korean time, e.g. 12/17.
  function monthDay(value) {
    const time = Date.parse(value || '');
    if (!Number.isFinite(time)) return '';
    const [, month, day] = new Date(time + 9 * 3600e3).toISOString().slice(0, 10).split('-');
    return `${Number(month)}/${Number(day)}`;
  }

  // One chip for where the opportunity's mail stands, most urgent state first.
  function mailState(opportunity) {
    const mail = opportunity.mail || {};
    const open = ['미접촉', '연락 완료'].includes(opportunity.status || '미접촉');
    if (mail.replyKind === 'unsubscribe') return ['수신거부', 'stop'];
    if (mail.replyKind === 'bounce') return ['반송', 'stop'];
    if (mail.replyOpen) return [`회신 ${monthDay(mail.replyAt)} · 미처리`, 'reply'];
    if (mail.replyKind === 'reply') return [`회신 ${monthDay(mail.replyAt)}`, 'good'];
    if (mail.uncertain) return ['발송 결과 확인 필요', 'warn'];
    if (mail.nextStep) {
      const next = `${mail.nextStep}차 ${monthDay(mail.nextAt)}`;
      return mail.sentStep
        ? [`${mail.sentStep}차 ✓ → ${next}`, 'active', `${mail.sentStep}차 발송 완료, ${mail.nextStep}차 ${monthDay(mail.nextAt)} 발송 예정`]
        : [`${next} 예약`, 'active', `${mail.nextStep}차 메일 ${monthDay(mail.nextAt)} 발송 예약`];
    }
    if (mail.sentStep) return [`${mail.sentStep}차 발송 ${monthDay(mail.sentAt)}`, 'base'];
    if (opportunity.sendState) return [opportunity.sendState, 'base'];
    if (!open) return null;
    if (mail.access === 'blocked') return ['발송 차단', 'stop'];
    if (mail.access === 'allowed') return ['메일 발송 가능', 'base'];
    return null;
  }

  function mailChip(opportunity) {
    const state = opportunity.id ? mailState(opportunity) : null;
    return state ? `<span class="sc-mail sc-mail-${state[1]}"${state[2] ? ` title="${esc(state[2])}"` : ''}>${esc(state[0])}</span>` : '';
  }

  function customerRow(item) {
    const opportunity = item.opportunity || {};
    const matched = item.matchedEvent || {};
    const nextDate = opportunity.nextContactDate;
    const organizer = categoryLabel('organizer', item.organizerCategoryId) || taxonomyFields.organizer.unspecified;
    const meta = [types[item.type], item.parentOrganization, item.organizationUnit, item.region].filter(Boolean).join(' · ');
    const event = matched.id
      ? [matched.title, categoryLabel('event', matched.eventCategoryId)].filter(Boolean).join(' · ')
      : item.representativeEvent || '';
    const next = nextDate ? `<span class="sc-date${nextDate <= today() ? ' sc-due' : ''}">다음 연락 ${esc(fmtDate(nextDate))}</span>` : '';
    const automatic = /\s*\(자동 예약\)$/.test(opportunity.nextAction || '');
    const actionText = (opportunity.nextAction || '').replace(/\s*\(자동 예약\)$/, '');
    const nextAction = actionText ? `<span class="sc-meta">${esc(actionText)}${automatic ? ' <span class="sc-auto" title="메일 자동화가 넣은 일정">자동</span>' : ''}</span>` : '';
    const empty = '<span class="sc-customer-placeholder" aria-hidden="true">—</span>';
    return `<li><label class="sc-pick"><input type="checkbox" data-crm-pick value="${esc(item.id)}"${picked.has(item.id) ? ' checked' : ''} aria-label="${esc(item.name)} 선택"></label><button class="sc-customer" type="button" data-crm-customer="${esc(item.id)}" data-crm-opportunity="${esc(opportunity.id || '')}" data-crm-matched-event="${esc(matched.id || '')}">
      <span class="sc-customer-main"><strong>${esc(item.name)}</strong>${meta ? `<span class="sc-meta">${esc(meta)}</span>` : ''}</span>
      <span class="sc-customer-organizer sc-meta">${esc(organizer)}</span>
      <span class="sc-customer-event sc-event">${event ? esc(event) : empty}</span>
      <span class="sc-customer-status">${tag(opportunity.status || '미접촉')}${opportunity.priority === '높음' ? '<span class="sc-priority">우선 연락</span>' : ''}${mailChip(opportunity)}</span>
      <span class="sc-customer-next">${next || nextAction ? next + nextAction : empty}</span>
    </button></li>`;
  }

  // The bar above the list: pick customers (across pages), choose a template and make their proposal drafts.
  function renderPickbar() {
    const bar = select('[data-crm-pickbar]');
    const focused = bar.contains(document.activeElement) ? document.activeElement.dataset.crmAction || document.activeElement.name : '';
    const onPage = pageItems.filter((item) => picked.has(item.id)).length;
    const allOnPage = pageItems.length > 0 && onPage === pageItems.length;
    const list = templates || [];
    const chooser = !picked.size ? '' : templates === null
      ? '<span class="sc-meta">템플릿을 불러오는 중입니다.</span>'
      : list.length
        ? `<label class="sc-pick-template">템플릿<select class="select" name="composeTemplate">${options(list.map((item) => [item.id, `${item.name} (${templateSteps(item)})`]), '')}</select></label>
          <button type="button" class="btn btn-primary btn-sm" data-crm-action="compose"${composing ? ' disabled' : ''}>제안서 메일 초안 만들기</button>`
        : '<span class="sc-meta">저장된 템플릿이 없습니다.</span> <button type="button" class="linkish" data-crm-action="open-templates">템플릿 만들기</button>';
    bar.classList.toggle('sc-pickbar-active', picked.size > 0 || Boolean(composeResult));
    // The list header's box mirrors this page: checked when all are picked, mixed when some are.
    const pageBox = view.querySelector('[data-crm-pick-all]');
    if (pageBox) {
      pageBox.checked = allOnPage;
      pageBox.indeterminate = onPage > 0 && !allOnPage;
    }
    bar.innerHTML = `<div class="sc-pickbar-row">
        <button type="button" class="btn btn-light btn-sm" data-crm-action="pick-page"${pageItems.length ? '' : ' disabled'}>${allOnPage ? '이 페이지 선택 해제' : '이 페이지 모두 선택'}</button>
        <strong class="sc-pick-count" role="status">${picked.size ? `${picked.size}곳 선택` : '제안서를 보낼 고객을 체크하세요'}</strong>
        ${picked.size ? '<button type="button" class="linkish" data-crm-action="pick-clear">선택 해제</button>' : ''}
        ${chooser}
      </div>
      ${composeResult ? `<div class="sc-pick-result" role="status">${composeResult}</div>` : ''}`;
    if (focused) (bar.querySelector(`[data-crm-action="${focused}"]`) || bar.querySelector(`[name="${focused}"]`))?.focus();
    if (picked.size && templates === null) loadTemplates();
  }

  function templateSteps(template) {
    const steps = (template.followups || []).map((item) => item.step);
    return ['1', ...steps].join('·') + '차';
  }

  async function loadTemplates() {
    if (loadTemplates.running) return;
    loadTemplates.running = true;
    try {
      templates = (await admin.A(`${endpoint}/outreach`)).templates || [];
    } catch (err) {
      if (admin.guard(err)) return;
      templates = [];
      snackbar(err.message || '템플릿을 불러오지 못했습니다.');
    } finally {
      loadTemplates.running = false;
    }
    renderPickbar();
  }

  function pick(id, on) {
    const item = pageItems.find((row) => row.id === id);
    if (on) picked.set(id, item?.name || id);
    else picked.delete(id);
    composeResult = '';
    renderPickbar();
  }

  async function compose() {
    const templateId = select('[data-crm-pickbar] [name="composeTemplate"]')?.value;
    if (composing || !templateId || !picked.size) return;
    if (picked.size > 100) return snackbar('한 번에 100곳까지 만들 수 있습니다. 선택을 줄여 주세요.');
    composing = true;
    renderPickbar();
    try {
      const result = await admin.A(`${endpoint}/outreach/drafts/compose`, { method: 'POST', body: { customerIds: [...picked.keys()], templateId } });
      const made = result.created + result.filled;
      const reasons = {};
      for (const item of result.skipped || []) (reasons[item.reason] ||= []).push(item.name || item.customerId);
      composeResult = `<p><strong>초안 ${made}곳을 만들었습니다.</strong>${made ? ' 메일 발송 탭에서 내용을 확인하고 예약하세요.' : ''}</p>
        ${Object.entries(reasons).map(([reason, names]) => `<p class="sc-meta">건너뜀 · ${esc(reason)} ${names.length}곳: ${esc(names.slice(0, 5).join(', '))}${names.length > 5 ? ` 외 ${names.length - 5}곳` : ''}</p>`).join('')}
        ${made ? '<button type="button" class="btn btn-primary btn-sm" data-crm-action="review-drafts">메일 발송에서 검토하기</button>' : ''}`;
      picked.clear();
      window.dispatchEvent(new CustomEvent('megaspot:sales-outreach-changed'));
    } catch (err) {
      if (!admin.guard(err)) snackbar(err.message || '초안을 만들지 못했습니다.');
    } finally {
      composing = false;
      renderPickbar();
    }
  }

  async function loadList() {
    const request = ++listRequest;
    const list = select('[data-crm-customers]');
    const result = select('[data-crm-result]');
    const error = select('[data-crm-list-message]');
    const previous = select('[data-crm-action="prev"]');
    const next = select('[data-crm-action="next"]');
    const controls = filterForm.elements;
    const query = new URLSearchParams({
      q: controls.q.value.trim(), type: controls.type.value,
      status: controls.status.value, due: controls.due.checked ? '1' : '',
      contactCoverage: controls.contactCoverage.value, priority: controls.priority.checked ? 'high' : '', mail: controls.mail.value,
      organizerCategoryId: controls.organizerCategoryId.value,
      eventCategoryId: controls.eventCategoryId.value,
      page: String(page), limit: controls.limit.value || '20', sort: controls.sort.value
    });
    try { window.localStorage.setItem(pageSizeKey, controls.limit.value); } catch { /* private mode */ }
    activeFilters();
    notice(error, '');
    setBusy(list, true);
    list.innerHTML = '<p class="sc-empty small">고객을 불러오는 중입니다.</p>';
    result.textContent = '';
    previous.disabled = true;
    next.disabled = true;
    try {
      const [data] = await Promise.all([admin.A(`${endpoint}?${query}`), loadTaxonomy()]);
      if (request !== listRequest) return;
      catalog = Object.fromEntries(Object.keys(defaults).map((key) => [key, Array.isArray(data[key]) && data[key].length ? data[key] : defaults[key]]));
      refreshStatusOptions();
      countsAt = Date.now();
      mailToday = data.mailToday || null;
      summaryButtons(data.counts || {});
      renderToday(data.counts || {});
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
      pageItems = data.items || [];
      list.innerHTML = data.items?.length ? `
        <div class="sc-customer-head"><label class="sc-pick"><input type="checkbox" data-crm-pick-all aria-label="이 페이지 고객 모두 선택"></label><div class="sc-customer-columns" aria-hidden="true"><span>고객</span><span>주최자 분류</span><span>대표 행사</span><span>진행 상태</span><span>다음 연락</span></div></div>
        <ul class="sc-customer-rows" role="list">${data.items.map(customerRow).join('')}</ul>` : '<p class="sc-empty small">조건에 맞는 고객이 없습니다.</p>';
      renderPickbar();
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

  // Associations, foundations and cooperatives host their own events, so they are direct customers and get
  // the C template. A company whose name merely contains 협회, such as (주)…협회컨설팅, is not flagged.
  function looksLikeGroup(name = '') {
    return /협회|\(사\)|㈔|사단법인|재단|연합회|협의회|학회|조합|연맹/.test(name) && !/\(주\)|㈜|주식회사|\(유\)|유한회사/.test(name);
  }
  function groupAgencies(customers) {
    return customers.filter((customer) => customer.type === 'agency' && looksLikeGroup(customer.name));
  }

  function parseImport(value) {
    const customers = value?.customers;
    if (!Array.isArray(customers) || !customers.length || customers.length > 2000) throw new Error('고객 1~2,000곳이 담긴 JSON 파일을 선택해 주세요.');
    const ids = new Set();
    const batches = [];
    const encoder = new TextEncoder();
    const totals = { contacts: 0, events: 0, opportunities: 0, activities: 0 };
    let batch = [];
    let operations = 0;
    let size = 20;
    for (const customer of customers) {
      if (typeof customer?.id !== 'string' || !/^(?:MS-\d{3,8}|P-[A-F0-9]{12})$/.test(customer.id) || ids.has(customer.id) ||
          typeof customer.name !== 'string' || !customer.name.trim() || !Object.hasOwn(types, customer.type)) {
        throw new Error('고객 번호, 이름, 유형을 확인해 주세요.');
      }
      ids.add(customer.id);
      let count = 1;
      for (const [key, label] of Object.entries(importRecordLabels)) {
        const records = customer[key];
        if (records === undefined) continue;
        if (!Array.isArray(records)) throw new Error(`고객 ${customer.id}의 ${label} 목록을 확인해 주세요.`);
        for (const record of records) {
          if (typeof record?.id !== 'string' || !/^[a-z0-9-]{1,64}$/i.test(record.id) || !record.id.startsWith(`${customer.id}-`) ||
              (record.customerId !== undefined && record.customerId !== customer.id) || ids.has(record.id)) {
            throw new Error(`고객 ${customer.id}의 ${label} 번호 또는 소속 고객을 확인해 주세요.`);
          }
          if (key === 'contacts' && (!Object.hasOwn(contactChannels, record.channel) || typeof record.value !== 'string' || !record.value.trim())) {
            throw new Error(`고객 ${customer.id}의 연락 채널 유형과 값을 확인해 주세요.`);
          }
          ids.add(record.id);
        }
        count += records.length;
        totals[key] += records.length;
      }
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
    return { batches, total: customers.length, totals, groups: groupAgencies(customers) };
  }

  function importRecordSummary(totals) {
    return Object.entries(importRecordLabels).map(([key, label]) => `${label} ${totals[key]}건`).join(' · ');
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
      const groups = parsed.groups.map((customer) => customer.name.trim());
      notice(message, `가져오기 대상 고객 ${parsed.total}곳 · ${importRecordSummary(parsed.totals)}${groups.length
        ? `\n확인 필요: 유형이 ‘대행사’인데 이름이 협회·법인·조합인 곳 ${groups.length}곳 (${groups.slice(0, 5).join(', ')}${groups.length > 5 ? ` 외 ${groups.length - 5}곳` : ''}). 직접 주최하는 단체라면 파일에서 type을 direct로 바꿔 주세요. 대행사 유형은 기본형(대행사) 문안을 받습니다.` : ''}`, groups.length ? 'warn' : 'info');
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
    const totals = { contacts: 0, events: 0, opportunities: 0, activities: 0 };
    importing = true;
    button.disabled = fileInput.disabled = true;
    try {
      for (const batch of importBatches) {
        notice(message, `${submitted}곳 확인 완료. 목록을 가져오고 있습니다.`, 'info');
        const result = await admin.A(`${endpoint}/import`, { method: 'POST', body: { customers: batch } });
        submitted += result.submitted;
        customers += result.inserted.customers;
        for (const key of Object.keys(totals)) totals[key] += result.inserted[key] ?? 0;
      }
      notice(message, `신규 고객 ${customers}곳 · 기존 고객 ${submitted - customers}곳 · ${importRecordSummary(totals)}`, 'success');
      importBatches = [];
      fileInput.value = '';
    } catch (err) {
      if (!admin.guard(err)) notice(message, `${submitted}곳까지 처리되었습니다. 신규 고객 ${customers}곳 · 기존 고객 ${submitted - customers}곳 · ${importRecordSummary(totals)}. ${err.message || '가져오기를 완료하지 못했습니다.'}`);
    } finally {
      importing = false;
      fileInput.disabled = false;
      button.disabled = !importBatches.length;
      if (admin.visible()) refreshFilters();
    }
  }

  function input(label, name, value, config = {}) {
    const { type = 'text', max = 200, required = false, wide = false, placeholder = '', inputMode = '' } = config;
    return `<label class="${wide ? 'sc-wide' : ''}">${esc(label)}<input class="input" type="${type}" name="${name}" value="${esc(value ?? '')}" ${type === 'number' ? 'min="1" max="100000"' : `maxlength="${max}"`}${required ? ' required' : ''}${placeholder ? ` placeholder="${esc(placeholder)}"` : ''}${inputMode ? ` inputmode="${inputMode}"` : ''}></label>`;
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
    return `<form class="sc-form" data-crm-form="customer" id="sc-customer-form">
      ${input('기관·브랜드명', 'name', customer.name, { required: true })}
      ${picker('고객 유형', 'type', Object.entries(types), customer.type || 'direct')}
      ${taxonomyFieldsHtml('organizer', customer.organizerCategoryId)}
      ${input('상위 기관', 'parentOrganization', customer.parentOrganization)}
      ${input('담당 부서·모임', 'organizationUnit', customer.organizationUnit)}
      ${input('전문 분야·추가 설명', 'category', customer.category)}
      ${input('소재 지역', 'region', customer.region)}
      ${input('공개 업무 이메일', 'email', customer.email, { type: 'email' })}
      ${input('공개 업무 전화', 'contactPhone', customer.phone, { inputMode: 'tel', max: 120 })}
      ${input('담당자 이름', 'contactName', customer.contactName)}
      ${input('담당 팀·직책', 'contactRole', customer.contactRole)}
      ${input('공식 홈페이지', 'websiteUrl', customer.websiteUrl, { type: 'url', max: 2048 })}
      ${input('업무 문의 페이지', 'contactUrl', customer.contactUrl, { type: 'url', max: 2048 })}
      ${input('연락처 출처', 'contactSourceUrl', customer.contactSourceUrl, { type: 'url', max: 2048 })}
      ${input('정보 확인일', 'verifiedAt', customer.verifiedAt, { type: 'date' })}
      <div class="sc-form-divider sc-wide"><h3>대표 행사와 근거</h3></div>
      ${input('대표 행사명', 'representativeEvent', customer.representativeEvent)}
      ${input('대표 행사 시기', 'representativeEventDate', customer.representativeEventDate, { placeholder: '예: 2026-10' })}
      ${input('대표 행사 출처', 'representativeEventUrl', customer.representativeEventUrl, { type: 'url', max: 2048 })}
      ${input('추가 조사 출처', 'sourceUrl', customer.sourceUrl, { type: 'url', max: 2048 })}
      ${textarea('조사·고객 메모', 'notes', customer.notes, 4, 5000)}
      ${customer.id ? `<div class="sc-form-foot sc-wide"><p class="sc-message" data-crm-form-message role="status" hidden></p>
        <button class="btn btn-light" type="button" data-crm-action="end-edit">취소</button><button class="btn btn-primary" type="submit">고객 정보 저장</button></div>`
        : formFooter('고객 등록')}
    </form>`;
  }

  function selectedOpportunity() {
    return detail?.opportunities?.find((item) => item.id === opportunityId) || {};
  }

  function activityForm() {
    return `<form class="sc-form" data-crm-form="activity">
      ${picker('기록 유형', 'direction', Object.entries(directions), 'outbound')}
      ${picker('연락 채널', 'channel', Object.entries(channels), 'email')}
      ${input('연락 일시', 'localAt', localTimeInput(), { type: 'datetime-local', required: true })}
      ${textarea('연락 내용·결과', 'note', '', 3, 3000, true)}
      ${input('원문·관련 자료 링크', 'link', '', { wide: true, type: 'url', max: 2048 })}
      ${formFooter('연락 기록 추가')}
    </form>`;
  }

  function outreach() {
    return detail.outreach || { jobs: [], replies: [], plans: {}, permissions: [], settings: {} };
  }

  function currentOpportunity() {
    return selectedOpportunity().id ? selectedOpportunity() : (detail.opportunities || [])[0] || {};
  }

  // Where each mail step of an opportunity stands: 1st mail from its jobs, 2nd/3rd from the follow-up plan.
  function mailSteps(opp) {
    const data = outreach();
    const jobs = data.jobs.filter((job) => job.opportunityId === opp.id);
    const jobById = new Map(jobs.map((job) => [job.id, job]));
    const first = jobs.find((job) => job.step === 1 && ['sent', 'scheduled', 'sending', 'uncertain'].includes(job.status)) || jobs.find((job) => job.step === 1);
    const steps = [];
    if (first) steps.push(stepState(1, first.status, first.sentAt || first.scheduledAt, first.errorCode));
    else steps.push({ step: 1, tone: 'base', text: '1차 미발송' });
    for (const plan of data.plans[opp.id]?.steps || []) {
      const job = jobById.get(plan.jobId);
      if (plan.status === 'sent') steps.push(stepState(plan.step, 'sent', job?.sentAt));
      else if (plan.status === 'queued') steps.push(stepState(plan.step, job?.status || 'scheduled', job?.scheduledAt, job?.errorCode));
      else if (plan.status === 'approved') steps.push({ step: plan.step, tone: 'active', text: `${plan.step}차 ⏳ 앞 메일 ${plan.delayDays}일 뒤` });
      else if (plan.status === 'planned') steps.push({ step: plan.step, tone: 'base', text: `${plan.step}차 계획(승인 전)` });
      else steps.push({ step: plan.step, tone: 'stop', text: `${plan.step}차 ✕ ${stopReasons[plan.cancelReason] || '취소'}` });
    }
    return steps;
  }

  function stepState(step, status, at, reason = '') {
    if (status === 'sent') return { step, tone: 'good', text: `${step}차 ✓ ${monthDay(at)}` };
    if (['scheduled', 'sending'].includes(status)) return { step, tone: 'active', text: `${step}차 ⏳ ${monthDay(at)}` };
    if (status === 'uncertain') return { step, tone: 'warn', text: `${step}차 확인 필요` };
    return { step, tone: 'stop', text: `${step}차 ✕ ${stopReasons[reason] || jobStates[status] || status}` };
  }

  function hasActiveFollowups(opp) {
    return (outreach().plans[opp.id]?.steps || []).some((step) => ['approved', 'queued'].includes(step.status));
  }

  function nextContactText(opp) {
    if (!opp.nextContactDate && !opp.nextAction) return '정하지 않음';
    const automatic = /\s*\(자동 예약\)$/.test(opp.nextAction || '');
    const action = (opp.nextAction || '').replace(/\s*\(자동 예약\)$/, '');
    return `${opp.nextContactDate ? `<strong class="sc-date${opp.nextContactDate <= today() ? ' sc-due' : ''}">${esc(fmtDate(opp.nextContactDate))}</strong> ` : ''}${esc(action)}${automatic ? ' <span class="sc-auto">자동</span>' : ''}`;
  }

  // Stage, next contact and a few notes, edited in place on the card.
  function stageForm(opp) {
    return `<form class="sc-form sc-stage-form" data-crm-form="stage">
      ${picker('진행 상태', 'stage', Object.keys(stageGroups), stageOf(opp.status || '미접촉'))}
      ${input('다음 연락일', 'nextContactDate', opp.nextContactDate, { type: 'date' })}
      ${input('다음 할 일', 'nextAction', opp.nextAction, { wide: true, max: 500 })}
      <label class="sc-check sc-wide"><input type="checkbox" name="priority" value="높음"${opp.priority === '높음' ? ' checked' : ''}> 우선 연락</label>
      ${textarea('영업 메모', 'notes', opp.notes, 3, 5000)}
      <div class="sc-form-foot sc-wide"><p class="sc-message" data-crm-form-message role="status" hidden></p>
        <button type="button" class="btn btn-light" data-crm-action="cancel-stage">취소</button><button class="btn btn-primary" type="submit">저장</button></div>
    </form>`;
  }

  // The card above the tabs: where this customer stands, its next contact and its mail sequence at a glance.
  // The summary above the tabs. It has the same two lines on every tab, so the tabs never move.
  function summaryBar(editing) {
    const opp = currentOpportunity();
    const customer = detail.customer;
    const replies = opp.id ? outreach().replies.filter((reply) => reply.opportunityId === opp.id) : [];
    const open = replies.filter((reply) => reply.kind === 'reply' && !reply.handledAt).length;
    const steps = opp.id ? mailSteps(opp) : [{ step: 1, tone: 'base', text: '1차 미발송' }];
    const contact = [customer.email && esc(customer.email), customer.phone && (telLink(customer.phone) || esc(customer.phone))].filter(Boolean).join('<span aria-hidden="true"> · </span>');
    return `<section class="sc-glance" aria-label="지금 상태">
      <div class="sc-glance-line">
        <span class="sc-glance-state">${tag(opp.status || '미접촉')}${opp.priority === '높음' ? '<span class="sc-priority">우선 연락</span>' : ''}</span>
        <span class="sc-glance-next"><span class="sc-meta">다음 연락</span> ${nextContactText(opp)}</span>
        <button type="button" class="btn btn-light btn-sm sc-glance-edit" data-crm-action="edit-stage" aria-expanded="${editingStage}"${editing ? ' disabled' : ''}>상태·다음 연락 수정</button>
      </div>
      <div class="sc-glance-line sc-glance-sub">
        <span class="sc-sequence" aria-label="메일 진행"><span class="sc-meta">메일</span>${steps.map((item, index) => `${index ? '<span class="sc-sequence-arrow" aria-hidden="true">→</span>' : ''}<span class="sc-mail sc-mail-${item.tone}">${esc(item.text)}</span>`).join('')}${open ? `<span class="sc-mail sc-mail-reply">회신 미처리 ${open}건</span>` : ''}</span>
        ${contact ? `<span class="sc-glance-contact">${contact}</span>` : ''}
      </div>
    </section>`;
  }

  // What used to sit on the status card: notes and linked inquiry or booking, at the top of the timeline.
  function statusNotes() {
    const opp = currentOpportunity();
    const links = [
      opp.inquiryRef && `<button type="button" class="linkish" data-crm-inquiry="${esc(opp.inquiryRef)}">문의 ${esc(opp.inquiryRef)} 열기</button>`,
      opp.bookingCode && `<button type="button" class="linkish" data-crm-booking="${esc(opp.bookingCode)}">예약 ${esc(opp.bookingCode)} 찾기</button>`
    ].filter(Boolean);
    if (!opp.notes && !links.length) return '';
    return `<div class="sc-status-notes">${opp.notes ? `<p><span class="sc-meta">영업 메모</span> ${esc(opp.notes)}</p>` : ''}${links.length ? `<div class="sc-links">${links.join('')}</div>` : ''}</div>`;
  }

  // Contact log, campaign mail that did not simply go out, and replies, newest first.
  function timelineView() {
    const data = outreach();
    const items = [
      ...(detail.activities || []).filter((item) => !String(item.id).startsWith('SA-SR-')).map((item) => ({
        at: item.at || item.createdAt, kind: item.direction === 'inbound' ? 'in' : item.direction === 'internal' ? 'note' : 'out',
        title: [directions[item.direction], channels[item.channel]].filter(Boolean).join(' · '), opportunityId: item.opportunityId,
        body: `<p>${esc(item.note)}</p>${externalLink(item.link, '원문·관련 자료')}`
      })),
      ...data.jobs.filter((job) => job.status !== 'sent').map((job) => ({
        at: job.scheduledAt, kind: ['failed', 'blocked', 'canceled'].includes(job.status) ? 'stop' : 'plan',
        title: `메일 ${job.step}차 · ${jobStates[job.status] || job.status}`, opportunityId: job.opportunityId,
        body: `<p>${esc(job.subject)}</p><span class="sc-meta">${esc(job.recipient)}${job.attachment ? ' · 제안서 첨부' : ''}${job.errorCode && stopReasons[job.errorCode] ? ` · ${esc(stopReasons[job.errorCode])}` : ''}</span>`
      })),
      ...data.replies.map((reply) => ({
        at: reply.receivedAt, kind: reply.kind === 'reply' ? 'in' : 'stop',
        title: `${replyKinds[reply.kind] || '회신'}${reply.kind === 'reply' ? (reply.handledAt ? ' · 처리 완료' : ' · 미처리') : ''}`, opportunityId: reply.opportunityId,
        body: `<p><strong>${esc(reply.subject || '(제목 없음)')}</strong></p>${reply.snippet ? `<p>${esc(reply.snippet)}</p>` : ''}
          ${replyBodies.has(reply.id) ? `<div class="sc-reply-body">${esc(replyBodies.get(reply.id) || '표시할 텍스트가 없습니다.')}</div>` : ''}
          <div class="sc-actions">${reply.kind === 'reply' ? `<button type="button" class="btn btn-light btn-sm" data-crm-action="reply-body" data-crm-id="${esc(reply.id)}">${replyBodies.has(reply.id) ? '원문 닫기' : '원문 보기'}</button>` : ''}
          ${reply.kind === 'reply' && !reply.handledAt ? `<button type="button" class="btn btn-light btn-sm" data-crm-action="reply-handled" data-crm-id="${esc(reply.id)}">처리 완료</button>` : ''}</div>`
      }))
    ].sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
    const marks = { in: '↙', out: '↗', note: '✎', plan: '⏳', stop: '✕' };
    return `<details class="sc-add-activity"><summary>+ 연락 기록 추가</summary>${activityForm()}</details>
      <ol class="sc-timeline" aria-label="연락·메일 타임라인">${items.map((item) => `<li class="sc-timeline-${item.kind}">
        <span class="sc-timeline-mark" aria-hidden="true">${marks[item.kind]}</span>
        <div><div class="sc-timeline-head"><strong>${esc(item.title)}</strong><span class="sc-meta">${esc(dateTime(item.at))}</span></div>${item.body}</div>
      </li>`).join('') || '<li class="sc-empty small">아직 기록된 연락이 없습니다.</li>'}</ol>`;
  }

  function mailFooter(attach) {
    const settings = outreach().settings || {};
    const proposal = settings.proposal || {};
    // Mirrors campaignGmailContent for a first mail: proposal links, business card, then the unsubscribe section.
    const link = attach && proposal.detailUrl
      ? `\n\n공간 소개 자료\n요약본 (PDF ${proposal.summarySize || ''}): ${proposal.summaryUrl}\n상세본 (PDF ${proposal.detailSize || ''}): ${proposal.detailUrl}` : '';
    const sender = settings.senderName ? `\n\n\n${settings.senderName}\n${settings.senderContact}` : '\n\n\n(발신자 정보 설정 필요)';
    return `${link}${sender}\n\n무료 수신거부 및 수신동의 철회\n(발송할 때 주소별 링크가 들어갑니다)`;
  }

  function updateMailPreview() {
    const form = select('[data-crm-form="mail"]');
    const preview = select('[data-crm-mail-preview]');
    if (!form || !preview) return;
    const subject = form.elements.subject.value.trim();
    const attach = select('[data-crm-attach]')?.checked ?? true;
    const proposal = outreach().settings?.proposal || {};
    preview.querySelector('[data-crm-preview-subject]').textContent = subject || '(제목 없음)';
    preview.querySelector('[data-crm-preview-attachment]').textContent = attach && proposal.detailUrl ? '첨부 없음 · 공간 제안서 링크 포함' : '첨부 없음 · 제안서 링크 없음';
    preview.querySelector('[data-crm-preview-body]').textContent = `${form.elements.body.value.trimEnd()}${mailFooter(attach)}`;
    select('[data-crm-action="copy-body"]').hidden = !form.elements.body.value.trim();
    updateGmailLink(subject, form.elements.body.value, attach);
  }

  // A Gmail compose window filled with this customer's first mail, for sending one by hand. Mail sent this way
  // is outside the automation: no send record, follow-ups or reply tracking, so the hint says so.
  function updateGmailLink(subject, body, attach) {
    const link = select('[data-crm-gmail]');
    const hint = select('[data-crm-gmail-hint]');
    if (!link || !hint) return;
    const address = String(detail.customer.email || '').trim().toLowerCase();
    const grant = outreach().permissions.find((item) => item.email === address) || {};
    const allowed = grant.status !== 'blocked';
    const footer = mailFooter(attach).replace('(발송할 때 주소별 링크가 들어갑니다)', '이 메일에 ‘수신거부’라고 회신해 주시면 더 보내지 않습니다.');
    let url = '';
    if (/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(address) && subject && body.trim()) {
      const compose = new URL('https://mail.google.com/mail/');
      compose.search = new URLSearchParams({ view: 'cm', fs: '1', to: address,
        su: subject, body: `${body.trimEnd()}${footer}` }).toString();
      url = compose.href;
    }
    const tooLong = url.length > 7500;
    link.hidden = !allowed || !url || tooLong;
    if (link.hidden) link.removeAttribute('href');
    else link.href = url;
    hint.textContent = !address ? '고객 정보에 대표 이메일이 없습니다.'
      : !allowed ? '대표 이메일이 수신거부·발송 차단 상태입니다.'
      : !url ? '제목과 본문을 저장하면 쓸 수 있습니다.'
      : tooLong ? '본문이 길어 Gmail 창으로 넘길 수 없습니다. 본문 복사를 써 주세요.'
      : 'Gmail 창에서 직접 보내는 메일은 발송 기록·후속 메일·회신 확인에 잡히지 않습니다. 보낸 뒤 타임라인에 연락 기록을 남겨 주세요.';
  }

  // The mail tab: first-mail text, proposal attachment, 2nd/3rd follow-up text and a preview of what the recipient sees.
  function mailView() {
    const opp = currentOpportunity();
    const jobs = outreach().jobs.filter((job) => job.opportunityId === opp.id);
    const started = jobs.some((job) => job.step === 1 && ['scheduled', 'sending', 'uncertain', 'sent'].includes(job.status));
    const plan = outreach().plans[opp.id] || { version: '', steps: [] };
    const byStep = new Map(plan.steps.map((step) => [step.step, step]));
    const locked = plan.steps.some((step) => ['approved', 'queued'].includes(step.status));
    const off = plan.switch === 'off';
    const followupFields = [2, 3].map((number) => {
      const current = byStep.get(number);
      if (off && current) {
        return `<div class="sc-wide sc-followup-fixed"><p class="sc-meta">${number}차 · 앞 메일 ${esc(current.delayDays)}일 뒤 · ${esc(current.status === 'sent' ? '발송 완료' : '꺼 둠')}</p><div class="sc-mail-text">${esc(current.body)}</div></div>`;
      }
      if (current && (locked || current.status === 'sent')) {
        return `<div class="sc-wide sc-followup-fixed"><p class="sc-meta">${number}차 · 앞 메일 ${esc(current.delayDays)}일 뒤 · ${esc(current.status === 'sent' ? '발송 완료' : '승인됨(고치려면 남은 후속 메일 취소)')}</p><div class="sc-mail-text">${esc(current.body)}</div></div>`;
      }
      return `${input(`${number}차 · 앞 메일 며칠 뒤`, `delay${number}`, current?.delayDays || '', { type: 'number', placeholder: number === 2 ? '3' : '7' })}
        ${textarea(`${number}차 본문 (같은 Gmail 대화에 답장으로 보냅니다)`, `body${number}`, current?.body || '', 4, 20000)}`;
    }).join('');
    const later = opp.id ? '' : '<p class="sc-meta">1차 문안을 저장하면 2·3차 후속 메일을 정할 수 있습니다.</p>';
    const attachOn = opp.attachProposal !== 0 && opp.attachProposal !== false;
    const switchHint = off ? '꺼 둔 상태입니다. 켜면 아래 계획을 다시 씁니다.'
      : plan.switch === 'on' ? (locked ? '켜져 있습니다. 끄면 예약·승인된 후속 메일도 보내지 않습니다.' : '켜져 있습니다. 1차와 함께 승인하면 보냅니다.')
      : '계획이 없습니다. 켜면 고객 유형 템플릿의 후속 문안으로 계획을 만듭니다.';
    return `<div class="sc-mail-layout">
        <div class="sc-mail-editor">
          <form class="sc-form" data-crm-form="mail">
            <div class="sc-section-head sc-wide"><h3>1차 메일</h3>${opp.lastSentAt ? `<span class="sc-meta">최근 발송 ${esc(dateTime(opp.lastSentAt))}</span>` : ''}</div>
            ${started ? '<p class="sc-meta sc-wide">1차 메일이 예약·발송됐습니다. 여기서 고쳐도 이미 승인한 메일은 바뀌지 않습니다.</p>' : ''}
            ${input('메일 제목', 'subject', opp.subject, { wide: true, max: 250 })}
            ${textarea('메일 본문', 'body', opp.body, 10, 20000)}
            <label class="sc-check sc-attach sc-wide"><input type="checkbox" name="attachProposal" data-crm-attach${attachOn ? ' checked' : ''}${started ? ' disabled' : ''}> 공간 제안서 링크 넣기 <span class="sc-meta">1차: 요약본·상세본 링크 · 후속 메일: 상세본 링크 · 파일 첨부 없음${started ? ' · 예약·발송 뒤에는 바꿀 수 없음' : ' · 문안과 함께 저장'}</span></label>
            ${formFooter('문안 저장')}
          </form>
          ${later || `<form class="sc-form" data-crm-form="followups">
            <div class="sc-section-head sc-wide"><h3>후속 메일</h3>${locked && !off ? `<button type="button" class="btn btn-light btn-sm" data-crm-action="cancel-followups" data-crm-id="${esc(opp.id)}">남은 후속 메일 취소</button>` : ''}</div>
            <div class="sc-followup-switch sc-wide"><label class="sc-check"><input type="checkbox" data-crm-followup-switch aria-describedby="sc-followup-switch-hint"${plan.switch === 'on' ? ' checked' : ''}> 후속 메일 보내기(2·3차)</label><p class="sc-meta" id="sc-followup-switch-hint">${esc(switchHint)}</p></div>
            ${off ? '' : '<p class="sc-meta sc-wide">회신·수신거부·반송이 없으면 앞 메일 며칠 뒤 같은 대화에 답장으로 보냅니다. 승인은 메일 발송 검토에서 1차와 함께, 또는 후속 메일 탭에서 합니다. 비워 둔 단계는 저장하지 않습니다.</p>'}
            ${followupFields}
            ${locked || off ? '' : formFooter('후속 메일 저장')}
          </form>`}
        </div>
        <section class="sc-mail-preview" data-crm-mail-preview aria-label="받는 사람이 보는 모습">
          <h3>받는 사람이 보는 모습</h3>
          <p><strong data-crm-preview-subject></strong></p>
          <p class="sc-meta" data-crm-preview-attachment></p>
          <div class="sc-mail-text" data-crm-preview-body></div>
          <div class="sc-actions">
            <button type="button" class="btn btn-light btn-sm" data-crm-action="copy-body" hidden>본문 복사</button>
            ${opp.subject ? '<button type="button" class="btn btn-primary btn-sm" data-crm-action="open-outreach">메일 발송 검토로</button>' : ''}
            <details class="sc-more sc-mail-more">
              <summary class="btn btn-light btn-sm">더보기</summary>
              <div class="sc-more-menu" aria-label="메일 직접 보내기">
                <a class="btn btn-light" data-crm-gmail target="_blank" rel="noopener noreferrer" hidden>Gmail에서 직접 작성</a>
                <p class="sc-meta" data-crm-gmail-hint></p>
              </div>
            </details>
          </div>
        </section>
      </div>`;
  }

  function permissionForm(address, sourceUrl) {
    const grant = outreach().permissions.find((item) => item.email === address) || {};
    const blocked = grant.status === 'blocked';
    return `<form class="sc-form sc-permission-form" data-crm-form="permission" data-email="${esc(address)}">
      ${picker('처리', 'status', [['allowed', '발송 가능'], ['blocked', '발송 차단']], blocked ? 'blocked' : 'allowed')}
      ${input('메모 (선택)', 'reason', blocked ? grant.reason : '', { max: 200 })}
      <div class="sc-form-foot sc-wide"><p class="sc-message" data-crm-form-message role="status" hidden></p>
        <button type="button" class="btn btn-light" data-crm-action="close-permission">닫기</button><button class="btn btn-primary" type="submit">저장</button></div>
    </form>`;
  }

  // Send permission of one address, shown next to the address with a way to fix it in place.
  function permissionBadge(address, sourceUrl = '') {
    const value = String(address || '').trim().toLowerCase();
    if (!value || !detail.outreach) return '';
    const grant = outreach().permissions.find((item) => item.email === value) || {};
    const blocked = grant.status === 'blocked';
    return `<span class="sc-permission"><span class="sc-mail sc-mail-${blocked ? 'stop' : 'good'}"${blocked && grant.reason ? ` title="${esc(grant.reason)}"` : ''}>${permissionLabels[blocked ? 'blocked' : 'allowed']}</span>
      <button type="button" class="linkish" data-crm-action="edit-permission" data-crm-id="${esc(value)}" aria-expanded="${permissionEditor === value}">${blocked ? '차단 풀기' : '발송 차단'}</button></span>`;
  }

  function permissionEditorFor(address, sourceUrl = '') {
    const value = String(address || '').trim().toLowerCase();
    return value && permissionEditor === value ? permissionForm(value, sourceUrl) : '';
  }

  function selectedHistory() {
    return detail?.events?.find((item) => item.id === historyId) || {};
  }

  function historyView() {
    const events = detail.events || [];
    const selected = selectedHistory();
    const historyForm = editingHistory ? `<form class="sc-form sc-event-form" data-crm-form="history">
      <div class="sc-section-head sc-wide"><h3>${selected.id ? '행사 실적 수정' : '행사 실적 추가'}</h3>
        <button type="button" class="btn btn-light btn-sm" data-crm-action="cancel-history">취소</button></div>
      ${input('행사명', 'title', selected.title, { required: true, wide: true })}
      ${taxonomyFieldsHtml('event', selected.eventCategoryId)}
      ${input('개최 시기', 'occurredOn', selected.occurredOn, { max: 10, placeholder: '예: 2026-10 또는 2026-10-15' })}
      ${input('개최 장소·지역', 'location', selected.location)}
      ${input('참가 인원', 'headcount', selected.headcount, { type: 'number' })}
      ${input('행사 출처 URL', 'sourceUrl', selected.sourceUrl, { type: 'url', max: 2048, wide: true })}
      ${textarea('회차·개최 근거 메모', 'notes', selected.notes, 4, 5000)}
      ${formFooter(selected.id ? '행사 실적 저장' : '행사 실적 등록')}
    </form>` : '';
    return `<section aria-labelledby="sc-history-title">
      <div class="sc-section-head"><h3 id="sc-history-title">실제 개최 이력 <span class="sc-meta">${events.length}건</span></h3>
        <button type="button" class="btn btn-light btn-sm" data-crm-action="new-history">행사 실적 추가</button></div>
      ${historyForm}
      <div class="sc-history sc-event-history">${events.length ? events.map((item) => {
        const format = categoryLabel('event', item.eventCategoryId) || taxonomyFields.event.unspecified;
        const meta = [fmtDate(item.occurredOn), item.location, item.headcount ? `${Number(item.headcount).toLocaleString('ko-KR')}명` : ''].filter(Boolean).join(' · ');
        return `<article${item.id === historyId ? ' data-highlighted' : ''}>
          <div><div class="sc-event-history-title"><strong>${esc(item.title)}</strong><span class="sc-meta">${esc(format)}</span>${meta ? `<span class="sc-meta">${esc(meta)}</span>` : ''}</div>
            <button type="button" class="btn btn-light btn-sm" data-crm-history="${esc(item.id)}" aria-label="${esc(item.title)} 수정">수정</button></div>
          ${item.notes ? `<p>${esc(item.notes)}</p>` : ''}${externalLink(item.sourceUrl, '행사 출처')}
        </article>`;
      }).join('') : '<p class="sc-empty small">아직 등록된 개최 이력이 없습니다.</p>'}</div>
    </section>`;
  }

  // 대표 행사 and where it was found, at the top of the 행사 실적 tab.
  function representativeEvent(customer) {
    if (!customer.representativeEvent && !customer.representativeEventUrl) return '';
    const source = externalLink(customer.representativeEventUrl, '실적 출처');
    return `<p class="sc-representative">${customer.representativeEvent ? `<span class="sc-meta">대표 행사</span> ${esc(customer.representativeEvent)}${customer.representativeEventDate ? ` · ${esc(customer.representativeEventDate)}` : ''}` : ''} ${source}</p>`;
  }

  function selectedContact() {
    return detail.contacts?.find((item) => item.id === contactEditorId) || {};
  }

  function contactValue(contact) {
    if (contact.channel === 'phone' && /^[+\d().\s-]+$/.test(contact.value)) {
      return telLink(contact.value) || esc(contact.value);
    }
    if (['form', 'sns', 'messenger', 'web'].includes(contact.channel)) {
      return externalLink(contact.value, contact.value) || esc(contact.value);
    }
    return esc(contact.value);
  }

  function primaryContactView(customer) {
    const routes = [
      customer.email && `<span><span class="sc-meta">이메일</span> ${esc(customer.email)} ${permissionBadge(customer.email, customer.contactSourceUrl)}</span>`,
      customer.phone && `<span><span class="sc-meta">전화</span> ${telLink(customer.phone) || esc(customer.phone)}</span>`,
      externalLink(customer.contactUrl, '공식 문의'), externalLink(customer.websiteUrl, '홈페이지')
    ].filter(Boolean);
    const contact = [customer.contactName, customer.contactRole, customer.verifiedAt ? `확인일 ${fmtDate(customer.verifiedAt)}` : ''].filter(Boolean).join(' · ');
    const source = externalLink(customer.contactSourceUrl, '연락처 출처');
    return `<section class="sc-primary-contact" aria-labelledby="sc-primary-contact-title">
      <div class="sc-section-head"><h3 id="sc-primary-contact-title">대표 연락처</h3>
        <button type="button" class="btn btn-light btn-sm" data-crm-action="edit-primary-contact">대표 연락처 수정</button></div>
      ${routes.length ? `<div class="sc-links">${routes.join('')}</div>` : '<p class="sc-meta">등록된 대표 연락처가 없습니다.</p>'}
      ${permissionEditorFor(customer.email, customer.contactSourceUrl)}
      ${contact || source ? `<div class="sc-links">${contact ? `<span class="sc-meta">${esc(contact)}</span>` : ''}${source}</div>` : ''}
    </section>`;
  }

  function contactForm() {
    const contact = selectedContact();
    const channel = contact.channel || 'email';
    return `<form class="sc-form sc-event-form" data-crm-form="contact">
      <div class="sc-section-head sc-wide"><h3>${contact.id ? '연락 채널 수정' : '연락 채널 추가'}</h3>
        <button type="button" class="btn btn-light btn-sm" data-crm-action="cancel-contact">취소</button></div>
      ${picker('연락 유형', 'channel', Object.entries(contactChannels), channel)}
      ${input('연락처', 'value', contact.value, { ...contactFieldTypes[channel], required: true })}
      ${input('담당 부서', 'department', contact.department)}
      ${input('담당자 이름', 'contactName', contact.contactName, { max: 160 })}
      ${input('직책', 'contactRole', contact.contactRole)}
      ${input('확인일', 'verifiedOn', contact.verifiedOn, { type: 'date' })}
      ${input('출처 URL', 'sourceUrl', contact.sourceUrl, { type: 'url', max: 2000, wide: true })}
      ${formFooter('연락 채널 저장')}
    </form>`;
  }

  function contactsView() {
    const contacts = detail.contacts || [];
    return `<div class="sc-contacts-view">
      ${primaryContactView(detail.customer)}
      <section aria-labelledby="sc-additional-contacts-title">
        <div class="sc-section-head"><h3 id="sc-additional-contacts-title">추가 연락 채널 <span class="sc-meta">${contacts.length}건</span></h3>
          <button type="button" class="btn btn-light btn-sm" data-crm-action="new-contact">연락 채널 추가</button></div>
        ${contactEditorId !== null ? contactForm() : ''}
        <div class="sc-contact-records">${contacts.length ? contacts.map((contact) => {
          const channel = contactChannels[contact.channel] || '기타';
          const meta = [contact.department, contact.contactName, contact.contactRole, contact.verifiedOn ? `확인일 ${fmtDate(contact.verifiedOn)}` : ''].filter(Boolean).join(' · ');
          const source = externalLink(contact.sourceUrl, '연락처 출처');
          return `<article class="sc-contact-record${contact.id === contactEditorId ? ' sc-contact-record-active' : ''}">
            <div class="sc-contact-record-detail"><span class="sc-meta">${channel}</span><strong>${contactValue(contact)}</strong>${contact.channel === 'email' ? permissionBadge(contact.value, contact.sourceUrl) : ''}
              ${meta ? `<span class="sc-meta">${esc(meta)}</span>` : ''}${source}
            </div>
            <button type="button" class="btn btn-light btn-sm" data-crm-contact="${esc(contact.id)}" aria-label="${channel} ${esc(contact.value)} 수정">수정</button>
            ${contact.channel === 'email' ? `<div class="sc-wide-row">${permissionEditorFor(contact.value, contact.sourceUrl)}</div>` : ''}
          </article>`;
        }).join('') : '<p class="sc-empty small">등록된 추가 연락 채널이 없습니다.</p>'}</div>
      </section>
    </div>`;
  }

  const detailTabList = [['timeline', '타임라인'], ['mail', '메일'], ['contacts', '연락 채널'], ['history', '행사 실적']];

  // The mail tab shows unhandled replies, or else how many of the planned mails went out.
  function mailTabBadge() {
    const data = outreach();
    const open = data.replies.filter((reply) => reply.kind === 'reply' && !reply.handledAt).length;
    if (open) return `<span class="sc-tab-count" aria-label="미처리 회신 ${open}건">${open}</span>`;
    const opp = currentOpportunity();
    if (!opp.id) return '';
    const sent = data.jobs.filter((job) => job.opportunityId === opp.id && job.status === 'sent').length;
    const total = 1 + (data.plans[opp.id]?.steps || []).filter((step) => step.status !== 'canceled').length;
    return sent ? `<span class="sc-tab-count sc-tab-count-muted" aria-label="${total}통 중 ${sent}통 발송">${sent}/${Math.max(total, sent)}</span>` : '';
  }

  // Underlined tabs above the body. While the customer form is open no tab is selected; the first one
  // still takes focus from the keyboard.
  function detailTabs() {
    const focusable = detailTabList.some(([id]) => id === tab) ? tab : detailTabList[0][0];
    return `<div class="sc-detail-tabs" role="tablist" aria-label="고객 상세 보기">${detailTabList.map(([id, label]) => {
      const selected = id === tab;
      return `<button class="sc-detail-tab" type="button" role="tab" id="sc-tab-${id}" data-crm-tab="${id}" aria-selected="${selected}"
        ${selected ? 'aria-controls="sc-detail-panel"' : ''} tabindex="${id === focusable ? 0 : -1}">${label}${id === 'mail' ? mailTabBadge() : ''}</button>`;
    }).join('')}</div>`;
  }

  function startEdit() {
    if (tab === 'customer' || !canLeave()) return;
    returnTab = tab;
    tab = 'customer';
    renderDetail();
    select('[data-crm-form="customer"] [name="name"]')?.focus();
  }

  function endEdit() {
    if (tab !== 'customer' || !canLeave()) return;
    tab = returnTab || 'timeline';
    renderDetail();
    select('[data-crm-action="edit-customer"]')?.focus();
  }

  function renderDetail() {
    const customer = detail.customer;
    select('#sc-dialog-title').textContent = customer.name || '고객 추가';
    select('[data-crm-caption]').textContent = customer.id
      ? [types[customer.type], customer.parentOrganization, customer.organizationUnit, customer.region, categoryLabel('organizer', customer.organizerCategoryId)].filter(Boolean).join(' · ')
      : '';
    const editing = Boolean(customer.id) && tab === 'customer';
    const editButton = select('[data-crm-action="edit-customer"]');
    editButton.hidden = !customer.id || editing;
    const views = { timeline: timelineView, mail: mailView, history: historyView, contacts: contactsView };
    const body = customer.id && views[tab] ? `<div class="sc-tab-panel" role="tabpanel" id="sc-detail-panel" aria-labelledby="sc-tab-${tab}">${views[tab]()}</div>`
      : customerForm(customer);
    // Head, summary, status card and tabs stay put; only the tab body scrolls, and save buttons stick to its bottom.
    const editBar = editing ? '<div class="sc-edit-bar"><button type="button" class="btn btn-light btn-sm" data-crm-action="end-edit">← 돌아가기</button><h3>고객 정보 수정</h3></div>' : '';
    if (editing) editingStage = false;
    // The stage form opens at the top of the body, so nothing above the tabs changes height.
    const stage = customer.id && editingStage ? `<section class="sc-stage-panel" aria-label="상태·다음 연락 수정">${stageForm(currentOpportunity())}</section>` : '';
    const lead = tab === 'timeline' && !editingStage ? statusNotes() : tab === 'history' ? representativeEvent(customer) : '';
    dialogMain.innerHTML = `${customer.id ? summaryBar(editing) + detailTabs() : ''}${editBar}<div class="sc-detail-scroll" data-crm-detail-scroll>${stage}${lead}${body}</div>`;
    dirty = false;
    updateMailPreview();
  }

  async function loadDetail(id) {
    const request = ++detailRequest;
    setBusy(dialogMain, true);
    try {
      const data = await admin.A(`${endpoint}/customers/${encodeURIComponent(id)}`);
      if (request !== detailRequest) return false;
      detail = data;
      if (opportunityId && !data.opportunities.some((item) => item.id === opportunityId)) opportunityId = '';
      if (historyId && !data.events?.some((item) => item.id === historyId)) historyId = '';
      if (contactEditorId && !data.contacts?.some((item) => item.id === contactEditorId)) contactEditorId = null;
      renderDetail();
      return true;
    } catch (err) {
      if (request !== detailRequest) return false;
      if (admin.guard(err)) {
        dialog.close();
        return false;
      }
      if (!detail) dialogMain.innerHTML = `<p class="sc-message" role="alert">${esc(err.message || '고객 상세 정보를 읽지 못했습니다.')}</p>`;
      else snackbar(err.message || '저장한 내용을 새로 읽지 못했습니다.');
      return false;
    } finally {
      if (request === detailRequest) setBusy(dialogMain, false);
    }
  }

  function openCustomer(id, opportunity, matchedEvent) {
    opportunityId = opportunity || '';
    historyId = matchedEvent || '';
    editingHistory = false;
    contactEditorId = null;
    permissionEditor = '';
    editingStage = false;
    replyBodies.clear();
    tab = historyId ? 'history' : id ? 'timeline' : 'customer';
    dirty = false;
    detail = null;
    returnTab = 'timeline';
    select('#sc-dialog-title').textContent = id ? '고객 상세' : '고객 추가';
    select('[data-crm-caption]').textContent = '';
    select('[data-crm-action="edit-customer"]').hidden = true;
    if (!dialog.open) dialog.showModal();
    if (id) {
      dialogMain.innerHTML = '<p class="sc-empty small">고객 정보를 불러오는 중입니다.</p>';
      loadDetail(id);
      return;
    }
    detail = { customer: { type: 'direct' }, contacts: [], opportunities: [], events: [], activities: [] };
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
    if (tabName === 'mail' && !opportunityId) opportunityId = detail.opportunities?.[0]?.id || '';
    if (tabName === 'contacts') permissionEditor = '';
    if (tabName === 'history') editingHistory = false;
    if (tabName === 'contacts') contactEditorId = null;
    tab = tabName;
    renderDetail();
    select(`[data-crm-tab="${tabName}"]`)?.focus();
  }

  function setHistoryEditor(id, open) {
    if (!canLeave()) return;
    historyId = id;
    editingHistory = open;
    renderDetail();
    select(open ? '[data-crm-form="history"] [name="title"]' : '[data-crm-action="new-history"]')?.focus();
  }

  function setContactEditor(id) {
    if (!canLeave()) return;
    contactEditorId = id;
    renderDetail();
    select(id === null ? '[data-crm-action="new-contact"]' : '[data-crm-form="contact"] [name="value"]')?.focus();
  }

  function clearFilter(name) {
    const control = filterForm.elements[name];
    const fieldset = control.closest('[data-crm-taxonomy]');
    if (fieldset) {
      const rootControl = fieldset.querySelector('[data-crm-taxonomy-level="0"]');
      rootControl.value = '';
      updateTaxonomyField(fieldset, rootControl);
    } else if (control.type === 'checkbox') {
      control.checked = false;
    } else {
      control.value = '';
    }
    refreshFilters();
  }

  function readMutation(form) {
    const body = Object.fromEntries(new FormData(form));
    const kind = form.dataset.crmForm;
    if (kind === 'customer') {
      const customer = detail.customer;
      body.phone = body.contactPhone;
      delete body.contactPhone;
      if (customer.updatedAt) body.expectedUpdatedAt = customer.updatedAt;
      return { url: `/customers${customer.id ? `/${encodeURIComponent(customer.id)}` : ''}`, method: customer.id ? 'PATCH' : 'POST', body };
    }
    body.customerId = detail.customer.id;
    if (kind === 'mail') {
      const opportunity = currentOpportunity();
      // The proposal link setting is saved right after the text; it cannot change once the first mail is scheduled.
      const box = form.querySelector('[data-crm-attach]');
      const attach = box && !box.disabled ? box.checked : undefined;
      if (!opportunity.id) {
        return { url: '/opportunities', method: 'POST', attach, body: { customerId: body.customerId, title: recordTitle, subject: body.subject, body: body.body } };
      }
      return { url: `/opportunities/${encodeURIComponent(opportunity.id)}`, method: 'PATCH', attach,
        body: { customerId: body.customerId, subject: body.subject, body: body.body, expectedUpdatedAt: opportunity.updatedAt } };
    }
    if (kind === 'stage') {
      const opportunity = currentOpportunity();
      const current = opportunity.status || '미접촉';
      const fields = {
        customerId: body.customerId,
        status: stageOf(current) === body.stage ? current : stageGroups[body.stage][0],
        nextContactDate: body.nextContactDate, nextAction: body.nextAction, notes: body.notes,
        priority: body.priority ? '높음' : opportunity.priority === '높음' ? '보통' : opportunity.priority || '보통'
      };
      if (!opportunity.id) return { url: '/opportunities', method: 'POST', body: { ...fields, title: recordTitle } };
      return { url: `/opportunities/${encodeURIComponent(opportunity.id)}`, method: 'PATCH', body: { ...fields, expectedUpdatedAt: opportunity.updatedAt } };
    }
    if (kind === 'followups') {
      const opportunity = currentOpportunity();
      const steps = [2, 3].filter((step) => String(body[`body${step}`] || '').trim())
        .map((step) => ({ step, delayDays: Number(body[`delay${step}`]) || (step === 2 ? 3 : 7), body: body[`body${step}`] }));
      return { url: '/outreach/followups/save', method: 'POST',
        body: { opportunityId: opportunity.id, expectedVersion: outreach().plans[opportunity.id]?.version || '', steps } };
    }
    if (kind === 'permission') {
      // The server records "관리자 발송 중지" when a block has no memo.
      return { url: '/outreach/permission', method: 'POST', body: { customerId: body.customerId, email: form.dataset.email,
        status: body.status, reason: body.reason || '', proof: '', expiresOn: '' } };
    }
    if (kind === 'history') {
      const event = selectedHistory();
      body.headcount = body.headcount ? Number(body.headcount) : null;
      if (event.updatedAt) body.expectedUpdatedAt = event.updatedAt;
      return { url: `/events${event.id ? `/${encodeURIComponent(event.id)}` : ''}`, method: event.id ? 'PATCH' : 'POST', body };
    }
    if (kind === 'contact') {
      const contact = selectedContact();
      if (contact.updatedAt) body.expectedUpdatedAt = contact.updatedAt;
      return { url: `/contacts${contact.id ? `/${encodeURIComponent(contact.id)}` : ''}`, method: contact.id ? 'PATCH' : 'POST', body };
    }
    body.at = new Date(`${body.localAt}:00+09:00`).toISOString();
    delete body.localAt;
    return { url: '/activities', method: 'POST', body };
  }

  async function save(form) {
    if (saving) return;
    const button = form.querySelector('[type="submit"]');
    const formNotice = form.querySelector('[data-crm-form-message]');
    if (form.dataset.crmForm === 'customer' && form.elements.type?.value === 'agency' && looksLikeGroup(form.elements.name?.value)
      && !window.confirm('이름이 협회·법인·조합인데 유형이 ‘대행사’입니다.\n직접 행사를 여는 단체라면 ‘직접 고객’으로 바꿔 주세요. 대행사 유형은 기본형(대행사) 문안을 받습니다.\n\n대행사로 저장할까요?')) {
      form.elements.type.focus?.();
      return;
    }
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
      if (req.attach !== undefined) {
        const saved = response.opportunity || {};
        const current = saved.attachProposal ?? currentOpportunity().attachProposal;
        if (saved.id && req.attach !== (current !== 0 && current !== false)) {
          await admin.A(`${endpoint}/outreach/attachment`, { method: 'POST', body: { opportunityId: saved.id, attach: req.attach, expectedUpdatedAt: saved.updatedAt } });
        }
      }
      completed = true;
      dirty = false;
      const id = response.customer?.id || detail.customer.id;
      if (response.opportunity?.id) opportunityId = response.opportunity.id;
      if (response.event?.id) historyId = response.event.id;
      if (response.contact?.id) contactEditorId = response.contact.id;
      if (form.dataset.crmForm === 'permission') permissionEditor = '';
      if (form.dataset.crmForm === 'stage') editingStage = false;
      // A saved customer form returns to the tab it was opened from; a new customer opens on its timeline.
      const customerSaved = form.dataset.crmForm === 'customer';
      if (customerSaved) tab = returnTab || 'timeline';
      const rendered = await loadDetail(id);
      if (rendered) snackbar('저장했습니다.');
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

  async function outreachAction(path, body, done) {
    try {
      await admin.A(endpoint + path, { method: 'POST', body });
      snackbar(done);
      await loadDetail(detail.customer.id);
      loadList();
    } catch (err) {
      if (!admin.guard(err)) snackbar(err.message || '처리하지 못했습니다.');
    }
  }

  async function toggleReplyBody(id) {
    if (replyBodies.has(id)) replyBodies.delete(id);
    else {
      try {
        replyBodies.set(id, (await admin.A(`${endpoint}/outreach/replies/${encodeURIComponent(id)}/body`)).body || '');
      } catch (err) {
        if (!admin.guard(err)) snackbar(err.message || '회신 원문을 불러오지 못했습니다.');
        return;
      }
    }
    renderDetail();
  }

  // Turns follow-ups on or off at once; queued ones are canceled only after the user agrees.
  async function switchFollowups(control) {
    const opportunity = currentOpportunity();
    const plan = outreach().plans[opportunity.id] || { version: '', steps: [] };
    const on = control.checked;
    const queued = plan.steps.some((step) => step.status === 'queued');
    const approved = plan.steps.some((step) => step.status === 'approved');
    if ((!on && (queued || approved) && !window.confirm(queued
      ? '예약된 후속 메일이 있습니다. 끄면 예약을 취소하고 남은 후속 메일을 보내지 않습니다. 끌까요?'
      : '승인된 후속 메일이 있습니다. 끄면 보내지 않습니다. 끌까요?')) || !canLeave()) {
      control.checked = !on;
      return;
    }
    dirty = false;
    control.disabled = true;
    try {
      await admin.A(`${endpoint}/outreach/followups/switch`, { method: 'POST', body: { opportunityId: opportunity.id, on, expectedVersion: plan.version } });
      snackbar(on ? '후속 메일을 켰습니다.' : '후속 메일을 껐습니다.');
      await loadDetail(detail.customer.id);
      select('[data-crm-followup-switch]')?.focus();
      loadList();
    } catch (err) {
      if (control.isConnected) control.checked = !on;
      if (!admin.guard(err)) snackbar(err.message || '후속 메일 설정을 바꾸지 못했습니다.');
    } finally {
      if (control.isConnected) control.disabled = false;
    }
  }

  // The mail screens tell us when they change something, so counts and an open customer stay current.
  window.addEventListener('megaspot:sales-outreach-changed', () => {
    templates = null;
    if (dialog.open && detail?.customer?.id && !dirty && !saving) loadDetail(detail.customer.id);
    if (admin.visible()) loadList();
  });
  window.addEventListener('megaspot:sales-open-customer', (event) => {
    const { customerId, opportunityId: chosen, tab: wanted } = event.detail || {};
    if (!customerId || (dialog.open && !canLeave())) return;
    openCustomer(customerId, chosen);
    if (wanted) tab = wanted;
  });
  window.addEventListener('megaspot:sales-show-pane', (event) => showPane(event.detail?.pane, event.detail || {}));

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
    if (control.matches('[data-crm-followup-switch]')) return switchFollowups(control);
    if (control.matches('[data-crm-pick]')) return pick(control.value, control.checked);
    if (control.matches('[data-crm-pick-all]')) {
      // A box showing '−' (some picked) clears this page's picks, like a checked one; only an empty box picks all.
      const choose = !pageItems.some((item) => picked.has(item.id));
      for (const item of pageItems) choose ? picked.set(item.id, item.name) : picked.delete(item.id);
      composeResult = '';
      view.querySelectorAll('[data-crm-pick]').forEach((box) => { box.checked = picked.has(box.value); });
      return renderPickbar();
    }
    if (control.matches('[data-crm-taxonomy-level]')) {
      updateTaxonomyField(control.closest('[data-crm-taxonomy]'), control);
      if (control.form === filterForm) refreshFilters();
      else dirty = true;
      return;
    }
    if (control.form === filterForm && control.name !== 'q') return refreshFilters();
    if (control.name === 'channel' && control.form?.dataset.crmForm === 'contact') {
      const { type, max, placeholder = '' } = contactFieldTypes[control.value];
      const value = control.form.elements.value;
      value.type = type;
      value.maxLength = max;
      value.placeholder = placeholder;
      dirty = true;
      return;
    }
  });

  dialog.addEventListener('input', (event) => {
    if (event.target.form?.dataset.crmForm && !event.target.matches('[data-crm-followup-switch]')) dirty = true;
    if (event.target.form?.dataset.crmForm === 'mail' || event.target.matches('[data-crm-attach]')) updateMailPreview();
  });

  // Arrow keys, Home and End move between the detail tabs and open the one reached.
  dialog.addEventListener('keydown', (event) => {
    const current = event.target.closest('[role="tab"][data-crm-tab]');
    if (!current || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const ids = detailTabList.map(([id]) => id);
    const index = ids.indexOf(current.dataset.crmTab);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? ids.length - 1
      : (index + (event.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length;
    transitionTo(ids[next]);
  });

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (canLeave()) dialog.close();
  });

  dialog.addEventListener('close', () => {
    detailRequest++;
    const changed = Boolean(detail?.customer?.id);
    detail = null;
    dirty = false;
    dialogMain.replaceChildren();
    if (changed) window.dispatchEvent(new CustomEvent('megaspot:sales-customer-closed'));
  });

  view.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-crm-clear-filter]');
    if (chip) return clearFilter(chip.dataset.crmClearFilter);
    const paneTab = event.target.closest('[data-crm-pane-tab]');
    if (paneTab) return showPane(paneTab.dataset.crmPaneTab);
    const todayButton = event.target.closest('[data-crm-today]');
    if (todayButton) return todayAction(todayButton.dataset.crmToday);
    const summary = event.target.closest('[data-crm-summary-filter]');
    if (summary) {
      const filter = summary.dataset.crmSummaryFilter;
      filterForm.elements.status.value = ['all', 'due'].includes(filter) ? '' : filter;
      filterForm.elements.due.checked = filter === 'due';
      filterForm.elements.mail.value = '';
      refreshFilters();
      return;
    }
    const customer = event.target.closest('[data-crm-customer]');
    if (customer) {
      openCustomer(customer.dataset.crmCustomer, customer.dataset.crmOpportunity, customer.dataset.crmMatchedEvent);
      return;
    }
    const tabButton = event.target.closest('[data-crm-tab]');
    if (tabButton) {
      transitionTo(tabButton.dataset.crmTab);
      return;
    }
    const history = event.target.closest('[data-crm-history]');
    if (history) return setHistoryEditor(history.dataset.crmHistory, true);
    const contact = event.target.closest('[data-crm-contact]');
    if (contact) return setContactEditor(contact.dataset.crmContact);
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
    if (action === 'pick-page') {
      const all = pageItems.every((item) => picked.has(item.id));
      for (const item of pageItems) all ? picked.delete(item.id) : picked.set(item.id, item.name);
      composeResult = '';
      view.querySelectorAll('[data-crm-pick]').forEach((box) => { box.checked = picked.has(box.value); });
      renderPickbar();
    }
    if (action === 'pick-clear') {
      picked.clear();
      view.querySelectorAll('[data-crm-pick]').forEach((box) => { box.checked = false; });
      renderPickbar();
    }
    if (action === 'compose') compose();
    if (action === 'review-drafts') {
      composeResult = '';
      renderPickbar();
      showPane('mail');
    }
    if (action === 'open-templates') showPane('mail', { tab: 'drafts' });
    if (action === 'import') importCustomers();
    if (action === 'new-customer') openCustomer('');
    if (action === 'new-history') setHistoryEditor('', true);
    if (action === 'cancel-history') setHistoryEditor(historyId, false);
    if (action === 'new-contact') setContactEditor('');
    if (action === 'cancel-contact') setContactEditor(null);
    if (action === 'edit-primary-contact') {
      startEdit();
      if (tab === 'customer') dialogMain.querySelector('[name="email"]')?.focus();
    }
    if (action === 'edit-customer') startEdit();
    if (action === 'end-edit') endEdit();
    if (action === 'close' && canLeave()) dialog.close();
    const target = event.target.closest('[data-crm-action]');
    if (action === 'open-outreach' && canLeave()) {
      const query = detail?.customer?.name || '';
      dirty = false;
      dialog.close();
      showPane('mail', { query });
    }
    if (action === 'bounced-mail') showPane('mail', { tab: 'send', group: 'bounced' });
    if (action === 'bounce-ack' && window.confirm('지금까지 온 반송을 확인한 것으로 표시할까요?\n반송된 주소는 이미 발송 차단되어 있습니다. 이후 새 반송이 많아지면 경고가 다시 나타납니다.')) {
      target.disabled = true;
      admin.A(`${endpoint}/outreach/alerts/bounce-ack`, { method: 'POST', body: {} }).then((result) => {
        if (mailToday) mailToday.alerts = result.alerts || [];
        renderAlerts(result.alerts || []);
        countsAt = 0;
        refreshCounts();
        snackbar('반송 경고를 확인함으로 표시했습니다.');
      }, (err) => {
        target.disabled = false;
        admin.guard(err);
      });
    }

    if (action === 'mail-settings') {
      target.closest('details')?.removeAttribute('open');
      showPane('mail', { tab: 'accounts' });
    }
    if (action === 'edit-permission' && canLeave()) {
      permissionEditor = permissionEditor === target.dataset.crmId ? '' : target.dataset.crmId;
      renderDetail();
      select('[data-crm-form="permission"] [name="status"]')?.focus();
    }
    if ((action === 'edit-stage' || action === 'cancel-stage') && canLeave()) {
      editingStage = action === 'edit-stage' ? !editingStage : false;
      renderDetail();
      select(editingStage ? '[data-crm-form="stage"] [name="stage"]' : '[data-crm-action="edit-stage"]')?.focus();
    }
    if (action === 'close-permission' && canLeave()) {
      permissionEditor = '';
      renderDetail();
    }
    if (action === 'cancel-followups' && window.confirm('남은 후속 메일을 모두 취소할까요? 이미 보낸 메일은 그대로입니다.')) {
      outreachAction('/outreach/followups/cancel', { opportunityId: target.dataset.crmId }, '남은 후속 메일을 취소했습니다.');
    }
    if (action === 'reply-handled') outreachAction('/outreach/replies/handled', { replyId: target.dataset.crmId }, '회신을 처리 완료로 표시했습니다.');
    if (action === 'reply-body') toggleReplyBody(target.dataset.crmId);
    if (action === 'taxonomy' && !taxonomyDialog.open) {
      select('[data-crm-taxonomy-catalog]').innerHTML = '<p class="sc-empty small" role="status">분류 기준을 불러오는 중입니다.</p>';
      taxonomyDialog.showModal();
      loadTaxonomy(true).then(renderTaxonomyCatalog);
    }
    if (action === 'close-taxonomy') taxonomyDialog.close();
    if (action === 'prev' && page > 0) { page--; loadList(); }
    if (action === 'next' && page < lastPage) { page++; loadList(); }
    if (action === 'copy-body') {
      const body = select('[data-crm-form="mail"] textarea[name="body"]');
      const copy = navigator.clipboard ? navigator.clipboard.writeText(body.value) : Promise.reject();
      copy.then(() => snackbar('메일 본문을 복사했습니다.')).catch(() => {
        body.focus();
        body.select();
        snackbar('선택한 본문을 복사해 주세요.');
      });
    }
  });

  // Today's numbers and the reply badge go stale while the screen stays open, for instance after a reply is
  // handled on another computer. Reload only them every 90 seconds and on coming back, never in a hidden tab.
  async function refreshCounts() {
    if (document.hidden || !admin.visible() || admin.current() !== 'sales-crm' || !mailToday) return;
    const request = ++countsRequest;
    countsAt = Date.now();
    try {
      const data = await admin.A(`${endpoint}?limit=1`);
      if (request !== countsRequest) return;
      mailToday = data.mailToday || null;
      summaryButtons(data.counts || {});
      renderToday(data.counts || {});
    } catch (err) {
      admin.guard(err);
    }
  }
  setInterval(refreshCounts, 90000);
  const comeBack = () => {
    if (!document.hidden && Date.now() - countsAt > 15000) refreshCounts();
  };
  document.addEventListener('visibilitychange', comeBack);
  window.addEventListener('focus', comeBack);

  refreshStatusOptions();
  admin.register('sales-crm', loadList);
  if (admin.current() === 'sales-crm' && admin.visible()) admin.go('sales-crm');
})();
