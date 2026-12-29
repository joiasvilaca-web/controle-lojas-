/* R-405 (29/12, Felipe): alerta de FRAUDE ao escolher o cliente na Venda, no Pedido e no Orçamento. */
const H = require('../lib/harness.js');
const ruim = { id: 'c1', nome: 'FULANO RUIM', telefone: '(32) 99999-1111', tags: ['tag_fraude'], fraudeInfos: [{ em: '2026-12-10T15:00:00Z', por: 'ANA', texto: 'Cartão <b>contestado</b>' }] };
const bom = { id: 'c2', nome: 'FULANO RUIM', telefone: '(32) 98888-2222', tags: [] };
const TELAS = ['vendas.html', 'painel-ordens.html', 'orcamentos.html'];
const montar = async (p, inicial, lista) => { await p.evaluate(([ini, lista]) => {
  const _g = gatewayCall; gatewayCall = async b => b.op === 'searchClients' ? { ok: true, data: JSON.parse(JSON.stringify(lista)).filter(c => c.nome.includes(b.params.termo) || c.telefone.includes(b.params.termo)) } : _g(b);
  if (window.CrmCliente) CrmCliente.aoEscolher = () => {};
  const w = document.createElement('div'); w.id = 'tw'; w.style.cssText = 'position:relative;z-index:5;padding:8px;background:#fff'; document.body.prepend(w); montarClienteAutocomplete(w, () => {}, ini || undefined);
}, [inicial || null, lista || [ruim, bom]]); await p.waitForTimeout(250); };
const buscar = async (p, i) => { await p.fill('#tw .cli-ac-input', 'FULANO'); const it = p.locator('#tw .cli-ac-item, #tw .cli-result-card'); await it.first().waitFor({ timeout: 4000 }); const chips = await it.locator('.fr-chip').count(); await it.nth(i).dispatchEvent('mousedown'); await p.waitForTimeout(250); return chips; };
const caso = arq => ({ nome: 'R-405 ' + arq + ': avisa ao escolher, faixa fica, só avisa uma vez por escolha', bug: 'a vendedora só via a tag se abrisse o cadastro', rodar: async ({ t, browser }) => {
  for (const w of [1300, 360]) {
    const p = await H.abrir(browser, arq, { w }); await montar(p);
    t.igual(await buscar(p, 0), 1, 'etiqueta só no cliente com a tag');
    t.ok(await p.isVisible('#frJanela'), 'janela aparece'); t.ok(/10\/12\/2026 · ANA[\s\S]*Cartão <b>contestado<\/b>/.test(await p.innerText('#frJanela')), 'mostra as informações em texto puro');
    const cx = await p.locator('.fr-caixa').boundingBox(); t.ok(cx.x >= 0 && cx.x + cx.width <= w, 'cabe na tela');
    if (process.env.FOTO) await p.screenshot({ path: process.env.FOTO + arq + w + '.png' });
    await p.click('#frJanela button'); t.ok(!(await p.isVisible('#frJanela')) && await p.locator('#tw .fr-faixa').count() === 1, 'fecha e a faixa fica');
    if (w === 1300) {
      await p.locator('#tw .cli-ac-clear').click(); await buscar(p, 1); t.ok(!(await p.locator('#frJanela').count()) && !(await p.locator('.fr-faixa').count()), 'cliente sem a tag: nada, mesmo com nome igual');
      await p.locator('#tw .cli-ac-clear').click(); await buscar(p, 0); t.ok(await p.isVisible('#frJanela'), 'escolheu de novo: avisa de novo');
    }
    t.igual(p.errosJs.length, 0, p.errosJs.join('|')); await p.context().close();
  }
  const p = await H.abrir(browser, arq);
  await montar(p, { nome: 'OUTRO NOME', telefone: '32999991111' }); t.ok(await p.isVisible('#frJanela'), 'veio de orçamento: acha pelo celular');
  await p.click('#frJanela button'); await p.evaluate(() => document.getElementById('tw').remove());
  await montar(p, { nome: 'FULANO RUIM', telefone: '32977773333' }); t.igual(await p.locator('#frJanela').count(), 0, 'mesmo nome e outro celular: não acusa');
  await p.evaluate(() => document.getElementById('tw').remove());
  await montar(p, { nome: 'OUTRO NOME', telefone: '(32) 99999-1111' }, [{ ...ruim, telefone: '32999991111' }]); t.ok(await p.isVisible('#frJanela'), 'cadastro com celular só em números também é achado');
  await p.context().close();
} });
module.exports = { casos: TELAS.map(caso) };
