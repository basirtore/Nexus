'use strict';
/* panel/panel.js · yan menü + Uygulamalar (Cloudflare Worker listesi, düzenleme) + Herkese açık (kaydet/geri al) + davet linkleri + durum + bilgi (yalnız panelde, sw önbelleğinde yok) */
(function(){
  const box=document.getElementById('adm');
  if(!box)return;
  function api(m,p,b){
    return fetch('/api/'+p,{method:m,headers:b?{'content-type':'application/json'}:{},body:b?JSON.stringify(b):undefined,cache:'no-store'})
    .then(function(r){if(r.status===401){location.href='/panel/login';throw 0}return r.json().catch(function(){throw new Error(T('sunucu {n}',{n:r.status}))})});
  }
  /* Süre biçimleri: fmtM tam ("1 gün 3 sa"), fmtS kısa kalan süre (en çok iki birim) */
  function fmtM(m){
    if(!m)return T('Süresiz');
    const d=Math.floor(m/1440),h=Math.floor(m%1440/60),n=m%60,p=[];
    if(d)p.push(T('{n} gün',{n:d}));
    if(h)p.push(T('{n} sa',{n:h}));
    if(n)p.push(T('{n} dk',{n:n}));
    return p.join(' ');
  }
  function fmtS(m){
    if(m>=1440){const d=Math.floor(m/1440),h=Math.floor(m%1440/60);return T('{n} gün',{n:d})+(h?' '+T('{n} sa',{n:h}):'')}
    if(m>=60){const h=Math.floor(m/60),n=m%60;return T('{n} sa',{n:h})+(n?' '+T('{n} dk',{n:n}):'')}
    return T('{n} dk',{n:Math.max(m,1)});
  }
  /* Evet / Hayır onay penceresi (tarayıcının kendi confirm() kutusu yerine).
     ask({t:başlık, d:açıklama, bad:1=kırmızı Evet}) → Promise<boolean>; Hayır, dışa dokunma ve Escape = false */
  let cfRes=null,cfSt=null;
  function cfEl(){
    let el=$('#cf');
    if(el)return el;
    el=document.createElement('div');
    el.id='cf';
    el.className='cf';
    el.setAttribute('role','alertdialog');
    el.setAttribute('aria-modal','true');
    el.setAttribute('aria-labelledby','cfT');
    el.setAttribute('aria-describedby','cfD');
    el.setAttribute('aria-hidden','true');
    el.innerHTML='<div class="cf-bg" data-cf="0"></div><div class="cf-p"><span class="cf-ic">'+svg(IC_HELP,26)+'</span>'
      +'<h3 id="cfT" class="cf-t"></h3><p id="cfD" class="cf-d"></p>'
      +'<div class="cf-ac"><button class="btn btn-sec cf-b" type="button" data-cf="0">'+T('Hayır')+'</button>'
      +'<button class="btn btn-pri cf-b cf-yes" type="button" data-cf="1">'+T('Evet')+'</button></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click',function(e){
      const t=e.target.closest('[data-cf]');
      if(t)cfClose(t.dataset.cf==='1');
    });
    window.addEventListener('keydown',function(e){
      if(!cfRes)return;
      if(e.key==='Escape'){e.stopPropagation();e.preventDefault();cfClose(false)}
      else if(e.key==='Tab'){
        const b=$$('.cf-b',el),i=b.indexOf(document.activeElement);
        e.preventDefault();
        b[(i+(e.shiftKey?-1:1)+b.length)%b.length].focus();
      }
    },true);
    return el;
  }
  function ask(o){
    return new Promise(function(res){
      const el=cfEl();
      if(cfRes)cfClose(false);
      $('#cfT').textContent=o.t||T('Emin misin?');
      $('#cfD').textContent=o.d||'';
      el.classList.toggle('bad',!!o.bad);
      /* arkadaki ekranlar (ana sayfa, açık pencere) etkisiz; kapanınca eski durum geri gelir */
      const app=$('#app'),sh=$('#sheet');
      cfSt={app:app&&app.inert,sh:sh&&sh.inert,lock:document.documentElement.classList.contains('lock'),from:document.activeElement};
      if(app)app.inert=true;
      if(sh)sh.inert=true;
      document.documentElement.classList.add('lock');
      cfRes=res;
      el.setAttribute('aria-hidden','false');
      void el.offsetWidth;
      el.classList.add('open');
      vib(12);
      $('.cf-b',el).focus({preventScroll:true});   /* odak güvenli seçenekte: Hayır */
    });
  }
  function cfClose(v){
    const el=$('#cf');
    if(!el||!cfRes)return;
    const r=cfRes;
    cfRes=null;
    el.classList.remove('open');
    el.setAttribute('aria-hidden','true');
    const app=$('#app'),sh=$('#sheet');
    if(cfSt){
      if(app)app.inert=!!cfSt.app;
      if(sh)sh.inert=!!cfSt.sh;
      if(!cfSt.lock)document.documentElement.classList.remove('lock');
      if(cfSt.from&&cfSt.from.focus){try{cfSt.from.focus({preventScroll:true})}catch(x){}}
    }
    cfSt=null;
    r(v);
  }
  /* Alttan açılan pencere (Yükle ve Ayarlar ile aynı kabuk): html + açılınca çalışacak kurulum */
  function popSheet(html,mount){
    const sb=$('#sheetBody');
    if(!sb)return;
    sb.innerHTML='<div class="pp-root">'+html+'</div>';   /* dinleyiciler bu kökte kalır, #sheetBody'de birikmez */
    sheetShow();
    if(mount)mount(sb.firstElementChild);
  }
  function ppHead(t,sub){
    return '<div class="sh-hd"><div class="sh-tt"><h2 id="shTitle" class="sh-title">'+t+'</h2><p class="sh-sub">'+sub+'</p></div>'
      +'<button class="ib" type="button" data-act="close" aria-label="'+T('Kapat')+'">'+svg(IC_CLOSE,22)+'</button></div>';
  }
  function name(id){const a=APPS.find(function(x){return x.id===id});return a?a.name:id}
  function hd(ic,t){
    return '<div class="sec-hd"><span class="sec-ic">'+svg(ic,16)+'</span><h2 class="sec-t">'+t+'</h2></div>';
  }
  /* ---------- Uygulamalar: Cloudflare Worker listesi + düzenleme ---------- */
  let wk=[],wkOrig=[],wkSnap={},wkLoaded=false,wkBar=null,wkSaving=false;
  /* Kategoriler: wkSecs = ekrandaki taslak; uygulamalarla birlikte Kaydet'te gönderilir */
  const SECMAX=20;
  let wkSecs=[],wkSecSnap='[]';
  const secRaw=function(l){return l.map(function(s){return {id:s.id,title:s.title,en:s.en||'',ic:s.ic||'grid'}})};
  const secChanged=function(){return JSON.stringify(wkSecs)!==wkSecSnap};
  const secOf=function(id){return wkSecs.filter(function(s){return s.id===id})[0]||wkSecs[0]};
  const secSvg=function(s,n){return svg(SEC_ICS[s.ic]||SEC_ICS.grid,n)};
  const IC_EDIT='<path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>';
  function barFlag(){document.documentElement.classList.toggle('has-bar',$$('.savebar.show').length>0)}
  const pick=function(it){return {w:it.w,show:!!it.show,name:it.name||'',desc:it.desc||'',sec:it.sec||'',badge:it.badge||''}};
  const clone=function(o){return JSON.parse(JSON.stringify(o))};
  function hue(t){let h=0;for(let i=0;i<t.length;i++)h=(h*31+t.charCodeAt(i))%360;return h}
  /* Worker simgeleri: uygulamanın kendi sitesinden denenir (ana ekrandaki gibi, en az 64x64 ise kullanılır); olmazsa harf kutusu kalır */
  const wkIc={};
  function wkIcons(){
    wk.forEach(function(it){
      if(!it.url||wkIc[it.w]!==undefined)return;
      wkIc[it.w]=null;
      const p=new Image(),src=it.url+(it.icon||'icons/icon-192.png');
      p.onload=function(){
        if(p.naturalWidth<64||p.naturalHeight<64)return;
        wkIc[it.w]=p.src;
        const av=$('.wk-card[data-w="'+it.w+'"] .wk-av',box);
        if(av){av.classList.add('has-img');av.innerHTML='<img src="'+esc(p.src)+'" alt="" width="46" height="46">'}
      };
      p.src=src+(src.indexOf('?')>=0?'&':'?')+'h='+liveBust();
    });
  }
  /* i verilirse kart sırayla belirir (ilk çizim); verilmezse sessizce yenilenir */
  function wkRow(it,i){
    const w=esc(it.w),nm=it.name||it.w;
    const s=secOf(it.sec),sec=s?secTitle(s):'';
    const chips=(it.isNew?'<i class="badge badge-new">'+T('Yeni')+'</i>':'')+(it.self?'<i class="badge">'+T('Bu Nexus')+'</i>':'')
      +(it.miss?'<i class="badge badge-priv">'+T('Cloudflare\'de yok')+'</i>':'')+(it.badge?'<i class="badge">'+esc(T(it.badge))+'</i>':'');
    return '<div class="wk-card'+(it.show?'':' dim')+(i!=null?' rise':'')+'" data-w="'+w+'"'+(i!=null?' style="animation-delay:'+Math.min(i,10)*35+'ms"':'')+'>'
    +'<span class="wk-av'+(wkIc[it.w]?' has-img':'')+'" style="--h:'+hue(it.w)+'">'
    +(wkIc[it.w]?'<img src="'+esc(wkIc[it.w])+'" alt="" width="46" height="46">':esc(nm.charAt(0).toUpperCase()))+'</span>'
    +'<div class="wk-bd"><div class="wk-nm">'+esc(nm)+chips+'</div>'
    +'<div class="wk-sub">'+w+' · '+esc(sec)+'</div>'
    +(it.desc?'<div class="wk-ds">'+esc(T(it.desc))+'</div>':'')+'</div>'
    +'<button class="ib wk-ed" type="button" data-wk-edit="'+w+'" aria-label="'+T('{w} düzenle',{w:w})+'">'+svg(IC_EDIT,20)+'</button>'
    +'<input class="sw" type="checkbox" data-f="show"'+(it.show?' checked':'')+' aria-label="'+T('{w} Nexus\'ta görünsün',{w:w})+'">'
    +vidRow(it)
    +'</div>';
  }
  function wkCollect(){return wk.map(pick)}
  function wkChanged(){return wkCollect().filter(function(x){return JSON.stringify(x)!==wkSnap[x.w]})}
  function wkDirty(){return wkChanged().length+(secChanged()?1:0)}
  function secRender(){
    const el=$('#wkSecs');
    if(!el)return;
    el.innerHTML=wkSecs.map(function(s){
      const n=wk.filter(function(x){return x.sec===s.id}).length;
      return '<button class="pp-chip ct-chip" type="button" data-sec-edit="'+esc(s.id)+'">'+secSvg(s,18)+'<span>'+esc(secTitle(s))+'</span><b>'+n+'</b></button>';
    }).join('')+(wkSecs.length&&wkSecs.length<SECMAX?'<button class="pp-chip ct-chip ct-add" type="button" data-sec-edit="">+ '+T('Yeni kategori')+'</button>':'');
  }
  /* Kategori penceresi: id boşsa yeni. done(id) verilirse pencere kapanmak yerine ona döner */
  function secEdit(id,done){
    const old=wkSecs.filter(function(s){return s.id===id})[0];
    if(!old&&wkSecs.length>=SECMAX){toast(T('En çok {n} kategori eklenebilir',{n:SECMAX}),'err');return}
    let ic=old?old.ic:'grid';
    const ics=Object.keys(SEC_ICS).map(function(k){return '<button class="ct-ic" type="button" data-ct-ic="'+k+'" aria-label="'+k+'" aria-pressed="'+(k===ic)+'">'+svg(SEC_ICS[k],22)+'</button>'}).join('');
    popSheet(ppHead(T(old?'Kategoriyi düzenle':'Yeni kategori'),T('Değişiklik Kaydet\'e basınca uygulanır.'))
      +'<div class="pp-form">'
      +'<label class="inv-lb">'+T('Ad')+'<input class="inv-in" id="ctN" type="text" maxlength="24" value="'+esc(old?old.title:'')+'"></label>'
      +'<label class="inv-lb">'+T('İngilizce adı (isteğe bağlı)')+'<input class="inv-in" id="ctE" type="text" maxlength="24" value="'+esc(old?old.en:'')+'"></label>'
      +'<div class="inv-lb">'+T('Simge')+'<div class="ct-ics" role="group" aria-label="'+T('Simge')+'">'+ics+'</div></div>'
      +'</div>'
      +(old&&wkSecs.length>1?'<button class="btn btn-sec lk-del wk-rm" type="button" id="ctDel">'+T('Kategoriyi sil')+'</button>':'')
      +'<div class="sh-ac"><button class="btn btn-pri sh-go" type="button" id="ctOk">'+T('Tamam')+'</button></div>',
    function(b){
      $('.ct-ics',b).addEventListener('click',function(e){
        const t=e.target.closest('[data-ct-ic]');
        if(!t)return;
        ic=t.dataset.ctIc;
        $$('.ct-ic',b).forEach(function(x){x.setAttribute('aria-pressed',x===t?'true':'false')});
      });
      $('#ctOk',b).addEventListener('click',function(){
        const title=$('#ctN',b).value.trim(),en=$('#ctE',b).value.trim();
        if(!title){toast(T('Ad boş olamaz'),'err');$('#ctN',b).focus();return}
        const low=function(t){return t.toLocaleLowerCase('tr')};
        if(wkSecs.some(function(s){return s!==old&&(low(s.title)===low(title)||low(secTitle(s))===low(title))})){toast(T('Bu ad zaten var'),'err');return}
        let nid=id;
        if(old){old.title=title;old.en=en;old.ic=ic}
        else{
          nid='c'+Date.now().toString(36);
          const at=wkSecs.map(function(s){return s.id}).indexOf('arch');   /* yeni kategori Arşiv'in üstüne girer */
          wkSecs.splice(at<0?wkSecs.length:at,0,{id:nid,title:title,en:en,ic:ic});
        }
        if(done)done(nid);else closeSheet();
        wkRender();
        vib(12);
      });
      const rm=$('#ctDel',b);
      if(rm)rm.addEventListener('click',function(){
        const to=wkSecs.filter(function(s){return s.id!==id})[0];
        ask({t:T('Kategori silinsin mi?'),d:T('"{name}" silinir. İçindeki uygulamalar "{to}" kategorisine taşınır.',{name:secTitle(old),to:secTitle(to)}),bad:1}).then(function(y){
          if(!y)return;
          wkSecs=wkSecs.filter(function(s){return s.id!==id});
          wk.forEach(function(x){if(x.sec===id)x.sec=to.id});
          closeSheet();
          wkRender();
        });
      });
    });
  }
  function wkSum(){
    const e=$('#wkSum');
    if(!e)return;
    const v=wk.filter(function(x){return x.show}).length;
    e.innerHTML='<div class="wk-big">'+v+' <span>/ '+wk.length+'</span></div><div class="wk-small">'+T('Worker Nexus\'ta görünüyor')+'</div>';
  }
  function wkSync(){
    if(!wkBar)return;
    const ch=wkChanged();
    $$('.wk-card',box).forEach(function(r){r.classList.toggle('chg',ch.some(function(x){return x.w===r.dataset.w}))});
    const total=wkDirty();
    const show=cur==='uyg'&&total>0;
    wkBar.classList.toggle('show',show);
    wkBar.inert=!show;
    barFlag();
    if(total)$('#wkTx').innerHTML=T('{n} değişiklik',{n:total})+'<small>'+T('Henüz kaydedilmedi')+'</small>';
    wkSum();
    secRender();
  }
  function wkRender(){
    const el=$('#wkList');
    if(!el)return;
    el.innerHTML=wk.length?wk.map(function(x){return wkRow(x)}).join(''):'<p class="inf-note">'+T('Worker bulunamadı.')+'</p>';
    wkSnap={};
    wkOrig.forEach(function(x){wkSnap[x.w]=JSON.stringify(pick(x))});
    wkSync();
    wkIcons();
  }
  function wkRow1(w){
    const it=wk.find(function(x){return x.w===w}),el=$('.wk-card[data-w="'+w+'"]',box);
    if(it&&el){el.outerHTML=wkRow(it);wkSync()}
  }
  function wkLoad(force){
    const el=$('#wkList');
    if(!el||(wkLoaded&&!force))return;
    wkLoaded=true;
    el.innerHTML='<p class="inf-note">'+T('Yükleniyor…')+'</p>';
    api('GET','workers').then(function(j){
      wk=j.items||[];
      wkOrig=clone(wk);
      wkSecs=secRaw(j.secs&&j.secs.length?j.secs:SECDEF);
      wkSecSnap=JSON.stringify(wkSecs);
      const n=wk.filter(function(x){return x.isNew}).length;
      $('#wkMsg').innerHTML=(j.err?'<p class="wk-err">'+T('Cloudflare\'e ulaşılamadı: {e}',{e:esc(Ts(j.err))})+'<br>'+T('Son bilinen liste gösteriliyor.')+'</p>':'')
        +(n?'<p class="sec-note">'+T('{n} yeni Worker var.',{n:n})+'</p>':'');
      wkRender();
      vidLoad(ask,function(){return wk});
    }).catch(function(e){
      wkLoaded=false;
      el.innerHTML='<p class="wk-err">'+T('Liste alınamadı')+(e&&e.message?': '+esc(e.message):'')+'. '+T('Bağlantını kontrol et.')+'</p>';
    });
  }
  function wkSave(){
    if(wkSaving)return;
    if(vidBusy()){toast(T('Video yükleniyor, bitince kaydet'),'err');return}
    const btn=$('[data-wk=save]',wkBar);
    wkSaving=true;
    btn.disabled=true;
    btn.textContent=T('Kaydediliyor…');
    api('POST','apps',{secs:wkSecs,items:wkCollect(),seen:wk.map(function(x){return x.w})}).then(function(j){
      if(!j.ok){toast(Ts(j.e||'Kaydedilemedi'),'err');return}
      try{sessionStorage.setItem('nx.msg','1')}catch(e){}
      location.reload();   /* APPS ve diğer görünümler yeni listeyle yeniden kurulur */
    }).catch(function(){toast(T('Kaydedilemedi'),'err',T('Bağlantını kontrol et'))})
      .then(function(){wkSaving=false;btn.disabled=false;btn.textContent=T('Kaydet')});
  }
  /* Düzenleme penceresi: ad, açıklama, kategori (çipler + yeni kategori), rozet.
     d = yeni kategori penceresinden dönerken korunan taslak */
  function wkEdit(w,d){
    const it=wk.find(function(x){return x.w===w});
    if(!it)return;
    d=d||{name:it.name,desc:it.desc,badge:it.badge,sec:it.sec};
    let sec=(secOf(d.sec)||{}).id;
    const segs=wkSecs.map(function(s){return '<button class="pp-chip ct-chip" type="button" data-sec="'+esc(s.id)+'" aria-pressed="'+(sec===s.id)+'">'+secSvg(s,18)+'<span>'+esc(secTitle(s))+'</span></button>'}).join('')
      +(wkSecs.length<SECMAX?'<button class="pp-chip ct-chip ct-add" type="button" id="edNew">+ '+T('Yeni kategori')+'</button>':'');
    popSheet(ppHead(esc(it.name||it.w),esc(it.w))
      +'<div class="pp-form">'
      +'<label class="inv-lb">'+T('Ad')+'<input class="inv-in" id="edN" type="text" maxlength="40" placeholder="'+esc(it.w)+'" value="'+esc(d.name)+'"></label>'
      +'<label class="inv-lb">'+T('Açıklama')+'<input class="inv-in" id="edD" type="text" maxlength="140" value="'+esc(d.desc)+'"></label>'
      +'<div class="inv-lb">'+T('Kategori')+'<div class="pp-chips" id="edS" role="group" aria-label="'+T('Kategori')+'">'+segs+'</div></div>'
      +'<label class="inv-lb">'+T('Rozet')+'<input class="inv-in" id="edB" type="text" maxlength="16" value="'+esc(d.badge)+'"></label>'
      +'</div>'
      +(it.miss?'<p class="sh-note">'+T('Bu Worker Cloudflare\'de bulunamadı (silinmiş olabilir). Nexus\'taki kaydını silebilirsin.')+'</p>'
        +'<button class="btn btn-sec lk-del wk-rm" type="button" id="edDel">'+T('Listeden sil')+'</button>':'')
      +'<div class="sh-ac"><button class="btn btn-pri sh-go" type="button" id="edOk">'+T('Tamam')+'</button></div>',
    function(b){
      const rm=$('#edDel',b);
      if(rm)rm.addEventListener('click',function(){
        ask({t:T('Listeden silinsin mi?'),d:T('"{name}" Nexus listesinden silinir.',{name:it.name||w})+(wkDirty()?' '+T('Kaydedilmemiş diğer değişiklikler de gider.'):''),bad:1}).then(function(y){
          if(!y)return;
          rm.disabled=true;
          api('POST','apps',{items:[],del:[w]}).then(function(j){
            if(!j.ok){toast(Ts(j.e||'Silinemedi'),'err');rm.disabled=false;return}
            if(!j.deleted){toast(T('Silinmedi'),'err',T('Worker Cloudflare\'de hâlâ görünüyor'));rm.disabled=false;return}
            try{sessionStorage.setItem('nx.msg','1')}catch(e){}
            location.reload();
          }).catch(function(){toast(T('Silinemedi'),'err',T('Bağlantını kontrol et'));rm.disabled=false});
        });
      });
      $('#edS',b).addEventListener('click',function(e){
        const t=e.target.closest('[data-sec]');
        if(!t)return;
        sec=t.dataset.sec;
        $$('#edS [data-sec]',b).forEach(function(x){x.setAttribute('aria-pressed',x===t?'true':'false')});
      });
      const nw=$('#edNew',b);
      if(nw)nw.addEventListener('click',function(){
        const keep={name:$('#edN',b).value,desc:$('#edD',b).value,badge:$('#edB',b).value,sec:sec};
        secEdit('',function(nid){keep.sec=nid;wkEdit(w,keep)});
      });
      $('#edOk',b).addEventListener('click',function(){
        it.name=$('#edN',b).value.trim();
        it.desc=$('#edD',b).value.trim();
        it.badge=$('#edB',b).value.trim();
        it.sec=sec;
        closeSheet();
        wkRow1(w);
      });
    });
  }
  function wkInit(){
    wkBar=document.createElement('div');
    wkBar.id='saveBar2';
    wkBar.className='savebar';
    wkBar.setAttribute('role','region');
    wkBar.setAttribute('aria-label',T('Kaydedilmemiş değişiklikler'));
    wkBar.inert=true;
    wkBar.innerHTML='<div class="savebar-tx" id="wkTx"></div>'
      +'<button class="btn btn-sec" type="button" data-wk="undo">'+T('Geri al')+'</button>'
      +'<button class="btn btn-pri" type="button" data-wk="save">'+T('Kaydet')+'</button>';
    document.body.appendChild(wkBar);
    wkBar.addEventListener('click',function(e){
      const t=e.target.closest('[data-wk]');
      if(!t)return;
      if(t.dataset.wk==='save')wkSave();
      else{wk=clone(wkOrig);wkSecs=JSON.parse(wkSecSnap);wkRender();toast(T('Değişiklikler geri alındı'));vib(12)}
    });
    box.addEventListener('change',function(e){
      const t=e.target,card=t&&t.closest?t.closest('.wk-card'):null;
      if(!card||t.dataset.f!=='show')return;
      const it=wk.find(function(x){return x.w===card.dataset.w});
      if(it){it.show=t.checked;card.classList.toggle('dim',!it.show)}
      wkSync();
    });
    box.addEventListener('click',function(e){
      const t=e.target.closest('[data-wk-edit]');
      if(t){vib(10);wkEdit(t.dataset.wkEdit);return}
      const c=e.target.closest('[data-sec-edit]');
      if(c){vib(10);secEdit(c.dataset.secEdit)}
    });
    try{if(sessionStorage.getItem('nx.msg')){sessionStorage.removeItem('nx.msg');setTimeout(function(){toast(T('Kaydedildi'),'ok',T('Liste güncellendi'))},400)}}catch(e){}
  }

  /* ---------- Yan menü (hamburger): kategoriler + sayaçlar ---------- */
  const IC_APPS='<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>';
  const IC_GLOBE='<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>';
  const IC_LINK='<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>';
  const IC_PULSE='<path d="M3 12h4l3-8 4 16 3-8h4"/>';
  const IC_INFO='<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>';
  const IC_HOME='<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>';
  const IC_OUT='<path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9"/>';
  const IC_CLOSE='<path d="M6 6l12 12M18 6L6 18"/>';
  const IC_HELP='<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2.9-1.2 1.8M12 16.6h.01"/>';
  const IC_CHECK='<path d="M5 12.5l4.5 4.5L19 7.5"/>';
  const IC_CLOCK='<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>';
  const IC_REPEAT='<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>';
  const IC_CHEV='<path d="M6 9l6 6 6-6"/>';
  const IC_PUSH='<circle cx="12" cy="12" r="3"/><path d="M3 12h6M15 12h6"/>';
  const IC_IMG='<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="1.5"/><path d="M21 15l-5-5L5 21"/>';
  const IC_REFRESH='<path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4"/>';
  const IC_SND='<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>';
  const IC_COPY='<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>';
  const IC_SEND='<path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8"/>';
  const IC_TRASH='<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>';
  const IC_SHIELD='<path d="M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6z"/><path d="M9 12l2.2 2.2L15.5 10"/>';
  const IC_ARROW='<path d="M5 12h14M13 6l6 6-6 6"/>';
  const IC_UP='<path d="M6 15l6-6 6 6"/>';
  const IC_BARS='<path d="M6 20V10M12 20V4M18 20v-7"/>';
  const IC_GEAR='<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>';
  const IC_LAYERS='<path d="M12 3L3 8l9 5 9-5-9-5z"/><path d="M3 12.5l9 5 9-5"/><path d="M3 17l9 5 9-5"/>';
  const IC_SLIDERS='<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>';
  const IC_CAL='<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>';
  const IC_CHECKC='<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/>';
  const IC_PHONE='<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>';
  const IC_DESK='<rect x="3" y="4" width="18" height="12" rx="2.5"/><path d="M9 20h6M12 16v4"/>';
  const IC_UNDO='<path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 0 12"/>';
  /* Sayfa başlığı (görsel planlardaki gibi): rozet + büyük başlık + açıklama + sağda logo ve yörünge */
  function hero(pill,ic,h,sub,art){
    return '<div class="dv-hero pg-hero"><div class="dv-txt">'+(pill?'<span class="dv-pill">'+svg(ic,14)+pill+'</span>':'')
    +'<h2 class="dv-h">'+h+'</h2><p class="dv-sub">'+sub+'</p></div>'
    +'<div class="dv-art" aria-hidden="true"><svg class="dv-orbit" viewBox="0 0 220 120" fill="none" stroke="currentColor" stroke-width="1.4"><ellipse cx="110" cy="60" rx="104" ry="32" transform="rotate(-16 110 60)"/></svg>'
    +(art||'')+'<img class="dv-logo" src="icons/icon-512.png" alt="" width="104" height="104"></div></div>';
  }
  const ART_GLOBE='<svg class="pg-globe" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="24" cy="24" r="20"/><ellipse cx="24" cy="24" rx="8.5" ry="20"/><path d="M5 17h38M5 31h38"/></svg>';
  function note(tx){return '<div class="dv-note pg-note"><span class="dv-note-ic">'+svg(IC_INFO,22)+'</span><p>'+tx+'</p><span class="dv-note-sh">'+svg(IC_SHIELD,40)+'</span></div>'}
  function sh(ic,t,right){return '<div class="pg-sh"><span class="pg-sh-ic">'+svg(ic,22)+'</span><h3 class="pg-sh-t">'+t+'</h3>'+(right||'')+'</div>'}
  const TITLES={'':'Nexus',uyg:T('Uygulamalar'),acik:T('Herkese açık'),davet:T('Davet linkleri'),durum:T('Uygulama durumu'),bilgi:T('Bilgi')};
  let cur='',drFrom=null;
  let pubSync=function(){};   /* build() içinde tanımlanır: kaydet çubuğunu gösterir/gizler */
  function tx(sel,t){const e=$(sel);if(e)e.textContent=t}
  function item(v,t,ic,cnt){
    return '<button class="dr-it" type="button" data-act="nav" data-v="'+v+'">'+svg(ic,24)+'<span class="dr-t">'+t+'</span>'+(cnt?'<span class="dr-n" data-cnt="'+cnt+'"></span>':'')+'<i class="dr-ch">'+svg(IC_GO,18)+'</i></button>';
  }
  function dlb(ic,t){return '<div class="dr-lb">'+svg(ic,20)+'<span>'+t+'</span></div>'}
  function buildDrawer(){
    const d=$('#drawerBody');
    if(!d)return;
    d.innerHTML=''
    +'<svg class="dr-arc" viewBox="0 0 340 200" preserveAspectRatio="xMaxYMin slice" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><path d="M110 200C170 90 270 50 345 62"/><path d="M130 200C190 108 280 70 345 80" opacity=".6"/></svg>'
    +'<div class="dr-hd"><img class="dr-logo" src="icons/icon-192.png" alt="" width="56" height="56">'
    +'<div class="dr-tt"><div class="dr-nm">Nexus</div><div class="dr-sub">PANEL</div></div>'
    +'<button class="ib dr-x" type="button" data-act="mclose" aria-label="'+T('Kapat')+'">'+svg(IC_CLOSE,22)+'</button></div>'
    +'<button id="drSum" class="dr-sum" type="button" data-act="nav" data-v="acik"></button>'
    +dlb(IC_APPS,'NEXUS')
    +item('',T('Önizleme'),IC_APPS,'')
    +dlb(IC_GEAR,T('YÖNETİM'))
    +item('acik',T('Herkese açık'),IC_GLOBE,'pub')
    +item('davet',T('Davet linkleri'),IC_LINK,'davet')
    +item('durum',T('Uygulama durumu'),IC_PULSE,'')
    +'<div class="dr-sys">'+dlb(IC_LAYERS,T('SİSTEM'))
    +item('uyg',T('Uygulamalar'),IC_SLIDERS,'apps')
    +item('bilgi',T('Bilgi'),IC_INFO,'')
    +'<a class="dr-it" href="/">'+svg(IC_HOME,24)+'<span class="dr-t">'+T('Ana sayfaya git')+'</span><i class="dr-ch">'+svg(IC_GO,18)+'</i></a>'
    +'<button class="dr-it" type="button" data-act="mout">'+svg(IC_OUT,24)+'<span class="dr-t">'+T('Çıkış')+'</span><i class="dr-ch">'+svg(IC_GO,18)+'</i></button></div>';
    counts();
  }
  function counts(){
    const n=APPS.length,p=APPS.filter(function(a){return a.pub}).length;
    /* Menü üstündeki durum kartı: ana sayfanın şu anki hali; dokununca ilgili ekrana gider */
    const sm=$('#drSum');
    if(sm){
      const t=!n?['off',T('Uygulama yok'),T('Önce Uygulamalar ekranından aç'),'uyg']
        :!p?['warn',T('Ana sayfa boş'),T('Herkese açık uygulama yok'),'acik']
        :['ok',T('{n} uygulama yayında',{n:p}),n-p?T('{n} gizli · ana sayfada herkese görünür',{n:n-p}):T('Hepsi ana sayfada görünür'),'acik'];
      sm.className='dr-sum '+t[0];
      sm.dataset.v=t[3];
      sm.innerHTML='<span class="dr-dot"></span><span class="dr-st"><b>'+esc(t[1])+'</b><small>'+esc(t[2])+'</small></span><span class="dr-go">'+svg(IC_GO,18)+'</span>';
    }
    tx('[data-cnt="apps"]',n);
    tx('[data-cnt="pub"]',p);
  }
  function openDr(){
    const d=$('#drawer');
    if(!d)return;
    drFrom=document.activeElement;
    d.classList.add('open');
    d.setAttribute('aria-hidden','false');
    const app=$('#app');
    if(app)app.inert=true;
    document.documentElement.classList.add('lock');
    const f=$('#drawerBody .dr-it[aria-current]')||$('#drawerBody .dr-it');
    if(f)f.focus({preventScroll:true});
  }
  function closeDr(){
    const d=$('#drawer');
    if(!d||!d.classList.contains('open'))return;
    d.classList.remove('open');
    d.setAttribute('aria-hidden','true');
    const app=$('#app');
    if(app)app.inert=false;
    document.documentElement.classList.remove('lock');
    if(drFrom&&drFrom.focus){try{drFrom.focus({preventScroll:true})}catch(e){}}
    drFrom=null;
  }
  /* Son girişler (Bilgi): KV 'lg' en yeni üstte, en çok 20 kayıt */
  function lgWhen(t){
    const d=new Date(t),n=new Date(),p=function(x){return (x<10?'0':'')+x};
    const hm=p(d.getHours())+':'+p(d.getMinutes());
    if(d.toDateString()===n.toDateString())return T('Bugün')+' · '+hm;
    if(d.toDateString()===new Date(n.getTime()-864e5).toDateString())return T('Dün')+' · '+hm;
    return d.getDate()+' '+monName(d.getMonth())+(d.getFullYear()!==n.getFullYear()?' '+d.getFullYear():'')+' · '+hm;
  }
  let lgItems=[],lgAll=false;
  function lgIc(d){return /android|iphone|ipad|ios|mobile/i.test(d||'')?IC_PHONE:IC_DESK}
  function lgRender(){
    const el=$('#lgList');
    if(!el)return;
    const a=lgItems,shown=lgAll?a:a.slice(0,3);
    el.innerHTML=a.length?shown.map(function(x,i){
      return '<div class="ses-it"><span class="ses-dot'+(i?'':' on')+'"></span><span class="ses-ic">'+svg(lgIc(x.d),20)+'</span><div class="ses-bd"><div class="ses-d">'+esc(T(x.d||'Bilinmeyen cihaz'))+'</div><div class="ses-w">'+esc(lgWhen(x.t))+(x.c?' · '+esc(x.c):'')+'</div></div></div>';
    }).join(''):'<p class="inf-note">'+T('Kayıt yok. Bundan sonraki girişler burada görünür.')+'</p>';
    const m=$('#lgMore');
    if(m){m.classList.toggle('off',a.length<=3);m.innerHTML=T(lgAll?'Daha Az':'Tümünü Gör')+svg(lgAll?IC_UP:IC_GO,16)}
  }
  function lgLoad(){
    const el=$('#lgList');
    if(!el)return;
    api('GET','logins').then(function(j){lgItems=j.items||[];lgRender()}).catch(function(){el.innerHTML='<p class="wk-err">'+T('Liste alınamadı.')+'</p>'});
  }
  /* 04-boot.js route() her görünüm değişiminde çağırır: v = '' (Uygulamalar) | acik | davet | durum | bilgi */
  window.panelView=function(v){
    cur=v||'';
    tx('#topTitle',TITLES[cur]||'Nexus');
    $$('[data-v]',box).forEach(function(s){s.classList.toggle('off',s.dataset.v!==cur)});
    $$('#drawerBody .dr-it[data-v]').forEach(function(b){
      if(b.dataset.v===cur)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
    });
    ['#pubHero','#ft'].forEach(function(q){const e=$(q);if(e)e.classList.toggle('off',cur!=='')});   /* önizleme başlığı ve alt yazı yalnız ana görünümde */
    counts();
    pubSync();
    wkSync();
    if(cur==='uyg')wkLoad(false);
    if(cur==='bilgi'){pushInto($('#kvPush'),true);lgLoad()}
    closeDr();
  };
  document.addEventListener('click',function(e){
    const t=e.target.closest('[data-act]');
    if(!t)return;
    const a=t.dataset.act;
    if(a==='menu'){vib(12);openDr()}
    else if(a==='mclose'){closeDr()}
    else if(a==='nav'){closeDr();location.hash=t.dataset.v}
    else if(a==='jump'){vib(10);location.hash=t.dataset.to}
    else if(a==='mout'){api('POST','logout',{}).then(function(){location.href='/'})}
    else if(a==='lgall'){
      ask({t:T('Tüm cihazlardan çıkılsın mı?'),d:T('Bu cihaz dahil, tüm cihazlardaki oturumlar kapatılır. Tekrar girmek için yönetici anahtarı gerekir.'),bad:1}).then(function(y){
        if(y)api('POST','logout-all',{}).then(function(){location.href='/'})
      });
    }
  });
  document.addEventListener('keydown',function(e){if(e.key==='Escape')closeDr()});
  buildDrawer();

  /* Dil değişince panel yeniden yüklenir: kaydedilmemiş iş varsa önce sor */
  window.nxLangGuard=function(){
    const sv=$('#pbSave'),n=$('#admN');
    const dirty=wkDirty()||(sv&&!sv.disabled)||(n&&n.value.trim());
    return dirty?ask({t:T('Dil değiştirilsin mi?'),d:T('Sayfa yenilenir; kaydedilmemiş değişiklikler gider.'),bad:1}):Promise.resolve(true);
  };

  let done=false,relist=null;
  /* Yönet ilk açılınca bir kez çizilir (APPS hazır); sonraki açılışta yalnız link listesi yenilenir */
  window.initAdmin=function(){
    if(done){if(relist)relist();return}
    done=true;
    build();
  };
  function build(){
  const tiles=APPS.map(function(a){
    return '<label class="ap-tile"><input type="checkbox" name="ap" value="'+esc(a.id)+'">'
    +'<img src="'+esc(icUrl(a))+'" alt="" width="30" height="30" data-ic="'+esc(a.id)+'"><span>'+esc(a.name)+'</span>'
    +'<i class="ap-ck">'+svg(IC_CHECK,14)+'</i></label>';
  }).join('');
  function fld(k,ic,lb){
    return '<button class="fld" type="button" data-pop="'+k+'"><span class="fld-ic">'+svg(ic,18)+'</span>'
    +'<span class="fld-tx"><span class="fld-k">'+lb+'</span><span class="fld-v" id="fv-'+k+'"></span></span>'
    +'<span class="fld-ch">'+svg(IC_CHEV,16)+'</span></button>';
  }
  const pubs=APPS.map(function(a){
    return '<label class="sw-row" data-id="'+esc(a.id)+'"><img class="sw-ic" src="'+esc(icUrl(a))+'" alt="" width="40" height="40" data-ic="'+esc(a.id)+'">'
    +'<span class="sw-tx">'+esc(a.name)+'<small>'+esc(T(a.desc||''))+'</small></span>'
    +'<input class="sw" type="checkbox" name="pb" value="'+esc(a.id)+'"'+(a.pub?' checked':'')+' aria-label="'+esc(T('{name} herkese açık',{name:a.name}))+'"></label>';
  }).join('');
  function kv(ic,k,v,btn){
    const bd='<span class="kv-ic">'+svg(ic,20)+'</span><span class="kv-bd"><span class="kv-k">'+k+'</span><div class="kv-v">'+v+'</div></span>';
    /* btn: 'theme' | 'snd' = ilgili ayar penceresi · 'uyg' = Uygulamalar ekranı */
    const at=btn==='uyg'?'data-act="jump" data-to="uyg"':btn?'data-act="set" data-w="'+btn+'"':'';
    return btn?'<button class="kv-r" type="button" '+at+'>'+bd+'<span class="kv-go">'+svg(IC_GO,18)+'</span></button>':'<div class="kv-r">'+bd+'</div>';
  }
  box.innerHTML=''
  +'<section class="sec" data-v="uyg">'+hd(IC_APPS,T('Uygulamalar'))
  +'<div class="wk-sum"><div id="wkSum"></div><button class="btn btn-sec" type="button" data-adm="wk">'+T('Yenile')+'</button></div>'
  +'<p class="sec-note">'+T('Cloudflare hesabındaki Worker\'lar. Anahtarı açtıkların Nexus\'ta görünür; kalem simgesiyle ad, açıklama, kategori ve rozeti düzenlersin. Değişiklikler Kaydet\'e basınca uygulanır.')+'</p>'
  +'<div id="wkMsg"></div>'
  +sh(IC_LAYERS,T('Kategoriler'))+'<div class="pp-chips" id="wkSecs"></div>'
  +sh(IC_APPS,T('Uygulamalar'))+'<div class="wk-list" id="wkList"></div></section>'
  +'<section class="sec" data-v="acik">'
  +hero(T('Public Mod'),IC_GLOBE,T('Uygulamalarını <em>Herkese Aç</em>'),T('Seçtiğin uygulamaları herkese açık hale getir, link ile paylaşılabilir yap.'),ART_GLOBE)
  +note(T('Herkese açık yaptığın uygulamalar, herkes tarafından erişilebilir olacaktır. Kapalılar yalnız davet linkiyle verilir.'))
  +sh(IC_APPS,T('Uygulamalar'),'<button class="pg-pill" type="button" data-adm="pball" id="pbAll"></button>')
  +'<div class="sw-list" id="pbList">'+pubs+'</div>'
  +'<div class="pb-act"><button class="pb-undo" type="button" data-adm="pbundo" id="pbUndo" aria-label="'+T('Değişiklikleri geri al')+'" hidden>'+svg(IC_UNDO,20)+'</button>'
  +'<button class="btn btn-pri btn-lg pb-save" type="button" data-adm="pbsave" id="pbSave" disabled>'+svg(IC_SEND,22)+'<span>'+T('Değişiklikleri Kaydet')+'</span></button></div></section>'
  +'<section class="sec dv" data-v="davet">'
  +'<div class="dv-hero"><div class="dv-txt"><span class="dv-pill">'+svg(IC_LINK,14)+T('Özel davet')+'</span>'
  +'<h2 class="dv-h">'+T('Davet linki <em>oluştur</em>')+'</h2>'
  +'<p class="dv-sub">'+T('Süreyi, kullanım hakkını ve notu sen belirle.')+'</p></div>'
  +'<div class="dv-art" aria-hidden="true"><svg class="dv-orbit" viewBox="0 0 220 120" fill="none" stroke="currentColor" stroke-width="1.4"><ellipse cx="110" cy="60" rx="104" ry="32" transform="rotate(-16 110 60)"/></svg>'
  +'<img class="dv-logo" src="icons/icon-512.png" alt="" width="104" height="104"></div></div>'
  +'<form id="admF" class="nv dv-card" novalidate>'
  +'<div class="dv-ch"><span class="dv-ch-ic">'+svg(IC_LINK,24)+'</span><h3 class="dv-ch-t">'+T('Link oluşturma ayarları')+'</h3></div>'
  +'<div><div class="nv-h"><span>'+T('Paylaşılacak uygulamalar')+'</span><span class="nv-r"><b id="nvCnt"></b>'
  +(APPS.length>1?'<button class="nv-all" type="button" data-adm="apall" id="nvAll"></button>':'')+'</span></div>'
  +(APPS.length?'<div class="ap-grid">'+tiles+'</div>':'<p class="inf-note">'+T('Henüz Nexus\'ta görünen uygulama yok. Menüden Uygulamalar ekranına girip istediklerini aç.')+'</p>')
  +'</div>'
  +'<div class="fl-row">'+fld('dur',IC_CLOCK,T('SÜRE'))+fld('use',IC_REPEAT,T('KULLANIM'))+'</div>'
  +'<div class="dv-nt"><textarea id="admN" class="inv-in nv-ta" maxlength="120" rows="1" placeholder="'+T('Karşılama notu (isteğe bağlı)')+'" aria-label="'+T('Karşılama notu')+'"></textarea><b id="nvNc" class="dv-nc">0/120</b></div>'
  +'<div class="nv-sum" id="nvSum"></div>'
  +'<button class="btn btn-pri btn-lg dv-go" type="submit">'+svg(IC_LINK,22)+'<span>'+T('Link oluştur')+'</span><i class="dv-go-ar">'+svg(IC_ARROW,18)+'</i></button>'
  +'</form>'
  +'<div id="admR" class="adm-res"></div>'
  +'<div class="lk-acc" id="lkAcc">'
  +'<button class="lk-tg" type="button" id="lkTg" data-adm="tg" aria-expanded="false" aria-controls="lkPn">'
  +'<span class="lk-tg-ic">'+svg(IC_BARS,22)+'</span><span class="lk-tg-t">'+T('Aktif linkler')+'</span><b class="lk-tg-n" id="lkCnt"></b>'
  +'<span class="lk-tg-ch">'+svg(IC_CHEV,20)+'</span></button>'
  +'<div class="lk-pn" id="lkPn" inert><div class="lk-pn-in">'
  +'<div id="admL" class="inv-list"></div>'
  +'<div class="dv-note"><span class="dv-note-ic">'+svg(IC_INFO,22)+'</span><p>'+T('Linkleri yalnızca sen yönetirsin. İstediğin zaman tek tek ya da hepsini iptal edebilirsin.')+'</p><span class="dv-note-sh">'+svg(IC_SHIELD,40)+'</span></div>'
  +'</div></div></div></section>'
  +'<section class="sec" data-v="durum">'
  +hero('',0,T('Uygulama <em>durumu</em>'),T('Uygulamalarının güncel durumunu buradan görüntüleyebilirsin.'))
  +'<div id="admS"></div></section>'
  +'<section class="sec" data-v="bilgi">'
  +hero(T('Uygulama Bilgileri'),IC_INFO,'<em>Nexus</em>',T('Daha fazlası için, her zaman seninle.'))
  +'<div class="info-hero"><span class="info-lg"><img class="info-logo" src="icons/icon-192.png" alt="" width="64" height="64"></span>'
  +'<div class="info-bd"><div class="info-nm">Nexus</div><span id="nxVer" class="ver lg off"></span></div>'
  +'<span id="nxUp" class="info-ok off">'+svg(IC_CHECKC,18)+'<span>'+T('Son Sürüm')+'</span></span></div>'
  +'<div class="kv">'
  +kv(IC_CAL,T('Son Push'),'<span id="kvPush"></span>')
  +kv(IC_IMG,T('Simgeler'),'<p id="netState" class="inf-st" role="status"></p>','uyg')
  +kv(IC_SUN,T('Tema'),'<span data-bind="theme"></span>','theme')
  +kv(IC_SND,T('Tıklama Sesi'),'<span data-bind="snd"></span>','snd')
  +'</div>'
  +sh(IC_BARS,T('Son Girişler'),'<button class="pg-pill off" type="button" data-adm="lgmore" id="lgMore"></button>')
  +'<div id="lgList" class="ses-list"></div>'
  +'<div class="adm-row pg-row"><button class="btn btn-sec pg-btn" type="button" data-act="lgall">'+T('Tüm cihazlardan çık')+'</button></div>'
  +note(T('Nexus, güvenli ve kararlı bir şekilde kullanılmak üzere tasarlanmıştır.'))+'</section>'
  +'<div class="g-ft pn-ft"><div class="g-ft-nm"><img src="icons/icon-192.png" alt="" width="30" height="30"><b>Nexus</b></div><p>'+T('Daha fazlası için, her zaman seninle.')+'</p></div>';

  /* Kaydet / geri al çubuğu (Herkese açık): değişiklik olunca altta çıkar */
  let savedPub=APPS.filter(function(a){return a.pub}).map(function(a){return a.id});
  let saving=false;
  const bar=document.createElement('div');
  bar.id='saveBar';
  bar.className='savebar';
  bar.setAttribute('role','region');
  bar.setAttribute('aria-label',T('Kaydedilmemiş değişiklikler'));
  bar.inert=true;
  bar.innerHTML='<div class="savebar-tx" id="sbTx"></div>'
    +'<button class="btn btn-sec" type="button" data-sb="undo">'+T('Geri al')+'</button>'
    +'<button class="btn btn-pri" type="button" data-sb="save">'+T('Kaydet')+'</button>';
  document.body.appendChild(bar);
  function pubChanged(){
    const now=$$('input[name=pb]:checked',box).map(function(x){return x.value});
    return APPS.filter(function(a){return (now.indexOf(a.id)>=0)!==(savedPub.indexOf(a.id)>=0)});
  }
  pubSync=function(){
    const ch=pubChanged();
    $$('.sw-row[data-id]',box).forEach(function(r){
      r.classList.toggle('chg',ch.some(function(a){return a.id===r.dataset.id}));
    });
    /* Kaydet / Geri al artık listenin altında yapışkan düğme; alttan çıkan çubuk kullanılmaz */
    const sv=$('#pbSave'),un=$('#pbUndo'),all=$('#pbAll');
    if(sv){sv.disabled=saving||!ch.length;sv.parentNode.classList.toggle('chg',ch.length>0);$('span',sv).textContent=saving?T('Kaydediliyor…'):T('Değişiklikleri Kaydet')+(ch.length?' ('+ch.length+')':'')}
    if(un)un.hidden=!ch.length||saving;
    if(all){
      const n=$$('input[name=pb]',box),on=n.filter(function(x){return x.checked}).length;
      all.innerHTML=T(n.length&&on===n.length?'Seçimi Kaldır':'Tümünü Seç')+svg(IC_CHECK,16);
      all.classList.toggle('off',!n.length);
    }
  };
  function pubUndo(){
    $$('input[name=pb]',box).forEach(function(x){x.checked=savedPub.indexOf(x.value)>=0});
    pubSync();
    toast(T('Değişiklikler geri alındı'));
    vib(12);
  }
  function pubSave(){
    if(saving)return;
    const ids=$$('input[name=pb]:checked',box).map(function(x){return x.value});
    saving=true;
    pubSync();
    api('POST','public',{ids:ids}).then(function(j){
      if(!j.ok){toast(Ts(j.e||'Kaydedilemedi'),'err');return}
      savedPub=j.ids||ids;
      APPS.forEach(function(a){
        a.pub=savedPub.indexOf(a.id)>=0;
        const bd=$('[data-bd="'+a.id+'"]',box);
        if(bd)bd.classList.toggle('off',a.pub);
      });
      counts();
      pubSync();
      if(window.renderApps)renderApps();   /* önizleme güncellensin */
      vib([20,40,20]);
      toast(T('Kaydedildi'),'ok',T('{n} uygulama herkese açık',{n:savedPub.length}));
    }).catch(function(){toast(T('Kaydedilemedi'),'err',T('Bağlantını kontrol et'))})
      .then(function(){saving=false;pubSync()});
  }
  bar.addEventListener('click',function(e){
    const t=e.target.closest('[data-sb]');
    if(!t)return;
    if(t.dataset.sb==='save')pubSave();else pubUndo();
  });
  box.addEventListener('change',function(e){
    const t=e.target;
    if(!t)return;
    if(t.name==='pb')pubSync();
    else if(t.name==='ap'){t.closest('.ap-tile').classList.toggle('on',t.checked);invUp()}
  });
  wkInit();
  window.panelView(cur);

  function pct(v){return Math.max(0,Math.min(100,Math.round(v)))}
  function lkCard(L){
    const now=Date.now(),m=L.exp?Math.round((L.exp-now)/60000):0,mx=L.max||0,hits=L.hits||0;
    const ap=L.apps.map(function(id){return APPS.find(function(x){return x.id===id})}).filter(Boolean);
    const ics=ap.slice(0,4).map(function(a){return '<img src="'+esc(icUrl(a))+'" alt="" width="36" height="36" data-ic="'+esc(a.id)+'">'}).join('');
    const chip=function(ic,t,c){return '<span class="lk-chip'+(c?' '+c:'')+'">'+svg(ic,13)+esc(t)+'</span>'};
    const chips=(L.exp?(m<=0?chip(IC_CLOCK,T('Süresi doldu'),'warn'):chip(IC_CLOCK,T('{t} kaldı',{t:fmtS(m)}))):chip(IC_CLOCK,T('Süresiz')))
      +chip(IC_REPEAT,mx?T('{a} / {b} kullanıldı',{a:hits,b:mx}):T('{n} açılış',{n:hits}))
      +(L.apps.length>1?'<span class="lk-chip">'+T('Paket')+'</span>':'');
    const bars=(L.exp&&L.created?'<div class="lk-bar" title="'+T('Kalan süre')+'"><i style="--w:'+pct((L.exp-now)/(L.exp-L.created)*100)+'%"></i></div>':'')
      +(mx?'<div class="lk-bar" title="'+T('Kalan hak')+'"><i style="--w:'+pct((mx-hits)/mx*100)+'%"></i></div>':'');
    const u=esc(location.origin+'/g/'+L.code);
    const dead=L.exp&&m<=0;
    return '<div class="lk"><div class="lk-top"><div class="lk-ics">'+ics+'</div>'
      +'<div class="lk-tx"><div class="lk-hd"><div class="lk-nm">'+esc(L.apps.map(name).join(', '))+'</div>'
      +'<span class="lk-st'+(dead?' warn':'')+'">'+T(dead?'Süresi doldu':'Aktif')+'</span></div>'
      +'<div class="lk-chips">'+chips+'</div></div></div>'
      +bars+(L.note?'<div class="lk-note">'+esc(L.note)+'</div>':'')
      +'<div class="lk-ac"><button class="btn btn-sec" type="button" data-adm="cp" data-u="'+u+'">'+svg(IC_COPY,18)+T('Kopyala')+'</button>'
      +'<button class="btn btn-sec" type="button" data-adm="sh" data-u="'+u+'">'+svg(IC_SEND,18)+T('Paylaş')+'</button>'
      +'<button class="btn btn-sec lk-del" type="button" data-adm="del" data-c="'+esc(L.code)+'">'+svg(IC_TRASH,18)+T('İptal')+'</button></div></div>';
  }
  /* Aktif linkler: kapalı şerit, dokununca animasyonla açılır */
  function lkToggle(open){
    const tg=$('#lkTg'),pn=$('#lkPn'),acc=$('#lkAcc');
    if(!tg||!pn)return;
    if(open===undefined)open=tg.getAttribute('aria-expanded')!=='true';
    tg.setAttribute('aria-expanded',open?'true':'false');
    acc.classList.toggle('open',open);
    pn.inert=!open;
  }
  function list(){
    return api('GET','links').then(function(rows){
      $('#admL').innerHTML=rows.length?rows.map(lkCard).join('')
        +'<div class="lk-foot"><button class="btn btn-sec lk-rf" type="button" data-adm="rf">'+svg(IC_REFRESH,18)+T('Yenile')+'</button>'
        +(rows.length>1?'<button class="btn btn-sec lk-del" type="button" data-adm="clr">'+T('Hepsini iptal et')+'</button>':'')+'</div>'
        :'<p class="inf-note">'+T('Aktif link yok.')+'</p><div class="lk-foot"><button class="btn btn-sec lk-rf" type="button" data-adm="rf">'+svg(IC_REFRESH,18)+T('Yenile')+'</button></div>';
      liveApply($('#admL'));
      tx('#lkCnt',rows.length||'');
      tx('[data-cnt="davet"]',rows.length||'');
      return true;
    }).catch(function(e){$('#admL').innerHTML='<p class="inf-note">'+T('Liste alınamadı')+': '+esc(e&&e.message||e||T('hata'))+'</p>';return false});
  }

  /* ---------- Davet formu: süre ve kullanım için açılır pencereler ---------- */
  const inv={mins:1440,max:0};   /* mins: 0 = süresiz · max: 0 = sınırsız */
  const DUR=[30,60,360,1440,10080,43200,0].map(function(m){return [m,m===60?T('1 saat'):m===360?T('6 saat'):fmtM(m)]});
  const USE=[[0,T('Sınırsız')],[1,'1'],[3,'3'],[5,'5'],[10,'10'],[25,'25']];
  const UN=[[T('dk'),1],[T('sa'),60],[T('gün'),1440]];
  const MAXM=525600;   /* en çok 365 gün */
  function invUp(){
    const n=$$('input[name=ap]:checked',box).length;
    const tot=$$('input[name=ap]',box).length;
    tx('#nvCnt',n+'/'+tot);
    tx('#nvAll',T(n&&n===tot?'Temizle':'Tümü'));
    tx('#fv-dur',fmtM(inv.mins));
    tx('#fv-use',inv.max?T('{n} kullanım',{n:inv.max}):T('Sınırsız'));
    $('#nvSum').innerHTML=(n?'<b>'+T('{n} uygulama',{n:n})+'</b>'+(n>1?' '+T('(paket)'):''):'<b>'+T('Uygulama seç')+'</b>')
      +' · '+(inv.mins?'<b>'+esc(fmtM(inv.mins))+'</b>':'<b>'+T('süresiz')+'</b>')
      +' · '+(inv.max?'<b>'+T('{n} kullanım',{n:inv.max})+'</b>':T('<b>sınırsız</b> kullanım'));
  }
  function chipsHtml(list,cur,attr){
    return list.map(function(x,i){return '<button class="pp-chip" type="button" '+attr+'="'+x[0]+'" aria-pressed="'+(x[0]===cur)+'" style="--i:'+i+'">'+x[1]+'</button>'}).join('');
  }
  function stepper(v,max){
    return '<div class="pp-big"><button class="pp-step" type="button" data-d="-1" aria-label="'+T('Azalt')+'">−</button>'
      +'<input class="pp-num" id="ppN" type="number" inputmode="numeric" min="1" max="'+max+'" value="'+v+'" aria-label="'+T('Değer')+'">'
      +'<button class="pp-step" type="button" data-d="1" aria-label="'+T('Artır')+'">+</button></div>';
  }
  function popDur(){
    let u=!inv.mins?2:inv.mins%1440===0?2:inv.mins%60===0?1:0;
    const v=inv.mins?inv.mins/UN[u][1]:1;
    popSheet(ppHead(T('Geçerlilik süresi'),T('Link bu süre dolunca kapanır'))
      +'<div class="pp-chips">'+chipsHtml(DUR,inv.mins,'data-m')+'</div>'
      +'<div class="pp-h">'+T('ÖZEL SÜRE')+'</div>'+stepper(v,MAXM)
      +'<div class="seg" id="ppU" role="group" aria-label="'+T('Birim')+'">'+UN.map(function(x,i){return '<button class="seg-b" type="button" data-u="'+i+'" aria-pressed="'+(i===u)+'">'+x[0]+'</button>'}).join('')+'</div>'
      +'<div class="sh-ac"><button class="btn btn-pri sh-go" type="button" id="ppOk"></button></div>',
    function(b){
      const n=$('#ppN',b),ok=$('#ppOk',b);
      const cur=function(){return Math.floor(+n.value||0)*UN[u][1]};
      const lab=function(){
        const m=cur();
        ok.disabled=!(m>0&&m<=MAXM);
        ok.textContent=m>MAXM?T('En çok 365 gün'):m>0?T('{t} olarak ayarla',{t:fmtM(m)}):T('Geçerli bir süre gir');
      };
      lab();
      b.addEventListener('click',function(e){
        const c=e.target.closest('[data-m]'),d=e.target.closest('[data-d]'),un=e.target.closest('[data-u]');
        if(c){inv.mins=+c.dataset.m;invUp();closeSheet();vib(10)}
        else if(d){n.value=Math.max(1,Math.floor(+n.value||0)+(+d.dataset.d));lab();vib(8)}
        else if(un){u=+un.dataset.u;$$('#ppU .seg-b',b).forEach(function(x){x.setAttribute('aria-pressed',x===un?'true':'false')});lab()}
        else if(e.target.closest('#ppOk')&&!ok.disabled){inv.mins=cur();invUp();closeSheet();vib(12)}
      });
      n.addEventListener('input',lab);
    });
  }
  function popUse(){
    popSheet(ppHead(T('Kullanım sayısı'),T('Link bu kadar açılınca kapanır'))
      +'<div class="pp-chips">'+chipsHtml(USE,inv.max,'data-k')+'</div>'
      +'<div class="pp-h">'+T('ÖZEL SAYI')+'</div>'+stepper(inv.max||5,1000)
      +'<p class="sh-note">'+T('Link her açıldığında 1 hak düşer; sayfayı yenilemek de hak harcar. Hak bitince link kendiliğinden kapanır.')+'</p>'
      +'<div class="sh-ac"><button class="btn btn-pri sh-go" type="button" id="ppOk"></button></div>',
    function(b){
      const n=$('#ppN',b),ok=$('#ppOk',b);
      const cur=function(){return Math.floor(+n.value||0)};
      const lab=function(){
        const k=cur();
        ok.disabled=!(k>0&&k<=1000);
        ok.textContent=k>1000?T('En çok 1000'):k>0?T('{t} olarak ayarla',{t:T('{n} kullanım',{n:k})}):T('Geçerli bir sayı gir');
      };
      lab();
      b.addEventListener('click',function(e){
        const c=e.target.closest('[data-k]'),d=e.target.closest('[data-d]');
        if(c){inv.max=+c.dataset.k;invUp();closeSheet();vib(10)}
        else if(d){n.value=Math.max(1,cur()+(+d.dataset.d));lab();vib(8)}
        else if(e.target.closest('#ppOk')&&!ok.disabled){inv.max=cur();invUp();closeSheet();vib(12)}
      });
      n.addEventListener('input',lab);
    });
  }
  /* Durum tarayıcıdan ölçülür: Worker'dan başka workers.dev adresine istek atmak Cloudflare'de engelli.
     Kartlar hemen çizilir, her uygulama yanıtlayınca kendi satırı ve özet güncellenir. */
  let stRun=0;
  function status(){
    const el=$('#admS');
    const n=APPS.length;
    if(!n){el.innerHTML='<p class="inf-note">'+T('Uygulama listesi boş.')+'</p>';return}
    el.innerHTML='<div class="stx-sum" id="stSum"><div class="stx-ring" id="stRing"><span id="stPct"></span></div>'
      +'<div class="stx-tx"><div class="stx-big" id="stBig"></div><div class="stx-small" id="stSm"></div></div>'
      +'<svg class="stx-ekg" viewBox="0 0 120 60" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M0 30h38l7-18 10 40 9-30 6 8h50"/></svg></div>'
      +sh(IC_APPS,T('Uygulama Durumları'),'<button class="pg-pill pg-ic" id="stRf" type="button" data-adm="st" aria-label="'+T('Durumu yenile')+'" title="'+T('Durumu yenile')+'">'+svg(IC_REFRESH,18)+'</button>')
      +'<div class="stx-list">'+APPS.map(function(a){
        return '<a class="stx" data-st="'+esc(a.id)+'" href="'+esc(a.url)+'" target="_blank" rel="noopener"><img class="stx-ic" src="'+esc(icUrl(a))+'" alt="" width="52" height="52" data-ic="'+esc(a.id)+'">'
        +'<div class="stx-bd"><div class="stx-nm">'+esc(a.name)+'</div><div class="stx-ms">'+T('Bekleniyor…')+'</div></div>'
        +'<span class="stx-pill wait">'+T('Kontrol')+'</span><i class="stx-go">'+svg(IC_GO,18)+'</i></a>';
      }).join('')+'</div>'
      +'<div class="dv-note pg-note"><span class="dv-note-ic">'+svg(IC_INFO,22)+'</span><div class="pg-nt"><b>'+T('Durum Bilgisi')+'</b><p id="stNt"></p></div><span class="dv-note-sh">'+svg(IC_SHIELD,40)+'</span></div>';
    let done=0,up=0;
    const run=++stRun;   /* yenileyince eski kontrolün geç gelen yanıtları yeni ekranı bozmasın */
    function upd(){
      if(run!==stRun)return;
      const fin=done>=n;
      const rf=$('#stRf');
      if(rf){rf.classList.toggle('spin',!fin);rf.disabled=!fin}
      $('#stRing').style.setProperty('--p',Math.round(up/n*100));
      $('#stPct').textContent=fin?Math.round(up/n*100)+'%':done+'/'+n;
      $('#stBig').innerHTML=!fin?T('Kontrol ediliyor…'):up===n?T('Hepsi çalışıyor')+'<i class="stx-ok">'+svg(IC_CHECKC,22)+'</i>':T('{a} / {b} çalışıyor',{a:up,b:n});
      $('#stSm').textContent=fin?(up===n?T('Tüm uygulamalar sorunsuz çalışıyor.'):T('{n} uygulama yanıt vermiyor.',{n:n-up})):T('Biraz sürebilir.');
      $('#stNt').textContent=fin?(up===n?T('Tüm uygulamalar şu anda aktif ve sorunsuz çalışıyor.'):T('{n} uygulama şu anda yanıt vermiyor.',{n:n-up})):T('Uygulamalar kontrol ediliyor…');
      $('#stSum').classList.toggle('bad',fin&&up<n);
    }
    upd();
    liveApply(el);
    APPS.forEach(function(a){
      const t=Date.now(),c=new AbortController(),to=setTimeout(function(){c.abort()},6000);
      fetch(a.url,{mode:'no-cors',cache:'no-store',signal:c.signal})
        .then(function(){return {ok:true,ms:Date.now()-t}})
        .catch(function(){return {ok:false,ms:0}})
        .then(function(r){
          clearTimeout(to);
          if(run!==stRun)return;
          done++;if(r.ok)up++;
          const row=$('.stx[data-st="'+a.id+'"]',el);
          if(row){
            $('.stx-ms',row).textContent=r.ok?T('Yanıt süresi: {n} ms',{n:r.ms}):T('Yanıt gelmedi');
            const pl=$('.stx-pill',row);
            pl.className='stx-pill'+(r.ok?'':' bad');
            pl.textContent=T(r.ok?'Çalışıyor':'Açılmıyor');
          }
          upd();
        });
    });
  }
  box.addEventListener('click',function(e){
    const t=e.target.closest('[data-adm]');
    if(!t)return;
    const a=t.dataset.adm;
    if(a==='cp'){
      const rc=t.closest('.nv-res');
      try{navigator.clipboard.writeText(t.dataset.u).then(function(){toast(T('Link kopyalandı'),'ok');if(rc)rc.classList.add('copied')},function(){toast(T('Kopyalanamadı'),'err')})}catch(x){toast(T('Kopyalanamadı'),'err')}
    }
    else if(a==='xres'){
      const c=t.closest('.nv-res');
      if(!c)return;
      vib(8);
      c.style.maxHeight=c.offsetHeight+'px';
      void c.offsetHeight;
      c.classList.add('out');
      setTimeout(function(){const r=$('#admR');if(r)r.innerHTML=''},420);
    }
    else if(a==='pball'){
      const n=$$('input[name=pb]',box),all=n.length&&n.every(function(x){return x.checked});
      n.forEach(function(x){x.checked=!all});
      vib(10);pubSync();
    }
    else if(a==='apall'){
      const n=$$('input[name=ap]',box),all=n.every(function(x){return x.checked});
      n.forEach(function(x){x.checked=!all;x.closest('.ap-tile').classList.toggle('on',x.checked)});
      vib(10);invUp();
    }
    else if(a==='pbsave'){pubSave()}
    else if(a==='pbundo'){pubUndo()}
    else if(a==='lgmore'){lgAll=!lgAll;lgRender()}
    else if(a==='sh'){if(navigator.share)navigator.share({url:t.dataset.u}).catch(function(){});else toast(T('Paylaşım yok, kopyala'))}
    else if(a==='del'){api('DELETE','links/'+t.dataset.c).then(list)}
    else if(a==='clr'){
      ask({t:T('Tüm linkler iptal edilsin mi?'),d:T('Aktif olan bütün davet linkleri hemen çalışmaz hale gelir.'),bad:1}).then(function(y){
        if(y)api('POST','links/clear',{}).then(list)
      });
    }
    else if(a==='st'){status();list()}
    else if(a==='tg'){vib(10);lkToggle()}
    else if(a==='rf'){
      if(t.classList.contains('spin'))return;
      t.classList.add('spin');t.disabled=true;
      list().then(function(ok){if(ok)toast(T('Linkler güncellendi'),'ok')}).then(function(){t.classList.remove('spin');t.disabled=false});
    }
    else if(a==='wk'){
      if(!wkDirty()){wkLoad(true);return}
      ask({t:T('Değişiklikler silinsin mi?'),d:T('Kaydedilmemiş değişiklikler listeyi yenileyince gider.'),bad:1}).then(function(y){if(y)wkLoad(true)});
    }
  });
  box.addEventListener('click',function(e){
    const t=e.target.closest('[data-pop]');
    if(!t)return;
    vib(10);
    if(t.dataset.pop==='dur')popDur();else popUse();
  });
  $('#admN').addEventListener('input',function(){tx('#nvNc',this.value.length+'/120');this.style.height='auto';this.style.height=this.scrollHeight+'px'});
  $('#admF').addEventListener('submit',function(e){
    e.preventDefault();
    const ids=$$('input[name=ap]:checked',box).map(function(x){return x.value});
    if(!ids.length){toast(T('Uygulama seç'),'err');return}
    const btn=$('button[type=submit]',e.target);
    btn.disabled=true;
    api('POST','links',{apps:ids,minutes:inv.mins,max:inv.max,note:$('#admN').value}).then(function(r){
      if(!r.url){toast(Ts(r.e||'Hata'),'err');return}
      toast(T('Link hazır'),'ok',T('Kopyala ya da paylaş'));
      vib([20,40,20]);
      $('#admN').value='';$('#admN').style.height='';tx('#nvNc','0/120');
      $('#admR').innerHTML='<div class="nv-res"><button class="nv-res-x" type="button" data-adm="xres" aria-label="'+T('Kartı kapat')+'">'+svg(IC_CLOSE,18)+'</button><div class="nv-res-h">'+svg(IC_CHECK,18)+T('Link hazır')+'</div>'
        +'<input class="adm-in" readonly value="'+esc(r.url)+'" onfocus="this.select()">'
        +'<div class="adm-row"><button class="btn btn-pri" type="button" data-adm="cp" data-u="'+esc(r.url)+'">'+T('Kopyala')+'</button>'
        +'<button class="btn btn-sec" type="button" data-adm="sh" data-u="'+esc(r.url)+'">'+T('Paylaş')+'</button></div></div>';
      list().then(function(){lkToggle(true)});
    }).catch(function(){}).then(function(){btn.disabled=false});
  });
  invUp();
  pubSync();
  relist=list;
  verInto($('#nxVer'),'');
  if(navigator.serviceWorker)navigator.serviceWorker.getRegistration().then(function(r){
    const e=$('#nxUp');
    if(!e||!r)return;
    const w=!!(r.waiting||r.installing);
    e.classList.toggle('warn',w);
    $('span',e).textContent=T(w?'Yeni sürüm':'Son Sürüm');
    e.classList.remove('off');
  }).catch(function(){});
  pushInto($('#kvPush'),true);
  bindLive();
  updNet();
  list();status();
  }
})();
