/* R-255 (11/12, Felipe): cartão em análise espera na tela; recusa do banco mantém a reserva. */
module.exports = { casos: [
{ nome: 'R-255: cartão em análise/recusado não cancela o pedido', bug: 'cartão recusado depois da análise cancelava o pedido e a tela ficava parada', rodar: async ({ t, ler }) => {
  const a = ler('promo-api.ts'), h = ler('promo.html');
  t.ok(/async function registrarRecusaCartao/.test(a) && /status: viva \? "reservado" : "expirado", pagamento: \{ \.\.\.pgr, cartaoRecusado: ag \}/.test(a) && /metodo === "cartao"\) \{ await registrarRecusaCartao\(p\.id/.test(a), 'webhook: recusa de cartão mantém a reserva (R-256: ou vira expirado)');
  t.ok(/recusado: !!pg\.cartaoRecusado/.test(a) && /cartaoRecusado: null, /.test(a), 'status informa a recusa e nova tentativa limpa');
  t.ok(/Estamos confirmando o pagamento com o banco/.test(h) && /s\.recusado/.test(h) && /O banco não aprovou este cartão/.test(h), 'tela espera e mostra a recusa');
} },
] };
