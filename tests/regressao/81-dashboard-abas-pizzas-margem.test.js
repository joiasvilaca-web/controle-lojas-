/* 30/11 (Felipe, REGRAS.md R-064): Dashboard — abas enxutas, pizzas de formas/O.S. e Farol no topo da Visão geral, Custo e margem em dois formatos. */
module.exports = { casos: [
  { nome: 'Abas Recebimentos, Vendas, Transferências e Farol saíram; Ordens só para a oficina', bug: 'abas redundantes no Dashboard', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(!/\["recebimentos"|\["vendas"|\["transf"|\["farol"/.test(d), 'abas removidas');
    t.ok(/if\(!mostraFinanceiro\) abas\.push\(\["ordens"/.test(d), 'Ordens só na oficina');
    t.ok(/\["geral","Visão geral"\], \["analises","Análises"\], \["formas","Formas de pagamento"\]/.test(d), 'abas que ficam');
  } },
  { nome: 'Visão geral: pizza de formas de pagamento (9+demais), pizza de O.S. (cobrado/cortesias/garantia) e Farol no topo', bug: 'dados em abas separadas', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/fpLista\.slice\(0,9\)/.test(d) && /nome:"Demais"/.test(d) && /\$\{pzForma\}/.test(d), 'pizza de formas');
    t.ok(/Total cobrado/.test(d) && /Total cortesias/.test(d) && /Total garantia/.test(d) && /\$\{pzOS\}/.test(d), 'pizza de O.S.');
    t.ok(/id="vgFarol"/.test(d) && /Devo comprar ouro agora\?/.test(d) && /renderFarolTopo\(false\)/.test(d), 'Farol no topo');
  } },
  { nome: 'Custo e margem: formato 1 (vendido − todos os gastos) e formato 2 (margem do cadastro − custos sem insumos/fornecedores)', bug: 'só um formato de resultado', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/Formato 1 · Total vendido − todos os gastos/.test(d) && /liquido1 = vendidoLiq - gastoTodos/.test(d), 'formato 1');
    t.ok(/Formato 2 · Margem do cadastro/.test(d) && /Insumos\/industrialização/.test(d), 'formato 2');
  } },
] };
