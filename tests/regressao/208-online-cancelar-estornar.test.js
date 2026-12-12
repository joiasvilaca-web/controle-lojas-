/* R-283 (12/12, Felipe): cancelar pedido pago da Loja On Line estorna na Yapay, cancela a venda e devolve a peça. */
module.exports = { casos: [
{ nome: 'R-283: estorno na Yapay antes de cancelar; falha = nada cancelado; pendente conclui no cron', bug: 'pedido cancelado com o dinheiro ainda na conta / estoque preso', rodar: async ({ t, ler }) => {
  const c = ler('online-checkout.ts');
  t.ok(/refund_amount: r2\(valor\)\.toFixed\(2\)/.test(c) && /transactions\/cancel/.test(c), 'estorno com valor pela API da Yapay');
  const f = c.slice(c.indexOf('async function cancelarPagoOnline'), c.indexOf('async function conferirEstornos'));
  t.ok(f.indexOf('yapayEstornar(') < f.indexOf('concluirCancelamento(p, por, motivo, { via: "gateway"'), 'estorna ANTES de cancelar');
  t.ok(/if \(!e\.ok\) return \{ ok: false/.test(f) && /Nada foi cancelado/.test(f), 'recusa da Yapay = nada cancelado');
  t.ok(/\["pago", "conferido", "separado", "enviado"\]\.includes\(p\.status\)/.test(f) && /postadoCiente !== true/.test(f), 'pedido pago; já postado só com ciência (R-287)');
  t.ok(/g\.aprovado/.test(f), 'confere a Yapay aprovada antes de estornar');
  t.ok(/estornoPendente/.test(f) && /conferirEstornos\(\)\.catch/.test(c), 'estorno pendente é concluído pelo cron');
  const k = c.slice(c.indexOf('async function concluirCancelamento'), c.indexOf('async function cancelarPagoOnline'));
  t.ok(/CANCELAMENTO_VENDA/.test(k) && /status: "cancelada"/.test(k) && /origem_tipo", "online"/.test(k) && /status: "cancelado"/.test(k) && /alertaNota/.test(k), 'cancela venda, devolve estoque, marca cancelado e alerta da NF-e');
  t.ok(!/enviar|whatsapp|gmail/i.test(k + f), 'não avisa a cliente');
} },
{ nome: 'R-283: só a diretoria; botão e alerta da NF-e na tela', bug: 'vendedora cancelando pedido pago', rodar: async ({ t, ler }) => {
  const a = ler('online-api.ts'); t.ok(/ped_cancelar", "ped_nota_cancelada", "ped_nota_xml"\]/.test(a) && /if \(ac\.lojas !== null\) return json\(\{ error: "Só a diretoria cancela pedido pago\." \}, 403\)/.test(a), 'só diretoria (e só gestão)');
  const h = ler('reforma-admin.html'); t.ok(/data-po="cancelar"/.test(h) && /data-po="nota-cancelada"/.test(h) && /async function olCancelarPedido/.test(h) && /estornadoManual/.test(h), 'tela: cancelar e estornar + NF-e já cancelada');
} } ] };
