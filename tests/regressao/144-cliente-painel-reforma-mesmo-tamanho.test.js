/* R-206: no painel da Reforma Joias em /cliente, a última frase tem o mesmo tamanho dos outros parágrafos. */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const h = fs.readFileSync(path.join(RAIZ, 'links.html'), 'utf8');
module.exports = { casos: [
  { nome: 'frase "pertence ao Grupo Vilaça Joias" sem classe menor (obs)', bug: '09/12: última frase do painel saía em letra menor', rodar: async ({ t }) => {
    const m = h.match(/<p([^>]*)>A Reforma Joias pertence ao Grupo/);
    t.ok(m, 'frase existe');
    t.ok(!/obs/.test(m[1]), 'sem classe obs (14px)');
  } },
] };
