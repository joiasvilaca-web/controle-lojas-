/* 03/12 (Felipe, REGRAS.md R-162): a compra do ouro recebido na via é saída administrativa, fora do caixa da loja. */
const vm = require('vm');
module.exports = { casos: [
  { nome: 'Gasto automático do ouro não entra no caixa da loja; ouro continua como entrada (forma de pagamento)', bug: 'fechamento do dia da loja descontando a compra do ouro', rodar: async ({ t, ler }) => {
    const w = {}; w.window = w; vm.runInNewContext(ler('caixa-calc.js'), w); const C = w.CaixaCalc;
    const lojas = [{ id:'loja_jn', nome:'JARDIM NORTE' }], formas = [{ id:'pt_ouro', nome:'OURO - TROCA' }, { id:'pt_din', nome:'DINHEIRO' }];
    const vendas = [{ id:'v1', codigoVia:'JN1V', lojaId:'loja_jn', status:'ativa', data:'2026-12-03', valorTotal:1500, pagamentos:[{ formaId:'pt_ouro', valor:1000, data:'2026-12-03' }, { formaId:'pt_din', valor:500, data:'2026-12-03' }] }];
    const gastos = [
      { id:'go_v1', nome:'Compra de ouro · via JN1V', categoria:'Compra de ouro', valor:1000, pago:true, status:'pago', lojaId:'loja_jn', dataPagamento:'2026-12-03', formaPagamento:'Ouro', origemOuro:true },
      { id:'g2', nome:'ALUGUEL', categoria:'Aluguel', valor:200, pago:true, status:'pago', lojaId:'loja_jn', dataPagamento:'2026-12-03', formaPagamento:'PIX' } ];
    const daLoja = C.movimentos({ vendas, ordens:[], gastos, formas, lojas }, '2026-12-03', '2026-12-03', 'loja_jn');
    t.ok(daLoja.saidas.length === 1 && daLoja.saidas[0].valor === 200 && daLoja.totSaidas === 200, 'caixa da loja: só o aluguel sai; a compra do ouro não');
    t.ok(daLoja.totEntradas === 1500, 'o ouro continua entrando como forma de pagamento');
    const geral = C.movimentos({ vendas, ordens:[], gastos, formas, lojas }, '2026-12-01', '2026-12-31', '');
    const go = geral.saidas.find(s=> s.reg && s.reg.id === 'go_v1');
    t.ok(go && go.lojaId === '' && geral.totSaidas === 1200, 'sem filtro de loja (empresa): a compra do ouro aparece, sem loja (administrativa)');
    const c = ler('caixa.html');
    t.ok(/function lojaIdDoGasto\(g\)\{\s*\n\s*if\(g && g\.origemOuro\) return '';/.test(c), 'Caixa (resumo): mesma regra — vai para "Despesas gerais (sem loja)"');
  } },
] };
