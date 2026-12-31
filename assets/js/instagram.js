/* 인스타그램 게시물 — 크게 보기, 골라 보기, 관리자가 공개한 새 게시물 붙이기 (2026-12-31)
   스크립트가 없으면 카드는 인스타그램 게시물로 바로 열립니다. */
(function(){
  'use strict';
  var root=document.querySelector('[data-ig-root]'); if(!root) return;
  var items={}, dlg, opener, onHub=root.dataset.igLive==='all', cat='';
  try{ JSON.parse(root.querySelector('[data-ig-data]').textContent).forEach(function(x){ items[x.code]=x; }); }catch(e){ return; }
  var icon={ x:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg>', l:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>', r:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>' };
  function el(tag,cls,text){ var n=document.createElement(tag); if(cls) n.className=cls; if(text!=null) n.textContent=text; return n; }
  function link(cls,text,href,out){ var a=el('a',cls,text); a.href=href; if(out){ a.target='_blank'; a.rel='noopener'; } return a; }
  function setHash(h){ if(onHub) try{ history.replaceState(null,'',h?'#'+h:location.pathname+location.search); }catch(e){} }

  // ---------- 크게 보기 ----------
  function close(){ if(dlg&&dlg.open) dlg.close(); }
  function build(){
    dlg=el('dialog','ig-dialog'); document.body.appendChild(dlg);
    dlg.addEventListener('click',function(e){ if(e.target===dlg||e.target.closest('.ig-close')) close(); });
    dlg.addEventListener('close',function(){ dlg.replaceChildren(); document.documentElement.classList.remove('ig-lock'); setHash(cat); if(opener) opener.focus({preventScroll:true}); });
    dlg.addEventListener('keydown',function(e){ var d=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0, b=d&&e.target.tagName!=='VIDEO'&&dlg.querySelector('.ig-nav[data-dir="'+d+'"]'); if(b&&!b.hidden) b.click(); });
  }
  function video(src,poster,href){
    var v=el('video'); v.src=src; v.poster=poster; v.controls=true; v.playsInline=true; v.preload='metadata';
    v.addEventListener('error',function(){ var a=link('ig-more','영상을 인스타그램에서 보기',href,true); a.style.background='#fff'; v.replaceWith(a); });
    return v;
  }
  function open(x,from){
    if(!window.HTMLDialogElement) return false;
    if(!dlg) build(); opener=from||null;
    var stage=el('div','ig-stage'), info=el('div','ig-info'), acts=el('div','ig-acts'), h=el('h2','',x.title), c=el('button','ig-close');
    c.type='button'; c.setAttribute('aria-label','닫기'); c.innerHTML=icon.x; h.id='ig-dialog-title'; dlg.setAttribute('aria-labelledby',h.id);
    dlg.classList.toggle('is-reel',x.kind==='reel');
    var v=null;
    if(x.kind==='reel'){ v=video(x.video,x.cover,x.link); stage.appendChild(v); }
    else{
      var box=el('div','ig-slides'), n=x.slides.length, i=0;
      x.slides.forEach(function(s,k){ if(s.video){ box.appendChild(video(s.video,s.src,x.link)); return; } var m=el('img'); m.src=s.src; m.alt=s.alt||x.title; if(k>1) m.loading='lazy'; box.appendChild(m); });
      stage.appendChild(box);
      if(n>1){
        var count=el('span','ig-count'), nav=[-1,1].map(function(d){ var b=el('button','ig-nav'); b.type='button'; b.dataset.dir=d; b.innerHTML=d<0?icon.l:icon.r; b.setAttribute('aria-label',d<0?'이전 사진':'다음 사진');
          b.addEventListener('click',function(){ box.scrollTo({left:box.clientWidth*(i+d),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}); }); return b; });
        var draw=function(){ i=Math.max(0,Math.min(n-1,Math.round(box.scrollLeft/(box.clientWidth||1)))); count.textContent=(i+1)+' / '+n; nav[0].hidden=i===0; nav[1].hidden=i===n-1; };
        box.addEventListener('scroll',draw,{passive:true}); count.textContent='1 / '+n; nav[0].hidden=true; stage.append(count,nav[0],nav[1]);
      }
    }
    info.append(el('span','ig-tag',x.tag),h); if(x.text) info.appendChild(el('p','',x.text)); if(x.note) info.appendChild(el('p','ig-note',x.note));
    var main=link('is-main',x.cta.label,x.cta.href); main.addEventListener('click',close); acts.append(main,link('is-sub','인스타그램에서 보기',x.link,true)); info.appendChild(acts);
    dlg.replaceChildren(stage,info,c); document.documentElement.classList.add('ig-lock'); dlg.showModal(); setHash(x.code);
    if(v&&from) { var p=v.play(); if(p&&p.catch) p.catch(function(){}); }
    return true;
  }
  root.addEventListener('click',function(e){
    var a=e.target.closest('[data-ig]'); if(!a||e.metaKey||e.ctrlKey||e.shiftKey) return;
    var x=items[a.dataset.ig]; if(x&&open(x,a)) e.preventDefault();
  });

  // ---------- 골라 보기 (/instagram/#hall1) ----------
  function filter(c){
    cat=c;
    root.querySelectorAll('[data-ig-cat]').forEach(function(b){ b.setAttribute('aria-pressed',String(b.dataset.igCat===c)); });
    root.querySelectorAll('[data-ig-sec]').forEach(function(s){ var n=0; s.querySelectorAll('[data-ig]').forEach(function(a){ var on=!c||a.dataset.cats.split(' ').indexOf(c)>=0; a.hidden=!on; if(on) n++; }); s.hidden=!n; });
  }
  if(onHub) root.querySelectorAll('[data-ig-cat]').forEach(function(b){ b.addEventListener('click',function(){ filter(b.dataset.igCat); setHash(cat); b.scrollIntoView({block:'nearest',inline:'center'}); }); });
  function fromHash(){ var h=decodeURIComponent(location.hash.slice(1)); if(!onHub||!h) return; if(root.querySelector('[data-ig-cat="'+CSS.escape(h)+'"]')) filter(h); else if(items[h]&&!(dlg&&dlg.open)) open(items[h]); }
  fromHash(); window.addEventListener('hashchange',fromHash);

  // ---------- 관리자가 공개한 새 게시물 ----------
  function card(x){
    var a=link('ig-card is-'+x.kind,null,x.link,true), ph=el('span','ig-ph'), m=el('img'); a.dataset.ig=x.code; a.dataset.cats=x.cats.join(' ');
    m.src=x.cover; m.alt=''; m.loading='lazy'; m.decoding='async'; ph.appendChild(m);
    if(x.kind==='reel') { var b=el('span','ig-badge'); b.innerHTML='<svg viewBox="0 0 10 12" aria-hidden="true"><path d="M0 0l10 6-10 6z"/></svg>'; b.appendChild(document.createTextNode(x.len||'릴스')); ph.appendChild(b); }
    else if(x.slides.length>1) ph.appendChild(el('span','ig-badge','사진 '+x.slides.length+'장'));
    a.append(ph,el('h3','',x.title),el('span','ig-tag',x.tag)); return a;
  }
  function live(){
    fetch('/api/instagram').then(function(r){ return r.ok?r.json():null; }).then(function(d){
      if(!d||!d.items) return;
      var home=root.dataset.igLive==='home';
      d.items.filter(function(x){ return !items[x.code]&&(!home||(x.home&&x.kind==='reel')); }).reverse().forEach(function(x){
        var box=root.querySelector('[data-ig-list="'+x.kind+'"]'); if(!box) return;
        items[x.code]=x; box.prepend(card(x)); x.cats.forEach(function(c){ var b=root.querySelector('[data-ig-cat="'+c+'"]'); if(b) b.hidden=false; }); if(home&&box.children.length>4) box.lastElementChild.remove();
      });
      if(onHub){ filter(cat); fromHash(); }
    }).catch(function(){});
  }
  if(root.dataset.igLive){
    if(onHub||!('IntersectionObserver' in window)) live();
    else{ var io=new IntersectionObserver(function(es){ if(es.some(function(e){ return e.isIntersecting; })){ io.disconnect(); live(); } },{rootMargin:'600px'}); io.observe(root); }
  }
})();
