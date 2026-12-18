/* R-377 (18/12, Felipe): Orçamento On Line, etapa 3 — a cliente escolhe o(s) modelo(s) enviado(s) pela loja e aprova pelo link. */
const { abrir, ler } = require('../lib/harness');
const GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const hoje = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);

module.exports = { casos: [
{ nome: 'R-377 API: escolha valida modelo enviado e no prazo; não pede Ciente; peças pendentes seguem abertas', bug: 'cliente não conseguia escolher o modelo que a loja mandou', rodar: async ({ t }) => {
  const s = ler('reforma-api.ts');
  const pub = s.slice(s.indexOf('if (op === "publicEscolher")'), s.indexOf('if (op === "publicAceitar")'));
  t.ok(/getPedidoPorToken/.test(pub) && /podeEscolherModelo\(p\)/.test(pub), 'pública pelo token e só quando pode escolher');
  t.ok(/s\.enviadaEm && \(validadeSugestao\(s\) \|\| ""\) >= hojeBR\(\)/.test(pub) && /escolhidas\.length !== ids\.size/.test(pub), 'só modelo enviado e dentro da validade; id estranho é recusado');
  t.ok(/const pecasPendentes = p\.status === STATUS\.ORCADO && !p\.aceite/.test(pub) && /p\.status = STATUS\.APROVADO/.test(pub), 'aprova pelo modelo; se houver peça orçada esperando, continua aberta');
  t.ok(/evento\(p, "modelo_escolhido", "CLIENTE"/.test(pub), 'escolha na linha do tempo');
  t.ok(/VALIDADE_ORCAMENTO_DIAS\)/.test(s.slice(s.indexOf('function validadeSugestao'), s.indexOf('function soModelo'))), 'modelo vale 10 dias do envio (como o orçamento)');
  t.ok(/if \(!aprov\.length && p\.escolha\)/.test(s), 'recusar as peças não derruba o modelo escolhido');
  t.ok(/aguardaCiente: r\.status === STATUS\.APROVADO && !p\.os && !soModelo\(p\)/.test(s) && /!p\.os && !soModelo\(p\)\) out\[k\]\.ciente\+\+/.test(s), 'aprovado só pelo modelo não pede Ciente');
  t.ok(/if \(s && s\.escolhida === true\) return json/.test(s), 'modelo escolhido não se edita');
  const v = ler('reforma-vinculo.ts');
  t.ok(/p\.escolha && !p\.aceite\) \{ if \(!p\.cobranca\) modelos\.push/.test(v) && /\+ out\.modelos\.length;/.test(v), 'aviso do card: modelos escolhidos (no lugar do Ciente)');
} },
{ nome: 'R-377 link da cliente: marca o modelo, confirma e vê a escolha', rodar: async ({ t, browser }) => {
  const env = [];
  const base = { codigo: 'APP9F', status: 'novo', tipo: 'fabricacao', criadoEm: Date.now(), atendente: '', cliente: { nome: 'MARIA', telefone: '' },
    entrega: { modo: 'loja', loja: { id: 'loja_mc', nome: 'Marechal' } }, devolucao: { modo: 'retirar', loja: { id: 'loja_mc', nome: 'Marechal' } },
    itens: [{ id: 'it1', descricao: 'anel', servicoNome: 'Fabricação', fotos: [], orcamento: null, aprovado: null, custodia: null }], conversa: [],
    sugestoes: [{ id: 'sg1', itemId: '', titulo: 'ANEL GOTA', descricao: '', valor: 1500, validadeAte: '2099-01-01', escolhida: false, fotos: [{ id: 'f1', url: GIF }] },
      { id: 'sg2', itemId: '', titulo: 'ANEL RETO', descricao: '', valor: 900, validadeAte: '2099-01-01', escolhida: false, fotos: [{ id: 'f2', url: GIF }] },
      { id: 'sg3', itemId: '', titulo: 'ANEL VELHO', descricao: '', valor: 700, validadeAte: '2000-01-01', escolhida: false, fotos: [{ id: 'f3', url: GIF }] }],
    escolha: null, podeEscolher: true, orcamento: null, totais: null, aceite: null, custodia: null, postagem: null, os: null, historico: [] };
  const page = await abrir(browser, 'reforma.html?t=tk', { entrar: false, w: 390, h: 800, servidor: (body) => {
    if (body.op === 'publicInit') return { ok: true, lojas: [], servicos: [], maxItens: 10, metais: [], frete: {}, textos: {} };
    if (body.op === 'publicConsultar') return { ok: true, pedido: base };
    if (body.op === 'publicEscolher') { env.push(body.params); const p = JSON.parse(JSON.stringify(base)); p.status = 'aprovado'; p.podeEscolher = true; p.sugestoes[1].escolhida = true;
      p.escolha = { em: Date.now(), sugestoes: [{ id: 'sg2', titulo: 'ANEL RETO', valor: 900 }], total: 900 }; return { ok: true, pedido: p }; }
    return undefined; } });
  await page.waitForTimeout(900);
  t.ok(await page.locator('[data-sg-sel]').count() === 2, 'só modelos no prazo têm "Quero este modelo"');
  t.ok(/Vencido em/.test(await page.locator('#acSugestoes').innerText()), 'modelo vencido aparece como vencido');
  await page.check('[data-sg-sel="sg2"]'); await page.waitForTimeout(100);
  t.ok(/900,00/.test(await page.locator('#sgTotal').innerText()), 'total da escolha');
  await page.click('#sgEscolher'); await page.waitForTimeout(300);
  await page.click('.dlg [data-r="sim"], .dlg .btn-ok').catch(() => {}); await page.waitForTimeout(500);
  t.ok(env.length === 1 && env[0].token === 'tk' && JSON.stringify(env[0].sugestoes) === '["sg2"]', 'envia a escolha pelo token');
  const tx = await page.locator('#acSugestoes').innerText();
  t.ok(/Você escolheu ANEL RETO/.test(tx) && /Alterar escolha/.test(tx), 'mostra a escolha e permite alterar enquanto não há cobrança');
  await page.close();
} },
{ nome: 'R-377 tela da loja: vê a escolha, sem Ciente; aviso no Início', rodar: async ({ t, browser }) => {
  const ped = { id: 'ref_1', token: 'tok', codigo: 'APP9F', numero: 9, tipo: 'fabricacao', status: 'aprovado', statusCalc: 'aprovado', criadoEm: Date.now(), origem: 'cliente',
    cliente: { nome: 'MARIA TESTE', telefone: '(32) 99999-0000', email: '' }, lojaId: 'loja_mc', entrega: { modo: 'loja', lojaId: 'loja_mc' }, devolucao: { modo: 'retirar', lojaId: 'loja_mc' }, endereco: {},
    itens: [{ id: 'it1', descricao: 'anel', servico: 'fabricacao', servicoNome: 'Fabricação', fotos: [], orcamento: null, aprovado: null, custodia: { entrada: null, saida: null } }],
    orcamento: null, aceite: null, totaisPrevia: null, historico: [], conversa: [],
    sugestoes: [{ id: 'sg2', titulo: 'ANEL RETO', valor: 900, fotos: [{ id: 'f2', url: GIF }], enviadaEm: Date.now(), escolhida: true }],
    escolha: { em: Date.now(), sugestoes: [{ id: 'sg2', titulo: 'ANEL RETO', valor: 900 }], total: 900 } };
  const page = await abrir(browser, 'reforma-admin.html', { entrar: false, servidor: (body) => {
    if (body.op === 'init') return { ok: true, user: { id: 'u1', nome: 'ANA', nivel: 'vendedora', lojas: ['loja_mc'] }, gestao: false, lojaEnvio: 'loja_ec', whatsappNumero: '5532988307617',
      lojas: [{ id: 'loja_mc', nome: 'MARECHAL' }], lojasPublicas: [{ id: 'loja_mc', nome: 'Marechal' }], serviceTypes: [], servicos: [], config: {}, frete: {} };
    if (body.op === 'resumo' || body.op === 'resumoAvisos') return { ok: true, servico: { novos: 0, ciente: 0, envio: 0 }, fabricacao: { novos: 0, ciente: 0, envio: 0 }, mensagens: [], modelos: [{ id: 'ref_1', codigo: 'APP9F', cliente: 'MARIA', total: 900 }], total: 1 };
    if (body.op === 'listar') return { ok: true, pedidos: [] };
    if (body.op === 'obter') return { ok: true, pedido: JSON.parse(JSON.stringify(ped)) };
    return undefined; } });
  await page.evaluate(() => window.postMessage({ type: 'auth', user: { id: 'u1', nome: 'ANA', senha: 'sess_x', lojas: ['loja_mc'] }, origin: location.origin }, '*'));
  await page.waitForTimeout(900);
  const ini = await page.locator('#inicioAvisos').textContent();
  t.ok(/Modelos escolhidos/.test(ini) && /APP9F/.test(ini) && /900,00/.test(ini), 'Início mostra o pedido com modelo escolhido');
  await page.evaluate(() => abrirPedido('ref_1')); await page.waitForTimeout(500);
  const box = await page.locator('#modalBox').innerText();
  t.ok(/A cliente escolheu o modelo:/.test(box) && /ANEL RETO/.test(box) && /não pede Ciente/.test(box), 'detalhe mostra a escolha');
  t.ok(await page.locator('#mGerarOS').count() === 0, 'sem botão de Ciente');
  t.ok(await page.locator('[data-sg-ed]').count() === 0, 'pedido aprovado: modelos não se editam mais');
  await page.close();
} } ] };
