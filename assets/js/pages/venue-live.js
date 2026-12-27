/* 건대 두 지점 전용. 운영 갤러리·요금표·예약 폼을 다시 생성하지 않는다. */
;(function () {
  function enhanceHall() {
    const root = document.querySelector('body.ms-live.page-space > main#main');
    if (!root || root.querySelector('.ms-hall-grid')) return;
    const find = selector => root.querySelector(selector);
    const hero = find('.venue-page-hero .venue-hero-main');
    const heading = find('.venue-hero-copy h1');
    const gallery = find('#venue-photos');
    const summary = find('.sp-sum-sec');
    const sectionNav = find('.venue-section-nav > .container');
    const booking = find('#estimate .section-head');
    const showAll = find('#open-all-photos');
    if (!hero || !heading || !gallery || !summary || !booking || !sectionNav || !showAll) return;
    const second = document.body.classList.contains('page-space2');
    const number = second ? '2' : '1';
    const spaceId = second ? 'megaspot-gundae-2' : 'megaspot-gundae';
    const space = window.MEGASPOT_GET_SPACE && window.MEGASPOT_GET_SPACE(spaceId);
    const tour = second ? 'https://megaspot-kondae2-tour.choisijun.chatgpt.site/' : '/spaces/megaspot-gundae/3d/';
    const icon = paths => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+paths+'</svg>';
    const photos = second ? [
      {src:'/assets/redesign/d14.jpg', title:'두 스크린과 원형 테이블', cap:'연회 세팅 예시 · 별도 대여'},
      {src:'/assets/img/events/20261127-table-lighting/photo-08-retouched.webp', title:'기본 사각 테이블과 스크린', cap:'기본 가구'},
      {src:'/assets/img/events/2026-12-18-air-yearend/photo-06.webp', title:'기업 송년회 무대와 좌석 배치', cap:'행사 현장'}
    ] : [
      {src:'/assets/img/views/v01.jpg', title:'창가와 긴 테이블', cap:'메인 홀'},
      {src:'/assets/img/views/v07.jpg', title:'해 질 무렵의 홀', cap:'저녁 조명'},
      {src:'/assets/img/events/2026-12-24-hanatour-mingling-v2/photo-07.webp', title:'도시 이름 팻말과 스크린', cap:'행사 현장'}
    ];
    const seats = find('#facilities .vf-grid > li:nth-child(2) h3 b');
    const facts = [
      ['<circle cx="9" cy="7" r="3.7"/><path d="M2 20v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M16 4a3.5 3.5 0 0 1 0 6.5M18 13a5.5 5.5 0 0 1 4 5v2"/>','최대 인원', (space && space.capacity ? space.capacity.max : second ? 500 : 200)+'명'],
      ['<path d="M5 13V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8M4 13h16v4H4zM6 17v4m12-4v4"/>','기본 테이블·의자', seats ? seats.textContent : second ? '350명분' : '200명분'],
      ['<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M12 17v4M8 21h8"/>','레이저 빔프로젝터', '200인치 '+number+'대'],
      ['<rect x="2.7" y="2.7" width="18.6" height="18.6" rx="4.5"/><path d="M9.5 17V7h3.1a3.1 3.1 0 0 1 0 6.2H10"/>','건물 유료 주차', (space && space.parking ? space.parking.spaces : 120)+'여 대']
    ];
    // 기존 제목과 위치 설명은 접근성 트리에 유지한다.
    const original = document.createElement('span');
    original.className = 'ms-hall-sr';
    while (heading.firstChild) original.appendChild(heading.firstChild);
    heading.append(original);
    heading.insertAdjacentHTML('beforebegin', '<p class="ms-hall-kicker">MEGASPOT &nbsp; / &nbsp; GUNDAE 0'+number+'</p>');
    heading.insertAdjacentHTML('beforeend','<span aria-hidden="true">건대 '+number+'호점</span>');
    heading.insertAdjacentHTML('afterend','<a href="#access" class="ms-hall-place">'+icon('<path d="M20 10c0 5.2-8 12-8 12S4 15.2 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/>')+'건대입구역 2·7호선 <span></span> 한아름건물 2층</a>');
    hero.insertAdjacentHTML('beforeend','<div class="ms-hall-actions"><a class="btn btn-light" href="'+tour+'" target="_blank" rel="noopener">'+icon('<path d="m12 1.7 9.1 5.2v10.2L12 22.3l-9.1-5.2V6.9L12 1.7Zm0 10.4v10.2M2.9 6.9l9.1 5.2 9.1-5.2"/>')+'3D 투어</a><a class="btn btn-primary" href="#estimate">날짜·견적 확인 '+icon('<path d="M4 12h16m-7-7 7 7-7 7"/>')+'</a></div>');

    const grid = document.createElement('div');
    grid.className = 'ms-hall-grid';
    photos.forEach((item, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ms-hall-frame';
      button.innerHTML = '<img alt="'+item.title+'" '+(i ? '' : 'fetchpriority="high"')+'><span>'+item.cap+'</span>';
      const image = button.firstElementChild;
      if (second && i === 0) image.addEventListener('error', () => {
        item.src = '/assets/img/gundae2/r35-navy-aisle.jpg';
        item.title = image.alt = '연회 테이블과 중앙 통로';
        image.src = item.src;
      }, {once:true});
      image.src = item.src;
      button.addEventListener('click', () => {
        const M = window.MEGASPOT;
        if (M && M.openLightbox) M.openLightbox(photos, i);
        else window.location.assign(item.src);
      });
      grid.append(button);
    });
    grid.insertAdjacentHTML('beforeend','<button class="ms-hall-all" type="button">'+icon('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>')+'사진 모아보기</button>');
    grid.lastElementChild.addEventListener('click', () => showAll.click());
    const strip = document.createElement('div');
    strip.className = 'ms-hall-facts';
    facts.forEach(([svg, label, value]) => {
      const fact = document.createElement('div');
      fact.innerHTML = icon(svg)+'<div><span>'+label+'</span><strong></strong></div>';
      fact.querySelector('strong').textContent = value;
      strip.append(fact);
    });
    hero.after(grid, strip);
    hero.closest('.venue-page-hero').classList.add('ms-hall-ready');
    // 기존 섹션과 모든 하위 링크를 유지하고 운영 사진·요약을 나란히 배치한다.
    const overview = document.createElement('div');
    overview.className = 'container ms-hall-overview';
    gallery.before(overview);
    overview.append(gallery, summary);
    gallery.firstElementChild.insertAdjacentHTML('afterbegin','<div class="ms-hall-kicker">THE SPACE</div><h2 class="ms-hall-title">'+(second ? '무대 양쪽으로 펼쳐지는<br>두 개의 대형 화면' : '두 면이 통창으로 열린<br>190평 단독 홀')+'</h2>');
    const offer = find('.univ-band');
    if (offer) booking.after(offer);
    // 사이트의 스크롤 위치 표시 로직과 같은 순서로 각 섹션을 연결한다.
    const links = Array.from(sectionNav.querySelectorAll('a[href^="#"]'));
    for (const [id, label] of [['layout','배치·도면'],['facilities','시설·장비'],['event-gallery','행사 사진']]) {
      if (!find('#'+id) || sectionNav.querySelector('a[href="#'+id+'"]')) continue;
      const a = document.createElement('a');
      a.href = '#'+id;
      a.textContent = label;
      links.push(a);
    }
    Array.from(root.querySelectorAll('section[id]')).forEach(section => {
      const anchor = links.find(a => a.hash === '#'+section.id);
      if (anchor) sectionNav.append(anchor);
    });
    const intro = sectionNav.querySelector('a[href="#intro"]');
    if (intro) intro.textContent = '공간 구성';
  }
  if (document.querySelector('body.ms-live.page-space #main .venue-booking-section')) enhanceHall();
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enhanceHall, {once:true});
})();
