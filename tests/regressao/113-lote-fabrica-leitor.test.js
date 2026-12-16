/* 06/12 (Felipe, REGRAS.md R-169): Enviar para fábrica e Receber da fábrica — sem "Marcar todos"; marca-se uma a uma ou com o leitor de código; só depois ENVIAR/RECEBER. */
const prep = async (p, de, para) => p.evaluate(({ de, para }) => {
  orders.slice(0, 3).forEach(o => { o.status = de; o.lojaId = 'loja_mc'; });
  orders.slice(3).forEach(o => { o.status = 'entregue'; });
  renderView();
  return orders.slice(0, 3).map(o => o.codigoVia);
}, { de, para });
module.exports = { casos: [
  /* 16/12 (Felipe, R-349): o ENVIAR mudou — não tem mais lista para marcar: leu o código, a via vai na hora; ao concluir, mostra as que ficaram.
     (O caso antigo conferia a lista com caixinhas da R-169; a regra do Felipe trocou só o Enviar. O Receber, abaixo, segue igual.) */
  { nome: 'Enviar para fábrica (R-349): sem lista; o código lido envia na hora; Concluir mostra as vias que ficaram para trás', bug: 'vendedora escolhia na lista o que mandar e a via não lida ficava parada na loja sem ninguém saber', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const cods = await prep(p, 'aguardando'); await p.waitForTimeout(400);
    // 16/12 (Felipe, R-358): diretoria/gerente/adm veem a LOJA no contador (bolinha por loja); a vendedora só o número (caso abaixo)
    t.igual(await p.locator('#bolsEnviarFab .bol-loja[data-loja="MC"]').getAttribute('data-n'), '3', 'bolinha da loja no botão mostra 3 vias para enviar');
    await p.locator('#btnEnviarFabrica').click(); await p.waitForTimeout(400);
    t.igual(await p.locator('.efItem').count(), 0, 'sem lista para marcar'); t.igual(await p.locator('#efEnviar').count(), 0, 'sem botão ENVIAR');
    t.igual(await p.locator('#efLeitor:visible').count(), 1, 'campo do leitor à vista');
    await p.locator('#efLeitor').fill(cods[0]); await p.locator('#efLeitor').press('Enter'); await p.waitForTimeout(500);
    t.igual(await p.evaluate(() => orders[0].status), 'enviado_fabrica', 'ler o código envia na hora');
    t.ok(await p.evaluate(() => orders[0].enviadoFabricaEm > 0 && /leitor da loja/.test(orders[0].historico.slice(-1)[0].acao)), 'fica registrado quem enviou e quando');
    await p.locator('#efLeitor').fill('XXX999'); await p.locator('#efLeitor').press('Enter'); await p.waitForTimeout(300);
    await p.locator('#efLeitor').fill(cods[0]); await p.locator('#efLeitor').press('Enter'); await p.waitForTimeout(300);
    t.igual(await p.locator('#efQtd').innerText(), '1', 'código inexistente ou repetido não conta'); t.igual(await p.locator('#efFalta').innerText(), '2', 'mostra quantas faltam');
    await p.evaluate(() => { orders[1].autorizacao = { status: 'pendente' }; }); await p.locator('#efLeitor').fill(cods[1]); await p.locator('#efLeitor').press('Enter'); await p.waitForTimeout(300);
    t.igual(await p.evaluate(() => orders[1].status), 'aguardando', 'via esperando liberação da Fábrica não vai');
    await p.locator('#efConcluir').click(); await p.waitForTimeout(400);
    t.igual(await p.locator('#efResN').innerText(), '1', 'resumo: 1 enviada');
    t.ok(new RegExp(cods[2]).test(await p.locator('#efFicaram').innerText()), 'resumo lista a via que ficou para trás'); t.ok(!new RegExp(cods[1] + '\\b').test(await p.locator('#efFicaram').innerText()), 'via travada por liberação não entra');
    await p.locator('#efResFechar').click(); await p.waitForTimeout(400);
    t.igual(await p.locator('#bolsEnviarFab .bol-loja[data-loja="MC"]').getAttribute('data-n'), '1', 'bolinha atualizada');
    await p.evaluate(() => { currentUser.nivel = 'vendedora'; currentUser.lojas = ['loja_mc']; renderView(); }); await p.waitForTimeout(300);
    t.igual(await p.locator('#contEnviarFab').innerText(), '1', 'vendedora: só o número, sem a loja (R-358)');
    t.igual(await p.locator('#bolsEnviarFab .bol-loja').count(), 0, 'vendedora: sem bolinha de loja');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  /* 16/12 (Felipe, R-362): o RECEBER ficou igual ao ENVIAR — leitor/digitado + duas colunas (para receber × bipadas); sem caixinhas, sem botão RECEBER. */
  { nome: 'Receber da fábrica (R-362): duas colunas; o código lido recebe na hora e a via passa para a coluna das bipadas', bug: 'receber da fábrica sem conferir a caixa', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const cods = await prep(p, 'oficina_pronto'); await p.waitForTimeout(400);
    await p.locator('#btnReceberFabrica').click(); await p.waitForTimeout(400);
    t.igual(await p.locator('.rfItem').count(), 0, 'sem caixinha para marcar'); t.igual(await p.locator('#rfReceber').count(), 0, 'sem botão RECEBER');
    t.igual(await p.locator('#rfFalta').innerText(), '3', 'coluna "para receber" com as 3 vias');
    await p.locator('#rfLeitor').fill(cods[1]); await p.locator('#rfLeitor').press('Enter'); await p.waitForTimeout(500);
    const st = await p.evaluate(() => orders.slice(0, 3).map(o => o.status));
    t.igual(JSON.stringify(st), JSON.stringify(['oficina_pronto', 'pronto', 'oficina_pronto']), 'só a lida virou PRONTO, na hora');
    t.igual(await p.locator('#rfQtd').innerText(), '1', 'coluna das bipadas com 1'); t.igual(await p.locator('#rfFalta').innerText(), '2', 'a via saiu da coluna "para receber"');
    await p.locator('#rfLeitor').fill(cods[1]); await p.locator('#rfLeitor').press('Enter'); await p.waitForTimeout(300);
    t.igual(await p.locator('#rfQtd').innerText(), '1', 'código repetido não conta de novo');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
] };
