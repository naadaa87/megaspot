/* Keep focused fields and scrollable dialogs inside the visible mobile viewport. */
(function(){
  'use strict';
  function init(){
    if(document.body.classList.contains('page-admin'))return;
    var root=document.documentElement,vv=window.visualViewport,queued=false,reveal=false,open=false;
    function field(){var e=document.activeElement;return e&&(e.isContentEditable||e.matches('textarea,input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]):not([type=button]):not([type=submit]):not([type=reset])'))?e:null;}
    function set(name,value){if(root.style.getPropertyValue(name)!==value)root.style.setProperty(name,value);}
    function bringIntoView(e,top,bottom){
      var r=e.getBoundingClientRect();
      if(!e.closest('[aria-modal="true"],dialog[open]'))document.querySelectorAll('.site-header,.subnav').forEach(function(bar){
        var s=getComputedStyle(bar),b=bar.getBoundingClientRect();
        if(/fixed|sticky/.test(s.position)&&b.top<=top&&b.bottom>top)top=b.bottom+12;
      });
      if(e.closest('[data-price="estimator"]')){
        var summary=document.querySelector('.est-mini:not([hidden])');
        if(summary&&getComputedStyle(summary).visibility==='visible')bottom=Math.min(bottom,summary.getBoundingClientRect().top-12);
      }
      var delta=r.top<top?r.top-top:r.bottom>bottom?Math.min(r.top-top,r.bottom-bottom):0;
      if(Math.abs(delta)<1)return;
      // Consume scrolling in the dialog first, then in the document.
      for(var p=e.parentElement;p&&p!==document.body;p=p.parentElement){
        if(/auto|scroll/.test(getComputedStyle(p).overflowY)&&p.scrollHeight>p.clientHeight){
          var before=p.scrollTop;p.scrollBy({top:delta,behavior:'instant'});delta-=p.scrollTop-before;
          if(Math.abs(delta)<1)return;
        }
      }
      window.scrollBy({top:delta,behavior:'instant'});
    }
    function update(){
      queued=false;
      var mobile=matchMedia('(max-width:999px), (pointer:coarse) and (max-height:600px)').matches,scaled=vv&&Math.abs(vv.scale-1)>.05;
      var height=mobile&&!scaled&&vv?vv.height:innerHeight,top=mobile&&!scaled&&vv?vv.offsetTop:0;
      var inset=mobile&&!scaled?Math.max(0,document.documentElement.clientHeight-height):0,e=field();
      open=mobile&&!scaled&&inset>Math.min(120,document.documentElement.clientHeight*.25)&&!!(e||open);
      set('--mobile-visible-height',height+'px');set('--mobile-visible-top',top+'px');set('--mobile-keyboard-inset',open?Math.ceil(inset)+'px':'0px');
      root.classList.toggle('mobile-keyboard-open',open);
      root.classList.toggle('mobile-input-active',mobile&&!!e);
      root.classList.toggle('mobile-viewport-short',mobile&&!scaled&&height<280);
      if(reveal&&mobile&&!scaled&&e){requestAnimationFrame(function(){if(document.activeElement===e)bringIntoView(e,top+12,top+height-16);});}
      reveal=false;
    }
    function schedule(show){reveal=reveal||show===true;if(!queued){queued=true;requestAnimationFrame(update);}}
    document.addEventListener('focusin',function(){schedule(true);});
    document.addEventListener('focusout',function(){schedule(false);});
    // WebKit's native date input may dispatch focus without dispatching focusin.
    document.addEventListener('focus',function(e){if(e.target.type==='date')schedule(true);},true);
    document.addEventListener('blur',function(e){if(e.target.type==='date')schedule(false);},true);
    window.addEventListener('resize',function(){schedule(true);});
    if(vv){vv.addEventListener('resize',function(){schedule(true);});vv.addEventListener('scroll',function(){schedule(false);});}
    schedule(false);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
