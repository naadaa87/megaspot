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
  const tabs = { send: '발송 검토·예약', followups: '후속 메일', replies: '회신함', drafts: '문안 일괄 수정', accounts: '발신 설정' };
  const followupLabels = { planned: '계획', approved: '승인 · 앞 메일 발송 대기', queued: '발송 예약', sent: '발송 완료', canceled: '취소' };
  const stopNotes = { RECIPIENT_REPLIED: '회신이 와서 멈췄습니다.', RECIPIENT_UNSUBSCRIBED: '수신거부로 멈췄습니다.', recipient_opted_out: '수신거부로 멈췄습니다.', RECIPIENT_BOUNCED: '반송으로 멈췄습니다.', RECIPIENT_AUTO_REPLIED: '자동 회신이 와서 멈췄습니다.', PERMISSION_BLOCKED: '발송 차단으로 멈췄습니다.', PERMISSION_REQUIRED: '발송 근거가 없어 멈췄습니다.', PERMISSION_EXPIRES: '발송 근거 기한이 지나 멈췄습니다.', ADMIN_CANCELED: '관리자가 취소했습니다.', OPPORTUNITY_PROGRESSED: '대관 기회 진행 상태가 바뀌어 멈췄습니다.', FOLLOWUP_THREAD_ACTIVITY: 'Gmail 대화에 새 메일이 있어 멈췄습니다.', FOLLOWUP_READ_SCOPE: '회신 읽기 연결이 없어 멈췄습니다.', FOLLOWUP_THREAD_UNAVAILABLE: 'Gmail 대화를 확인하지 못해 멈췄습니다.', SENDER_DISCONNECTED: '발신 계정 연결이 해제됐습니다.', PREVIOUS_STEP_STOPPED: '앞 메일이 발송되지 않아 멈췄습니다.', GMAIL_REJECTED: 'Gmail이 거부해 멈췄습니다.' };
  const bulkSkips = { blocked: '발송 차단', allowed: '이미 근거 있음', no_source: '출처 URL 없음', not_customer: '고객 주소 아님' };
  const templateVariables = '{업체명} {상위기관} {담당부서} {담당자} {행사명} {행사유형}';
  const permissions = { allowed: '발송 근거 확인', blocked: '발송 차단', expired: '근거 기한 만료' };
  const jobLabels = { scheduled: '발송 예약', sending: '발송 중', sent: '발송 처리 완료', failed: '발송 실패', uncertain: '보낸편지함 확인 필요', canceled: '예약 취소', blocked: '발송 차단' };
  const jobNotes = { FOLLOWUP_THREAD_RETRY: 'Gmail 대화를 다시 확인한 뒤 보냅니다.', FOLLOWUP_THREAD_ACTIVITY: 'Gmail 대화에 새 메일이 있어 보내지 않았습니다.', RECIPIENT_REPLIED: '회신이 와서 보내지 않았습니다.', ADMIN_CANCELED: '관리자가 취소했습니다.', GMAIL_REJECTED: 'Gmail에서 발송 요청을 거부했습니다.', GMAIL_RESULT_UNKNOWN: '발신 계정의 보낸편지함에서 발송 여부를 확인해 주세요.', PERMISSION_BLOCKED: '수신 주소의 발송 설정이 변경됐습니다.', SENDER_DISCONNECTED: '발신 계정 연결이 해제됐습니다.', SENDER_UNCONFIGURED: '발신자 정보 설정을 확인해 주세요.', recipient_opted_out: '수신자가 수신을 거부했습니다.' };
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
  let tab = 'send';
  let data = null;
  let busy = false;
  let accountId = '';
  let scheduled = '';
  let search = '';
  let permissionFor = '';
  let review = null;
  let bulkOpen = false;
  let draftGroup = '';
  const bulkPicked = new Set();
  let templateEdit = null;
  const tool = { mode: 'replace', templateId: '', find: '', replace: '', subject: true, body: true, followups: true, targets: null, preview: null, picked: new Set() };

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
    return draft.recipients.find((item) => item.email === choices.get(draft.opportunityId))
      || draft.recipients.find((item) => item.permissionStatus === 'allowed') || draft.recipients[0];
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
      ${address ? `<div class="so-recipient"><label>수신 주소<select class="select" data-so-address="${id}">${addresses}</select></label>${button(allowed ? '발송 근거' : '발송 근거 입력', 'permission', draft.opportunityId, false, !allowed && address.permissionStatus !== 'blocked')}</div>` : ''}
      ${address && !allowed ? `<p class="so-why">${esc(address.permissionStatus === 'blocked' ? '이 주소는 발송 차단 상태라 선택할 수 없습니다. 다른 주소가 있으면 바꿔 주세요.' : '이 주소의 발송 근거가 없어 선택할 수 없습니다. 근거를 입력하면 선택할 수 있습니다.')}</p>` : ''}
      <label class="so-check"><input type="checkbox" data-so-attach value="${id}"${draft.attachProposal ? ' checked' : ''}><span>공간 제안서 넣기<span class="sc-meta">요약본 첨부(${esc(proposal().attachmentSize)}) · 상세본 링크(${esc(proposal().detailSize)}) · 후속 메일에는 링크만</span></span></label>
      ${address && permissionFor === draft.opportunityId ? permissionForm(draft, address) : ''}
      <details class="so-preview"><summary>메일 미리보기</summary><p><strong>${esc(draft.subject)}</strong></p><div class="so-message-text">${esc(draft.body)}</div></details>
      ${plannedSteps(draft).length ? `<p class="sc-meta">후속 메일 ${plannedSteps(draft).map((item) => `${item.step}차(${item.delayDays}일 뒤)`).join(' · ')} 계획 · 1차 승인 때 함께 승인할 수 있습니다.</p>` : ''}
    </article>`;
  }

  function plannedSteps(item) {
    return (item.followups || []).filter((step) => step.status === 'planned');
  }

  function bulkCandidates() {
    const seen = new Map();
    for (const draft of data.drafts) {
      for (const address of draft.recipients) {
        if (!['unverified', 'expired'].includes(address.permissionStatus) || seen.has(address.email)) continue;
        seen.set(address.email, { customerId: draft.customerId, customerName: draft.customerName, ...address });
      }
    }
    return Array.from(seen.values());
  }

  function renderBulk() {
    const list = bulkCandidates();
    const rows = list.map((item) => `<label class="so-check"><input type="checkbox" data-so-bulk value="${esc(item.email)}"${bulkPicked.has(item.email) ? ' checked' : ''}${item.sourceUrl ? '' : ' disabled'}><span><strong>${esc(item.email)}</strong><span class="sc-meta">${esc(item.customerName)} · ${item.sourceUrl ? `출처 ${esc(item.sourceUrl)}` : '출처 URL 없음 · 개별 입력 필요'}</span></span></label>`).join('');
    return `<form class="so-stack so-info" data-so-form="bulk-permission">
      <p><strong>발송 근거 일괄 입력</strong></p>
      <p class="sc-meta">사유는 “공식 홈페이지 등에 공개된 업무용 이메일”, 확인 기록은 각 연락처의 출처 URL로 저장합니다. 발송 차단 주소와 이미 근거가 있는 주소는 바꾸지 않습니다.</p>
      ${rows || empty('근거 입력이 필요한 주소가 없습니다.')}
      <div class="so-fields"><label>근거 유효 기한 (선택)<input class="input" name="expiresOn" type="date"></label></div>
      <div class="so-actions">${button('출처 있는 주소 모두 선택', 'bulk-all', '', !list.some((item) => item.sourceUrl))}<button class="btn btn-primary btn-sm" type="submit"${bulkPicked.size ? '' : ' disabled'}>${bulkPicked.size}개 주소에 근거 입력</button>${button('닫기', 'bulk-permission')}</div>
    </form>`;
  }

  function stepLine(item) {
    const note = item.status === 'canceled' && stopNotes[item.cancelReason] ? ` · ${stopNotes[item.cancelReason]}` : '';
    return `<li>${esc(item.step)}차 · 앞 메일 ${esc(item.delayDays)}일 뒤 · <strong>${esc(followupLabels[item.status] || item.status)}</strong>${esc(note)}</li>`;
  }

  function followupForm(item) {
    const byStep = new Map((item.followups || []).map((step) => [step.step, step]));
    const fields = [2, 3].map((number) => {
      const current = byStep.get(number);
      if (current?.status === 'sent') return `<p class="sc-meta">${number}차 후속 메일은 발송했습니다.</p>`;
      return `<label>${number}차 · 앞 메일 며칠 뒤<input class="input" type="number" name="delay${number}" min="1" max="30" value="${esc(current?.delayDays || '')}" placeholder="${number === 2 ? '3' : '7'}"></label>
        <label>${number}차 본문 (제목은 1차와 같고, 같은 Gmail 대화에 답장으로 보냅니다)<textarea class="input" name="body${number}" rows="5" maxlength="20000">${esc(current?.body || '')}</textarea></label>`;
    }).join('');
    return `<form class="so-form" data-so-form="followups" data-opportunity="${esc(item.opportunityId)}" data-version="${esc(item.followupVersion)}">
      ${fields}
      <p class="sc-meta">본문 아래에 광고 발신자 정보와 수신거부 링크가 자동으로 붙습니다. 비워 둔 단계는 저장하지 않습니다.</p>
      <div class="so-actions"><button class="btn btn-light btn-sm" type="submit">후속 메일 계획 저장</button></div>
    </form>`;
  }

  function renderFollowupItem(item, sent) {
    const steps = item.followups || [];
    const locked = steps.some((step) => ['approved', 'queued'].includes(step.status));
    const planned = plannedSteps(item).length > 0;
    const blockedReason = !sent ? '' : item.replyCount ? '회신·반송이 있어 후속 메일을 보내지 않습니다.' : !item.readConnected ? '발신 계정에 회신 읽기를 연결해야 후속 메일을 예약할 수 있습니다.' : !['미접촉', '연락 완료'].includes(item.opportunityStatus) ? `진행 상태가 ‘${item.opportunityStatus}’이라 후속 메일을 보내지 않습니다.` : '';
    return `<article class="so-draft">
      <div class="so-draft-head"><span><strong>${esc(item.customerName)}</strong><span class="sc-meta">${esc(item.title || item.subject)}</span></span>
        <span class="sc-badge${sent ? ' sc-badge-good' : ''}">${sent ? `1차 발송 ${esc(time(item.sentAt))}` : '1차 미발송'}</span></div>
      ${sent ? `<p class="sc-meta">${esc(item.recipient)} · ${esc(item.opportunityStatus)}${item.nextContactDate ? ` · 다음 연락일 ${esc(item.nextContactDate)}` : ''}</p>` : '<p class="sc-meta">1차 메일을 승인할 때 계획한 후속 메일을 함께 승인합니다.</p>'}
      ${steps.length ? `<ul class="so-steps">${steps.map(stepLine).join('')}</ul>` : ''}
      ${blockedReason ? `<p class="so-info">${esc(blockedReason)}</p>` : ''}
      ${locked || (sent && blockedReason && item.replyCount) ? '' : `<details class="so-preview"><summary>후속 메일 문안 ${steps.length ? '수정' : '작성'}</summary>${followupForm(item)}</details>`}
      <div class="so-actions">
        ${sent && planned && !locked ? button('후속 메일 예약 승인', 'followup-approve', item.opportunityId, !!blockedReason || !data.configuration.campaignReady, true) : ''}
        ${locked ? button('남은 후속 메일 취소', 'followup-cancel', item.opportunityId) : ''}
      </div>
    </article>`;
  }

  function renderFollowups() {
    const sent = data.threads.map((item) => renderFollowupItem(item, true)).join('');
    const drafts = data.drafts.map((item) => renderFollowupItem(item, false)).join('');
    return `<div class="so-stack">
      <div class="so-info"><p>1차 메일 뒤 회신·수신거부·반송이 없으면 정한 날짜에 2·3차 메일을 같은 Gmail 대화의 답장으로 보냅니다. 회신·수신거부·차단·반송이 생기거나 진행 상태를 ‘회신’ 이후로 바꾸면 남은 후속 메일은 자동으로 취소됩니다. 예약된 후속 메일 날짜는 고객 목록의 다음 연락일에 표시됩니다.</p></div>
      <section class="so-stack" aria-labelledby="so-thread-heading"><h3 id="so-thread-heading">1차 발송한 메일</h3>${sent || empty('1차 발송한 메일이 없습니다.')}</section>
      <section class="so-stack" aria-labelledby="so-plan-heading"><h3 id="so-plan-heading">발송 전 초안</h3>${drafts || empty('발송 전 초안이 없습니다.')}</section>
    </div>`;
  }

  function templateForm() {
    const current = data.templates.find((item) => item.id === templateEdit) || {};
    return `<form class="so-form so-info" data-so-form="template" data-id="${esc(current.id || '')}" data-updated="${esc(current.updatedAt || '')}">
      <label>템플릿 이름<input class="input" name="name" maxlength="100" value="${esc(current.name || '')}" required></label>
      <label>제목<input class="input" name="subject" maxlength="300" value="${esc(current.subject || '')}" required></label>
      <label>본문<textarea class="input" name="body" rows="8" maxlength="20000" required>${esc(current.body || '')}</textarea></label>
      <label class="so-check"><input type="checkbox" name="attachProposal"${current.attachProposal === false ? '' : ' checked'}><span>공간 제안서 넣기 (요약본 첨부·상세본 링크)</span></label>
      <p class="sc-meta">쓸 수 있는 변수: ${esc(templateVariables)}. 값이 빈 고객에 대비해 <code>{담당부서|담당자}</code>처럼 | 뒤에 대신 쓸 말을 적을 수 있습니다.</p>
      <div class="so-actions"><button class="btn btn-primary btn-sm" type="submit">템플릿 저장</button>${button('닫기', 'template-close')}</div>
    </form>`;
  }

  function toolTargets() {
    if (!tool.targets) tool.targets = new Set(data.drafts.map((item) => item.opportunityId));
    for (const value of Array.from(tool.targets)) if (!data.drafts.some((item) => item.opportunityId === value)) tool.targets.delete(value);
    return tool.targets;
  }

  function renderPreview() {
    if (!tool.preview) return '';
    const items = tool.preview.items;
    const ready = items.filter(previewReady);
    const rows = items.map((item) => {
      const status = item.locked ? '예약·발송됨 · 바꾸지 않음' : item.problems.length ? `확인 필요 · ${item.problems.join(', ')}` : item.changed ? `${item.matches ? `${item.matches}곳 · ` : ''}변경` : '변경 없음';
      return `<details class="so-preview"><summary><label class="so-check"><input type="checkbox" data-so-apply value="${esc(item.opportunityId)}"${tool.picked.has(item.opportunityId) ? ' checked' : ''}${previewReady(item) ? '' : ' disabled'}><span>${esc(item.customerName)} · ${esc(item.title)} <span class="sc-meta">${esc(status)}</span></span></label></summary>
        ${item.changed ? `${item.after.attachProposal !== item.before.attachProposal ? `<p class="sc-meta">공간 제안서 ${item.after.attachProposal ? '넣기' : '빼기'}</p>` : ''}<p class="sc-meta">바뀐 뒤</p><p><strong>${esc(item.after.subject)}</strong></p><div class="so-message-text">${esc(item.after.body)}</div>${item.followups.map((step) => `<p class="sc-meta">${esc(step.step)}차 후속 메일</p><div class="so-message-text">${esc(step.after)}</div>`).join('')}<p class="sc-meta">바뀌기 전</p><p>${esc(item.before.subject)}</p><div class="so-message-text">${esc(item.before.body)}</div>` : ''}
      </details>`;
    }).join('');
    return `<section class="so-stack" aria-labelledby="so-preview-heading"><h3 id="so-preview-heading">미리보기 · 바꿀 수 있는 초안 ${ready.length}건</h3>${rows || empty('대상이 없습니다.')}
      <div class="so-actions so-draft-foot"><span class="sc-meta">${tool.picked.size}건 선택 · 승인된 발송본은 바뀌지 않습니다.</span>${button(`${tool.picked.size}건 적용`, 'draft-apply', '', !tool.picked.size, true)}</div></section>`;
  }

  function previewReady(item) {
    return item.changed && !item.locked && !item.problems.length;
  }

  function renderDraftsTool() {
    const targets = toolTargets();
    const templates = data.templates.map((item) => `<article class="so-record"><div><strong>${esc(item.name)}</strong><p class="sc-meta">${esc(item.subject)}</p></div><div class="so-actions">${button('편집', 'template-edit', item.id)}${button('삭제', 'template-delete', item.id)}</div></article>`).join('');
    const templateOptions = data.templates.map((item) => `<option value="${esc(item.id)}"${item.id === tool.templateId ? ' selected' : ''}>${esc(item.name)}</option>`).join('');
    const targetRows = data.drafts.map((item) => `<label class="so-check"><input type="checkbox" data-so-target value="${esc(item.opportunityId)}"${targets.has(item.opportunityId) ? ' checked' : ''}><span>${esc(item.customerName)} <span class="sc-meta">${esc(item.title || item.subject)}</span></span></label>`).join('');
    return `<div class="so-stack">
      <section class="so-stack" aria-labelledby="so-template-heading">
        <div class="sc-section-head"><h3 id="so-template-heading">문안 템플릿</h3>${button('새 템플릿', 'template-new')}</div>
        ${templateEdit !== null ? templateForm() : ''}
        ${templates || empty('저장된 템플릿이 없습니다.')}
      </section>
      <section class="so-stack" aria-labelledby="so-tool-heading">
        <h3 id="so-tool-heading">여러 초안 한꺼번에 바꾸기</h3>
        <form class="so-form so-info" data-so-form="draft-tool">
          <label>방법<select class="select" name="mode" data-so-tool-mode><option value="replace"${tool.mode === 'replace' ? ' selected' : ''}>공통 문구 찾아 바꾸기</option><option value="template"${tool.mode === 'template' ? ' selected' : ''}>템플릿 적용</option></select></label>
          ${tool.mode === 'template' ? `<label>템플릿<select class="select" name="templateId">${templateOptions || '<option value="">저장된 템플릿 없음</option>'}</select></label>` : `
          <label>찾을 문구<textarea class="input" name="find" rows="3" maxlength="2000">${esc(tool.find)}</textarea></label>
          <label>바꿀 문구<textarea class="input" name="replace" rows="3" maxlength="2000">${esc(tool.replace)}</textarea></label>
          <div class="so-actions"><label class="so-check"><input type="checkbox" name="subject"${tool.subject ? ' checked' : ''}><span>제목</span></label><label class="so-check"><input type="checkbox" name="body"${tool.body ? ' checked' : ''}><span>본문</span></label><label class="so-check"><input type="checkbox" name="followups"${tool.followups ? ' checked' : ''}><span>계획 중인 후속 메일 본문</span></label></div>`}
          <p class="sc-meta">예약하거나 보낸 메일, 승인된 후속 메일은 바뀌지 않습니다. 적용 전에 미리보기에서 확인합니다.</p>
          <div class="so-actions"><button class="btn btn-primary btn-sm" type="submit"${targets.size ? '' : ' disabled'}>${targets.size}건 미리보기</button></div>
        </form>
        <details class="so-preview"><summary>대상 초안 ${targets.size} / ${data.drafts.length}건</summary><div class="so-actions">${button('모두 선택', 'targets-all')}${button('모두 해제', 'targets-none')}</div><div class="so-stack">${targetRows || empty('초안이 없습니다.')}</div></details>
        ${renderPreview()}
      </section>
    </div>`;
  }

  // Drafts are grouped by whether they can be sent now, so blocked ones never sit between sendable ones.
  const draftGroups = {
    ready: ['발송 가능', '선택해서 바로 검토할 수 있습니다.'],
    needed: ['근거 필요', '발송 근거를 넣으면 발송 가능으로 옮겨집니다. 출처 URL이 있는 주소는 한꺼번에 넣을 수 있습니다.'],
    noemail: ['이메일 없음', '고객 상세의 연락 채널에 업무 이메일을 추가하면 여기서 보낼 수 있습니다.'],
    blocked: ['발송 차단', '수신거부·차단된 주소입니다. 다른 주소가 없으면 보내지 않습니다.'],
  };

  function groupOf(draft) {
    if (!draft.recipients.length) return 'noemail';
    if (draft.recipients.some((item) => item.permissionStatus === 'allowed')) return 'ready';
    if (draft.recipients.every((item) => item.permissionStatus === 'blocked')) return 'blocked';
    return 'needed';
  }

  function currentGroup() {
    if (draftGroup) return draftGroup;
    return Object.keys(draftGroups).find((key) => data.drafts.some((draft) => groupOf(draft) === key)) || 'ready';
  }

  function groupTabs() {
    const counts = Object.fromEntries(Object.keys(draftGroups).map((key) => [key, 0]));
    for (const draft of data.drafts) counts[groupOf(draft)]++;
    const active = currentGroup();
    return Object.entries(draftGroups).filter(([key]) => counts[key] || key === 'ready' || key === active)
      .map(([key, [label]]) => `<button class="btn btn-light btn-sm so-group so-group-${key}" type="button" data-so-action="draft-group" data-so-id="${key}" aria-pressed="${key === active}">${esc(label)} <strong>${counts[key]}</strong></button>`).join('');
  }

  function draftRows() {
    if (!data.drafts.length) return empty(search ? '검색 결과가 없습니다.' : '저장된 대관 기회 메일 초안이 없습니다.');
    const group = currentGroup();
    const rows = data.drafts.filter((draft) => groupOf(draft) === group);
    const head = `<p class="sc-meta so-group-note">${esc(draftGroups[group][1])}</p>${group === 'needed' ? `<div class="so-actions">${button(bulkOpen ? '근거 일괄 입력 닫기' : '출처 있는 주소 근거 일괄 입력', 'bulk-permission')}</div>${bulkOpen ? renderBulk() : ''}` : ''}`;
    return head + (rows.map(renderDraftRow).join('') || empty('이 묶음에 해당하는 초안이 없습니다.'));
  }

  function renderJobs() {
    return data.jobs.map((job) => `<article class="so-record">
      <div><strong>${esc(job.subject)}</strong><p class="sc-meta">${esc(job.recipient)}${job.customerName ? ` · ${esc(job.customerName)}` : ''}${job.mode === 'test' ? ' · 테스트' : ''}</p><p class="sc-meta">${time(job.sentAt || job.scheduledAt)}</p>${jobNotes[job.errorCode] ? `<p class="sc-meta">${esc(jobNotes[job.errorCode])}</p>` : ''}</div>
      <div class="so-actions">${job.step > 1 ? `<span class="sc-badge">후속 ${esc(job.step)}차</span>` : ''}<span class="sc-badge${job.status === 'sent' ? ' sc-badge-good' : ''}">${esc(jobLabels[job.status] || job.status)}</span>${job.status === 'scheduled' ? button('예약 취소', 'cancel-job', job.id) : ''}</div>
    </article>`).join('') || empty('발송 이력이 없습니다.');
  }

  function renderReview() {
    return `<section class="so-review so-stack" aria-labelledby="so-review-heading">
      <h3 id="so-review-heading">발송 내용 최종 확인</h3>
      <div class="so-info"><p>발신 계정 <strong>${esc(review.account.email)}</strong></p><p>예약 <strong>${esc(time(review.scheduledAt))}</strong> · 수신 주소 ${review.items.length}개</p></div>
      ${review.items.map(({ draft, email, followups }) => `<details class="so-preview" open><summary>${esc(draft.customerName)} · ${esc(email)}</summary><p><strong>${esc(campaignSubject(draft.subject))}</strong></p>
        <p class="so-attachment">${draft.attachProposal ? `첨부: ${esc(proposal().attachmentName)} (${esc(proposal().attachmentSize)}) · 상세 제안서 링크 <a href="${esc(proposal().detailUrl)}" target="_blank" rel="noopener">${esc(proposal().detailUrl)}</a>` : '첨부 없음 · 제안서 링크 없음'}</p>
        <div class="so-message-text">${esc(draft.body.trimEnd())}<span class="so-mail-footer">${esc(campaignFooter(draft.attachProposal))}</span></div>
        ${plannedSteps(draft).length ? `<label class="so-check"><input type="checkbox" data-so-followups value="${esc(draft.opportunityId)}"${followups ? ' checked' : ''}${canReadReplies() ? '' : ' disabled'}><span>후속 메일 ${plannedSteps(draft).length}건도 함께 승인${canReadReplies() ? '' : ' (회신 읽기 연결 필요)'}</span></label>
        ${plannedSteps(draft).map((step) => `<p class="sc-meta">${esc(step.step)}차 · 앞 메일 ${esc(step.delayDays)}일 뒤 · 같은 Gmail 대화에 답장</p><div class="so-message-text">${esc(step.body.trimEnd())}<span class="so-mail-footer">${esc(campaignFooter(draft.attachProposal))}</span></div>`).join('')}` : ''}</details>`).join('')}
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
        <div class="so-groups" role="group" aria-label="초안 묶음" data-so-groups>${groupTabs()}</div>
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

  function openReplies() {
    return data ? data.replies.filter((reply) => reply.kind === 'reply' && !reply.handledAt).length : 0;
  }

  // One line on every working tab: which account sends, today's use of the daily limit, or what needs fixing first.
  function renderStatus() {
    const configuration = data.configuration;
    const fix = (text) => `<div class="so-status so-status-warn" role="status"><span>${esc(text)}</span>${button('발신 설정 열기', 'tab', 'accounts')}</div>`;
    const sender = checkedAccount() || data.accounts.find((item) => hasScope(item, sendScope));
    if (!configuration.configured) return fix('Google 연결 설정이 끝나지 않아 메일을 보낼 수 없습니다.');
    if (!sender) {
      return fix(data.accounts.length ? 'Gmail 연결이 끊겼습니다. 다시 연결해야 예약 메일이 나갑니다.' : '발신할 Gmail 계정을 먼저 연결해 주세요.');
    }
    if (!configuration.campaignReady) return fix('예약 발송 설정(예약 실행·발신자 정보)이 끝나지 않았습니다.');
    const limit = configuration.dailyLimit || 20;
    const used = Number(sender.usedToday) || 0;
    const queued = Number(sender.queuedToday) || 0;
    const read = hasScope(sender, readScope);
    return `<div class="so-status${read ? '' : ' so-status-warn'}" role="status">
      <span><strong>${esc(sender.email)}</strong> · ${read ? '회신 읽기 연결됨' : '회신 읽기 미연결(후속 메일·회신함을 쓰려면 연결)'}</span>
      <span class="so-usage" title="하루 ${esc(limit)}통까지 보냅니다. 넘는 예약은 다음 날 이어서 나갑니다."><strong>오늘 ${esc(used)}/${esc(limit)}통</strong>${queued ? ` · 오늘 남은 예약 ${esc(queued)}건` : ''}</span>
      ${read ? '' : button('회신 읽기 연결', 'connect-read', sender.id, !configuration.configured)}
    </div>`;
  }

  function render() {
    const replyCount = openReplies();
    tabNav.innerHTML = Object.entries(tabs).map(([key, label]) => `<button class="btn btn-light btn-sm" type="button" data-so-action="tab" data-so-id="${key}" aria-pressed="${tab === key}">${label}${key === 'replies' && replyCount ? ` <span class="so-count" aria-label="미처리 ${replyCount}건">${replyCount}</span>` : ''}</button>`).join('');
    const views = { accounts: renderAccounts, send: renderSend, followups: renderFollowups, drafts: renderDraftsTool, replies: renderReplies };
    main.innerHTML = data ? `${tab === 'accounts' ? '' : renderStatus()}${(views[tab] || renderSend)()}` : empty(busy ? '메일 컨택을 불러오는 중입니다.' : '메일 컨택을 불러오지 못했습니다.');
  }

  function canReadReplies() {
    const account = checkedAccount();
    return !!account && hasScope(account, readScope);
  }

  function canReview() {
    return !!(data.configuration.campaignReady && checkedAccount() && selected.size);
  }

  function campaignSubject(subject) {
    return (subject.startsWith('(광고)') ? subject : `(광고) ${subject}`).trim();
  }

  function proposal() {
    return data.configuration.proposal || { attachmentName: '', attachmentSize: '', detailUrl: '', detailSize: '' };
  }

  function campaignFooter(withProposal = false) {
    const link = withProposal ? `\n\n상세 제안서 (PDF ${proposal().detailSize}): ${proposal().detailUrl}` : '';
    return `${link}\n\n${data.configuration.senderName}\n${data.configuration.senderContact}\n무료 수신거부 및 수신동의 철회: [주소별 링크 자동 추가]`;
  }

  function selectionLabel() {
    return `${selected.size} / ${maxApproval}건 선택`;
  }

  function updateSelection() {
    main.querySelector('[data-so-count]').textContent = selectionLabel();
    main.querySelector('[data-so-action="review"]').disabled = !canReview();
  }

  function refreshDraftRows() {
    main.querySelector('[data-so-groups]').innerHTML = groupTabs();
    main.querySelector('[data-so-drafts]').innerHTML = draftRows();
    updateSelection();
  }

  async function refresh() {
    const response = await admin.A(search ? `${endpoint}?q=${encodeURIComponent(search)}` : endpoint);
    data = {
      configuration: response.configuration || {},
      accounts: response.accounts || [], drafts: response.drafts || [],
      jobs: response.jobs || [], replies: response.replies || [],
      threads: response.threads || [], templates: response.templates || []
    };
    for (const email of Array.from(bulkPicked)) if (!bulkCandidates().some((item) => item.email === email && item.sourceUrl)) bulkPicked.delete(email);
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
    review = { batchId: crypto.randomUUID(), account, scheduledAt: date.toISOString(),
      items: items.map((item) => ({ ...item, followups: plannedSteps(item.draft).length > 0 && hasScope(account, readScope) })) };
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
        items: review.items.map(({ draft, email, followups }) => ({ opportunityId: draft.opportunityId, email, expectedUpdatedAt: draft.updatedAt,
          ...(followups ? { followups: true, followupVersion: draft.followupVersion } : {}) })) });
      review = null;
      selected.clear();
      message = response.existing ? `메일 ${response.existing}건이 이미 대기열에 등록되어 있습니다.` : `검토한 메일 ${response.queued}건을 발송 대기열에 등록했습니다.`;
      break;
    }
    case 'cancel-job':
      await post('/cancel', { jobId: id });
      message = '발송 예약을 취소했습니다. 남은 후속 메일도 함께 취소됩니다.';
      break;
    case 'followup-approve': {
      const item = data.threads.find((entry) => entry.opportunityId === id);
      if (!item || !window.confirm(`${item.customerName}에게 후속 메일 ${plannedSteps(item).length}건을 예약할까요? 회신·수신거부·반송이 생기면 자동으로 취소됩니다.`)) return;
      const response = await post('/followups/approve', { opportunityId: id, expectedVersion: item.followupVersion });
      message = response.queued ? '후속 메일을 예약했습니다.' : '후속 메일을 승인했습니다. 앞 메일 발송 후 예약됩니다.';
      break;
    }
    case 'followup-cancel':
      await post('/followups/cancel', { opportunityId: id });
      message = '남은 후속 메일을 취소했습니다.';
      break;
    case 'template-delete': {
      const item = data.templates.find((entry) => entry.id === id);
      if (!item || !window.confirm(`‘${item.name}’ 템플릿을 삭제할까요? 이미 적용한 초안은 그대로 남습니다.`)) return;
      await post('/templates/delete', { id });
      if (templateEdit === id) templateEdit = null;
      message = '템플릿을 삭제했습니다.';
      break;
    }
    case 'draft-apply': {
      if (!tool.preview || !tool.picked.size) return;
      const items = tool.preview.items.filter((item) => tool.picked.has(item.opportunityId)).map(({ opportunityId, hash }) => ({ opportunityId, hash }));
      const response = await post('/drafts/apply', { ...tool.preview.request, items });
      tool.preview = null;
      tool.picked.clear();
      message = `초안 ${response.updated}건을 바꿨습니다.`;
      break;
    }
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
    } else if (action === 'draft-group') {
      draftGroup = id;
      permissionFor = '';
      refreshDraftRows();
      main.querySelector(`[data-so-action="draft-group"][data-so-id="${id}"]`)?.focus();
    } else if (action === 'permission' || action === 'close-permission') {
      const closing = action === 'close-permission' || permissionFor === id;
      const draftId = closing ? permissionFor : id;
      permissionFor = closing ? '' : id;
      refreshDraftRows();
      if (!closing) main.querySelector('[data-so-form="permission"] [name="status"]')?.focus();
      else Array.from(main.querySelectorAll('[data-so-action="permission"]')).find((item) => item.dataset.soId === draftId)?.focus();
    } else if (action === 'bulk-permission') {
      bulkOpen = !bulkOpen;
      render();
      main.querySelector('[data-so-action="bulk-permission"]')?.focus();
    } else if (action === 'bulk-all') {
      for (const item of bulkCandidates()) if (item.sourceUrl) bulkPicked.add(item.email);
      render();
    } else if (action === 'template-new' || action === 'template-edit') {
      templateEdit = action === 'template-new' ? '' : id;
      render();
      main.querySelector('[data-so-form="template"] [name="name"]')?.focus();
    } else if (action === 'template-close') {
      templateEdit = null;
      render();
    } else if (action === 'targets-all' || action === 'targets-none') {
      tool.targets = new Set(action === 'targets-all' ? data.drafts.map((item) => item.opportunityId) : []);
      tool.preview = null;
      tool.picked.clear();
      render();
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
    } else if (control.hasAttribute('data-so-attach')) {
      const draft = data.drafts.find((item) => item.opportunityId === control.value);
      if (!draft || busy) { control.checked = !control.checked; return; }
      const attach = control.checked;
      run(async () => {
        try {
          const response = await post('/attachment', { opportunityId: draft.opportunityId, attach, expectedUpdatedAt: draft.updatedAt });
          Object.assign(draft, { attachProposal: response.attachProposal, updatedAt: response.updatedAt });
          const chosen = selected.get(draft.opportunityId);
          if (chosen) chosen.draft = draft;
          notice(attach ? '공간 제안서를 넣습니다.' : '공간 제안서를 뺐습니다.', 'success');
        } catch (error) {
          control.checked = !attach;
          throw error;
        }
      });
    } else if (control.hasAttribute('data-so-bulk')) {
      if (control.checked) bulkPicked.add(control.value);
      else bulkPicked.delete(control.value);
      const submit = main.querySelector('[data-so-form="bulk-permission"] [type="submit"]');
      submit.disabled = !bulkPicked.size;
      submit.textContent = `${bulkPicked.size}개 주소에 근거 입력`;
    } else if (control.hasAttribute('data-so-followups')) {
      const item = review?.items.find((entry) => entry.draft.opportunityId === control.value);
      if (item) item.followups = control.checked;
    } else if (control.hasAttribute('data-so-target')) {
      if (control.checked) toolTargets().add(control.value);
      else toolTargets().delete(control.value);
      tool.preview = null;
      tool.picked.clear();
      render();
      main.querySelector(`[data-so-target][value="${CSS.escape(control.value)}"]`)?.focus();
    } else if (control.hasAttribute('data-so-apply')) {
      if (control.checked) tool.picked.add(control.value);
      else tool.picked.delete(control.value);
      const apply = main.querySelector('[data-so-action="draft-apply"]');
      apply.disabled = !tool.picked.size;
      apply.textContent = `${tool.picked.size}건 적용`;
    } else if (control.hasAttribute('data-so-tool-mode')) {
      tool.mode = control.value;
      tool.preview = null;
      tool.picked.clear();
      render();
      main.querySelector('[data-so-tool-mode]')?.focus();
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
    if (!['permission', 'search', 'followups', 'template', 'draft-tool', 'bulk-permission'].includes(kind)) return;
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(form));
    if (kind !== 'permission' && kind !== 'search') return submitTool(form, kind, values);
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

  function saved(text) {
    return refresh().then(() => notice(text, 'success'), (error) => {
      if (admin.guard(error)) throw error;
      notice(`${text} 목록은 다시 열어 확인해 주세요.`, 'success');
    });
  }

  function submitTool(form, kind, values) {
    if (kind === 'followups') {
      const steps = [2, 3].filter((step) => form.elements[`body${step}`] && values[`body${step}`].trim())
        .map((step) => ({ step, delayDays: Number(values[`delay${step}`]), body: values[`body${step}`].trim() }));
      if (steps.some((step) => !Number.isInteger(step.delayDays) || step.delayDays < 1 || step.delayDays > 30)) {
        return notice('후속 메일은 앞 메일 1~30일 뒤로 정해 주세요.', 'error');
      }
      return run(async () => {
        await post('/followups/save', { opportunityId: form.dataset.opportunity, expectedVersion: form.dataset.version, steps });
        await saved(steps.length ? '후속 메일 계획을 저장했습니다.' : '후속 메일 계획을 비웠습니다.');
      });
    }
    if (kind === 'template') {
      return run(async () => {
        const body = { name: values.name.trim(), subject: values.subject.trim(), body: values.body.trim(), attachProposal: 'attachProposal' in values };
        if (form.dataset.id) Object.assign(body, { id: form.dataset.id, expectedUpdatedAt: form.dataset.updated });
        await post('/templates/save', body);
        templateEdit = null;
        await saved('템플릿을 저장했습니다.');
      });
    }
    if (kind === 'bulk-permission') {
      const items = bulkCandidates().filter((item) => bulkPicked.has(item.email)).map(({ customerId, email }) => ({ customerId, email }));
      if (!items.length) return;
      return run(async () => {
        const response = await post('/permissions/bulk', { items, ...(values.expiresOn ? { expiresOn: values.expiresOn } : {}) });
        bulkPicked.clear();
        const skipped = response.skipped.map((item) => `${item.email}(${bulkSkips[item.reason] || item.reason})`).join(', ');
        await saved(`${response.saved}개 주소에 발송 근거를 입력했습니다.${skipped ? ` 건너뜀: ${skipped}` : ''}`);
      });
    }
    // Read textareas directly so line breaks match the stored drafts exactly.
    if (form.elements.find) tool.find = form.elements.find.value;
    if (form.elements.replace) tool.replace = form.elements.replace.value;
    if (tool.mode === 'template') tool.templateId = values.templateId || '';
    else Object.assign(tool, { subject: 'subject' in values, body: 'body' in values, followups: 'followups' in values });
    const request = tool.mode === 'template'
      ? { mode: 'template', templateId: tool.templateId, opportunityIds: Array.from(toolTargets()) }
      : { mode: 'replace', find: tool.find, replace: tool.replace, fields: ['subject', 'body'].filter((name) => tool[name]),
        includeFollowups: tool.followups, opportunityIds: Array.from(toolTargets()) };
    if (tool.mode === 'replace' && (!tool.find || !request.fields.length)) return notice('찾을 문구와 바꿀 위치를 정해 주세요.', 'error');
    if (tool.mode === 'template' && !tool.templateId) return notice('적용할 템플릿을 선택해 주세요.', 'error');
    run(async () => {
      const response = await post('/drafts/preview', request);
      tool.preview = { request, items: response.items };
      tool.picked = new Set(response.items.filter(previewReady).map((item) => item.opportunityId));
      render();
      main.querySelector('#so-preview-heading')?.scrollIntoView({ block: 'start' });
    });
  }

  let openedFromCustomer = false;

  // options.query opens the send review already searched for one customer (from the customer detail).
  function open(options = {}) {
    if (dialog.open || busy || !admin.visible() || view.hidden) return;
    openedFromCustomer = Boolean(options.query);
    data = null;
    review = null;
    selected.clear();
    replyBodies.clear();
    search = options.query ? String(options.query).slice(0, 120) : '';
    if (options.query) {
      tab = 'send';
      draftGroup = '';
    }
    permissionFor = '';
    bulkOpen = false;
    bulkPicked.clear();
    templateEdit = null;
    Object.assign(tool, { targets: null, preview: null, picked: new Set() });
    scheduled = localSchedule();
    dialog.showModal();
    run(async () => {
      render();
      await refresh();
      const url = new URL(window.location.href);
      const oauthResult = url.searchParams.get('salesGmail');
      if (!oauthResult) return;
      tab = 'accounts';
      render();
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
  dialog.addEventListener('close', () => {
    window.dispatchEvent(new CustomEvent('megaspot:sales-outreach-closed'));
    if (admin.visible() && !view.hidden && !openedFromCustomer) trigger.focus();
  });
  window.addEventListener('megaspot:sales-outreach', (event) => open({ query: event.detail?.query || '' }));
  admin.register('sales-crm', checkOAuthReturn);
  if (admin.current() === 'sales-crm') checkOAuthReturn();
})();
