'use strict';
/* panel/video.js · Uygulamalar ekranında tanıtım videosu yükle / değiştir / sil. panel.js: vidRow, vidLoad, vidBusy */
(function(){
  let data=null,askFn=null,bound=false;
  const up={};   /* id → yüzde (yüklenenler) */
  const mb=function(n){return n<1e9?(n/1e6).toFixed(n&&n<1e7?1:0)+' MB':(n/1e9).toFixed(2)+' GB'};
  const btn=function(a,t,c){return '<button class="btn btn-sec'+(c||'')+'" type="button" data-vid-act="'+a+'">'+t+'</button>'};
  function inner(id){
    const f=data.videos[id];
    if(up[id]!=null)return '<progress max="100" value="'+up[id]+'"></progress><b>%'+up[id]+'</b>';
    return '<span>'+T('Tanıtım videosu')+(f?' · '+mb(f.size):'')+'</span>'
      +btn('pick',T(f?'Değiştir':'Video yükle'))+(f?btn('del',T('Sil'),' lk-del'):'')
      +'<input type="file" accept="video/mp4,.mp4" hidden>';
  }
  window.vidRow=function(it){
    return data&&it.id&&it.show?'<div class="wk-vid" data-vid="'+esc(it.id)+'">'+inner(it.id)+'</div>':'';
  };
  window.vidBusy=function(){return Object.keys(up).length>0};
  function paint(id){const e=$('[data-vid="'+id+'"]');if(e)e.innerHTML=inner(id)}
  function paintAll(){
    let use=$('#vidUse');
    const list=$('#wkList');
    if(!use&&list){use=document.createElement('p');use.id='vidUse';use.className='vid-use';list.parentNode.insertBefore(use,list)}
    if(use)use.textContent=T('Video alanı: {u} / 10 GB',{u:mb(data.used)});
    $$('.wk-card').forEach(function(c){
      const old=$('.wk-vid',c);
      if(old)paint(old.dataset.vid);
    });
  }
  /* Yükleme/silme sonrası: toplam alan, satır ve Önizleme kartı tazelenir */
  function refresh(){
    return Promise.all([fetch('/api/video',{cache:'no-store'}).then(function(r){return r.ok?r.json():null}),loadApps()]).then(function(x){
      if(x[0]){data=x[0];paintAll()}
      renderApps();liveApply(document);
    }).catch(function(){});
  }
  function send(id,file){
    if(!/\.mp4$/i.test(file.name)&&file.type!=='video/mp4'){toast(T('Yalnız MP4 yüklenebilir'),'err');return}
    if(file.size>data.max){toast(T('Dosya 95 MB sınırını aşıyor'),'err');return}
    up[id]=0;paint(id);
    const x=new XMLHttpRequest();
    x.open('PUT','/api/video/'+encodeURIComponent(id));
    x.setRequestHeader('content-type','video/mp4');
    x.upload.onprogress=function(e){if(e.lengthComputable){up[id]=Math.round(e.loaded/e.total*100);paint(id)}};
    x.onloadend=function(){
      delete up[id];
      let j={};try{j=JSON.parse(x.responseText)}catch(e){}
      if(x.status===200){toast(T('Video yüklendi'),'ok');vib(12)}
      else toast(Ts(j.e||'Video yüklenemedi'),'err');
      paint(id);refresh();
    };
    x.send(file);
  }
  function bind(){
    bound=true;
    document.addEventListener('click',function(e){
      const b=e.target.closest('[data-vid-act]');
      if(!b)return;
      const row=b.closest('[data-vid]'),id=row.dataset.vid;
      if(b.dataset.vidAct==='pick'){$('input',row).click();return}
      const nm=$('.wk-nm',row.parentNode).firstChild.textContent;
      askFn({t:T('Video silinsin mi?'),d:T('"{name}" tanıtım videosu kalıcı olarak silinir.',{name:nm}),bad:1}).then(function(y){
        if(!y)return;
        fetch('/api/video/'+encodeURIComponent(id),{method:'DELETE'}).then(function(r){
          if(!r.ok)throw 0;
          toast(T('Video silindi'),'ok');refresh();
        }).catch(function(){toast(T('Video silinemedi'),'err')});
      });
    });
    document.addEventListener('change',function(e){
      const row=e.target.closest('[data-vid]');
      if(!row||e.target.type!=='file')return;
      e.stopPropagation();   /* "kaydedilmemiş değişiklik" dinleyicisine gitmesin */
      const f=e.target.files[0];
      if(f)send(row.dataset.vid,f);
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
      if(list&&!$('#vidUse'))list.insertAdjacentHTML('beforebegin','<p id="vidUse" class="wk-err">'+esc(Ts(e.message||'Video deposu bağlı değil'))+'</p>');
    });
  };
})();
