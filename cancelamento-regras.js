/* cancelamento-regras.js (30/11/2026, ordem do Felipe — REGRAS.md R-045, R-046, R-047)
 * Regra ÚNICA usada por vendas.html (Venda e card Cancelamento) e painel-ordens.html (Pedido):
 *  R-045  Via já PAGA e com o CAIXA FECHADO (dia da via ou de algum pagamento): só a DIRETORIA edita ou cancela.
 *         Senha de vendedora ou de gerente não libera.
 *  R-046  Cancelar a via ou um item de uma via já PAGA: só pelo card CANCELAMENTO (PDV).
 *  R-047  Ao cancelar (via inteira ou item), o valor pago vira CRÉDITO DO CLIENTE, qualquer que tenha sido a forma de pagamento.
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
  window.CancRegras = { viaPaga: viaPaga, diasDaVia: diasDaVia, caixaFechadoDaVia: caixaFechadoDaVia, bloqueioDiretoria: bloqueioDiretoria, soPeloCard: soPeloCard };
})();
