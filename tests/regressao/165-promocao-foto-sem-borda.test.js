/* R-227 (10/12, Felipe): foto da promoção sem faixa branca nas laterais, sem alterar o arquivo da foto. */
module.exports = { casos: [
{ nome: 'R-227: moldura da foto segue a proporção da própria foto', bug: 'foto quadrada com faixas brancas nas laterais', rodar: async ({ t, ler }) => {
  const h = ler('promo.html');
  t.ok(/\.midias img,\.midias video\{[^}]*object-fit:cover/.test(h) && !/\.midias img,\.midias video\{[^}]*object-fit:contain/.test(h), 'imagem preenche a moldura (cover)');
  t.ok(/window\.ajustaFoto = function/.test(h) && /onload="ajustaFoto\(this\)"/.test(h) && /style\.aspectRatio = i\.naturalWidth \+ ' \/ ' \+ i\.naturalHeight/.test(h), 'moldura na proporção exata da primeira foto (R-233)');
  t.ok(/\.midias\.ajustada img:first-child\{object-fit:contain\}/.test(h), 'primeira foto inteira, sem cortar a logo');
} },
] };
