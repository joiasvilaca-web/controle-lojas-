/* R-204: em /cliente, ao tocar/abrir um botão a barra INTEIRA fica verde forte (não só o contorno), inclusive sub-botões. */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const css = fs.readFileSync(path.join(RAIZ, 'links.html'), 'utf8');
module.exports = { casos: [
  { nome: 'botão .btn enche de verde ao tocar e ao abrir (fundo, não só borda)', bug: '09/12: só o contorno ficava verde ao clicar', rodar: async ({ t }) => {
    const m = css.match(/\.btn:hover,\.btn:active,\.btn\[aria-expanded="true"\]\{([^}]*)\}/);
    t.ok(m, 'regra de toque/aberto do .btn existe');
    t.ok(/background:var\(--esmeralda\)/.test(m[1]), 'fundo verde');
    t.ok(/color:#fff/.test(m[1]), 'texto branco');
  } },
  { nome: 'sub-botões (.mini e .btn.vinho) também enchem de verde ao tocar e ao abrir', rodar: async ({ t }) => {
    t.ok(/\.mini:hover,\.mini:active,\.mini\[aria-expanded="true"\]\{background:var\(--esmeralda\)/.test(css), '.mini');
    t.ok(/\.btn\.vinho:hover,\.btn\.vinho:active,\.btn\.vinho\[aria-expanded="true"\]\{background:var\(--esmeralda\)/.test(css), '.btn.vinho');
    t.ok(/\.mini\.ouro:hover,\.mini\.ouro:active\{background:var\(--esmeralda\)/.test(css), '.mini.ouro');
  } },
] };
