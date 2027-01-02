/* caixa-calc.js — REGRA ÚNICA do "que entrou e saiu do caixa" (06/11). Usada pelo Resumo do caixa, pelo Fechar caixa e pelo
 * Dashboard (Formas de pagamento, Metas do mês). Se uma tela mostra um valor recebido, ele sai DAQUI.
 *
 * Regras:
 *  - Entrada = cada pagamento lançado (vendas, pedidos, recarga de crédito, fiado recebido), no DIA EM QUE FOI PAGO
 *    (pagamento sem data: venda = data da venda; pedido = dia em que o pedido foi lançado, nunca a data de entrega).
 *    Via "pagar depois": o pagamento entra no dia em que foi lançado.
 *  - Entra TUDO: dinheiro, pix, cartão, link, ouro (troca) etc. Pedido em RASCUNHO com pagamento também entra (marcado).
 *    Via cancelada depois continua com a entrada do dia em que foi paga; a devolução sai no dia do cancelamento.
 *    Exceção (R-402): via que "não valeu" e foi cancelada com o caixa aberto não entra nem sai (anulada).
 *  - "Não é dinheiro" (crédito do cliente usado, fiado lançado, cashback, sem custo) aparece à parte, nunca some.
 *  - Saída = devolução de cancelamento + contas pagas.
 *   CaixaCalc.movimentos({vendas, ordens, gastos, formas, lojas}, de, ate, lojaId) →
 *      { entradas[], saidas[], naoDinheiro[], totEntradas, totSaidas }   (de/ate = 'AAAA-MM-DD', lojaId opcional)
 */
