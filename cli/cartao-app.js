/* R-301: app do cartão — cada cartão instala com o NOME dele (na tarja amarela do ícone e no nome do app). Tudo no navegador: sem servidor novo.
   Chame CartaoApp.montar({ nome, slug }) depois que o cartão carrega. */
(function(){
  'use strict';
  var BASES = { any:{ src:'/icon-512.png?v=6', box:[172, 338, 354, 398], fs:26 }, maskable:{ src:'/icon-maskable-512.png?v=6', box:[190, 322, 336, 372], fs:21 } };
  function img(src){ return new Promise(function(ok, no){ var i = new Image(); i.onload = function(){ ok(i); }; i.onerror = no; i.src = src; }); }
  function desenhar(base, texto, tam){
    return img(base.src).then(function(im){
      var c = document.createElement('canvas'); c.width = c.height = 512; var g = c.getContext('2d'); g.drawImage(im, 0, 0, 512, 512);
      var x0 = base.box[0], x1 = base.box[1], y0 = base.box[2], y1 = base.box[3];
      var col = g.getImageData(x0 - 8, y0, 1, y1 - y0).data;   // copia a cor da tarja, linha a linha, para apagar o texto antigo
      for(var y = 0; y < y1 - y0; y++){ g.fillStyle = 'rgb(' + col[y * 4] + ',' + col[y * 4 + 1] + ',' + col[y * 4 + 2] + ')'; g.fillRect(x0, y0 + y, x1 - x0, 1); }
      var fs = base.fs, fam = 'bold FS "DejaVu Serif", Georgia, "Times New Roman", serif';
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#4D0223';
      do { g.font = fam.replace('FS', fs + 'px'); fs -= 1; } while(g.measureText(texto).width > (x1 - x0) - 10 && fs > 10);
      g.fillText(texto, (x0 + x1) / 2, (y0 + y1) / 2 + 1);
      if(tam === 512) return c.toDataURL('image/png');
      var p = document.createElement('canvas'); p.width = p.height = tam; p.getContext('2d').drawImage(c, 0, 0, tam, tam); return p.toDataURL('image/png');
    });
  }
  function montar(o){
    try{ if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function(){}); }catch(e){}   /* R-302: instalável como app */
    try{
      var nome = String(o.nome || '').trim(), slug = String(o.slug || '').trim(); if(!nome || !slug) return;
      var curto = nome.split(/\s+/)[0].toUpperCase();
      var raiz = location.origin, inicio = raiz + '/' + encodeURIComponent(slug);
      Promise.all([ desenhar(BASES.any, curto, 512), desenhar(BASES.any, curto, 192), desenhar(BASES.maskable, curto, 512), desenhar(BASES.maskable, curto, 192) ]).then(function(r){
        var man = { name:nome + ' · Vilaça Joias', short_name:nome.split(/\s+/)[0], id:inicio, start_url:inicio, scope:raiz + '/', display:'standalone', background_color:'#550127', theme_color:'#550127', lang:'pt-BR',
          icons:[ { src:r[1], sizes:'192x192', type:'image/png', purpose:'any' }, { src:r[0], sizes:'512x512', type:'image/png', purpose:'any' }, { src:r[3], sizes:'192x192', type:'image/png', purpose:'maskable' }, { src:r[2], sizes:'512x512', type:'image/png', purpose:'maskable' } ] };
        var l = document.querySelector('link[rel=manifest]') || document.head.appendChild(Object.assign(document.createElement('link'), { rel:'manifest' }));
        l.href = URL.createObjectURL(new Blob([JSON.stringify(man)], { type:'application/manifest+json' }));
        var a = document.querySelector('link[rel=apple-touch-icon]') || document.head.appendChild(Object.assign(document.createElement('link'), { rel:'apple-touch-icon' }));
        a.removeAttribute('sizes'); a.href = r[0];
        var t = document.querySelector('meta[name=apple-mobile-web-app-title]') || document.head.appendChild(Object.assign(document.createElement('meta'), { name:'apple-mobile-web-app-title' })); t.content = nome.split(/\s+/)[0];
      }).catch(function(){});
    }catch(e){}
  }
  window.CartaoApp = { montar:montar };
})();
