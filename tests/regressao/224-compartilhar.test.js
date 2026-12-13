/* R-306 (13/12, Felipe): compartilhar produto e promoção. */
module.exports = { casos: [ { nome: 'R-306: botões de compartilhar na loja, na peça, na promoção e na home', bug: 'cliente sem como divulgar a joia/promoção', rodar: async ({ t, ler }) => {
  const js = ler('cli/compartilhar.js');
  t.ok(/navigator\.share/.test(js) && /wa\.me\/\?text=/.test(js), 'menu do celular com plano B no WhatsApp');
  t.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(js), 'não envia nada sozinho');
  t.ok(/compartilhar\.js/.test(ler('loja.html')) && /Compartilhar\.redondo/.test(ler('loja.html')) && /Compartilhar\.texto/.test(ler('loja.html')), 'loja: cartão e página da peça');
  t.ok(/compartilhar\.js/.test(ler('promo.html')) && /Compartilhar\.texto/.test(ler('promo.html')), 'promoção');
  t.ok(/compartilhar\.js/.test(ler('home.html')) && /Compartilhar\.redondo/.test(ler('cli/home.js')), 'card da promoção na tela inicial');
} } ] };
