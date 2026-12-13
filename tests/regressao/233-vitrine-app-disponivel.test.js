/* R-319 (13/12, Felipe): a vitrine do app (loja on line) lê "Disponível no app" (R-316): valor/nome próprios, promoção, fotos tratadas, some sem estoque. */
module.exports = { casos: [
 { nome: 'R-319: vitrine usa appDisp (valor, nome, promoção, fotos do app, sem estoque volta)', bug: 'vitrine ignora o Disponível no app', rodar: async ({ t, ler }) => {
   const s = ler('online-public.ts');
   t.ok(/appDisp->>ativo\.eq\.true/.test(s) && /"appDisp"\]/.test(s), 'busca também os produtos marcados no app');
   t.ok(/function appValido/.test(s) && /> 0\) \? a : null|\) > 0 \? a : null/.test(s), 'só vale com valor e estoque');
   t.ok(/if \(appValido\(p\) && p\.vendavel !== false\) return true/.test(s), 'aparece mesmo sem publicar no site');
   t.ok(/ap \? num\(ap\.valor\)/.test(s) && /!ap && pr && !pr\.encerrada/.test(s), 'valor do app vence o preço e a promoção por data');
   t.ok(/seloTexto = "Promoção"/.test(s) && /precoDeB: any = ap/.test(s), 'em promoção mostra o preço cheio riscado');
   t.ok(/app_produtos/.test(s) && /fotosApp/.test(s) && /out\.experimentar/.test(s), 'fotos tratadas e foto do Experimentar com régua');
   t.ok(/parcela\(preco, ctx\.parcMin\)/.test(s) && /total = preco \* 1\.2/.test(s), 'cartão = à vista +20% em até 12x (R-214)');
 } },
] };
