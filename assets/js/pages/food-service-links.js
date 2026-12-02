(function () {
  'use strict';

  function openFoodServices() {
    const legacy = location.hash === '#food-compare';
    const services = document.getElementById('food-services');
    if (legacy && !services) {
      // Approved booking messages still use the old buffet-page URL.
      location.replace('/#food-services');
      return;
    }
    if (!services || (!legacy && location.hash !== '#food-services')) return;
    services.open = true;
    requestAnimationFrame(() => services.scrollIntoView({ block: 'start', behavior: 'instant' }));
  }

  window.addEventListener('hashchange', openFoodServices);
  openFoodServices();
})();
