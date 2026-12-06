/* 06/12 (Felipe, REGRAS.md R-169): Enviar para fábrica e Receber da fábrica — sem "Marcar todos"; marca-se uma a uma ou com o leitor de código; só depois ENVIAR/RECEBER. */
const prep = async (p, de, para) => p.evaluate(({ de, para }) => {
  orders.slice(0, 3).forEach(o => { o.status = de; o.lojaId = 'loja_mc'; });
  orders.slice(3).forEach(o => { o.status = 'entregue'; });
  renderView();
  return orders.slice(0, 3).map(o => o.codigoVia);
}, { de, para });
module.exports = { casos: [
  { nome: 'Enviar para fábrica: nada vem marcado, sem "Marcar todos"; o leitor marca; só as marcadas mudam', bug: 'vendedora enviava tudo de uma vez sem conferir', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const cods = await prep(p, 'aguardando'); await p.waitForTimeout(400);
    await p.locator('#btnEnviarFabrica').click(); await p.waitForTimeout(400);
    t.igual(await p.locator('#efTodos').count(), 0, 'sem "Marcar todos"');
    t.igual(await p.locator('.efItem').count(), 3, 'lista as 3 vias aprovadas');
    t.igual(await p.locator('.efItem:checked').count(), 0, 'nenhuma vem marcada');
    t.igual(await p.locator('#efEnviar:disabled').count(), 1, 'ENVIAR travado enquanto nada está marcado');
    t.igual(await p.locator('#efLeitor:visible').count(), 1, 'campo do leitor à vista');
    await p.locator('#efLeitor').fill(cods[0]); await p.locator('#efLeitor').press('Enter'); await p.waitForTimeout(200);
    t.igual(await p.locator('.efItem:checked').count(), 1, 'ler o código marca a via');
    await p.locator('#efLeitor').fill('XXX999'); await p.locator('#efLeitor').press('Enter'); await p.waitForTimeout(200);
    t.igual(await p.locator('.efItem:checked').count(), 1, 'código que não está na lista não marca nada');
    await p.locator('.efItem').nth(2).check(); await p.waitForTimeout(100);
    t.igual(await p.locator('#efQtd').innerText(), '2', 'contador mostra 2 de 3');
    await p.locator('#efEnviar').click(); await p.waitForTimeout(800);
    const st = await p.evaluate(() => orders.slice(0, 3).map(o => o.status));
    t.igual(JSON.stringify(st), JSON.stringify(['enviado_fabrica', 'aguardando', 'enviado_fabrica']), 'só as marcadas foram enviadas');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Receber da fábrica: sem "Marcar todas"; leitor marca via por via; só as marcadas voltam', bug: 'receber da fábrica sem conferir a caixa', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const cods = await prep(p, 'oficina_pronto'); await p.waitForTimeout(400);
    await p.locator('#btnReceberFabrica').click(); await p.waitForTimeout(400);
    t.igual(await p.locator('#rfTodos').count(), 0, 'sem "Marcar todas"');
    t.igual(await p.locator('.rfItem:checked').count(), 0, 'nenhuma vem marcada');
    t.igual(await p.locator('#rfReceber:disabled').count(), 1, 'RECEBER travado enquanto nada está marcado');
    await p.locator('#rfLeitor').fill(cods[1]); await p.locator('#rfLeitor').press('Enter'); await p.waitForTimeout(200);
    t.igual(await p.locator('.rfItem:checked').count(), 1, 'ler o código marca a via');
    await p.locator('#rfReceber').click(); await p.waitForTimeout(800);
    const st = await p.evaluate(() => orders.slice(0, 3).map(o => o.status));
    t.igual(JSON.stringify(st), JSON.stringify(['oficina_pronto', 'pronto', 'oficina_pronto']), 'só a lida virou PRONTO');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
] };
