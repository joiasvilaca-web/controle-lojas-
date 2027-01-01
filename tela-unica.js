/* R-413 (30/12, Felipe): TELA ÚNICA DE VENDA + PEDIDO (cartão NOVA VENDA do PDV).
 * É a tela do Pedido com um destino por item. Nada é reimplementado: pagamento, agenda, peso, código e impressão são os do Pedido.
 *   8: Leva hoje · Ajuste · Fabricar (obrigatório)   9: Leva hoje · Ajuste   serviço: vai sozinho para a Fábrica
 *   O AJUSTE vira um item de serviço ligado à peça (ajusteDe), que entra como Oficina no total, no peso e no fechamento.
 *   01/01 (Felipe): cada item começa por Venda ou Serviço; OK vira linha e libera o próximo; o ajuste escolhe um SERVIÇO CADASTRADO;
 *   observação só da via; serviço exige peso de entrada e não tem peso de saída; presente e aro ficam em seção própria, depois do Continuar.
 *   Seções recolhidas: uma aberta por vez; preencheu, abre a próxima. Produto 9: só o botão Ajuste (sem ele, leva hoje).
 *   Nada para a Fábrica = VENDA: segue para a tela de Venda já preenchida. */
(function(){
  'use strict';
  const ATIVA = new URLSearchParams(location.search).get('modo') === 'unica';
  let confirmado = '';   // assinatura dos itens conferidos (mudou item = conferir de novo)
  let ctx = null;        // { holder, redesenhar, cliente(), vendedora(), descricao() }

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const nome = it => String((it && it.produto) || '').trim();
  const eh8 = it => it && it.tipoItem !== 'servico' && /^8/.test(nome(it));
  const eh9 = it => it && it.tipoItem !== 'servico' && /^9/.test(nome(it));
  const cheio = it => !!(it && (it.produtoEstoqueId || nome(it)));
  const ehAjuste = it => !!(it && it.ajusteDe);
  const deVitrine = it => !!(it && (it.destino === 'leva' || it.destino === 'ajuste'));
  const vaiFabrica = it => !!it && (it.tipoItem === 'servico' || it.destino === 'fabricar');
  const lista = itens => (itens || []).filter(it => cheio(it) && !it.devolvido);

  const opcoes = it => eh8(it) ? ['leva', 'ajuste', 'fabricar'] : eh9(it) ? ['leva', 'ajuste'] : [];
  const ROTULO = { leva:['Leva hoje', 'Sai do estoque agora. Pago hoje.'], ajuste:['Ajuste', 'Sai do estoque e vai para a Fábrica. Fica pronta depois: pode ser paga na entrega.'], fabricar:['Fabricar', 'Peça nova: entra na agenda da Fábrica. Pode ficar saldo.'] };

  /* Acerta o destino de cada item (9 já vem em Leva hoje; serviço sempre Fábrica; o que não é 8/9 nem serviço é material da Fábrica)
     e tira o ajuste que ficou sem a peça. */
  const nomeAjuste = (aj, peca) => (aj.ajusteServico ? aj.ajusteServico + ' (' + nome(peca) + ')' : 'AJUSTE - ' + nome(peca)).toUpperCase();
  function metalDoAjuste(aj){ if(typeof window.pesoMetalDoItem === 'function'){ aj.pesoMetal = window.pesoMetalDoItem(aj) || ''; aj.semMetal = window.semMetalDoItem(aj); } }
  function normalizar(itens){
    itens.forEach(it => { if(!ehAjuste(it) && !cheio(it)){ it.destino = ''; it.semMetal = false; } });   // trocou o produto ou o tipo: escolhe de novo
    for(let i = itens.length - 1; i >= 0; i--){
      const a = itens[i];
      if(ehAjuste(a) && !itens.some(p => p.id === a.ajusteDe && p.destino === 'ajuste')) itens.splice(i, 1);
    }
    itens.forEach(it => {
      if(ehAjuste(it)){ const n = nomeAjuste(it, itens.find(p => p.id === it.ajusteDe)); if(it.produto !== n){ it.produto = n; metalDoAjuste(it); } return; }
      if(!cheio(it)) return;
      if(it.tipoItem === 'servico') it.destino = 'fabrica';
      else if(eh9(it)){ if(it.destino !== 'ajuste') it.destino = 'leva'; }
      else if(!eh8(it)) it.destino = 'fabricar';
      else if(!['leva', 'ajuste', 'fabricar'].includes(it.destino)) it.destino = '';
    });
    return itens;
  }
  function definirDestino(itens, peca, destino){
    peca.destino = destino;
    if(deVitrine(peca)){ peca.acessorio = ''; peca.pesoEntrada = ''; peca.pesoAcessorio = ''; peca.pesoMetal = ''; peca.semMetal = true; peca.fotos = []; }
    else { peca.semMetal = false; if(typeof window.pesoMetalDoItem === 'function'){ peca.pesoMetal = window.pesoMetalDoItem(peca) || ''; peca.semMetal = window.semMetalDoItem(peca); } }
    const tem = itens.find(a => a.ajusteDe === peca.id);
    if(destino === 'ajuste' && !tem){
      const novo = { id: 'aj_' + peca.id, ajusteDe: peca.id, destino: 'fabrica', tipoItem: 'servico', avulso: false, produtoEstoqueId: '', produto: 'AJUSTE',
        quantidade: 1, valorUnitario: '', precoOriginal: '', ajusteTipo: 'nenhum', ajusteModo: 'percentual', ajusteQtd: '', ajustePerc: '', ajusteValR: '', observacaoItem: '', semCobranca: '', pesoEntrada: '', fotos: [], _modo: 'ok' };
      itens.splice(itens.indexOf(peca) + 1, 0, novo);
    }
    normalizar(itens);
  }

  /* Serviços do cadastro (sem relógio, que é por Acompanhar pedidos, e sem gravação de copo, que tem tela própria). */
  function servicosCadastrados(){
    let l = []; try{ l = produtosEstoque || []; }catch(e){}
    return l.filter(p => p && p.vendavel !== false && window.produtoEhServico(p) && !/REL[OÓ]GIO/i.test(p.nome || '') && !window.itemEhGravacaoDisparo({ produtoEstoqueId: p.id, produto: p.nome }))
      .sort((x, y) => String(x.nome || '').localeCompare(String(y.nome || ''), 'pt-BR'));
  }
  /* Serviço: peso de entrada obrigatório. Fica fora só o que o cadastro marca como "Não controla metal" e a gravação de copo. */
  function exigePeso(it){
    if(!it || it.tipoItem !== 'servico' || window.itemEhGravacaoDisparo(it)) return false;
    return !window.semMetalDoItem(it);
  }
  const semValor = it => !it.semCobranca && !(Number(it.valorUnitario) > 0);
  const semPeso = it => exigePeso(it) && !(Number(it.pesoEntrada) > 0);

  /* O que falta no item ('' = pode dar OK). */
  function erroItem(itens, it){
    const n = nome(it);
    if(!it.produtoEstoqueId && !(it.avulso && n)) return it.tipoItem === 'servico' ? 'Busque e escolha o serviço.' : 'Busque e escolha o produto.';
    if(/REL[OÓ]GIO/i.test(n) && it.tipoItem === 'servico') return 'Assistência de relógio: volte para a lista, toque em Acompanhar pedidos e lance por lá.';
    if(opcoes(it).length && !opcoes(it).includes(it.destino)) return 'Escolha Leva hoje, Ajuste ou Fabricar: ' + n + '.';
    if(semValor(it)) return 'Informe o valor, ou marque Cortesia ou Garantia: ' + n + '.';
    if(semPeso(it)) return 'Pese a peça do cliente e informe o peso de entrada: ' + n + '.';
    if(it.destino === 'fabricar' && window.itemProdutoMetalTU && window.itemProdutoMetalTU(it)){
      if(!it.acessorio) return 'Escolha o que vai para a Fábrica: ' + n + '.';
      if(it.acessorio !== 'nao' && !(Number(it.pesoEntrada) > 0)) return 'Informe o peso do que vai para a Fábrica: ' + n + '.';
      if(it.acessorio === 'ambos' && !(Number(it.pesoAcessorio) > 0)) return 'Informe o peso do acessório: ' + n + '.';
    }
    if(it.destino === 'ajuste'){
      const aj = itens.find(x => x.ajusteDe === it.id);
      if(!aj || !aj.produtoEstoqueId) return 'Escolha o serviço do ajuste: ' + n + '.';
      if(semValor(aj)) return 'Informe o valor do ajuste, ou marque Cortesia ou Garantia: ' + n + '.';
      if(semPeso(aj)) return 'Pese a peça que vai para a Fábrica (ajuste): ' + n + '.';
    }
    return '';
  }
  /* O que impede de continuar ('' = pode). */
  function erro(itens){
    const l = lista(itens);
    if(!l.length) return 'Busque e inclua ao menos um item.';
    for(const it of l){
      if(ehAjuste(it)) continue;   // conferido junto com a peça
      const e = erroItem(itens, it); if(e) return e;
      if(it._modo !== 'ok') return 'Toque em OK para confirmar o item: ' + nome(it) + '.';
    }
    return '';
  }
  const assinatura = itens => JSON.stringify(lista(itens).map(it => [it.id, it.destino, it.produto, it.quantidade, it.valorUnitario, it.semCobranca, it.produtoEstoqueId, it.pesoEntrada]));
  const naFabrica = itens => lista(itens).filter(vaiFabrica);
  /* R-421: só o que o cliente LEVA hoje é o mínimo de agora; ajuste, fabricação e serviço ficam prontos depois e podem ficar para pagar depois. */
  const minimoHoje = (itens, totalFinal) => {
    if(totalFinal === null || totalFinal === 0) return 0;   // desconto de 100%
    const soma = f => lista(itens).filter(f).reduce((a, it) => a + (it.semCobranca ? 0 : (Number(it.valorUnitario) || 0) * (Number(it.quantidade) || 1)), 0);
    const bruto = soma(() => true), vitrine = soma(it => it.destino === 'leva');
    const fator = bruto > 0 && Number(totalFinal) > 0 ? Number(totalFinal) / bruto : 1;   // desconto no total: rateado pelo valor de cada item
    return Math.round(vitrine * fator * 100) / 100;
  };
  /* Nome do tipo que decide a letra da via: só serviço = S; alguma peça = P. */
  /* R-421: linhas que valem como pagamento de agora. "Restante a pagar depois" (resto) não vale; FIADO escolhido na lista vale. */
  const valeHoje = p => !!p && !p.resto;
  const fiadoEscolhido = pags => (pags || []).some(p => p && p.formaId === '__fiado' && !p.resto);
  const AVISO_FIADO = 'Venda no FIADO: a gerente e o diretor vão ser notificados.';
  const tipoDaLetra = itens => lista(itens).every(it => it.tipoItem === 'servico') ? 'SERVIÇO' : 'FABRICAÇÃO';

  /* ---------- tela ---------- */
  const CSS = `
  .tu-destinos{ display:grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:6px; margin:8px 0 4px; }
  .tu-destinos button{ min-height:36px; border:1px solid var(--line-strong); border-radius:8px; background:transparent; color:inherit; font:inherit; font-size:13px; font-weight:600; cursor:pointer; padding:4px 6px; }
  .tu-destinos button[aria-pressed="true"]{ background:var(--t-primary-strong, #6d1f3c); border-color:var(--t-primary-strong, #6d1f3c); color:#fff; }
  .tu-bloco{ flex-basis:100%; width:100%; grid-column:1 / -1; }
  .tu-dica{ font-size:12.5px; opacity:.75; margin:0 0 6px; }
  .tu-det{ border:1px solid var(--line-strong); border-radius:10px; padding:10px; margin:6px 0; display:grid; gap:8px; }
  .tu-det label{ display:grid; gap:3px; font-size:12.5px; font-weight:600; }
  .tu-det .tu-linha{ display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  .tu-selo{ display:inline-block; font-size:11px; font-weight:700; border:1px solid var(--line-strong); border-radius:999px; padding:2px 9px; margin:4px 0; }
  .tu-falta{ color:var(--danger); font-size:12.5px; font-weight:700; }
  .tu-item{ border:1px solid var(--line-strong); border-left:5px solid var(--t-primary-strong, #6d1f3c); border-radius:10px; background:var(--surface); margin:0 0 12px; overflow:hidden; }
  .tu-item .venda-item-compact{ border:0; border-radius:0; margin:0; background:transparent; font-size:14px; }
  .tu-item .venda-compact-obs, .tu-item .tu-pesolinha{ margin:0 !important; padding:0 12px 8px; }
  .tu-item .foto-grid{ margin:0 12px 10px !important; }
  .tu-num{ flex:none; width:24px; height:24px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; font-size:12px; font-weight:700; background:var(--t-primary-strong, #6d1f3c); color:#fff; }
  .tu-resumo{ font-size:13px; padding:0 12px 8px; }
  .tu-resumo .tu-selo{ margin:0; }
  .tu-sub{ display:flex; gap:10px; align-items:baseline; justify-content:space-between; margin-top:8px; padding-top:8px; border-top:1px dashed var(--line-strong); }
  .tu-sub b{ white-space:nowrap; } .tu-sub small{ display:block; opacity:.75; font-size:12px; }
  .tu-campos{ display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:10px; align-items:end; }
  .tu-campos input, .tu-campos .tu-semcob{ width:100%; height:42px; padding:0 12px; border:1px solid var(--line-strong); border-radius:8px; background:var(--surface); color:var(--ink); font-size:15px; font-weight:400; text-align:left; }
  .tu-campos .tu-semcob{ display:flex; align-items:center; opacity:.7; }
  .tu-dois{ display:grid; grid-template-columns:1fr 1fr; gap:8px; } .tu-dois .btn-ajuste{ height:40px; }
  .tu-ag{ margin:0 0 12px; } .tu-ag p{ margin:0 0 6px; } .tu-ag ul{ margin:0; padding-left:18px; font-size:13px; } .tu-ag .tu-dois{ max-width:340px; margin:6px 0 10px; }
  .tu-tipo{ display:grid !important; grid-template-columns:1fr 1fr; gap:6px !important; max-width:340px; }
  .tu-tipo label{ justify-content:center; min-height:40px; border:1px solid var(--line-strong); border-radius:8px; font-size:14px; }
  .tu-tipo label:has(input:checked){ border-color:var(--t-primary-strong, #6d1f3c); box-shadow:inset 0 0 0 1px var(--t-primary-strong, #6d1f3c); }
  .tu-ok{ width:100%; justify-content:center; margin:10px 0 0 !important; min-height:42px; }
  .tu-mais{ display:inline-flex; width:auto !important; min-height:38px; margin:2px 0 10px !important; padding:0 16px; }
  .tu-destinos.tu-um{ grid-auto-columns:max-content; } .tu-destinos.tu-um button{ min-width:130px; }
  .tu-cab{ display:flex; align-items:center; gap:10px; width:100%; min-height:44px; padding:0; border:0; background:transparent; color:inherit; font:inherit; text-align:left; cursor:pointer; }
  .tu-cab b{ font-size:15px; } .tu-cab span{ flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; text-align:right; font-size:13px; opacity:.8; }
  .tu-cab i{ flex:none; width:9px; height:9px; margin:0 4px 4px; border:solid currentColor; border-width:0 2px 2px 0; transform:rotate(45deg); }
  .tu-sec:not(.tu-fechada) > .tu-cab{ margin-bottom:10px; } .tu-sec:not(.tu-fechada) > .tu-cab i{ transform:rotate(225deg); margin-bottom:-4px; }
  .tu-sec.tu-fechada{ padding-top:6px !important; padding-bottom:6px !important; }
  .tu-fechada > *:not(.tu-cab){ display:none !important; }
  .tu-sec > .tu-cab + .section-label, .tu-sec #itensContainerNova .section-label, .tu-sec #pagamentoContainerNova > .section-label:first-child{ display:none !important; }
  .tu-prox{ display:flex; margin:14px 0 0 auto; min-height:40px; }
  .tu-srv{ position:relative; flex:1 1 220px; }
  .tu-srv input{ width:100%; height:40px; padding:0 12px; border:1px solid var(--line-strong); border-radius:8px; font-size:14px; }
  .tu-secao .crm-row input{ min-width:0; }
  #tuContinuar{ width:100%; margin-top:14px; min-height:44px; }`;

  /* R-422: Consultar vendas e Acompanhar pedidos ficam na LISTA (Lançados), não na tela de lançar. */
  function atalhosLista(main){
    if(!ATIVA) return;
    const sub = main.querySelector('.page-sub');
    if(sub && window.parent !== window && !main.querySelector('#tuAtalhos')){
      const at = document.createElement('div'); at.id = 'tuAtalhos'; at.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px';
      [['pdv', 'Consultar vendas'], ['os', 'Acompanhar pedidos']].forEach(([alvo, rotulo]) => {
        const a = document.createElement('button'); a.type = 'button'; a.className = 'btn btn-ghost'; a.dataset.alvo = alvo; a.textContent = rotulo; a.style.minHeight = '40px';
        a.addEventListener('click', () => window.parent.postMessage({ type:'irParaModulo', alvo }, '*'));
        at.appendChild(a);
      });
      sub.insertAdjacentElement('afterend', at);
    }
  }
  function iniciar(c){
    if(!ATIVA) return;
    ctx = c; confirmado = '';
    if(!document.getElementById('tuCss')){ const s = document.createElement('style'); s.id = 'tuCss'; s.textContent = CSS; document.head.appendChild(s); }
    const main = c.main;
    const h = main.querySelector('.page-title'); if(h) h.textContent = 'Lançar via';
    const sub = main.querySelector('.page-sub'); if(sub) sub.textContent = 'Busque um item de cada vez. O que for para a Fábrica vira pedido; o resto é venda.';
    const itens = main.querySelector('#itensContainerNova');
    if(itens && !main.querySelector('#tuContinuar')){
      const b = document.createElement('button'); b.type = 'button'; b.id = 'tuContinuar'; b.className = 'btn btn-accent'; b.textContent = 'Continuar';
      b.addEventListener('click', conferir);
      itens.parentNode.insertBefore(b, itens.nextSibling);
    }
    montarSecoes(main);
    mostrarResto(false);
  }
  /* Seções recolhidas: uma aberta por vez. */
  const SECOES = [['cliente', 'Cliente e vendedora'], ['itens', 'Itens'], ['presente', 'Presente'], ['obs', 'Observações'], ['agenda', 'Agendamento'], ['pagamento', 'Pagamento']];
  const sec = id => ctx && ctx.main.querySelector('.tu-sec[data-tusec="' + id + '"]');
  const valor = id => { const e = ctx.main.querySelector(id); return e ? String(e.value || '').trim() : ''; };
  const clientePronto = () => !!(ctx.cliente() && ctx.vendedora());
  function resumo(id){
    if(id === 'cliente'){ const c = ctx.cliente(), v = ctx.main.querySelector('#f_vendedora'), o = v && v.value && v.selectedOptions[0]; return [c && c.nome, o && o.textContent.trim()].filter(Boolean).join(' · '); }
    if(id === 'itens'){ const l = lista(ctx.holder.itens), n = l.filter(it => !ehAjuste(it)).length; return n ? n + (n === 1 ? ' item' : ' itens') + ' · ' + window.fmtMoeda(l.reduce((a, it) => a + (it.semCobranca ? 0 : (Number(it.valorUnitario) || 0) * (Number(it.quantidade) || 1)), 0)) : ''; }
    if(id === 'presente'){ const p = window.__crmPresente; return !p ? '' : p.modo === 'presente' ? ['Presente', p.paraQuem].filter(Boolean).join(' · ') : p.modo === 'propria' ? 'Para a própria cliente' : 'Não informou'; }
    if(id === 'obs') return [valor('#f_infoInterna'), valor('#f_descricao')].filter(Boolean).join(' · ');
    if(id === 'agenda') return valor('#f_data').split('-').reverse().join('/');
    return '';
  }
  function resumos(){ SECOES.forEach(([id]) => { const e = sec(id); if(e) e.querySelector('.tu-cab span').textContent = e.classList.contains('tu-fechada') ? resumo(id) : ''; }); }
  function abrir(id, semRolar){
    if(!ctx) return;
    SECOES.forEach(([k]) => { const e = sec(k); if(!e) return; e.classList.toggle('tu-fechada', k !== id); e.querySelector('.tu-cab').setAttribute('aria-expanded', String(k === id)); });
    resumos();
    const e = sec(id); if(e && !semRolar){ const r = e.getBoundingClientRect(); if(r.top < 70 || r.top > window.innerHeight * .6) window.scrollTo({ top: Math.max(0, window.scrollY + r.top - 80), behavior: 'auto' }); }
  }
  /* Próxima seção visível depois desta (presente some quando só há serviço). */
  function proxima(id){
    const i = SECOES.findIndex(x => x[0] === id);
    const n = SECOES.slice(i + 1).find(([k]) => { const e = sec(k); return e && !e.classList.contains('tu-escondido'); });
    if(n) abrir(n[0]);
  }
  function aoCliente(){ const e = ctx && sec('cliente'); if(!e) return; resumos(); if(!e.classList.contains('tu-fechada') && clientePronto()) abrir('itens'); }
  function montarSecoes(main){
    const itens = main.querySelector('#itensContainerNova').closest('.ticket'), cx = {};
    const nova = () => { const d = document.createElement('div'); d.className = 'ticket'; return d; };
    cx.cliente = main.querySelector('#f_clienteAcWrap').closest('.ticket'); cx.itens = itens;
    cx.presente = nova(); cx.obs = nova();
    const cort = main.querySelector('#crmCortesia'); while(cort.nextSibling) cx.obs.appendChild(cort.nextSibling);   // observações e retirada por terceiro: da via, fora dos itens
    const pres = main.querySelector('#crmBlocos'); pres.classList.add('tu-secao'); cx.presente.appendChild(pres);
    itens.insertAdjacentElement('afterend', cx.presente); cx.presente.insertAdjacentElement('afterend', cx.obs);
    cx.agenda = main.querySelector('#f_data').closest('.ticket'); cx.pagamento = main.querySelector('#pagamentoContainerNova').closest('.ticket');
    SECOES.forEach(([id, rotulo]) => {
      const e = cx[id]; e.classList.add('tu-sec'); e.dataset.tusec = id;
      const c = document.createElement('button'); c.type = 'button'; c.className = 'tu-cab'; c.innerHTML = `<b>${rotulo}</b><span></span><i aria-hidden="true"></i>`;
      c.addEventListener('click', () => abrir(e.classList.contains('tu-fechada') ? id : '', true)); e.insertBefore(c, e.firstElementChild);
      if(['cliente', 'presente', 'obs', 'agenda'].includes(id)){ const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-accent tu-prox'; b.textContent = 'Próximo'; b.addEventListener('click', () => proxima(id)); e.appendChild(b); }
    });
    main.querySelector('#f_vendedora').addEventListener('change', aoCliente);
    cx.presente.addEventListener('click', ev => { const m = ev.target.closest && ev.target.closest('[data-m]'); if(m && m.dataset.m !== 'presente' && !pres.querySelector('[data-a]')) proxima('presente'); });
    /* Ao lançar, abre a seção em que falta algo, para o aviso não apontar para um campo recolhido. */
    ['#btnSalvarOrdem', '#btnSolicitarPerm'].forEach(q => { const b = main.querySelector(q); if(b) b.addEventListener('click', () => {
      abrir(!clientePronto() ? 'cliente' : window.CrmCliente && window.CrmCliente.validar() ? 'presente' : !valor('#f_servico') || !valor('#f_data') ? 'agenda' : 'pagamento', clientePronto()); }, true); });
    abrir(clientePronto() ? 'itens' : 'cliente', true);
  }
  /* Presente, aro, observações, agenda, pagamento e salvar só aparecem depois da conferência. */
  function mostrarResto(sim){
    if(!ctx) return;
    const main = ctx.main, b = main.querySelector('#tuContinuar');
    if(b) b.style.display = sim ? 'none' : '';
    const alvos = [];
    const ag = main.querySelector('#f_servico'); if(ag){ const g = ag.closest('.grid-3') || ag.closest('.field'); if(g) alvos.push(g.querySelector('#f_vendedora') ? ag.closest('.field') : g); }
    ['#f_data', '#slotBanner', '#codeArea', '#pagamentoContainerNova', '#btnSalvarRascunho', '#btnSalvarOrdem', '#btnSolicitarPerm', '#btnTenhoCodigo', '#solicitacaoBox'].forEach(s => { const e = main.querySelector(s); if(e) alvos.push(s === '#f_data' ? (e.closest('.field') || e) : e); });
    if(sim && window.CrmCliente) window.CrmCliente.atualizar();
    ['presente', 'obs', 'agenda', 'pagamento'].forEach(id => { const e = sec(id); if(e) alvos.push(e); });
    alvos.forEach(e => { e.classList.toggle('tu-escondido', !sim); });
    const pr = sec('presente'), cb = main.querySelector('#crmBlocos'); if(pr && sim && cb && !cb.innerHTML) pr.classList.add('tu-escondido');   // só serviço: não pergunta
    const ti = main.querySelector('#btnToggleInfoInternaOS'), ib = main.querySelector('#osInfoInternaBox');   // observação interna: uma só, da via, já aberta
    if(ti) ti.style.display = 'none';
    if(ib) ib.style.display = 'block';
    if(!document.getElementById('tuCssEsc')){ const s = document.createElement('style'); s.id = 'tuCssEsc'; s.textContent = '.tu-escondido{ display:none !important; }'; document.head.appendChild(s); }
  }

  /* Chamada a cada redesenho dos itens. */
  function decorar(wrap, holder, redesenhar){
    if(!ATIVA || !holder.telaUnica) return;
    normalizar(holder.itens);
    if(confirmado && confirmado !== assinatura(holder.itens)){ confirmado = ''; mostrarResto(false); }
    let num = 0;
    wrap.querySelectorAll('.item-row[data-idx], .venda-item-compact[data-idx]').forEach(el => {
      const it = holder.itens[Number(el.dataset.idx)];
      if(!it) return;
      if(ehAjuste(it)){ el.style.display = 'none'; let v = el.nextElementSibling; while(v && !v.hasAttribute('data-idx')){ v.style.display = 'none'; v = v.nextElementSibling; } return; }
      const fotos = el.querySelector('.item-row-fotos'); if(fotos && !vaiFabrica(it)) fotos.style.display = 'none';   // foto só de serviço e do que vai ser fabricado
      if(!cheio(it)) return;
      const bloco = document.createElement('div'); bloco.className = 'tu-bloco'; bloco.dataset.tu = it.id;
      const ops = opcoes(it), aj = holder.itens.find(a => a.ajusteDe === it.id);
      if(!el.classList.contains('item-row')){   // confirmado: só a linha, com o resumo
        bloco.innerHTML = `<div class="tu-resumo"><span class="tu-selo">${it.tipoItem === 'servico' ? 'Serviço · Fábrica' : it.destino === 'ajuste' ? 'Venda · com ajuste' : it.destino === 'leva' ? 'Venda · leva hoje' : 'Fabricar'}</span>${aj ? `<div class="tu-sub"><span>${esc(aj.ajusteServico || 'Ajuste')}${Number(aj.pesoEntrada) > 0 ? `<small>Peso de entrada: ${window.pesoFmtTU(aj.pesoEntrada)}</small>` : ''}</span><b>${aj.semCobranca ? (aj.semCobranca === 'cortesia' ? 'Cortesia' : 'Garantia') : window.fmtMoeda(Number(aj.valorUnitario) || 0)}</b></div>` : ''}</div>`;
        const cx = document.createElement('div'); cx.className = 'tu-item';   // cada item em uma caixa própria, numerada
        const resto = []; let v = el.nextElementSibling; while(v && !v.hasAttribute('data-idx')){ resto.push(v); v = v.nextElementSibling; }
        el.parentNode.insertBefore(cx, el); cx.appendChild(el); cx.appendChild(bloco);
        resto.forEach(x => { if(!x.className || x.classList.contains('muted')) x.classList.add('tu-pesolinha'); cx.appendChild(x); });
        const n = document.createElement('span'); n.className = 'tu-num'; n.textContent = ++num; el.insertBefore(n, el.firstChild);
        return;
      }
      if(ops.length){
        bloco.innerHTML = `<div class="tu-destinos${eh9(it) ? ' tu-um' : ''}" role="group" aria-label="O que fazer com esta peça">${ops.filter(d => !(eh9(it) && d === 'leva')).map(d => `<button type="button" data-tudest="${d}" aria-pressed="${it.destino === d}">${ROTULO[d][0]}</button>`).join('')}</div>`
          + (it.destino ? `<p class="tu-dica">${eh9(it) && it.destino === 'leva' ? 'O cliente leva hoje. Toque em Ajuste só se a peça for para a Fábrica.' : ROTULO[it.destino][1]}</p>` : '<p class="tu-falta">Escolha uma opção.</p>');
      } else if(it.tipoItem === 'servico') bloco.innerHTML = '<span class="tu-selo">Vai para a Fábrica</span>';
      if(aj && it.destino === 'ajuste') bloco.appendChild(blocoAjuste(aj, holder, redesenhar));
      bloco.querySelectorAll('[data-tudest]').forEach(b => b.addEventListener('click', () => { definirDestino(holder.itens, it, eh9(it) && it.destino === 'ajuste' ? 'leva' : b.dataset.tudest); redesenhar(); }));
      const peso = el.querySelector('.item-row-peso');
      const est = el.querySelector('.item-row-estoque'); if(est && it.tipoItem === 'servico') est.style.display = 'none';   // serviço não tem estoque
      if(peso && ops.length && it.destino !== 'fabricar') peso.style.display = 'none';
      const antes = peso || fotos; if(antes) el.insertBefore(bloco, antes); else el.appendChild(bloco);
    });
    wrap.querySelectorAll('.item-row [data-itadd]').forEach(b => { b.classList.add('tu-ok'); b.textContent = 'OK'; b.title = 'Confirmar este item'; b.closest('.item-row').appendChild(b); });
    const mais = wrap.querySelector('[data-itnovo]'); if(mais){ mais.classList.add('tu-mais'); mais.textContent = '+ Adicionar item'; wrap.appendChild(mais); }
  }
  /* Ajuste: serviço do cadastro, valor (ou Cortesia/Garantia) e peso. Os campos não redesenham a tela, para o toque no OK não se perder. */
  function blocoAjuste(aj, holder, redesenhar){
    const d = document.createElement('div'); d.className = 'tu-det'; d.dataset.tuaj = aj.id;
    d.innerHTML = `<label for="tuSrv">Serviço do ajuste *</label>
      ${aj.produtoEstoqueId ? `<div class="prod-ac-sel"><b>${esc(aj.ajusteServico)}</b><button type="button" class="pa-clr" data-tusrvlimpa aria-label="Trocar serviço" title="Trocar serviço">×</button></div>`
        : '<div class="tu-srv"><input id="tuSrv" data-tusrv autocomplete="off" spellcheck="false" placeholder="Toque e escolha o serviço cadastrado"><div class="prod-ac-drop" data-tusrvlista style="display:none;"></div></div>'}
      <div class="tu-campos">
        <label>Valor do ajuste (R$) *${aj.semCobranca ? '<span class="tu-semcob">Sem cobrança</span>' : `<input type="number" min="0" step="0.01" inputmode="decimal" placeholder="0,00" data-tuf="valorUnitario" value="${esc(aj.valorUnitario)}">`}</label>
        ${exigePeso(aj) ? `<label>Peso de entrada (g) *<input type="number" min="0" step="0.01" inputmode="decimal" placeholder="obrigatório" data-tuf="pesoEntrada" value="${esc(aj.pesoEntrada)}"></label>` : ''}
      </div>
      <div class="tu-dois">
        <button type="button" class="btn-ajuste ${aj.semCobranca === 'cortesia' ? 'ativo-semcob' : ''}" data-tusem="cortesia">Cortesia</button>
        <button type="button" class="btn-ajuste ${aj.semCobranca === 'garantia' ? 'ativo-semcob' : ''}" data-tusem="garantia">Garantia</button>
      </div>`;
    d.querySelectorAll('[data-tuf]').forEach(inp => inp.addEventListener('input', () => { aj[inp.dataset.tuf] = inp.value; }));
    d.querySelectorAll('[data-tusem]').forEach(b => b.addEventListener('click', () => {
      const t = b.dataset.tusem; aj.semCobranca = aj.semCobranca === t ? '' : t; if(aj.semCobranca){ aj.valorCheio = Number(aj.valorUnitario) || Number(aj.valorCheio) || 0; aj.valorUnitario = 0; } else aj.valorUnitario = aj.valorCheio || ''; redesenhar(); }));
    const limpa = d.querySelector('[data-tusrvlimpa]');
    if(limpa) limpa.addEventListener('click', () => { aj.produtoEstoqueId = ''; aj.ajusteServico = ''; aj.precoOriginal = ''; aj.valorCheio = 0; aj.valorUnitario = aj.semCobranca ? 0 : ''; redesenhar(); });
    const inp = d.querySelector('[data-tusrv]'), cx = d.querySelector('[data-tusrvlista]');
    if(inp){
      const mostrar = () => {
        const todos = servicosCadastrados(), t = inp.value.trim(), l = t ? window.filtrarProdutosBusca(todos, t) : todos;
        cx.innerHTML = l.length ? l.map(p => `<div class="prod-ac-item" data-tusrvid="${esc(p.id)}"><b>${esc(p.nome)}</b><span>${p.precoVenda != null && p.precoVenda !== '' ? window.fmtMoeda(p.precoVenda) : ''}</span></div>`).join('') : '<div class="prod-ac-item">Nenhum serviço cadastrado com esse nome.</div>';
        cx.style.display = 'block';
        cx.querySelectorAll('[data-tusrvid]').forEach(o => o.addEventListener('mousedown', e => {
          e.preventDefault(); const p = l.find(x => x.id === o.dataset.tusrvid); if(!p) return;
          aj.produtoEstoqueId = p.id; aj.ajusteServico = String(p.nome || '').trim(); aj.avulso = false; aj.precoOriginal = p.precoVenda != null ? p.precoVenda : '';
          if(aj.semCobranca) aj.valorCheio = Number(p.precoVenda) || 0; else aj.valorUnitario = p.precoVenda || '';
          redesenhar();
        }));
      };
      inp.addEventListener('focus', mostrar); inp.addEventListener('input', mostrar);
      inp.addEventListener('keydown', e => { if(e.key === 'Escape') cx.style.display = 'none'; if(e.key === 'Enter'){ e.preventDefault(); const u = cx.querySelectorAll('[data-tusrvid]'); if(u.length === 1) u[0].dispatchEvent(new MouseEvent('mousedown')); } });
      inp.addEventListener('blur', () => setTimeout(() => { cx.style.display = 'none'; }, 150));
    }
    return d;
  }

  /* R-419: o agendamento sai dos itens. Só a cravação é perguntada (muda o prazo e não está no cadastro da peça). */
  function desenharAgenda(pl, cravacao, aoResponder){
    const e = sec('agenda'); if(!e) return;
    const campo = e.querySelector('#f_servico').closest('.field'); campo.style.display = 'none';
    const dica = e.querySelector('p.muted'); if(dica) dica.style.display = 'none';
    let cx = e.querySelector('#tuAgenda'); if(!cx){ cx = document.createElement('div'); cx.id = 'tuAgenda'; cx.className = 'tu-ag'; campo.parentNode.parentNode.insertBefore(cx, campo.parentNode); }
    const falta = !!(pl && pl.falta); campo.parentNode.style.display = falta || !pl ? 'none' : '';
    let tipos = []; try{ tipos = config.serviceTypes || []; }catch(x){}
    const nomeT = id => (tipos.find(t => t.id === id) || {}).nome || '', outros = pl ? Object.keys(pl.vagasTipo).filter(id => id !== pl.principal) : [];
    if(pl && pl.crav) cravacao = pl.crav;
    cx.innerHTML = (pl && pl.cravServ && pl.temFabricacao ? '<p>Tem serviço de cravação: vale o prazo <b>com cravação</b>.</p>' : pl && pl.temFabricacao ? `<p><b>A peça a fabricar tem cravação?</b></p><div class="tu-dois" role="group" aria-label="Tem cravação?">${[['nao', 'Não'], ['sim', 'Sim']].map(([v, r]) => `<button type="button" class="btn-ajuste ${cravacao === v ? 'ativo-semcob' : ''}" aria-pressed="${cravacao === v}" data-tucrav="${v}">${r}</button>`).join('')}</div>` : '')
      + (pl && pl.principal ? `<p>Data marcada sozinha pelo prazo maior: <b>${esc(nomeT(pl.principal))}</b>.</p>${outros.length ? `<ul><li>Vai junto, na mesma data: ${outros.map(id => esc(nomeT(id)) + ' (' + pl.vagasTipo[id] + ')').join(', ')}</li></ul>` : ''}` : '');
    cx.querySelectorAll('[data-tucrav]').forEach(b => b.addEventListener('click', () => aoResponder(b.dataset.tucrav)));
    resumos();
  }

  function dialogo(html, aoConfirmar){
    const velho = document.getElementById('tuConfere'); if(velho) velho.remove();
    const d = document.createElement('div'); d.id = 'tuConfere'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-modal', 'true');
    d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;';
    d.innerHTML = `<div style="background:#fff;color:#1d1d1f;border-radius:14px;max-width:440px;width:100%;max-height:85vh;overflow:auto;padding:20px 22px;">${html}
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;"><button type="button" class="btn btn-ghost" id="tuVoltar">Voltar</button><button type="button" class="btn btn-accent" id="tuOk">Confirmar</button></div></div>`;
    document.body.appendChild(d);
    d.querySelector('#tuVoltar').addEventListener('click', () => d.remove());
    d.querySelector('#tuOk').addEventListener('click', () => { d.remove(); aoConfirmar(); });
  }

  function conferir(){
    const itens = ctx.holder.itens;
    normalizar(itens);
    const e = erro(itens);
    if(e){ window.showToast(e); return; }
    const vao = naFabrica(itens);
    const leva8 = lista(itens).filter(it => eh8(it) && it.destino === 'leva');
    const titulo = vao.length ? `Vai para a Fábrica: ${vao.length} ${vao.length === 1 ? 'item' : 'itens'}` : 'Nada vai para a Fábrica';
    dialogo(`<h3 style="margin:0 0 8px;">${titulo}</h3>${vao.length ? '<ul style="margin:0 0 8px;padding-left:18px;">' + vao.map(it => `<li>${esc(nome(it))}</li>`).join('') + '</ul>' : ''}
      ${leva8.length ? `<p style="margin:0;font-weight:700;color:#9a3412;">Atenção: o cliente leva hoje, sem ajuste: ${leva8.map(it => esc(nome(it))).join(', ')}.</p>` : ''}`, () => {
      if(!vao.length){ irParaVenda(); return; }
      confirmado = assinatura(itens);
      mostrarResto(true); proxima('itens');
      if(window.__agendaItensMudou) window.__agendaItensMudou();
    });
  }

  /* Via toda de venda direta: entrega para a tela de Venda (mesmas regras de sempre). */
  function irParaVenda(){
    const dados = { itens: lista(ctx.holder.itens).map(it => ({ ...it })), cliente: ctx.cliente() || null, vendedora: ctx.vendedora() || '' };
    if(window.parent !== window) window.parent.postMessage({ type:'irParaModulo', alvo:'pdv', telaUnicaVenda: dados }, '*');
    else { try{ sessionStorage.setItem('tuVenda', JSON.stringify(dados)); }catch(e){} location.href = 'vendas.html'; }
    window.__tuEnviado = dados; confirmado = '';
    if(window.parent !== window) setTimeout(() => window.renderView && window.renderView(), 300);   // volta a tela em branco para a próxima venda
  }

  /* Trava do salvar: sem conferir os itens atuais não grava. */
  function liberado(itens){
    if(!ATIVA) return true;
    const e = erro(itens);
    if(e){ window.showToast(e); abrir('itens'); return false; }
    if(!confirmado || confirmado !== assinatura(itens)){ window.showToast('Toque em Continuar e confira o que vai para a Fábrica.'); mostrarResto(false); abrir('itens'); return false; }
    return true;
  }

  window.TelaUnica = { ativa: ATIVA, atalhosLista, normalizar, definirDestino, erro, erroItem, exigePeso, servicosCadastrados, lista, naFabrica, vaiFabrica, deVitrine, minimoHoje, valeHoje, fiadoEscolhido, AVISO_FIADO, tipoDaLetra, assinatura, iniciar, decorar, conferir, liberado, abrir, aoCliente, desenharAgenda,
    _confirmar(itens){ confirmado = assinatura(itens); } };
})();
