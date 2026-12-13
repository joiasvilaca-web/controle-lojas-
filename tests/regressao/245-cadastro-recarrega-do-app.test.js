module.exports = { casos: [
 { nome: 'R-334: fechar o editor do app atualiza o cadastro aberto (não regrava valores antigos)', bug: 'Salvar alterações no cadastro gravava por cima o estoque do Ecommerce, variações e valor mudados no editor do app', rodar: async ({ t, ler }) => {
   const ix = ler('index.html');
   t.ok(/abrirAppEmbutido\(idAtual, recarregarDoApp\)/.test(ix), 'fechar chama recarregarDoApp');
   t.ok(/async function recarregarDoApp/.test(ix) && /op:'selectOne', table:'produtos_estoque'/.test(ix), 'lê o produto do banco');
   t.ok(/produto\.estoquePorLoja = \{ \.\.\.\(produto\.estoquePorLoja\|\|\{\}\), loja_ec: ecNovo \}/.test(ix) && /d\.estoquePorLoja\.loja_ec = ecNovo/.test(ix), 'base e rascunho com o estoque novo (sem movimento duplicado)');
   t.ok(/d\.appDisp = f\.appDisp/.test(ix) && /d\.varLoja\.loja_ec = JSON\.parse/.test(ix), 'valor e variações atualizados');
 } },
] };
