(function(){
  'use strict';

  const tabs = document.querySelector('[data-home-gallery-tabs]');
  if (!tabs) return;

  const entries = [...tabs.querySelectorAll('a')].map(tab => ({
    tab,
    panel: document.getElementById(tab.hash.slice(1)),
  }));
  if (!entries.length || entries.some(({ panel }) => !panel)) return;

  tabs.setAttribute('role', 'tablist');
  for (const { tab, panel } of entries) {
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panel.id);
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panel.tabIndex = 0;
  }

  function activate(entry) {
    for (const item of entries) {
      const selected = item === entry;
      item.tab.setAttribute('aria-selected', String(selected));
      item.tab.tabIndex = selected ? 0 : -1;
      item.panel.hidden = !selected;
    }
  }

  function syncLocation(initial) {
    const target = document.getElementById(location.hash.slice(1));
    const entry = target && entries.find(({ panel }) => panel.contains(target));
    if (!entry) {
      if (initial || !location.hash) activate(entries[0]);
      return;
    }
    const details = target.closest('details');
    const reveal = entry.panel.hidden || (details && !details.open);
    if (details) details.open = true;
    activate(entry);
    if (reveal) target.scrollIntoView();
  }

  function select(entry) {
    if (!entry.panel.hidden) return;
    activate(entry);
    history.replaceState(history.state, '', entry.tab.hash);
  }

  entries.forEach((entry, index) => {
    entry.tab.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      select(entry);
    });
    entry.tab.addEventListener('keydown', event => {
      let next;
      switch (event.key) {
        case 'ArrowLeft': next = entries[(index - 1 + entries.length) % entries.length]; break;
        case 'ArrowRight': next = entries[(index + 1) % entries.length]; break;
        case 'Home': next = entries[0]; break;
        case 'End': next = entries[entries.length - 1]; break;
        case ' ': next = entry; break;
        default: return;
      }
      event.preventDefault();
      select(next);
      next.tab.focus();
    });
  });

  syncLocation(true);
  window.addEventListener('hashchange', () => syncLocation(false));
})();
