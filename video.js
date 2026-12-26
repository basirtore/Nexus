'use strict';
/* video.js · tanıtım ve nasıl kullanılır videosu oynatıcısı (9:16). data-act="video" data-src data-name olan her düğme açar. */
(function(){
  let el=null;
  function close(){
    if(!el)return;
    const v=el.querySelector('video');
    v.pause();v.removeAttribute('src');v.load();   /* indirme de dursun */
    el.remove();el=null;
    document.documentElement.classList.remove('lock');
  }
  function open(src,name,howto){
    close();
    el=document.createElement('div');
    el.id='vp';el.className='vp open';
    el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');
    el.setAttribute('aria-label',T(howto?'{name} nasıl kullanılır videosu':'{name} tanıtım videosu',{name:name}));
    el.innerHTML='<div class="vp-bg"></div><div class="vp-box"><button class="ib vp-x" type="button" aria-label="'+esc(T('Kapat'))+'">'+svg('<path d="M6 6l12 12M18 6L6 18"/>',22)+'</button><video controls playsinline preload="metadata"></video></div>';
    el.querySelector('.vp-bg').onclick=el.querySelector('.vp-x').onclick=close;
    const v=el.querySelector('video');
    v.onerror=function(){if(v.getAttribute('src'))toast(T('Video açılamadı'),'err')};
    v.src=src;
    document.body.appendChild(el);
    document.documentElement.classList.add('lock');
    el.querySelector('.vp-x').focus();
    const p=v.play();if(p)p.catch(function(){});   /* otomatik başlamazsa kontrolden oynatılır */
  }
  document.addEventListener('click',function(e){
    const t=e.target.closest('[data-act="video"]');
    if(!t)return;
    if(t.closest('#sheet')&&window.closeSheet)closeSheet();   /* "Aç" menüsünden açılınca menü kapanır */
    open(t.dataset.src,t.dataset.name,t.hasAttribute('data-howto'));
  });
  document.addEventListener('keydown',function(e){if(e.key==='Escape')close()});
  window.addEventListener('hashchange',close);
})();
