/* Vilaça · tela do cliente (R-293). Uma tela, duas caras (CSS). Lê tudo de site_config 'home' via online-public op 'home'.
   Nada de innerHTML com dado do servidor: textos entram só por textContent. */
(function(){
  'use strict';
  var URL_API = window.SUPABASE_URL + '/functions/v1/online-public';
  var URL_PUSH = window.SUPABASE_URL + '/functions/v1/online-public';
  var KEY = window.SUPABASE_ANON_KEY;
  var LS = 'vilaca_home_v1';
  var raiz = document.getElementById('raiz');
  var CFG = null;

  /* ---------- utilitários ---------- */
  function h(tag, at, filhos){
    var e = document.createElement(tag);
    Object.keys(at || {}).forEach(function(k){
      var v = at[k];
      if(v === null || v === undefined || v === false) return;
      if(k === 'class') e.className = v; else if(k === 'text') e.textContent = v; else if(k === 'html') e.innerHTML = v; /* html SÓ de constantes locais (ícones) */
      else if(k.indexOf('on') === 0) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
    });
    (filhos || []).forEach(function(f){ if(f) e.appendChild(typeof f === 'string' ? document.createTextNode(f) : f); });
    return e;
  }
  var brl = function(n){ return 'R$ ' + Number(n).toLocaleString('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 }); };
  function seguro(u){ u = String(u || ''); return /^https:\/\//i.test(u) || /^\/[A-Za-z0-9._\-\/?=&%#]*$/.test(u) || /^tel:\+?[0-9]+$/.test(u) || /^https?:\/\/wa\.me\//i.test(u) ? u : ''; }
  function api(op, dados){
    return fetch(URL_API, { method:'POST', headers:{ 'Content-Type':'application/json', apikey:KEY, Authorization:'Bearer ' + KEY }, body:JSON.stringify(Object.assign({ op:op }, dados || {})) }).then(function(r){ return r.json(); });
  }
  /* estatística dos botões (mesma tabela da página de links; só conta, não guarda quem clicou) */
  var ORIGEM = { ref:(document.referrer || '').slice(0, 300), utm:(new URLSearchParams(location.search).get('utm_source') || '').slice(0, 60) };
  function contar(chave){ try{ fetch(window.SUPABASE_URL + '/functions/v1/cartao-publico', { method:'POST', keepalive:true, headers:{ 'Content-Type':'application/json', apikey:KEY, Authorization:'Bearer ' + KEY }, body:JSON.stringify({ op:'clique', params:{ chave:'home-' + chave, ref:ORIGEM.ref, utm:ORIGEM.utm } }) }); }catch(e){} }
  try{ fetch(window.SUPABASE_URL + '/functions/v1/cartao-publico', { method:'POST', keepalive:true, headers:{ 'Content-Type':'application/json', apikey:KEY, Authorization:'Bearer ' + KEY }, body:JSON.stringify({ op:'visita', params:{ pagina:'cliente', ref:ORIGEM.ref, utm:ORIGEM.utm } }) }); }catch(e){}

  /* ---------- ícones de traço (ouro / vinho) ---------- */
  var DEFS = '<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>' +
    '<linearGradient id="vjO" gradientUnits="userSpaceOnUse" x1="3" y1="2" x2="21" y2="22"><stop offset="0" stop-color="#FFF6D2"/><stop offset=".3" stop-color="#EBC86E"/><stop offset=".55" stop-color="#B98A27"/><stop offset=".78" stop-color="#F6DE98"/><stop offset="1" stop-color="#9A7019"/></linearGradient>' +
    '<linearGradient id="vjR" gradientUnits="userSpaceOnUse" x1="3" y1="2" x2="21" y2="22"><stop offset="0" stop-color="#8A2A55"/><stop offset=".55" stop-color="#5A1633"/><stop offset="1" stop-color="#26070F"/></linearGradient>' +
    '<linearGradient id="vjC" gradientUnits="userSpaceOnUse" x1="20" y1="0" x2="180" y2="200"><stop offset="0" stop-color="#FFF6D2"/><stop offset=".3" stop-color="#E9C56A"/><stop offset=".55" stop-color="#A9781C"/><stop offset=".8" stop-color="#F9E4A6"/><stop offset="1" stop-color="#8F6815"/></linearGradient>' +
    '<radialGradient id="vjH" gradientUnits="userSpaceOnUse" cx="88" cy="150" r="46"><stop offset="0" stop-color="#FFFBE0"/><stop offset=".35" stop-color="#F0CC72"/><stop offset=".75" stop-color="#C2912B"/><stop offset="1" stop-color="#7E5A10"/></radialGradient>' +
    '</defs></svg>';
  var P = {
    whats:'<path d="M12 3.5a8.5 8.5 0 0 0-7.3 12.8L3.6 20.4l4.2-1.1A8.5 8.5 0 1 0 12 3.5z"/><path d="M9.2 8.3c-.5 1.4.4 3.2 1.9 4.7s3.3 2.3 4.7 1.8"/>',
    insta:'<rect x="3.8" y="3.8" width="16.4" height="16.4" rx="5"/><circle cx="12" cy="12" r="3.8"/>',
    face:'<path d="M7.5 10.5v9h-3v-9z"/><path d="M7.5 10.5l3.6-6.3c1.6 0 2.5 1.2 2.1 2.8l-.7 2.9h5.2a2 2 0 0 1 2 2.4l-1 5.6a2 2 0 0 1-2 1.6H7.5"/>',
    tiktok:'<g transform="translate(1.7 0)"><path d="M10.5 16.8V4.2c.6 2.6 2.6 4.4 5.6 4.6"/><circle cx="7.6" cy="16.8" r="2.9"/></g>',
    youtube:'<rect x="3" y="5.5" width="18" height="13" rx="4.2"/>',
    chR:'<path d="M9.5 6l6 6-6 6"/>', voltar:'<path d="M14.5 6l-6 6 6 6"/>', casa:'<path d="M4 11l8-6.5 8 6.5"/><path d="M6.2 9.8v9.7h11.6V9.8"/>',
    pes:'<circle cx="8.5" cy="9" r="3.3"/><path d="M2.5 19.5c.5-3.4 2.9-5.2 6-5.2s5.5 1.8 6 5.2"/><circle cx="17" cy="8" r="2.7"/><path d="M16.8 13.6c2.6.2 4.3 2 4.7 4.9"/>',
    pin:'<path d="M12 21s6.5-6 6.5-11a6.5 6.5 0 0 0-13 0c0 5 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
    perfil:'<circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 20c.7-4 3.6-6 7.2-6s6.5 2 7.2 6"/>',
    orcamento:'<rect x="5" y="4.5" width="14" height="16" rx="2.5"/><path d="M9.2 4.5V3.2h5.6v1.3"/><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4"/>',
    lojas:'<path d="M4 9.5l1.5-5h13l1.5 5"/><path d="M4 9.500c0 1.400 1.200 2.400 2.700 2.400s2.600-1 2.600-2.400c0 1.400 1.200 2.400 2.700 2.400s2.700-1 2.700-2.400c0 1.400 1.100 2.400 2.600 2.400s2.700-1 2.700-2.400"/><path d="M5.5 12v8h13v-8"/><path d="M10 20v-4.5h4V20"/>',
    reforma:'<path d="M7 4.5h10l3.5 4.500L12 20 3.500 9z"/><path d="M3.500 9h17M9.500 4.500L8 9l4 11 4-11-1.500-4.500"/>',
    provador:'<circle cx="12" cy="14.5" r="5.5"/><path d="M9.500 6.500L12 3.500l2.500 3L12 9z"/>',
    medida:'<rect x="3" y="8.5" width="18" height="7" rx="1.5"/><path d="M7 8.500v3M10.500 8.500v2M14 8.500v3M17.500 8.500v2"/>',
    pedido:'<path d="M4 8l8-4 8 4v8.500l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8.500"/>'
  };
  var FILL = { insta:'<circle cx="16.7" cy="7.3" r=".9"/>', youtube:'<path d="M10.2 9.2l5 2.8-5 2.8z"/>' };
  /* R-307 (13/12): ícones planos — cor chapada, sem brilho nem vidro */
  function ic(n, size, tone, sw){
    sw = sw || 1.9; var st = tone === 'o' ? '#D9B45A' : tone === 'w' ? '#FFFFFF' : tone === 'z' ? '#128C4B' : '#5A1633';
    var f = FILL[n] ? '<g fill="' + st + '" stroke="' + st + '" stroke-width="' + (sw * 0.6).toFixed(2) + '">' + FILL[n] + '</g>' : '';
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g stroke="' + st + '" stroke-width="' + sw + '">' + P[n] + '</g>' + f + '</svg>';
  }
  var CORDAO = '<svg viewBox="0 0 200 200" fill="none" aria-hidden="true" preserveAspectRatio="xMidYMid meet" style="overflow:visible;filter:drop-shadow(0 6px 5px rgba(8,0,18,.55))"><g stroke-linecap="round" style="stroke:url(#vjC) #E2B95A" stroke-width="5.5" stroke-dasharray="8 5.5"><path d="M34 -6C40 62 66 112 97 131"/><path d="M166 -6C160 62 134 112 103 131"/></g><circle cx="100" cy="134" r="5.5" style="stroke:url(#vjC) #E2B95A" stroke-width="3.2"/><path d="M100 196C64 171 54 149 66 137c11-10 27-5 34 8 7-13 23-18 34-8 12 12 2 34-34 59z" style="fill:url(#vjH) #E2B95A;stroke:#8F6815" stroke-width="1.6" stroke-linejoin="round"/><path d="M72 147c4-6 12-7 18-2" stroke="rgba(255,255,255,.9)" stroke-width="4" stroke-linecap="round"/></svg>';
  var ESTRELA = '<svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z" style="fill:url(#vjO) #D9AE4A;stroke:#8F6815" stroke-width="1"/></svg>';
  function bo(n){ return h('span', { class:'gl bo', html:ic(n === 'pin-mapa' ? 'pin' : n, 26, 'r') }); }
  function zap(){ return h('span', { class:'gl gb zap', html:ic('whats', 28, 'r') + '<em>' + ic('pes', 13, 'o', 2.4) + '</em>' }); }
  function gl(n, size, extra){ return h('span', { class:'gl' + (extra ? ' ' + extra : ''), html:ic(n, size || 32, 'r') }); }
  function seta(){ return h('span', { class:'seta', html:ic('chR', 16, 'r', 2.3) }); }
  function logo(){ return h('span', { class:'logo', role:'img', 'aria-label':'Vilaça Joias — porque entendemos de joias' }, [h('span', { class:'mk' }), h('em', { text:'Porque entendemos de joias' })]); }

  /* ---------- dados ---------- */
  function salvaLocal(c){ try{ localStorage.setItem(LS, JSON.stringify({ t:Date.now(), c:c })); }catch(e){} }
  function leLocal(){ try{ var v = JSON.parse(localStorage.getItem(LS) || 'null'); return v && v.c ? v.c : null; }catch(e){ return null; } }
  var ESQUELETO = {
    promo:{ ligada:false }, redes:[], categorias:[
      { id:'aneis', nome:'Anéis', imagem:'aneis', ligada:true }, { id:'brincos', nome:'Brincos', imagem:'brincos', ligada:true },
      { id:'pingentes', nome:'Pingentes', imagem:'pingentes', ligada:true }, { id:'correntaria', nome:'Correntaria', imagem:'correntaria', ligada:true }],
    botoes:{}, live:{ estado:'nenhuma', canal:'https://www.youtube.com/@vilacajoias' }, grupos:{ lista:[] }, lojas:[], reforma:{}, rodape:{}, videoMedida:'BcWYIMpu4-s'
  };
  function carregar(){
    return api('home').then(function(r){
      if(!r || r.error || r.ligada === false && !r.promo) throw new Error('sem config');
      if(r.ligada === false){ location.replace('/loja'); return null; }   /* chave de retorno: home.ligada=false → tela antiga */
      CFG = r; salvaLocal(r); return r;
    }).catch(function(){ CFG = leLocal() || ESQUELETO; return CFG; });
  }
  function B(k){ var b = (CFG.botoes || {})[k] || {}; return { ligado:b.ligado !== false, titulo:b.titulo, descricao:b.descricao }; }

  /* ---------- peças comuns das subtelas ---------- */
  function topoSub(titulo, voltarPara){
    var bar = h('div', { class:'sbar' });
    bar.appendChild(h('a', { class:'sb tap', href:voltarPara || '#/', 'aria-label':'Voltar', html:ic('voltar', 20, 'r', 2.2) }));
    bar.appendChild(h('div', { class:'sbt serif', text:titulo }));
    bar.appendChild(h('a', { class:'sb tap', href:'#/', 'aria-label':'Tela inicial', html:ic('casa', 20, 'r', 2) }));
    return bar;
  }
  function bv(txt, href, extra, onclick){ return h(onclick ? 'button' : 'a', { class:'bv tap ' + (extra || ''), href:onclick ? null : href, type:onclick ? 'button' : null, text:txt, onclick:onclick }); }
  function tela(titulo, voltarPara, corpo){
    document.title = titulo + ' · Vilaça Joias';
    raiz.className = 'pgsub';
    raiz.replaceChildren(h('div', { class:'pgs' }, [topoSub(titulo, voltarPara), h('div', { class:'sbody' }, corpo)]));
    window.scrollTo(0, 0);
  }
  function msg(t, s){ return h('div', { class:'vazio' }, [h('h2', { class:'serif', text:t }), s ? h('p', { text:s }) : null]); }

  /* ---------- tela inicial ---------- */
  function link(a, destino, chave){ a.href = destino; if(chave) a.addEventListener('click', function(){ contar(chave); }); return a; }
  function inicio(){
    document.title = 'Vilaça Joias';
    raiz.className = 'pg';
    var c = CFG, nos = [];
    /* topo */
    var topo = h('header', { class:'topo' }, [
      h('div', { class:'marca' }, [link(h('a', { class:'tap', 'aria-label':'Vilaça Joias' }, [logo()]), '#/'),
        link(h('a', { class:'tap ac3', 'aria-label':'Área do cliente' }, [h('span', { text:'Área do cliente' }), bo('perfil')]), '/conta', 'conta')]),
      h('nav', { class:'menu', 'aria-label':'Menu' }, [
        link(h('a', { text:'Início', 'aria-current':'page' }), '#/'), link(h('a', { text:'Compre On Line' }), '#compre'),
        B('live').ligado ? link(h('a', { text:'YouTube Live' }), '#/live', 'live') : null,
        B('orcamento').ligado ? link(h('a', { text:'Orçamento On Line' }), '/reforma.html', 'orcamento') : null,
        B('grupos').ligado ? link(h('a', { text:'Grupos de ofertas' }), '#/grupos', 'grupos') : null,
        B('lojas').ligado ? link(h('a', { text:'Nossas lojas' }), '#/lojas', 'lojas') : null,
        B('reforma').ligado ? link(h('a', { text:'Reforma Joias' }), '#/reforma', 'reforma') : null
      ])
    ]);
    nos.push(topo);
    /* promoção */
    var pr = c.promo || {};
    if(pr.ligada){
      var pin = h('div', { class:'pin' }, [h('div', { class:'ptxt' }, [
        pr.selo ? h('span', { class:'selo', text:pr.selo }) : null,
        h('h2', { class:'serif', text:pr.titulo || '' }),
        pr.preco ? h('div', { class:'preco', text:pr.preco }) : null,
        h('span', { class:'cta tap', text:pr.botao || 'Comprar agora' })
      ]), h('div', { class:'pill' }, [seguro(pr.imagem) ? h('img', { src:pr.imagem, alt:'' }) : h('span', { html:CORDAO })])]);
      if(window.Compartilhar) pin.appendChild(window.Compartilhar.redondo({ titulo:pr.titulo || 'Promoção', texto:'Promoção da Vilaça Joias: ' + (pr.titulo || '') + (pr.preco ? ' · ' + pr.preco : ''), url:seguro(pr.link) || '/promo' }));
      var pa = h('a', { class:'promo tap', 'aria-label':pr.titulo || 'Promoção' }, [pin]);
      nos.push(link(pa, seguro(pr.link) || '/promo', 'promo'));
    }
    /* redes */
    var rs = (c.redes || []).filter(function(r){ return r.ligada !== false && seguro(r.link); });
    if(rs.length){
      var rn = h('nav', { class:'redes3', 'aria-label':'Redes sociais' });
      rs.forEach(function(r){
        var a = h('a', { class:'it3 tap', target:'_blank', rel:'noopener' }, [h('span', { class:'gl', html:ic(r.tipo, 32, 'r') }), h('span', { text:r.nome })]);
        rn.appendChild(link(a, r.link, 'rede-' + r.tipo));
      });
      nos.push(rn);
    }
    /* cinco botões */
    var live = c.live || {}, aoVivo = live.estado === 'ao_vivo';
    var grid = h('div', { class:'btns' });
    function b5(k, mini, icone, tit, sub, dest){
      if(!B(k).ligado) return;
      var t = B(k).titulo || tit, d = B(k).descricao || sub;
      var a = h('a', { class:'card bt5 tap' + (mini ? ' mini' : '') }, [icone, h('span', { class:'tx' }, [h('b', { text:t }), h('span', { class:'sub', text:d })]), seta()]);
      a.setAttribute('data-k', k); grid.appendChild(link(a, dest, k));
    }
    b5('live', true, h('span', { class:'gl lv' + (aoVivo ? ' on' : ''), html:ic('youtube', 28, 'r') }), 'YouTube Live', 'Lives com peças e ofertas', '#/live');
    b5('orcamento', true, bo('orcamento'), 'Orçamento On Line', 'Conserto e reforma de joias', '/reforma.html');
    b5('grupos', false, zap(), 'Grupos de ofertas', 'Receba as ofertas primeiro no WhatsApp', '#/grupos');
    b5('lojas', false, bo('lojas'), 'Nossas lojas', 'Endereços, horários e avaliações', '#/lojas');
    b5('reforma', false, bo('reforma'), 'Reforma Joias', 'Joias reformadas e recuperadas · ouro 18k', '#/reforma');
    nos.push(grid);
    /* produtos (16/12, Felipe): sem cartões de categoria — as peças vêm soltas, sem ordem, só com um filtro de tipo */
    var tipos = h('div', { class:'tipos', role:'group', 'aria-label':'Filtrar por tipo' }), gradeP = h('div', { class:'grade' }, [h('div', { class:'msgc', text:'Carregando as joias…' })]);
    /* 16/12 (Felipe, visual): faixa de avaliações do Google depois de todos os produtos — só apresenta dados que já vêm da config (nota, avaliações, endereço, horário) */
    var ljC = (c.lojas || []).filter(function(l){ return l.ligada !== false; });
    var conf = ljC.length ? h('div', { class:'conf', role:'list', 'aria-label':'Nossas lojas no Google' }, ljC.map(function(l){
      return h('div', { class:'cf', role:'listitem' }, [estrelas(l) || h('span', { class:'nota', text:'Loja física' }), h('b', { text:l.nomePublico || l.nome }), h('span', { text:l.endereco || '' }), h('span', { text:l.horario || '' })]);
    })) : null;
    var secP = h('section', { class:'sec', id:'compre' }, [h('h2', { class:'serif h2', text:'Compre On Line' }), tipos, gradeP]);
    nos.push(secP);
    if(conf) nos.push(h('section', { class:'sec', id:'avaliacoes' }, [conf]));
    produtosHome(tipos, gradeP, secP);
    /* rodapé (tablet/site) */
    var lj = (c.lojas || []).filter(function(l){ return l.ligada !== false; });
    var rod = h('footer', { class:'rod' }, [h('div', { class:'rgrid' }, [
      h('div', { class:'rcol' }, [logo()]),
      h('div', { class:'rcol' }, [h('h3', { text:'LOJAS E HORÁRIOS' })].concat(lj.map(function(l){ return h('span', {}, [h('b', { text:l.nome }), ' · ' + (l.horario || ''), l.endereco ? h('small', { text:l.endereco }) : '']); }))),
      h('div', { class:'rcol' }, [h('h3', { text:'ATENDIMENTO' })].concat(((c.rodape && c.rodape.atendimento) || []).filter(function(a){ return a && a.titulo; }).map(function(a){ return seguro(a.url) ? h('a', { href:a.url, text:a.titulo }) : h('span', { text:a.titulo }); })))
    ]), h('div', { class:'fim', text:'© Grupo Vilaça Joias · Juiz de Fora - MG' })]);
    nos.push(rod);
    raiz.replaceChildren.apply(raiz, [h('div', { html:DEFS, style:'position:absolute;width:0;height:0' })].concat(nos));
    /* o app mostra a lista de lojas e a live; o site também (rodapé) */
  }

  /* peças soltas da tela inicial: uma leitura só, embaralhadas; o filtro de tipo é feito aqui mesmo */
  var PECAS = null;
  function cartaoPeca(p){
    var f = seguro(p.foto);
    return h('div', { class:'prod' }, [
      h('a', { class:'pf tap', href:'/loja?p=' + encodeURIComponent(p.slug), 'aria-label':p.nome }, [f ? h('img', { src:f, alt:p.nome, loading:'lazy' }) : h('span', { class:'sf', text:'◆' })]),
      h('a', { class:'pi', href:'/loja?p=' + encodeURIComponent(p.slug), style:'text-decoration:none;color:inherit;display:block' }, [h('div', { class:'pn', text:p.nome }),
        h('div', { class:'pp' }, [p.precoDe ? h('s', { text:brl(p.precoDe) }) : null, brl(p.preco)]),
        p.parcela ? h('div', { class:'sub', text:'ou ' + p.parcela.n + 'x de ' + brl(p.parcela.valor) }) : null])
    ]);
  }
  function produtosHome(tipos, grade, sec){
    function pintar(){
      var d = PECAS, tipo = produtosHome.tipo || '';
      if(!d || !d.produtos.length){ sec.style.display = 'none'; return; }
      sec.style.display = '';
      var cats = d.categorias.filter(function(c){ return d.produtos.some(function(p){ return p.categoriaSlug === c.slug; }); });
      if(tipo && !cats.some(function(c){ return c.slug === tipo; })) tipo = produtosHome.tipo = '';
      tipos.replaceChildren.apply(tipos, cats.length > 1 ? [{ nome:'Tudo', slug:'' }].concat(cats).map(function(c){
        return h('button', { type:'button', class:'tipo tap' + (c.slug === tipo ? ' on' : ''), 'aria-pressed':c.slug === tipo ? 'true' : 'false', text:c.nome, onclick:function(){ produtosHome.tipo = c.slug; pintar(); } }); }) : []);
      grade.replaceChildren.apply(grade, d.produtos.filter(function(p){ return !tipo || p.categoriaSlug === tipo; }).map(cartaoPeca));
    }
    if(PECAS){ pintar(); return; }
    api('vitrine', { limit:60 }).then(function(r){
      var ps = (r && !r.error && r.ligada !== false && r.produtos) || [];
      for(var i = ps.length - 1; i > 0; i--){ var j = Math.floor(Math.random() * (i + 1)), t = ps[i]; ps[i] = ps[j]; ps[j] = t; }   /* soltas, sem ordem */
      PECAS = { produtos:ps, categorias:(r && r.categorias) || [] }; pintar();
    }).catch(function(){ sec.style.display = 'none'; });
  }

  /* ---------- categoria ---------- */
  function categoria(id){
    var cat = (CFG.categorias || []).filter(function(x){ return x.id === id; })[0];
    if(!cat){ tela('Compre On Line', '#/', [msg('Categoria não encontrada', 'Veja as outras joias.')]); return; }
    var lista = h('div', { class:'grade' });
    tela(cat.nome, '#/', [h('div', { class:'msgc', text:'Carregando…' })]);
    api('vitrine', { categorias:cat.slugs || [], limit:60 }).then(function(r){
      var corpo = [];
      if(!r || r.error || r.ligada === false || !(r.produtos || []).length){
        corpo.push(msg('Em breve', 'Estamos preparando as peças desta categoria. Volte logo!'));
      } else {
        r.produtos.forEach(function(p){
          var f = seguro(p.foto);
          var card = h('div', { class:'prod' }, [
            h('a', { class:'pf tap', href:'#/peca/' + encodeURIComponent(p.slug) }, [f ? h('img', { src:f, alt:p.nome, loading:'lazy' }) : h('span', { class:'sf', text:'◆' })]),
            h('div', { class:'pi' }, [h('div', { class:'pn', text:p.nome }),
              h('div', { class:'pp' }, [p.precoDe ? h('s', { text:brl(p.precoDe) }) : null, brl(p.preco)]),
              p.parcela ? h('div', { class:'sub', text:'ou ' + p.parcela.n + 'x de ' + brl(p.parcela.valor) }) : null,
              h('button', { class:'bv sm tap', type:'button', text:p.disponivel ? 'Adicionar ao carrinho' : 'Esgotado', disabled:p.disponivel ? null : 'disabled', onclick:function(){ if(window.Sacola){ window.Sacola.adicionar(p.id); location.href = '/loja?sacola=1'; } } })])
          ]);
          lista.appendChild(card);
        });
        corpo.push(lista);
      }
      tela(cat.nome, '#/', corpo);
    }).catch(function(){ tela(cat.nome, '#/', [msg('Em breve', 'Não conseguimos carregar agora. Tente de novo em instantes.')]); });
  }

  /* ---------- peça aberta ---------- */
  function peca(slug){
    tela('Peça', '#/', [h('div', { class:'msgc', text:'Carregando…' })]);
    api('peca', { slug:slug }).then(function(r){
      if(!r || r.error || !r.peca){ tela('Peça', '#/', [msg('Peça não encontrada', 'Veja as outras joias da loja.')]); return; }
      var p = r.peca, fotos = (p.fotos || []).map(function(u){ return seguro(u); }).filter(Boolean);
      var capa = h('div', { class:'capa' }, [fotos[0] ? h('img', { src:fotos[0], alt:p.nome }) : h('span', { class:'sf', text:'◆' })]);
      var th = fotos.length > 1 ? h('div', { class:'thumbs' }, fotos.map(function(u){ return h('button', { type:'button', class:'tap', 'aria-label':'Ver foto', onclick:function(){ var i = capa.querySelector('img'); if(i) i.src = u; } }, [h('img', { src:u, alt:'' })]); })) : null;
      var video = h('div', { class:'video oculto', id:'vMedida' });
      var cor = [h('h1', { class:'serif', text:p.nome }),
        h('div', { class:'pp lg' }, [p.precoDe ? h('s', { text:brl(p.precoDe) }) : null, brl(p.preco)]),
        p.parcela ? h('div', { class:'sub', text:'Pix ou cartão: ou ' + p.parcela.n + 'x de ' + brl(p.parcela.valor) }) : null];
      if(!p.disponivel) cor.push(h('div', { class:'aviso', text:'Esgotado no momento.' }));
      (p.descricao || '').split(/\n{2,}/).filter(Boolean).forEach(function(t){ cor.push(h('p', { text:t })); });
      var add = h('button', { class:'bv tap', type:'button', text:'Adicionar ao carrinho', disabled:p.disponivel ? null : 'disabled', onclick:function(){ if(window.Sacola){ window.Sacola.adicionar(p.id); location.href = '/loja?sacola=1'; } } });
      cor.push(add);
      cor.push(h('a', { class:'bv ouro tap', href:'/provador' }, [bo('provador'), h('span', { text:'Provador' })]));
      if(p.medida){
        var abre = h('button', { class:'bv tap', type:'button' });
        abre.appendChild(bo('medida')); abre.appendChild(h('span', { text:'Saiba sua medida' }));
        abre.addEventListener('click', function(){
          var ab = !video.classList.contains('oculto');
          if(ab){ video.classList.add('oculto'); video.replaceChildren(); return; }
          video.classList.remove('oculto');
          video.replaceChildren(h('iframe', { src:'https://www.youtube-nocookie.com/embed/' + encodeURIComponent((CFG && CFG.videoMedida) || 'BcWYIMpu4-s'), title:'Como saber sua medida', allow:'accelerometer; encrypted-media; picture-in-picture', allowfullscreen:'allowfullscreen', loading:'lazy' }),
            h('button', { class:'bv bs tap', type:'button', text:'Fechar', onclick:function(){ video.classList.add('oculto'); video.replaceChildren(); } }));
          contar('medida');
        });
        cor.push(abre); cor.push(video);
      }
      var ref = r.relacionados || [];
      tela(p.categoria || 'Peça', '#/cat/' + encodeURIComponent(((CFG.categorias || []).filter(function(x){ return (x.slugs || []).indexOf(p.categoriaSlug) >= 0; })[0] || {}).id || ''), [h('div', { class:'peca' }, [h('div', {}, [capa, th]), h('div', { class:'cor' }, cor)])]);
      void ref;
    }).catch(function(){ tela('Peça', '#/', [msg('Loja indisponível no momento', 'Tente de novo em instantes.')]); });
  }

  /* ---------- grupos ---------- */
  function grupos(){
    var g = CFG.grupos || {}, nos = [h('p', { class:'txt', text:g.texto || 'Entre no grupo de ofertas e receba as promoções primeiro, direto no seu WhatsApp.' })];
    (g.lista || []).filter(function(x){ return seguro(x.url); }).forEach(function(x){
      var a = h('a', { class:'card bt5 zp tap', target:'_blank', rel:'noopener' }, [zap(), h('span', { class:'tx' }, [h('b', { text:x.titulo || 'Grupo de ofertas' }), h('span', { class:'sub', text:'Grupo no WhatsApp · toque para entrar' })]), seta()]);
      nos.push(link(a, x.url, 'grupo-' + (x.titulo || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')));
    });
    if(nos.length === 1) nos.push(msg('Em breve', 'Novos grupos de ofertas chegando.'));
    tela('Grupos de ofertas', '#/', [h('div', { class:'lista' }, nos)]);
  }

  /* ---------- lojas ---------- */
  function estrelas(l){
    if(!l.nota) return null;
    return h('span', { class:'nota' }, [h('span', { html:ESTRELA }), ' ' + String(l.nota).replace('.', ','), l.total ? ' · ' + l.total + ' avaliações no Google' : '']);
  }
  function lojas(){
    var nos = [];
    (CFG.lojas || []).filter(function(l){ return l.ligada !== false; }).forEach(function(l){
      var a = h('a', { class:'card bt5 loja tap' }, [bo('pin-mapa'), h('span', { class:'tx' }, [h('b', { text:l.nome }), h('span', { class:'sub', text:l.horario || '' }), estrelas(l)]), seta()]);
      nos.push(link(a, '#/loja/' + encodeURIComponent(l.id), 'loja-' + l.id));
    });
    if(!nos.length) nos.push(msg('Em breve', 'As lojas aparecem aqui.'));
    tela('Nossas lojas', '#/', [h('div', { class:'lista' }, nos)]);
  }
  function loja(id){
    var l = (CFG.lojas || []).filter(function(x){ return x.id === id; })[0];
    if(!l){ lojas(); return; }
    var nos = [];
    (l.fotos || []).filter(seguro).slice(0, 4).forEach(function(f){ nos.push(h('img', { class:'lf', src:f, alt:'', loading:'lazy' })); });
    nos.push(h('div', { class:'info' }, [h('b', { text:l.nomePublico || l.nome }), l.endereco ? h('div', { text:l.endereco }) : null, l.horario ? h('div', { class:'sub', text:l.horario }) : null, estrelas(l)]));
    if(seguro(l.maps)) nos.push(link(h('a', { class:'bv tap', target:'_blank', rel:'noopener', text:'Como chegar' }), l.maps, 'maps-' + l.id));
    if(l.telefone){ var d = String(l.telefone).replace(/\D/g, ''); if(d.length >= 10) nos.push(link(h('a', { class:'bv bs tap', text:'Telefone da loja' }), 'tel:+55' + d.replace(/^55/, ''), 'tel-' + l.id)); }
    var av = (l.avaliacoes || []).filter(function(a){ return a && a.texto; }).slice(0, 5);
    if(av.length){
      nos.push(h('h3', { class:'serif h2', text:'Avaliações no Google' }));
      av.forEach(function(a){ nos.push(h('div', { class:'card rev' }, [h('b', { text:a.autor || 'Cliente' }), h('span', { class:'sub', text:a.nota ? String(a.nota).replace('.', ',') + ' ★' : '' }), h('p', { text:a.texto })])); });
    }
    var gu = seguro(l.googleUrl) || seguro(l.maps);
    if(gu) nos.push(link(h('a', { class:'bv bs tap', target:'_blank', rel:'noopener', text:'Ver todas no Google' }), gu, 'google-' + l.id));
    tela(l.nome, '#/lojas', [h('div', { class:'lista' }, nos)]);
  }

  /* ---------- reforma ---------- */
  function reforma(){
    var r = CFG.reforma || {}, ig = seguro(r.instagram) || 'https://www.instagram.com/reformajoias/';
    tela('Reforma Joias', '#/', [h('div', { class:'lista' }, [
      h('p', { class:'txt', text:r.texto || 'A Reforma Joias é o nosso Instagram de joias recuperadas e reformadas, com ouro 18k e preços incríveis. Cada peça é única.' }),
      link(h('a', { class:'bv tap', target:'_blank', rel:'noopener', text:'Ver no Instagram @reformajoias' }), ig, 'reforma-instagram')])]);
  }

  /* ---------- live ---------- */
  function dataBr(iso){ try{ var d = new Date(iso); return d.toLocaleDateString('pt-BR', { weekday:'long', day:'2-digit', month:'long', timeZone:'America/Sao_Paulo' }) + ' às ' + d.toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit', timeZone:'America/Sao_Paulo' }).replace(':', 'h'); }catch(e){ return ''; } }
  function agendaIcs(l){
    var d = new Date(l.quando), f = function(x){ return x.toISOString().replace(/[-:]|\.\d+/g, ''); }, fim = new Date(d.getTime() + 3600e3);
    var t = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nDTSTART:' + f(d) + '\r\nDTEND:' + f(fim) + '\r\nSUMMARY:' + (l.titulo || 'Live Vilaça Joias').replace(/[,;\n]/g, ' ') + '\r\nEND:VEVENT\r\nEND:VCALENDAR';
    var a = h('a', { href:'data:text/calendar;charset=utf-8,' + encodeURIComponent(t), download:'live-vilaca.ics' }); document.body.appendChild(a); a.click(); a.remove();
  }
  function notificar(btn){
    if(!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)){ btn.textContent = 'Seu aparelho não avisa por notificação'; btn.disabled = true; return; }
    btn.disabled = true; btn.textContent = 'Ativando…';
    api('push_chave').then(function(k){
      if(!k || !k.chave) throw new Error('indisponivel');
      return Notification.requestPermission().then(function(p){
        if(p !== 'granted') throw new Error('negado');
        return navigator.serviceWorker.register('/sw.js').then(function(){ return navigator.serviceWorker.ready; }).then(function(reg){
          var b64 = k.chave.replace(/-/g, '+').replace(/_/g, '/'), raw = atob(b64 + '==='.slice((b64.length + 3) % 4)), u8 = new Uint8Array(raw.length);
          for(var i = 0; i < raw.length; i++) u8[i] = raw.charCodeAt(i);
          return reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:u8 });
        });
      });
    }).then(function(sub){ return fetch(window.SUPABASE_URL + '/functions/v1/cartao-publico', { method:'POST', headers:{ 'Content-Type':'application/json', apikey:KEY, Authorization:'Bearer ' + KEY }, body:JSON.stringify({ op:'push_inscrever', sub:JSON.parse(JSON.stringify(sub)) }) }).then(function(r){ return r.json(); }); })
      .then(function(r){ if(!r || r.error) throw new Error('falhou'); btn.textContent = 'Notificações ativadas'; contar('live-notificar'); })
      .catch(function(e){ btn.disabled = false; btn.textContent = e && e.message === 'negado' ? 'Notificações bloqueadas no aparelho' : 'Ativar notificações'; if(e && e.message === 'indisponivel'){ window.open((CFG.live || {}).canal || 'https://www.youtube.com/@vilacajoias', '_blank'); } });
  }
  function live(){
    var l = CFG.live || {}, canal = seguro(l.canal) || 'https://www.youtube.com/@vilacajoias';
    if(l.estado === 'ao_vivo' && seguro(l.linkAoVivo)){ contar('live-aovivo'); location.replace(l.linkAoVivo); return; }
    if(l.estado === 'ao_vivo'){ contar('live-aovivo'); location.replace('/live'); return; }
    var nos = [];
    if(l.estado === 'programada' && l.quando){
      nos.push(h('div', { class:'card lv-card' }, [h('span', { class:'gl lv' , html:ic('youtube', 28, 'r') }), h('b', { text:'Próxima live' }), l.titulo ? h('div', { text:l.titulo }) : null, h('div', { class:'quando', text:dataBr(l.quando) }),
        h('button', { class:'bv tap', type:'button', text:'Adicionar à agenda', onclick:function(){ agendaIcs(l); } })]));
    } else {
      nos.push(h('div', { class:'card lv-card' }, [h('span', { class:'gl lv', html:ic('youtube', 28, 'r') }), h('b', { text:'Nenhuma live programada' }), h('div', { class:'sub', text:'Ative as notificações e avisamos quando a próxima live for marcada.' })]));
    }
    var nb = h('button', { class:'bv tap', type:'button', text:'Ativar notificações' }); nb.addEventListener('click', function(){ notificar(nb); });
    nos.push(nb);
    nos.push(link(h('a', { class:'bv bs tap', target:'_blank', rel:'noopener', text:'Ir para o canal no YouTube' }), canal, 'live-canal'));
    tela('YouTube Live', '#/', [h('div', { class:'lista' }, nos)]);
  }

  /* ---------- rotas ---------- */
  function rota(){
    var hs = location.hash.replace(/^#\/?/, ''), p = hs.split('/'), a = decodeURIComponent(p[1] || '');
    if(location.hash === '#compre'){ if(raiz.className !== 'pg') inicio(); var e = document.getElementById('compre'); if(e) e.scrollIntoView(); return; }
    if(p[0] === 'cat') return categoria(a);
    if(p[0] === 'peca') return peca(a);
    if(p[0] === 'grupos') return grupos();
    if(p[0] === 'lojas') return lojas();
    if(p[0] === 'loja') return loja(a);
    if(p[0] === 'reforma') return reforma();
    if(p[0] === 'live') return live();
    inicio();
  }
  /* o app instalado pelo cliente (?app=cliente) fica marcado neste aparelho; a equipe nunca passa por aqui */
  try{ if(new URLSearchParams(location.search).get('app') === 'cliente') localStorage.setItem('vilaca_cliente', '1'); }catch(e){}
  CFG = leLocal();
  if(CFG) rota();
  carregar().then(function(c){ if(c){ CFG = c; rota(); } });
  window.addEventListener('hashchange', rota);
  window.__home = { rota:rota, cfg:function(){ return CFG; } };
  try{ if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function(){}); }catch(e){}   /* R-302: instalável como app */
})();
