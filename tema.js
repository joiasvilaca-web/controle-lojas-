/* tema.js — tema claro / escuro do app (carregar no <head>, antes do CSS da página, para não piscar).
 * Preferência em localStorage 'vilaca_tema': 'claro' (padrão) | 'escuro' | 'auto' (segue o aparelho).
 * Todas as telas abertas (shell e módulos nos iframes) mudam juntas: o evento 'storage' avisa os outros documentos.
 *   VilacaTema.get()  → preferência salva     VilacaTema.set('escuro')  → grava e aplica
 *   VilacaTema.efetivo() → 'light' | 'dark'
 */
(function(){
  var CHAVE = 'vilaca_tema';
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function get(){ try{ return localStorage.getItem(CHAVE) || 'claro'; }catch(e){ return 'claro'; } }
  function efetivo(){ var p = get(); return (p === 'escuro' || (p === 'auto' && mq && mq.matches)) ? 'dark' : 'light'; }
  function corStatus(t){
    if(window.top !== window) return;
    try{ var m = document.querySelector('meta[name="theme-color"]'); if(m) m.setAttribute('content', (t||efetivo()) === 'dark' ? '#122130' : '#FFFFFF'); }catch(e){}
  }
  function aplicar(){
    var t = efetivo(), h = document.documentElement;
    h.setAttribute('data-theme', t);
    h.style.colorScheme = t;
    // 05/11: barra de status do celular (Android/PWA) na mesma cor do cabeçalho do app, clara ou escura conforme o tema
    corStatus(t);
    try{ document.dispatchEvent(new CustomEvent('vilaca-tema', { detail:{ tema:t, preferencia:get() } })); }catch(e){}
  }
  function set(v){
    try{ localStorage.setItem(CHAVE, v); }catch(e){}
    aplicar();
    // iframes do mesmo site também (o 'storage' não dispara no próprio documento)
    try{ for(var i = 0; i < window.frames.length; i++){ var f = window.frames[i]; if(f.VilacaTema) f.VilacaTema.aplicar(); } }catch(e){}
  }
  aplicar();
  document.addEventListener('DOMContentLoaded', function(){ corStatus(); });
  window.addEventListener('storage', function(e){ if(e.key === CHAVE) aplicar(); });
  if(mq){ try{ mq.addEventListener('change', aplicar); }catch(e){ try{ mq.addListener(aplicar); }catch(e2){} } }
  window.VilacaTema = { get:get, set:set, efetivo:efetivo, aplicar:aplicar };
})();

/* Teclado do celular: só abre quando a pessoa toca num campo de digitar.
 * Em aparelho de toque, focus() feito pelo código (leitor de código de barras do computador, "foco no primeiro campo" ao abrir
 * módulo/aba/popup, autofocus) é ignorado em campos de texto. O toque direto no campo continua funcionando, e o código ainda pode
 * devolver o foco logo depois de a pessoa digitar (listas que se redesenham a cada letra, Enter que pula de campo).
 * No computador (mouse/teclado, leitor USB) nada muda. */
(function(){
  var mm = window.matchMedia;
  // Celular/tablet pequeno: toque como entrada principal, ou tela pequena com toque (alguns aparelhos dizem ter "mouse" por causa de caneta/Samsung DeX).
  // Notebook com tela de toque (ponteiro principal = mouse e tela grande) fica de fora: lá o leitor de código continua valendo.
  function modoToque(){
    var toque = (navigator.maxTouchPoints || 0) > 0 || ('ontouchstart' in window);
    if(!toque) return false;
    if(mm && mm('(pointer: coarse)').matches) return true;
    var menor = Math.min(screen.width || 9999, screen.height || 9999);
    return menor <= 600;
  }
  if(!modoToque()) return;
  var TIPOS = /^(text|search|email|tel|url|password|number|)$/i;
  var ultToque = { el:null, t:0 }, ultDigitou = 0;
  function digitavel(el){
    if(!el || el.nodeType !== 1) return false;
    if(el.tagName === 'TEXTAREA') return true;
    if(el.tagName === 'INPUT') return TIPOS.test(el.getAttribute('type') || 'text');
    return !!el.isContentEditable;
  }
  function permitido(el){
    var agora = Date.now();
    if(agora - ultDigitou < 1500) return true;                       // acabou de digitar: o código pode devolver o foco
    if(agora - ultToque.t < 800 && ultToque.el){                     // o toque foi no próprio campo (ou no rótulo dele)
      if(ultToque.el === el || el.contains(ultToque.el)) return true;
      var lb = ultToque.el.closest && ultToque.el.closest('label');
      if(lb && el.labels && Array.prototype.indexOf.call(el.labels, lb) >= 0) return true;
    }
    return false;
  }
  document.addEventListener('pointerdown', function(e){ ultToque = { el:e.target, t:Date.now() }; }, true);
  document.addEventListener('touchstart', function(e){ ultToque = { el:e.target, t:Date.now() }; }, true);
  document.addEventListener('keydown', function(){ ultDigitou = Date.now(); }, true);
  document.addEventListener('input', function(){ ultDigitou = Date.now(); }, true);
  var original = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function(){
    if(digitavel(this) && !permitido(this)) return;
    return original.apply(this, arguments);
  };
  ['select','setSelectionRange'].forEach(function(nome){
    [HTMLInputElement, HTMLTextAreaElement].forEach(function(C){
      var o = C.prototype[nome]; if(!o) return;
      C.prototype[nome] = function(){
        if(document.activeElement !== this && !permitido(this)){
          // sem foco e sem toque: não deixa o navegador focar por trás
          return;
        }
        return o.apply(this, arguments);
      };
    });
  });
  // autofocus do HTML e qualquer outro caminho: se o campo ganhou foco sem toque, solta.
  document.addEventListener('focusin', function(e){
    var el = e.target;
    if(digitavel(el) && !permitido(el)){ try{ el.blur(); }catch(x){} }
  }, true);
})();

