/* R-202 (09/12): Serviço On Line — Serviços e Fabricações numa aba só (Pedidos), em quadro por status, com S/F e WhatsApp. */
const { abrir } = require('../lib/harness');
const ped = (id, cod, st, tipo, extra) => Object.assign({ id, codigo: cod, status: st, lojaId: 'loja_mc', criadoEm: Date.now(), cliente: { nome: 'CLIENTE ' + cod, telefone: '32999990000' }, tipo, nItens: 1, nAprovados: 0, resumo: 'Solda', valor: 100 }, extra || {});
function servidor(estado) {
  return (body) => {
    estado.chamadas.push(body);
    if (body.op === 'init') return { ok: true, user: { id: 'u1', nome: 'ANA', nivel: 'vendedora', lojas: ['loja_mc'] }, gestao: false, lojaEnvio: 'loja_ec', whatsappNumero: '5532988307617',
      lojas: [{ id: 'loja_mc', nome: 'MARECHAL' }], lojasPublicas: [{ id: 'loja_mc', nome: 'Vilaça · Marechal', endereco: 'Rua X', cep: '36010904' }], serviceTypes: [{ id: 'st1', nome: 'SERVIÇO' }], servicos: [{ id: 'solda', nome: 'Solda' }], config: {}, frete: {} };
    if (body.op === 'resumo' || body.op === 'resumoAvisos') return { ok: true, servico: { novos: 0, ciente: 0, envio: 0 }, fabricacao: { novos: 0, ciente: 0, envio: 0 }, total: 0 };
    if (body.op === 'listar') return { ok: true, pedidos: [ped('a', 'JN1S', 'novo', 'servico'), ped('b', 'JN2F', 'orcado', 'fabricacao', { validadeAte: '2027-01-01' }), ped('c', 'JN3S', 'orcado', 'servico')] };
    if (body.op === 'obter') return { ok: true, pedido: { id: body.params.id, token: 't', codigo: 'JN2F', numero: 2, tipo: 'fabricacao', status: 'orcado', statusCalc: 'orcado', criadoEm: Date.now(), origem: 'cliente', cliente: { nome: 'CLIENTE JN2F', telefone: '(32) 99999-0000' }, lojaId: 'loja_mc', entrega: { modo: 'loja' }, devolucao: { modo: 'loja' }, itens: [], orcamento: { prazoDias: 5, validadeAte: '2027-01-01' }, historico: [] } };
    return undefined;
  };
}
module.exports = { casos: [
  { nome: 'uma aba Pedidos, quadro por status, S/F no cartão e WhatsApp no cartão e no histórico', bug: 'serviços e fabricações em abas separadas', rodar: async ({ browser, t }) => {
    const estado = { chamadas: [] };
    const page = await abrir(browser, 'reforma-admin.html', { entrar: false, servidor: servidor(estado) });
    await page.evaluate(() => window.postMessage({ type: 'auth', user: { id: 'u1', nome: 'ANA', senha: 's', lojas: ['loja_mc'] } }, '*'));
    await page.waitForTimeout(800);
    await page.evaluate(() => setTab('pedidos')); await page.waitForTimeout(500);
    t.igual(await page.locator('#filaTitulo').innerText(), 'Pedidos', 'aba única');
    t.ok(estado.chamadas.filter(c => c.op === 'listar').pop().params.tipo === '', 'sem filtro: serviço e fabricação juntos');
    const cols = await page.locator('.qcol h3').allInnerTexts();
    t.ok(await page.evaluate(() => document.getElementById('lista').scrollWidth <= document.getElementById('lista').clientWidth + 1), 'quadro cabe na tela, sem rolagem lateral');
    t.ok(cols.some(c => /Novo/.test(c)) && cols.some(c => /Aguardando aprovação/.test(c)), 'colunas por status: ' + cols.join(' | '));
    t.ok(await page.locator('.qcol.aberta').count() === 0 && await page.locator('.qcard:visible').count() === 0, 'colunas começam recolhidas');
    await page.locator('[data-colbtn="orcado"]').click(); await page.waitForTimeout(200);
    t.ok(await page.locator('.qcol.aberta').count() === 1 && await page.locator('.qcard:visible').count() === 2, 'clicar expande a coluna');
    const aguard = page.locator('.qcol', { hasText: 'Aguardando aprovação' });
    t.igual(await aguard.locator('.qcard').count(), 2, 'dois pedidos aguardando aprovação');
    t.ok(await aguard.locator('.tp-f').count() === 1 && await aguard.locator('.tp-s').count() === 1, 'indicador F e S no cartão');
    await aguard.locator('[data-wa]').first().click(); await page.waitForTimeout(600);
    t.ok(await page.locator('#wTexto').count() === 1, 'WhatsApp do cartão abre a mensagem');
    t.ok(await page.locator('#mWaHist').count() === 1, 'botão de WhatsApp também no Histórico');
    t.igual(page.errosJs.length, 0, 'sem erro de JavaScript: ' + page.errosJs.join(' | '));
    await page.context().close();
  } },
  { nome: 'menu tem só Pedidos (sem Serviços/Fabricações separados)', rodar: async ({ t }) => {
    const s = require('fs').readFileSync(require('path').join(require('../lib/harness').RAIZ, 'reforma-admin.html'), 'utf8');
    t.ok(/\{ id:'pedidos', label:'Pedidos'/.test(s) && !/label:'Serviços'/.test(s) && !/label:'Fabricações'/.test(s), 'abas: Pedidos');
  } },
] };
