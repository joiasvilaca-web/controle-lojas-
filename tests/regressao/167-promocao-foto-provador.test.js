/* R-229 (10/12, Felipe): foto da promoção marcada para o Experimentar (só a peça). */
module.exports = { casos: [
{ nome: 'R-229: foto "Usar no provador" tem prioridade no /provador?promo=', bug: 'espelho ao vivo recebia a arte de divulgação', rodar: async ({ t, ler }) => {
  const p = ler('provador.html'), a = ler('reforma-admin.html'), h = ler('promo.html');
  t.ok(/m\.tipo === 'provador'/.test(p) && /\|\| fs\[0\]/.test(p), 'provador prefere a foto marcada e cai na primeira');
  t.ok(/pmArqProv/.test(a) && /tipo:'provador'/.test(a) && /Foto para o Experimentar/.test(a), 'painel: envio separado da foto do Experimentar');
  t.ok(/x\.tipo !== 'provador'/.test(h), 'foto do Experimentar não aparece na página da promoção');
} },
] };
