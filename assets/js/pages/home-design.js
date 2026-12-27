/* Customer gallery and event filters. No changes to the reservation form. */
(function () {
  const hero = document.querySelector('.ms-hero');
  if (!hero) return;
  const slides = Array.from(hero.querySelectorAll('.hero-pics img'));
  const album = slides.map(img => ({src:img.dataset.src || img.src, title:img.alt, cap:img.dataset.label}));
  let index=0, start;
  function show(n) {
    index = (n + slides.length) % slides.length;
    const chosen = slides[index];
    if (!chosen.hasAttribute('src')) chosen.src=album[index].src;
    slides.forEach((img,i) => {
      img.classList.toggle('current',i===index);
      img.setAttribute('aria-hidden',String(i!==index));
    });
    hero.querySelector('#current').textContent=String(index+1).padStart(2,'0');
    hero.querySelector('#prog').style.transform='scaleX('+(index+1)+')';
    hero.querySelector('#heroLabel span').textContent=chosen.dataset.label;
  }
  hero.querySelector('[data-act="prev"]').onclick=()=>show(index-1);
  hero.querySelector('[data-act="next"]').onclick=()=>show(index+1);
  hero.querySelector('#heroLabel').onclick=()=>{
    if(window.MEGASPOT && window.MEGASPOT.openLightbox) window.MEGASPOT.openLightbox(album,index);
    else location.href=album[index].src;
  };
  hero.addEventListener('touchstart',e=>{start=e.touches.length===1?e.touches[0]:null;},{passive:true});
  hero.addEventListener('touchend',e=>{
    if(!start || !e.changedTouches.length) return;
    const dx=e.changedTouches[0].clientX-start.clientX, dy=e.changedTouches[0].clientY-start.clientY;
    start=null;
    if(Math.abs(dx)>50 && Math.abs(dx)>Math.abs(dy)*1.5) show(index+(dx<0?1:-1));
  },{passive:true});
  const buttons=document.querySelectorAll('.ms-archive button[data-hall]');
  buttons.forEach(btn=>btn.addEventListener('click',()=>{
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(btn===b)));
    document.querySelectorAll('.ms-stories a').forEach(story=>{
      story.hidden=btn.dataset.hall!=='0' && story.dataset.hall!==btn.dataset.hall;
    });
  }));
}());
