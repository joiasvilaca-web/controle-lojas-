/* R-306: compartilhar produto/promoção (menu do celular; sem menu, abre o WhatsApp). Só monta o link e o texto — não envia nada sozinho. */
(function(){
  function abs(u){ try { return new URL(u, location.origin).href; } catch(e){ return location.origin; } }
  function enviar(o){
    var url = abs(o.url || location.href), texto = (o.texto || o.titulo || 'Vilaça Joias');
    var dados = { title:o.titulo || 'Vilaça Joias', text:texto, url:url };
    if(navigator.share){ return navigator.share(dados).catch(function(){}); }
    window.open('https://wa.me/?text=' + encodeURIComponent(texto + '\n' + url), '_blank', 'noopener');
  }
  var ICONE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/></svg>';
  /* botão redondo (dentro de cartões que são link) */
  function redondo(o){
    var b = document.createElement('span'); b.className = 'cp-share'; b.setAttribute('role', 'button'); b.setAttribute('tabindex', '0'); b.setAttribute('aria-label', 'Compartilhar'); b.innerHTML = ICONE;
    function ir(ev){ ev.preventDefault(); ev.stopPropagation(); enviar(typeof o === 'function' ? o() : o); }
    b.addEventListener('click', ir); b.addEventListener('keydown', function(ev){ if(ev.key === 'Enter' || ev.key === ' ') ir(ev); });
    return b;
  }
  /* botão de texto "Compartilhar" */
  function texto(o, classe){
    var b = document.createElement('button'); b.type = 'button'; b.className = (classe || 'cp-share-bt'); b.innerHTML = ICONE + '<span>Compartilhar</span>';
    b.addEventListener('click', function(){ enviar(typeof o === 'function' ? o() : o); });
    return b;
  }
  var st = document.createElement('style');
  st.textContent = '.cp-share{position:absolute;right:8px;top:8px;z-index:3;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:rgba(255,253,248,.94);color:#5A1633;box-shadow:0 4px 10px -4px rgba(58,14,33,.6);cursor:pointer}' +
    '.cp-share:active{transform:scale(.94)}' +
    '.cp-share-bt{display:flex;align-items:center;justify-content:center;gap:8px;min-height:48px;width:100%;margin-top:10px;border-radius:24px;border:2px solid #0B6B4F;background:#fff;color:#0B6B4F;font:700 15px Figtree,system-ui,sans-serif;cursor:pointer}';
  document.head.appendChild(st);
  window.Compartilhar = { enviar:enviar, redondo:redondo, texto:texto };
})();
