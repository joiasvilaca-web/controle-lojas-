/* R-237 (10/12, Felipe): pedido da Promoção mostra forma e situação do pagamento. */
module.exports = { casos: [
{ nome: 'R-237: forma e situação do pagamento no card e nos dados completos', bug: 'não sei se pagou nem como', rodar: async ({ t, ler }) => {
  const a = ler('reforma-admin.html');
  t.ok(/function pmPagResumo\(p\)/.test(a) && /Ainda não escolheu a forma de pagamento/.test(a) && /Pix gerado, aguardando/.test(a) && /cartão EM ANÁLISE na adquirente \(não dê como pago\)/.test(a), 'resumo cobre reservou/pix/cartão');
  t.ok(/NÃO PAGO — reserva expirou/.test(a) && /confirmado pela intermediadora/.test(a), 'pago x não pago');
  t.ok(/L\('Forma de pagamento'/.test(a) && /L\('Situação do pagamento'/.test(a), 'dados completos');
  t.ok(/const r = pmPagResumo\(p\); return '<div><b style="color:'/.test(a), 'card da lista');
} },
] };
