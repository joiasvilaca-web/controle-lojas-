/* R-308 (13/12, Felipe): o Vilacinha de volta para o cliente — tela inicial, loja, live e Área do cliente.
   Bolinha com o rosto (arrasta, fecha no ×), assuntos prontos (sem IA) e pergunta escrita pela função pública vilacinha-cliente (com limite diário).
   Não envia mensagem a ninguém e não guarda a conversa. */
(function(){
  if (window.Vilacinha) return;
  var eu = document.currentScript, TELA = (eu && eu.getAttribute('data-tela')) || 'home';
  var INSTA = 'https://www.instagram.com/vilacajoias/';
  var aberto = false, HIST = [];
  function esc(t){ return String(t == null ? '' : t).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  var ONDE = {
    home:'Você está na tela inicial. Aqui tem a promoção, o Compre On Line, a Live, o Orçamento On Line, os Grupos de ofertas e as nossas lojas. É só tocar no que quiser.',
    loja:'Você está na loja on-line. Toque numa joia para ver os detalhes e em "Adicionar à sacola" para comprar. O pagamento é por Pix ou cartão.',
    live:'Você está na página da live. O vídeo fica em cima e as peças liberadas aparecem embaixo. Toque em "Comprar": a peça fica reservada por 5 minutos para você pagar.',
    conta:'Você está na Área do cliente. Digite seu e-mail ou celular, receba o código e veja seus pedidos e o andamento de cada um.'
  };
  var FAQ = [
    { k:'novo', t:'O que há de novo?', p:/novo|novidade|atualiza|mudou/, r:function(){ return 'Novidades do app:\n1) Tela nova: cara de aplicativo no celular e de site no computador.\n2) Área do cliente com seus pedidos (boneco no topo).\n3) Live com as peças embaixo do vídeo para comprar na hora.\n4) Botão de compartilhar em cada joia e na promoção.\n5) Grupos de ofertas no WhatsApp.\n6) Dá para instalar o app no celular e ativar o aviso de live.'; } },
    { k:'onde', t:'Onde estou?', p:/onde|estou|tela|que pagina/, r:function(){ return ONDE[TELA] || ONDE.home; } },
    { k:'comprar', t:'Como comprar?', p:/compr|sacola|carrinho/, r:function(){ return '1) Em Compre On Line, escolha a categoria e a joia.\n2) Toque em "Adicionar à sacola" e preencha seus dados e a entrega.\n3) Pague no Pix (aprova na hora) ou no cartão.\nDepois é só acompanhar pela <a href="/conta">Área do cliente</a>.'; } },
    { k:'live', t:'Como funciona a live?', p:/live|ao vivo|youtube|fila|reserv/, r:function(){ return 'Na live o vídeo fica em cima e as peças liberadas aparecem embaixo.\nToque em "Comprar": a peça fica reservada por 5 minutos para você pagar, no Pix ou no cartão.\nSe outra pessoa está pagando, você entra na fila (na fila é só Pix) e o Pix aparece sozinho quando chegar a sua vez.\nPeça paga sai da lista. <a href="/live">Abrir a live</a>'; } },
    { k:'grupos', t:'Grupos de ofertas', p:/grupo|oferta|zap|whats/, r:function(){ return 'Nos grupos de WhatsApp da Vilaça as ofertas saem primeiro. Na tela inicial, toque em "Grupos de ofertas" e depois em "Entrar no grupo". <a href="/home.html#/grupos">Ver os grupos</a>'; } },
    { k:'pedido', t:'Meus pedidos', p:/pedido|acompanh|rastrei|minha conta|area do cliente|codigo/, r:function(){ return 'Na <a href="/conta">Área do cliente</a> você entra com e-mail ou celular e um código que chega na hora (sem senha) e vê todos os seus pedidos, com pagamento, nota, envio e entrega.'; } },
    { k:'instalar', t:'Instalar o app', p:/instal|baixar|aplicativo|tela inicial|icone/, r:function(){ return 'No celular, abra vilaca.app no navegador e toque em "Instalar app". Se não aparecer, abra o menu do navegador e escolha "Adicionar à tela inicial". O ícone do cliente tem a palavra APP.'; } },
    { k:'compart', t:'Compartilhar uma joia', p:/compartilh|enviar para|mandar para|link/, r:function(){ return 'Cada joia da loja e a promoção têm um botão redondo de compartilhar. Tocou, abre o menu do celular (ou o WhatsApp) com o link pronto para mandar.'; } },
    { k:'pag', t:'Pix ou cartão?', p:/pix|cart[aã]o|parcel|pagar|pagamento/, r:function(){ return 'Pix: aprova na hora, é só copiar o código ou ler o QR no app do banco.\nCartão de crédito: parcelado; o valor no cartão aparece antes de você confirmar.\nQuem processa é a intermediadora de pagamentos; a loja não guarda os dados do cartão.'; } },
    { k:'medida', t:'Saiba sua medida', p:/medida|aro|tamanho|dedo/, r:function(){ return 'Nos anéis e alianças aparece o botão "Saiba sua medida": ele abre um vídeo curto mostrando como medir o dedo em casa.'; } },
    { k:'orc', t:'Conserto e reforma', p:/consert|reform|orcamento|fabric|solda|polimento/, r:function(){ return 'No <a href="/reforma.html">Orçamento On Line</a> você manda fotos da joia e recebe o orçamento de conserto, reforma ou fabricação. Pode levar na loja ou mandar pelos Correios.'; } },
    { k:'lojas', t:'Lojas e horários', p:/loja|endere|horario|telefone|onde fica/, r:function(){ return 'Em <a href="/home.html#/lojas">Nossas lojas</a> cada loja tem endereço, horário, telefone, fotos e avaliações do Google.'; } },
    { k:'insta', t:'Instagram', p:/insta|rede/, r:function(){ return 'Nossas joias e novidades estão no Instagram: <a href="' + INSTA + '" target="_blank" rel="noopener">@vilacajoias</a>.'; } }
  ];
  function rosto(tam){
    return '<svg class="cp-rosto" width="'+tam+'" height="'+tam+'" viewBox="0 0 64 64" aria-hidden="true">'
      +'<defs><linearGradient id="vlG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a3560"/><stop offset="1" stop-color="#4d1a33"/></linearGradient>'
      +'<clipPath id="vlC"><circle cx="32" cy="32" r="30"/></clipPath></defs>'
      +'<circle cx="32" cy="32" r="31" fill="url(#vlG)" stroke="#d9b26a" stroke-width="2"/>'
      +'<g clip-path="url(#vlC)">'
      +'<path d="M6 64c1-10 10-15 26-15s25 5 26 15z" fill="#1c1c22"/>'
      +'<path d="M25 49l7 8 7-8" fill="#2c2c34"/>'
      +'<path d="M25 49l7 8 7-8" fill="none" stroke="#d9b26a" stroke-width="1.1" stroke-linejoin="round"/>'
      +'<path d="M27.5 43h9v7c-2 2.4-7 2.4-9 0z" fill="#e5b490"/>'
      +'</g>'
      +'<ellipse cx="18.6" cy="34.5" rx="2.2" ry="3.6" fill="#e8b994"/><ellipse cx="45.4" cy="34.5" rx="2.2" ry="3.6" fill="#e8b994"/>'
      +'<path d="M19.2 28.5c0-9.5 5-15 12.8-15s12.8 5.5 12.8 15v8.5c0 7.6-5.3 12.2-12.8 12.2S19.2 44.6 19.2 37z" fill="#f2c9a5"/>'
      +'<path d="M20.5 40c1 6.6 5.4 9.8 11.5 9.8S42.5 46.6 43.5 40c-2.6 4.6-6.4 6.5-11.5 6.5S23.1 44.6 20.5 40z" fill="#3a2a24" opacity=".16"/>'
      +'<path d="M18.4 31c-.9-9.4 3.6-17.6 13.8-17.6 9.6 0 14.8 6 13.4 17.6-.8-4.8-2.6-7.6-5.2-9.4-5 1.8-12 1.6-17.5-1.6-2.4 2.4-3.9 5.6-4.5 11z" fill="#2a1b17"/>'
      +'<path d="M22.4 19.4c3-4.2 8.4-6.4 14.6-5.6 4.4.6 7.6 2.6 9 5.6-5-2.4-10.6-2.2-15.6-.4-3.2 1.2-5.8 2.4-8 .4z" fill="#3a2722"/>'
      +'<path d="M22.6 29.2c2.2-1.7 5.6-2 8.2-.6" stroke="#2a1b17" stroke-width="2" fill="none" stroke-linecap="round"/>'
      +'<path d="M33.2 28.6c2.6-1.4 6-1.1 8.2.6" stroke="#2a1b17" stroke-width="2" fill="none" stroke-linecap="round"/>'
      +'<ellipse cx="27.2" cy="33.4" rx="2.9" ry="2.2" fill="#fff"/><ellipse cx="36.8" cy="33.4" rx="2.9" ry="2.2" fill="#fff"/>'
      +'<circle cx="27.4" cy="33.5" r="1.7" fill="#6b3f22"/><circle cx="36.6" cy="33.5" r="1.7" fill="#6b3f22"/>'
      +'<circle cx="27.4" cy="33.5" r=".8" fill="#1d120d"/><circle cx="36.6" cy="33.5" r=".8" fill="#1d120d"/>'
      +'<circle cx="27.9" cy="32.9" r=".5" fill="#fff"/><circle cx="37.1" cy="32.9" r=".5" fill="#fff"/>'
      +'<path d="M24.6 35.6q2.6 1.1 5.2 0M34.2 35.6q2.6 1.1 5.2 0" stroke="#c08a68" stroke-width=".7" fill="none" stroke-linecap="round" opacity=".7"/>'
      +'<path d="M32 34.5c-.9 2.4-1.8 3.6-2.5 4.2.9.8 4.1.8 5 0-.7-.6-1.6-1.8-2.5-4.2z" fill="#e0a883"/>'
      +'<g class="cp-boca"><path d="M24.2 40.2c2.2 6.4 13.4 6.4 15.6 0-2.4 1.5-13.2 1.5-15.6 0z" fill="#fff" stroke="#8a3a3a" stroke-width="1" stroke-linejoin="round"/>'
      +'<path d="M25.5 41.1c2.4 1 10.6 1 13 0" stroke="#d6c9c4" stroke-width=".5" fill="none"/></g>'
      +'<path d="M23.2 39.4q-1.2-.4-1.8-1.6M40.8 39.4q1.2-.4 1.8-1.6" stroke="#b9805e" stroke-width=".8" fill="none" stroke-linecap="round"/>'
      +'</svg>';
  }

  function el(id){ return document.getElementById(id); }
  function addMsg(html, meu){ var b = document.createElement('div'); b.className = 'vl-m' + (meu ? ' eu' : ''); if (meu) b.textContent = html; else b.innerHTML = html; el('vlMsgs').appendChild(b); el('vlMsgs').scrollTop = el('vlMsgs').scrollHeight; return b; }
  function linkar(t){ return esc(t).replace(/(https?:\/\/[^\s<]+|vilaca\.app(?:\/[a-z]+)?)/g, function(m){ var u = /^http/.test(m) ? m : 'https://' + m; return '<a href="' + u + '"' + (/vilaca\.app/.test(u) ? '' : ' target="_blank" rel="noopener"') + '>' + m + '</a>'; }).replace(/@vilacajoias/g, '<a href="' + INSTA + '" target="_blank" rel="noopener">@vilacajoias</a>'); }
  function local(q){ var n = q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); for (var i = 0; i < FAQ.length; i++) if (FAQ[i].p.test(n)) return FAQ[i]; return null; }
  function responder(f){ addMsg(f.t, true); HIST.push({ eu:true, t:f.t }); setTimeout(function(){ var h = f.r(); addMsg(h); HIST.push({ eu:false, t:h.replace(/<[^>]+>/g, '') }); }, 250); }
  function perguntar(q){
    q = String(q || '').trim(); if (!q) return; addMsg(q, true);
    var b = addMsg('Vilacinha está digitando…'); b.className = 'vl-m digit';
    var hist = HIST.slice(-6); HIST.push({ eu:true, t:q });
    var fim = function(html, texto){ b.remove(); addMsg(html); HIST.push({ eu:false, t:texto || '' }); };
    fetch(window.SUPABASE_URL + '/functions/v1/vilacinha-cliente', { method:'POST', headers:{ 'Content-Type':'application/json', apikey:window.SUPABASE_ANON_KEY, Authorization:'Bearer ' + window.SUPABASE_ANON_KEY }, body:JSON.stringify({ pergunta:q, passo:TELA, historico:hist }) })
      .then(function(r){ return r.json(); })
      .then(function(j){ if (j && j.resposta) fim(linkar(j.resposta), j.resposta); else throw new Error('sem resposta'); })
      .catch(function(){ var f = local(q); fim(f ? f.r() : 'Ainda não sei responder isso. Escolha um dos assuntos abaixo ou fale com a loja em <a href="/home.html#/lojas">Nossas lojas</a>.'); });
  }
  function abrir(){
    if (aberto) return; aberto = true;
    var d = document.createElement('div'); d.className = 'vl-painel'; d.id = 'vlPainel'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Vilacinha, ajuda da Vilaça Joias');
    d.innerHTML = '<div class="vl-cab">' + rosto(40) + '<div><b>Vilacinha</b><small>Ajuda da Vilaça Joias</small></div><button type="button" id="vlFechar" aria-label="Fechar">×</button></div><div class="vl-msgs" id="vlMsgs" aria-live="polite"></div>'
      + '<div class="vl-chips">' + FAQ.map(function(f){ return '<button type="button" data-vl="' + f.k + '">' + esc(f.t) + '</button>'; }).join('') + '</div>'
      + '<form class="vl-form" id="vlForm"><input id="vlTxt" maxlength="200" placeholder="Escreva sua dúvida…" aria-label="Sua dúvida"><button type="submit">Enviar</button></form>';
    document.body.appendChild(d); if (el('vlFlut')) el('vlFlut').style.display = 'none';
    addMsg('Oi! Eu sou o Vilacinha, da Vilaça Joias.\n' + (ONDE[TELA] || ONDE.home) + '\nToque em um assunto ou escreva a sua dúvida.');
    el('vlFechar').onclick = fechar;
    [].forEach.call(d.querySelectorAll('[data-vl]'), function(b){ b.onclick = function(){ var k = b.getAttribute('data-vl'); responder(FAQ.filter(function(f){ return f.k === k; })[0]); }; });
    el('vlForm').onsubmit = function(e){ e.preventDefault(); var v = el('vlTxt').value; el('vlTxt').value = ''; perguntar(v); };
  }
  function fechar(){ var d = el('vlPainel'); if (d) d.remove(); aberto = false; if (el('vlFlut')) el('vlFlut').style.display = ''; }
  function guardarPos(f){ try { sessionStorage.setItem('vlPos', JSON.stringify({ x:parseFloat(f.style.left), y:parseFloat(f.style.top) })); } catch(e){} }
  function lerPos(f){ try { var q = JSON.parse(sessionStorage.getItem('vlPos') || 'null'); if (q && isFinite(q.x) && isFinite(q.y)) { f.style.right = 'auto'; f.style.bottom = 'auto'; f.style.left = Math.min(q.x, window.innerWidth - 52) + 'px'; f.style.top = Math.min(q.y, window.innerHeight - 52) + 'px'; } } catch(e){} }
  function fechado(){ try { return sessionStorage.getItem('vlFechado') === '1'; } catch(e){ return false; } }
  function montar(){
    if (el('vlFlut') || fechado()) return;
    var st = document.createElement('style');
    st.textContent = '.vl-flut{position:fixed;right:14px;bottom:18px;z-index:70;width:50px;height:50px;touch-action:none}'
      + '.vl-bt{width:50px;height:50px;padding:0;border:0;border-radius:50%;background:none;filter:drop-shadow(0 6px 10px rgba(58,14,33,.35));cursor:grab;display:block}.vl-bt svg{display:block}'
      + '.vl-flut.arrastando .vl-bt{cursor:grabbing;transform:scale(1.08)}'
      + '.vl-x{position:absolute;top:-6px;right:-6px;width:20px;height:20px;border-radius:50%;border:0;background:#fff;color:#5A1633;box-shadow:0 1px 4px rgba(0,0,0,.3);font:700 13px/20px system-ui,sans-serif;padding:0;cursor:pointer}'
      + '.vl-painel{position:fixed;right:12px;bottom:12px;z-index:80;width:min(380px,calc(100vw - 24px));height:min(600px,calc(100dvh - 24px));display:flex;flex-direction:column;background:#F1E8D8;border:1px solid #E3D5BC;border-radius:20px;box-shadow:0 16px 40px rgba(58,14,33,.35);overflow:hidden;font:400 14px/1.45 Figtree,system-ui,sans-serif;color:#2B1A22}'
      + '.vl-cab{display:flex;align-items:center;gap:10px;padding:10px 12px;background:linear-gradient(180deg,#7A2147,#5A1633);color:#FFF6E6}.vl-cab div{flex:1}.vl-cab b{display:block;font-size:16px}.vl-cab small{opacity:.85}.vl-cab button{border:0;background:none;color:#FFF6E6;font-size:26px;line-height:1;cursor:pointer;min-width:40px;min-height:40px}'
      + '.vl-msgs{flex:1;overflow:auto;padding:12px}'
      + '.vl-m{background:#FFFDF8;border:1px solid #E3D5BC;border-radius:4px 14px 14px 14px;padding:10px 12px;margin:0 30px 8px 0;white-space:pre-line}.vl-m.eu{background:#5A1633;color:#fff;border:0;border-radius:14px 4px 14px 14px;margin:0 0 8px 40px}.vl-m a{color:#0B6B4F;font-weight:700}.vl-m.digit{color:#6A5560;font-style:italic}'
      + '.vl-chips{display:flex;flex-wrap:nowrap;overflow-x:auto;gap:6px;padding:8px 12px;border-top:1px solid #E3D5BC;scrollbar-width:thin}.vl-chips button{flex:0 0 auto;border:1px solid #C9A24A;background:#FFFDF8;color:#5A1633;border-radius:999px;padding:7px 11px;font:600 13px Figtree,system-ui,sans-serif;cursor:pointer}'
      + '.vl-form{display:flex;gap:6px;padding:10px 12px;background:#FFFDF8;border-top:1px solid #E3D5BC}.vl-form input{flex:1;min-width:0;padding:10px;border:1.5px solid #E3D5BC;border-radius:12px;font:16px Figtree,system-ui,sans-serif}.vl-form button{border:0;border-radius:12px;background:#0B6B4F;color:#fff;padding:0 14px;font:700 14px Figtree,system-ui,sans-serif;cursor:pointer}'
      + '@media print{.vl-flut,.vl-painel{display:none!important}}';
    document.head.appendChild(st);
    var f = document.createElement('div'); f.className = 'vl-flut'; f.id = 'vlFlut';
    f.innerHTML = '<button type="button" class="vl-bt" id="vlBt" aria-label="Dúvidas? Fale com o Vilacinha" title="Dúvidas? Vilacinha (arraste para mudar de lugar)">' + rosto(50) + '</button><button type="button" class="vl-x" id="vlX" aria-label="Esconder o Vilacinha" title="Esconder">×</button>';
    document.body.appendChild(f); lerPos(f);
    var ini = null, moveu = false, soltou = 0;
    f.addEventListener('pointerdown', function(e){ if (e.target.id === 'vlX') return; var r = f.getBoundingClientRect(); ini = { px:e.clientX, py:e.clientY, x:r.left, y:r.top }; moveu = false; try { f.setPointerCapture(e.pointerId); } catch(x){} });
    f.addEventListener('pointermove', function(e){ if (!ini) return; var dx = e.clientX - ini.px, dy = e.clientY - ini.py; if (!moveu && Math.abs(dx) + Math.abs(dy) < 6) return;
      moveu = true; f.classList.add('arrastando'); f.style.right = 'auto'; f.style.bottom = 'auto';
      f.style.left = Math.min(Math.max(4, ini.x + dx), window.innerWidth - 52) + 'px'; f.style.top = Math.min(Math.max(4, ini.y + dy), window.innerHeight - 52) + 'px'; });
    f.addEventListener('pointerup', function(){ if (!ini) return; ini = null; f.classList.remove('arrastando'); if (moveu) { guardarPos(f); soltou = Date.now(); } });
    f.addEventListener('pointercancel', function(){ ini = null; f.classList.remove('arrastando'); });
    f.addEventListener('click', function(e){ if (e.target.id === 'vlX') return; if (Date.now() - soltou < 300) return; abrir(); });
    el('vlX').addEventListener('click', function(){ f.remove(); try { sessionStorage.setItem('vlFechado', '1'); } catch(e){} });
  }
  window.Vilacinha = { abrir:abrir, fechar:fechar };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})();
