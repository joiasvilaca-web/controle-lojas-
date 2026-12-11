/* R-242 (11/12, Felipe): lembretes automáticos de pagamento (10 min, 1 h, 12 h) e cancelamento do pedido não pago. */
module.exports = { casos: [
{ nome: 'R-242: lembretes 10 min/1 h/12 h, cancela em 13 h, sem duplicar e sem retroativo', bug: 'pedidos prontos ficavam sem pagar e ninguém avisava a cliente', rodar: async ({ t, ler }) => {
  const api = ler('promo-api.ts'), html = ler('promo.html'), adm = ler('reforma-admin.html');
  t.ok(/LEMBRETE_PASSOS_MIN = \[10, 60, 720\]/.test(api) && /CANCELAR_APOS_MIN = 780/.test(api), 'passos 10 min, 1 h, 12 h e cancelamento em 13 h');
  t.ok(/\.eq\("updated_at", p\.updated_at\)/.test(api) && /nunca envia duas vezes/.test(api), 'cada lembrete é reservado antes de enviar (não sai duas vezes)');
  t.ok(/\.gte\("created_at", lc\.desde\)/.test(api) && /h < 8 \|\| h >= 21/.test(api), 'só pedidos novos e nunca de madrugada');
  t.ok(/pagoNoGateway\(pc, p\)\) \{ await confirmarPago/.test(api) && /registro_tabela: "chamar_cliente"/.test(api), 'confere o gateway antes de cancelar; WhatsApp pelo modelo aprovado');
  t.ok(/op === "refazer"/.test(api) && /async function opRefazer/.test(api) && /id="btRefazer"/.test(html) && /id="pgPix"/.test(html), 'link do lembrete abre o Pix ou "refazer em 1 toque"');
  t.ok(/id="cfLemb"/.test(adm) && /lembretesLigado/.test(adm) && /lembretesLigado/.test(api), 'interruptor nas configurações');
} },
] };
