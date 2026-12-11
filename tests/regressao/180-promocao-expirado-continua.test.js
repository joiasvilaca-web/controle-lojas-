/* R-244 (11/12, Felipe): pedido expirado continua no mesmo número; só perde a reserva. */
module.exports = { casos: [
{ nome: 'R-244: retomar o pedido expirado sem criar outro', bug: 'refazer criava pedido novo e gastava número', rodar: async ({ t, ler }) => {
  const api = ler('promo-api.ts'), html = ler('promo.html');
  const f = api.slice(api.indexOf('async function opRefazer'), api.indexOf('// ---------- público ----------'));
  t.ok(!/rpc\("promo_reservar"/.test(f), 'não chama promo_reservar (não cria pedido novo)');
  t.ok(/\.eq\("status", "expirado"\)\.select\("id"\)/.test(f) && /status: "reservado"/.test(f) && /return \{ ok: true, token: p\.token, numero: p\.numero/.test(f), 'reabre o MESMO pedido (mesmo token e número), uma vez só');
  t.ok(/s\.restam < qtd/.test(f) && /porLoja\[p\.loja_id\]/.test(f) && /limCpf/.test(f), 'confere peça na promoção, na loja e limite por CPF');
  t.ok(/pagoNoGateway\(pc, p\)/.test(f) && /Retomada desfeita/.test(f) && /usados > num\(promo\.quantidade_total\)/.test(f), 'confere gateway antes e a disputa da última peça depois');
  t.ok(/idade >= CANCELAR_APOS_MIN && !vivo/.test(api), 'retomado com reserva valendo não é cancelado às 13 h');
  t.ok(/Continuar meu pedido/.test(html) && !/Refazer em 1 toque/.test(html), 'botão da página: Continuar meu pedido');
} },
] };
