/* R-232 (10/12, Felipe): Experimentar da Promoção só com foto (sem espelho ao vivo). */
module.exports = { casos: [
{ nome: 'R-232: vindo da Promoção não mostra o espelho ao vivo', bug: 'espelho na promoção', rodar: async ({ t, ler }) => {
  const p = ler('provador.html');
  t.ok(/function vivoOk\(\)\{ return !!\(!st\.promo &&/.test(p) && /st\.promo = d\.promo\.id; if \(window\.vivoBotao\) vivoBotao\(\);/.test(p), 'espelho escondido com st.promo');
} },
] };
