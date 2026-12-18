/* R-375 (18/12, Felipe): Orçamento On Line, etapa 1 — a loja manda modelos (fotos + valor) e a cliente vê no link do pedido. */
const { abrir, ler } = require('../lib/harness');
const pedido = (extra) => Object.assign({ id: 'ref_1', token: 'tok', codigo: 'APP9F', numero: 9, tipo: 'fabricacao', status: 'novo', statusCalc: 'novo', criadoEm: Date.now(), origem: 'cliente',
  cliente: { nome: 'MARIA TESTE', telefone: '(32) 99999-0000', email: '' }, lojaId: 'loja_mc', entrega: { modo: 'loja', lojaId: 'loja_mc' }, devolucao: { modo: 'retirar', lojaId: 'loja_mc' }, endereco: {},
  itens: [{ id: 'it1', descricao: 'anel solitário', servico: 'fabricacao', servicoNome: 'Fabricação', fotos: [], orcamento: null, aprovado: null, custodia: { entrada: null, saida: null } },
    { id: 'it2', descricao: 'brinco', servico: 'fabricacao', servicoNome: 'Fabricação', fotos: [], orcamento: null, aprovado: null, custodia: { entrada: null, saida: null } }],
  orcamento: null, aceite: null, totaisPrevia: null, historico: [],
  sugestoes: [
    { id: 'sg1', titulo: 'ANEL GOTA', valor: 1500, descricao: 'ouro 18k', itemId: 'it1', fotos: [{ id: 'f1', url: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }], enviadaEm: Date.now() },
    { id: 'sg2', titulo: 'ANEL RETO', valor: 900, descricao: '', itemId: '', fotos: [{ id: 'f2', url: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }], enviadaEm: null },
    { id: 'sg3', titulo: 'ANEL TORCIDO', valor: 1100, descricao: '', itemId: '', fotos: [{ id: 'f3', url: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }], enviadaEm: null }] }, extra || {});

