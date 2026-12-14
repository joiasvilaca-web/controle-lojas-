/* R-316 (13/12, Felipe): botão "Disponível no app" (vendas / promoção) no cadastro do produto — valor e nome próprios, no app e no balcão, até acabar o estoque ou desligar. */
module.exports = { casos: [
 { nome: 'R-316: conta central — valor próprio vence, some sem estoque ou desligado', bug: 'valor do app persiste sem estoque ou ao desligar', rodar: async ({ t, ler }) => {
   const src = ler('promo-produto.js'); const g = {}; new Function('window', 'globalThis', src)(g, g); const P = g.PromoProduto;
   const base = { nome: 'ANEL A', precoVenda: 1000, estoquePorLoja: { loja_mc: 2, loja_jb: 0 } };
   t.ok(!P.app(base) && P.calcular(base, 1000, 10).valorVenda === 900, 'sem marcação: regra antiga');
   const on = { ...base, appDisp: { ativo: true, modo: 'venda', valor: 1500, nome: 'ANEL NOVO' } };
   const c = P.calcular(on, 1000, 10);
   t.ok(c.app && c.valorVenda === 1500 && c.desconto === 0, 'valor acima da tabela vale sem vínculo');
   t.ok(P.nomeEfetivo(on) === 'ANEL NOVO', 'nome do app vale também no balcão');
   const promo = { ...base, appDisp: { ativo: true, modo: 'promocao', valor: 700 } };
   t.ok(P.calcular(promo, 1000, 10).valorVenda === 700 && P.calcular(promo, 1000, 10).desconto === 30, 'promoção com valor livre');
   t.ok(!P.app({ ...on, estoquePorLoja: { loja_mc: 0 } }) && P.nomeEfetivo({ ...on, estoquePorLoja: { loja_mc: 0 } }) === 'ANEL A', 'acabou o estoque: volta ao normal');
   t.ok(!P.app({ ...on, appDisp: { ...on.appDisp, ativo: false } }), 'desabilitado: regra antiga');
 } },
 { nome: 'R-316: cadastro, PDV, orçamento, consulta e etiqueta usam a conta', bug: 'tela ignora o valor do app', rodar: async ({ t, ler }) => {
   const idx = ler('index.html');
   t.ok(/abrirAppProduto/.test(idx) && /em promoção/.test(idx) && /Novo nome do produto/.test(idx), 'janela de valor/nome e desabilitar no cadastro (R-336: os dois botões antigos saíram)');
   t.ok(/appDisp: \(d\.appDisp && Number\(d\.appDisp\.valor\) > 0\)/.test(idx) && /nomeEfetivo\(produto\)/.test(idx), 'salva null ao desligar; etiqueta com o nome do app');
   for (const f of ['vendas.html', 'orcamentos.html']) { const s = ler(f); t.ok(/nomeEfetivo\(produto\)/.test(s) && /_cp\.app && _cp\.valorVenda > _b/.test(s), f + ': nome e valor do app'); }
   t.ok(/c\.app && c\.modoApp/.test(ler('consulta-preco.html')), 'consulta de preço');
 } },
  { nome: 'R-318: marcação em lote no cadastro de produtos', bug: 'sem como marcar vários produtos de uma vez', rodar: async ({ t, ler }) => {
   const idx = ler('index.html');
   t.ok(/btnAppLote/.test(idx) && /Disponível no app \(selecionados\)/.test(idx) && /Desligar selecionados/.test(idx), 'botão em lote e desligar');
   t.ok(/pe_appTog/.test(idx) && /LIGADO \(toque para desligar\)/.test(idx) && /Number\(d\.appDisp\.valor\) > 0\) \? d\.appDisp : null/.test(idx), 'botão ligar/desligar guarda os dados (R-322)');
   t.ok(/est\[LOJA_EC\]/.test(ler('online-public.ts')) && /apx \?/.test(ler('online-public.ts')), 'quantidade do app = estoque do Ecommerce (R-322)');
   t.ok(/Manter o preço atual de cada produto/.test(idx) && /Mesmo valor fixo para todos/.test(idx), 'preço atual, desconto ou valor fixo');
 } },
] };
