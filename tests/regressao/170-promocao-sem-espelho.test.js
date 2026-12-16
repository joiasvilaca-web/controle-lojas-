/* R-232 (10/12, Felipe): Experimentar da Promoção só com foto (sem espelho ao vivo). */
module.exports = { casos: [
{ nome: 'R-232: vindo da Promoção não mostra o espelho ao vivo', bug: 'espelho na promoção', rodar: async ({ t, ler }) => {
  const p = ler('provador.html');
  // 16/12 (Felipe, R-364): espelho ao vivo retirado de todo o Experimentar; na promoção também some o envio de foto/link da joia e o botão leva à compra da promoção
  t.ok(!/id="btVivo"/.test(p) && !/vivoOk/.test(p), 'espelho escondido com st.promo');
  t.ok(/st\.promo = d\.promo\.id; \$\('joiaEntrada'\)\.style\.display = 'none'/.test(p) && /Comprar na promoção/.test(p), 'promoção: sem envio de foto da joia e botão de compra da promoção');
} },
] };
