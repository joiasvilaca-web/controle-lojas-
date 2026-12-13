/* R-320 (13/12, Felipe): Experimentar da loja — usa a foto específica do Experimentar e a medida em cm da régua. */
module.exports = { casos: [
 { nome: 'R-320: loja → provador com a foto do Experimentar e a medida', bug: 'Experimentar ignora a foto específica ou a régua', rodar: async ({ t, ler }) => {
   const loja = ler('loja.html'), prov = ler('provador.html'), api = ler('provador-api.ts'), pub = ler('online-public.ts');
   t.ok(/Experimentar em mim/.test(loja) && /\/provador\?peca=/.test(loja) && /p\.tipoProvador && p\.disponivel/.test(loja), 'botão na peça da loja (só com tipo e estoque)');
   t.ok(/get\('peca'\)/.test(prov) && /p\.experimentar && p\.experimentar\.url/.test(prov) && /marcarTipo\(p\.tipoProvador\)/.test(prov), 'provador abre com a foto do Experimentar e o tipo certo');
   t.ok(/st\.medidaCm = Number\(p\.experimentar\.regua\.cm\)/.test(prov) && /medidaCm:st\.medidaCm/.test(prov), 'medida em cm vai para a prova');
   t.ok(/medidaCm > 0/.test(api) && /The real jewelry measures about/.test(api) && /medida < 100/.test(api), 'IA recebe o tamanho real (limitado e validado)');
   t.ok(/out\.tipoProvador = tp/.test(pub), 'a peça informa o tipo do provador pela categoria');
 } },
] };
