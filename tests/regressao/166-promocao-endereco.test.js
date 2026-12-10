/* R-228 (10/12, Felipe): endereço da Promoção = /promocao (o antigo /promo segue valendo). */
module.exports = { casos: [
{ nome: 'R-228: /promocao é o endereço e /promo continua', bug: 'endereço curto /promo', rodar: async ({ t, ler }) => {
  const v = ler('vercel.json'), l = ler('links.html'), p = ler('provador.html'), h = ler('promo.html'), a = ler('reforma-admin.html');
  const iPc = v.indexOf('"/promocao"'), iNome = v.indexOf('/:nome(');
  t.ok(iPc > 0 && iPc < iNome && /"source": "\/promo", "destination": "\/promo.html"/.test(v), '/promocao antes do /:nome e /promo mantido');
  t.ok(/a\.href = '\/promocao'/.test(l) && /'\/promocao'/.test(p) && /\/promocao\?pedido=/.test(h) && /\/promocao\?pedido=/.test(a), 'links usam /promocao');
} },
] };