module.exports = { casos: [
{ nome: 'R-375 API: salvar/excluir/enviar modelos; cliente só vê os enviados', bug: 'pedido novo: loja não conseguia mandar opções de modelos com foto e valor', rodar: async ({ t }) => {
  const s = ler('reforma-api.ts');
  t.ok(/const MAX_SUGESTOES = 20;/.test(s), 'até 20 modelos por pedido');
  t.ok(/op === "salvarSugestao" \|\| op === "excluirSugestao" \|\| op === "enviarSugestoes"/.test(s), 'ops internas novas');
  const bloco = s.slice(s.indexOf('op === "salvarSugestao" ||'), s.indexOf('if (op === "criarBalcao")'));
  t.ok(/podeVerLoja\(row\.loja_id\)/.test(bloco), 'confere a loja do pedido');
  t.ok(/\[STATUS\.NOVO, STATUS\.ORCADO, STATUS\.RECUSADO\]\.includes\(p\.status\)/.test(bloco), 'só na fase de orçamento');
  t.ok(/if \(s\.enviadaEm\) return json\(\{ error: "Este modelo já foi enviado/.test(bloco), 'modelo enviado não se exclui');
  t.ok(/Coloque pelo menos uma foto do modelo/.test(bloco) && /Informe o valor do modelo/.test(bloco), 'foto e valor obrigatórios');
  t.ok(/subirFotos\(row\.id, "sugestao", novas, por, Math\.max\(0, MAX_FOTOS_ITEM - ficam\.length\)\)/.test(bloco), 'até 6 fotos por modelo (bucket privado de sempre)');
  t.ok(/evento\(p, "sugestoes", por/.test(bloco), 'envio fica na linha do tempo');
  t.ok(!/p\.status = /.test(bloco), 'nesta etapa o status do pedido não muda');
  t.ok(/sugestoes: \(await assinarSugestoes\(\(p\.sugestoes \|\| \[\]\)\.filter\(\(s: any\) => s && s\.enviadaEm\)\)\)/.test(s), 'link da cliente: só modelos enviados');
  const vis = s.slice(s.indexOf('sugestoes: (await assinarSugestoes'), s.indexOf('orcamento: o ? { prazoDias'));
  t.ok(!/por|editadaPor|path/.test(vis.replace(/fotos: \(s\.fotos/, '')), 'cliente não recebe quem fez nem o caminho da foto');
} },
{ nome: 'R-375 tela da loja: lista, adiciona e envia modelos', rodar: async ({ t, browser }) => {
  const chamadas = [];
  const page = await abrir(browser, 'reforma-admin.html', { entrar: false, servidor: (body) => {
    chamadas.push(body);
    if (body.op === 'init') return { ok: true, user: { id: 'u1', nome: 'ANA', nivel: 'vendedora', lojas: ['loja_mc'] }, gestao: false, lojaEnvio: 'loja_ec', whatsappNumero: '5532988307617',
      lojas: [{ id: 'loja_mc', nome: 'MARECHAL' }], lojasPublicas: [{ id: 'loja_mc', nome: 'Marechal' }], serviceTypes: [], servicos: [], config: {}, frete: {} };
    if (body.op === 'resumo' || body.op === 'resumoAvisos') return { ok: true, servico: { novos: 0, ciente: 0, envio: 0 }, fabricacao: { novos: 0, ciente: 0, envio: 0 }, total: 0 };
    if (body.op === 'listar') return { ok: true, pedidos: [] };
    if (body.op === 'obter') return { ok: true, pedido: pedido() };
    if (body.op === 'salvarSugestao' || body.op === 'enviarSugestoes') return { ok: true };
    return undefined; } });
  await page.evaluate(() => window.postMessage({ type: 'auth', user: { id: 'u1', nome: 'ANA', senha: 'sess_x', lojas: ['loja_mc'] }, origin: location.origin }, '*'));
  await page.waitForTimeout(900);
  await page.evaluate(() => abrirPedido('ref_1'));
  await page.waitForTimeout(500);
  const sec = await page.locator('#mSugSec').innerText();
  t.ok(/Modelos para a cliente \(3\)/.test(sec) && /ANEL GOTA/.test(sec) && /Não enviado/.test(sec) && /Enviado/.test(sec), 'mostra os modelos e se foram enviados');
  t.ok(/Para: Peça 1/.test(sec), 'mostra a peça ligada ao modelo');
  t.ok(await page.locator('[data-sg-ex="sg1"]').count() === 0 && await page.locator('[data-sg-ex="sg2"]').count() === 1, 'excluir só aparece em modelo não enviado');
  t.ok(/Enviar os 2 à cliente/.test(sec), 'botão de enviar todos os não enviados');
  await page.click('#mSugAdd'); await page.waitForTimeout(200);
  await page.fill('#sgTit', 'Anel novo'); await page.fill('#sgVal', '1.234,50'); await page.selectOption('#sgItem', 'it2');
  await page.click('#sgSalvar'); await page.waitForTimeout(400);
  const sv = chamadas.find(c => c.op === 'salvarSugestao');
  t.ok(sv && sv.params.id === 'ref_1' && sv.params.sugestao.titulo.toUpperCase() === 'ANEL NOVO' && sv.params.sugestao.valor === '1.234,50' && sv.params.sugestao.itemId === 'it2', 'salvar manda pedido, nome, valor e peça');
  await page.click('#mSugEnvTodos'); await page.waitForTimeout(400);
  const en = chamadas.find(c => c.op === 'enviarSugestoes');
  t.ok(en && en.params.id === 'ref_1' && !en.params.sugestaoIds, 'enviar todos manda o pedido');
  t.ok(!chamadas.some(c => /whats/i.test(c.op || '')), 'nada dispara WhatsApp');
  await page.close();
} },
{ nome: 'R-375 link da cliente: mostra os modelos com fotos e valor', rodar: async ({ t, browser }) => {
  const p = pedido(); const pub = { codigo: 'APP9F', status: 'novo', tipo: 'fabricacao', criadoEm: Date.now(), atendente: '', cliente: { nome: 'MARIA', telefone: '' },
    entrega: { modo: 'loja', loja: { id: 'loja_mc', nome: 'Marechal' } }, devolucao: { modo: 'retirar', loja: { id: 'loja_mc', nome: 'Marechal' } }, itens: p.itens.map(it => ({ ...it, fotos: [] })),
    sugestoes: [{ id: 'sg1', itemId: 'it1', titulo: 'ANEL GOTA', descricao: 'ouro 18k', valor: 1500, fotos: [{ id: 'f1', url: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }, { id: 'f2', url: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }] }],
    orcamento: null, totais: null, aceite: null, custodia: null, postagem: null, os: null, historico: [] };
  const page = await abrir(browser, 'reforma.html?t=tk', { entrar: false, w: 390, h: 800, servidor: (body) => {
    if (body.op === 'publicInit') return { ok: true, lojas: [{ id: 'loja_mc', nome: 'Marechal' }], servicos: [], maxItens: 10, metais: [], frete: {}, textos: {} };
    if (body.op === 'publicConsultar') return { ok: true, pedido: pub };
    return undefined; } });
  await page.waitForTimeout(900);
  const box = page.locator('#acSugestoes');
  t.ok(await box.isVisible(), 'seção de modelos aparece');
  const tx = await box.innerText();
  t.ok(/Modelos que separamos para você/.test(tx) && /ANEL GOTA/.test(tx) && /1\.500,00/.test(tx) && /Para a peça 1/.test(tx), 'nome, valor e peça');
  t.ok(await page.locator('#acSugestoes .sg-fotos img').count() === 2, 'fotos em carrossel');
  await page.close();
} } ] };
