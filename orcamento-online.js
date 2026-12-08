/* 07/12 (Felipe, REGRAS.md R-186) ORÇAMENTO DO SERVIÇO ON LINE VINCULADO À VIA PRESENCIAL
 * Usado por painel-ordens.html (Pedido) e vendas.html (Venda). Fala só com a Edge Function reforma-vinculo (ops abertosDoCliente,
 * converterPresencial, sincronizarVia). O cliente que fez orçamento no Serviço On Line e vai à loja: a vendedora é avisada, vê os itens,
 * PERGUNTA ao cliente se veio por causa dele e converte; a linha do tempo do on line se completa sozinha.
 *   OrcOnline.abertos(senha, cliente)            → { abertos:[], comVia:[] }
 *   OrcOnline.perguntar({abertos, comVia, contexto}) → Promise<pedido on line escolhido | null>
 *   OrcOnline.comoOrcamento(on)                  → objeto no formato do orçamento físico (itens para o Pedido)
 *   OrcOnline.converter(senha, on, via)          → Promise<{ok}>   (grava o vínculo no servidor)
 *   OrcOnline.sincronizar(senha, viaId)          → completa a linha do tempo (produção/pronto/entregue)
 *   OrcOnline.letraPedido(nomeTipo)              → 'P' (Fabricação/Aliança) ou 'S' (resto)
 *   OrcOnline.codigo(cod, letra, app)            → LOJA+número+letra(+APP)  ex.: JN461S, JN461SAPP
 */
