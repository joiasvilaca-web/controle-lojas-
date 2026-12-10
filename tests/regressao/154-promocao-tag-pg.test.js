/* R-216 (10/12, Felipe): venda da Promoção ganha histórico e selo PG quando a adquirente confirma o pagamento. */
module.exports = { casos: [
  { nome: 'R-216: confirmarPago grava pgConfirmado e a linha PG no histórico da venda', bug: 'a via não mostrava que a adquirente autorizou o pagamento', rodar: async ({ t, ler }) => {
    const f = ler('promo-api.ts');
    t.ok(/pgConfirmado: \{ em: new Date\(\)\.toISOString\(\), adquirente/.test(f) && /PG — Pagamento confirmado e autorizado pela adquirente/.test(f), 'venda guarda pgConfirmado e histórico PG');
  } },
  { nome: 'R-216: vendas.html mostra o selo PG', bug: 'sem selo na lista/na via', rodar: async ({ t, ler }) => {
    const v = ler('vendas.html');
    t.ok(/function pgTag\(v\)/.test(v) && /pgConfirmado/.test(v) && /\$\{pgTag\(v\)\}/.test(v), 'pgTag usado na lista de vendas');
    t.ok(/pgTag\(v\)\.trim\(\)/.test(v) && /pgTag\(r\.reg\)/.test(v), 'selo também no detalhe da venda e na busca/cancelamento');
  } },
] };
