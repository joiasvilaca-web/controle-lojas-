/* 02/01/2027 (Felipe, REGRAS.md R-430): Lote 6 da auditoria — funções públicas de compra e conta da cliente. */
module.exports = { casos: [
  { nome: 'CPF sozinho não revela nem fecha pedido; teto por aparelho; teto de códigos por e-mail', bug: 'CPF de outra pessoa cancelava pedido em aberto e mostrava que ela comprou; reservas e pedidos sem teto por aparelho', rodar: async ({ t, ler }) => {
    const oc = ler('online-checkout.ts'), pa = ler('promo-api.ts'), sp = ler('site-public.ts'), ct = ler('online-conta.ts');
    for (const [nome, s, chave] of [['Loja On Line', oc, 'reserva-online'], ['Promoção', pa, 'reserva-promo']]) {
      t.ok(/token: meu \? p\.token : null, meu \}/.test(s), nome + ': cada pedido achado diz se o contato é o mesmo');
      t.ok(/rep\.pagos = rep\.pagos\.filter\(\(x: any\) => x\.meu\); rep\.abertos = rep\.abertos\.filter\(\(x: any\) => x\.meu\);/.test(s), nome + ': só entra pedido de mesmo e-mail ou celular');
      t.ok(s.indexOf('muitosDoAparelho("' + chave + '", 20)') > 0 && s.indexOf('muitosDoAparelho("' + chave + '", 20)') < s.indexOf('_reservar", {'), nome + ': teto por aparelho antes de reservar');
      t.ok(/async function muitosDoAparelho[^\n]*catch \(_e\) \{ return false; \}/.test(s), nome + ': falha do contador nunca barra a venda');
    }
    t.ok(/!orc && !daFila && await muitosDoAparelho/.test(oc), 'orçamento e fila (links da loja) ficam fora do teto');
    t.ok(sp.indexOf('"pedido-site:" + ipS') > 0 && sp.indexOf('"pedido-site:" + ipS') < sp.indexOf('from("site_pedidos").insert(linhas)'), 'site antigo: teto antes de criar o pedido');
    t.igual((ct.match(/c\.tipo === "email" && await emailsNoTeto\(\)/g) || []).length, 2, 'teto diário de códigos por e-mail nos dois envios');
    t.ok(/const EMAIL_DIA = 200;/.test(ct), 'teto de 200 por dia');
  } },
] };