/* 06/11: Fileiras que rolam de lado (abas, filtros em "chip", ícones do CHAT, tabelas largas) — no celular e em janela estreita
 * não havia sinal de que tinha mais coisa à direita. Agora a borda do lado que ainda tem conteúdo fica esmaecida
 * (classes .rola-dir / .rola-esq, CSS no tema.css) e, ao tocar numa aba, ela rola para ficar inteira na tela.
 * Automático: vale para qualquer elemento com overflow-x auto/scroll que de fato passa da largura. */
(function(){
  var marcados = new Set(), agendado = 0;
  function atualizar(el){
    var max = el.scrollWidth - el.clientWidth;
    var tem = max > 4;
    el.classList.toggle('rola-dir', tem && el.scrollLeft < max - 4);
    el.classList.toggle('rola-esq', tem && el.scrollLeft > 4);
  }
  function varrer(){
    agendado = 0;
    var todos = document.body ? document.body.getElementsByTagName('*') : [];
    for(var i = 0; i < todos.length; i++){
      var el = todos[i];
      if(el.clientWidth === 0 || el.scrollWidth <= el.clientWidth + 4){ if(marcados.has(el)) atualizar(el); continue; }
      var ox = getComputedStyle(el).overflowX;
      if(ox !== 'auto' && ox !== 'scroll') continue;
      if(!marcados.has(el)){
        marcados.add(el);
        if(getComputedStyle(el).position==='static') el.style.position='relative';   // filho absoluto (ex.: .sr-only) não escapa da rolagem e alarga a página no tablet
        el.addEventListener('scroll', function(){ atualizar(this); }, { passive:true });
      }
      atualizar(el);
    }
  }
  function agendar(){ if(!agendado) agendado = setTimeout(varrer, 250); }
  function iniciar(){
    varrer();
    try{ new MutationObserver(agendar).observe(document.body, { childList:true, subtree:true }); }catch(e){}
    window.addEventListener('resize', agendar);
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
  // aba tocada (ou que virou ativa) rola para ficar inteira dentro da fileira
  document.addEventListener('click', function(e){
    var b = e.target && e.target.closest && e.target.closest('button,a,[role=tab]');
    if(!b) return;
    var p = b.parentElement;
    while(p && p !== document.body){ if(marcados.has(p)) break; p = p.parentElement; }
    if(!p || p === document.body || p.clientHeight > 140) return;   // só fileiras (não tabelas inteiras)
    setTimeout(function(){
      var r = b.getBoundingClientRect(), rp = p.getBoundingClientRect();
      if(r.left < rp.left + 8) p.scrollBy({ left: r.left - rp.left - 24, behavior:'smooth' });
      else if(r.right > rp.right - 8) p.scrollBy({ left: r.right - rp.right + 24, behavior:'smooth' });
    }, 30);
  }, true);
})();

/* 24/11: aviso do SISTEMA (toast de cada tela, dentro do iframe) avisa o shell (Vilacinha) pra não aparecer
 * encavalado por cima — o aviso do sistema tem prioridade. Cada tela toca seu toast do jeito dela (classe
 * "show" ou style.display); aqui só repassamos pro shell QUE algo apareceu, sem mexer em nada da tela em si. */
(function(){
  if(window.top === window) return;   // só dentro de iframe de módulo — o shell já cuida do próprio toast direto
  function pareceToast(el){ var id = (el.id||''), cl = (el.className && el.className.toString()) || ''; return /toast/i.test(id) || /toast/i.test(cl); }
  function ativo(el){ try{ if(el.classList && el.classList.contains('show')) return true; return (el.style && el.style.display) === 'block'; }catch(e){ return false; } }
  function avisarShell(){ try{ window.top.postMessage({ type:'vilacaToastSistema' }, '*'); }catch(e){} }
  function ligarObservador(){
    if(!document.body || typeof MutationObserver === 'undefined') return;
    new MutationObserver(function(muts){
      muts.forEach(function(m){ if(pareceToast(m.target) && ativo(m.target)) avisarShell(); });
    }).observe(document.body, { attributes:true, attributeFilter:['class','style'], subtree:true });
  }
  if(document.body) ligarObservador(); else document.addEventListener('DOMContentLoaded', ligarObservador);
})();

/* R-257: trava LEVE do inspecionar nas telas da gestão (botão direito, F12, Ctrl+Shift+I/J/C, Ctrl+U).
   Não é segurança (toda regra é conferida no servidor); só inibe curiosidade. Para liberar neste aparelho: abrir qualquer tela com ?dev=1 (diretoria). */
(function(){
  try{
    if (new URLSearchParams(location.search).get('dev')==='1') { localStorage.setItem('vilaca_dev','1'); }
    if (localStorage.getItem('vilaca_dev')==='1') return;
  }catch(e){}
  var bloq = function(e){ e.preventDefault(); e.stopPropagation(); return false; };
  document.addEventListener('contextmenu', bloq, true);
  document.addEventListener('keydown', function(e){
    var k = (e.key||'').toUpperCase();
    if (k==='F12' || (e.ctrlKey && e.shiftKey && (k==='I'||k==='J'||k==='C')) || (e.ctrlKey && k==='U') || (e.metaKey && e.altKey && (k==='I'||k==='J'||k==='C'))) return bloq(e);
  }, true);
})();
