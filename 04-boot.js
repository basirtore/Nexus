'use strict';
/* ============================================================
   04-boot.js · EN SON dosya: uygulamayı başlatır, olayları bağlar
   Sıra: load → migrate → çiz → yükleme dinleyicileri → canlı simge
   Görünüm: varsayılan = Uygulamalar; panelde yan menüden #uyg #acik #davet #durum #bilgi
   Ana sayfada sol üstteki logoya (#topLogo) 3 dokunuş = gizli yönetici girişi (/panel/login)
   ============================================================ */

(function boot(){
  let ready=false;    /* APPS yüklendi mi */
  let taps=[];        /* gizli yönetici girişi: logoya 3 sn içinde 3 dokunuş */

  /* Sürüm ve son push yalnız panelde (Bilgi) görünür; herkese açık sayfada gösterilmez */
  /* Tamamen sessiz: animasyon, ses, titreşim yok; dokunuşun görünür bir izi kalmaz */
  function hidden(){
    const n=Date.now();
    taps=taps.filter(function(x){return n-x<3000});
    taps.push(n);
    if(taps.length>=3){taps=[];location.href='/panel/login'}
  }

  load();
  migrate();
  updNet();
  nxInstSync();

  /* Panel görünümleri: '' = Uygulamalar; diğerleri yan menüden (hash). Eski #yonet = davet */
  const VIEWS=['uyg','acik','davet','durum','bilgi'];

  function route(){
    let v=PANEL?location.hash.slice(1):'';
    if(v==='yonet')v='davet';
    const adm=PANEL&&VIEWS.indexOf(v)>=0;
    const set=function(sel,off){const el=$(sel);if(el)el.classList.toggle('off',off)};
    set('#v-apps',adm);
    set('#v-yonet',!adm);
    closeSheet();
    if(adm&&ready&&window.initAdmin)initAdmin();
    if(window.panelView)panelView(adm?v:'');   /* panel/panel.js: başlık, bölüm, yan menü */
    window.scrollTo(0,0);
  }

  function start(){
    APPS_FAIL=false;
    loadApps().catch(function(){APPS=[];APPS_FAIL=true}).then(function(){
      ready=true;
      renderApps();
      route();
      updNet();
      loadLive(true);
    });
  }

  route();
  start();

  /* Tek dinleyici + data-act ile tüm düğmeler */
  document.addEventListener('click',function(e){
    const t=e.target.closest('[data-act]');
    if(!t)return;
    const act=t.dataset.act;
    if(act==='install'){vib(12);openSheet(t.dataset.id)}
    else if(act==='menu'){
      vib(12);
      const a=APPS.find(function(x){return x.id===t.dataset.id});
      if(a&&a.repo)window.open(a.repo,'_blank','noopener');else openMenu(t.dataset.id);
    }
    else if(act==='menugo'){vib(12);setTimeout(closeSheet,0)}   /* bağlantı açıldıktan sonra menü kapanır */
    else if(act==='go'){vib(12)}   /* bağlantı kendiliğinden açılır */
    else if(act==='nxinst'){nxShow()}
    else if(act==='close'){closeSheet()}
    else if(act==='pl'){setPlat(t.dataset.pl)}
    else if(act==='retry'){start()}
    else if(act==='tap'){hidden(t)}
  });

  window.addEventListener('hashchange',route);

  /* Dil değişti: panel baştan kurulur; ana sayfa ve davet sayfası yeniden istek atmadan çizilir */
  window.addEventListener('nx:lang',function(){
    if(PANEL){setTimeout(function(){location.reload()},160);return}   /* menünün geri girdisi (geri.js) önce temizlensin */
    closeSheet();
    nxHide();
    bindLive();
    if(!ready)return;
    renderApps();
    liveApply(document);
    updNet();
  });

  document.addEventListener('keydown',function(e){
    if(e.key==='Escape')closeSheet();
  });

  window.addEventListener('online',function(){loadLive(true)});
  window.addEventListener('offline',function(){updNet()});
  document.addEventListener('visibilitychange',function(){
    if(!document.hidden)loadLive(false);
  });

})();
