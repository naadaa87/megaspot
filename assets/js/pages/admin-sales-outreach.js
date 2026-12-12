/* Outreach controls are reached from the existing customer CRM. */
(function () {
  'use strict';

  const admin = window.MEGASPOT_ADMIN;
  const view = document.getElementById('view-sales-crm');
  const actions = view?.querySelector('.sc-actions');
  if (!admin || !actions) return;

  const esc = admin.esc;
  const endpoint = '/sales-crm/outreach';
  const sendScope = 'https://www.googleapis.com/auth/gmail.send';
  const readScope = 'https://www.googleapis.com/auth/gmail.readonly';
  const maxApproval = 20;
  const scheduleDays = 30;
  const tabs = { accounts: '발신 계정', send: '발송 검토·예약', replies: '회신함' };
  const permissions = { allowed: '발송 근거 확인', blocked: '발송 차단', expired: '근거 기한 만료' };
  const jobLabels = { scheduled: '발송 예약', sending: '발송 중', sent: '발송 처리 완료', failed: '발송 실패', uncertain: '보낸편지함 확인 필요', canceled: '예약 취소', blocked: '발송 차단' };
  const jobNotes = { GMAIL_REJECTED: 'Gmail에서 발송 요청을 거부했습니다.', GMAIL_RESULT_UNKNOWN: '발신 계정의 보낸편지함에서 발송 여부를 확인해 주세요.', PERMISSION_BLOCKED: '수신 주소의 발송 설정이 변경됐습니다.', SENDER_DISCONNECTED: '발신 계정 연결이 해제됐습니다.', recipient_opted_out: '수신자가 수신을 거부했습니다.' };
  const replyLabels = { reply: '회신', bounce: '반송', auto_reply: '자동 회신', unsubscribe: '수신 거부' };
  const oauthNotices = {
    connected: 'Gmail 계정을 연결했습니다.',
    error_session: '연결 요청이 만료됐거나 이 창에서 시작한 요청과 일치하지 않습니다. 이 창의 Gmail 연결 버튼으로 다시 시작해 주세요.',
    error_declined: 'Google 권한 승인이 취소됐습니다. 다시 연결하면 권한을 선택할 수 있습니다.',
    error_configuration: 'Google이 운영 OAuth 클라이언트 설정을 확인하지 못했습니다. 관리자에게 알려 주세요.',
    error_exchange: 'Google에서 연결을 마치지 못했습니다. 이 창에서 다시 연결해 주세요.',
    error_identity: 'Google 계정의 확인된 이메일 주소를 받지 못했습니다. 연결할 Gmail을 선택해 주세요.',
    error_scope: '필요한 Gmail 권한이 선택되지 않았습니다. Google 동의 화면에서 메일 보내기를 선택해 주세요. 회신 연결 중이면 메일 읽기도 선택해 주세요.',
    error_refresh: 'Google에서 Gmail 지속 연결을 승인하지 않았습니다. 연결할 계정을 다시 선택해 주세요.',
    error_account: '발송에 연결된 Gmail 계정과 같아야 합니다. 해당 계정을 선택해 주세요.',
    error_existing: '이미 연결한 Gmail 계정입니다. 기존 계정의 연결 버튼을 사용해 주세요.'
  };
  const formatTime = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' });

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'btn btn-light';
  trigger.textContent = '메일 컨택';
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', 'so-dialog');
  actions.insertBefore(trigger, actions.lastElementChild);

  const dialog = document.createElement('dialog');
  dialog.id = 'so-dialog';
  dialog.className = 'sc-dialog so-dialog';
  dialog.setAttribute('aria-labelledby', 'so-title');
  dialog.innerHTML = `
    <div class="sc-dialog-head so-header">
      <div class="so-header-top"><h2 id="so-title">메일 컨택</h2><button class="btn btn-light btn-sm" type="button" data-so-action="close">닫기</button></div>
      <nav class="sc-detail-tabs" aria-label="메일 컨택 메뉴" data-so-tabs></nav>
    </div>
    <div class="sc-dialog-main so-dialog-main">
      <p class="sc-message" role="status" aria-live="polite" data-so-notice hidden></p>
      <div data-so-main></div>
    </div>`;
  view.appendChild(dialog);

  const tabNav = dialog.querySelector('[data-so-tabs]');
  const noticeElement = dialog.querySelector('[data-so-notice]');
  const main = dialog.querySelector('[data-so-main]');
  const choices = new Map();
  const selected = new Map();
  const replyBodies = new Map();
  let tab = 'accounts';
  let data = null;
  let busy = false;
  let accountId = '';
  let scheduled = '';
  let search = '';
  let permissionFor = '';
  let review = null;

  function notice(text = '', kind = 'info') {
    noticeElement.textContent = text;
    noticeElement.dataset.kind = kind;
    noticeElement.hidden = !text;
    if (kind === 'error' && dialog.open) noticeElement.scrollIntoView({ block: 'nearest' });
  }

  function time(value) {
    const date = new Date(value || '');
    return Number.isFinite(date.getTime()) ? formatTime.format(date) : '—';
  }

  function localSchedule(offsetMinutes = 10) {
    return new Date(Date.now() + (9 * 60 + offsetMinutes) * 60000).toISOString().slice(0, 16);
  }

  function checkedAccount() {
    return data?.accounts.find((item) => item.id === accountId && hasScope(item, sendScope));
  }

  function recipient(draft) {
    return draft.recipients.find((item) => item.email === choices.get(draft.opportunityId)) || draft.recipients[0];
  }

  function hasScope(account, scope) {
    return account.status === 'connected' && (Array.isArray(account.scopes) ? account.scopes : String(account.scopes || '').split(/\s+/)).includes(scope);
  }

  function empty(message) {
    return `<p class="sc-empty small">${esc(message)}</p>`;
  }

  function button(label, action, id = '', disabled = false, primary = false) {
    return `<button class="btn ${primary ? 'btn-primary' : 'btn-light'} btn-sm" type="button" data-so-action="${esc(action)}" data-so-id="${esc(id)}"${disabled ? ' disabled' : ''}>${esc(label)}</button>`;
  }

  function accountOptions() {
    return data.accounts.filter((item) => hasScope(item, sendScope)).map((item) => `<option value="${esc(item.id)}"${item.id === accountId ? ' selected' : ''}>${esc(item.email)}</option>`).join('');
  }

  function renderAccounts() {
    const ready = data.configuration.configured;
    const accounts = data.accounts.map((item) => {
      const connected = hasScope(item, sendScope);
      const read = hasScope(item, readScope);
      return `<article class="so-record">
        <div><strong>${esc(item.email)}</strong><p class="sc-meta">${connected ? `발송 연결됨 · ${read ? '회신 연결됨' : '회신 연결 필요'}` : '다시 연결 필요'}</p></div>
        <div class="so-actions">
          ${connected && !read ? button('회신 읽기 연결', 'connect-read', item.id, !ready) : ''}
          ${connected ? button('내 주소에 테스트 발송', 'test', item.id, !ready) : button('Gmail 다시 연결', 'connect-send', item.id, !ready)}
          ${connected ? button('연결 해제', 'disconnect', item.id) : ''}
        </div>
      </article>`;
    }).join('');
    return `<div class="so-stack">
      <div class="sc-section-head"><h3>Gmail 연결</h3>${button('업무용 Gmail 연결', 'connect-send', '', !ready, true)}</div>
      ${ready ? '' : `<div class="so-info"><strong>Google 연결 설정 필요</strong><p>관리자가 Google OAuth 설정을 마치면 계정을 연결할 수 있습니다.</p>${data.configuration.redirectUri ? `<p>리디렉션 URI <code>${esc(data.configuration.redirectUri)}</code></p>` : ''}</div>`}
      ${accounts || empty('연결된 발신 계정이 없습니다.')}
      <section class="so-info" aria-labelledby="so-settings-heading">
        <h3 id="so-settings-heading">예약 발송 설정</h3>
        <dl class="so-requirements">
          <div><dt>Google OAuth</dt><dd>${ready ? '설정 완료' : '설정 필요'}</dd></div>
          <div><dt>예약 발송 작업</dt><dd>${data.configuration.runnerConfigured ? '설정 완료' : '설정 필요'}</dd></div>
          <div><dt>발신자 이름·문의처</dt><dd>${data.configuration.senderName && data.configuration.senderContact ? '설정 완료' : '설정 필요'}</dd></div>
        </dl>
      </section>
    </div>`;
  }

  function permissionForm(draft, address) {
    const blocked = address.permissionStatus === 'blocked';
    return `<form class="so-form so-info" data-so-form="permission" data-customer="${esc(draft.customerId)}" data-address="${esc(address.email)}">
      <p><strong>${esc(address.email)}</strong> 발송 근거</p>
      <label>처리<select class="select" name="status"><option value="allowed">근거 확인 후 발송 허용</option><option value="blocked"${blocked ? ' selected' : ''}>발송 차단</option></select></label>
      <label>근거 유형<input class="input" name="reason" maxlength="200" value="${esc(blocked ? '' : address.permissionReason)}" placeholder="수신 동의, 기존 거래 등"></label>
      <label>확인 기록<textarea class="input" name="proof" rows="3" maxlength="1500" placeholder="동의 일자와 채널, 증빙 링크 등">${esc(blocked ? '' : address.permissionProof)}</textarea></label>
      <label>근거 유효 기한<input class="input" name="expiresOn" type="date" value="${esc(blocked ? '' : address.permissionExpiresOn)}"></label>
      <div class="so-actions"><button class="btn btn-primary btn-sm" type="submit">이 주소의 근거 저장</button>${button('닫기', 'close-permission')}</div>
    </form>`;
  }

  function renderDraftRow(draft) {
    const address = recipient(draft);
    const id = esc(draft.opportunityId);
    const allowed = address?.permissionStatus === 'allowed';
    const addresses = draft.recipients.map((item) => `<option value="${esc(item.email)}"${item.email === address?.email ? ' selected' : ''}>${esc(item.email)}${item.label ? ` · ${esc(item.label)}` : ''}</option>`).join('');
    return `<article class="so-draft">
      <div class="so-draft-head">
        <label class="so-check"><input type="checkbox" value="${id}" data-so-select${selected.has(draft.opportunityId) ? ' checked' : ''}${allowed ? '' : ' disabled'}><span><strong>${esc(draft.customerName)}</strong><span class="sc-meta">${esc(draft.title || draft.subject)}</span></span></label>
        ${address ? `<span class="sc-badge${allowed ? ' sc-badge-good' : ''}">${esc(permissions[address.permissionStatus] || '발송 근거 필요')}</span>` : '<span class="sc-badge">이메일 미등록</span>'}
      </div>
      ${address ? `<div class="so-recipient"><label>수신 주소<select class="select" data-so-address="${id}">${addresses}</select></label>${button('발송 근거', 'permission', draft.opportunityId)}</div>` : ''}
      ${address && permissionFor === draft.opportunityId ? permissionForm(draft, address) : ''}
      <details class="so-preview"><summary>메일 미리보기</summary><p><strong>${esc(draft.subject)}</strong></p><div class="so-message-text">${esc(draft.body)}</div></details>
    </article>`;
  }

  function draftRows() {
    if (!data.drafts.length) return empty(search ? '검색 결과가 없습니다.' : '저장된 대관 기회 메일 초안이 없습니다.');
    return data.drafts.map(renderDraftRow).join('');
  }

  function renderJobs() {
    return data.jobs.map((job) => `<article class="so-record">
      <div><strong>${esc(job.subject)}</strong><p class="sc-meta">${esc(job.recipient)}${job.customerName ? ` · ${esc(job.customerName)}` : ''}${job.mode === 'test' ? ' · 테스트' : ''}</p><p class="sc-meta">${time(job.sentAt || job.scheduledAt)}</p>${jobNotes[job.errorCode] ? `<p class="sc-meta">${esc(jobNotes[job.errorCode])}</p>` : ''}</div>
      <div class="so-actions"><span class="sc-badge${job.status === 'sent' ? ' sc-badge-good' : ''}">${esc(jobLabels[job.status] || job.status)}</span>${job.status === 'scheduled' ? button('예약 취소', 'cancel-job', job.id) : ''}</div>
    </article>`).join('') || empty('발송 이력이 없습니다.');
  }

  function renderReview() {
    return `<section class="so-review so-stack" aria-labelledby="so-review-heading">
      <h3 id="so-review-heading">발송 내용 최종 확인</h3>
      <div class="so-info"><p>발신 계정 <strong>${esc(review.account.email)}</strong></p><p>예약 <strong>${esc(time(review.scheduledAt))}</strong> · 수신 주소 ${review.items.length}개</p></div>
      ${review.items.map(({ draft, email }) => `<details class="so-preview" open><summary>${esc(draft.customerName)} · ${esc(email)}</summary><p><strong>${esc(campaignSubject(draft.subject))}</strong></p><div class="so-message-text">${esc(draft.body.trimEnd())}<span class="so-mail-footer">${esc(campaignFooter())}</span></div></details>`).join('')}
      <div class="so-actions">${button('돌아가기', 'close-review')}${button(`${review.items.length}건 예약 발송 승인`, 'approve', '', false, true)}</div>
    </section>`;
  }

  function renderSend() {
    if (review) return renderReview();
    return `<div class="so-stack">
      <section class="so-stack" aria-labelledby="so-send-heading">
        <div><h3 id="so-send-heading">예약 발송 검토</h3><p class="sc-meta">메일 초안은 고객 상세의 대관 기회에서 수정할 수 있습니다.</p></div>
        ${data.configuration.campaignReady ? '' : '<p class="so-info">예약 발송 설정을 완료하면 선택한 메일을 검토하고 예약할 수 있습니다. 발신 계정 탭에서 설정 상태를 확인할 수 있습니다.</p>'}
        <div class="so-fields">
          <label>발신 계정<select class="select" data-so-account>${accountOptions() || '<option value="">연결된 계정 없음</option>'}</select></label>
          <label>예약 시간 (한국 시간)<input class="input" type="datetime-local" data-so-scheduled step="60" min="${localSchedule(0)}" max="${localSchedule(scheduleDays * 24 * 60)}" value="${esc(scheduled)}"></label>
        </div>
        <form data-so-form="search" class="so-recipient so-search">
          <label>고객·제목 검색<input class="input" type="search" name="query" maxlength="120" value="${esc(search)}"></label>
          <button class="btn btn-light btn-sm" type="submit">검색</button>
        </form>
        <div class="so-drafts" data-so-drafts>${draftRows()}</div>
        <div class="so-actions so-draft-foot"><span class="sc-meta" data-so-count role="status">${selectionLabel()}</span>${button('선택한 메일 검토', 'review', '', !canReview(), true)}</div>
      </section>
      <section class="so-stack" aria-labelledby="so-jobs-heading"><div class="sc-section-head"><h3 id="so-jobs-heading">예약·발송 이력</h3>${button('이력 새로고침', 'refresh')}</div><div class="so-stack">${renderJobs()}</div></section>
    </div>`;
  }

  function renderReplies() {
    const canSync = data.accounts.some((item) => hasScope(item, readScope));
    return `<div class="so-stack">
      <div class="sc-section-head"><h3>연결된 대화의 회신</h3>${button('새 회신 확인', 'sync', '', !canSync)}</div>
      ${canSync ? '' : '<p class="so-info">발신 계정에서 회신 읽기를 연결하면 보낸 메일의 대화를 확인할 수 있습니다.</p>'}
      ${data.replies.map((reply) => `<article class="so-record so-reply">
        <div><strong>${esc(reply.subject || '(제목 없음)')}</strong><p class="sc-meta">${esc(reply.sender)}${reply.customerName ? ` · ${esc(reply.customerName)}` : ''} · ${time(reply.receivedAt)}</p>${reply.snippet ? `<p>${esc(reply.snippet)}</p>` : ''}</div>
        <div class="so-actions"><span class="sc-badge">${esc(replyLabels[reply.kind] || '회신')}</span>
          ${reply.bodyAvailable ? button(replyBodies.has(reply.id) ? '원문 닫기' : '원문 보기', 'reply-body', reply.id) : ''}
          ${reply.handledAt ? '<span class="sc-meta">처리 완료</span>' : button('처리 완료', 'handled', reply.id)}
        </div>
        ${replyBodies.has(reply.id) ? `<div class="so-message-text so-reply-body">${esc(replyBodies.get(reply.id) || '표시할 텍스트가 없습니다.')}</div>` : ''}
      </article>`).join('') || empty('확인할 회신이 없습니다.')}
    </div>`;
  }

  function render() {
    tabNav.innerHTML = Object.entries(tabs).map(([key, label]) => `<button class="btn btn-light btn-sm" type="button" data-so-action="tab" data-so-id="${key}" aria-pressed="${tab === key}">${label}</button>`).join('');
    main.innerHTML = data ? (tab === 'accounts' ? renderAccounts() : tab === 'send' ? renderSend() : renderReplies()) : empty(busy ? '메일 컨택을 불러오는 중입니다.' : '메일 컨택을 불러오지 못했습니다.');
  }

  function canReview() {
    return !!(data.configuration.campaignReady && checkedAccount() && selected.size);
  }

  function campaignSubject(subject) {
    return (subject.startsWith('(광고)') ? subject : `(광고) ${subject}`).trim();
  }

  function campaignFooter() {
    return `\n\n${data.configuration.senderName}\n${data.configuration.senderContact}\n무료 수신거부 및 수신동의 철회: [주소별 링크 자동 추가]`;
  }

  function selectionLabel() {
    return `${selected.size} / ${maxApproval}건 선택`;
  }

  function updateSelection() {
    main.querySelector('[data-so-count]').textContent = selectionLabel();
    main.querySelector('[data-so-action="review"]').disabled = !canReview();
  }

  function refreshDraftRows() {
    main.querySelector('[data-so-drafts]').innerHTML = draftRows();
    updateSelection();
  }

  async function refresh() {
    const response = await admin.A(search ? `${endpoint}?q=${encodeURIComponent(search)}` : endpoint);
    data = {
      configuration: response.configuration || {},
      accounts: response.accounts || [], drafts: response.drafts || [],
      jobs: response.jobs || [], replies: response.replies || []
    };
    if (!checkedAccount()) accountId = data.accounts.find((item) => hasScope(item, sendScope))?.id || '';
    for (const draft of data.drafts) {
      const current = selected.get(draft.opportunityId);
      if (!current) continue;
      const address = draft.recipients.find((item) => item.email === current.email);
      if (address?.permissionStatus === 'allowed') {
        choices.set(draft.opportunityId, address.email);
        selected.set(draft.opportunityId, { draft, email: address.email });
      } else selected.delete(draft.opportunityId);
    }
    render();
  }

  async function run(operation) {
    if (busy) return;
    busy = true;
    main.setAttribute('aria-busy', 'true');
    notice();
    try {
      await operation();
    } catch (error) {
      if (admin.guard(error)) dialog.close();
      else notice(error.message || '요청을 처리하지 못했습니다.', 'error');
    } finally {
      busy = false;
      main.removeAttribute('aria-busy');
      if (!data) render();
    }
  }

  function post(path, body) {
    return admin.A(endpoint + path, { method: 'POST', body });
  }

  function prepareReview() {
    const account = checkedAccount();
    const date = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(scheduled) ? new Date(`${scheduled}:00+09:00`) : null;
    if (!canReview() || !date || !Number.isFinite(date.getTime()) || date.getTime() <= Date.now() || date.getTime() > Date.now() + scheduleDays * 864e5) {
      notice('발신 계정과 대상을 확인하고, 지금부터 30일 이내의 예약 시간을 선택해 주세요.', 'error');
      return;
    }
    const items = Array.from(selected.values());
    if (new Set(items.map(({ email }) => email?.toLowerCase())).size !== items.length) {
      notice('같은 이메일 주소가 여러 번 선택됐습니다. 수신 주소별로 한 건씩 선택해 주세요.', 'error');
      return;
    }
    review = { batchId: crypto.randomUUID(), account, items, scheduledAt: date.toISOString() };
    notice();
    render();
    main.querySelector('[data-so-action="approve"]').focus();
  }

  async function openConnect(mode, id) {
    const result = await post('/connect', mode === 'read' || id ? { mode, accountId: id } : { mode });
    const url = new URL(result.authorizeUrl);
    if (url.origin !== 'https://accounts.google.com' || url.username || url.password) throw new Error('Google 연결 주소를 확인할 수 없습니다.');
    window.location.assign(url.href);
  }

  async function processAction(action, id) {
    if (action === 'connect-send' || action === 'connect-read') return openConnect(action.endsWith('send') ? 'send' : 'read', id);
    if (action === 'reply-body') {
      if (replyBodies.has(id)) replyBodies.delete(id);
      else replyBodies.set(id, (await admin.A(`${endpoint}/replies/${encodeURIComponent(id)}/body`)).body || '');
      render();
      Array.from(main.querySelectorAll('[data-so-action="reply-body"]')).find((item) => item.dataset.soId === id)?.focus();
      return;
    }
    let message;
    switch (action) {
    case 'refresh':
      return refresh();
    case 'disconnect':
      await post('/disconnect', { accountId: id });
      replyBodies.clear();
      message = '발신 계정 연결을 해제했습니다.';
      break;
    case 'test': {
      const response = await post('/test', { accountId: id });
      message = response.job?.status === 'sent' ? '연결된 내 주소로 시험 메일을 보냈습니다.' : '시험 발송 요청을 처리했습니다. 발송 이력에서 결과를 확인해 주세요.';
      break;
    }
    case 'approve': {
      if (!review) return;
      const response = await post('/approve', { batchId: review.batchId, accountId: review.account.id, scheduledAt: review.scheduledAt,
        items: review.items.map(({ draft, email }) => ({ opportunityId: draft.opportunityId, email, expectedUpdatedAt: draft.updatedAt })) });
      review = null;
      selected.clear();
      message = response.existing ? `메일 ${response.existing}건이 이미 대기열에 등록되어 있습니다.` : `검토한 메일 ${response.queued}건을 발송 대기열에 등록했습니다.`;
      break;
    }
    case 'cancel-job':
      await post('/cancel', { jobId: id });
      message = '발송 예약을 취소했습니다.';
      break;
    case 'sync':
      await post('/sync', {});
      message = '연결된 메일의 회신을 확인했습니다.';
      break;
    case 'handled':
      await post('/replies/handled', { replyId: id });
      message = '회신을 처리 완료로 표시했습니다.';
      break;
    default:
      return;
    }
    try { await refresh(); }
    catch (error) {
      if (admin.guard(error)) throw error;
      notice(`${message} 목록은 다시 열어 확인해 주세요.`, 'success');
      return;
    }
    notice(message, 'success');
  }

  dialog.addEventListener('click', (event) => {
    const control = event.target.closest('[data-so-action]');
    if (!control) return;
    const { soAction: action, soId: id } = control.dataset;
    if (action === 'close') return dialog.close();
    if (busy) return;
    if (action === 'tab') {
      tab = id;
      render();
      tabNav.querySelector('[aria-pressed="true"]')?.focus();
    } else if (action === 'permission' || action === 'close-permission') {
      const closing = action === 'close-permission' || permissionFor === id;
      const draftId = closing ? permissionFor : id;
      permissionFor = closing ? '' : id;
      refreshDraftRows();
      if (!closing) main.querySelector('[data-so-form="permission"] [name="status"]')?.focus();
      else Array.from(main.querySelectorAll('[data-so-action="permission"]')).find((item) => item.dataset.soId === draftId)?.focus();
    } else if (action === 'review') prepareReview();
    else if (action === 'close-review') {
      review = null;
      render();
      main.querySelector('[data-so-action="review"]')?.focus();
    } else {
      control.disabled = true;
      run(() => processAction(action, id)).finally(() => { control.disabled = false; });
    }
  });

  dialog.addEventListener('change', (event) => {
    const control = event.target;
    if (control.hasAttribute('data-so-select')) {
      if (control.checked) {
        if (selected.size >= maxApproval) {
          control.checked = false;
          return notice(`한 번에 최대 ${maxApproval}건까지 검토할 수 있습니다.`, 'error');
        }
        const draft = data.drafts.find((item) => item.opportunityId === control.value);
        const address = draft && recipient(draft);
        if (address?.permissionStatus === 'allowed') selected.set(control.value, { draft, email: address.email });
      } else selected.delete(control.value);
      updateSelection();
    } else if (control.hasAttribute('data-so-address')) {
      const id = control.dataset.soAddress;
      choices.set(id, control.value);
      selected.delete(id);
      permissionFor = '';
      refreshDraftRows();
      Array.from(main.querySelectorAll('[data-so-address]')).find((item) => item.dataset.soAddress === id)?.focus();
    } else if (control.hasAttribute('data-so-account')) {
      accountId = control.value;
      updateSelection();
    } else if (control.hasAttribute('data-so-scheduled')) scheduled = control.value;
  });

  dialog.addEventListener('input', (event) => {
    if (event.target.hasAttribute('data-so-scheduled')) scheduled = event.target.value;
  });

  dialog.addEventListener('submit', (event) => {
    const form = event.target;
    const kind = form.dataset.soForm;
    if (kind !== 'permission' && kind !== 'search') return;
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(form));
    if (kind === 'search') {
      const query = values.query.trim();
      const previous = search;
      run(async () => {
        search = query;
        permissionFor = '';
        try { await refresh(); }
        catch (error) {
          search = previous;
          throw error;
        }
        main.querySelector('[name="query"]')?.focus();
      });
      return;
    }
    const reason = values.reason.trim();
    const proof = values.proof.trim();
    if (values.status === 'allowed' && (!reason || !proof)) return notice('발송에 동의한 근거와 확인 기록을 입력해 주세요.', 'error');
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    run(async () => {
      await post('/permission', { customerId: form.dataset.customer, email: form.dataset.address, status: values.status, reason, proof, ...(values.expiresOn ? { expiresOn: values.expiresOn } : {}) });
      permissionFor = '';
      try { await refresh(); }
      catch (error) {
        if (admin.guard(error)) throw error;
        notice('발송 근거를 저장했습니다. 목록은 다시 열어 확인해 주세요.', 'success');
        return;
      }
      notice('이 주소의 발송 설정을 저장했습니다.', 'success');
    }).finally(() => { submit.disabled = false; });
  });

  function open() {
    if (dialog.open || busy || !admin.visible() || view.hidden) return;
    data = null;
    review = null;
    selected.clear();
    replyBodies.clear();
    search = '';
    permissionFor = '';
    scheduled = localSchedule();
    dialog.showModal();
    run(async () => {
      render();
      await refresh();
      const url = new URL(window.location.href);
      const oauthResult = url.searchParams.get('salesGmail');
      if (!oauthResult) return;
      url.searchParams.delete('salesGmail');
      window.history.replaceState(null, '', url);
      const text = Object.hasOwn(oauthNotices, oauthResult) ? oauthNotices[oauthResult] : 'Gmail 연결을 완료하지 못했습니다. 관리자에게 알려 주세요.';
      notice(text, oauthResult === 'connected' ? 'success' : 'error');
    });
  }

  function checkOAuthReturn() {
    if (new URL(window.location.href).searchParams.has('salesGmail')) open();
  }

  trigger.addEventListener('click', open);
  dialog.addEventListener('close', () => { if (admin.visible() && !view.hidden) trigger.focus(); });
  admin.register('sales-crm', checkOAuthReturn);
  if (admin.current() === 'sales-crm') checkOAuthReturn();
})();
