/* R-218 (10/12, Felipe): botão "Ver dados completos" nos pedidos da Promoção. */
module.exports = { casos: [
{ nome: 'R-218: lista de pedidos tem Ver dados completos com nota, rastreio e endereços', bug: 'financeiro não via todos os dados do pedido num lugar só', rodar: async ({ t, ler }) => {
  const h = ler('reforma-admin.html');
  t.ok(/data-pmver=/.test(h) && /function pmDadosCompletos\(/.test(h), 'botão e janela existem');
  t.ok(/Endereço da nota fiscal/.test(h) && /Endereço de entrega/.test(h) && /Lançar nota/.test(h) && /Rastreio/.test(h), 'campos pedidos');
  t.ok(/cadastro: cad\[/.test(ler('promo-api.ts')), 'servidor envia o cadastro do cliente');
} },
] };
