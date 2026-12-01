/* 29/11 (Felipe, REGRAS.md R-014): somatórios total com nota / total sem nota só para a diretoria, em todos os módulos. */
module.exports = { casos: [
  { nome: 'Total com nota × sem nota: só a diretoria vê os valores', bug: 'gerente e vendedora viam os totais com/sem nota', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html'), c = ler('caixa.html'), v = ler('vendas.html');
    t.ok(/\$\{!ehDir \? "" : `<div class="vg-kpis">/.test(d) && /const ehDir = !!\(currentUser && currentUser\.nivel === "diretoria"\)/.test(d) && /Total com nota/.test(d), 'Dashboard: cartões com/sem nota só diretoria');
    t.ok(/currentUser\.nivel === "diretoria"\) \? `<span>Com nota: <b>/.test(d) && /currentUser\.nivel === "diretoria"\) \? `<th class="r" title="Faturamento do mês em vendas com nota emitida">Total com nota/.test(d) && /currentUser\.nivel === "diretoria"\) \? `<td class="r" data-label="Total com nota">/.test(d), 'Dashboard: comparativo por loja');
    t.ok(/currentUser\.nivel==='diretoria'\) \? ' · '\+fmtMoeda\(total\) : ''/.test(c), 'Caixa › Sem/Com nota');
    t.igual((v.match(/currentUser\.nivel==='diretoria'\) \? `<span>Total <b>\$\{fmtMoeda\(total\)\}<\/b><\/span>` : ''/g) || []).length, 2, 'Vendas › Sem nota e Com nota');
  } },
] };
