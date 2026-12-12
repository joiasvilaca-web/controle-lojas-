/* R-286 (12/12, Felipe): Cancelar venda no Serviço On Line também cancela a via no PDV/caixa. */
module.exports = { casos: [
{ nome: 'R-286: cancelar o serviço cancela a via no caixa (pago vira crédito) e recusa os casos do PDV', bug: 'serviço cancelado com a via ainda ativa no caixa', rodar: async ({ t, ler }) => {
  const a = ler('reforma-api.ts');
  t.ok(/async function cancelarViaDoServico/.test(a) && /const cv = await cancelarViaDoServico\(p, user, motivo\)/.test(a), 'op cancelar chama o cancelamento da via');
  t.ok(/tipo: "cancelamento"/.test(a) && /o\.status = "cancelado"/.test(a) && /caixaSaidaCancelamento = 0/.test(a) && /cancelamentoDestino = \{ tipo: "credito"/.test(a), 'pago vira crédito, sem saída no caixa');
  t.ok(/estoque_reservas/.test(a) && /status: "liberada"/.test(a), 'solta a reserva de estoque');
  t.ok(/caixa_fech:/.test(a) && /user\.nivel !== "diretoria"/.test(a), 'caixa fechado só diretoria');
  for (const c of ['__fiado', '__cashback', 'trocas', 'estoqueBaixadoEm']) t.ok(a.includes(c), 'recusa caso ' + c + ' (vai pelo PDV)');
  const h = ler('reforma-admin.html');
  t.ok(/Cancelar venda'\:'Cancelar pedido'/.test(h) && /no caixa\?/.test(h), 'botão Cancelar venda avisa o caixa');
} } ] };
