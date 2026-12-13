/* R-293 (12/12, Felipe): tela inicial do cliente, uma tela e duas caras. */
module.exports = { casos: [ { nome: 'R-293: home.html + css responsivo + estatística home-*', bug: 'tela do cliente sem layout próprio por tamanho', rodar: async ({ t, ler }) => {
  const h = ler('home.html'), c = ler('cli/cli.css'), j = ler('cli/home.js'), a = ler('cartao-publico.ts');
  t.ok(/id="raiz"/.test(h) && /cli\/cli\.css/.test(h) && /cli\/home\.js/.test(h), 'shell carrega css e js');
  t.ok(/max-width:768px/.test(c) && /min-width:769px/.test(c) && /min-width:1024px/.test(c), 'três faixas: app, tablet, site');
  t.ok(/100dvh/.test(c), 'app ocupa uma tela');
  t.ok(/#0B6B4F/i.test(c), 'toque em esmeralda');
  t.ok(/home-/.test(j) && /\^home-/.test(a), 'toques contam como home-*');
} } ] };
