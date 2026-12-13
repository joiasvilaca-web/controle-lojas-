/* R-326/R-327 (13/12, Felipe): acabamento editorial (só cor e luz), pergunta de iluminação, produtos do app em On Line › Produtos. */
module.exports = { casos: [
 { nome: 'R-326: acabamento muda cor/luz sem tocar no fundo e sem sair da faixa', bug: 'ouro desbotado, fundo alterado ou cor estourada', rodar: async ({ t }) => {
   const F = require('../../foto-editorial.js'); const px = (r, g, b, a = 255) => ({ data: new Uint8ClampedArray([r, g, b, a]) });
   const h = (i) => F._rgb2hsv(i.data[0], i.data[1], i.data[2]);
   const ouro = px(190, 160, 90); F.realcar(ouro); t.ok(Math.abs(h(ouro)[0] - 43) < Math.abs(F._rgb2hsv(190, 160, 90)[0] - 43) + 1e-6, 'ouro caminha para o tom 43');
   const fundo = px(255, 255, 255); F.realcar(fundo); t.ok(fundo.data[0] === 255 && fundo.data[1] === 255 && fundo.data[2] === 255, 'fundo branco intocado');
   const branca = px(235, 238, 240); F.realcar(branca); t.ok(branca.data[0] > 235, 'pedra branca fica mais branca');
   const rubi = px(170, 30, 50); F.realcar(rubi); t.ok(h(rubi)[1] >= F._rgb2hsv(170, 30, 50)[1] - 1e-6, 'pedra colorida mais viva');
   const transp = px(100, 100, 100, 0); F.realcar(transp); t.ok(transp.data[0] === 100, 'transparente intocado');
   const l = { data: new Uint8ClampedArray([20, 20, 20, 255, 60, 60, 60, 255, 100, 100, 100, 255, 140, 140, 140, 255]) }; F.luz(l); t.ok(l.data[12] > 140 && l.data[0] <= 20, 'luz estica os níveis');
 } },
 { nome: 'R-326: editor pergunta da iluminação e servidor usa luz que preserva o tom', bug: 'foto sem tratamento sem pergunta; IA mudando a cor do ouro', rodar: async ({ t, ler }) => {
   t.ok(/ao menos tratar a iluminação/.test(ler('produtos-app.html')) && /ao menos tratar a iluminação/.test(ler('site.html')), 'pergunta no app e no site');
   t.ok(/ai\.preserve-hue-and-saturation/.test(ler('app-produtos-api.ts')) && /ai\.preserve-hue-and-saturation/.test(ler('site-admin.ts')), 'luz preserva tom e saturação');
   t.ok(/op === "luzFoto"/.test(ler('site-admin.ts')) && /op === "tratadaSet"/.test(ler('site-admin.ts')), 'ops de luz e acabamento no site');
 } },
 { nome: 'R-327: Produtos do app (Venda e Promoção) em abas dentro de On Line › Produtos', bug: 'produto do app só editável no cadastro', rodar: async ({ t, ler }) => {
   const s = ler('site.html'); t.ok(/data-sub="venda"/.test(s) && /data-sub="promocao"/.test(s) && /Venda no app/.test(s), 'abas Venda e Promoção');
   t.ok(/data-asv=/.test(s) && /data-atg=/.test(s) && /data-amv=/.test(s), 'editar valor/nome, ligar-desligar e mover');
   t.ok(/op === "appLista" \|\| op === "appSalvar"/.test(ler('site-admin.ts')), 'ops no servidor (diretoria/gerência)');
 } },
] };