(function(){
  'use strict';
  var NAO_DINHEIRO = ['__fiado', '__credito', '__cashback', '__sem_custo'];
  function pad(n){ return String(n).padStart(2, '0'); }
  function diaDeTs(ts){
    if(!ts) return '';
    var n = Number(ts), d = new Date(isNaN(n) ? ts : n);
    if(isNaN(d)) return String(ts).slice(0, 10);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  /** Dia em que a via foi lançada (no Pedido o campo "data" é a ENTREGA; a data do pedido é criadoEm). */
  function diaLancamento(r){ return (r && r.criadoEm) ? (diaDeTs(r.criadoEm) || r.data) : (r && r.data); }
  function semAcento(s){ return String(s || '').toUpperCase().normalize('NFD').replace(/\p{M}/gu, ''); }
  function lojaIdDoGasto(g, lojas){
    if(g && g.origemOuro) return '';   /* 03/12 (Felipe, R-162): compra do ouro recebido na via é saída ADMINISTRATIVA, fora do caixa da loja */
    if(g.lojaId) return g.lojaId;
    var n = semAcento(g.loja);
    if(!n) return '';
    var l = (lojas || []).find(function(x){ var a = semAcento(x.nome), b = semAcento(x.nomeFantasia); return (a && (a.indexOf(n) >= 0 || n.indexOf(a) >= 0)) || (b && (b.indexOf(n) >= 0 || n.indexOf(b) >= 0)); });
    return l ? l.id : '';
  }
  /** Nome da forma como o relatório mostra (nunca vazio: pagamento sem forma conhecida aparece como "SEM FORMA"). */
  function nomeForma(p, formas){
    if(!p) return '';
    var id = String(p.formaId || '');
    if(id.indexOf('__') === 0) return id === '__credito' ? 'CRÉDITO CLIENTE' : id === '__fiado' ? 'FIADO' : id === '__cashback' ? 'CASHBACK' : id === '__sem_custo' ? 'SEM CUSTO' : (p.tipoNome || p.tipo || 'OUTROS');
    var f = id ? (formas || []).find(function(x){ return x.id === id; }) : null;
    return String((f && f.nome) || p.tipoNome || p.tipo || 'SEM FORMA').toUpperCase();
  }
  function moeda(v){ return 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function ehCanc(r){ return r && (r.status === 'cancelada' || r.status === 'cancelado'); }
  /** R-402: via cancelada que "não valeu", com o caixa ainda aberto — não entra nem sai do caixa, da venda e da comissão. */
  function anulada(r){ return !!(ehCanc(r) && r.cancelamentoDestino && r.cancelamentoDestino.semMovimento); }
  /** Valor de um pagamento como número (aceita "1.234,50", "1234.5", vazio). */
  function valorDe(p){
    var v = p && p.valor;
    if(typeof v === 'number') return isFinite(v) ? v : 0;
    var s = String(v == null ? '' : v).trim();
    if(!s) return 0;
    if(/,/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }

  /** Valor que ENTROU no caixa por um pagamento. 12/11 (Felipe): ouro entregue a mais que a compra — a SOBRA vira crédito do cliente
   *  e NÃO entra no caixa nem na comissão no dia da entrega; entra só quando o crédito for usado (pagamento __credito com creditoOuro). */
  function valorEntrada(p){ return valorDe(p); }
  function creditoSobra(p){
    var e = p && p.valorEntregue; e = (e === '' || e == null) ? NaN : Number(e);
    return (isFinite(e) && e > valorDe(p) + 0.004) ? e - valorDe(p) : 0;
  }
  /** Parte de um pagamento com CRÉDITO DO CLIENTE que veio de sobra de ouro: entra no caixa/comissão no dia do uso. */
  function creditoOuroUsado(p){
    if(!p || p.formaId !== '__credito') return 0;
    var c = Number(p.creditoOuro); return isFinite(c) && c > 0 ? Math.min(c, valorDe(p)) : 0;
  }

  function movimentos(dados, de, ate, lojaId){
    var formas = dados.formas || [], lojas = dados.lojas || [];
    var dentro = function(d){ return !!d && d >= de && d <= ate; };
    var daLoja = function(id){ return !lojaId || id === lojaId; };
    var entradas = [], saidas = [], naoDinheiro = [];
    function tipoVia(r, ehOS){ return r.tipo === 'recargaCredito' ? 'Recarga de crédito' : r.tipo === 'recebimentoFiado' ? 'Fiado recebido' : ehOS ? 'Pedido' : 'Venda'; }
    function add(r, ehOS){
      if(!daLoja(r.lojaId) || anulada(r)) return;
      var base = ehOS ? diaLancamento(r) : r.data;
      var obs = ehCanc(r) ? 'cancelada depois' : (ehOS && r.status === 'rascunho') ? 'rascunho (pedido ainda não lançado)' : '';
      (r.pagamentos || []).forEach(function(p){
        var v = valorEntrada(p); if(!v) return;
        var dia = String((p && p.data) || base || '').slice(0, 10); if(!dentro(dia)) return;
        var sobra = creditoSobra(p), usado = valorDe(p), ouroCred = creditoOuroUsado(p);
        var obsMov = obs;
        if(sobra > 0.004) obsMov = (obs ? obs + ' · ' : '') + 'o cliente entregou ' + moeda(usado + sobra) + ' em ouro; ' + moeda(sobra) + ' ficou de CRÉDITO (via ' + (r.codigoVia || r.via || '') + ') e só entra no caixa e na comissão quando o crédito for usado';
        var mov = { dia: dia, lojaId: r.lojaId || '', tipo: tipoVia(r, ehOS), via: r.codigoVia || r.via || '', cliente: r.cliente || '', forma: nomeForma(p, formas), formaId: p.formaId || '', valor: v, usado: usado, creditoSobra: sobra, reg: r, ehOS: !!ehOS, obs: obsMov };
        if(p.formaId === '__credito'){
          if(ouroCred > 0.004){
            entradas.push(Object.assign({}, mov, { forma: 'OURO (CRÉDITO USADO)', valor: ouroCred, usado: ouroCred, creditoSobra: 0, creditoOuro: ouroCred, obs: (obs ? obs + ' · ' : '') + 'crédito de sobra de ouro usado agora: entra no caixa e na comissão neste dia' }));
            if(v - ouroCred > 0.004) naoDinheiro.push(Object.assign({}, mov, { valor: v - ouroCred, usado: v - ouroCred, obs: (obs ? obs + ' · ' : '') + 'crédito do cliente (cancelamento/recarga) usado como forma de pagamento: não movimenta caixa nem comissão' }));
          } else naoDinheiro.push(Object.assign(mov, { obs: (obs ? obs + ' · ' : '') + 'crédito do cliente usado como forma de pagamento: não movimenta caixa nem comissão' }));
          return;
        }
        if(NAO_DINHEIRO.indexOf(p.formaId) >= 0) naoDinheiro.push(mov); else entradas.push(mov);
      });
      // devolução de cancelamento: sai no dia do cancelamento
      var saida = Number(r.caixaSaidaCancelamento) || 0;
      if(ehCanc(r) && saida > 0){
        var dia2 = diaDeTs(r.canceladoEm);
        if(dentro(dia2)){
          var t = r.cancelamentoDestino && r.cancelamentoDestino.tipo;
          var pg1 = (r.pagamentos || []).find(function(p){ return valorDe(p) > 0 && NAO_DINHEIRO.indexOf(p.formaId) < 0; });
          var forma = t === 'pix' ? 'PIX' : t === 'dinheiro' ? 'DINHEIRO' : (pg1 ? nomeForma(pg1, formas) : 'DEVOLUÇÃO');
          /* R-401: estorno no cartão — cada cartão devolve o que entrou nele (via paga em dois cartões não pesa só no primeiro) */
          var porForma = {}; porForma[forma] = saida;
          if(t === 'estorno_cartao'){
            var pgs = (r.pagamentos || []).filter(function(p){ return valorDe(p) > 0 && NAO_DINHEIRO.indexOf(p.formaId) < 0; });
            if(Math.abs(pgs.reduce(function(a, p){ return a + valorDe(p); }, 0) - saida) < 0.01){ porForma = {}; pgs.forEach(function(p){ var n = nomeForma(p, formas); porForma[n] = (porForma[n] || 0) + valorDe(p); }); }
          }
          /* R-402: cada parte sai na forma em que foi devolvida */
          var partes = (r.cancelamentoDestino && r.cancelamentoDestino.partes) || [];
          if(partes.length && Math.abs(partes.reduce(function(a, p){ return a + valorDe(p); }, 0) - saida) < 0.01){ porForma = {}; partes.forEach(function(p){ var n = p.como === 'dinheiro' ? 'DINHEIRO' : p.como === 'pix' ? 'PIX' : nomeForma({ formaId: p.formaId, tipoNome: p.nome }, formas); porForma[n] = (porForma[n] || 0) + valorDe(p); }); }
          Object.keys(porForma).forEach(function(n){ saidas.push({ dia: dia2, lojaId: r.lojaId || '', tipo: 'Devolução (cancelamento)', via: r.codigoVia || r.via || '', cliente: r.cliente || '', forma: n, valor: porForma[n], reg: r, ehOS: !!ehOS, obs: r.motivoCancelamento || '' }); });
        }
      }
    }
    /* R-426: troca e devolução de item também mexem na gaveta — sai (ou entra) no dia em que foi feita, na forma escolhida */
    function addTrocas(r, ehOS){
      if(!r || !daLoja(r.lojaId) || anulada(r)) return;
      (r.trocas || []).forEach(function(t){
        var dif = Number(t && t.diferenca) || 0, dia = String((t && t.data) || '').slice(0, 10);
        if(Math.abs(dif) < 0.005 || !dentro(dia) || !t.formaDiferenca || NAO_DINHEIRO.indexOf(t.formaDiferenca) >= 0) return;
        var mov = { dia: dia, lojaId: r.lojaId || '', via: r.codigoVia || r.via || '', cliente: r.cliente || '', forma: nomeForma({ formaId: t.formaDiferenca }, formas), formaId: t.formaDiferenca, valor: Math.abs(dif), reg: r, ehOS: !!ehOS, obs: t.itemAntigoDescricao || '' };
        if(dif < 0) saidas.push(Object.assign(mov, { tipo: t.tipoMov === 'devolucao' ? 'Devolução de item' : 'Troca (diferença devolvida)' }));
        else entradas.push(Object.assign(mov, { tipo: 'Troca (diferença)', usado: Math.abs(dif), creditoSobra: 0 }));
      });
    }
    (dados.vendas || []).forEach(function(v){ add(v, false); });
    (dados.ordens || []).forEach(function(o){ add(o, true); });   // inclui rascunho com pagamento (o dinheiro entrou)
    (dados.vendas || []).forEach(function(v){ addTrocas(v, false); });
    (dados.ordens || []).forEach(function(o){ addTrocas(o, true); });
    (dados.gastos || []).filter(function(g){ return g.pago && dentro(String(g.dataPagamento || '').slice(0, 10)); }).forEach(function(g){
      var lid = lojaIdDoGasto(g, lojas); if(!daLoja(lid)) return;
      saidas.push({ dia: String(g.dataPagamento).slice(0, 10), lojaId: lid, tipo: 'Conta paga', via: '', cliente: g.nome || g.categoria || 'Conta', forma: String(g.formaPagamento || 'CONTA').toUpperCase(), valor: Number(g.valor) || 0, reg: g, obs: g.categoria || '' });
    });
    var nome = function(id){ var l = lojas.find(function(x){ return x.id === id; }); return l ? l.nome : (id || ''); };
    var ord = function(a, b){ return (a.dia || '').localeCompare(b.dia || '') || nome(a.lojaId).localeCompare(nome(b.lojaId)) || String(a.via).localeCompare(String(b.via), 'pt-BR', { numeric: true }); };
    entradas.sort(ord); saidas.sort(ord); naoDinheiro.sort(ord);
    var soma = function(l){ return l.reduce(function(a, m){ return a + m.valor; }, 0); };
    return { entradas: entradas, saidas: saidas, naoDinheiro: naoDinheiro, creditosGerados: entradas.filter(function(m){ return m.creditoSobra > 0.004; }), totEntradas: soma(entradas), totSaidas: soma(saidas) };
  }

  /* ===== VISÃO "VENDA" (01/12, Felipe, REGRAS.md R-076): a MESMA conta do fechamento/comissão de Lançamentos e DP ===========================
   * Regime de caixa de VENDA (não de dinheiro): entra o que foi pago (inclui crédito do cliente USADO como pagamento, no dia do uso); a recarga de
   * crédito não conta; cancelamento/abandono desconta o que foi recebido (mesmo que tenha virado crédito do cliente), no dia do cancelamento;
   * troca/devolução com diferença negativa desconta no dia; fiado e cashback/sem custo não entram até serem recebidos. O Caixa continua só dinheiro.
   * Espelho de lancamentos-api.ts › calcularAutoCompleto (o teste 88 compara os dois com os mesmos dados). Devolve { entradas, saidas, totEntradas, totSaidas }
   * no mesmo formato de movimentos() (tipo 'Venda' | 'Pedido' | 'Devolução (cancelamento)'), para o Dashboard trocar só a fonte. */
  var NAO_RECEBIDAS_V = ['__fiado', '__sem_custo', '__cashback'];
  function dataLocalV(v){
    if(v == null || v === '') return '';
    if(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    var n = typeof v === 'number' ? v : (/^\d+$/.test(String(v)) ? Number(v) : Date.parse(String(v)));
    if(!isFinite(n)) return '';
    return new Date(n - 3 * 3600 * 1000).toISOString().slice(0, 10);
  }
  function movimentosVenda(dados, de, ate, lojaId){
    var dentro = function(d){ return !!d && d >= de && d <= ate; };
    var daLoja = function(id){ return !lojaId || id === lojaId; };
    var entradas = [], saidas = [];
    var conta = function(p){ return !!p && NAO_RECEBIDAS_V.indexOf(p.formaId) < 0; };
    var recebido = function(r){ return (r.pagamentos || []).reduce(function(a, p){ return a + (conta(p) ? valorDe(p) : 0); }, 0); };
    function ent(r, ehOS, dia, valor, tipo, forma){
      if(!(valor > 0.004) || !dentro(dia) || !daLoja(r.lojaId)) return;
      entradas.push({ dia: dia, lojaId: r.lojaId || '', tipo: tipo || (ehOS ? 'Pedido' : 'Venda'), via: r.codigoVia || r.via || '', cliente: r.cliente || '', forma: forma || '', formaId: '', valor: valor, usado: valor, creditoSobra: 0, reg: r, ehOS: !!ehOS, obs: '' });
    }
    function sai(r, ehOS, dia, valor, obs){
      if(!(valor > 0.004) || !dentro(dia) || !daLoja(r.lojaId)) return;
      saidas.push({ dia: dia, lojaId: r.lojaId || '', tipo: 'Devolução (cancelamento)', via: r.codigoVia || r.via || '', cliente: r.cliente || '', forma: 'DEVOLUÇÃO', valor: valor, reg: r, ehOS: !!ehOS, obs: obs || r.motivoCancelamento || '' });
    }
    var origemPorDebito = {}, osSet = [];
    (dados.vendas || []).forEach(function(v){ if(v && v.tipo !== 'recebimentoFiado' && v.fiadoDebitoId) origemPorDebito[v.fiadoDebitoId] = v; });
    (dados.ordens || []).forEach(function(o){ if(o && o.fiadoDebitoId){ origemPorDebito[o.fiadoDebitoId] = o; osSet.push(o); } });
    (dados.vendas || []).forEach(function(v){
      if(!v || v.tipo === 'recargaCredito' || anulada(v)) return;
      if(v.tipo === 'recebimentoFiado'){
        var ref = v.refFiado && v.refFiado.debitoId ? origemPorDebito[v.refFiado.debitoId] : null;
        if(v.status !== 'cancelada') ent(v, ref ? osSet.indexOf(ref) >= 0 : false, dataLocalV(v.data), recebido(v), 'Fiado recebido', 'FIADO RECEBIDO');
        return;
      }
      var dataVenda = dataLocalV(v.data);
      (v.pagamentos || []).forEach(function(p){ if(conta(p) && valorDe(p) > 0) ent(v, false, dataLocalV(p.data) || dataVenda, valorDe(p), 'Venda', nomeForma(p, dados.formas || [])); });
      if(v.status === 'cancelada') sai(v, false, dataLocalV(v.canceladoEm), recebido(v));
      else (v.trocas || []).forEach(function(t){
        var dif = Number(t.diferenca) || 0, dt = dataLocalV(t.data);
        if(dif > 0 && NAO_RECEBIDAS_V.indexOf(t.formaDiferenca) < 0) ent(v, false, dt, dif, 'Venda', 'TROCA (DIFERENÇA)');
        else if(dif < 0) sai(v, false, dt, Math.abs(dif), 'devolução/troca');
      });
    });
    (dados.ordens || []).forEach(function(o){
      if(!o || o.status === 'rascunho' || anulada(o)) return;
      var cancelada = /^cancel|^abandon/.test(String(o.status || ''));
      var naVolta = o.momentoPagamento === 'na_volta';
      var dataEntrega = o.status === 'entregue' ? dataLocalV(o.recebidoEm) : '';
      var dataCriacao = dataLocalV(o.criadoEm) || dataLocalV(o.data);
      var houve = false;
      (o.pagamentos || []).forEach(function(p){
        if(!(conta(p) && valorDe(p) > 0)) return;
        var dt = naVolta ? dataEntrega : (dataLocalV(p.data) || dataCriacao);
        if(dt){ ent(o, true, dt, valorDe(p), 'Pedido', nomeForma(p, dados.formas || [])); houve = true; }
      });
      if(cancelada && houve) sai(o, true, dataLocalV(o.canceladoEm), Math.max(0, recebido(o) - (Number(o.abandono && o.abandono.levado) || 0)));   // R-423
      else if(!cancelada) (o.trocas || []).forEach(function(t){   // R-426: devolução de item do pedido desconta, igual à venda e ao DP
        var dif = Number(t.diferenca) || 0, dt = dataLocalV(t.data);
        if(dif > 0 && NAO_RECEBIDAS_V.indexOf(t.formaDiferenca) < 0) ent(o, true, dt, dif, 'Pedido', 'TROCA (DIFERENÇA)');
        else if(dif < 0) sai(o, true, dt, Math.abs(dif), 'devolução/troca');
      });
    });
    var soma = function(l){ return l.reduce(function(a, m){ return a + m.valor; }, 0); };
    return { entradas: entradas, saidas: saidas, totEntradas: soma(entradas), totSaidas: soma(saidas) };
  }

  var api = { movimentos: movimentos, movimentosVenda: movimentosVenda, nomeForma: nomeForma, diaDeTs: diaDeTs, diaLancamento: diaLancamento, valorDe: valorDe, valorEntrada: valorEntrada, creditoSobra: creditoSobra, creditoOuroUsado: creditoOuroUsado, ehCanc: ehCanc, anulada: anulada, lojaIdDoGasto: lojaIdDoGasto, NAO_DINHEIRO: NAO_DINHEIRO };
  if(typeof window !== 'undefined') window.CaixaCalc = api;
  if(typeof module !== 'undefined') module.exports = api;
})();
