module.exports = { casos: [
 { nome: 'R-341: card da promoção na home só com a promoção no ar', bug: 'Banner da promoção continuava na tela inicial com a promoção desligada (chave home.promo.ligada não olhava a chave geral).', rodar: async ({ t }) => {
   const fs = require('fs'), path = require('path'); const s = fs.readFileSync(path.join(__dirname, '..', '..', 'online-public.ts'), 'utf8');
   t.ok(/\.eq\("id", "promocao"\)/.test(s) && /from\("promocoes"\)\.select\("inicio,fim"\)\.eq\("ativa", true\)/.test(s), 'consulta a chave geral e a promoção ativa');
   t.ok(/ligada: c\.promo\?\.ligada === true && promoNoAr/.test(s), 'card da home só liga com promoNoAr');
   t.ok(/\?\.payload\?\.ligada !== false/.test(s), 'chave geral desligada derruba o card');
 } },
] };
