/* Mail sending and the reply inbox: the second and third page tabs of the customer CRM. */
(function () {
  'use strict';

  const admin = window.MEGASPOT_ADMIN;
  const view = document.getElementById('view-sales-crm');
  const host = view?.querySelector('[data-crm-pane="mail"]');
  if (!admin || !host) return;

  const esc = admin.esc;
  const endpoint = '/sales-crm/outreach';
  const sendScope = 'https://www.googleapis.com/auth/gmail.send';
  const readScope = 'https://www.googleapis.com/auth/gmail.readonly';
  const maxApproval = 100;
  const scheduleDays = 30;
  const crmEndpoint = '/sales-crm';
  // One simple stage per customer; each covers these stored statuses, and the first is what a change writes.
  const stages = { '미발송': ['미접촉'], '발송함': ['연락 완료'], '회신': ['회신'], '상담 중': ['답사 협의', '답사 완료', '견적 발송', '예약 확정', '행사 완료', '재문의'], '종료': ['종료', '보류'] };
  const stageOf = (status) => Object.keys(stages).find((stage) => stages[stage].includes(status)) || '미발송';
  const replyCheck = '메일 회신 확인';
  const replyGroups = { open: '미처리', done: '처리됨', auto: '수신거부·반송·자동 회신' };
  const followupLabels = { planned: '계획', approved: '승인 · 앞 메일 발송 대기', queued: '발송 예약', sent: '발송 완료', canceled: '취소' };
  const stopNotes = { RECIPIENT_REPLIED: '회신이 와서 멈췄습니다.', RECIPIENT_UNSUBSCRIBED: '수신거부로 멈췄습니다.', recipient_opted_out: '수신거부로 멈췄습니다.', RECIPIENT_BOUNCED: '반송으로 멈췄습니다.', RECIPIENT_AUTO_REPLIED: '자동 회신이 와서 멈췄습니다.', PERMISSION_BLOCKED: '발송 차단으로 멈췄습니다.', PERMISSION_REQUIRED: '발송할 수 없는 주소라 멈췄습니다.', PERMISSION_EXPIRES: '발송 기한이 지나 멈췄습니다.', ADMIN_CANCELED: '관리자가 취소했습니다.', OPPORTUNITY_PROGRESSED: '고객 진행 상태가 바뀌어 멈췄습니다.', FOLLOWUP_THREAD_ACTIVITY: 'Gmail 대화에 새 메일이 있어 멈췄습니다.', FOLLOWUP_READ_SCOPE: '회신 읽기 연결이 없어 멈췄습니다.', FOLLOWUP_THREAD_UNAVAILABLE: 'Gmail 대화를 확인하지 못해 멈췄습니다.', SENDER_DISCONNECTED: '발신 계정 연결이 해제됐습니다.', PREVIOUS_STEP_STOPPED: '앞 메일이 발송되지 않아 멈췄습니다.', GMAIL_REJECTED: 'Gmail이 거부해 멈췄습니다.', GMAIL_NOT_SENT: '앞 메일이 Gmail에 없어 멈췄습니다.', FOLLOWUP_OUTSIDE_REPLY: '고객이 다른 메일로 연락해 멈췄습니다.', FOLLOWUP_VARIABLE: '비어 있는 변수가 있어 멈췄습니다.' };
  const templateVariables = '{업체명} {상위기관} {담당부서} {담당자} {행사명} {행사유형}';
  const permissions = { allowed: '발송 가능', blocked: '발송 차단' };
  const jobLabels = { scheduled: '발송 예약', sending: '발송 중', sent: '발송 처리 완료', failed: '발송 실패', uncertain: '보낸편지함 확인 필요', canceled: '예약 취소', blocked: '발송 차단' };
  const jobNotes = { FOLLOWUP_THREAD_RETRY: 'Gmail 대화를 다시 확인한 뒤 보냅니다.', FOLLOWUP_THREAD_ACTIVITY: 'Gmail 대화에 새 메일이 있어 보내지 않았습니다.', RECIPIENT_REPLIED: '회신이 와서 보내지 않았습니다.', ADMIN_CANCELED: '관리자가 취소했습니다.', GMAIL_REJECTED: 'Gmail에서 발송 요청을 거부했습니다.', GMAIL_RESULT_UNKNOWN: 'Gmail 보낸편지함에서 발송 여부를 자동으로 확인하고 있습니다.', GMAIL_NOT_SENT: 'Gmail에 발송 기록이 없어 보내지 않은 것으로 정리했습니다. 다시 승인할 수 있습니다.', GMAIL_RATE_LIMITED: 'Gmail 발송 속도 제한으로 잠시 뒤 다시 보냅니다.', GMAIL_DAILY_LIMIT: 'Gmail 하루 한도에 걸려 다음 발송 시간에 보냅니다.', GMAIL_REAUTHORIZE: 'Gmail 계정을 다시 연결하면 보냅니다.', GMAIL_TOKEN_UNAVAILABLE: 'Google 인증 서버에 연결하지 못해 잠시 뒤 다시 보냅니다.', FOLLOWUP_OUTSIDE_REPLY: '고객이 다른 메일로 연락해 보내지 않았습니다.', PERMISSION_BLOCKED: '수신 주소의 발송 설정이 변경됐습니다.', SENDER_DISCONNECTED: '발신 계정 연결이 해제됐습니다.', SENDER_UNCONFIGURED: '발신자 정보 설정을 확인해 주세요.', recipient_opted_out: '수신자가 수신을 거부했습니다.' };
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

  // The pane is a page section, not a dialog; `dialog` keeps the event wiring below in one place.
  const dialog = host;
  dialog.innerHTML = `<div class="adm-card so-workspace">
      <p class="sc-message" role="status" aria-live="polite" data-so-notice hidden></p>
      <div data-so-main></div>
    </div>`;

  const noticeElement = dialog.querySelector('[data-so-notice]');
  const main = dialog.querySelector('[data-so-main]');
  const choices = new Map();
  const selected = new Map();
  const replyBodies = new Map();
  const jobBodies = new Map();
  let tab = 'send';
  let data = null;
  let busy = false;
  let accountId = '';
  let scheduled = '';
  let search = '';
  let permissionFor = '';
  let review = null;
  let draftGroup = '';
  // Server-side filters of the draft list; the list itself comes one page at a time.
  const filters = { type: '', organizer: '', subject: '', page: 1 };
  let focusId = '';
  let replyGroup = 'open';
  let loadedAt = '';
  let active = false;
  let templateEdit = null;
  // Performance table, the operator's daily summary switch and saved reply snippets.
  let stats = null;
  let statsDays = 30;
  let assistant = { summary: { enabled: false }, snippets: [] };
  let snippetEdit = false;
  const sampleSnippets = [
    { title: '답사 안내', body: '안녕하세요, 메가스팟입니다. 회신 감사합니다.\n공간은 사전 예약 후 답사하실 수 있습니다. 편하신 날짜와 시간을 두세 개 알려 주시면 맞춰 안내드리겠습니다.' },
    { title: '견적 안내', body: '안녕하세요, 메가스팟입니다. 회신 감사합니다.\n정확한 견적을 위해 행사 날짜, 예상 인원, 이용 시간, 필요한 음식·장비를 알려 주시면 견적서를 보내 드리겠습니다.' },
    { title: '일정 확인', body: '안녕하세요, 메가스팟입니다.\n문의하신 날짜의 공간 이용 가능 여부를 확인했습니다. 희망 시간과 인원을 알려 주시면 가예약으로 잡아 두겠습니다.' },
  ];
  const tool = { mode: 'replace', templateId: '', find: '', replace: '', subject: true, body: true, followups: true, targets: null, preview: null, picked: new Set() };

  // A finished action is reported in the snackbar; warnings and errors stay in the band above the list.
  function notice(text = '', kind = 'info') {
    const snackbar = window.MEGASPOT_SALES?.snackbar;
    if (text && kind === 'success' && snackbar) {
      snackbar(text);
      text = '';
    }
    noticeElement.textContent = text;
    noticeElement.dataset.kind = kind;
    noticeElement.hidden = !text;
    if (kind === 'error' && active) noticeElement.scrollIntoView({ block: 'nearest' });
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
      <div class="so-back">${button('← 메일 발송으로', 'tab', 'send')}</div>
      <div class="sc-section-head"><h3>Gmail 연결</h3>${button('업무용 Gmail 연결', 'connect-send', '', !ready, true)}</div>
      ${ready ? '' : `<div class="so-info"><strong>Google 연결 설정 필요</strong><p>관리자가 Google OAuth 설정을 마치면 계정을 연결할 수 있습니다.</p>${data.configuration.redirectUri ? `<p>리디렉션 URI <code>${esc(data.configuration.redirectUri)}</code></p>` : ''}</div>`}
      ${accounts || empty('연결된 발신 계정이 없습니다.')}
      <section class="so-info" aria-labelledby="so-summary-heading">
        <h3 id="so-summary-heading">운영자 일일 요약 메일</h3>
        <label class="so-check"><input type="checkbox" data-so-summary${assistant.summary?.enabled ? ' checked' : ''}${data.accounts.some((item) => hasScope(item, sendScope)) ? '' : ' disabled'}><span>평일 오전 9시에 요약 메일 받기<span class="sc-meta">어제 회신, 처리 안 한 회신, 오늘 발송 예정, 경고를 발신 계정 본인 주소로 한 통 보냅니다. 고객에게는 아무것도 나가지 않고, 하루 발송 한도에도 들어가지 않습니다.</span></span></label>
        <div class="so-actions">${button('지금 한 통 받아 보기', 'summary-test', '', !data.accounts.some((item) => hasScope(item, sendScope)))}</div>
      </section>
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
      <p><strong>${esc(address.email)}</strong></p>
      <label>처리<select class="select" name="status"><option value="allowed">발송 가능</option><option value="blocked"${blocked ? ' selected' : ''}>발송 차단</option></select></label>
      <label>메모 (선택)<input class="input" name="reason" maxlength="200" value="${esc(blocked ? address.permissionReason : '')}" placeholder="차단 이유 등"></label>
      <div class="so-actions"><button class="btn btn-primary btn-sm" type="submit">저장</button>${button('닫기', 'close-permission')}</div>
    </form>`;
  }

  function draftById(id) {
    return data.drafts.find((item) => item.opportunityId === id);
  }

  // One line per draft: pick box, who, to which address, what goes with it, whether it may be sent.
  function renderDraftRow(draft) {
    const address = recipient(draft);
    const id = esc(draft.opportunityId);
    const allowed = address?.permissionStatus === 'allowed';
    const planned = plannedSteps(draft).map((item) => item.step);
    return `<div class="so-row${draft.opportunityId === focusId ? ' so-row-focus' : ''}" role="row">
      <label class="so-row-pick" role="cell"><input type="checkbox" value="${id}" data-so-select aria-label="${esc(draft.customerName)} 선택"${selected.has(draft.opportunityId) ? ' checked' : ''}${allowed ? '' : ' disabled'}></label>
      <button type="button" class="so-row-main" role="cell" data-so-action="focus" data-so-id="${id}" aria-pressed="${draft.opportunityId === focusId}"><strong>${esc(draft.customerName)}</strong><span class="sc-meta">${esc(draft.subject)}</span></button>
      <span class="so-row-to" role="cell">${address ? esc(address.email) : '<span class="sc-meta">이메일 없음</span>'}${draft.recipients.length > 1 ? ` <span class="sc-meta">외 ${draft.recipients.length - 1}</span>` : ''}</span>
      <span class="so-row-flags" role="cell">${draft.attachProposal ? '<span class="so-flag so-flag-link" title="공간 제안서 링크를 넣습니다 (파일 첨부 없음)">🔗 링크</span>' : ''}${followupFlag(draft, planned)}</span>
      <span role="cell">${address ? `<span class="sc-badge${allowed ? ' sc-badge-good' : ''}">${esc(permissions[address.permissionStatus] || permissions.allowed)}</span>` : ''}</span>
    </div>`;
  }

  // Why a draft has or lacks follow-ups: planned steps, switched off, or no plan at all.
  function followupFlag(draft, planned = plannedSteps(draft).map((item) => item.step)) {
    if (planned.length) return `<span class="so-flag so-flag-on" title="계획된 후속 메일">${planned.join('·')}차</span>`;
    if (draft.followupSwitch === 'off') return '<span class="so-flag so-flag-off" title="1차만 보냅니다.">후속 끔</span>';
    if (draft.followupSwitch === 'on') return '';
    return '<span class="so-flag so-flag-none" title="후속 메일 계획이 없습니다. 고객 상세 메일 탭에서 ‘후속 메일 보내기’를 켜면 템플릿의 2·3차로 만듭니다.">후속 없음</span>';
  }

  // The right-hand panel: what the recipient of the focused draft will see, and what still blocks it.
  function renderSide() {
    const draft = draftById(focusId);
    if (!draft) return `<p class="sc-empty small">왼쪽에서 초안을 누르면 받는 사람이 볼 메일이 여기에 나옵니다.</p>`;
    const address = recipient(draft);
    const id = esc(draft.opportunityId);
    const allowed = address?.permissionStatus === 'allowed';
    const addresses = draft.recipients.map((item) => `<option value="${esc(item.email)}"${item.email === address?.email ? ' selected' : ''}>${esc(item.email)}${item.label ? ` · ${esc(item.label)}` : ''}</option>`).join('');
    return `<div class="so-side-head"><strong>${esc(draft.customerName)}</strong></div>
      ${address ? `<div class="so-recipient"><label>수신 주소<select class="select" data-so-address="${id}">${addresses}</select></label>${button(allowed ? '발송 차단' : '차단 풀기', 'permission', draft.opportunityId)}</div>` : `<p class="so-why">업무 이메일이 없습니다. ${button('고객 연락 채널 열기', 'open-customer', `${draft.customerId}|${draft.opportunityId}|contacts`)}</p>`}
      ${address && !allowed ? '<p class="so-why">이 주소는 수신거부·발송 차단 상태라 보낼 수 없습니다. 다른 주소가 있으면 바꿔 주세요.</p>' : ''}
      ${address && permissionFor === draft.opportunityId ? permissionForm(draft, address) : ''}
      <label class="so-check"><input type="checkbox" data-so-attach value="${id}"${draft.attachProposal ? ' checked' : ''}><span>공간 제안서 링크 넣기<span class="sc-meta">1차: 요약본(${esc(proposal().summarySize)})·상세본(${esc(proposal().detailSize)}) 링크 · 후속 메일: 상세본 링크 · 파일 첨부 없음</span></span></label>
      ${draft.followupSwitch === 'none' && !plannedSteps(draft).length ? '<p class="sc-meta so-followup-none"><span class="so-flag so-flag-none">후속 없음</span> 이 초안에는 2·3차 계획이 없습니다. ‘문안·후속 메일 수정’을 눌러 고객 상세 메일 탭에서 ‘후속 메일 보내기’를 켜면 템플릿의 2·3차로 만들어집니다.</p>' : ''}
      <div class="so-actions">${button('문안·후속 메일 수정', 'open-customer', `${draft.customerId}|${draft.opportunityId}|mail`)}</div>
      <div class="so-mail">
        <p><strong>${esc(campaignSubject(draft.subject))}</strong></p>
        <p class="so-attachment">${draft.attachProposal ? '첨부 없음 · 공간 제안서 링크 포함' : '첨부 없음 · 제안서 링크 없음'}</p>
        <div class="so-message-text">${esc(draft.body.trimEnd())}<span class="so-mail-footer">${esc(campaignFooter(draft.attachProposal && 'first'))}</span></div>
        ${plannedSteps(draft).map((step) => `<p class="sc-meta">${esc(step.step)}차 · 앞 메일 ${esc(step.delayDays)}일 뒤 · 같은 대화에 답장</p><div class="so-message-text">${esc(step.body.trimEnd())}<span class="so-mail-footer">${esc(campaignFooter(draft.attachProposal && !step.body.includes(proposal().detailUrl) && 'followup'))}</span></div>`).join('')}
      </div>`;
  }

  function plannedSteps(item) {
    return (item.followups || []).filter((step) => step.status === 'planned');
  }

  function templateForm() {
    const current = data.templates.find((item) => item.id === templateEdit) || {};
    return `<form class="so-form so-info" data-so-form="template" data-id="${esc(current.id || '')}" data-updated="${esc(current.updatedAt || '')}">
      <label>템플릿 이름<input class="input" name="name" maxlength="100" value="${esc(current.name || '')}" required></label>
      <label>제목<input class="input" name="subject" maxlength="300" value="${esc(current.subject || '')}" required></label>
      <label>1차 본문<textarea class="input" name="body" rows="8" maxlength="20000" required>${esc(current.body || '')}</textarea></label>
      <label class="so-check"><input type="checkbox" name="attachProposal"${current.attachProposal === false ? '' : ' checked'}><span>공간 제안서 링크 넣기 (요약본·상세본 링크, 첨부 없음)</span></label>
      ${[2, 3].map((number) => {
        const step = (current.followups || []).find((item) => item.step === number);
        return `<label>${number}차 · 앞 메일 며칠 뒤<input class="input" type="number" name="delay${number}" min="1" max="30" value="${esc(step?.delayDays || '')}" placeholder="${number === 2 ? '3' : '7'}"></label>
        <label>${number}차 본문 (비워 두면 ${number === 2 ? '1차만 있는' : '2차까지 있는'} 템플릿)<textarea class="input" name="body${number}" rows="4" maxlength="20000">${esc(step?.body || '')}</textarea></label>`;
      }).join('')}
      <p class="sc-meta">2·3차가 있는 템플릿을 적용하면 초안의 후속 메일 계획도 이 문안으로 바뀝니다. 2·3차를 비운 템플릿은 기존 후속 메일 계획을 그대로 둡니다.</p>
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
      return `<details class="so-preview"><summary><label class="so-check"><input type="checkbox" data-so-apply value="${esc(item.opportunityId)}"${tool.picked.has(item.opportunityId) ? ' checked' : ''}${previewReady(item) ? '' : ' disabled'}><span>${esc(item.customerName)} <span class="sc-meta">${esc(status)}</span></span></label></summary>
        ${item.changed ? `${item.after.attachProposal !== item.before.attachProposal ? `<p class="sc-meta">공간 제안서 링크 ${item.after.attachProposal ? '넣기' : '빼기'}</p>` : ''}<p class="sc-meta">바뀐 뒤</p><p><strong>${esc(item.after.subject)}</strong></p><div class="so-message-text">${esc(item.after.body)}</div>${item.replacePlan && item.followups.length && item.followupsOn === false ? '<p class="sc-meta"><span class="so-flag-off">후속 끔</span> 1차만 보냅니다. 후속 문안은 꺼진 채 저장됩니다.</p>' : ''}${item.followups.map(previewFollowup).join('')}<p class="sc-meta">바뀌기 전</p><p>${esc(item.before.subject)}</p><div class="so-message-text">${esc(item.before.body)}</div>` : ''}
      </details>`;
    }).join('');
    return `<section class="so-stack" aria-labelledby="so-preview-heading"><h3 id="so-preview-heading">미리보기 · 바꿀 수 있는 초안 ${ready.length}건</h3>${rows || empty('대상이 없습니다.')}
      <div class="so-actions so-draft-foot"><span class="sc-meta">${tool.picked.size}건 선택 · 승인된 발송본은 바뀌지 않습니다.</span>${button(`${tool.picked.size}건 적용`, 'draft-apply', '', !tool.picked.size, true)}</div></section>`;
  }

  function stepsLabel(template) {
    return ['1', ...(template.followups || []).map((item) => String(item.step))].join('·') + '차';
  }

  function previewFollowup(step) {
    if (step.id) return `<p class="sc-meta">${esc(step.step)}차 후속 메일</p><div class="so-message-text">${esc(step.after)}</div>`;
    if (!step.after) return `<p class="sc-meta">${esc(step.step)}차 후속 메일 · 지움 (템플릿에 없음)</p>`;
    const delay = step.beforeDelayDays && step.beforeDelayDays !== step.delayDays ? `앞 메일 ${step.beforeDelayDays}일 → ${step.delayDays}일 뒤` : `앞 메일 ${step.delayDays}일 뒤`;
    return `<p class="sc-meta">${esc(step.step)}차 후속 메일 · ${esc(delay)}${step.before ? '' : ' · 새로 추가'}</p><div class="so-message-text">${esc(step.after)}</div>`;
  }

  function previewReady(item) {
    return item.changed && !item.locked && !item.problems.length;
  }

  function renderDraftsTool() {
    const targets = toolTargets();
    const templates = data.templates.map((item) => `<article class="so-record"><div><strong>${esc(item.name)}</strong> <span class="sc-badge">${esc(stepsLabel(item))}</span><p class="sc-meta">${esc(item.subject)}</p></div><div class="so-actions">${button('편집', 'template-edit', item.id)}${button('삭제', 'template-delete', item.id)}</div></article>`).join('');
    const templateOptions = data.templates.map((item) => `<option value="${esc(item.id)}"${item.id === tool.templateId ? ' selected' : ''}>${esc(item.name)} (${esc(stepsLabel(item))})</option>`).join('');
    const targetRows = data.drafts.map((item) => `<label class="so-check"><input type="checkbox" data-so-target value="${esc(item.opportunityId)}"${targets.has(item.opportunityId) ? ' checked' : ''}><span>${esc(item.customerName)} <span class="sc-meta">${esc(item.subject)}</span></span></label>`).join('');
    return `<div class="so-stack">
      <div class="so-back">${button('← 메일 발송으로', 'tab', 'send')}</div>
      <section class="so-stack" aria-labelledby="so-template-heading">
        <div class="sc-section-head"><h3 id="so-template-heading">시퀀스 템플릿</h3>${button('새 템플릿', 'template-new')}</div>
        <p class="sc-meta">1차 제목·본문과 2·3차 후속 메일 문안을 한 세트로 저장해 여러 초안에 한 번에 적용합니다.</p>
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
    noemail: ['이메일 없음', '고객 상세의 연락 채널에 업무 이메일을 추가하면 여기서 보낼 수 있습니다.'],
    blocked: ['발송 차단', '수신거부·차단된 주소입니다. 다른 주소가 없으면 보내지 않습니다.'],
    scheduled: ['예약', '아직 나가지 않은 메일입니다. 나갈 시각이 이른 순이고, 누르면 보낼 내용을 볼 수 있습니다.'],
    sent: ['발송됨', '실제로 나간 메일입니다. 최근 순이고, 반송·발송 실패·확인 필요는 표시가 붙습니다.'],
    bounced: ['반송', '되돌아온 메일입니다. 반송이 늦게 온 순서이고, 반송 알림의 내용으로 이유를 확인할 수 있습니다. 반송된 주소는 자동으로 발송 차단됩니다.'],
  };
  // Groups that list mail instead of drafts.
  const mailGroups = new Set(['scheduled', 'sent', 'bounced']);

  function currentGroup() {
    return draftGroup || 'ready';
  }

  function pageInfo() {
    return data.draftPage || { group: 'ready', page: 1, size: 100, total: data.drafts.length, groups: {}, subjects: [] };
  }

  function groupTabs() {
    const counts = Object.fromEntries(Object.keys(draftGroups).map((key) => [key, Number(pageInfo().groups[key]) || 0]));
    counts.scheduled = Number(data.upcomingTotal ?? scheduledJobs().length) || 0;
    counts.sent = Number(data.sentTotal ?? data.threads.length) || 0;
    counts.bounced = (data.bouncedMail || []).length;
    const active = currentGroup();
    return Object.entries(draftGroups).filter(([key]) => counts[key] || ['ready', 'scheduled', 'sent'].includes(key) || key === active)
      .map(([key, [label]]) => `<button class="btn btn-light btn-sm so-group so-group-${key}" type="button" data-so-action="draft-group" data-so-id="${key}" aria-pressed="${key === active}">${esc(label)} <strong>${counts[key]}</strong></button>`).join('');
  }

  function groupDrafts() {
    const group = currentGroup();
    return mailGroups.has(group) ? [] : data.drafts;
  }

  function draftRows() {
    const group = currentGroup();
    const note = `<p class="sc-meta so-group-note">${esc(draftGroups[group][1])}</p>`;
    if (group === 'scheduled') return note + renderScheduled();
    if (group === 'sent') return note + renderSent();
    if (group === 'bounced') return note + renderBounced();
    const rows = groupDrafts();
    if (!rows.some((draft) => draft.opportunityId === focusId)) focusId = rows[0]?.opportunityId || '';
    const head = note + pager();
    const filtered = search || filters.type || filters.organizer || filters.subject;
    if (!rows.length) return head + empty(filtered ? '조건에 맞는 초안이 없습니다.' : '이 묶음에 해당하는 초안이 없습니다. 초안은 고객 탭에서 고객을 골라 템플릿으로 만듭니다.');
    return `${head}<div class="so-split">
      <div class="so-table" role="table" aria-label="메일 초안"><div class="so-row so-row-head" role="row"><label class="so-row-pick so-pick-all" role="columnheader"><input type="checkbox" data-so-select-all aria-label="이 페이지 전체 선택"${pageSelection().all ? ' checked' : ''}${pageSelection().eligible.length ? '' : ' disabled'}></label><span role="columnheader">고객·대관</span><span class="so-head-to" role="columnheader">수신 주소</span><span class="so-head-flags" role="columnheader" title="공간 제안서 링크와 후속 메일(2·3차) 계획">제안서·후속</span><span class="so-head-state" role="columnheader">상태</span></div>${rows.map(renderDraftRow).join('')}</div>
      <aside class="so-side" aria-label="받는 사람이 보는 메일" data-so-side>${renderSide()}</aside>
    </div>`;
  }

  // Totals of the filtered list and page moves; selection is kept across pages and filters.
  function pager() {
    const info = pageInfo();
    const pages = Math.max(1, Math.ceil(info.total / info.size));
    const from = info.total ? (info.page - 1) * info.size + 1 : 0;
    const to = Math.min(info.total, info.page * info.size);
    return `<div class="so-pager"><span><strong>총 ${esc(info.total.toLocaleString('ko-KR'))}건</strong>${info.total ? ` · ${esc(from)}–${esc(to)}번째` : ''}</span>
      <span class="so-pager-moves">${button('← 이전', 'page', String(info.page - 1), info.page <= 1)}<span class="sc-meta">${esc(info.page)} / ${esc(pages)}쪽</span>${button('다음 →', 'page', String(info.page + 1), info.page >= pages)}</span></div>`;
  }

  function filterBar() {
    const organizers = (data.organizerOptions || []).map((item) => [item.id, `${item.depth ? '　· ' : ''}${item.label}`]);
    const subjects = pageInfo().subjects.map((item) => [item.subject, `${item.subject} (${item.count})`]);
    if (filters.subject && !subjects.some(([value]) => value === filters.subject)) subjects.unshift([filters.subject, filters.subject]);
    const pick = (label, name, list) => `<label>${label}<select class="select" data-so-filter="${name}"><option value="">전체</option>${list.map(([value, text]) => `<option value="${esc(value)}"${filters[name] === value ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
    return `<div class="so-filters" role="group" aria-label="초안 필터">
      <form data-so-form="search" class="so-search">
        <label>고객 검색<input class="input" type="search" name="query" maxlength="120" value="${esc(search)}" placeholder="고객명·기관·부서·이메일·제목"></label>
        <button class="btn btn-light btn-sm" type="submit">조회</button>
      </form>
      ${pick('고객 유형', 'type', [['agency', '대행사'], ['direct', '직접 고객']])}
      ${pick('주최자 분류', 'organizer', [...organizers, ['unclassified', '주최자 미분류']])}
      ${pick('제목(템플릿)', 'subject', subjects)}
      ${filters.type || filters.organizer || filters.subject || search ? button('필터 지우기', 'filters-clear') : ''}
    </div>`;
  }

  function scheduledJobs() {
    return data.upcoming || data.jobs.filter((job) => job.mode === 'campaign' && ['scheduled', 'sending'].includes(job.status));
  }

  // One mail in the 예약 or 발송됨 list; the row opens the mail as it goes out (loaded on first open).
  function mailRecord(job, { when, badge }) {
    const open = jobBodies.has(job.id);
    const content = jobBodies.get(job.id);
    return `<article class="so-record so-job${open ? ' is-open' : ''}">
      <button type="button" class="so-job-toggle" data-so-action="job-body" data-so-id="${esc(job.id)}" aria-expanded="${open}"><strong>${esc(job.customerName || job.recipient)}</strong><span class="sc-meta">${esc(job.step > 1 ? `후속 ${job.step}차` : '1차')} · ${esc(job.recipient)} · ${esc(when)}</span>${jobNotes[job.errorCode] ? `<span class="sc-meta">${esc(jobNotes[job.errorCode])}</span>` : ''}<span class="so-job-hint">${open ? '메일 내용 닫기 ▴' : '메일 내용 보기 ▾'}</span></button>
      <div class="so-actions">${badge}${job.status === 'scheduled' ? button('예약 취소', 'cancel-job', job.id) : ''}</div>
      ${open ? `<div class="so-job-body">${content ? `<p class="sc-meta">제목</p><p><strong>${esc(content.subject)}</strong></p><p class="sc-meta">받는 사람 ${esc(content.recipient)}${content.step > 1 ? ' · 1차 메일과 같은 Gmail 대화에 답장으로 갑니다' : ''}</p><div class="so-message-text">${esc(content.body.trimEnd())}</div>` : '<p class="sc-meta">불러오는 중입니다.</p>'}</div>` : ''}
    </article>`;
  }

  function moreNote(shown, total) {
    return total > shown ? `<p class="sc-meta">${esc(total.toLocaleString('ko-KR'))}건 중 ${esc(shown.toLocaleString('ko-KR'))}건을 보여 줍니다.</p>` : '';
  }

  function renderScheduled() {
    const jobs = scheduledJobs();
    const total = Number(data.upcomingTotal ?? jobs.length) || 0;
    const last = jobs.at(-1)?.expectedAt;
    const delayed = jobs.some(isDelayed);
    const summary = last ? `<p class="sc-meta so-schedule-note">하루 ${esc(data.configuration.dailyLimit || 20)}통·${esc(windowLabel())}에 차례대로 나갑니다. 마지막 메일은 ${esc(time(last))}쯤 나갈 예정입니다.${delayed ? ' 예약한 시각보다 늦어지는 메일에는 처음 예약한 시각을 함께 적었습니다.' : ''}</p>` : '';
    return `<section class="so-stack" aria-labelledby="so-scheduled-heading"><h3 id="so-scheduled-heading">예약 <span class="sc-meta">${esc(total.toLocaleString('ko-KR'))}건</span></h3>${summary}${moreNote(jobs.length, total)}
      ${jobs.map((job) => mailRecord(job, { when: scheduledWhen(job), badge: `<span class="sc-badge">${esc(jobLabels[job.status] || job.status)}</span>` })).join('') || empty('예약된 메일이 없습니다.')}</section>`;
  }

  // The server works out when each mail should really go (daily limit, send hours, holidays, order).
  function isDelayed(job) {
    return Date.parse(job.expectedAt) - Date.parse(job.scheduledAt) > 30 * 60e3;
  }

  function scheduledWhen(job) {
    if (job.status === 'sending') return '지금 보내는 중';
    if (!job.expectedAt) return `${time(job.scheduledAt)} 예정`;
    return `${time(job.expectedAt)}쯤 발송 예상${isDelayed(job) ? ` (처음 예약 ${time(job.scheduledAt)})` : ''}`;
  }

  function sentBadge(job) {
    if (job.bounced) return '<span class="sc-badge so-badge-bad">반송</span>';
    if (job.status === 'failed') return '<span class="sc-badge so-badge-bad">발송 실패</span>';
    if (job.status === 'uncertain') return '<span class="sc-badge so-badge-warn">보낸편지함 확인 필요</span>';
    return '<span class="sc-badge sc-badge-good">발송 완료</span>';
  }

  function sequenceChip(item) {
    const steps = [`<span class="so-seq so-seq-good">1차 ✓ ${esc(monthDay(item.sentAt))}</span>`];
    for (const step of item.followups || []) {
      const tone = step.status === 'sent' ? 'good' : step.status === 'canceled' ? 'stop' : ['approved', 'queued'].includes(step.status) ? 'active' : 'base';
      const label = step.status === 'sent' ? '✓' : step.status === 'canceled' ? '✕' : step.status === 'planned' ? '계획' : '⏳';
      const note = step.status === 'canceled' && stopNotes[step.cancelReason] ? ` title="${esc(stopNotes[step.cancelReason])}"` : '';
      steps.push(`<span class="so-seq so-seq-${tone}"${note}>${esc(step.step)}차 ${label}${step.status === 'approved' ? ` ${esc(step.delayDays)}일 뒤` : ''}</span>`);
    }
    return `<span class="so-sequence">${steps.join('<span aria-hidden="true">→</span>')}</span>`;
  }

  // Mail that went out, newest first, then follow-up control for first mails already sent.
  function renderSent() {
    const mail = data.sentMail || [];
    const total = Number(data.sentTotal ?? mail.length) || 0;
    const jobs = mail.map((job) => mailRecord(job, { when: job.sentAt ? `${time(job.sentAt)} 발송` : `${time(job.scheduledAt)} 예정이었음`, badge: sentBadge(job) })).join('');
    const threads = data.threads.map((item) => {
      const steps = item.followups || [];
      const locked = steps.some((step) => ['approved', 'queued'].includes(step.status));
      const blockedReason = item.replyCount ? '회신·반송이 있어 후속 메일을 보내지 않습니다.' : !item.readConnected ? '회신 읽기를 연결해야 후속 메일을 예약할 수 있습니다.' : !['미접촉', '연락 완료'].includes(item.opportunityStatus) ? `진행 상태가 ‘${stageOf(item.opportunityStatus)}’이라 후속 메일을 보내지 않습니다.` : '';
      return `<article class="so-record">
        <div><strong>${esc(item.customerName)}</strong><span class="sc-meta"> ${esc(item.subject)}</span>
          <p>${sequenceChip(item)}</p>
          <p class="sc-meta">${esc(item.recipient)} · ${esc(item.opportunityStatus)}${item.nextContactDate ? ` · 다음 연락 ${esc(item.nextContactDate)}` : ''}${blockedReason && !locked ? ` · ${esc(blockedReason)}` : ''}</p></div>
        <div class="so-actions">
          ${plannedSteps(item).length && !locked ? button('후속 메일 예약 승인', 'followup-approve', item.opportunityId, !!blockedReason || !data.configuration.campaignReady, true) : ''}
          ${locked ? button('남은 후속 메일 취소', 'followup-cancel', item.opportunityId) : ''}
          ${locked || item.replyCount ? '' : button(steps.length ? '후속 메일 수정' : '후속 메일 쓰기', 'open-customer', `${item.customerId || ''}|${item.opportunityId}|mail`)}
        </div>
      </article>`;
    }).join('');
    return `<section class="so-stack" aria-labelledby="so-sent-heading"><h3 id="so-sent-heading">발송됨 <span class="sc-meta">${esc(total.toLocaleString('ko-KR'))}건</span></h3>${moreNote(mail.length, total)}${jobs || empty('발송한 메일이 없습니다.')}</section>
      <details class="so-preview"><summary>후속 메일 관리 (1차 보낸 고객 ${esc(data.threads.length)}곳)</summary><div class="so-stack">${threads || empty('1차 발송한 메일이 없습니다.')}</div></details>
      <details class="so-preview"><summary>전체 발송 이력 (테스트 포함)</summary><div class="so-stack">${renderJobs()}</div></details>`;
  }

  // Bounced mail with the reason the receiving server gave, so the address list can be checked here.
  function renderBounced() {
    const mail = data.bouncedMail || [];
    const domains = new Map();
    for (const job of mail) {
      const domain = String(job.recipient || '').split('@')[1] || '';
      if (domain) domains.set(domain, (domains.get(domain) || 0) + 1);
    }
    const repeated = [...domains].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
    const summary = repeated.length ? `<p class="sc-meta">같은 도메인에서 여러 건: ${repeated.map(([domain, n]) => `${esc(domain)} ${esc(n)}건`).join(', ')}</p>` : '';
    const records = mail.map((job) => {
      const reason = [job.bounceSubject, job.bounceSnippet].filter(Boolean).join(' · ');
      return mailRecord(job, { when: `${job.sentAt ? `${time(job.sentAt)} 발송 · ` : ''}${time(job.bouncedAt)} 반송`, badge: sentBadge(job) })
        .replace('</button>', `${reason ? `<span class="sc-meta so-bounce-reason">반송 내용: ${esc(reason)}</span>` : ''}</button>`);
    }).join('');
    return `<section class="so-stack" aria-labelledby="so-bounced-heading"><h3 id="so-bounced-heading">반송 <span class="sc-meta">${esc(mail.length.toLocaleString('ko-KR'))}건</span></h3>${summary}${records || empty('반송된 메일이 없습니다.')}</section>`;
  }

  function monthDay(value) {
    const date = new Date(Date.parse(value || '') + 9 * 3600e3);
    return Number.isFinite(date.getTime()) ? `${date.getUTCMonth() + 1}/${date.getUTCDate()}` : '';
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
      <div class="so-info"><p><strong>${esc(reviewSummary())}</strong></p><p>발신 계정 <strong>${esc(review.account.email)}</strong></p></div>
      <div data-so-followup-note>${reviewFollowupNote()}</div>
      ${review.items.map(({ draft, email, followups }) => `<details class="so-preview" open><summary>${esc(draft.customerName)} · ${esc(email)}</summary><p><strong>${esc(campaignSubject(draft.subject))}</strong></p>
        <p class="so-attachment">${draft.attachProposal ? `첨부 없음 · 제안서 링크: <a href="${esc(proposal().summaryUrl)}" target="_blank" rel="noopener">요약본</a> · <a href="${esc(proposal().detailUrl)}" target="_blank" rel="noopener">상세본</a>` : '첨부 없음 · 제안서 링크 없음'}</p>
        <div class="so-message-text">${esc(draft.body.trimEnd())}<span class="so-mail-footer">${esc(campaignFooter(draft.attachProposal && 'first'))}</span></div>
        ${draft.followupSwitch === 'off' ? '<p class="sc-meta"><span class="so-flag-off">후속 끔</span> 1차만 보냅니다.</p>' : ''}
        ${plannedSteps(draft).length ? `<label class="so-check"><input type="checkbox" data-so-followups value="${esc(draft.opportunityId)}"${followups ? ' checked' : ''}${canReadReplies() ? '' : ' disabled'}><span>후속 메일 ${plannedSteps(draft).length}건도 함께 승인${canReadReplies() ? '' : ' (회신 읽기 연결 필요)'}</span></label>
        ${plannedSteps(draft).map((step) => `<p class="sc-meta">${esc(step.step)}차 · 앞 메일 ${esc(step.delayDays)}일 뒤 · 같은 Gmail 대화에 답장</p><div class="so-message-text">${esc(step.body.trimEnd())}<span class="so-mail-footer">${esc(campaignFooter(draft.attachProposal && !step.body.includes(proposal().detailUrl) && 'followup'))}</span></div>`).join('')}` : ''}</details>`).join('')}
      <div class="so-actions">${button('돌아가기', 'close-review')}${button(`${review.items.length}건 예약 발송 승인`, 'approve', '', false, true)}</div>
    </section>`;
  }

  // e.g. "3건 · 제안서 링크 2건 · 후속 메일 4건 · 12/16 09:00 예약 · 그날 모두 발송"
  function reviewSummary() {
    const items = review.items;
    const attached = items.filter(({ draft }) => draft.attachProposal).length;
    const followups = items.reduce((sum, item) => sum + (item.followups ? plannedSteps(item.draft).length : 0), 0);
    const limit = data.configuration.dailyLimit || 20;
    const plan = sendPlan(items.length, review.scheduledAt, review.account);
    const delayed = plan.first && plan.first > Date.parse(review.scheduledAt) + 60e3;
    const lastDay = plan.last ? monthDay(new Date(plan.last).toISOString()) : '';
    const off = items.filter(({ draft }) => draft.followupSwitch === 'off').length;
    return [`${items.length}건`, attached && `제안서 링크 ${attached}건`, followups && `후속 메일 ${followups}건`, off && `후속 끔 ${off}건`, `${time(review.scheduledAt)} 예약`,
      delayed && `${windowLabel()}에만 발송해 ${time(new Date(plan.first).toISOString())}부터 나감`,
      plan.days > 1 ? `하루 ${limit}통·${windowLabel()} 기준 ${plan.days}일에 나눠 ${lastDay}까지 발송` : '그날 모두 발송'].filter(Boolean).join(' · ');
  }

  // Follow-ups only go out when approved here or later in the customer's mail tab.
  function reviewFollowupNote() {
    const skipped = review.items.filter((item) => plannedSteps(item.draft).length && !item.followups).length;
    if (!skipped) return '';
    return `<p class="sc-meta" role="status">${esc(skipped)}곳은 1차만 보냅니다. 후속 메일도 보내려면 아래에서 체크해 주세요.${canReadReplies() ? '' : ' (회신 읽기 연결 필요)'}</p>`;
  }

  function templateMenu() {
    return `<details class="so-menu"><summary class="btn btn-light btn-sm">템플릿·일괄 수정 ▾</summary><div class="so-menu-list">
      ${button(selected.size ? `선택한 ${selected.size}건에 시퀀스 템플릿 적용` : '초안에 시퀀스 템플릿 적용', 'tool', 'template')}
      ${button('문구 찾아 바꾸기', 'tool', 'replace')}
      ${button('템플릿 관리', 'tool', 'manage')}
      ${button('메일 성과 보기', 'tab', 'stats')}
    </div></details>`;
  }

  function renderSend() {
    if (review) return renderReview();
    return `<div class="so-stack">
      ${data.configuration.campaignReady ? '' : '<p class="so-info">예약 발송 설정을 마치면 선택한 메일을 검토하고 예약할 수 있습니다. 더보기 → 메일 발신 설정에서 상태를 확인합니다.</p>'}
      <div class="so-toolbar">
        <label>발신 계정<select class="select" data-so-account>${accountOptions() || '<option value="">연결된 계정 없음</option>'}</select></label>
        <label>예약 시간 (한국 시간)<input class="input" type="datetime-local" data-so-scheduled step="60" min="${localSchedule(0)}" max="${localSchedule(scheduleDays * 24 * 60)}" value="${esc(scheduled)}"></label>
        ${templateMenu()}
      </div>
      ${filterBar()}
      <div class="so-groups" role="group" aria-label="초안 묶음" data-so-groups>${groupTabs()}</div>
      <div class="so-drafts" data-so-drafts>${draftRows()}</div>
      <div class="so-actions so-draft-foot"${mailGroups.has(currentGroup()) ? ' hidden' : ''}><span class="sc-meta" data-so-count role="status">${selectionLabel()}</span><span class="so-foot-actions"><span data-so-bulk>${bulkMenu()}</span>${button('선택한 메일 최종 확인 →', 'review', '', !canReview(), true)}</span></div>
    </div>`;
  }

  function replyGroupOf(reply) {
    return reply.kind !== 'reply' ? 'auto' : reply.handledAt ? 'done' : 'open';
  }

  // An open reply is handled where it is read: progress status, next contact and done in one form.
  function replyForm(reply) {
    const auto = reply.nextAction === replyCheck;
    const current = stageOf(reply.opportunityStatus);
    const status = ['미발송', '발송함'].includes(current) ? '회신' : current;
    return `<form class="so-reply-form" data-so-form="reply" data-reply="${esc(reply.id)}" data-opportunity="${esc(reply.opportunityId || '')}" data-customer="${esc(reply.customerId || '')}" data-updated="${esc(reply.opportunityUpdatedAt || '')}">
      ${reply.opportunityId ? `<label>진행 상태<select class="select" name="status">${Object.keys(stages).map((item) => `<option${item === status ? ' selected' : ''}>${esc(item)}</option>`).join('')}</select></label>
      <label>다음 연락<input class="input" type="date" name="nextContactDate" value="${esc(auto ? '' : reply.nextContactDate || '')}"></label>
      <label>할 일<input class="input" name="nextAction" maxlength="200" value="${esc(auto ? '' : reply.nextAction || '')}" placeholder="예: 견적서 보내기"></label>` : ''}
      <button class="btn btn-primary btn-sm" type="submit">처리 완료</button>
    </form>`;
  }

  // Opens the reply's conversation in the sending account's Gmail; the answer is written there.
  function gmailLink(reply) {
    if (!reply.messageId || !reply.accountEmail) return '';
    const href = `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(reply.accountEmail)}#all/${encodeURIComponent(reply.messageId)}`;
    return `<a class="btn btn-light btn-sm" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Gmail에서 이 대화 열기</a>`;
  }

  function snippets() {
    return assistant.snippets?.length ? assistant.snippets : sampleSnippets.map((item, index) => ({ ...item, id: `sample-${index}`, sample: true }));
  }

  // Saved answers to copy into Gmail. The admin screen never sends them.
  function snippetPanel() {
    const list = snippets();
    if (snippetEdit) {
      return `<form class="so-info so-snippets-form" data-so-form="snippets">
        <div class="sc-section-head"><h3>자주 쓰는 답장 문안</h3><span class="sc-meta">최대 20개 · 복사만 하고 보내지는 않습니다</span></div>
        ${list.map((item, index) => `<fieldset class="so-snippet-edit"><legend class="sr-only">문안 ${index + 1}</legend>
          <input type="hidden" name="id" value="${esc(item.sample ? '' : item.id)}">
          <label>이름<input class="input" name="title" maxlength="60" value="${esc(item.title)}" required></label>
          <label>내용<textarea class="input" name="body" rows="4" maxlength="4000" required>${esc(item.body)}</textarea></label>
          ${button('이 문안 지우기', 'snippet-remove', String(index))}</fieldset>`).join('')}
        <div class="so-actions">${list.length < 20 ? button('문안 추가', 'snippet-add') : ''}<span class="so-foot-actions">${button('취소', 'snippet-edit', 'close')}<button class="btn btn-primary btn-sm" type="submit">문안 저장</button></span></div>
      </form>`;
    }
    return `<details class="so-snippets"><summary class="btn btn-light btn-sm">답장 문안 복사 ▾</summary><div class="so-snippet-list">
      ${list.map((item) => `<div class="so-snippet"><div><strong>${esc(item.title)}</strong><p class="sc-meta">${esc(item.body.slice(0, 80))}${item.body.length > 80 ? '…' : ''}</p></div>${button('복사', 'snippet-copy', item.id)}</div>`).join('')}
      <p class="sc-meta">${assistant.snippets?.length ? '' : '예시 문안입니다. 고쳐서 저장하면 이 목록이 바뀝니다. '}Gmail에서 이 대화를 연 뒤 붙여 넣어 답장하세요.</p>
      ${button('문안 고치기', 'snippet-edit', 'open')}
    </div></details>`;
  }

  // Results of first mails sent in the chosen period, by template and by customer type.
  function renderStats() {
    const head = `<div class="so-back">${button('← 메일 발송으로', 'tab', 'send')}</div>
      <div class="sc-section-head"><h3>메일 성과</h3><label class="so-stats-period">기간<select class="select" data-so-stats-days>${[7, 30, 90].map((days) => `<option value="${days}"${days === statsDays ? ' selected' : ''}>최근 ${days}일</option>`).join('')}</select></label></div>
      <p class="sc-meta">이 기간에 1차 메일을 보낸 고객 기준입니다. 회신률·수신거부율·반송률·상담 진행은 고객 수에 대한 비율이고, 2·3차는 그 고객에게 이어서 보낸 수입니다.</p>`;
    if (!stats) return `<div class="so-stack">${head}${empty('성과를 불러오는 중입니다.')}</div>`;
    const rate = (part, whole) => whole ? `${Math.round(part / whole * 1000) / 10}%` : '-';
    const row = (item, strong = false) => `<tr${strong ? ' class="so-stats-total"' : ''}><th scope="row">${esc(item.label)}</th>
      <td>${esc(item.customers)}</td><td>${esc(item.sent[1])} · ${esc(item.sent[2])} · ${esc(item.sent[3])}</td>
      <td>${esc(rate(item.replied, item.customers))} <span class="sc-meta">(${esc(item.replied)})</span></td>
      <td>${esc(item.repliedBy[1] || 0)} · ${esc(item.repliedBy[2] || 0)} · ${esc(item.repliedBy[3] || 0)}</td>
      <td>${esc(rate(item.unsubscribed, item.customers))}</td><td>${esc(rate(item.bounced, item.customers))}</td>
      <td>${esc(item.advanced)} <span class="sc-meta">(${esc(rate(item.advanced, item.customers))})</span></td></tr>`;
    const table = (title, list) => `<div class="so-stats-wrap"><table class="so-stats"><caption>${esc(title)}</caption><thead><tr>
      <th scope="col">${title === '템플릿별' ? '템플릿' : '고객 유형'}</th><th scope="col">고객</th><th scope="col">보낸 수<br><span class="sc-meta">1·2·3차</span></th>
      <th scope="col">회신률</th><th scope="col">회신 온 차수<br><span class="sc-meta">1·2·3차</span></th><th scope="col">수신거부율</th><th scope="col">반송률</th><th scope="col">상담 중 이상</th></tr></thead>
      <tbody>${list.map((item) => row(item)).join('')}${row(stats.total, true)}</tbody></table></div>`;
    return `<div class="so-stack">${head}${stats.total.customers ? `${table('템플릿별', stats.byTemplate)}${table('고객 유형별', stats.byType)}
      <p class="sc-meta">템플릿은 1차 메일 제목으로 찾습니다. 제목을 직접 고친 메일은 ‘직접 작성·기타’로 셉니다.</p>` : empty(`최근 ${statsDays}일 동안 보낸 1차 메일이 없습니다.`)}</div>`;
  }

  async function loadStats() {
    stats = null;
    render();
    const days = statsDays;
    const response = await admin.A(`${endpoint}/stats?days=${days}`);
    if (days !== statsDays || tab !== 'stats') return;
    stats = response;
    render();
  }

  function renderReplies() {
    const canSync = data.accounts.some((item) => hasScope(item, readScope));
    const counts = { open: 0, done: 0, auto: 0 };
    for (const reply of data.replies) counts[replyGroupOf(reply)]++;
    const list = data.replies.filter((reply) => replyGroupOf(reply) === replyGroup);
    return `<div class="so-stack">
      <div class="sc-section-head"><h3>회신함</h3><span class="so-actions">${loadedAt ? `<span class="sc-meta">${esc(loadedAt)}에 불러옴</span>` : ''}${button('새 회신 확인', 'sync', '', !canSync)}</span></div>
      ${canSync ? '' : '<p class="so-info">발신 계정에서 회신 읽기를 연결하면 보낸 메일의 대화를 확인할 수 있습니다.</p>'}
      ${snippetPanel()}
      <div class="so-groups" role="group" aria-label="회신 묶음">${Object.entries(replyGroups).map(([key, label]) => `<button class="btn btn-light btn-sm so-group" type="button" data-so-action="reply-group" data-so-id="${key}" aria-pressed="${key === replyGroup}">${esc(label)} <strong>${counts[key]}</strong></button>`).join('')}</div>
      ${replyGroup === 'auto' ? '<p class="sc-meta so-group-note">자동으로 판정한 메일입니다. 남은 후속 메일은 이미 멈췄고, 따로 할 일은 없습니다.</p>' : ''}
      ${replyGroup === 'open' ? '<p class="sc-meta so-group-note">처리 완료를 누르면 고른 진행 상태와 다음 연락이 고객에 저장됩니다. 다음 연락을 비워 두면 자동으로 잡힌 ‘메일 회신 확인’ 일정은 지웁니다.</p>' : ''}
      ${list.map((reply) => `<article class="so-record so-reply${replyGroupOf(reply) === 'open' ? ' so-reply-open' : ''}">
        <div><strong>${esc(reply.customerName || reply.sender)}</strong><span class="sc-meta"> ${esc(reply.sender)} · ${time(reply.receivedAt)}</span>
          <p><strong>${esc(reply.subject || '(제목 없음)')}</strong></p>${reply.snippet ? `<p>${esc(reply.snippet)}</p>` : ''}</div>
        <div class="so-actions"><span class="sc-badge">${esc(replyLabels[reply.kind] || '회신')}</span>
          ${reply.bodyAvailable ? button(replyBodies.has(reply.id) ? '원문 닫기' : '원문', 'reply-body', reply.id) : ''}
          ${gmailLink(reply)}
          ${reply.customerId ? button('고객 열기', 'open-customer', `${reply.customerId}|${reply.opportunityId || ''}|timeline`) : ''}
          ${reply.handledAt ? `<span class="sc-meta">처리 완료 ${esc(time(reply.handledAt))}</span>` : ''}
        </div>
        ${replyBodies.has(reply.id) ? `<div class="so-message-text so-reply-body">${esc(replyBodies.get(reply.id) || '표시할 텍스트가 없습니다.')}</div>` : ''}
        ${replyGroupOf(reply) === 'open' ? replyForm(reply) : ''}
      </article>`).join('') || empty(replyGroup === 'open' ? '처리할 회신이 없습니다.' : '해당하는 메일이 없습니다.')}
    </div>`;
  }

  // One line on every working tab: which account sends, today's use of the daily limit, or what needs fixing first.
  function renderStatus() {
    const configuration = data.configuration;
    const fix = (text) => `<div class="so-status so-status-warn" role="status"><span>${esc(text)}</span>${button('메일 발신 설정 열기', 'tab', 'accounts')}</div>`;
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
    const bounce = data.bounceRate || {};
    const unapproved = Number(data.followupsUnapproved) || 0;
    return `<div class="so-status${read ? '' : ' so-status-warn'}" role="status">
      <span><strong>${esc(sender.email)}</strong> · ${read ? '회신 읽기 연결됨' : '회신 읽기 미연결(후속 메일·회신함을 쓰려면 연결)'}</span>
      <span class="so-usage" title="하루 ${esc(limit)}통까지 보냅니다. 넘는 예약은 다음 발송 시간에 이어서 나갑니다."><strong>오늘 발송 ${esc(used)} / ${esc(limit)}</strong> · 오늘 예약 ${esc(queued)} · 오늘 더 보낼 수 있는 수 ${esc(Math.max(0, limit - used - queued))}</span>
      <span class="so-usage">${esc(windowLabel())}에 고르게 나눠 발송${bounce.sent ? ` · 반송률 ${esc(percent(bounce.bounced, bounce.sent))} (${esc(bounce.bounced)}/${esc(bounce.sent)}통, ${esc(bounce.days)}일)` : ''}</span>
      ${read ? '' : button('회신 읽기 연결', 'connect-read', sender.id, !configuration.configured)}
    </div>${unapproved ? `<p class="so-status-warn so-followup-warn" role="status">1차 메일만 승인되고 후속 메일은 승인되지 않은 고객이 ${esc(unapproved)}곳 있습니다. 승인하지 않은 후속 메일은 나가지 않습니다. 고객 상세 → 메일 탭에서 승인할 수 있습니다.</p>` : ''}`;
  }

  function percent(part, whole) {
    return whole ? `${(Math.round((part / whole) * 1000) / 10).toLocaleString('ko-KR')}%` : '0%';
  }

  // e.g. "평일 9–18시" — campaign mail waits outside this window and goes at the next opening.
  function windowLabel() {
    const win = data.configuration.sendWindow || { start: 9, end: 18, weekends: false };
    return `${win.weekends ? '매일' : '평일'} ${win.start}–${win.end}시${(win.holidays || []).length ? '(공휴일 제외)' : ''}`;
  }

  // Walks the send window from the scheduled time: each open day takes up to the daily limit, and the
  // first day only what is left of its limit and of its remaining hours (the runner sends a few per pass).
  function sendPlan(count, startIso, account) {
    const win = data.configuration.sendWindow || { start: 9, end: 18, weekends: false };
    const limit = data.configuration.dailyLimit || 20;
    const perHour = (data.configuration.sendsPerRun || 4) * 12;
    const kst = (ms) => new Date(ms + 9 * 3600e3);
    const todayKey = kst(Date.now()).toISOString().slice(0, 10);
    let ms = Date.parse(startIso);
    let left = count, days = 0, first = null, last = null;
    for (let guard = 0; left > 0 && guard < 400; guard++) {
      const date = kst(ms);
      const weekday = date.getUTCDay();
      const minutes = date.getUTCHours() * 60 + date.getUTCMinutes();
      const dayStart = ms - (date.getTime() % 864e5);
      const open = (win.weekends || (weekday > 0 && weekday < 6)) && !(win.holidays || []).includes(date.toISOString().slice(0, 10));
      if (!open || minutes >= win.end * 60) { ms = dayStart + 864e5 + win.start * 3600e3; continue; }
      const from = Math.max(minutes, win.start * 60);
      const key = date.toISOString().slice(0, 10);
      const used = key === todayKey ? (Number(account.usedToday) || 0) + (Number(account.queuedToday) || 0) : 0;
      const room = Math.max(0, Math.min(limit - used, Math.floor(((win.end * 60 - from) / 60) * perHour)));
      if (room > 0) {
        first ??= dayStart + from * 60e3;
        last = dayStart;
        days++;
        left -= room;
      }
      ms = dayStart + 864e5 + win.start * 3600e3;
    }
    return { first, last, days };
  }

  function render() {
    const views = { accounts: renderAccounts, send: renderSend, drafts: renderDraftsTool, replies: renderReplies, stats: renderStats };
    main.innerHTML = data ? `${tab === 'accounts' || tab === 'stats' ? '' : renderStatus()}${(views[tab] || renderSend)()}` : empty(busy ? '메일 정보를 불러오는 중입니다.' : '메일 정보를 불러오지 못했습니다.');
    const all = main.querySelector('[data-so-select-all]');
    if (all) all.indeterminate = pageSelection().some;
  }

  function canReadReplies() {
    const account = checkedAccount();
    return !!account && hasScope(account, readScope);
  }

  function canReview() {
    return !!(data.configuration.campaignReady && checkedAccount() && selected.size);
  }

  // Proposal mail goes out under its own subject (no '(광고)' prefix since 2026-12-15).
  function campaignSubject(subject) {
    return subject.trim();
  }

  function proposal() {
    return data.configuration.proposal || { summaryUrl: '', summarySize: '', detailUrl: '', detailSize: '' };
  }

  // Mirrors campaignGmailContent: 'first' links both proposal files, 'followup' the detailed one.
  function campaignFooter(kind = false) {
    const p = proposal();
    const link = kind === 'first'
      ? `\n\n공간 소개 자료\n요약본 (PDF ${p.summarySize}): ${p.summaryUrl}\n상세본 (PDF ${p.detailSize}): ${p.detailUrl}`
      : kind ? `\n\n공간 소개 자료 (PDF ${p.detailSize})\n${p.detailUrl}` : '';
    return `${link}\n\n\n${data.configuration.senderName}\n${data.configuration.senderContact}\n\n무료 수신거부 및 수신동의 철회\n[주소별 링크 자동 추가]`;
  }

  // Proposal link and follow-ups on or off, for the chosen drafts or for everything the filters find.
  const bulkSettings = [['attach|1', '제안서 링크 넣기 켜기'], ['attach|0', '제안서 링크 넣기 끄기'], ['followups|1', '후속 메일 켜기'], ['followups|0', '후속 메일 끄기']];

  function bulkMenu() {
    const total = pageInfo().total;
    const group = (scope, title, count) => `<p class="sc-meta so-menu-title">${esc(title)}</p>${bulkSettings.map(([value, label]) => button(label, 'bulk-set', `${scope}|${value}`, !count)).join('')}`;
    return `<details class="so-menu so-bulk-menu"><summary class="btn btn-light btn-sm">일괄 설정 ▾</summary><div class="so-menu-list">
      ${group('sel', selected.size ? `선택한 ${selected.size}건` : '선택한 초안 없음', selected.size)}
      ${group('all', `필터 결과 전체 ${total.toLocaleString('ko-KR')}건`, total)}
    </div></details>`;
  }

  // Drafts on this page that can be chosen, and how many of them are chosen, for the select-all box.
  function pageSelection() {
    const eligible = mailGroups.has(currentGroup()) ? [] : data.drafts.filter((draft) => recipient(draft)?.permissionStatus === 'allowed');
    const chosen = eligible.filter((draft) => selected.has(draft.opportunityId)).length;
    return { eligible, all: eligible.length > 0 && chosen === eligible.length, some: chosen > 0 && chosen < eligible.length };
  }

  function selectionLabel() {
    return `${selected.size} / ${maxApproval}건 선택`;
  }

  function updateSelection() {
    const count = main.querySelector('[data-so-count]');
    if (!count) return;
    count.textContent = selectionLabel();
    const all = main.querySelector('[data-so-select-all]');
    if (all) {
      const state = pageSelection();
      all.checked = state.all;
      all.indeterminate = state.some;
    }
    const bulk = main.querySelector('[data-so-bulk]');
    if (bulk && !bulk.querySelector('details[open]')) bulk.innerHTML = bulkMenu();
    main.querySelector('[data-so-action="review"]').disabled = !canReview();
    const menu = main.querySelector('[data-so-action="tool"][data-so-id="template"]');
    if (menu) menu.textContent = selected.size ? `선택한 ${selected.size}건에 시퀀스 템플릿 적용` : '초안에 시퀀스 템플릿 적용';
  }

  function refreshDraftRows() {
    if (tab !== 'send' || review) return render();
    main.querySelector('[data-so-groups]').innerHTML = groupTabs();
    main.querySelector('[data-so-drafts]').innerHTML = draftRows();
    main.querySelector('.so-draft-foot').hidden = mailGroups.has(currentGroup());
    updateSelection();
  }

  function refreshSide() {
    const side = main.querySelector('[data-so-side]');
    if (!side) return refreshDraftRows();
    side.innerHTML = renderSide();
    for (const row of main.querySelectorAll('.so-row-main')) {
      const on = row.dataset.soId === focusId;
      row.setAttribute('aria-pressed', String(on));
      row.closest('.so-row').classList.toggle('so-row-focus', on);
    }
  }

  function reloadDrafts(focusSelector) {
    permissionFor = '';
    run(async () => {
      await refresh();
      main.querySelector(focusSelector)?.focus();
    });
  }

  async function refresh() {
    const query = new URLSearchParams();
    if (search) query.set('q', search);
    for (const name of ['type', 'organizer', 'subject']) if (filters[name]) query.set(name, filters[name]);
    if (!mailGroups.has(currentGroup()) && currentGroup() !== 'ready') query.set('group', currentGroup());
    if (filters.page > 1) query.set('page', String(filters.page));
    const [response, extras] = await Promise.all([
      admin.A(query.toString() ? `${endpoint}?${query}` : endpoint),
      admin.A(`${endpoint}/assistant`).catch((error) => { if (admin.guard(error)) throw error; return null; }),
    ]);
    if (extras) assistant = { summary: extras.summary || { enabled: false }, snippets: extras.snippets || [] };
    data = {
      configuration: response.configuration || {},
      accounts: response.accounts || [], drafts: response.drafts || [],
      draftPage: response.draftPage || null, organizerOptions: response.organizerOptions || [],
      jobs: response.jobs || [], replies: response.replies || [],
      threads: response.threads || [], templates: response.templates || [],
      bounceRate: response.bounceRate || null, followupsUnapproved: response.followupsUnapproved || 0,
      upcoming: response.upcoming || null, upcomingTotal: response.upcomingTotal ?? null,
      sentMail: response.sentMail || null, sentTotal: response.sentTotal ?? null,
      bouncedMail: response.bouncedMail || []
    };
    loadedAt = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', timeStyle: 'short' }).format(new Date());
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
      if (!admin.guard(error)) notice(error.message || '요청을 처리하지 못했습니다.', 'error');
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
      // Only the first mail goes by default: each company gets one proposal mail.
      items: items.map((item) => ({ ...item, followups: false })) };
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
    if (action === 'job-body') {
      if (jobBodies.has(id)) jobBodies.delete(id);
      else {
        jobBodies.set(id, null);
        render();
        try { jobBodies.set(id, (await admin.A(`${endpoint}/jobs/${encodeURIComponent(id)}`)).job); }
        catch (error) { jobBodies.delete(id); throw error; }
      }
      render();
      main.querySelector(`[data-so-action="job-body"][data-so-id="${CSS.escape(id)}"]`)?.focus();
      return;
    }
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
    case 'summary-test': {
      const response = await post('/summary/test', {});
      message = response.result === 'sent' ? '발신 계정 본인 주소로 오늘 요약 메일을 보냈습니다.' : '요약 메일을 보내지 못했습니다.';
      break;
    }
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
    case 'bulk-set': {
      const [scope, setting, value] = id.split('|');
      const on = value === '1';
      const all = scope === 'all';
      const count = all ? pageInfo().total : selected.size;
      const label = bulkSettings.find(([key]) => key === `${setting}|${value}`)?.[1] || '';
      main.querySelector('.so-bulk-menu')?.removeAttribute('open');
      if (!count || (all && !window.confirm(`필터 결과 전체 ${count.toLocaleString('ko-KR')}건에 다음 설정을 적용할까요?\n\n${label}\n\n예약·발송된 메일은 건너뜁니다.`))) return;
      let response;
      try {
        response = await post('/drafts/settings', {
          [setting === 'attach' ? 'attach' : 'followups']: on, refreshIds: Array.from(selected.keys()),
          ...(all ? { all: true, filters: { q: search, type: filters.type, organizer: filters.organizer, subject: filters.subject, group: currentGroup() } }
            : { opportunityIds: Array.from(selected.keys()) })
        });
      } catch (error) {
        if (admin.guard(error)) throw error;
        // The server applies a bulk setting in one transaction: an error means nothing changed, unless the
        // answer itself was lost on the way back, so the list is reloaded to show the real state.
        const text = `${label}: ${count.toLocaleString('ko-KR')}건에 적용하지 못했습니다. ${error.message || ''} 목록을 다시 불러왔으니 확인한 뒤 다시 시도해 주세요.`.replace(/\s+/g, ' ');
        window.MEGASPOT_SALES?.snackbar?.(text);
        await refresh().catch(() => {});
        throw new Error(text);
      }
      for (const draft of response.drafts || []) {
        const current = selected.get(draft.opportunityId);
        if (current) selected.set(draft.opportunityId, { draft, email: current.email });
      }
      const reasons = Object.entries(response.reasons || {}).map(([reason, n]) => `${reason} ${n}`).join(', ');
      const total = Number(response.total ?? response.changed + response.skipped);
      message = `${label}: ${total.toLocaleString('ko-KR')}건 중 ${Number(response.changed).toLocaleString('ko-KR')}건 적용 · ${Number(response.skipped).toLocaleString('ko-KR')}건 건너뜀${reasons ? ` (${reasons})` : ''}`;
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
    changed();
    try { await refresh(); }
    catch (error) {
      if (admin.guard(error)) throw error;
      notice(`${message} 목록은 다시 열어 확인해 주세요.`, 'success');
      return;
    }
    notice(message, 'success');
  }

  // The snippet form as it stands, so adding or removing one keeps what was typed in the others.
  function snippetDraft(form) {
    return Array.from(form.querySelectorAll('.so-snippet-edit')).map((set) => ({
      id: set.querySelector('[name="id"]').value, title: set.querySelector('[name="title"]').value, body: set.querySelector('[name="body"]').value,
    }));
  }

  function renderSnippetForm(items) {
    const saved = assistant.snippets;
    assistant = { ...assistant, snippets: items.map((item, index) => ({ ...item, id: item.id || `new-${index}` })) };
    render();
    assistant = { ...assistant, snippets: saved };
    main.querySelector('[data-so-form="snippets"] .so-snippet-edit:last-of-type input[name="title"]')?.focus();
  }

  // Tells the customer list to recount "오늘 할 일" and redraw an open customer.
  function changed() {
    window.dispatchEvent(new CustomEvent('megaspot:sales-outreach-changed'));
  }

  dialog.addEventListener('click', (event) => {
    // A click anywhere on a draft row opens its preview; the row's own controls keep their meaning.
    const row = event.target.closest('.so-row:not(.so-row-head)');
    if (row && !event.target.closest('input, select, label, a, button')) {
      row.querySelector('.so-row-main')?.click();
      return;
    }
    const control = event.target.closest('[data-so-action]');
    if (!control) return;
    const { soAction: action, soId: id } = control.dataset;
    if (busy) return;
    if (action === 'tab') {
      control.closest('details')?.removeAttribute('open');
      tab = id;
      review = null;
      render();
      main.querySelector('button, select, input')?.focus();
      if (id === 'stats') loadStats().catch((error) => { if (!admin.guard(error)) notice(error.message || '성과를 불러오지 못했습니다.', 'error'); });
    } else if (action === 'snippet-copy') {
      const item = snippets().find((entry) => entry.id === id);
      const copy = item && navigator.clipboard ? navigator.clipboard.writeText(item.body) : Promise.reject();
      copy.then(() => notice(`‘${item.title}’ 문안을 복사했습니다. Gmail 답장 창에 붙여 넣어 주세요.`, 'success'),
        () => notice('복사하지 못했습니다. 문안 고치기에서 내용을 직접 선택해 복사해 주세요.', 'error'));
    } else if (action === 'snippet-edit') {
      snippetEdit = id === 'open';
      render();
      main.querySelector(snippetEdit ? '[data-so-form="snippets"] input[name="title"]' : '.so-snippets summary')?.focus();
    } else if (action === 'snippet-add' || action === 'snippet-remove') {
      const form = control.closest('form');
      const current = snippetDraft(form);
      if (action === 'snippet-add') current.push({ id: '', title: '', body: '' });
      else current.splice(Number(id), 1);
      assistant = { ...assistant, editing: current };
      renderSnippetForm(current);
    } else if (action === 'open-customer') {
      const [customerId, opportunityId, wanted] = id.split('|');
      window.dispatchEvent(new CustomEvent('megaspot:sales-open-customer', { detail: { customerId, opportunityId, tab: wanted } }));
    } else if (action === 'focus') {
      focusId = id;
      permissionFor = '';
      refreshSide();
    } else if (action === 'tool') {
      control.closest('details')?.removeAttribute('open');
      tab = 'drafts';
      tool.mode = id === 'replace' ? 'replace' : 'template';
      tool.targets = selected.size ? new Set(selected.keys()) : null;
      tool.preview = null;
      tool.picked.clear();
      render();
      (id === 'manage' ? main.querySelector('#so-template-heading') : main.querySelector('[data-so-form="draft-tool"]'))?.scrollIntoView({ block: 'start' });
    } else if (action === 'reply-group') {
      replyGroup = id;
      render();
      main.querySelector(`[data-so-action="reply-group"][data-so-id="${id}"]`)?.focus();
    } else if (action === 'draft-group') {
      const reload = !mailGroups.has(id) && id !== (draftGroup || 'ready');
      draftGroup = id;
      permissionFor = '';
      if (!reload) {
        refreshDraftRows();
        main.querySelector(`[data-so-action="draft-group"][data-so-id="${id}"]`)?.focus();
        return;
      }
      filters.page = 1;
      reloadDrafts(`[data-so-action="draft-group"][data-so-id="${id}"]`);
    } else if (action === 'page') {
      filters.page = Number(id);
      reloadDrafts(`[data-so-action="page"]:not([disabled])`);
    } else if (action === 'filters-clear') {
      Object.assign(filters, { type: '', organizer: '', subject: '', page: 1 });
      search = '';
      reloadDrafts('[data-so-filter="type"]');
    } else if (action === 'permission' || action === 'close-permission') {
      const closing = action === 'close-permission' || permissionFor === id;
      permissionFor = closing ? '' : id;
      refreshSide();
      if (!closing) main.querySelector('[data-so-form="permission"] [name="status"]')?.focus();
      else main.querySelector('[data-so-action="permission"]')?.focus();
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
    if (control.hasAttribute('data-so-stats-days')) {
      statsDays = Number(control.value) || 30;
      return loadStats().catch((error) => { if (!admin.guard(error)) notice(error.message || '성과를 불러오지 못했습니다.', 'error'); });
    }
    if (control.hasAttribute('data-so-summary')) {
      const enabled = control.checked;
      return run(async () => {
        const response = await post('/summary', { enabled });
        assistant = { ...assistant, summary: response.summary };
        render();
        notice(enabled ? '평일 오전 9시에 일일 요약 메일을 보냅니다.' : '일일 요약 메일을 껐습니다.', 'success');
      });
    }
    if (control.hasAttribute('data-so-filter')) {
      const name = control.dataset.soFilter;
      filters[name] = control.value;
      if (name !== 'subject') filters.subject = '';
      filters.page = 1;
      return reloadDrafts(`[data-so-filter="${name}"]`);
    }
    if (control.hasAttribute('data-so-select-all')) {
      const { eligible, all, some } = pageSelection();
      let capped = false;
      let added = 0;
      // A box showing '−' (some chosen) clears this page's choice, like a checked one; only an empty box selects.
      const choose = !all && !some;
      if (choose) {
        for (const draft of eligible) {
          if (selected.has(draft.opportunityId)) continue;
          if (selected.size >= maxApproval) { capped = true; break; }
          selected.set(draft.opportunityId, { draft, email: recipient(draft).email });
          added++;
        }
      } else for (const draft of eligible) selected.delete(draft.opportunityId);
      main.querySelectorAll('[data-so-select]').forEach((box) => { box.checked = selected.has(box.value); });
      updateSelection();
      if (capped) (window.MEGASPOT_SALES?.snackbar || notice)(added ? `최대 ${maxApproval}건까지 선택됩니다. 이 페이지 앞에서부터 ${added}건을 더 골랐습니다.` : `이미 ${maxApproval}건을 골랐습니다. 최대 ${maxApproval}건까지 선택됩니다.`, 'info');
      return;
    }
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
      focusId = id;
      refreshDraftRows();
      main.querySelector('[data-so-address]')?.focus();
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
          refreshDraftRows();
          notice(attach ? '공간 제안서를 넣습니다.' : '공간 제안서를 뺐습니다.', 'success');
        } catch (error) {
          control.checked = !attach;
          throw error;
        }
      });
    } else if (control.hasAttribute('data-so-followups')) {
      const item = review?.items.find((entry) => entry.draft.opportunityId === control.value);
      if (item) item.followups = control.checked;
      const note = main.querySelector('[data-so-followup-note]');
      if (note && review) note.innerHTML = reviewFollowupNote();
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
    if (!['permission', 'search', 'template', 'draft-tool', 'reply', 'snippets'].includes(kind)) return;
    event.preventDefault();
    if (busy) return;
    if (kind === 'snippets') {
      const items = snippetDraft(form);
      return run(async () => {
        const response = await post('/snippets', { items });
        assistant = { ...assistant, snippets: response.items || [] };
        snippetEdit = false;
        render();
        notice(`답장 문안 ${assistant.snippets.length}개를 저장했습니다.`, 'success');
      });
    }
    const values = Object.fromEntries(new FormData(form));
    if (kind === 'reply') return handleReply(form, values);
    if (kind !== 'permission' && kind !== 'search') return submitTool(form, kind, values);
    if (kind === 'search') {
      const query = values.query.trim();
      const previous = search;
      run(async () => {
        search = query;
        filters.page = 1;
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
    const reason = values.status === 'blocked' ? values.reason.trim() : '';
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    run(async () => {
      await post('/permission', { customerId: form.dataset.customer, email: form.dataset.address, status: values.status, reason, proof: '' });
      permissionFor = '';
      changed();
      try { await refresh(); }
      catch (error) {
        if (admin.guard(error)) throw error;
        notice('발송 설정을 저장했습니다. 목록은 다시 열어 확인해 주세요.', 'success');
        return;
      }
      notice('이 주소의 발송 설정을 저장했습니다.', 'success');
    }).finally(() => { submit.disabled = false; });
  });

  // Saves the chosen progress and next contact on the opportunity first (so a conflict stops before
  // anything is marked), then marks the reply handled.
  function handleReply(form, values) {
    const reply = data.replies.find((item) => item.id === form.dataset.reply);
    if (!reply) return;
    const auto = reply.nextAction === replyCheck;
    const before = { status: reply.opportunityStatus, nextContactDate: auto ? '' : reply.nextContactDate || '', nextAction: auto ? '' : reply.nextAction || '' };
    // A stage keeps the stored status when it does not change; otherwise it writes the stage's first status.
    const status = form.elements.status && stageOf(reply.opportunityStatus) !== values.status ? stages[values.status][0] : reply.opportunityStatus;
    const after = form.elements.status ? { status, nextContactDate: values.nextContactDate || '', nextAction: (values.nextAction || '').trim() } : before;
    const patch = Object.fromEntries(Object.entries(after).filter(([key, value]) => value !== before[key]));
    if (patch.nextAction && !after.nextContactDate) return notice('할 일을 적었다면 다음 연락일도 정해 주세요.', 'error');
    if (patch.nextContactDate !== undefined || patch.nextAction !== undefined) Object.assign(patch, { nextContactDate: after.nextContactDate, nextAction: after.nextAction });
    run(async () => {
      if (Object.keys(patch).length && form.dataset.opportunity) {
        await admin.A(`${crmEndpoint}/opportunities/${encodeURIComponent(form.dataset.opportunity)}`, { method: 'PATCH',
          body: { customerId: form.dataset.customer, ...patch, expectedUpdatedAt: form.dataset.updated } });
      }
      const response = await post('/replies/handled', { replyId: reply.id });
      changed();
      await saved(['회신을 처리했습니다.', patch.status && `진행 상태를 ‘${stageOf(patch.status)}’(으)로 바꿨습니다.`,
        after.nextContactDate ? `다음 연락 ${after.nextContactDate}.` : response.clearedNextContact && '자동으로 잡힌 회신 확인 일정을 지웠습니다.'].filter(Boolean).join(' '));
    });
  }

  function saved(text) {
    return refresh().then(() => notice(text, 'success'), (error) => {
      if (admin.guard(error)) throw error;
      notice(`${text} 목록은 다시 열어 확인해 주세요.`, 'success');
    });
  }

  function submitTool(form, kind, values) {
    if (kind === 'template') {
      return run(async () => {
        const followups = [2, 3].filter((step) => values[`body${step}`].trim())
          .map((step) => ({ step, delayDays: Number(values[`delay${step}`]) || (step === 2 ? 3 : 7), body: values[`body${step}`].trim() }));
        const body = { name: values.name.trim(), subject: values.subject.trim(), body: values.body.trim(), attachProposal: 'attachProposal' in values, followups };
        if (form.dataset.id) Object.assign(body, { id: form.dataset.id, expectedUpdatedAt: form.dataset.updated });
        await post('/templates/save', body);
        templateEdit = null;
        await saved('템플릿을 저장했습니다.');
        changed();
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

  // The CRM shows this pane for its "메일 발송" and "회신함" tabs and passes where to start.
  function show(options = {}) {
    active = true;
    tab = options.pane === 'replies' ? 'replies' : options.tab || 'send';
    if (options.group) draftGroup = options.group;
    if (options.query !== undefined) {
      search = String(options.query).slice(0, 120);
      draftGroup = options.group || '';
      selected.clear();
    }
    review = null;
    permissionFor = '';
    if (!data) scheduled = localSchedule();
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
    if (new URL(window.location.href).searchParams.has('salesGmail')) {
      window.dispatchEvent(new CustomEvent('megaspot:sales-show-pane', { detail: { pane: 'mail', tab: 'accounts' } }));
    }
  }

  window.addEventListener('megaspot:sales-pane', (event) => {
    const options = event.detail || {};
    if (options.pane === 'customers') {
      active = false;
      return;
    }
    show(options);
  });
  window.addEventListener('megaspot:sales-customer-closed', () => {
    if (active && !busy && !review) run(refresh);
  });
  admin.register('sales-crm', checkOAuthReturn);
  if (admin.current() === 'sales-crm') checkOAuthReturn();
})();