(function(){
  'use strict';
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function moeda(v){ var n = Number(v); return isFinite(n) ? 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 }) : '—'; }
  function semAcento(s){ return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim(); }
  var ROTULO = { novo:'NOVO (sem orçamento)', orcado:'ORÇADO', expirado:'ORÇAMENTO VENCIDO', aprovado:'APROVADO PELO CLIENTE', recusado:'RECUSADO', em_custodia:'EM CUSTÓDIA', os_gerada:'COM VIA' };

  async function chamar(senha, op, params){
    var r = await fetch((window.SUPABASE_URL || '') + '/functions/v1/reforma-vinculo', { method:'POST', headers:{ 'Content-Type':'application/json', apikey:window.SUPABASE_ANON_KEY, Authorization:'Bearer ' + window.SUPABASE_ANON_KEY }, body: JSON.stringify({ senha: senha, op: op, params: params || {} }) });
    return r.json().catch(function(){ return {}; });
  }
  var API = { chamar: chamar };   // os testes trocam por um falso

  /** P = pedido (Fabricação e Aliança); S = serviço (todo o resto). Mesma numeração dos dois (a sequência é a do pedido). */
  function letraPedido(nomeTipo){ var n = semAcento(nomeTipo); return (n.indexOf('ALIANCA') === 0 || n.indexOf('FABRICA') === 0) ? 'P' : 'S'; }
  /** Monta o código final: número da loja + letra + APP quando veio do aplicativo (tudo junto). */
  function codigo(cod, letra, app){
    var m = /^([A-Za-z]+)(\d+)/.exec(String(cod || '')); if(!m) return cod;
    return m[1].toUpperCase() + m[2] + String(letra || 'P').toUpperCase() + (app ? 'APP' : '');
  }

  async function abertos(senha, cliente){
    try{
      if(!cliente || (!cliente.telefone && !(cliente.nome || cliente.cliente))) return { abertos:[], comVia:[] };
      var r = await API.chamar(senha, 'abertosDoCliente', { telefone: cliente.telefone || '', nome: cliente.nome || cliente.cliente || '' });
      if(!r || !r.ok) return { abertos:[], comVia:[] };
      return { abertos: r.abertos || [], comVia: r.comVia || [] };
    }catch(e){ console.error('OrcOnline.abertos', e); return { abertos:[], comVia:[] }; }
  }

  function nomeItem(it){ return [it.nome, it.descricao].filter(Boolean).join(' — ') + (it.metal ? ' · ' + it.metal : '') + (it.medida ? ' · medida ' + it.medida : ''); }

  /** Objeto no formato do orçamento físico: o Pedido já sabe vincular (itens, banner, marcar como convertido). */
  /** R-191: texto do cliente (nome + descrição de cada peça) para a observação travada da via. */
  function obsCliente(on){
    var fab = on.tipo === 'fabricacao';
    return ('DESCRIÇÃO DO CLIENTE (' + (on.codigo || '') + '): ' + (on.itens || []).map(function(it, i){
      return 'PEÇA ' + (i + 1) + ' — ' + (fab ? '' : (it.nome ? it.nome + ': ' : '')) + (it.descricao || it.nome || '') + (it.metal ? ' · ' + it.metal : '') + (it.medida ? ' · medida ' + it.medida : '');
    }).join(' | ')).toUpperCase().slice(0, 1500);
  }
  function comoOrcamento(on){
    var fab = on.tipo === 'fabricacao';
    return { id:'online:' + on.id, online:true, onlineId:on.id, codigoVia:on.codigo, cliente:(on.cliente && on.cliente.nome) || '', telefone:(on.cliente && on.cliente.telefone) || '', status:'online', valorTotal:on.valor, obsCliente:obsCliente(on),
      itens:(on.itens || []).map(function(it){ return { produto: (fab ? 'FABRICAÇÃO - ' : 'SERVIÇO - ') + String(fab ? (it.descricao || it.nome) : (it.nome || it.descricao)).toUpperCase().slice(0, 80), metal:'', quantidade:1, valorUnitario:(it.valor != null ? it.valor : ''), avulso:false, trocarPeloPadrao:true, nomeCliente:String(fab ? (it.descricao || it.nome) : [it.nome, it.descricao].filter(Boolean).join(': ')).toUpperCase().slice(0, 200), observacaoItem:[it.descricao && !fab ? it.descricao : '', it.metal, it.medida ? 'medida ' + it.medida : ''].filter(Boolean).join(' · ').toUpperCase() }; }) };
  }

  var CSS = '.oo-ov{position:fixed;inset:0;z-index:9700;background:rgba(0,0,0,.55);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:20px 12px;}'
    + '.oo-box{background:var(--surface,#fff);color:var(--ink,#1b1b1b);max-width:720px;width:100%;border-radius:14px;padding:16px 16px 12px;box-shadow:0 10px 40px rgba(0,0,0,.35);font:14px/1.45 system-ui,sans-serif;}'
    + '.oo-box h3{margin:0 0 6px;font-size:18px;color:#9b1c1c;} .oo-pergunta{background:#fff4d6;border:2px solid #e6c36a;color:#5a3d00;border-radius:10px;padding:10px 12px;margin:8px 0 12px;font-weight:700;}'
    + '.oo-card{border:1px solid var(--line,#ddd);border-radius:12px;padding:10px 12px;margin:0 0 10px;background:var(--surface-2,#fafafa);} .oo-top{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;}'
    + '.oo-cod{font-family:monospace;font-weight:800;font-size:15px;} .oo-st{font-size:12px;border:1px solid var(--line,#ccc);border-radius:999px;padding:1px 8px;} .oo-it{margin:6px 0 0;padding-left:18px;}'
    + '.oo-aviso{background:#fdecec;border:1px solid #e3a3a3;color:#7a1414;border-radius:10px;padding:8px 10px;margin:0 0 10px;font-weight:600;}'
    + '.oo-b{min-height:40px;border-radius:8px;border:1px solid #8a98a5;background:#fff;color:#1b1b1b;font-weight:700;padding:0 14px;cursor:pointer;} .oo-b.pri{background:#0f6b40;border-color:#0f6b40;color:#fff;}'
    + '.oo-acoes{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;justify-content:flex-end;}';
  function css(){ if(document.getElementById('ooCss')) return; var s = document.createElement('style'); s.id = 'ooCss'; s.textContent = CSS; document.head.appendChild(s); }

  /** Tela: avisa a vendedora, mostra os itens abertos e manda PERGUNTAR ao cliente. Resolve com o pedido escolhido (ou null). */
  function perguntar(o){
    o = o || {}; var lista = o.abertos || [], comVia = o.comVia || [], ctx = o.contexto === 'venda' ? 'esta venda' : 'este pedido';
    if(!lista.length && !comVia.length) return Promise.resolve(null);
    css();
    return new Promise(function(resolve){
      var ov = document.createElement('div'); ov.className = 'oo-ov'; ov.id = 'ooOv';
      var cli = (lista[0] || comVia[0]).cliente || {};
      var html = '<div class="oo-box" role="dialog" aria-modal="true"><h3>' + esc(cli.nome || 'Cliente') + ' tem ORÇAMENTO NO SERVIÇO ON LINE</h3>'
        + (lista.length ? '<div class="oo-pergunta">PERGUNTE AO CLIENTE: você veio à loja por causa de ' + (lista.length > 1 ? 'algum destes orçamentos' : 'este orçamento') + ' do Serviço On Line? O modelo da peça pode ter mudado; o que vale é ter relação com o tipo de serviço/portfólio. Se sim, converta em algo concreto.</div>' : '')
        + comVia.map(function(c){ return '<div class="oo-aviso">O orçamento on line ' + esc(c.codigo) + ' já virou a via ' + esc(c.via || '') + '. Não abra outra via para o mesmo serviço.</div>'; }).join('')
        + lista.map(function(c, i){
            return '<div class="oo-card"><div class="oo-top"><div><span class="oo-cod">' + esc(c.codigo) + '</span> <b>' + (c.tipo === 'fabricacao' ? 'Fabricação' : 'Serviço') + '</b></div><span class="oo-st">' + esc(ROTULO[c.status] || c.status) + '</span></div>'
              + '<ul class="oo-it">' + (c.itens || []).map(function(it){ return '<li>' + esc(nomeItem(it)) + (it.valor != null ? ' — <b>' + moeda(it.valor) + '</b>' : (it.inviavel ? ' — <i>inviável</i>' : ' — <i>sem orçamento ainda</i>')) + '</li>'; }).join('') + '</ul>'
              + '<div style="margin-top:6px;color:var(--muted,#666);">Pedido em ' + esc(new Date(c.criadoEm || Date.now()).toLocaleDateString('pt-BR')) + (c.valor != null ? ' · total ' + moeda(c.valor) : '') + (c.validadeAte ? ' · válido até ' + esc(String(c.validadeAte).split('-').reverse().join('/')) : '') + '</div>'
              + '<div class="oo-acoes"><button type="button" class="oo-b pri" data-conv="' + i + '">É este — converter em ' + ctx + '</button></div></div>';
          }).join('')
        + '<div class="oo-acoes"><button type="button" class="oo-b" id="ooNao">Não tem relação — continuar</button></div></div>';
      ov.innerHTML = html; document.body.appendChild(ov);
      function fim(v){ ov.remove(); resolve(v); }
      ov.querySelector('#ooNao').addEventListener('click', function(){ fim(null); });
      ov.querySelectorAll('[data-conv]').forEach(function(b){ b.addEventListener('click', function(){ fim(lista[Number(b.dataset.conv)]); }); });
    });
  }

  /** Grava o vínculo no servidor (linha do tempo: presencial → convertido). via = { id, tabela, codigoVia, lojaId, vendedora, serviceTypeId, serviceTypeName, data, valorTotal } */
  async function converter(senha, on, via){
    try{
      var r = await API.chamar(senha, 'converterPresencial', { id: on.onlineId || on.id, via: via });
      return r || { ok:false };
    }catch(e){ console.error('OrcOnline.converter', e); return { ok:false, error:'sem conexão' }; }
  }
  async function sincronizar(senha, viaId){
    try{ if(!viaId) return; await API.chamar(senha, 'sincronizarVia', { viaId: String(viaId) }); }catch(e){ /* melhor esforço: o servidor também completa ao abrir o pedido on line */ }
  }

  window.OrcOnline = { abertos:abertos, perguntar:perguntar, comoOrcamento:comoOrcamento, converter:converter, sincronizar:sincronizar, letraPedido:letraPedido, codigo:codigo, API:API };
})();
