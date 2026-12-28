/* 30/11 (Felipe, REGRAS.md R-064): Dashboard — abas enxutas, pizzas de formas/O.S. e Farol no topo da Visão geral, Custo e margem em dois formatos. */
module.exports = { casos: [
  { nome: 'Abas Recebimentos, Vendas, Transferências e Farol saíram; Ordens só para a oficina', bug: 'abas redundantes no Dashboard', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(!/\["recebimentos"|\["vendas"|\["transf"|\["farol"|\["analises"|\["formas"|\["margem"/.test(d), 'abas removidas');
    t.ok(/if\(!mostraFinanceiro\) abas\.push\(\["ordens"/.test(d), 'Ordens só na oficina');
    t.ok(/\["geral","Visão geral"\]/.test(d), 'abas que ficam');
  } },
  { nome: 'Visão geral: pizza de formas de pagamento (9+demais), pizza de O.S. (cobrado/cortesias/garantia) e Farol no topo', bug: 'dados em abas separadas', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/fpLista\.slice\(0,9\)/.test(d) && /nome:"Demais"/.test(d) && /\$\{pzForma\}/.test(d), 'pizza de formas');
    t.ok(/Total cobrado/.test(d) && /Total cortesias/.test(d) && /Total garantia/.test(d) && /\$\{pzOS\}/.test(d), 'pizza de O.S.');
    t.ok(/id="vgFarol"/.test(d) && /Devo comprar ouro agora\?/.test(d) && /renderFarolTopo\(false\)/.test(d), 'Farol no topo');
  } },
  { nome: 'R-066: Análises, Formas de pagamento e Custo e margem viraram parte da Visão geral/Gráficos', bug: 'abas demais', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(!/id="secFormasPag"|id="secMargem"|painel-analises/.test(d), 'painéis antigos fora');
    t.ok(/id="painel-geral" role="tabpanel">\s*(<!--[^>]*-->\s*)?<div class="section" id="secVisaoGeral"><\/div>\s*<div id="secContasHoje"><\/div>\s*<div id="secAlertasRH"><\/div>\s*<div class="section" id="secServOnline"><\/div>\s*<div class="section" id="secPromoDash"><\/div>\s*<div class="section" id="secInteligencia"><\/div>/.test(d), 'metas, produtos, ranking, orçamentos e dados incompletos dentro da Visão geral');
    t.ok(/Total, aprovados, recusados, em aberto e taxa de conversão/.test(d), 'orçamentos enxutos');
    t.ok(/class="vg-grid iguais"/.test(d), 'Gráficos alinhados em grade igual');
  } },
  { nome: 'R-065: todas as pizzas na aba Gráficos; Visão geral sem pizzas', bug: 'pizzas espalhadas', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/id="secGraficos"/.test(d) && /getElementById\("secGraficos"\)/.test(d), 'aba Gráficos');
    const v = d.slice(d.indexOf('box.innerHTML = `'), d.indexOf('/** Colunas empilhadas'));
    t.ok(!/\$\{pz(Mov|Loja|Cat|Grupos|Forma|OS)\}/.test(v), 'Visão geral sem pizzas');
    t.ok(/\$\{pzMov\}/.test(d) && /\$\{pzLoja\}/.test(d) && /\$\{pzCat\}/.test(d) && /\$\{pzGrupos\}/.test(d), 'pizzas no Gráficos');
  } },
] };
