;(() => {
  function layoutDining() {
    const body = document.body;
    if (!body.matches('.page-catering, .page-reception, .page-cocktail') || body.classList.contains('ms-food')) return;
    const services = {
      reception: {
        kicker: 'CATERING', name: '케이터링',
        lead: '회의 중에 나눠 드실 다과부터 리셉션 테이블에 놓을 한입 요리까지, 행사에 맞게 준비합니다.',
        caption: '카페프렌즈 제공 · 테이블 세팅 예시',
        links: {formats:'제공 방식', packages:'코스·가격', catalog:'메뉴 선택', gallery:'현장 사진', process:'이용 안내', fees:'추가 비용', faq:'주문 안내'}
      },
      catering: {
        kicker: 'BUFFET', name: '출장 뷔페',
        lead: '따뜻한 한 끼가 필요한 날, 식사 준비부터 그릇을 거두는 일까지 맡겨 주세요.',
        caption: '출장 뷔페 세팅 예시',
        links: {courses:'코스·가격', menu:'메뉴', extras:'바비큐·주류', drinks:'주류·논알콜', gallery:'현장 사진', flow:'이용 안내', faq:'자주 묻는 질문'}
      },
      cocktail: {
        kicker: 'COCKTAIL BAR', name: '출장 칵테일 바',
        lead: '손님을 맞는 첫 잔부터 파티의 마지막 잔까지, 전문 바텐더가 현장에서 직접 만듭니다.',
        caption: '출장 칵테일 바 운영 현장',
        links: {packages:'패키지', menu:'메뉴 선택', 'field-gallery':'현장 사진', flow:'이용 안내'}
      }
    };
    const current = Object.keys(services).find(key => body.classList.contains('page-' + key));
    const data = services[current];
    const hero = document.querySelector('main > .page-hero');
    if (!hero) return;
    const grid = hero.querySelector('.cat-hero-grid, .reception-hero, .cocktail-hero-grid');
    if (!grid) return;
    const [eyebrow, title, lead, estimate, pdf, cover] = ['.eyebrow', 'h1', '.lead', 'a.btn-primary[href="#calc"]', 'a[href*=".pdf"]', 'figure'].map(s => grid.querySelector(s));
    if (!eyebrow || !title || !lead || !estimate || !pdf || !cover) return;

    function make(tag, cls) {
      const el = document.createElement(tag);
      el.className = cls;
      return el;
    }
    const head = make('div','ms-fd-head');
    const copy = make('div','ms-fd-copy');
    const tabs = make('nav','ms-fd-switch');
    tabs.setAttribute('aria-label','식음료 서비스');
    for (const [key, service] of Object.entries(services)) {
      const link = make('a','');
      link.href = '/' + key + '/';
      link.textContent = service.name;
      if (key === current) link.setAttribute('aria-current','page');
      tabs.append(link);
    }
    const intro = make('div','ms-fd-title');
    eyebrow.textContent = data.kicker;
    title.textContent = data.name;
    lead.textContent = data.lead;
    lead.style.removeProperty('max-width');
    intro.append(eyebrow,title,lead);

    // Reuse production links, price elements and service-specific controls.
    const actions = make('div','ms-fd-actions');
    estimate.textContent = '예상 견적 보기 →';
    const previous = pdf.previousSibling;
    if (previous && previous.nodeType === 3) previous.nodeValue = previous.nodeValue.replace(/\s*·\s*$/, '');
    pdf.classList.remove('btn-ghost');
    pdf.classList.add('btn','btn-light');
    pdf.style.removeProperty('text-decoration');
    pdf.textContent = '소개서 PDF ↗';
    actions.append(estimate,pdf);
    copy.append(tabs,intro,actions);
    cover.classList.add('ms-fd-cover');
    const caption = cover.querySelector('figcaption');
    if (caption) caption.textContent = data.caption;
    head.append(copy,cover);
    grid.before(head);

    const oldNav = hero.querySelector('.reception-jump');
    const jump = make('nav','ms-fd-jump');
    jump.setAttribute('aria-label',data.name + ' 페이지 목차');
    const strip = make('div','container');
    const scroll = make('div','ms-fd-scroll');
    const steps = hero.parentNode.querySelector('.cocktail-steps');
    if (steps && !document.getElementById('flow')) {
      const section = steps.closest('section');
      if (section && !section.id) section.id = 'flow';
    }
    strip.append(scroll);
    for (const [id, label] of Object.entries({...data.links, calc:'견적 계산 →'})) {
      if (!document.getElementById(id)) continue;
      const a = (oldNav && oldNav.querySelector('a[href="#' + id + '"]')) || make('a','');
      a.href = '#' + id;
      a.textContent = label;
      if (id === 'calc') strip.append(a);
      else scroll.append(a);
    }
    jump.append(strip);
    if (oldNav && !oldNav.children.length) oldNav.hidden = true;
    const notes = make('div','container ms-fd-notes');
    notes.append(grid);
    hero.after(jump,notes);
    body.classList.add('ms-food');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',layoutDining,{once:true});
  else layoutDining();
})();
