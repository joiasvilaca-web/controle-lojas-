/* R-324 (13/12, Felipe): variações por loja (texto + quantidade), soma = estoque da loja, escolha obrigatória na venda/app, baixa por variação. */
module.exports = { casos: [
 { nome: 'R-324: cadastro valida soma e salva varLoja', bug: 'variações dessincronizadas do estoque da loja', rodar: async ({ t, ler }) => {
   const s = ler('index.html');
   t.ok(/function varLojaValidar\(\)/.test(s) && /a soma das variações/.test(s), 'valida soma = estoque da loja');
   t.ok(/varLoja: vv\.varLoja/.test(s), 'salva varLoja no produto');
   t.ok(/pe_varWrap/.test(s), 'editor de variações na aba Estoque');
 } },
 { nome: 'R-324: PDV exige variação e baixa/devolve por variação', bug: 'venda sem variação ou baixa só no total', rodar: async ({ t, ler }) => {
   const s = ler('vendas.html');
   t.ok(/function variacaoFaltando\(/.test(s) && /Escolha a variação do produto/.test(s), 'exige a escolha');
   t.ok(/function chaveEstoque\(/.test(s) && (s.match(/movVariacao\(/g) || []).length >= 6, 'baixa e devoluções levam a variação');
   t.ok(/data-itvar/.test(s), 'seletor da variação no item');
 } },
 { nome: 'R-324: loja/app e checkout online com variação obrigatória', bug: 'cliente compra sem escolher variação', rodar: async ({ t, ler }) => {
   t.ok(/Ver variações/.test(ler('loja.html')) && /Escolha a variação antes de adicionar/.test(ler('loja.html')), 'botão e obrigatoriedade na loja');
   const c = ler('online-checkout.ts'); t.ok(/Escolha a variação de/.test(c) && /@@VAR:/.test(c), 'servidor exige e baixa a variação');
   t.ok(/variacoes = /.test(ler('online-public.ts')) || /out\.variacoes/.test(ler('online-public.ts')), 'vitrine expõe variações');
   t.ok(/@@VAR:/.test(ler('REGRAS.md')) || /R-324/.test(ler('REGRAS.md')), 'regra registrada');
 } },
] };
