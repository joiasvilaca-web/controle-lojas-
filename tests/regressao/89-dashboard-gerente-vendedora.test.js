/* 01/12 (Felipe, REGRAS.md R-077): Dashboard de gerente e vendedora (sem editar meta, ritmo da vendedora, sem produtos mais vendidos,
   ranking só para gerente, orçamentos da vendedora, sem gastos); Dados incompletos e Avisos moram na Agenda. */
module.exports = { casos: [
  { nome: 'Meta só a diretoria edita; ritmo da vendedora; produtos mais vendidos só diretoria; gastos só diretoria', bug: 'gerente/vendedora com acesso demais', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/\$\{ehDirD \? `<button class="btn btn-ghost btn-sm" id="btnEditarMetas"/.test(d), 'editar metas só diretoria');
    t.ok(/function ritmoVendedorasHtml\(lojas\)/.test(d) && /meta \/ n/.test(d) && /ritmoVendedorasHtml\(lojas\)/.test(d), 'ritmo da vendedora = meta da loja ÷ nº de vendedoras');
    t.ok(/const rankProd = ehDirD \? rankingProdutos\(\) : \[\]/.test(d) && /\$\{ehDirD \? `\s*<div class="card">\s*<div class="card-head"[^]*?Produtos mais vendidos/.test(d), 'produtos mais vendidos só diretoria');
    t.ok(/\$\{ehVendD \? minhasVendasHtml : ""\}/.test(d) && /Minhas vendas/.test(d) && /% do grupo \(todas as lojas\)/.test(d), 'vendedora vê só o líquido, % da loja e % do grupo');
    t.ok(/\$\{ehDir \? `<div class="vg-card">\s*<h3>Gastos por categoria/.test(d), 'gráfico de gastos só diretoria');
    t.ok(/orcamentos = orcamentos\.filter\(o=> ehEuDash\(o\.vendedora\)\)/.test(d) && /baseGrupo = \{ vendas: vendas\.slice\(\), orders: orders\.slice\(\) \}/.test(d), 'orçamentos da vendedora; total do grupo');
  } },
  { nome: 'Dados incompletos e Avisos foram para a Agenda', bug: 'dados incompletos/avisos no lugar antigo', rodar: async ({ t, ler }) => {
    const a = ler('agenda.html'), d = ler('dashboard.html'), i = ler('index.html');
    t.ok(/\['dados','Dados incompletos'\]/.test(a) && /dashboard\.html\?modo=dados/.test(a) && /type:'avisosTotal'/.test(a), 'aba na Agenda (e a bolinha de avisos)');
    t.ok(/const MODO_DADOS = new URLSearchParams\(location\.search\)\.get\("modo"\) === "dados"/.test(d) && !/id="secDados"><\/div>\s*<\/div>` : ""/.test(d), 'Dashboard só mostra a lista no modo dados');
    t.ok(!/avisos: \{ label:'Avisos'/.test(i) && /moduloId==='avisos'\) moduloId = 'agenda'/.test(i) && /atualizarModulo|atualizarBadgeModulo\('agenda', total\)/.test(i), 'Avisos fora do Painel, atalho e bolinha na Agenda');
  } },
  { nome: 'R-078: vendedora reconhecida pelo cadastro; totais da loja/meus; ritmo individual; pizza com todas as lojas', bug: 'Minhas vendas sem %, ritmo individual falhando, pizza só com a loja dela', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/function meusNomesDash\(\)/.test(d) && /currentUser\.funcionarioId/.test(d) && /function ehMeuReg\(r\)/.test(d), 'identidade pelo cadastro (funcionarioId)');
    t.ok(/Totais da loja/.test(d) && /Meus totais/.test(d) && /Minhas vias de vendas/.test(d), 'totais da loja e totais da vendedora (valores e vias)');
    t.ok(/function qtdVendedorasLoja\(l, vendMes\)/.test(d) && /meta \/ n/.test(d) && /ritmo\.cartoes/.test(d), 'ritmo individual = meta da loja ÷ vendedoras da loja, lado a lado com a meta');
    t.ok(/mvTodas = CaixaCalc\.movimentosVenda\(\{ vendas: baseGrupo\.vendas/.test(d) && /pizza\(fatiasLoja, "Total líquido por loja"\)/.test(d), 'pizza por loja com todas as lojas');
  } },
] };
