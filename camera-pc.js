/* R-395 (28/12, Felipe): no computador o navegador ignora "capture" e abre os arquivos. Aqui o "Tirar foto" abre a webcam (ex.: Logitech)
 * e entrega a foto ao mesmo campo, então a tela trata como um arquivo escolhido. Celular e tablet continuam com a câmera do aparelho. */
(function(){
  'use strict';
  var ua = navigator.userAgent || '';
  var movel = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if(movel) return;
  var CHAVE = 'vilaca_webcam', liberado = null, aberto = null;
  function lembrar(v){ try{ if(v === undefined) return localStorage.getItem(CHAVE) || ''; localStorage.setItem(CHAVE, v); }catch(e){} return ''; }
  function abrir(input){
    if(aberto) return;
    var fundo = document.createElement('div'); fundo.id = 'camPc'; fundo.setAttribute('role', 'dialog'); fundo.setAttribute('aria-modal', 'true'); fundo.setAttribute('aria-label', 'Tirar foto');
    fundo.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(20,8,14,.88);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:14px;';
    fundo.innerHTML = '<video id="camPcVideo" autoplay playsinline muted style="max-width:100%;max-height:68vh;min-width:280px;background:#000;border-radius:10px"></video>'
      + '<div id="camPcAviso" role="status" style="color:#fff;font:14px sans-serif;text-align:center">Abrindo a câmera…</div>'
      + '<select id="camPcLista" aria-label="Câmera" style="padding:8px;border-radius:8px;max-width:100%" hidden></select>'
      + '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center"><button type="button" class="btn btn-accent" id="camPcTirar" disabled>Tirar foto</button>'
      + '<button type="button" class="btn btn-ghost" id="camPcArquivo" style="background:#fff">Escolher arquivo</button><button type="button" class="btn btn-ghost" id="camPcFechar" style="background:#fff">Cancelar</button></div>';
    document.body.appendChild(fundo);
    var video = fundo.querySelector('#camPcVideo'), aviso = fundo.querySelector('#camPcAviso'), lista = fundo.querySelector('#camPcLista'), tirar = fundo.querySelector('#camPcTirar');
    var stream = null, fechado = false;
    // código do bloqueio, para saber se é o site, o Chrome ou o Windows que está recusando
    function detalhar(e){
      var cod = String((e && e.name) || 'erro') + ': ' + String((e && e.message) || '');
      function escrever(estado){ var d = document.createElement('div'); d.id = 'camPcCodigo'; d.style.cssText = 'opacity:.75;font-size:12px;margin-top:6px';
        d.textContent = 'Código: ' + cod + (estado ? ' · Chrome: ' + estado : ''); aviso.appendChild(d); }
      try{ navigator.permissions.query({ name:'camera' }).then(function(p){ escrever(p.state); }, function(){ escrever(''); }); }catch(x){ escrever(''); }
    }
    function parar(){ if(stream){ stream.getTracks().forEach(function(t){ t.stop(); }); stream = null; } }
    function fechar(){ fechado = true; parar(); fundo.remove(); aberto = null; document.removeEventListener('keydown', tecla, true); }
    function tecla(e){ if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); fechar(); } }
    aberto = fechar; document.addEventListener('keydown', tecla, true);
    function ligar(id){
      parar(); tirar.disabled = true;
      var base = { width:{ ideal:1920 }, height:{ ideal:1080 } };
      if(id) base.deviceId = { exact:id };
      return navigator.mediaDevices.getUserMedia({ video:base, audio:false }).then(function(s){
        if(fechado){ s.getTracks().forEach(function(t){ t.stop(); }); return; }
        stream = s; video.srcObject = s; aviso.textContent = ''; tirar.disabled = false;
        var p = video.play(); if(p && p.catch) p.catch(function(){});
        return navigator.mediaDevices.enumerateDevices().then(function(ds){
          var cams = ds.filter(function(d){ return d.kind === 'videoinput'; });
          var atual = s.getVideoTracks()[0].getSettings().deviceId;
          var logi = cams.filter(function(c){ return /logi|c9\d\d|brio/i.test(c.label); })[0];
          if(!id && logi && logi.deviceId !== atual && !lembrar()) return ligar(logi.deviceId);
          lista.innerHTML = '';
          cams.forEach(function(c, i){ var o = document.createElement('option'); o.value = c.deviceId; o.textContent = c.label || ('Câmera ' + (i + 1)); lista.appendChild(o); });
          lista.value = atual; lista.hidden = cams.length < 2;
        });
      }).catch(function(e){
        if(id){ return ligar(''); }   // a câmera lembrada não está mais ligada
        aviso.textContent = e && e.name === 'NotAllowedError' ? 'A câmera está bloqueada. Clique no ícone ao lado do endereço, libere a Câmera e tente de novo.'
          : 'Não achei uma câmera livre. Confira o cabo e feche outros programas que usam a câmera.';
        detalhar(e);
      });
    }
    lista.onchange = function(){ lembrar(lista.value); ligar(lista.value); };
    fundo.querySelector('#camPcFechar').onclick = fechar;
    fundo.querySelector('#camPcArquivo').onclick = function(){ fechar(); liberado = input; input.click(); };
    tirar.onclick = function(){
      if(!video.videoWidth) return;
      tirar.disabled = true;
      var c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0);
      c.toBlob(function(b){
        if(!b){ aviso.textContent = 'Não consegui tirar a foto. Tente de novo.'; tirar.disabled = false; return; }
        var dt = new DataTransfer(); dt.items.add(new File([b], 'webcam_' + Date.now() + '.jpg', { type:'image/jpeg' }));
        fechar(); input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles:true }));
      }, 'image/jpeg', 0.92);
    };
    if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) aviso.textContent = 'Este navegador não abre a câmera aqui.';
    else ligar(lembrar());
  }
  document.addEventListener('click', function(e){
    var i = e.target;
    if(!i || i.tagName !== 'INPUT' || i.type !== 'file' || !i.hasAttribute('capture')) return;
    if(liberado === i){ liberado = null; return; }
    e.preventDefault(); abrir(i);
  }, true);
})();
