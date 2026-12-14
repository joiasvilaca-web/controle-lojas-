module.exports = { casos: [
 { nome: 'R-330: peça só do app é comprável no checkout com valor/nome do app e só do Ecommerce', bug: 'vitrine mostrava, checkout recusava e usava preço do site', rodar: async ({ t, ler }) => {
   const ck = ler('online-checkout.ts');
   t.ok(/function appValidoCk/.test(ck) && /s\.publicado === true \|\| ciLive \|\| apk/.test(ck), 'aceita peça do app');
   t.ok(/let base = apk \? num\(apk\.valor\)/.test(ck) && /\(apk && apk\.nome\)/.test(ck), 'valor e nome do app');
   t.ok(/apk \? habil\.filter\(\(x: string\) => x === LOJA_EC\)/.test(ck), 'só estoque do Ecommerce');
   t.ok(/S\.remover\(l\.produtoId, l\.variacao \|\| ''\)/.test(ler('loja-sacola.js')), 'tirar da sacola só a linha certa');
   t.ok(/if\(!APPL\.add\) return;/.test(ler('site.html')), 'busca não quebra depois de fechar');
   t.ok(/if \(chk\.error\) return out;/.test(ler('promo-api.ts')), 'erro passageiro não para lembretes para sempre');
 } },
] };
