/* R-254 (11/12, Felipe): cada tentativa de pagamento na Yapay usa número de pedido único. */
module.exports = { casos: [
{ nome: 'R-254: número do pedido da Yapay único por tentativa', bug: 'Cartão não aprovado: Número pedido já está em uso', rodar: async ({ t, ler }) => {
  const a = ler('promo-api.ts');
  t.ok(/order_number: "promo_" \+ p\.numero \+ "_" \+ Date\.now\(\)\.toString\(36\)/.test(a), 'order_number com sufixo único');
  t.ok(!/order_number: "promo_" \+ p\.numero,/.test(a), 'sem número fixo');
} },
] };
