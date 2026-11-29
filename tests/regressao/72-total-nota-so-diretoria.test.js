/* 29/11 (Felipe, REGRAS.md R-014): somatórios total com nota / total sem nota só para a diretoria, em todos os módulos. */
module.exports = { casos: [
  { nome: 'Total com nota × sem nota: só a diretoria vê os valores', bug: 'gerente e vendedora viam os totais com/sem nota', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html'), c = ler('caixa.html'), v = ler('vendas.html');
    t.ok(/\$\{!\(currentUser && currentUser\.nivel === "diretoria"\) \? "" : `<div class="vg-card"[^`]*\n\s*<h3>Total com nota × sem nota<\/h3>/.test(d), 'Dashboard: cartão com/sem nota');
    t.ok(/currentUser\.nivel === "diretoria"\) \? `<span>Com nota: <b>/.test(d) && /currentUser\.nivel === "diretoria"\) \? `<th class="r" title="Faturamento do mês em vendas com nota emitida">Total com nota/.test(d) && /currentUser\.nivel === "diretoria"\) \? `<td class="r" data-label="Total com nota">/.test(d), 'Dashboard: comparativo por loja');
    t.ok(/currentUser\.nivel==='diretoria'\) \? ' · '\+fmtMoeda\(total\) : ''/.test(c), 'Caixa › Sem/Com nota');
    t.igual((v.match(/currentUser\.nivel==='diretoria'\) \? `<span>Total <b>\$\{fmtMoeda\(total\)\}<\/b><\/span>` : ''/g) || []).length, 2, 'Vendas › Sem nota e Com nota');
  } },
] };
