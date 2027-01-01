/* R-422 (01/01/2027, Felipe): cartão LANÇAR VIA; Consultar vendas e Acompanhar pedidos só na lista, não na tela de lançar. */
const H = require('../lib/harness');
module.exports = { casos: [
  { nome: 'atalhos na lista e não na tela de lançar', bug: 'regra nova R-422', rodar: async ({ t, browser, ler }) => {
    const p = await H.abrir(browser, 'painel-ordens.html?modo=unica', { w: 420 }); await p.waitForTimeout(800);
    t.ok(await p.evaluate(() => document.querySelector('.page-title').textContent === 'Lançar via' && !document.getElementById('tuAtalhos')), 'tela de lançar sem os botões');
    const l = await p.evaluate(() => { Object.defineProperty(window, 'parent', { value: { postMessage: m => { window.__m = m; } }, configurable: true }); const m = document.querySelector('.page-title').closest('main, #main') || document.body; renderPainel(m);
      const b = [...document.querySelectorAll('#tuAtalhos button')]; b[0] && b[0].click(); return { b: b.map(x => x.textContent).join(), m: window.__m && window.__m.alvo, n: document.querySelectorAll('#tuAtalhos').length }; });
    t.ok(l.b === 'Consultar vendas,Acompanhar pedidos' && l.m === 'pdv' && l.n === 1, 'na lista, e abrem: ' + JSON.stringify(l));
    t.ok(/titulo:'LANÇAR VIA'/.test(ler('index.html')) && !/NOVA VENDA',/.test(ler('index.html')), 'nome do cartão'); await p.context().close();
  } },
] };
