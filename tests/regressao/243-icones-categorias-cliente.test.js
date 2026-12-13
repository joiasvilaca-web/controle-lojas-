module.exports = { casos: [
 { nome: 'R-332: cards Anéis/Brincos/Pingentes/Correntaria usam ícones desenhados (SVG)', bug: 'pedido do Felipe: ícone ilustrado no estilo dos ícones das redes', rodar: async ({ t, ler }) => {
   const css = ler('cli/cli.css');
   for (const n of ['aneis', 'brincos', 'pingentes', 'correntaria']) {
     t.ok(new RegExp('\\.f-' + n + '\\{background-image:url\\(/cli/' + n + '\\.svg\\)\\}').test(css), n + ' no CSS');
     const s = ler('cli/' + n + '.svg'); t.ok(/^<svg[^>]+viewBox="0 0 300 300"/.test(s) && /url\(#au\)/.test(s) && !/<script/i.test(s), n + '.svg válido e sem script');
   }
 } },
] };
