/* 06/12 (Felipe, REGRAS.md R-171) CORREÇÃO OBRIGATÓRIA DE VIAS
 * Vias antigas com item de valor zerado (sem cortesia/garantia), sem item ou com valor e sem pagamento.
 * A lista fixa (quem lançou, como estava) fica em painel_ordens_kv › 'pendencias_correcao_r171' (gravada pela diretoria/Claude).
 * - Ao abrir o app, a responsável vê as vias dela com o erro, o botão "Ir para a via" e fica BLOQUEADA para vendas e pedidos.
 * - Correção que mexe em dinheiro (via entregue, valor lançado, pagamento, valor zerado, via cancelada) exige explicação ao Felipe Sousa.
 * - A diretoria recebe o que cada uma fez (antes × agora), com alerta quando zerou valor, lançou pagamento ou a via já estava entregue.
 * Uso: PendCorr.iniciarShell({ gatewayCall, user, abrirVia(id) })  •  PendCorr.podeLancar(gatewayCall, user, alerta) → Promise<bool>
 */
(function(){
  'use strict';
  var KEY = 'pendencias_correcao_r171';
  var cache = null, cacheEm = 0;
  function num(v){ var n = Number(v); return isFinite(n) ? n : 0; }
  function fm(v){ return 'R$ ' + num(v).toLocaleString('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 }); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function norm(s){ return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim(); }
  function nomeItem(it){ return String((it && (it.n || it.produtoNome || it.produto || it.descricao)) || 'item').replace(/^\d+\s*-?\s*/, ''); }
  var STATUS = { aguardando:'APROVADO', enviado_fabrica:'ENVIADO P/ FÁBRICA', em_producao:'EM PRODUÇÃO', pendencia:'PENDÊNCIA', oficina_pronto:'LIBERADO PELA FÁBRICA', produzido:'PRODUZIDO', pronto:'PRONTO', entregue:'ENTREGUE', cancelado:'CANCELADO', abandonada:'ABANDONADA', rascunho:'RASCUNHO' };
  var LOJAS = { loja_mc:'Marechal', loja_jb:'João Beraldo', loja_jn:'Jardim Norte', loja_rj:'Reforma', loja_ec:'Ecommerce' };

  async function registro(gw, forcar){
    if(cache && !forcar && Date.now() - cacheEm < 60000) return cache;
    try{
      var r = await gw({ op:'kvGet', table:'painel_ordens_kv', params:{ key:KEY } });
      var v = r && !r.error ? r.value : null;
      cache = (v && Array.isArray(v.vias)) ? v : { vias:[] };
    }catch(e){ console.error('PendCorr registro', e); cache = { vias:[] }; }
    cacheEm = Date.now();
    return cache;
  }
  function daPessoa(e, user){
    if(!user) return false;
    if(e.vendedoraId && user.funcionarioId && e.vendedoraId === user.funcionarioId) return true;
    if(e.vendedoraId && user.id && e.vendedoraId === user.id) return true;
    return false;
  }

  /** Compara a via de hoje com como ela estava (entrada da lista) — o que falta corrigir, o que ela fez e os alertas. */
  function avaliar(e, p){
    p = p || {};
    var cancelada = ['cancelado', 'abandonada'].indexOf(p.status) >= 0;
    var itens = (p.itens || []).filter(function(i){ return i && !i.devolvido; });
    var zerados = itens.filter(function(i){ return !i.semCobranca && !(num(i.valorUnitario) > 0); });
    var cobrado = itens.filter(function(i){ return !i.semCobranca; }).reduce(function(a, i){ return a + num(i.valorUnitario) * (num(i.quantidade) || 1); }, 0);
    var pags = (p.pagamentos || []).filter(function(x){ return x && num(x.valor) > 0; });
    var totPag = pags.reduce(function(a, x){ return a + num(x.valor); }, 0);
    var problemas = [];
    if(!cancelada){
      if(!itens.length) problemas.push('Via sem nenhum item lançado.');
      if(zerados.length) problemas.push('Item com valor zerado e sem CORTESIA/GARANTIA: ' + zerados.map(nomeItem).join(', ') + '.');
      if(!zerados.length && cobrado > 0 && !num(p.valorTotal) && !pags.length) problemas.push('Tem valor (' + fm(cobrado) + ') e nenhum pagamento lançado.');
    }
    var acoes = [], alertas = [];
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
    if(cobrado > 0 && !(num(e.valorTotal) > 0) && e.tipo !== 'sem_pagamento') acoes.push('Lançou valor: ' + fm(cobrado) + '.');
    if(itens.length && !antes.length) acoes.push('Lançou item: ' + itens.map(nomeItem).join(', ') + '.');
    if(pags.length){
      acoes.push('Lançou pagamento: ' + pags.map(function(x){ return String(x.formaNome || x.forma || x.formaId || 'forma') .replace(/^__/, '').toUpperCase() + ' ' + fm(x.valor); }).join(' + ') + '.');
      alertas.push('PAGAMENTO LANÇADO de ' + fm(totPag) + ' — conferir se o valor está no caixa.');
    }
    if(cancelada) alertas.push('CANCELOU a via.');
    if(e.entregue) alertas.push('A via já estava ENTREGUE: o cliente pode ter levado a peça sem pagar.');
    var envolveDinheiro = !!(e.entregue || e.tipo === 'sem_pagamento' || pags.length || cobrado > 0 || zerou || cancelada);
    var corr = p.correcaoR171 || null;
    var explicada = !!(corr && String(corr.justificativa || '').trim().length >= 10);
    var etapa = problemas.length ? 'corrigir' : (envolveDinheiro && !explicada ? 'explicar' : 'ok');
    return { problemas:problemas, acoes:acoes, alertas:alertas, zerou:zerou, pagou:totPag, envolveDinheiro:envolveDinheiro, explicada:explicada, correcao:corr, etapa:etapa, resolvida: etapa === 'ok', status:p.status, valorTotal:num(p.valorTotal), cobrado:cobrado };
  }

  async function lerVia(gw, id){
    try{ var r = await gw({ op:'selectOne', table:'ordens_servico', params:{ column:'id', value:id } }); return (r && r.data && r.data.payload) ? r.data.payload : null; }
    catch(e){ return null; }
  }
  async function estado(gw, lista){
    var out = [];
    for(var i = 0; i < lista.length; i += 6){
      var parte = await Promise.all(lista.slice(i, i + 6).map(async function(e){ var p = await lerVia(gw, e.id); return { e:e, p:p, a: p ? avaliar(e, p) : { problemas:['Não foi possível carregar a via agora.'], acoes:[], alertas:[], etapa:'corrigir', resolvida:false } }; }));
      out = out.concat(parte);
    }
    return out;
  }
  async function minhasPendentes(gw, user, forcar){
    if(!user || user.nivel === 'diretoria' || user.nivel === 'oficina') return [];
    var reg = await registro(gw, forcar);
    var minhas = reg.vias.filter(function(e){ return daPessoa(e, user); });
    if(!minhas.length) return [];
    var st = await estado(gw, minhas);
    return st.filter(function(x){ return !x.a.resolvida; });
  }

  /** Trava de Vendas e Pedidos: false = bloqueada (mostra o motivo). */
  async function podeLancar(gw, user, alerta){
    try{
      var pend = await minhasPendentes(gw, user, true);
      if(!pend.length) return true;
      var msg = 'VOCÊ ESTÁ BLOQUEADA PARA VENDAS E PEDIDOS.\n\nHá ' + pend.length + (pend.length === 1 ? ' via lançada por você' : ' vias lançadas por você') + ' com erro de valor ou de pagamento: '
        + pend.map(function(x){ return x.e.via; }).join(', ') + '.\n\nCorrija todas e explique ao Felipe Sousa as que envolvem dinheiro. As pendências estão no aviso vermelho no topo do app.';
      (alerta || window.alert)(msg);
      return false;
    }catch(e){ console.error('PendCorr podeLancar', e); return true; }
  }

  /* ───────────────────────── tela (shell) ───────────────────────── */
  var CSS = '.pc-bar{position:fixed;left:0;right:0;bottom:0;z-index:9000;background:#9b1c1c;color:#fff;font:600 14px/1.3 system-ui,sans-serif;padding:8px 14px;display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;box-shadow:0 2px 8px rgba(0,0,0,.25);}'
    + '.pc-bar button{background:#fff;color:#9b1c1c;border:0;border-radius:8px;font-weight:700;padding:6px 12px;cursor:pointer;min-height:34px;}'
    + '.pc-ov{position:fixed;inset:0;z-index:9500;background:rgba(0,0,0,.55);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:24px 12px;}'
    + '.pc-box{background:var(--surface,#fff);color:var(--ink,#1b1b1b);max-width:760px;width:100%;border-radius:14px;padding:18px 18px 14px;box-shadow:0 10px 40px rgba(0,0,0,.35);font:14px/1.45 system-ui,sans-serif;}'
    + '.pc-box h2{margin:0 0 6px;font-size:19px;color:#9b1c1c;} .pc-firme{background:#fdecec;border:1px solid #e3a3a3;color:#7a1414;border-radius:10px;padding:10px 12px;margin:8px 0 12px;font-weight:600;}'
    + '.pc-card{border:1px solid var(--line,#ddd);border-radius:12px;padding:10px 12px;margin:0 0 10px;background:var(--surface-2,#fafafa);}'
    + '.pc-top{display:flex;gap:8px;align-items:center;flex-wrap:wrap;} .pc-via{font-family:monospace;font-weight:800;font-size:15px;} .pc-st{font-size:12px;border:1px solid var(--line,#ccc);border-radius:999px;padding:1px 8px;}'
    + '.pc-err{color:#9b1c1c;margin:6px 0 0;padding-left:18px;} .pc-ok{color:#0f6b40;margin:6px 0 0;padding-left:18px;} .pc-alr{background:#fff4d6;border:1px solid #e6c36a;color:#6b4a00;border-radius:8px;padding:6px 8px;margin-top:6px;font-weight:600;}'
    + '.pc-b{min-height:38px;border-radius:8px;border:1px solid #8a98a5;background:#fff;color:#1b1b1b;font-weight:700;padding:0 12px;cursor:pointer;} .pc-b.pri{background:#9b1c1c;border-color:#9b1c1c;color:#fff;} .pc-b:disabled{opacity:.6;}'
    + '.pc-acoes{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;} .pc-box textarea{width:100%;min-height:74px;margin-top:6px;border:1px solid #c9a0a0;border-radius:8px;padding:8px;font:inherit;box-sizing:border-box;}'
    + '.pc-sub{font-size:12.5px;color:var(--ink-faint,#666);} .pc-rod{display:flex;justify-content:flex-end;gap:8px;margin-top:8px;}';
  function css(){ if(document.getElementById('pcCss')) return; var s = document.createElement('style'); s.id = 'pcCss'; s.textContent = CSS; document.head.appendChild(s); }
  function fechar(){ var o = document.getElementById('pcOv'); if(o) o.remove(); }

  function cardVendedora(x){
    var e = x.e, a = x.a;
    var html = '<div class="pc-card" data-id="' + esc(e.id) + '"><div class="pc-top"><span class="pc-via">' + esc(e.via) + '</span><b>' + esc(e.cliente || '') + '</b><span class="pc-st">' + esc(STATUS[a.status || e.status] || a.status || e.status || '') + '</span><span class="pc-sub">' + esc(LOJAS[e.lojaId] || e.lojaId || '') + '</span></div>';
    if(a.etapa === 'corrigir'){
      html += '<ul class="pc-err">' + a.problemas.map(function(t){ return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
      html += '<div class="pc-sub" style="margin-top:4px;">Não cobrou: marque CORTESIA ou GARANTIA no item. Cobrou: lance o valor e o pagamento. Sem item: lance o item feito.</div>';
      if(e.entregue) html += '<div class="pc-alr">Esta via já foi ENTREGUE. O cliente pode ter levado a peça sem pagar — depois de corrigir, você vai ter que explicar ao Felipe Sousa.</div>';
    } else {
      html += '<ul class="pc-ok">' + (a.acoes.length ? a.acoes : ['Via corrigida.']).map(function(t){ return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
      if(a.zerou) html += '<div class="pc-alr">ATENÇÃO: você zerou um valor que existia. Isso ficou registrado e o Felipe Sousa será avisado.</div>';
      if(a.pagou > 0) html += '<div class="pc-alr">Você lançou pagamento de ' + esc(fm(a.pagou)) + '. Essa informação vai para o Felipe Sousa e o valor precisa estar no caixa.</div>';
      if(e.entregue) html += '<div class="pc-alr">Esta via já tinha sido ENTREGUE. Explique se o cliente levou a peça sem pagar e por quê.</div>';
      html += '<label style="display:block;margin-top:8px;font-weight:700;">Explique ao Felipe Sousa como foi resolvido e por que a via ficou assim:</label>'
        + '<textarea data-just="' + esc(e.id) + '" placeholder="Ex.: o cliente pagou no Pix no dia 20/11 e eu não lancei; já conferi no caixa."></textarea>';
    }
    html += '<div class="pc-acoes"><button type="button" class="pc-b" data-ir="' + esc(e.id) + '">Ir para a via</button>'
      + (a.etapa === 'explicar' ? '<button type="button" class="pc-b pri" data-enviar="' + esc(e.id) + '">Enviar explicação ao Felipe</button>' : '') + '</div></div>';
    return html;
  }

  async function gravarExplicacao(gw, user, x, texto){
    var r = await gw({ op:'selectOne', table:'ordens_servico', params:{ column:'id', value:x.e.id } });
    var p = r && r.data && r.data.payload; if(!p) return false;
    var a = avaliar(x.e, p);
    p.correcaoR171 = { justificativa: texto, em: Date.now(), por: String(user.apelido || user.nome || '').toUpperCase(), porId: user.id || '', acoes: a.acoes, alertas: a.alertas,
      antes: { itens: x.e.itens || [], valorTotal: x.e.valorTotal || 0, status: x.e.status, entregue: !!x.e.entregue } };
    var w = await gw({ op:'upsert', table:'ordens_servico', params:{ row:{ id:x.e.id, payload:p, updated_at:new Date().toISOString() } } });
    return !(w && w.error);
  }

  async function abrirVendedora(opts, pend){
    css(); fechar();
    var ov = document.createElement('div'); ov.className = 'pc-ov'; ov.id = 'pcOv';
    ov.innerHTML = '<div class="pc-box" role="dialog" aria-modal="true" aria-labelledby="pcTit"><h2 id="pcTit">PENDÊNCIAS OBRIGATÓRIAS — VOCÊ ESTÁ BLOQUEADA</h2>'
      + '<div class="pc-firme">Foram encontradas ' + pend.length + (pend.length === 1 ? ' via lançada por você' : ' vias lançadas por você') + ' com erro de valor ou de pagamento. '
      + 'Enquanto houver pendência, você está BLOQUEADA para lançar VENDAS e PEDIDOS. Confira e corrija todas hoje. '
      + 'Tudo o que envolve dinheiro precisa de explicação ao Felipe Sousa, e cada alteração fica registrada.</div>'
      + pend.map(cardVendedora).join('')
      + '<div class="pc-rod"><button type="button" class="pc-b" id="pcAtualizar">Já corrigi — conferir de novo</button><button type="button" class="pc-b" id="pcFechar">Fechar e ir corrigir</button></div></div>';
    document.body.appendChild(ov);
    document.getElementById('pcFechar').addEventListener('click', fechar);
    document.getElementById('pcAtualizar').addEventListener('click', function(){ verificar(opts, true); });
    ov.querySelectorAll('[data-ir]').forEach(function(b){ b.addEventListener('click', function(){ fechar(); try{ opts.abrirVia(b.dataset.ir); }catch(e){ console.error(e); } }); });
    ov.querySelectorAll('[data-enviar]').forEach(function(b){ b.addEventListener('click', async function(){
      var x = pend.filter(function(y){ return y.e.id === b.dataset.enviar; })[0];
      var ta = ov.querySelector('[data-just="' + b.dataset.enviar + '"]');
      var t = String(ta && ta.value || '').trim();
      if(t.length < 20){ alert('Explique com detalhes (pelo menos uma frase completa): como foi resolvido e por que a via ficou assim.'); if(ta) ta.focus(); return; }
      b.disabled = true;
      var ok = await gravarExplicacao(opts.gatewayCall, opts.user, x, t);
      if(!ok){ b.disabled = false; alert('Não foi possível gravar. Confira a internet e tente de novo.'); return; }
      verificar(opts, true);
    }); });
  }

  function barra(opts, n){
    css();
    var b = document.getElementById('pcBar');
    if(!n){ if(b) b.remove(); return; }
    if(!b){ b = document.createElement('div'); b.id = 'pcBar'; b.className = 'pc-bar'; document.body.appendChild(b); }
    b.innerHTML = '<span>BLOQUEADA PARA VENDAS E PEDIDOS: ' + n + (n === 1 ? ' via' : ' vias') + ' com erro para corrigir.</span><button type="button" id="pcVer">Ver pendências</button>';
    document.getElementById('pcVer').addEventListener('click', function(){ verificar(opts, true, true); });
  }

  async function verificar(opts, forcar, abrir){
    var pend = await minhasPendentes(opts.gatewayCall, opts.user, forcar);
    barra(opts, pend.length);
    var aberto = !!document.getElementById('pcOv');
    if(!pend.length){ if(aberto){ fechar(); alert('Pendências resolvidas. Vendas e pedidos liberados.'); } return pend; }
    if(abrir || aberto || !opts._mostrou){ opts._mostrou = true; abrirVendedora(opts, pend); }
    return pend;
  }

  /* Diretoria: o que cada uma fez (antes × agora), com alertas. */
  function chaveVisto(user){ return 'vilaca_pc_visto_' + (user && user.id || ''); }
  async function abrirDiretoria(opts, forcar){
    var reg = await registro(opts.gatewayCall, true);
    if(!reg.vias.length) return;
    var st = await estado(opts.gatewayCall, reg.vias);
    var explicadas = st.filter(function(x){ return x.a.correcao && x.a.correcao.em; });
    var visto = 0; try{ visto = Number(localStorage.getItem(chaveVisto(opts.user))) || 0; }catch(e){}
    var novas = explicadas.filter(function(x){ return x.a.correcao.em > visto; });
    if(!forcar && !novas.length) return;
    var pendentes = st.filter(function(x){ return !x.a.resolvida; });
    var porV = {}; pendentes.forEach(function(x){ var v = x.e.vendedora || '?'; porV[v] = (porV[v] || 0) + 1; });
    css(); fechar();
    var lista = (forcar ? explicadas : novas).sort(function(a, b){ return b.a.correcao.em - a.a.correcao.em; });
    var ov = document.createElement('div'); ov.className = 'pc-ov'; ov.id = 'pcOv';
    ov.innerHTML = '<div class="pc-box" role="dialog" aria-modal="true"><h2>Correção de vias — retorno das vendedoras</h2>'
      + '<div class="pc-sub">Ainda pendentes: ' + (pendentes.length ? Object.keys(porV).map(function(v){ return esc(v) + ' ' + porV[v]; }).join(' · ') : 'nenhuma') + '</div>'
      + (lista.length ? lista.map(function(x){
          var c = x.a.correcao, alertas = x.a.alertas || [];
          return '<div class="pc-card"><div class="pc-top"><span class="pc-via">' + esc(x.e.via) + '</span><b>' + esc(x.e.vendedora || '') + '</b><span class="pc-sub">' + esc(x.e.cliente || '') + ' · ' + esc(LOJAS[x.e.lojaId] || '') + ' · antes: ' + esc(STATUS[x.e.status] || x.e.status) + '</span></div>'
            + '<div class="pc-sub" style="margin-top:4px;">Antes: ' + esc((x.e.itens || []).map(function(i){ return nomeItem(i) + ' ' + (i.sc ? i.sc.toUpperCase() : fm(num(i.v) * (num(i.q) || 1))); }).join(' + ') || 'sem item') + '</div>'
            + '<ul class="pc-ok">' + (x.a.acoes.length ? x.a.acoes : ['(sem mudança registrada)']).map(function(t){ return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>'
            + alertas.map(function(t){ return '<div class="pc-alr">' + esc(t) + '</div>'; }).join('')
            + '<div style="margin-top:6px;"><b>Explicação de ' + esc(c.por || '') + ':</b> ' + esc(c.justificativa) + '</div>'
            + '<div class="pc-acoes"><button type="button" class="pc-b" data-ir="' + esc(x.e.id) + '">Ir para a via</button></div></div>';
        }).join('') : '<p class="pc-sub">Nenhuma explicação recebida ainda.</p>')
      + '<div class="pc-rod"><button type="button" class="pc-b pri" id="pcCiente">Ciente</button></div></div>';
    document.body.appendChild(ov);
    document.getElementById('pcCiente').addEventListener('click', function(){ try{ localStorage.setItem(chaveVisto(opts.user), String(Date.now())); }catch(e){} fechar(); });
    ov.querySelectorAll('[data-ir]').forEach(function(b){ b.addEventListener('click', function(){ fechar(); try{ opts.abrirVia(b.dataset.ir); }catch(e){} }); });
  }

  async function iniciarShell(opts){
    if(!opts || !opts.user || !opts.gatewayCall) return;
    try{
      if(opts.user.nivel === 'diretoria'){ await abrirDiretoria(opts, false); return; }
      await verificar(opts, true);
      setInterval(function(){ if(!document.getElementById('pcOv')) verificar(opts, true).catch(function(){}); }, 5 * 60 * 1000);
    }catch(e){ console.error('PendCorr', e); }
  }

  window.PendCorr = { iniciarShell:iniciarShell, podeLancar:podeLancar, avaliar:avaliar, minhasPendentes:minhasPendentes, abrirDiretoria:abrirDiretoria, verificar:verificar, _limparCache:function(){ cache = null; } };
})();
