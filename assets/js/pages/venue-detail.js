(function () {
  'use strict';

  const estimate = document.getElementById('estimate');
  if (!estimate) return;

  const quickLinks = '.gnb-date-link, .quick-bar .qb-main';
  const sectionLinks = '.venue-section-nav a, .plan-service-links a';
  const quoteLabel = '날짜·견적 확인';

  function setQuoteLinks() {
    document.querySelectorAll(quickLinks).forEach(link => {
      link.setAttribute('href', '#estimate');
      link.textContent = quoteLabel;
    });
  }

  function linkedSection(hash) {
    try { return document.getElementById(decodeURIComponent(hash.slice(1))); }
    catch { return null; }
  }

  function reveal(section) {
    let revealed = false;
    for (let details = section?.closest('details'); details; details = details.parentElement.closest('details')) {
      if (details.open) continue;
      details.open = true;
      revealed = true;
    }
    if (revealed) requestAnimationFrame(() => section.scrollIntoView({ block: 'start', behavior: 'instant' }));
  }

  function revealHash() { reveal(linkedSection(location.hash)); }

  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    const hash = link.matches(quickLinks) ? '#estimate' : link.hash;
    const section = linkedSection(hash);
    if (!section) return;
    if (link.matches(quickLinks + ', ' + sectionLinks)) {
      event.preventDefault();
      if (location.hash !== hash) history.pushState(history.state, '', hash);
      if (!section.hasAttribute('tabindex')) section.tabIndex = -1;
      section.focus({ preventScroll: true });
      // Long smooth scrolls can stop early while gallery content is being rendered.
      section.scrollIntoView({ block: 'start', behavior: 'instant' });
    } else {
      reveal(section);
    }
  });

  setQuoteLinks();
  document.addEventListener('DOMContentLoaded', setQuoteLinks, { once: true });
  window.addEventListener('hashchange', revealHash);
  revealHash();
})();
