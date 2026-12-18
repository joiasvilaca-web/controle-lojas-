/* R-376 (18/12, Felipe): Orçamento On Line, etapa 2 — conversa no card do pedido (cliente ↔ loja), sem disparo automático. */
const { abrir, ler } = require('../lib/harness');
const GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const conversa = () => [
  { id: 'm1', de: 'cliente', por: 'CLIENTE', texto: 'Dá para fazer em ouro branco?', em: Date.now() - 60000 },
  { id: 'm2', de: 'loja', por: 'ANA SOUZA', texto: 'Dá sim!', em: Date.now() - 30000 }];

module.exports = { casos: [
{ nome: 'R-376 API: mensagem da cliente com limite, resposta da loja, lido e aviso', bug: 'cliente não tinha como tirar dúvida do orçamento no próprio link', rodar: async ({ t }) => {
  const s = ler('reforma-api.ts');
  t.ok(/const MAX_MSG_CHARS = 1000;/.test(s) && /const LIMITE_MSG_CLIENTE_24H = 30;/.test(s), '1000 caracteres e 30 mensagens por dia da cliente');
  const pub = s.slice(s.indexOf('if (op === "publicMensagem")'), s.indexOf('if (op === "publicAceitar")'));
  t.ok(/getPedidoPorToken/.test(pub) && /LIMITE_MSG_CLIENTE_24H\) return json/.test(pub) && /STATUS\.CANCELADO/.test(pub), 'pública: pelo token, com limite, fecha se cancelado');
  t.ok(/p\.msgNaoLidaLoja = true/.test(s) && /p\.msgNaoLidaLoja = false; p\.lidoLojaEm = Date\.now\(\)/.test(s), 'mensagem nova marca não lida; marcarLido limpa');
  const int = s.slice(s.indexOf('if (op === "responder" || op === "marcarLido")'), s.indexOf('if (op === "criarBalcao")'));
  t.ok(/podeVerLoja\(row\.loja_id\)/.test(int), 'loja só responde pedido dela');
  t.ok(!/enviarWhatsApp|enviarOficial|evolution\(/.test(pub + int), 'nada dispara WhatsApp');
  t.ok(/conversa: conversaPublica\(p\)/.test(s) && /split\(\/\\s\+\/\)\[0\]/.test(s.slice(s.indexOf('function conversaPublica'), s.indexOf('function novaMensagem'))), 'cliente vê só o 1º nome de quem respondeu');
  t.ok(/msgNova: !!p\.msgNaoLidaLoja/.test(s), 'lista marca pedido com mensagem nova');
  const v = ler('reforma-vinculo.ts');
  t.ok(/eq\("payload->>msgNaoLidaLoja", "true"\)/.test(v) && /out\.total = [^;]*\+ out\.mensagens\.length[ ;]/.test(v), 'aviso do card do PDV soma mensagens não lidas');
} },
{ nome: 'R-376 link da cliente: vê a conversa e envia mensagem', rodar: async ({ t, browser }) => {
  const env = [];
  const pub = { codigo: 'APP9F', status: 'novo', tipo: 'fabricacao', criadoEm: Date.now(), atendente: '', cliente: { nome: 'MARIA', telefone: '' },
    entrega: { modo: 'loja', loja: { id: 'loja_mc', nome: 'Marechal' } }, devolucao: { modo: 'retirar', loja: { id: 'loja_mc', nome: 'Marechal' } },
    itens: [{ id: 'it1', descricao: 'anel', servicoNome: 'Fabricação', fotos: [], orcamento: null, aprovado: null, custodia: null }], sugestoes: [],
    conversa: [{ id: 'm1', de: 'cliente', nome: '', texto: 'Dá para fazer em ouro branco?', em: Date.now() - 60000 }, { id: 'm2', de: 'loja', nome: 'ANA', texto: 'Dá sim!', em: Date.now() - 30000 }],
    orcamento: null, totais: null, aceite: null, custodia: null, postagem: null, os: null, historico: [] };
  const page = await abrir(browser, 'reforma.html?t=tk', { entrar: false, w: 390, h: 800, servidor: (body) => {
    if (body.op === 'publicInit') return { ok: true, lojas: [], servicos: [], maxItens: 10, metais: [], frete: {}, textos: {} };
    if (body.op === 'publicConsultar') return { ok: true, pedido: pub };
    if (body.op === 'publicMensagem') { env.push(body.params); return { ok: true, conversa: [...pub.conversa, { id: 'm3', de: 'cliente', nome: '', texto: body.params.texto, em: Date.now() }] }; }
    return undefined; } });
  await page.waitForTimeout(900);
  const tx = await page.locator('#acConversa').innerText();
  t.ok(/Conversa com a loja/.test(tx) && /ouro branco/.test(tx) && /Loja · ANA/.test(tx) && /Dá sim!/.test(tx), 'mostra mensagens da cliente e da loja');
  await page.fill('#convTxt', 'Quero o segundo modelo');
  await page.click('#convEnviar'); await page.waitForTimeout(400);
  t.ok(env.length === 1 && env[0].token === 'tk' && env[0].texto === 'Quero o segundo modelo', 'envia pelo token do link');
  t.ok(/Quero o segundo modelo/.test(await page.locator('#convLista').innerText()) && (await page.inputValue('#convTxt')) === '', 'mensagem aparece e campo limpa');
  await page.close();
} },
{ nome: 'R-376 tela da loja: lê, marca como lida e responde; aviso no Início', rodar: async ({ t, browser }) => {
  const chamadas = [];
  const ped = { id: 'ref_1', token: 'tok', codigo: 'APP9F', numero: 9, tipo: 'fabricacao', status: 'orcado', statusCalc: 'orcado', criadoEm: Date.now(), origem: 'cliente',
    cliente: { nome: 'MARIA TESTE', telefone: '(32) 99999-0000', email: '' }, lojaId: 'loja_mc', entrega: { modo: 'loja', lojaId: 'loja_mc' }, devolucao: { modo: 'retirar', lojaId: 'loja_mc' }, endereco: {},
    itens: [{ id: 'it1', descricao: 'anel', servico: 'fabricacao', servicoNome: 'Fabricação', fotos: [], orcamento: null, aprovado: null, custodia: { entrada: null, saida: null } }],
    orcamento: null, aceite: null, totaisPrevia: null, historico: [], sugestoes: [], conversa: conversa(), msgNaoLidaLoja: true };
  const page = await abrir(browser, 'reforma-admin.html', { entrar: false, servidor: (body) => {
    chamadas.push(body);
    if (body.op === 'init') return { ok: true, user: { id: 'u1', nome: 'ANA', nivel: 'vendedora', lojas: ['loja_mc'] }, gestao: false, lojaEnvio: 'loja_ec', whatsappNumero: '5532988307617',
      lojas: [{ id: 'loja_mc', nome: 'MARECHAL' }], lojasPublicas: [{ id: 'loja_mc', nome: 'Marechal' }], serviceTypes: [], servicos: [], config: {}, frete: {} };
    if (body.op === 'resumo' || body.op === 'resumoAvisos') return { ok: true, servico: { novos: 0, ciente: 0, envio: 0 }, fabricacao: { novos: 0, ciente: 0, envio: 0 }, mensagens: [{ id: 'ref_1', codigo: 'APP9F', cliente: 'MARIA', em: Date.now() }], total: 1 };
    if (body.op === 'listar') return { ok: true, pedidos: [] };
    if (body.op === 'obter') return { ok: true, pedido: JSON.parse(JSON.stringify(ped)) };
    if (body.op === 'marcarLido') return { ok: true };
    if (body.op === 'responder') return { ok: true, conversa: [...conversa(), { id: 'm3', de: 'loja', por: 'ANA', texto: body.params.texto, em: Date.now() }] };
    return undefined; } });
  await page.evaluate(() => window.postMessage({ type: 'auth', user: { id: 'u1', nome: 'ANA', senha: 'sess_x', lojas: ['loja_mc'] }, origin: location.origin }, '*'));
  await page.waitForTimeout(900);
  const ini = await page.locator('#inicioAvisos').textContent().catch(() => '');
  t.ok(/Mensagens da cliente/.test(ini) && /APP9F/.test(ini), 'Início mostra o pedido com mensagem nova');
  await page.click('[data-av-msg="ref_1"]'); await page.waitForTimeout(600);
  const sec = await page.locator('#mConvSec').innerText();
  t.ok(/Conversa com a cliente \(2\)/.test(sec) && /ouro branco/.test(sec), 'detalhe mostra a conversa');
  t.ok(chamadas.some(c => c.op === 'marcarLido' && c.params.id === 'ref_1'), 'abrir marca como lida');
  await page.fill('#mConvTxt', 'Fica pronto em 10 dias');
  await page.click('#mConvEnviar'); await page.waitForTimeout(400);
  const r = chamadas.find(c => c.op === 'responder');
  t.ok(r && r.params.id === 'ref_1' && /FICA PRONTO EM 10 DIAS/i.test(r.params.texto), 'resposta vai para o pedido');
  t.ok(/10 dias/i.test(await page.locator('#mConvLista').innerText()), 'resposta aparece na conversa');
  t.ok(!chamadas.some(c => /whats/i.test(c.op || '')), 'nada dispara WhatsApp');
  await page.close();
} } ] };
