module.exports = { casos: [
 { nome: 'R-328: tirar do ar / arquivar produtos do app só afeta o on line, nunca o PDV', bug: 'não havia como parar a venda on line sem mexer no balcão', rodar: async ({ t, ler }) => {
   const op = ler('online-public.ts'), ck = ler('online-checkout.ts'), ad = ler('site-admin.ts'), h = ler('site.html'), pp = ler('promo-produto.js');
   t.ok(/a\.noAr \|\| a\.arquivado/.test(op), 'appValido ignora fora do ar/arquivado');
   t.ok(/appDisp\.noAr \|\| p\.appDisp\.arquivado\)\) return false/.test(op), 'vitrine esconde mesmo se publicada no site');
   t.ok(/r\.appDisp\.noAr \|\| r\.appDisp\.arquivado/.test(ck) && /"appDisp"\]/.test(ck), 'checkout recusa a peça');
   t.ok(/body\.noAr/.test(ad) && /body\.arquivado/.test(ad), 'servidor grava noAr/arquivado');
   t.ok(/data-anoar=/.test(h) && /data-aarq=/.test(h) && /data-sub="arq"/.test(h), 'botões e aba Arquivados');
   t.ok(!/noAr|arquivado/.test(pp), 'regra do PDV (promo-produto.js) não foi tocada');
 } },
] };
