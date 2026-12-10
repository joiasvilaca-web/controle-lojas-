/* 07/12 (Felipe, REGRAS.md R-190): a Fábrica tem 3 botões (RECEBER DAS LOJAS, ENVIAR PARA A LOJA, PENDÊNCIA); bipou a via, o status muda na hora. */
const prep = async (p, status) => p.evaluate((status) => {
  orders.forEach(o => { o.status = 'entregue'; });
  orders.slice(0, 3).forEach(o => { o.status = status; o.lojaId = 'loja_mc'; o.pesoObrigatorio = false; });
  currentUser.nivel = 'oficina'; window.alert = () => {};
  renderView();
  return orders.slice(0, 3).map(o => o.codigoVia);
}, status);
module.exports = { casos: [
  { nome: 'Fábrica vê os 3 botões; a loja continua com os dela', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    await prep(p, 'enviado_fabrica'); await p.waitForTimeout(400);
    t.igual(await p.locator('#btnFabReceber').count(), 1, 'RECEBER DAS LOJAS');
    t.igual(await p.locator('#btnFabEnviar').count(), 1, 'ENVIAR PARA A LOJA');
    t.igual(await p.locator('#btnFabPendencia').count(), 1, 'PENDÊNCIA');
    t.igual(await p.locator('#btnEnviarFabrica').count(), 0, 'Fábrica não vê Enviar para fábrica (é da loja)');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Receber das lojas: lista ENVIADO P/ FÁBRICA; bipou, vira EM PRODUÇÃO na hora', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const cods = await prep(p, 'enviado_fabrica'); await p.waitForTimeout(400);
    await p.locator('#btnFabReceber').click(); await p.waitForTimeout(400);
    t.igual(await p.locator('.fbLinha').count(), 3, 'lista as 3 vias esperadas');
    await p.locator('#fbLeitor').fill(cods[1]); await p.locator('#fbLeitor').press('Enter'); await p.waitForTimeout(700);
    const st = await p.evaluate(() => orders.slice(0, 3).map(o => o.status));
    t.igual(JSON.stringify(st), JSON.stringify(['enviado_fabrica', 'em_producao', 'enviado_fabrica']), 'só a bipada virou EM PRODUÇÃO');
    await p.locator('#fbLeitor').fill('XXX999'); await p.locator('#fbLeitor').press('Enter'); await p.waitForTimeout(300);
    t.igual(await p.evaluate(() => orders.slice(0, 3).filter(o => o.status === 'em_producao').length), 1, 'código inexistente não muda nada');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Enviar para a loja: lista EM PRODUÇÃO; bipou, vira LIBERADO FÁBRICA; via nova pede o peso de saída', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const cods = await prep(p, 'em_producao'); await p.waitForTimeout(400);
    await p.evaluate(() => { const o = orders[0]; o.pesoObrigatorio = true; o.itens = [{ id: 'x1', produto: '1 - SERVIÇO OURIVESARIA OURO 18K', tipoItem: 'servico', quantidade: 1, valorUnitario: 80, pesoEntrada: 2 }]; });
    await p.locator('#btnFabEnviar').click(); await p.waitForTimeout(400);
    t.igual(await p.locator('.fbLinha').count(), 3, 'lista as 3 vias em produção');
    await p.locator('#fbLeitor').fill(cods[1]); await p.locator('#fbLeitor').press('Enter'); await p.waitForTimeout(700);
    t.igual(await p.evaluate(() => orders[1].status), 'oficina_pronto', 'via sem exigência de peso libera na hora');
    await p.locator('#fbLeitor').fill(cods[0]); await p.locator('#fbLeitor').press('Enter'); await p.waitForTimeout(500);
    t.igual(await p.locator('#fbPesoBox input:visible').count(), 1, 'via nova de ouro pede o peso de saída');
    t.igual(await p.evaluate(() => orders[0].status), 'em_producao', 'sem o peso não libera');
    await p.locator('#fbPesoBox input').fill('1.92'); await p.locator('#fbPesoOk').click(); await p.waitForTimeout(800);
    const o = await p.evaluate(() => ({ st: orders[0].status, s: orders[0].itens[0].pesoSaida }));
    t.igual(o.st, 'oficina_pronto', 'com o peso, libera');
    t.igual(o.s, 1.92, 'peso de saída gravado na via');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Pendência: não lista vias; bipou, a via vai para PENDÊNCIA; via que não está na Fábrica só avisa', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const cods = await prep(p, 'em_producao'); await p.waitForTimeout(400);
    await p.evaluate(() => { orders[2].status = 'aguardando'; });
    await p.locator('#btnFabPendencia').click(); await p.waitForTimeout(400);
    t.igual(await p.locator('.fbLinha').count(), 0, 'pendência não lista vias');
    t.igual(await p.locator('#fbLeitor:visible').count(), 1, 'só o campo do leitor');
    await p.locator('#fbLeitor').fill(cods[0]); await p.locator('#fbLeitor').press('Enter'); await p.waitForTimeout(700);
    await p.locator('#fbLeitor').fill(cods[2]); await p.locator('#fbLeitor').press('Enter'); await p.waitForTimeout(400);
    const st = await p.evaluate(() => orders.slice(0, 3).map(o => o.status));
    t.igual(JSON.stringify(st), JSON.stringify(['pendencia', 'em_producao', 'aguardando']), 'a bipada foi para PENDÊNCIA; a que está na loja não mudou');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
] };
