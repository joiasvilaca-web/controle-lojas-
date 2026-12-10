/* 30/11 (Felipe, REGRAS.md R-049) — opção B: cancelamento/devolução que vira crédito DESCONTA da comissão no dia;
   o crédito conta como venda quando é USADO; recarga de crédito não conta. Lançamentos (servidor) e DP com a mesma conta. */
const { pegar } = require('../lib/ts-func.js');
module.exports = { casos: [
  { nome: 'Lançamentos: cancelar para crédito desconta; usar o crédito conta; recarga fora', bug: 'cancelamento para crédito não descontava e o uso do crédito não contava', rodar: async ({ t }) => {
    const f = pegar('lancamentos-api.ts', ['VENDEDORAS_FIXAS','VENDEDORAS','LOJAS','CATEGORIAS','LOJA_ID_PARA_MODULO','NAO_RECEBIDAS','ALIAS_NOME','semAcento','primeiroNome','r2','nb','dataLocal','chaveDoRegistro','catDoItemVenda','catDoPedido','fatias','calcularAutoCompleto']);
    const base = { idParaChave: {}, nomeParaChave: { ANA: 'ANA' }, prods: {}, cats: {}, ordens: [], vendas: [
      { lojaId:'loja_mc', vendedora:'ANA', data:'2026-11-05', status:'cancelada', canceladoEm:'2026-11-20', caixaSaidaCancelamento:0, cancelamentoDestino:{ tipo:'credito', valor:300 }, pagamentos:[{ formaId:'pt_pix', valor:300, data:'2026-11-05' }], itens:[] },
      { lojaId:'loja_mc', vendedora:'ANA', data:'2026-11-25', pagamentos:[{ formaId:'__credito', valor:300, data:'2026-11-25' }], itens:[] },
      { lojaId:'loja_mc', vendedora:'ANA', data:'2026-11-06', pagamentos:[{ formaId:'pt_pix', valor:100, data:'2026-11-06' }], itens:[], trocas:[{ tipoMov:'devolucao', diferenca:-100, formaDiferenca:'__credito', data:'2026-11-07' }] },
      { lojaId:'loja_mc', vendedora:'ANA', tipo:'recargaCredito', data:'2026-11-08', pagamentos:[{ formaId:'pt_pix', valor:500, data:'2026-11-08' }], itens:[] },
    ] };
    const r = f.calcularAutoCompleto('2026-11', base).vend.ANA.lojas.MARECHAL;
    t.igual(r.venda, 700, 'vendas: 300 (pix) + 300 (crédito usado) + 100 (pix); recarga de 500 fora');
    t.igual(r.devolucao, 400, 'devoluções: 300 (cancelamento para crédito) + 100 (item devolvido para crédito)');
  } },
  { nome: 'DP › Vendas e Comissões usa a mesma regra', bug: 'DP e Lançamentos com contas diferentes', rodar: async ({ t, ler }) => {
    const dp = ler('dp.html');
    t.ok(/const COM_FORMAS_NAO_RECEBIDAS = \['__fiado','__sem_custo','__cashback'\];/.test(dp) && /if\(v\.tipo==='recargaCredito'\) return;/.test(dp), 'crédito conta no uso; recarga fora');
    t.igual((dp.match(/else if\(dif<0\) devol\(base, dt, Math\.abs\(dif\)/g) || []).length, 2, 'devolução para crédito desconta (venda e pedido)');
  } },
] };
