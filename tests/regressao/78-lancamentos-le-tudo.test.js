/* 30/11 — vendas do dia não entravam em Lançamentos: o servidor devolve no máximo 1000 linhas por consulta e já há mais de 1000 vendas.
 * Trava: lancamentos-api lê vendas e pedidos em páginas (range) até o fim. */
module.exports = { casos: [
  { nome: 'Lançamentos lê todas as vendas e pedidos (paginado)', bug: 'com 1046 vendas, as mais novas ficavam de fora', rodar: async ({ t, ler }) => {
    const s = ler('lancamentos-api.ts');
    t.ok(/async function todas\(tabela: string\)/.test(s) && /\.order\("id"\)\.range\(de, de \+ 999\)/.test(s), 'função que pagina');
    t.ok(/todas\("vendas_pdv"\),\s*\n\s*todas\("ordens_servico"\),/.test(s) && !/admin\.from\("vendas_pdv"\)\.select\("payload"\),/.test(s), 'vendas e pedidos usam a paginação');
  } },
] };
