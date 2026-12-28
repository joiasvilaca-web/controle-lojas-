/* cancelamento-regras.js (30/11/2026, ordem do Felipe — REGRAS.md R-045, R-046, R-047)
 * Regra ÚNICA usada por vendas.html (Venda e card Cancelamento) e painel-ordens.html (Pedido):
 *  R-045  Via já PAGA e com o CAIXA FECHADO (dia da via ou de algum pagamento): só a DIRETORIA edita ou cancela.
 *         Senha de vendedora ou de gerente não libera.
 *  R-046  Cancelar a via ou um item de uma via já PAGA: só pelo card CANCELAMENTO (PDV).
 *  R-047  Ao cancelar (via inteira ou item), o valor pago vira CRÉDITO DO CLIENTE, qualquer que tenha sido a forma de pagamento.
 *  R-401  Via inteira paga só em cartão: a pessoa escolhe entre estorno no cartão (sem crédito, com senha) e crédito do cliente.
 * Não grava nada. */
(function(){
  'use strict';
  if(window.CancRegras) return;
  function dia(v){
    if(v == null || v === '') return '';
    if(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
    var n = typeof v === 'number' ? v : (/^\d+$/.test(String(v)) ? Number(v) : Date.parse(String(v)));
    if(!isFinite(n)) return '';
    var d = new Date(n); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  }
  /** Paga = tem pagamento com valor (qualquer forma, menos fiado/"pagar depois"). */
  function viaPaga(r){ return !!r && (r.pagamentos||[]).some(function(p){ return p && p.formaId !== '__fiado' && !p.saldoDepois && Number(p.valor) > 0; }); }
  /** Dias de caixa em que a via mexeu: o dia da via e o de cada pagamento. */
  function diasDaVia(r){
    var s = {};
    var base = dia(r && (r.criadoEm || r.data)) || dia(r && r.data);
    if(base) s[base] = 1;
    (r && r.pagamentos || []).forEach(function(p){ if(p && Number(p.valor) > 0 && p.formaId !== '__fiado'){ var d = dia(p.data) || base; if(d) s[d] = 1; } });
    return Object.keys(s).filter(Boolean).sort();
  }
  /** R-045: devolve { dia, por } do primeiro caixa fechado que bloqueia, ou null. caixaFechadoEm(lojaId, dia) vem da tela. */
  async function caixaFechadoDaVia(r, caixaFechadoEm){
    if(!viaPaga(r) || !r.lojaId || typeof caixaFechadoEm !== 'function') return null;
    var dias = diasDaVia(r);
    for(var i = 0; i < dias.length; i++){ var f = await caixaFechadoEm(r.lojaId, dias[i]); if(f) return { dia: dias[i], por: f.por || '' }; }
    return null;
  }
  function fmt(d){ var p = String(d||'').split('-'); return p.length === 3 ? p[2]+'/'+p[1]+'/'+p[0] : d; }
  /** true = bloqueado (e já avisou). acao: 'editar' | 'cancelar' | 'devolver o item'. */
  async function bloqueioDiretoria(r, user, acao, caixaFechadoEm, avisar){
    if(user && user.nivel === 'diretoria') return false;
    var c = await caixaFechadoDaVia(r, caixaFechadoEm);
    if(!c) return false;
    var msg = 'Esta via já foi paga e o caixa de ' + fmt(c.dia) + ' já foi fechado' + (c.por ? ' (por ' + c.por + ')' : '') + '. Só a DIRETORIA pode ' + (acao || 'alterar') + ' esta via.';
    (avisar || window.alert)(msg);
    return true;
  }
  /** R-046: true = tem de ir para o card Cancelamento (e já avisou/abriu). */
  function soPeloCard(r, noCard, avisar, embedded, tipo){
    if(noCard || !viaPaga(r)) return false;
    // 16/12 (Felipe, R-357): os botões Cancelar saíram da Venda e do Pedido — o cancelamento é só pelo cartão CANCELAMENTO, no PDV
    (avisar || window.alert)('Via já paga: o cancelamento (da via inteira ou de um item) é feito só pelo cartão CANCELAMENTO, no PDV. O valor pago vira crédito do cliente.');
    if(embedded){ try{ window.parent.postMessage({ type:'irParaModulo', alvo: 'cancelamento' }, '*'); }catch(e){} }
    return true;
  }
  /** R-392 (23/12, Felipe): via paga em CARTÃO ou DINHEIRO devolve o item sem gerar crédito: estorno na operadora / dinheiro do caixa.
   *  Devolve { cartao:{formaId,pago,fator}|null, dinheiro:{formaId}|null } a partir dos pagamentos da via. */
  function opcoesDevolucao(r, config){
    var res = { cartao: null, dinheiro: null, lista: [] };
    var formas = (config && (config.formasPagamento || config.paymentTypes)) || [];
    var vistas = {};
    (r && r.pagamentos || []).forEach(function(p){
      if(!p || !(Number(p.valor) > 0) || !p.formaId || String(p.formaId).indexOf('__') === 0 || vistas[p.formaId]) return;
      var f = formas.filter(function(x){ return x.id === p.formaId; })[0];
      var nome = String((f && (f.nome || f.label)) || '').toUpperCase();
      if(/OURO/.test(nome)) return;   // ouro (troca) não se devolve em dinheiro/estorno: segue como crédito
      vistas[p.formaId] = 1;
      var pg = Number(p.valor), o = { formaId: p.formaId, pago: pg, fator: 1, nome: nome };
      if(window.CondPag && window.CondPag.ehCartao(p.formaId, config, p)){
        var vb = Number(p.valorBase) > 0 ? Number(p.valorBase) : 0, ac = Number(r.acrescimoCartao) || 0;
        /* o acréscimo do cartão vem da via (acrescimoCartao); valorBase do pagamento nem sempre guarda o valor sem acréscimo */
        o.tipo = 'cartao'; o.fator = (ac > 0.004 && pg > ac) ? pg / (pg - ac) : (vb > 0 ? pg / vb : 1);
        o.rotulo = 'ESTORNO NO ' + nome + ' (feito na operadora — não gera crédito)';
        if(!res.cartao) res.cartao = o;
      } else if(/D[EÉ]BITO/.test(nome)){
        o.tipo = 'debito'; o.rotulo = 'ESTORNO NO ' + nome + ' (feito na operadora — não gera crédito)';
      } else if(/DINHEIRO/.test(nome)){
        o.tipo = 'dinheiro'; o.rotulo = 'DINHEIRO (sai do caixa — não gera crédito)';
        if(!res.dinheiro) res.dinheiro = o;
      } else {
        o.tipo = 'outra'; o.rotulo = nome + ' (devolvido ao cliente nesta forma — não gera crédito)';
      }
      res.lista.push(o);
    });
    return res;
  }
  /** R-401 (28/12, Felipe): cancelar a via INTEIRA paga só em cartão (crédito, débito, link) pode ser ESTORNO NO CARTÃO, sem crédito do cliente.
   *  Devolve { valor, nomes[] } ou null (via com Pix, dinheiro ou ouro no meio: segue a R-047, vira crédito). recebido = o que a tela conta como recebido. */
  function estornoCartao(r, config, recebido){
    var soma = 0, nomes = [], outro = false;
    (r && r.pagamentos || []).forEach(function(p){
      if(!p || !(Number(p.valor) > 0) || ['__fiado', '__credito', '__cashback'].indexOf(p.formaId) >= 0) return;
      var o = opcoesDevolucao({ pagamentos: [p] }, config).lista[0];
      if(!o || (o.tipo !== 'cartao' && o.tipo !== 'debito')){ outro = true; return; }
      soma += Number(p.valor); if(nomes.indexOf(o.nome) < 0) nomes.push(o.nome);
    });
    if(outro || !(soma > 0.004) || Math.abs(soma - (Number(recebido) || 0)) > 0.005) return null;
    return { valor: Math.round(soma * 100) / 100, nomes: nomes };
  }
  /** Escolha do destino na janela de cancelar (nada vem marcado: a pessoa tem de escolher). valorTxt já formatado. */
  function destinoHtml(nome, valorTxt){
    return '<div class="field" style="display:grid;gap:8px;"><label>O que fazer com os ' + valorTxt + ' pagos no cartão? <span class="muted">(obrigatório)</span></label>'
      + '<label class="cv-radio" style="display:flex;gap:10px;align-items:flex-start;"><input type="radio" name="' + nome + '" value="estorno_cartao"> <span><b>Estorno no cartão, sem crédito</b> — o cartão foi cancelado ou não passou. Sai do caixa de hoje, no cartão. Faça o estorno também na operadora. Precisa da senha de gerente ou diretoria.</span></label>'
      + '<label class="cv-radio" style="display:flex;gap:10px;align-items:flex-start;"><input type="radio" name="' + nome + '" value="credito"> <span><b>Crédito do cliente</b> — o cartão continua valendo e o cliente usa o valor em outra compra.</span></label></div>';
  }
  function destinoEscolhido(nome){ var e = document.querySelector('input[name="' + nome + '"]:checked'); return e ? e.value : ''; }
  /** Devolução de PARTE da quantidade: separa a linha em duas (a que fica e a devolvida). Devolve a linha devolvida (a própria, se for tudo). */
  function dividirItem(item, qtd, novoId){
    var total = Number(item.quantidade) || 0; qtd = Number(qtd) || 0;
    if(!(qtd > 0) || qtd >= total) return item;
    var parte = JSON.parse(JSON.stringify(item));
    parte.quantidade = qtd; item.quantidade = total - qtd;
    if(item.id) parte.id = novoId;
    if(item.estoqueConsumidoItem && Object.keys(item.estoqueConsumidoItem).length){
      parte.estoqueConsumidoItem = {};
      Object.keys(item.estoqueConsumidoItem).forEach(function(k){
        var t = Number(item.estoqueConsumidoItem[k]) || 0, d = Math.round(t * qtd / total);
        parte.estoqueConsumidoItem[k] = d; item.estoqueConsumidoItem[k] = t - d;
      });
    }
    return parte;
  }
  window.CancRegras = { estornoCartao: estornoCartao, destinoHtml: destinoHtml, destinoEscolhido: destinoEscolhido, opcoesDevolucao: opcoesDevolucao, dividirItem: dividirItem, viaPaga: viaPaga, diasDaVia: diasDaVia, caixaFechadoDaVia: caixaFechadoDaVia, bloqueioDiretoria: bloqueioDiretoria, soPeloCard: soPeloCard };
})();
