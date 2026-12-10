/* 01/12 (Felipe, REGRAS.md R-077): Dashboard de gerente e vendedora (sem editar meta, ritmo da vendedora, sem produtos mais vendidos,
   ranking só para gerente, orçamentos da vendedora, sem gastos); Dados incompletos e Avisos moram na Agenda. */
module.exports = { casos: [
  { nome: 'Meta só a diretoria edita; ritmo da vendedora; produtos mais vendidos só diretoria; gastos só diretoria', bug: 'gerente/vendedora com acesso demais', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/\$\{ehDirD \? `<button class="btn btn-ghost btn-sm" id="btnEditarMetas"/.test(d), 'editar metas só diretoria');
    t.ok(/function ritmoVendedorasHtml\(lojas\)/.test(d) && /meta \/ n/.test(d) && /ritmoVendedorasHtml\(lojas\)/.test(d), 'ritmo da vendedora = meta da loja ÷ nº de vendedoras');
    t.ok(/const rankProd = ehDirD \? rankingProdutos\(\) : \[\]/.test(d) && /\$\{ehDirD \? `\s*<div class="card">\s*<div class="card-head"[^]*?Produtos mais vendidos/.test(d), 'produtos mais vendidos só diretoria');
    t.ok(/Minhas vendas/.test(d) && /% do grupo \(todas as lojas\)/.test(d) && !/minhasVendasHtml/.test(d), 'vendedora vê só as próprias vendas (bloco Minhas vendas da Visão geral)');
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
    t.ok(!/Totais da loja/.test(d) && /Meu total a receber/.test(d) && /Minhas vias de vendas/.test(d) && /% da minha loja/.test(d), 'Minhas vendas: campos da Visão geral só da vendedora + % da loja e do grupo (R-079 tirou Totais da loja)');
    t.ok(/function qtdVendedorasLoja\(l, vendMes\)/.test(d) && /meta \/ n/.test(d) && /ritmo\.cartoes/.test(d), 'ritmo individual = meta da loja ÷ vendedoras da loja, lado a lado com a meta');
    t.ok(/mvTodas = CaixaCalc\.movimentosVenda\(\{ vendas: baseGrupo\.vendas/.test(d) && /pizza\(fatiasLoja, "Total líquido por loja"\)/.test(d), 'pizza por loja com todas as lojas');
  } },
  { nome: 'R-079: orçamentos de todos os tempos; ritmo com nº de vendedoras; pizza destaca a loja da pessoa', bug: 'orçamento zerava por período; ritmo usava a meta inteira; pizza sem destaque', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/const todos = orcamentos\.slice\(\);/.test(d) && !/return noPeriodoG\(d\); \}\);\s*const total = todos\.length/.test(d), 'orçamentos sem filtro de período');
    t.ok(/function qtdVendedorasLoja\(l, vendMes\)/.test(d) && /nivel === "diretoria" \|\| currentUser\.nivel === "gerente"/.test(d) && /90\*86400000/.test(d), 'nº de vendedoras: DP para gerente/diretoria; vendas dos últimos 90 dias para a vendedora');
    t.ok(/f\.destaque \? 6\*Math\.cos/.test(d) && /\(sua loja\)/.test(d) && /destaque: minhasNomes\.has\(nome\)/.test(d), 'pizza por loja destaca a loja da pessoa');
    t.ok(/const metaGrupo = \["loja_mc","loja_jb","loja_jn"\]/.test(d) && /meuMes \/ metaGrupo/.test(d), '% do grupo = vendas do mês ÷ meta somada JV+JN+MC (R-132)');
    t.ok(/QTD_VEND_FIXA = \{ loja_mc: 3, loja_jb: 3, loja_jn: 4 \}/.test(d), 'ritmo da vendedora: Marechal 3, JV 3, Shopping 4 vendedoras (R-133)');
    t.ok(/dashboard-grupo/.test(d) && /totaisGrupoCache\[ini\+"\|"\+fim\]/.test(d), 'pizza por loja: totais das outras lojas vêm do servidor para gerente/vendedora (R-134)');
    t.ok(/const mvC = ehVendDash\(\) \? \{ entradas: mvP\.entradas\.filter\(m=> m\.reg && ehMeuReg/.test(d) && /mvC\.entradas\.forEach\(m=> rateia/.test(d) && /fpMap = \{\}; mvC\.entradas/.test(d) && /\(!ehVendDash\(\) \|\| ehMeuReg\(o\)\)/.test(d), 'gráficos da vendedora só com as vias dela (R-135)');
    t.ok(/const cardsGfx = \(mvX, osX(, cru)?\)=>/.test(d) && /data-cmp="\$\{i\}"|data-cmp=/.test(d) && /abrirCmp/.test(d) && /data-cmp-fechar/.test(d) && !/gfxModo/.test(d), 'diretoria: gráficos gerais; clique no card abre comparativo com Fechar (R-138)');
    t.ok(/Comparativo lojas/.test(d) && /Comparativo vendedoras/.test(d) && /ehSoVendedora/.test(d) && /!\/gerent\|diret\|admin\|oficina\/\.test\(c\)/.test(d), 'comparativo lojas/vendedoras; só vendedoras entram (R-138)');
    t.ok(/\.grade-2 > \.card \.rolagem\{ height:360px/.test(d) && /align-items:stretch/.test(d), 'cards produtos × ranking alinhados (R-139)');
    t.ok(/g\.dataPagamento : \(g\.vencimento/.test(d), 'gastos por categoria usam data de pagamento quando pago (R-140)');
  } },
] };
