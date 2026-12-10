/* R-229 (10/12, Felipe): foto da promoção marcada para o Experimentar (só a peça). */
module.exports = { casos: [
{ nome: 'R-229: foto "Usar no provador" tem prioridade no /provador?promo=', bug: 'espelho ao vivo recebia a arte de divulgação', rodar: async ({ t, ler }) => {
  const p = ler('provador.html'), a = ler('reforma-admin.html');
  t.ok(/m\.provador === true/.test(p) && /\|\| fs\[0\]/.test(p), 'provador prefere a foto marcada e cai na primeira');
  t.ok(/data-pmprov/.test(a) && /Usar no provador/.test(a) && /\.provador = true/.test(a), 'painel: marcar a foto do provador');
} },
] };
