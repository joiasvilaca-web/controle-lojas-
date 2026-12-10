/* R-235 (10/12, Felipe): venda da Promoção paga avisa a Phabrinne no WhatsApp. */
module.exports = { casos: [
{ nome: 'R-235: gatilho avisa a Phabrinne quando pedido da promo fica pago', bug: 'aviso de venda paga', rodar: async ({ t, ler }) => {
  const s = ler('sql/aviso-venda-paga-phabrinne.sql');
  t.ok(/5532988099370/.test(s), 'telefone da Phabrinne');
  t.ok(/new\.origem is distinct from 'promo'/.test(s) && /new\.status is distinct from 'pago'/.test(s) && /old\.status = 'pago'/.test(s), 'só quando vira pago, uma vez');
  t.ok(/'campanha', 'aviso_venda_promo'/.test(s) && /'cloud_fila'/.test(s), 'entra na fila do modelo campanha');
  t.ok(/exception when others then/.test(s), 'aviso nunca trava a venda');
  t.ok(/after update of status on public\.site_pedidos/.test(s), 'gatilho no status do pedido');
} },
] };
