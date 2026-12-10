/* R-219 (10/12, Felipe/Muse): modal no lugar do prompt() e nº da nota único. */
module.exports = { casos: [
{ nome: 'R-219: nº da nota usa modal do app, não prompt()', bug: 'automação não digitava no prompt nativo', rodar: async ({ t, ler }) => {
  const h = ler('reforma-admin.html');
  t.ok(/function pmModalNota\(/.test(h) && /id="pmNotaNum"/.test(h) && /\^\\d\+\$/.test(h), 'modal com input e validação numérica');
  t.ok(!/prompt\('Número da nota fiscal/.test(h), 'sem prompt() da nota');
  t.ok((h.match(/pmModalNota\(/g) || []).length >= 3, 'usado nos dois botões');
} },
{ nome: 'R-219: nota única entre SITE > Pedidos e Promoção', bug: 'dois registros separados do nº da nota', rodar: async ({ t, ler }) => {
  const f = ler('promo-api.ts');
  t.ok(/const notaDe = /.test(f) && /numeroNota: nota, notaFiscal: nota/.test(f) && /numeroNota: n, notaFiscal: n/.test(f), 'lê e grava os dois campos');
} },
] };
