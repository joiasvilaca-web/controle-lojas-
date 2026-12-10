/* R-214 (10/12, Felipe): parcelado na Promoção = à vista + 20%, até 12x sem acréscimo. */
module.exports = { casos: [
  { nome: 'R-214: cartão da Promoção cobra à vista × 1,2 e a venda grava valorBase', bug: 'parcelado saía pelo preço à vista, sem a regra do cartão', rodar: async ({ t, ler }) => {
    const f = ler('promo-api.ts'), h = ler('promo.html');
    t.ok(/FATOR_CARTAO = 1\.2/.test(f) && /totalCartao/.test(f), 'fator 1,2 no servidor');
    t.ok(/amount: metodo === "cartao" \? totalCartao\(p\.total\)/.test(f), 'Vindi cobra o total do cartão');
    t.ok(/price_unit: String\(metodo === "cartao"/.test(f) && /shipping_price: String\(metodo === "cartao"/.test(f), 'Yapay cobra o total do cartão');
    t.ok(/valorBase: num\(p\.total\)/.test(f) && /totalCobrado/.test(f), 'venda PDV: valor da maquininha e valorBase');
    t.ok(/tCart/.test(h) && !/sem juros/.test(h), 'tela mostra parcela do total do cartão, sem "sem juros"');
  } },
] };
