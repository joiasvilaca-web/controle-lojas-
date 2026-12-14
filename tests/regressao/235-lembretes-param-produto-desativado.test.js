/* R-323 (13/12, Felipe): lembretes de pagamento da promoção param quando o produto/promoção é desativado, e os da promoção antiga foram cancelados. */
module.exports = { casos: [
 { nome: 'R-323: lembrete não sai com promoção desativada e parados nunca voltam', bug: 'cliente recebe cobrança de promoção encerrada', rodar: async ({ t, ler }) => {
   const s = ler('promo-api.ts');
   t.ok(/\(pg\.lembretes \|\| \{\}\)\.parados\) continue/.test(s), 'pedido com lembretes parados é pulado');
   t.ok(/if \(!promo \|\| it\.promoId !== promo\.id\) \{ await admin\.from\("site_pedidos"\)\.update\(\{ pagamento: \{ \.\.\.pg, lembretes: \{ \.\.\.lem, parados:/.test(s), 'promoção desativada/encerrada/trocada marca parados e não envia');
 } },
] };
