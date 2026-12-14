/* R-239 (10/12, Felipe): Promoção com quantidade (1 a 5, frete único, limite por CPF em peças) e pergunta "qual loja indicou o link" (só métrica). */
module.exports = { casos: [
{ nome: 'R-239: pedido da promoção com quantidade e frete único', bug: 'só dava para comprar 1 peça por pedido', rodar: async ({ t, ler }) => {
  const api = ler('promo-api.ts'), html = ler('promo.html'), sql = ler('sql/promo-reservar-quantidade.sql');
  t.ok(/MAX_PECAS_PEDIDO = 5/.test(api), 'máximo de 5 peças por pedido');
  t.ok(/qtd > MAX_PECAS_PEDIDO|qtd > 1 && qtd > limCpf|qtd > limCpf/.test(api), 'valida quantidade e limite por CPF');
  t.ok(/p_qtd: qtd/.test(api) && /p_qtd integer default 1/.test(sql), 'a reserva recebe a quantidade');
  t.ok(/sum\(greatest\(coalesce\(\(itens->0->>'quantidade'\)::int,1\),1\)\)/.test(sql), 'limite por CPF e esgotado contam peças');
  t.ok(/v_res_loja < v_q/.test(sql) && /values \(v_promo\.produto_id, p_loja_id, v_q/.test(sql), 'estoque e reserva usam a quantidade');
  t.ok(/p_quantidade: -qtd/.test(api) && /p_quantidade: qtdDe\(it\)/.test(api), 'baixa e cancelamento usam a quantidade');
  t.ok(/Array\.from\(\{ length: qtd \}/.test(api) && /i === 0 \? num\(p\.frete\) : 0/.test(api), 'venda no caixa: uma linha por peça, frete só na 1ª');
  t.ok(/quantity: String\(qtdDe\(it\)\)/.test(api), 'Yapay cobra a quantidade');
  t.ok(/qtd:st\.qtd/.test(html) && /id="dQtd"/.test(html), 'a página mostra o seletor e manda a quantidade no frete e na reserva');
} },
{ nome: 'R-239: indicação do link (só métrica)', bug: 'não saber qual loja indicou a promoção', rodar: async ({ t, ler }) => {
  const api = ler('promo-api.ts'), html = ler('promo.html'), cp = ler('cartao-publico.ts'), adm = ler('reforma-admin.html');
  t.ok(/LOJAS_INDICACAO = \["loja_mc", "loja_jb", "loja_jn"\]/.test(api) && /Vi no Instagram/.test(api), 'as 3 lojas + Instagram');
  t.ok(/indicacao: indOpc\.id/.test(api), 'a indicação fica gravada no item do pedido');
  t.ok(/id="dIndic"/.test(html) && /indicacao:indic/.test(html), 'a página pergunta e envia');
  t.ok(/indicacoes/.test(cp) && /Quem indicou o link da promoção/.test(adm), 'estatística por indicação');
  t.ok(!/total: r2\(subtotal \+ frete\) \+ indic/.test(api), 'não muda o valor do pedido');
} },
] };
