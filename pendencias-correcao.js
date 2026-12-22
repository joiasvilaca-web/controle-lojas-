/* 06/12 (Felipe, REGRAS.md R-171/R-172) PENDÊNCIAS OBRIGATÓRIAS DE QUEM LANÇOU A VIA
 * 1) Lista fixa (painel_ordens_kv › 'pendencias_correcao_r171'): vias com item zerado sem cortesia/garantia, sem item,
 *    com valor e sem pagamento, pagas a mais que o total e vendas com nota "Sim" sem número.
 * 2) Pendência da Fábrica sem ciente (via em PENDÊNCIA da vendedora): trava até ela dar o CIENTE (07/12: recado ao cliente não destrava).
 *    3) 07/12 (R-185): encaixe pedido que a Fábrica não respondeu até a abertura do caixa do dia seguinte: trava a vendedora da via até a Fábrica liberar/recusar.
 * - Ao abrir o app: tela firme com cada via, "Ir para a via", Ciente/Falar com cliente, "Preciso lançar uma via" (urgência, 2x/dia,
 *   o Vilaça é avisado) e "Sair". Tarja vermelha no rodapé enquanto houver pendência.
 * - Trava de Vendas/Pedidos: PendCorr.podeLancar(gatewayCall, user, alerta) → Promise<bool>.
 * - Correção que mexe em dinheiro exige explicação ao Vilaça; a diretoria recebe antes × agora, alertas e urgências usadas.
 * Servidor: Edge Function pendencias-api (sessão do usuário).
 */
