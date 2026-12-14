/* R-238 (10/12, Felipe): leitura em páginas não repete linhas (posição real, não a contagem filtrada por loja). */
module.exports = { casos: [
{ nome: 'R-238: toda leitura selectPage pede a posição real da página', bug: 'vias duplicadas na lista de vendas', rodar: async ({ t, ler }) => {
  for (const f of ['vendas.html','painel-ordens.html','orcamentos.html','marketing.html','index.html','agenda.html','busca-vias.js']) {
    const s = ler(f);
    t.ok(!/from: *linhas\.length/.test(s), f + ': não usa linhas.length como posição');
    t.ok(/from: *(pagina|pg) *\* *1000/.test(s), f + ': usa página × 1000');
  }
  t.ok(/vistos\.has\(p\.id\)/.test(ler('vendas.html')), 'vendas descarta repetidas pelo id');
} },
] };
