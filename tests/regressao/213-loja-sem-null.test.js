/* R-288 (12/12, Felipe): vitrine /loja não mostra o texto "null". */
module.exports = { casos: [ { nome: 'vitrine descarta a faixa nula (sem texto "null")', bug: 'replaceChildren(faixa(null),...) escrevia "null" na tela da loja', rodar: async ({ t, ler }) => {
  const s = ler('loja.html');
  t.ok(/app\.replaceChildren\.apply\(app, \[faixa\(r\.destaque\), chips, liga, grade\]\.filter\(Boolean\)\)/.test(s), 'faixa nula precisa ser filtrada');
  t.ok(!/app\.replaceChildren\(faixa\(r\.destaque\)/.test(s), 'chamada antiga sem filtro não pode voltar');
} } ] };
