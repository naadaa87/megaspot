/* Keep the calculator's inputs, URL parameters, handlers and service modes intact. */
;(function () {
  function prepareInquiry() {
    if (!document.body.matches('.ms-live.page-inquiry')) return;
    var lead = document.getElementById('inq-lead');
    var tabs = document.getElementById('space-switch');
    var search = new URLSearchParams(location.search);
    if (!tabs || !lead || search.has('service') || search.get('mode') === 'request' ||
        ['partner', 'regular'].includes(search.get('type')) || document.querySelector('.ms-choice-title')) return;
    var title = document.createElement('h2');
    title.className = 'ms-choice-title';
    title.textContent = '공간 선택';
    tabs.before(title);
    var link = document.createElement('a');
    link.className = 'btn btn-light ms-res-link';
    link.href = '/reservation-calendar/';
    link.innerHTML = '<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4m8-4v4M3 11h18"/></svg>예약 달력';
    lead.after(link);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', prepareInquiry, {once:true});
  else prepareInquiry();
})();
