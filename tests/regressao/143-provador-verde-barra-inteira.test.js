/* R-205: no provador, tocar/selecionar enche a barra inteira de verde forte (não só o contorno). */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const h = fs.readFileSync(path.join(RAIZ, 'provador.html'), 'utf8');
module.exports = { casos: [
  { nome: 'botões .bt, tipos e chips enchem de verde ao tocar/selecionar', bug: '09/12: só o contorno ficava verde', rodar: async ({ t }) => {
    t.ok(/\.bt:hover:not\(:disabled\),\.bt:active:not\(:disabled\),\.bt\[aria-pressed=true\][^{]*\{background:var\(--esmeralda\)/.test(h), '.bt');
    t.ok(/\.tipos button:hover,\.tipos button:active,\.tipos button\[aria-pressed=true\]\{background:var\(--esmeralda\)/.test(h), 'tipos');
    t.ok(/\.chips \.bt\[aria-pressed=true\]\{[^}]*background:var\(--esmeralda\)/.test(h), 'chips');
    t.ok(!/\.tipos button\[aria-pressed=true\]\{background:var\(--vinho\)/.test(h), 'tipo selecionado não é mais vinho');
  } },
] };
