/* 30/11 (Felipe, REGRAS.md R-063): Dashboard › Análises — produtos por quantidade (5 por categoria), ranking de vendedoras, pizza de gastos (9 + demais), dados incompletos sem falso alarme. */
module.exports = { casos: [
  { nome: 'Análises: produtos por quantidade de vias, ranking de vendedoras, pizza de gastos 9+demais', bug: 'curva ABC por valor; gastos só em barras', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/function rankingProdutosCategoria\(\)/.test(d) && /mapa\[k\]\.vias\+\+/.test(d) && /itens\.slice\(0,5\)/.test(d), 'produtos por vias, 5 por categoria');
    t.ok(/function rankingVendedoras\(\)/.test(d) && /pctLoja/.test(d) && /pctGrupo/.test(d) && /% da loja/.test(d) && /% do grupo/.test(d), 'ranking com % da loja e do grupo');
    t.ok(!/function curvaAbcProdutos|function curvaAbcVendedoras/.test(d), 'curvas ABC por valor removidas');
    t.ok(/gLista\.slice\(0,9\)/.test(d) && /Demais gastos/.test(d) && /\$\{pzGastos\}/.test(d), 'gastos: 9 maiores + demais em pizza (aba Gráficos)');
  } },
  { nome: 'Dados incompletos: via cancelada, sem pagamento ou Pix PF não gera aviso de nota', bug: 'avisos de vias já corrigidas/canceladas', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/const ativa = r=> r && !vgEhCanc\(r\) && r\.status !== "abandonada" && r\.status !== "rascunho"/.test(d), 'só via ativa');
    t.ok(/if\(r\.emissaoNota !== "sim" \|\| !pagou\(r\)\) return;/.test(d), 'nota só depois de pagamento');
    t.ok(/!soPixPF\(r\)/.test(d) && /r\.lojaPagamentoId \|\| r\.lojaId/.test(d), 'Pix PF e empresa padrão = loja da via');
  } },
] };