(function(){
  'use strict';
  function num(v){ var n = Number(v); return isFinite(n) ? n : 0; }
  function fm(v){ return 'R$ ' + num(v).toLocaleString('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 }); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function nomeItem(it){ return String((it && (it.n || it.produtoNome || it.produto || it.descricao)) || 'item').replace(/^\d+\s*-?\s*/, ''); }
  var STATUS = { aguardando:'APROVADO', enviado_fabrica:'ENVIADO P/ FÁBRICA', em_producao:'EM PRODUÇÃO', pendencia:'PENDÊNCIA', oficina_pronto:'LIBERADO PELA FÁBRICA', produzido:'PRODUZIDO', pronto:'PRONTO', entregue:'ENTREGUE', cancelado:'CANCELADO', abandonada:'ABANDONADA', rascunho:'RASCUNHO', concluida:'CONCLUÍDA', finalizada:'FINALIZADA' };
  var LOJAS = { loja_mc:'Marechal', loja_jb:'João Beraldo', loja_jn:'Jardim Norte', loja_rj:'Reforma', loja_ec:'Ecommerce' };
  var CHEFE = 'Vilaça';

  async function api(user, body){
    var r = await fetch((window.SUPABASE_URL || '') + '/functions/v1/pendencias-api', { method:'POST', headers:{ 'Content-Type':'application/json', apikey:window.SUPABASE_ANON_KEY, Authorization:'Bearer ' + window.SUPABASE_ANON_KEY }, body: JSON.stringify(Object.assign({ senha: user && user.senha }, body)) });
    return r.json();
  }
  var API = { chamar: api };   // os testes trocam por um falso

  function somaPagos(p){ return (p.pagamentos || []).filter(function(x){ return x && x.formaId !== '__fiado'; }).reduce(function(a, x){ return a + num(x.valorBase != null ? x.valorBase : x.valor); }, 0); }

  /** Compara a via de hoje com como ela estava (entrada da lista) — o que falta corrigir, o que ela fez e os alertas. */
  function avaliar(e, p){
    p = p || {};
    var tipo = e.tipo || 'zerado';
    var acoes = [], alertas = [], problemas = [];
    if(tipo === 'nota_sem_numero'){
      var tem = String(p.numeroNota || '').trim();
      if(p.emissaoNota === 'sim' && !tem) problemas.push('Nota fiscal marcada "Sim" sem o número da nota.');
      else if(tem) acoes.push('Informou a nota nº ' + tem + '.');
      return fim(e, p, problemas, acoes, alertas, false, false, 0);
    }
    var cancelada = ['cancelado', 'abandonada', 'cancelada'].indexOf(p.status) >= 0;
    var itens = (p.itens || []).filter(function(i){ return i && !i.devolvido; });
    var zerados = itens.filter(function(i){ return !i.semCobranca && !(num(i.valorUnitario) > 0); });
    var cobrado = itens.filter(function(i){ return !i.semCobranca; }).reduce(function(a, i){ return a + num(i.valorUnitario) * (num(i.quantidade) || 1); }, 0);
    var pags = (p.pagamentos || []).filter(function(x){ return x && num(x.valor) > 0; });
    var totPag = pags.reduce(function(a, x){ return a + num(x.valor); }, 0);
    if(tipo === 'pago_a_mais'){
      var exc = Math.round((somaPagos(p) - num(p.valorTotal)) * 100) / 100;
      if(!cancelada && exc > 0.5) problemas.push('Pagamentos (' + fm(somaPagos(p)) + ') passam do total da via (' + fm(p.valorTotal) + ') em ' + fm(exc) + '. Acerte o valor da via ou os pagamentos.');
      else acoes.push('Total da via ' + fm(p.valorTotal) + ' · pagamentos ' + fm(somaPagos(p)) + '.');
      if(cancelada) alertas.push('CANCELOU a via.');
      alertas.push('Via paga a mais que o total — conferir o caixa.');
      return fim(e, p, problemas, acoes, alertas, true, false, totPag);
    }
    if(!cancelada){
      if(!itens.length) problemas.push('Via sem nenhum item lançado.');
      if(zerados.length) problemas.push('Item com valor zerado e sem CORTESIA/GARANTIA: ' + zerados.map(nomeItem).join(', ') + '.');
      if(!zerados.length && cobrado > 0 && !num(p.valorTotal) && !pags.length) problemas.push('Tem valor (' + fm(cobrado) + ') e nenhum pagamento lançado.');
    }
    var antes = e.itens || [];
    var zerou = false;
    antes.forEach(function(a, i){
      var agora = itens[i];
      if(!a || a.sc || !(num(a.v) > 0)) return;
      if(!agora || agora.semCobranca || !(num(agora.valorUnitario) > 0)){ zerou = true; alertas.push('ZEROU um valor que existia: ' + nomeItem(a) + ' (' + fm(num(a.v) * (num(a.q) || 1)) + ').'); }
    });
    itens.forEach(function(i, k){
      var a = antes[k];
      if(i.semCobranca && !(a && a.sc)) acoes.push('Marcou ' + (i.semCobranca === 'garantia' ? 'GARANTIA' : 'CORTESIA') + ': ' + nomeItem(i) + '.');
    });
    if(cobrado > 0 && !(num(e.valorTotal) > 0) && tipo !== 'sem_pagamento') acoes.push('Lançou valor: ' + fm(cobrado) + '.');
    if(itens.length && !antes.length) acoes.push('Lançou item: ' + itens.map(nomeItem).join(', ') + '.');
    if(pags.length){
      acoes.push('Lançou pagamento: ' + pags.map(function(x){ return String(x.formaNome || x.forma || x.formaId || 'forma').replace(/^__/, '').replace(/^pt_/, '').toUpperCase() + ' ' + fm(x.valor); }).join(' + ') + '.');
      alertas.push('PAGAMENTO LANÇADO de ' + fm(totPag) + ' — conferir se o valor está no caixa.');
    }
    if(cancelada) alertas.push('CANCELOU a via.');
    if(e.entregue) alertas.push('A via já estava ENTREGUE: o cliente pode ter levado a peça sem pagar.');
    var dinheiro = !!(e.entregue || tipo === 'sem_pagamento' || pags.length || cobrado > 0 || zerou || cancelada);
    return fim(e, p, problemas, acoes, alertas, dinheiro, zerou, totPag);
  }
  function fim(e, p, problemas, acoes, alertas, dinheiro, zerou, pagou){
    var corr = p.correcaoR171 || null;
    var explicada = !!(corr && String(corr.justificativa || '').trim().length >= 10);
    var etapa = problemas.length ? 'corrigir' : (dinheiro && !explicada ? 'explicar' : 'ok');
    return { problemas:problemas, acoes:acoes, alertas:alertas, zerou:zerou, pagou:pagou, envolveDinheiro:dinheiro, explicada:explicada, correcao:corr, etapa:etapa, resolvida: etapa === 'ok', status:p.status };
  }
  /* 22/12 (R-389): chave da pendência = código da via (1ª palavra do texto) */
  function chaveDe(s){ var m = String(s || '').match(/^[A-Za-z0-9]+/); return m ? m[0].toUpperCase() : ''; }
  function repetidas(st, vias){ var pul = (st.urg && st.urg.puladas) || []; return (vias || []).map(chaveDe).filter(function(c, i, a){ return c && pul.indexOf(c) >= 0 && a.indexOf(c) === i; }); }
  function obOficina(p){ return (p.observacoes || []).filter(function(x){ return x && x.origem === 'oficina'; }).sort(function(a, b){ return (b.criadoEm || 0) - (a.criadoEm || 0); })[0] || null; }

  async function carregar(user){
    if(!user || user.nivel === 'diretoria' || user.nivel === 'oficina') return { lista:[], pendOficina:[], pendEncaixe:[], pendNota:[], urg:{ restantes:2, ativa:false } };
    var r = await API.chamar(user, { op:'minhas' });
    if(!r || !r.ok) throw new Error((r && r.error) || 'sem resposta');
    var lista = (r.vias || []).map(function(x){ return { e:x.e, p:x.p, a: x.p ? avaliar(x.e, x.p) : { problemas:['Não foi possível carregar a via agora.'], acoes:[], alertas:[], etapa:'corrigir', resolvida:false } }; }).filter(function(x){ return !x.a.resolvida; });
    var pendOficina = (r.pendOficina || []).map(function(x){ return { id:x.id, p:x.p, ob: obOficina(x.p) }; }).filter(function(x){ return x.ob; });
    var pendEncaixe = (r.pendEncaixe || []).filter(function(x){ return x && x.p; });
    var pendNota = (r.pendNota || []).filter(function(x){ return x && x.p; });   // 08/12 (R-197)
    return { lista:lista, pendOficina:pendOficina, pendEncaixe:pendEncaixe, pendNota:pendNota, urg: r.urg || { restantes:0, ativa:false } };
  }
  function total(st){ return st.lista.length + st.pendOficina.length + (st.pendEncaixe || []).length + (st.pendNota || []).length; }

  /** Trava de Vendas e Pedidos: false = bloqueada. Com liberação de urgência ativa, usa e deixa passar. */
  async function podeLancar(gw, user, alerta, onde){
    var st;
    try{ st = await carregar(user); }catch(e){ console.error('PendCorr podeLancar', e); return true; }
    var n = total(st);
    if(!n) return true;
    var vias = st.lista.map(function(x){ return x.e.via; }).concat(st.pendOficina.map(function(x){ return (x.p.codigoVia || '') + ' (pendência da Fábrica)'; }), (st.pendEncaixe || []).map(function(x){ return (x.p.codigoVia || '') + ' (encaixe sem resposta da Fábrica)'; })).concat((st.pendNota || []).map(function(x){ return (x.p.codigoVia || '') + ' (nota fiscal sem número)'; }));
    if(st.urg && st.urg.ativa){
      try{ await API.chamar(user, { op:'consumir', onde: onde || '' }); }catch(e){}
      (alerta || window.alert)('LIBERAÇÃO DE URGÊNCIA USADA. O ' + CHEFE + ' foi avisado. Volte agora e resolva as pendências: ' + vias.join(', ') + '.');
      return true;
    }
    var rep = repetidas(st, vias);
    if(rep.length){ (alerta || window.alert)('VOCÊ ESTÁ BLOQUEADA PARA VENDAS E PEDIDOS.\n\nA pendência ' + rep.join(', ') + ' já foi pulada uma vez e não pode ser pulada de novo.\n\nCorrija ' + (rep.length > 1 ? 'essas vias' : 'essa via') + ' no aviso vermelho do app para voltar a lançar.'); return false; }
    var msg = 'VOCÊ ESTÁ BLOQUEADA PARA VENDAS E PEDIDOS.\n\nPendências em seu nome: ' + vias.join(', ') + '.\n\nResolva todas no aviso vermelho do app.'
      + (st.urg && st.urg.restantes > 0 ? '\n\nSe precisa lançar esta via com URGÊNCIA, toque em OK. O ' + CHEFE + ' vai receber aviso de que você pulou o aviso, e você só tem ' + st.urg.restantes + (st.urg.restantes === 1 ? ' liberação' : ' liberações') + ' hoje.' : '\n\nVocê já usou as 2 liberações de urgência de hoje.');
    if(st.urg && st.urg.restantes > 0){
      if(!window.confirm(msg)) return false;
      var u = await API.chamar(user, { op:'urgencia', pendentes:n, vias:vias });
      if(!u || !u.ok){ (alerta || window.alert)((u && u.error) || 'Não foi possível liberar agora.'); return false; }
      try{ await API.chamar(user, { op:'consumir', onde: onde || '' }); }catch(e){}
      (alerta || window.alert)('Liberado este lançamento. O ' + CHEFE + ' foi avisado. Você só pode fazer isso mais ' + (u.restantes || 0) + (u.restantes === 1 ? ' vez' : ' vezes') + ' hoje. Depois do lançamento, volte e resolva os problemas que você criou.');
      return true;
    }
    (alerta || window.alert)(msg);
    return false;
  }

  /* ───────────────────────── tela (shell) ───────────────────────── */
  var CSS = '.pc-bar{position:fixed;left:50%;transform:translateX(-50%);bottom:12px;width:max-content;max-width:calc(100% - 24px);box-sizing:border-box;z-index:9000;background:#9b1c1c;color:#fff;font:600 14px/1.3 system-ui,sans-serif;padding:8px 12px;border-radius:12px;display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap;box-shadow:0 4px 14px rgba(0,0,0,.3);}'   /* 06/12: tarja flutuante no meio — não cobre o Sair do menu */
    + '.pc-bar button{background:#fff;color:#9b1c1c;border:0;border-radius:8px;font-weight:700;padding:6px 12px;cursor:pointer;min-height:34px;}'
    + '.pc-ov{position:fixed;inset:0;z-index:9500;background:rgba(0,0,0,.55);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:24px 12px;}'
    + '.pc-box{background:var(--surface,#fff);color:var(--ink,#1b1b1b);max-width:780px;width:100%;border-radius:14px;padding:18px 18px 14px;box-shadow:0 10px 40px rgba(0,0,0,.35);font:14px/1.45 system-ui,sans-serif;}'
    + '.pc-box h2{margin:0 0 6px;font-size:19px;color:#9b1c1c;} .pc-box h3{margin:14px 0 6px;font-size:15px;} .pc-firme{background:#fdecec;border:1px solid #e3a3a3;color:#7a1414;border-radius:10px;padding:10px 12px;margin:8px 0 12px;font-weight:600;}'
    + '.pc-card{border:1px solid var(--line,#ddd);border-radius:12px;padding:10px 12px;margin:0 0 10px;background:var(--surface-2,#fafafa);}'
    + '.pc-top{display:flex;gap:8px;align-items:center;flex-wrap:wrap;} .pc-via{font-family:monospace;font-weight:800;font-size:15px;} .pc-st{font-size:12px;border:1px solid var(--line,#ccc);border-radius:999px;padding:1px 8px;}'
    + '.pc-err{color:#9b1c1c;margin:6px 0 0;padding-left:18px;} .pc-ok{color:#0f6b40;margin:6px 0 0;padding-left:18px;} .pc-alr{background:#fff4d6;border:1px solid #e6c36a;color:#6b4a00;border-radius:8px;padding:6px 8px;margin-top:6px;font-weight:600;}'
    + '.pc-b{min-height:38px;border-radius:8px;border:1px solid #8a98a5;background:#fff;color:#1b1b1b;font-weight:700;padding:0 12px;cursor:pointer;} .pc-b.pri{background:#9b1c1c;border-color:#9b1c1c;color:#fff;} .pc-b:disabled{opacity:.6;}'
    + '.pc-acoes{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center;} .pc-box textarea{width:100%;min-height:74px;margin-top:6px;border:1px solid #c9a0a0;border-radius:8px;padding:8px;font:inherit;box-sizing:border-box;}'
    + '.pc-sub{font-size:12.5px;color:var(--ink-faint,#666);} .pc-rod{display:flex;justify-content:space-between;gap:8px;margin-top:10px;flex-wrap:wrap;} .pc-rod>div{display:flex;gap:8px;flex-wrap:wrap;}'
    + '.pc-click{cursor:pointer;}.pc-click:hover{outline:2px solid #8a1538;}.pc-motivo{margin:6px 0 2px;padding:6px 8px;border-radius:8px;background:#fff0e0;color:#8a4b00;}';
  function css(){ if(document.getElementById('pcCss')) return; var s = document.createElement('style'); s.id = 'pcCss'; s.textContent = CSS; document.head.appendChild(s); }
  function fechar(){ var o = document.getElementById('pcOv'); if(o) o.remove(); }

  function topo(e, status){ return '<div class="pc-top"><span class="pc-via">' + esc(e.via) + '</span><b>' + esc(e.cliente || '') + '</b><span class="pc-st">' + esc(STATUS[status] || status || '') + '</span><span class="pc-sub">' + esc((e.tabela === 'vendas_pdv' ? 'Venda · ' : 'Pedido · ') + (LOJAS[e.lojaId] || e.lojaId || '')) + '</span></div>'; }
  function cardLista(x){
    var e = x.e, a = x.a;
    var ehNota = e.tipo === 'nota_sem_numero' && a.etapa === 'corrigir';
    var html = '<div class="pc-card' + (a.etapa === 'corrigir' ? ' pc-click' : '') + '"' + (ehNota ? ' data-nota="' + esc(e.id) + '|' + esc(e.tabela || 'ordens_servico') + '"' : (a.etapa === 'corrigir' ? ' data-cardir="' + esc(e.id) + '|' + esc(e.tabela || 'ordens_servico') + '"' : '')) + '>' + topo(e, a.status || e.status);
    if(a.etapa === 'corrigir'){
      html += '<ul class="pc-err">' + a.problemas.map(function(t){ return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
      if(e.tipo === 'nota_sem_numero') html += '<div class="pc-sub" style="margin-top:4px;">Toque na linha para digitar o número da nota fiscal emitida.</div>';
      else if(e.tipo === 'pago_a_mais') html += '<div class="pc-sub" style="margin-top:4px;">Abra a via, acerte o valor dos itens ou os pagamentos. Depois explique ao ' + CHEFE + ' o que aconteceu.</div>';
      else html += '<div class="pc-sub" style="margin-top:4px;">Não cobrou: marque CORTESIA ou GARANTIA no item. Cobrou: lance o valor e o pagamento. Sem item: lance o item feito.</div>';
      if(e.entregue) html += '<div class="pc-alr">Esta via já foi ENTREGUE. O cliente pode ter levado a peça sem pagar — depois de corrigir, você vai ter que explicar ao ' + CHEFE + '.</div>';
    } else {
      html += '<ul class="pc-ok">' + (a.acoes.length ? a.acoes : ['Via corrigida.']).map(function(t){ return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
      if(a.zerou) html += '<div class="pc-alr">ATENÇÃO: você zerou um valor que existia. Isso ficou registrado e o ' + CHEFE + ' será avisado.</div>';
      if(a.pagou > 0) html += '<div class="pc-alr">Você lançou pagamento de ' + esc(fm(a.pagou)) + '. Essa informação vai para o ' + CHEFE + ' e o valor precisa estar no caixa.</div>';
      if(e.entregue) html += '<div class="pc-alr">Esta via já tinha sido ENTREGUE. Explique se o cliente levou a peça sem pagar e por quê.</div>';
      html += '<label style="display:block;margin-top:8px;font-weight:700;">Explique ao ' + CHEFE + ' como foi resolvido e por que a via ficou assim:</label>'
        + '<textarea data-just="' + esc(e.id) + '" placeholder="Ex.: o cliente pagou no Pix no dia 20/11 e eu não lancei; já conferi no caixa."></textarea>';
    }
    html += '<div class="pc-acoes"><button type="button" class="pc-b" data-ir="' + esc(e.id) + '" data-tab="' + esc(e.tabela || 'ordens_servico') + '">Ir para a via</button>'
      + (a.etapa === 'explicar' ? '<button type="button" class="pc-b pri" data-enviar="' + esc(e.id) + '">Enviar explicação ao ' + CHEFE + '</button>' : '') + '</div></div>';
    return html;
  }
  function cardOficina(x){
    var p = Object.assign({ id:x.id }, x.p), ob = x.ob, motivo = String(ob.descricao || '').replace(/^\[OFICINA\]\s*/, '').trim();
    var html = '<div class="pc-card">' + topo({ via:p.codigoVia, cliente:p.cliente, lojaId:p.lojaId }, p.status)
      + '<div class="pc-motivo"><b>Fábrica:</b> ' + esc(motivo || 'pendência registrada') + '</div>'
      + '<div class="pc-sub">Dê o CIENTE para destravar (falar com o cliente é bom, mas não destrava). Enquanto não der o ciente, você fica bloqueada.</div>';
    html += (window.RecadoCliente && p.telefone ? RecadoCliente.linhaHtml(p, ob, { rotulo:'Falar com cliente' }) : '');
    html += '<div class="pc-acoes">' + (window.RecadoCliente ? RecadoCliente.cienteHtml(p, ob) : '<button type="button" class="pc-b pri" data-ciente="' + esc(x.id) + '|' + esc(ob.id) + '">Ciente</button>')
      + '<button type="button" class="pc-b" data-ir="' + esc(x.id) + '" data-tab="ordens_servico">Ir para a via</button></div></div>';
    return html;
  }

  /* 08/12 (R-197): nota fiscal marcada "Sim" sem número, de dia anterior — trava até informar o número */
  function cardNota(x){
    var p = Object.assign({ id:x.id }, x.p);
    return '<div class="pc-card pc-click" data-nota="' + esc(x.id) + '|' + esc(x.tabela || 'ordens_servico') + '" role="button" tabindex="0" title="Toque para informar o número da nota">' + topo({ via:p.codigoVia, cliente:p.cliente, lojaId:p.lojaId, tabela:x.tabela }, p.status)
      + '<div class="pc-motivo"><b>Nota fiscal marcada "Sim" e sem o número da nota.</b> Toque aqui para digitar o número.</div>'
      + '<div class="pc-acoes"><button type="button" class="pc-b" data-ir="' + esc(x.id) + '" data-tab="' + esc(x.tabela || 'ordens_servico') + '">Abrir via inteira</button></div></div>';
  }
  /* R-362: popup só para digitar o nº da nota (Salvar / Cancelar); salvando, a via sai da pendência */
  function popupNota(opts, id, tabela, depois){
    var ov2 = document.createElement('div'); ov2.className = 'pc-ov'; ov2.id = 'pcNotaOv'; ov2.style.zIndex = '2147483600';
    ov2.innerHTML = '<div class="pc-box" style="max-width:380px;" role="dialog" aria-modal="true"><h2 style="font-size:18px;">Número da nota fiscal</h2>'
      + '<input id="pcNotaNum" inputmode="numeric" autocomplete="off" placeholder="Só números" style="width:100%;min-height:44px;font-size:18px;font-weight:700;padding:8px 10px;border:2px solid #8a1538;border-radius:10px;">'
      + '<div class="pc-rod"><div><button type="button" class="pc-b" id="pcNotaCancel">Cancelar</button></div><div><button type="button" class="pc-b pri" id="pcNotaSalvar">Salvar</button></div></div></div>';
    document.body.appendChild(ov2);
    var inp = document.getElementById('pcNotaNum'); setTimeout(function(){ try{ inp.focus(); }catch(e){} }, 60);
    var fechar2 = function(){ ov2.remove(); };
    document.getElementById('pcNotaCancel').addEventListener('click', fechar2);
    var salvar = async function(){
      var n = String(inp.value || '').replace(/\D/g, '');
      if(!n){ alert('Digite só os números da nota.'); inp.focus(); return; }
      var b = document.getElementById('pcNotaSalvar'); b.disabled = true;
      var r = await API.chamar(opts.user, { op:'notaNumero', tabela:tabela, id:id, numero:n });
      if(!r || !r.ok){ b.disabled = false; alert((r && r.error) || 'Não foi possível salvar. Confira a internet e tente de novo.'); return; }
      fechar2(); depois();
    };
    document.getElementById('pcNotaSalvar').addEventListener('click', salvar);
    inp.addEventListener('keydown', function(e){ if(e.key === 'Enter'){ e.preventDefault(); salvar(); } });
  }

  function cardEncaixe(x){
    var p = Object.assign({ id:x.id }, x.p), a = p.autorizacao || {}, d = new Date(x.desde);
    var desde = ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2);
    return '<div class="pc-card pc-click" data-cardir="' + esc(x.id) + '|ordens_servico">' + topo({ via:p.codigoVia, cliente:p.cliente, lojaId:p.lojaId }, p.status)
      + '<div class="pc-motivo"><b>Encaixe pedido em ' + desde + ' e a Fábrica ainda não respondeu.</b>' + (a.motivo ? ' Motivo: ' + esc(a.motivo) : '') + '</div>'
      + '<div class="pc-sub">A via é sua: cobre a Fábrica (ligue, vá até lá) para liberar ou recusar o encaixe. Você fica bloqueada até a Fábrica responder.</div>'
      + '<div class="pc-acoes"><button type="button" class="pc-b" data-ir="' + esc(x.id) + '" data-tab="ordens_servico">Ir para a via</button></div></div>';
  }

  async function abrirVendedora(opts, st){
    css(); fechar();
    var n = total(st);
    var ov = document.createElement('div'); ov.className = 'pc-ov'; ov.id = 'pcOv';
    ov.innerHTML = '<div class="pc-box" role="dialog" aria-modal="true" aria-labelledby="pcTit"><h2 id="pcTit">PENDÊNCIAS OBRIGATÓRIAS — VOCÊ ESTÁ BLOQUEADA</h2>'
      + '<div class="pc-firme">Há ' + n + (n === 1 ? ' pendência em seu nome' : ' pendências em seu nome') + '. Enquanto houver pendência, você está BLOQUEADA para lançar VENDAS e PEDIDOS. '
      + 'Confira e resolva todas hoje. Tudo o que envolve dinheiro precisa de explicação ao ' + CHEFE + ', e cada alteração fica registrada.</div>'
      + (st.pendOficina.length ? '<h3>Pendências da Fábrica — dê o ciente</h3>' + st.pendOficina.map(cardOficina).join('') : '')
      + ((st.pendEncaixe || []).length ? '<h3>Encaixe sem resposta da Fábrica — cobre a Fábrica</h3>' + st.pendEncaixe.map(cardEncaixe).join('') : '')
      + ((st.pendNota || []).length ? '<h3>Nota fiscal sem número — informe o número</h3>' + st.pendNota.map(cardNota).join('') : '')
      + (st.lista.length ? '<h3>Vias com erro de valor, pagamento ou nota</h3>' + st.lista.map(cardLista).join('') : '')
      + '<div class="pc-rod"><div><button type="button" class="pc-b" id="pcUrg">Preciso lançar uma via</button><button type="button" class="pc-b" id="pcSair">Sair do login</button></div>'
      + '<div><button type="button" class="pc-b" id="pcAtualizar">Já corrigi — conferir de novo</button><button type="button" class="pc-b" id="pcFechar">Fechar e ir corrigir</button></div></div>'
      + '<div class="pc-sub" style="margin-top:6px;">Liberações de urgência hoje: ' + (st.urg.restantes || 0) + ' de 2. Cada pendência só pode ser pulada UMA vez: na segunda, só voltando a lançar depois de corrigir.</div></div>';
    document.body.appendChild(ov);
    var refazer = function(){ verificar(opts, true); };
    document.getElementById('pcFechar').addEventListener('click', fechar);
    document.getElementById('pcAtualizar').addEventListener('click', refazer);
    document.getElementById('pcSair').addEventListener('click', function(){ fechar(); barra(opts, 0); if(opts.sair) opts.sair(); });
    document.getElementById('pcUrg').addEventListener('click', async function(){
      var repB = repetidas(st, st.lista.map(function(x){ return x.e.via; }));
      if(repB.length){ alert('A pendência ' + repB.join(', ') + ' já foi pulada uma vez e não pode ser pulada de novo. Corrija para voltar a lançar.'); return; }
      if(!(st.urg.restantes > 0)){ alert('Você já usou as 2 liberações de urgência de hoje. Resolva as pendências para voltar a lançar.'); return; }
      if(!confirm('LIBERAÇÃO DE URGÊNCIA\n\nO ' + CHEFE + ' vai receber aviso de que você pulou o aviso de pendências.\nVocê só pode fazer isso mais ' + (st.urg.restantes - 1) + (st.urg.restantes - 1 === 1 ? ' vez' : ' vezes') + ' hoje.\n\nDepois do lançamento, volte e resolva os problemas que você criou.\n\nConfirmar?')) return;
      var u = await API.chamar(opts.user, { op:'urgencia', pendentes:n, vias: st.lista.map(function(x){ return x.e.via; }) });
      if(!u || !u.ok){ alert((u && u.error) || 'Não foi possível liberar agora.'); return; }
      fechar();
      alert('Liberado 1 lançamento. O ' + CHEFE + ' foi avisado. Lance a via agora e volte para resolver as pendências.');
    });
    ov.querySelectorAll('[data-ir]').forEach(function(b){ b.addEventListener('click', function(ev){ ev.stopPropagation(); fechar(); try{ opts.abrirVia(b.dataset.ir, b.dataset.tab === 'vendas_pdv' ? 'venda' : 'pedido'); }catch(e){ console.error(e); } }); });
    ov.querySelectorAll('[data-nota]').forEach(function(c){ var abrir = function(){ var k = c.dataset.nota.split('|'); popupNota(opts, k[0], k[1], refazer); }; c.addEventListener('click', abrir); c.addEventListener('keydown', function(e){ if(e.key === 'Enter') abrir(); }); });
    ov.querySelectorAll('[data-cardir]').forEach(function(c){ c.addEventListener('click', function(ev){ if(ev.target.closest('button,textarea,input,a')) return; var k = c.dataset.cardir.split('|'); fechar(); try{ opts.abrirVia(k[0], k[1] === 'vendas_pdv' ? 'venda' : 'pedido'); }catch(e){ console.error(e); } }); });
    ov.querySelectorAll('[data-enviar]').forEach(function(b){ b.addEventListener('click', async function(){
      var x = st.lista.filter(function(y){ return y.e.id === b.dataset.enviar; })[0];
      var ta = ov.querySelector('[data-just="' + b.dataset.enviar + '"]');
      var t = String(ta && ta.value || '').trim();
      if(t.length < 20){ alert('Explique com detalhes (pelo menos uma frase completa): como foi resolvido e por que a via ficou assim.'); if(ta) ta.focus(); return; }
      b.disabled = true;
      var r = await API.chamar(opts.user, { op:'explicar', tabela: x.e.tabela || 'ordens_servico', id: x.e.id, texto: t, acoes: x.a.acoes, alertas: x.a.alertas });
      if(!r || !r.ok){ b.disabled = false; alert('Não foi possível gravar. Confira a internet e tente de novo.'); return; }
      refazer();
    }); });
    // pendências da Fábrica: ciente e recado ao cliente (recado-cliente.js)
    var mapa = {}; st.pendOficina.forEach(function(x){ mapa[x.id] = x; });
    var ctxRec = { senha: opts.user.senha, nomeUsuario: opts.user.apelido || opts.user.nome || '',
      achar: function(oid, obid){ var x = mapa[oid]; if(!x) return null; var ob = (x.p.observacoes || []).filter(function(o){ return o && o.id === obid; })[0]; return ob ? { order: Object.assign({ id:x.id }, x.p), ob: ob } : null; },
      gravar: async function(oid, obid, recado){ var r = await API.chamar(opts.user, { op:'recado', id:oid, obId:obid, recado:recado }); return !!(r && r.ok); },
      ciente: async function(oid, obid){ var r = await API.chamar(opts.user, { op:'ciente', id:oid, obId:obid }); return !!(r && r.ok); },
      lojaNome: function(id){ return LOJAS[id] || ''; }, statusNome: function(o){ return STATUS[o.status] || o.status; }, aoMudar: refazer };
    if(window.RecadoCliente) RecadoCliente.ligar(ov, ctxRec);
    ov.querySelectorAll('[data-ciente]').forEach(function(b){ b.addEventListener('click', async function(){ var k = b.dataset.ciente.split('|'); b.disabled = true; if(await ctxRec.ciente(k[0], k[1])) refazer(); else b.disabled = false; }); });
  }

  function barra(opts, n){
    css();
    var b = document.getElementById('pcBar');
    if(!n){ if(b) b.remove(); return; }
    if(!b){ b = document.createElement('div'); b.id = 'pcBar'; b.className = 'pc-bar'; document.body.appendChild(b); }
    b.innerHTML = '<span>BLOQUEADA PARA VENDAS E PEDIDOS: ' + n + (n === 1 ? ' pendência' : ' pendências') + ' para resolver.</span><button type="button" id="pcVer">Ver pendências</button>' + (opts.sair ? '<button type="button" id="pcBarSair">Sair</button>' : '');
    document.getElementById('pcVer').addEventListener('click', function(){ verificar(opts, true, true); });
    var bs = document.getElementById('pcBarSair'); if(bs) bs.addEventListener('click', function(){ fechar(); barra(opts, 0); opts.sair(); });
  }

  async function verificar(opts, forcar, abrir){
    var st = await carregar(opts.user);
    var n = total(st);
    barra(opts, n);
    try{ window.dispatchEvent(new CustomEvent('pendcorr:total', { detail:{ n:n, notas:(st.pendNota || []).length, fabrica:st.pendOficina.length, outras:st.lista.length + (st.pendEncaixe || []).length } })); }catch(e){}   // 08/12 (R-197): o Vilacinha avisa
    var aberto = !!document.getElementById('pcOv');
    if(!n){ if(aberto){ fechar(); alert('Pendências resolvidas. Vendas e pedidos liberados.'); } return st; }
    if(abrir || aberto || !opts._mostrou){ opts._mostrou = true; abrirVendedora(opts, st); }
    return st;
  }

  /* Diretoria: o que cada uma fez (antes × agora), alertas, explicação e urgências usadas. */
  function chaveVisto(user){ return 'vilaca_pc_visto_' + (user && user.id || ''); }
  async function abrirDiretoria(opts, forcar){
    var r = await API.chamar(opts.user, { op:'diretoria' });
    if(!r || !r.ok) return;
    var st = (r.vias || []).map(function(x){ return { e:x.e, p:x.p, a: x.p ? avaliar(x.e, x.p) : { problemas:['via não encontrada'], acoes:[], alertas:[], resolvida:false } }; });
    var visto = 0; try{ visto = Number(localStorage.getItem(chaveVisto(opts.user))) || 0; }catch(e){}
    var explicadas = st.filter(function(x){ return x.a.correcao && x.a.correcao.em; });
    var urg = (r.urgencias || []);
    var novas = explicadas.filter(function(x){ return x.a.correcao.em > visto; });
    var urgNovas = urg.filter(function(u){ return u.em > visto; });
    if(!forcar && !novas.length && !urgNovas.length) return;
    var pendentes = st.filter(function(x){ return !x.a.resolvida; });
    var porV = {}; pendentes.forEach(function(x){ var v = x.e.vendedora || '?'; porV[v] = (porV[v] || 0) + 1; });
    css(); fechar();
    var lista = (forcar ? explicadas : novas).sort(function(a, b){ return b.a.correcao.em - a.a.correcao.em; });
    var urgLista = (forcar ? urg.slice(-30) : urgNovas).slice().reverse();
    var ov = document.createElement('div'); ov.className = 'pc-ov'; ov.id = 'pcOv';
    ov.innerHTML = '<div class="pc-box" role="dialog" aria-modal="true"><h2>Pendências — retorno das vendedoras</h2>'
      + '<div class="pc-sub">Ainda pendentes (lista de correção): ' + (pendentes.length ? Object.keys(porV).map(function(v){ return esc(v) + ' ' + porV[v]; }).join(' · ') : 'nenhuma') + '</div>'
      + (urgLista.length ? '<h3>Pularam o aviso (liberação de urgência)</h3>' + urgLista.map(function(u){ return '<div class="pc-alr">' + esc(u.nome) + ' — ' + esc(new Date(u.em).toLocaleString('pt-BR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' })) + (u.negada ? ' · TENTOU PULAR DE NOVO ' + esc((u.chaves || []).join(', ')) + ' — continua BLOQUEADA até corrigir' : ' · ' + (u.pendentes || 0) + ' pendência(s)' + ((u.chaves || []).length ? ' (' + esc(u.chaves.join(', ')) + ')' : '') + (u.consumidaEm ? ' · lançou ' + esc(u.onde || 'via') : ' · ainda não lançou')) + '</div>'; }).join('') : '')
      + (lista.length ? '<h3>Correções explicadas</h3>' + lista.map(function(x){
          var c = x.a.correcao, alertas = x.a.alertas || [];
          return '<div class="pc-card">' + topo(x.e, x.e.status).replace('<b>', '<b>' + esc(x.e.vendedora || '') + ' · ')
            + '<div class="pc-sub" style="margin-top:4px;">Antes: ' + esc((x.e.itens || []).map(function(i){ return nomeItem(i) + ' ' + (i.sc ? String(i.sc).toUpperCase() : fm(num(i.v) * (num(i.q) || 1))); }).join(' + ') || (x.e.tipo === 'nota_sem_numero' ? 'nota "Sim" sem número' : 'sem item')) + '</div>'
            + '<ul class="pc-ok">' + (x.a.acoes.length ? x.a.acoes : ['(sem mudança registrada)']).map(function(t){ return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>'
            + alertas.map(function(t){ return '<div class="pc-alr">' + esc(t) + '</div>'; }).join('')
            + '<div style="margin-top:6px;"><b>Explicação de ' + esc(c.por || '') + ':</b> ' + esc(c.justificativa) + '</div>'
            + '<div class="pc-acoes"><button type="button" class="pc-b" data-ir="' + esc(x.e.id) + '" data-tab="' + esc(x.e.tabela || 'ordens_servico') + '">Ir para a via</button></div></div>';
        }).join('') : '<p class="pc-sub">Nenhuma explicação nova.</p>')
      + '<div class="pc-rod"><div></div><div><button type="button" class="pc-b pri" id="pcCiente">Ciente</button></div></div></div>';
    document.body.appendChild(ov);
    document.getElementById('pcCiente').addEventListener('click', function(){ try{ localStorage.setItem(chaveVisto(opts.user), String(Date.now())); }catch(e){} fechar(); });
    ov.querySelectorAll('[data-ir]').forEach(function(b){ b.addEventListener('click', function(){ fechar(); try{ opts.abrirVia(b.dataset.ir, b.dataset.tab === 'vendas_pdv' ? 'venda' : 'pedido'); }catch(e){} }); });
  }

  var timer = null;
  async function iniciarShell(opts){
    if(!opts || !opts.user) return;
    fechar(); barra(opts, 0);
    try{
      if(opts.user.nivel === 'diretoria'){ await abrirDiretoria(opts, false); return; }
      if(opts.user.nivel === 'oficina') return;
      await verificar(opts, true);
      if(timer) clearInterval(timer);
      timer = setInterval(function(){ if(!document.getElementById('pcOv')) verificar(opts, true).catch(function(){}); }, 5 * 60 * 1000);
    }catch(e){ console.error('PendCorr', e); }
  }

  window.PendCorr = { iniciarShell:iniciarShell, podeLancar:podeLancar, avaliar:avaliar, carregar:carregar, abrirDiretoria:abrirDiretoria, verificar:verificar, API:API };
})();
