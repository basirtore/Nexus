'use strict';
/* panel/video.js · Uygulamalar ekranında tanıtım ve nasıl kullanılır videosu yükle / değiştir / sil. panel.js: vidRow, vidLoad, vidBusy */
(function(){
  let data=null,askFn=null,bound=false;
  /* yuva = tür (v/h) × dil; dil listesi sunucudan (data.langs) gelir */
  const up={};   /* tür+dil+id → yüzde (yüklenenler) */
  /* v = tanıtım, h = nasıl kullanılır: list = /api/video alanı, prop = uygulama alanı */
  const KIND={
    v:{list:'videos',prop:'video',label:'Tanıtım videosu',del:'"{name}" tanıtım videosu kalıcı olarak silinir.'},
    h:{list:'howto',prop:'howto',label:'Nasıl kullanılır videosu',del:'"{name}" nasıl kullanılır videosu kalıcı olarak silinir.'}
  };
  const q=function(k,l){return (k==='h'?'k=h&':'')+(l===data.langs[0]?'':'l='+l+'&')};
  const mb=function(n){return n<1e9?(n/1e6).toFixed(n&&n<1e7?1:0)+' MB':(n/1e9).toFixed(2)+' GB'};
  const btn=function(a,t,c){return '<button class="btn btn-sec'+(c||'')+'" type="button" data-vid-act="'+a+'">'+t+'</button>'};
  function inner(id,k,l){
    const f=data[KIND[k].list][l][id],p=up[k+l+id];
    if(p!=null)return '<progress max="100" value="'+p+'"></progress><b>%'+p+'</b>';
    const a=APPS.find(function(x){return x.id===id});
    const see=f?'<button class="btn btn-sec" type="button" data-act="video"'+(k==='h'?' data-howto':'')+' data-src="/v/'+encodeURIComponent(id)+'?'+q(k,l)+'v='+f.v+'" data-name="'+esc(a?a.name:id)+'">'+T('İzle')+'</button>':'';
    return '<span>'+T(KIND[k].label)+' · '+esc(nxLangName(l))+(f?' · '+mb(f.size):'')+'</span>'+see
      +btn('pick',T(f?'Değiştir':'Video yükle'))+(f?btn('del',T('Sil'),' lk-del'):'')
      +'<input type="file" accept="video/mp4,.mp4" hidden>';
  }
  window.vidRow=function(it){
    if(!data||!it.id||!it.show)return '';
    return ['v','h'].map(function(k){return data.langs.map(function(l){
      return '<div class="wk-vid" data-vid="'+esc(it.id)+'" data-kind="'+k+'" data-vlang="'+l+'">'+inner(it.id,k,l)+'</div>';
    }).join('')}).join('');
  };
  window.vidBusy=function(){return Object.keys(up).length>0};
  function paint(id,k,l){const e=$('[data-vid="'+id+'"][data-kind="'+k+'"][data-vlang="'+l+'"]');if(e)e.innerHTML=inner(id,k,l)}
  function paintAll(){
    let use=$('#vidUse');
    const list=$('#wkList');
    if(!use&&list){use=document.createElement('p');use.id='vidUse';use.className='vid-use';list.parentNode.insertBefore(use,list)}
    if(use)use.textContent=T('Video alanı: {u} / 1 GB',{u:mb(data.used)});
    $$('.wk-card').forEach(function(c){
      $$('.wk-vid',c).forEach(function(r){paint(r.dataset.vid,r.dataset.kind,r.dataset.vlang)});
    });
  }
  /* Yükleme/silme sonrası: toplam alan, satır ve Önizleme kartı yerelde güncellenir (KV okuması ~1 dk geriden gelebilir) */
  function refresh(id,k,l){
    const many=KIND[k].prop+'s',p=KIND[k].prop;
    data.used=['videos','howto'].reduce(function(t,list){return data.langs.reduce(function(s,g){return Object.keys(data[list][g]).reduce(function(n,i){return n+data[list][g][i].size},s)},t)},0);
    const by={};
    data.langs.forEach(function(g){const f=data[KIND[k].list][g][id];if(f)by[g]='/v/'+id+'?'+q(k,g)+'v='+f.v});
    APPS.forEach(function(a){
      if(a.id!==id)return;
      const first=by[Object.keys(by)[0]];
      if(first){a[p]=first;a[many]=by}else{delete a[p];delete a[many]}
    });
    paint(id,k,l);paintAll();renderApps();liveApply(document);
  }
  function send(id,k,l,file){
    if(!/\.mp4$/i.test(file.name)&&file.type!=='video/mp4'){toast(T('Yalnız MP4 yüklenebilir'),'err');return}
    if(file.size>data.max){toast(T('Dosya 95 MB sınırını aşıyor'),'err');return}
    up[k+l+id]=0;paint(id,k,l);
    upload(id,k,l,file).then(function(v){
      data[KIND[k].list][l][id]={v:v,size:file.size};
      toast(T('Video yüklendi'),'ok');vib(12);
    }).catch(function(e){toast(Ts(e.message||'Video yüklenemedi'),'err')}).then(function(){
      delete up[k+l+id];refresh(id,k,l);
    });
  }
  /* Parça parça gönderir (XHR: yükleme ilerlemesi için), sonunda yayına alır */
  function upload(id,k,l,file){
    const v=Date.now(),url='/api/video/'+encodeURIComponent(id)+'?'+q(k,l)+'v='+v+'&size='+file.size,n=Math.ceil(file.size/data.part);
    function req(method,u,body,from){
      return new Promise(function(ok,no){
        const x=new XMLHttpRequest();
        x.open(method,u);
        if(body){
          x.setRequestHeader('content-type','application/octet-stream');
          x.upload.onprogress=function(e){up[k+l+id]=Math.min(99,Math.round((from+e.loaded)/file.size*100));paint(id,k,l)};
        }
        x.onloadend=function(){
          if(x.status===200)return ok();
          let j={};try{j=JSON.parse(x.responseText)}catch(e){}
          no(new Error(j.e||'Video yüklenemedi'));
        };
        x.send(body||null);
      });
    }
    let p=Promise.resolve();
    for(let i=0;i<n;i++)p=p.then(function(){return req('PUT',url+'&i='+i,file.slice(i*data.part,(i+1)*data.part),i*data.part)});
    return p.then(function(){return req('POST',url)}).then(function(){return v});
  }
  function bind(){
    bound=true;
    document.addEventListener('click',function(e){
      const b=e.target.closest('[data-vid-act]');
      if(!b)return;
      const row=b.closest('[data-vid]'),id=row.dataset.vid,k=row.dataset.kind,l=row.dataset.vlang;
      if(b.dataset.vidAct==='pick'){$('input',row).click();return}
      const nm=$('.wk-nm',row.parentNode).firstChild.textContent;
      askFn({t:T('Video silinsin mi?'),d:T(KIND[k].del,{name:nm})+' ('+nxLangName(l)+')',bad:1}).then(function(y){
        if(!y)return;
        fetch('/api/video/'+encodeURIComponent(id)+'?'+q(k,l),{method:'DELETE'}).then(function(r){
          if(!r.ok)throw 0;
          delete data[KIND[k].list][l][id];toast(T('Video silindi'),'ok');refresh(id,k,l);
        }).catch(function(){toast(T('Video silinemedi'),'err')});
      });
    });
    document.addEventListener('change',function(e){
      const row=e.target.closest('[data-vid]');
      if(!row||e.target.type!=='file')return;
      e.stopPropagation();   /* "kaydedilmemiş değişiklik" dinleyicisine gitmesin */
      const f=e.target.files[0];
      if(f)send(row.dataset.vid,row.dataset.kind,row.dataset.vlang,f);
    },true);
    window.addEventListener('beforeunload',function(e){if(vidBusy()){e.preventDefault();e.returnValue=''}});
  }
  window.vidLoad=function(ask,items){
    askFn=ask;
    if(!bound)bind();
    fetch('/api/video',{cache:'no-store'}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.e);return j})}).then(function(j){
      data=j;
      /* satırlar ilk çizimde video bilgisi yokken çizildi: şimdi ekle */
      $$('.wk-card').forEach(function(c){
        const it=items().find(function(x){return x.w===c.dataset.w});
        if(it&&!$('.wk-vid',c))c.insertAdjacentHTML('beforeend',vidRow(it));
      });
      paintAll();
    }).catch(function(e){
      const list=$('#wkList');
      if(list&&!$('#vidUse'))list.insertAdjacentHTML('beforebegin','<p id="vidUse" class="wk-err">'+esc(Ts(e.message||'Bağlantı hatası'))+'</p>');
    });
  };
})();
