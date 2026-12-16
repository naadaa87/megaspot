(function () {
  'use strict';
  const admin = window.MEGASPOT_ADMIN;
  const view = document.getElementById('view-sales-crm');
  const actions = view?.querySelector('.sc-actions');
  if (!admin || !actions) return;
  const labels = { registered: '신규 등록', linked: '기존 고객 연결', review: '고객 식별 검토' };
  const trigger = document.createElement('button');
  trigger.type = 'button'; trigger.className = 'btn btn-light'; trigger.textContent = '홍보 DB 대조';
  trigger.setAttribute('aria-haspopup', 'dialog');
  const menu = actions.querySelector('.sc-more-menu');
  if (menu) menu.appendChild(trigger);
  else actions.insertBefore(trigger, actions.lastElementChild);
  const dialog = document.createElement('dialog');
  dialog.className = 'sc-dialog adm-pop adm-pop-drawer';
  dialog.setAttribute('aria-labelledby', 'promo-review-heading');
  dialog.innerHTML = `
    <div class="sc-dialog-head"><h2 id="promo-review-heading">홍보 DB 대조</h2><button type="button" class="btn btn-light btn-sm" data-close>닫기</button></div>
    <div class="sc-dialog-main">
      <form class="sc-actions">
        <label>고객명·원본 ID <input class="input" type="search" name="q" maxlength="120"></label>
        <label>대조 결과 <select class="select" name="outcome"><option value="">전체</option><option value="registered">신규 등록</option><option value="linked">기존 고객 연결</option><option value="review">고객 식별 검토</option></select></label>
        <button class="btn btn-primary" type="submit">조회</button>
      </form>
      <p class="sc-message" role="status"></p>
      <div class="so-stack" data-rows></div>
      <div class="sc-actions"><button type="button" class="btn btn-light" data-prev>이전</button><button type="button" class="btn btn-light" data-next>다음</button></div>
    </div>`;
  view.appendChild(dialog);
  const form = dialog.querySelector('form');
  const status = dialog.querySelector('[role="status"]');
  const list = dialog.querySelector('[data-rows]');
  const prev = dialog.querySelector('[data-prev]');
  const next = dialog.querySelector('[data-next]');
  let page = 1, requestNumber = 0;
  const esc = admin.esc;
  function source(value) {
    try {
      const url = new URL(value);
      if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) {
        return `<a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">원본 출처</a>`;
      }
    } catch {}
    return '';
  }
  async function load(targetPage) {
    const sequence = ++requestNumber;
    const params = new URLSearchParams(new FormData(form));
    params.set('page', targetPage);
    prev.disabled = next.disabled = true;
    status.textContent = '조회 중입니다.';
    list.replaceChildren();
    try {
      const data = await admin.A('/sales-crm/promo-review?' + params);
      if (sequence !== requestNumber) return;
      page = data.page;
      status.textContent = `검색 ${data.total.toLocaleString('ko-KR')}행 · ${data.counts.map(item => `${labels[item.outcome]} ${item.total.toLocaleString('ko-KR')}행`).join(' · ')}`;
      list.innerHTML = data.rows.map(row => `
        <details class="so-record">
          <summary><strong>${esc(row.name)}</strong> · ${esc(labels[row.outcome])} <span class="sc-meta">${esc(row.category)}</span></summary>
          <p>${esc(row.reason)}</p>
          <p class="sc-meta">전체명단 ${row.source_row}행 · ${esc(row.source_id)}${row.customer_id ? ' · ' + esc(row.customer_name || '') + ' · CRM ' + esc(row.customer_id) : ''}</p>
          ${source(row.source_url)}
          ${row.evidence.length ? `<ul>${row.evidence.map(item => `<li>${esc(item.channel)} · ${esc(item.value)} ${source(item.source)}</li>`).join('')}</ul>` : ''}
        </details>`).join('');
      prev.disabled = page <= 1;
      next.disabled = page * 25 >= data.total;
    } catch {
      if (sequence === requestNumber) status.textContent = '홍보 DB 대조 결과를 불러오지 못했습니다.';
    }
  }
  trigger.addEventListener('click', () => { dialog.showModal(); load(1); });
  form.addEventListener('submit', event => { event.preventDefault(); load(1); });
  prev.addEventListener('click', () => load(page - 1));
  next.addEventListener('click', () => load(page + 1));
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => trigger.focus());
})();
