/* R-214 (10/12, Felipe): parcelado na Promoção = à vista + 20%, até 12x sem acréscimo; R-215: frete por fora, igual no Pix e no cartão. */
module.exports = { casos: [
  { nome: 'R-214/R-215: cartão cobra subtotal × 1,2 + frete por fora e a venda grava valorBase', bug: 'parcelado saía pelo preço à vista; frete entrava no acréscimo do cartão', rodar: async ({ t, ler }) => {
    const f = ler('promo-api.ts'), h = ler('promo.html');
    t.ok(/FATOR_CARTAO = 1\.2/.test(f) && /totalCartaoPedido = \(p: any\) => \{ const it = \(p\.itens \|\| \[\]\)\[0\] \|\| \{\}; return r2\(cartaoDe\(it\.preco\) \* qtdDe\(it\) \+ num\(p\.frete\)\); \}/.test(f), 'cartão = subtotal × 1,2 + frete');
    t.ok(/amount: metodo === "cartao" \? totalCartaoPedido\(p\)/.test(f), 'Vindi cobra o total do cartão');
    t.ok(/price_unit: String\(metodo === "cartao" \? cartaoDe\(it\.preco\)/.test(f) && /shipping_price: String\(r2\(num\(p\.frete\)\)\)/.test(f), 'Yapay: peça × 1,2 e frete por fora');
    t.ok(/valorBase: num\(pg\.totalCobrado\)/.test(f) && /totalCobrado/.test(f), 'venda PDV: valor da maquininha e valorBase');
    t.ok(/tCart/.test(h) && /r\.total - sub0/.test(h) && !/sem juros/.test(h), 'tela: parcelas do total do cartão com frete por fora, sem "sem juros"');
  } },
] };
