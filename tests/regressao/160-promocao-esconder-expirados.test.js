/* R-222 (10/12, Felipe): pedidos expirados escondidos na lista da Promoção. */
module.exports = { casos: [
{ nome: 'R-222: expirados escondidos com botão para mostrar', bug: 'pedido expirado poluía a lista de pedidos', rodar: async ({ t, ler }) => {
  const h = ler('reforma-admin.html');
  t.ok(/pmVerExp/.test(h) && /status!=='expirado'/.test(h) && /pmTogExp/.test(h), 'filtra expirados e tem botão');
  t.ok(/data-pmcan/.test(h) && /estornarGateway/.test(ler('promo-api.ts')), 'cancelar venda paga estorna no gateway');
} },
] };
