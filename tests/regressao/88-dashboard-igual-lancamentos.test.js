/* 01/12 (Felipe, REGRAS.md R-076): o líquido do Dashboard TEM que bater com o de Lançamentos/DP. Mesmos dados nas duas contas
   (CaixaCalc.movimentosVenda × lancamentos-api › calcularAutoCompleto): crédito usado entra, cancelamento para crédito desconta, recarga fora. */
const { pegar } = require('../lib/ts-func.js');
const CC = require('../../caixa-calc.js');
module.exports = { casos: [
  { nome: 'Dashboard (movimentosVenda) = fechamento da loja em Lançamentos, com os mesmos dados', bug: 'Dashboard e Lançamentos com valores diferentes', rodar: async ({ t }) => {
    const f = pegar('lancamentos-api.ts', ['VENDEDORAS_FIXAS','VENDEDORAS','LOJAS','CATEGORIAS','LOJA_ID_PARA_MODULO','NAO_RECEBIDAS','ALIAS_NOME','semAcento','primeiroNome','r2','nb','dataLocal','chaveDoRegistro','catDoItemVenda','catDoPedido','fatias','calcularAutoCompleto']);
    const pg = (formaId, valor, data, x) => Object.assign({ formaId, valor, data }, x || {});
    const vendas = [
      { id:'a', lojaId:'loja_mc', vendedora:'ANA', data:'2026-11-05', status:'cancelada', canceladoEm:'2026-11-20', caixaSaidaCancelamento:0, pagamentos:[pg('pt_pix',300,'2026-11-05')], itens:[] },
      { id:'b', lojaId:'loja_mc', vendedora:'ANA', data:'2026-11-25', pagamentos:[pg('__credito',300,'2026-11-25')], itens:[] },
      { id:'c', lojaId:'loja_mc', vendedora:'ANA', data:'2026-11-06', pagamentos:[pg('pt_pix',100,'2026-11-06')], itens:[], trocas:[{ diferenca:-100, formaDiferenca:'__credito', data:'2026-11-07' }, { diferenca:40, formaDiferenca:'pt_pix', data:'2026-11-09' }] },
      { id:'d', lojaId:'loja_mc', vendedora:'ANA', tipo:'recargaCredito', data:'2026-11-08', pagamentos:[pg('pt_pix',500,'2026-11-08')], itens:[] },
      { id:'e', lojaId:'loja_mc', vendedora:'ANA', data:'2026-11-10', pagamentos:[pg('pt_pix',200,'2026-11-10'), pg('__fiado',900,'2026-11-10')], itens:[] },
      { id:'f', lojaId:'loja_mc', vendedora:'ANA', tipo:'recebimentoFiado', data:'2026-11-18', pagamentos:[pg('pt_pix',400,'2026-11-18')], itens:[] },
      { id:'g', lojaId:'loja_mc', vendedora:'ANA', data:'2026-11-12', pagamentos:[pg('__credito',80,'2026-11-12',{ creditoOuro:50 }), pg('pt_pix',20,'2026-11-12')], itens:[] },
    ];
    const ordens = [
      { id:'o1', lojaId:'loja_mc', vendedora:'ANA', status:'aguardando', data:'2026-11-30', criadoEm:Date.parse('2026-11-14T15:00:00Z'), pagamentos:[pg('pt_pix',250,'2026-11-14')] },
      { id:'o2', lojaId:'loja_mc', vendedora:'ANA', status:'entregue', momentoPagamento:'na_volta', recebidoEm:Date.parse('2026-11-22T15:00:00Z'), criadoEm:Date.parse('2026-11-02T15:00:00Z'), pagamentos:[pg('pt_pix',600,'2026-11-22')] },
      { id:'o3', lojaId:'loja_mc', vendedora:'ANA', status:'abandonada', canceladoEm:Date.parse('2026-11-26T15:00:00Z'), criadoEm:Date.parse('2026-11-03T15:00:00Z'), pagamentos:[pg('pt_pix',150,'2026-11-03')] },
      { id:'o4', lojaId:'loja_mc', vendedora:'ANA', status:'rascunho', criadoEm:Date.parse('2026-11-04T15:00:00Z'), pagamentos:[pg('pt_pix',999,'2026-11-04')] },
      { id:'o5', lojaId:'loja_mc', vendedora:'ANA', status:'cancelado', canceladoEm:Date.parse('2026-11-21T15:00:00Z'), criadoEm:Date.parse('2026-11-05T15:00:00Z'), pagamentos:[pg('__credito',70,'2026-11-05')] },
    ];
    const base = { idParaChave:{}, nomeParaChave:{ ANA:'ANA' }, prods:{}, cats:{}, ordens, vendas };
    const L = f.calcularAutoCompleto('2026-11', base).lojas.MARECHAL;
    const M = CC.movimentosVenda({ vendas, ordens, formas:[], lojas:[] }, '2026-11-01', '2026-11-30', '');
    t.igual(Math.round(M.totEntradas*100)/100, L.bruto, 'vendido bruto igual');
    t.igual(Math.round(M.totSaidas*100)/100, L.devolucao, 'cancelamentos/devoluções iguais');
    t.igual(Math.round((M.totEntradas-M.totSaidas)*100)/100, Math.round((L.bruto-L.devolucao)*100)/100, 'líquido igual');
  } },
  { nome: 'Dashboard usa a visão venda; o Caixa e Formas de pagamento seguem só dinheiro', bug: 'Dashboard voltou à conta antiga', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/const mvP = CaixaCalc\.movimentosVenda\(/.test(d) && /function rankingVendedoras\(\)\{\s*const mv = CaixaCalc\.movimentosVenda\(/.test(d), 'Visão geral e ranking');
    t.ok(/const mvM = CaixaCalc\.movimentosVenda\(/.test(d) && /CaixaCalc\.movimentos\(dadosCaixaDash\(\), ini, fim, fpLoja\)/.test(d), 'resultado na venda; formas de pagamento em dinheiro');
    t.ok(/CaixaCalc\.movimentos\(/.test(ler('caixa.html')) && !/movimentosVenda/.test(ler('caixa.html')), 'Caixa só dinheiro');
  } },
] };
