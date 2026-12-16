/* 07/12 (R-188): resumo de avisos passou para reforma-vinculo (op resumoAvisos); mock e asserção ajustados. */
/* R-183 (06/12/2026): SERVIÇO ON LINE unificado — Serviço ou Fabricação no início (app e link do cliente), duas listas,
 * loja escolhida assume / envio = Ecommerce, Reforma Joias fora, ciente da vendedora gera a via no nome dela,
 * pendência de código reverso + rastreio e WhatsApp pelo número oficial. */
const { abrir, ler } = require('../lib/harness');
const pedidoBase = (extra) => Object.assign({ id: 'ref_1', token: 'tok', codigo: 'R00009', numero: 9, tipo: 'servico', status: 'aprovado', statusCalc: 'aprovado', criadoEm: Date.now(), origem: 'cliente',
  cliente: { nome: 'MARIA TESTE', telefone: '(32) 99999-0000', email: '' }, lojaId: 'loja_ec', entrega: { modo: 'correios' }, devolucao: { modo: 'correios' }, endereco: { cep: '36010000', logradouro: 'RUA A', numero: '1', cidade: 'JF', uf: 'MG' },
  itens: [{ id: 'it1', descricao: 'aliança partida', servico: 'solda', servicoNome: 'Solda', fotos: [], orcamento: { valor: 100, obsPublica: '', obsInterna: '', inviavel: false }, aprovado: true, custodia: { entrada: null, saida: null } }],
  orcamento: { prazoDias: 5, validadeAte: '2027-01-01', frete: { ida: null, volta: { servico: 'SEDEX', valor: 30 }, gratis: false } }, aceite: { em: Date.now(), modo: 'online', totais: { total: 130, subtotal: 100, freteCobrado: 30 } },
  totaisPrevia: { total: 130, subtotal: 100, voltaCorreios: true, freteCobrado: 30, freteVolta: 30 }, historico: [] }, extra || {});
function servidorAdmin(estado) {
  return (body) => {
    estado.chamadas.push(body);
    if (body.op === 'init') return { ok: true, user: { id: 'u1', nome: 'ANA SOUZA', nivel: 'vendedora', lojas: ['loja_mc'] }, gestao: false, lojaEnvio: 'loja_ec', whatsappNumero: '5532988307617',
      lojas: [{ id: 'loja_mc', nome: 'MARECHAL' }, { id: 'loja_ec', nome: 'ECOMMERCE' }, { id: 'loja_rj', nome: 'REFORMA JOIAS' }], lojasPublicas: [{ id: 'loja_mc', nome: 'Vilaça · Marechal', endereco: 'Rua X', cep: '36010904' }],
      serviceTypes: [{ id: 'st1', nome: 'SERVIÇO' }], servicos: [{ id: 'solda', nome: 'Solda' }], config: {}, frete: {} };
    if (body.op === 'resumo' || body.op === 'resumoAvisos') return { ok: true, servico: { novos: 1, ciente: 2, envio: 1 }, fabricacao: { novos: 0, ciente: 3, envio: 0 }, total: 7 };
    if (body.op === 'listar') return { ok: true, pedidos: [{ id: 'ref_1', codigo: 'R00009', status: 'aprovado', lojaId: 'loja_ec', criadoEm: Date.now(), cliente: { nome: 'MARIA TESTE', telefone: '32999990000' }, tipo: body.params.tipo, aguardaCiente: true, faltaEnvio: false, responsavel: '', resumo: 'Solda', nItens: 1, nAprovados: 1, valor: 130, entrega: 'correios', devolucao: 'correios' }] };
    if (body.op === 'obter') return { ok: true, pedido: estado.pedido };
    if (body.op === 'sugerirData') return { ok: true, data: '2027-01-05', motivo: 'prazo' };
    return undefined;
  };
}
async function abrirAdmin(browser, estado) {
  const page = await abrir(browser, 'reforma-admin.html', { entrar: false, servidor: servidorAdmin(estado) });
  await page.evaluate(() => window.postMessage({ type: 'auth', user: { id: 'u1', nome: 'ANA SOUZA', senha: 'sess_x', lojas: ['loja_mc'] } }, '*'));
  await page.waitForTimeout(900);
  return page;
}
module.exports = { casos: [
  { nome: 'API: tipo, lojas, ciente, rastreio/reverso e número oficial', rodar: async ({ t }) => {
    const s = ler('reforma-api.ts');
    t.ok(/const LOJA_ENVIO = "loja_ec"/.test(s) && /LOJAS_FORA = \["loja_rj", "loja_of"\]/.test(s), 'envio = Ecommerce; Reforma Joias e Fábrica fora');
    t.ok(/padrao = \["loja_mc", "loja_jb", "loja_jn"\]/.test(s), 'lojas públicas só da Vilaça');
    t.ok(/devolucao\.modo === "retirar" \? devolucao\.lojaId : LOJA_ENVIO/.test(s), 'sem loja escolhida o pedido é do Ecommerce');
    t.ok(/params\.tipo === "fabricacao"/.test(s) && /tipo: v\.tipo/.test(s), 'pedido guarda o tipo');
    t.ok(/p\.responsavel = \{ id: user\.id, nome: order\.vendedora/.test(s) && /vendedora: maiusc\(\(gestaoTotal\(user\) && params\.vendedora\) \|\| por\)/.test(s), 'ciente: a via nasce no nome de quem assumiu (só a gestão troca)');
    t.ok(/op === "registrarEnvioCliente"/.test(s) && /function faltaEnvioCliente/.test(s), 'pendência de código reverso + rastreio');
    t.ok(/WHATS_OFICIAL = "5532988307617"/.test(s) && /status: "cloud_fila"/.test(s) && /enviarOficial\(config, user, row, p/.test(s), 'WhatsApp do pedido pelo número oficial (fila da API da Meta)');
    t.ok(/lojaId === LOJA_ENVIO;/.test(s), 'pedido do Ecommerce aparece para todas as vendedoras');
    t.ok(s.includes('return "APP" + String(numero) + (p && p.tipo === "fabricacao" ? "F" : "S")') && s.includes('const codigoVia = codigo;'), 'código do pedido e da via = APP + número + F ou S');
    t.ok(!/aceitar os termos/.test(s) && !/aceiteTermos/.test(s), 'servidor não exige mais o aceite de LGPD');
    t.ok(/if \(ehFab\(p\)\) return json\(\{ error: "Fabricação não tem peça para receber\." \}/.test(s), 'fabricação não tem check-in de peça');
  } },
  { nome: 'App: início com Serviço e Fabricação, avisos e duas listas separadas', rodar: async ({ browser, t }) => {
    const estado = { chamadas: [], pedido: pedidoBase() };
    const page = await abrirAdmin(browser, estado);
    t.ok(await page.locator('#tab-inicio.active #escServico').isVisible() && await page.locator('#escFabricacao').isVisible(), 'abre na escolha Serviço / Fabricação');
    const av = await page.locator('#inicioAvisos').innerText();
    t.ok(/falta o ciente/i.test(av) && /Fabricações/i.test(av), 'mostra o que espera a vendedora');
    await page.locator('#inicioAvisos .aviso-col').nth(1).locator('.aviso-lin').nth(1).click(); await page.waitForTimeout(500);
    t.igual(await page.locator('#filaTitulo').innerText(), 'Pedidos', 'aba única Pedidos (R-202)'); t.igual(await page.locator('#flTipo').inputValue(), 'fabricacao', 'aviso de Fabricações pré-filtra o tipo');
    const l1 = estado.chamadas.filter(c => c.op === 'listar').pop();
    t.ok(l1 && l1.params.tipo === 'fabricacao' && l1.params.status.join() === 'aprovado', 'lista pede só fabricação (e o status do aviso)');
    await page.evaluate(() => setTab('servicos')); await page.waitForTimeout(400);
    t.igual(await page.locator('#flTipo').inputValue(), 'servico', 'aviso de Serviços pré-filtra o tipo');
    t.ok(estado.chamadas.filter(c => c.op === 'listar').pop().params.tipo === 'servico', 'lista pede só serviço');
    await page.locator('[data-colbtn="aprovado"]').click(); await page.waitForTimeout(200);   // R-202: colunas começam recolhidas
    t.ok(/Aguardando ciente/.test(await page.locator('#lista').innerText()), 'pedido aprovado mostra "Aguardando ciente"');
    await page.locator('#escServico').evaluate(b => b.click()); await page.waitForTimeout(200);
    t.ok(await page.locator('#tab-balcao.active #bNome').isVisible(), 'Serviço abre o lançamento pelo app (sem link do cliente)');
    t.ok(!(await page.locator('#bLoja').innerHTML()).includes('REFORMA'), 'Reforma Joias não aparece nas lojas');
    await page.locator('#escFabricacao').evaluate(b => b.click()); await page.waitForTimeout(300);
    t.ok(await page.locator('#tab-calc.active #fbCriar').count() === 1, 'Fabricação abre a calculadora com "Criar pedido de fabricação"');
    t.igual(page.errosJs.length, 0, 'sem erro de JavaScript: ' + page.errosJs.join(' | '));
    await page.context().close();
  } },
  { nome: 'App: ciente da vendedora, imprimir via e pendência de código reverso + rastreio', rodar: async ({ browser, t }) => {
    const estado = { chamadas: [], pedido: pedidoBase() };
    const page = await abrirAdmin(browser, estado);
    await page.evaluate(() => abrirPedido('ref_1')); await page.waitForTimeout(500);
    t.ok(/Ciente: assumir pedido/.test(await page.locator('#mGerarOS').innerText()), 'aprovado: botão principal é o Ciente');
    t.ok(await page.locator('#mCheckin').count() === 1 && !(await page.locator('#mCheckin').evaluate(b => b.classList.contains('btn-accent'))), 'check-in fica secundário até o ciente');
    await page.locator('#mGerarOS').click(); await page.waitForTimeout(400);
    t.ok(await page.locator('#gVend').evaluate(i => i.readOnly && i.value === 'ANA SOUZA'), 'vendedora = quem deu o ciente (não edita)');
    estado.pedido = pedidoBase({ status: 'os_gerada', statusCalc: 'os_gerada', os: { id: 'o1', codigoVia: 'EC12P', data: '2027-01-05', lojaId: 'loja_ec', vendedora: 'ANA SOUZA' }, responsavel: { nome: 'ANA SOUZA' }, envioCliente: { reverso: '', rastreio: '' }, faltaEnvio: true });
    await page.evaluate(() => abrirPedido('ref_1')); await page.waitForTimeout(500);
    t.ok(await page.locator('#mImprimirVia').isVisible(), 'depois do ciente aparece Imprimir via');
    t.ok(/Pendente/.test(await page.locator('#mEnvioBox').innerText()), 'peça enviada pelo cliente: pendente código reverso + rastreio');
    await page.fill('#mEnvReverso', 'AP123'); await page.fill('#mEnvRastreio', 'AB123456789BR'); await page.locator('#mEnvSalvar').click(); await page.waitForTimeout(400);
    const c = estado.chamadas.find(x => x.op === 'registrarEnvioCliente');
    t.ok(c && c.params.reverso === 'AP123' && c.params.rastreio === 'AB123456789BR', 'grava os dois códigos');
    estado.pedido = pedidoBase({ tipo: 'fabricacao', entrega: { modo: 'nenhuma' } });
    await page.evaluate(() => abrirPedido('ref_1')); await page.waitForTimeout(500);
    t.ok(await page.locator('#mCheckin').count() === 0 && await page.locator('#mGerarOS').count() === 1, 'fabricação: sem check-in de peça, com ciente');
    t.igual(page.errosJs.length, 0, 'sem erro de JavaScript: ' + page.errosJs.join(' | '));
    await page.context().close();
  } },
  { nome: 'Link do cliente: escolhe Serviço ou Fabricação; só marca Vilaça', rodar: async ({ browser, t }) => {
    const env = [];
    const page = await abrir(browser, 'reforma.html', { entrar: false, w: 390, h: 800, servidor: (body) => {
      if (body.op === 'publicInit') return { ok: true, lojas: [{ id: 'loja_mc', nome: 'Marechal', endereco: 'Rua X', horario: '10h' }, { id: 'loja_jn', nome: 'JN' }], servicos: [{ id: 'solda', nome: 'Solda' }], maxItens: 10, metais: ['Ouro amarelo 18k', 'Prata 925'], frete: {}, textos: { titulo: 'Orçamento On Line', subtitulo: 'x', termo: 'termo' } };
      if (body.op === 'publicCriar') { env.push(body.params); return { ok: true, token: 'tk', codigo: 'R00010' }; }
      return undefined; } });
    await page.waitForTimeout(600);
    t.ok(await page.locator('#telaEscolha [data-tipo="servico"]').isVisible() && await page.locator('#telaEscolha [data-tipo="fabricacao"]').isVisible(), 'primeira tela: Serviço ou Fabricação');
    t.ok(/Vilaça Joias/.test(await page.locator('header.top').innerText()) && !/Reforma Joias/.test(await page.locator('body').innerText()), 'marca Vilaça (Reforma Joias não participa)');
    t.ok(await page.locator('header.top a.volta-app[href="/cliente"]').isVisible(), 'botão Voltar leva para vilaca.app/cliente (Felipe, 06/12)');
    await page.locator('#telaEscolha [data-tipo="fabricacao"]').click(); await page.waitForTimeout(300);
    t.ok(!(await page.locator('#blocoChegada').isVisible()), 'fabricação não pergunta como a peça chega');
    // 06/12 (Felipe): "Como funciona" é texto de instrução (sem card) e o ícone não tem moldura branca
    t.ok(await page.locator('.passos li').first().evaluate(e => { const c = getComputedStyle(e); return c.borderTopWidth === '0px' && (c.backgroundColor === 'rgba(0, 0, 0, 0)' || c.backgroundColor === 'transparent'); }), 'passos sem cara de botão');
    t.ok(await page.locator('.logo-badge').evaluate(e => getComputedStyle(e).paddingTop === '0px'), 'ícone preenche o espaço');
    t.ok(/Orçamento On Line/.test(await page.locator('#topTitulo').innerText()), 'título com On Line');
    await page.fill('#fNome', 'Maria Teste'); await page.fill('#fTel', '32999990000');
    await page.fill('#itens textarea[data-f="descricao"]', 'par de alianças retas 4 mm'); await page.selectOption('#itens select[data-f="metal"]', 'Prata 925');
    t.ok(await page.locator('#fTermos').count() === 0 && !/LGPD|autoriza/i.test(await page.locator('#telaForm').innerText()), 'sem caixa de autorização de LGPD (Felipe, 06/12)');
    await page.locator('#btnEnviar').click(); await page.waitForTimeout(500);
    t.ok(env[0] && env[0].tipo === 'fabricacao' && env[0].itens[0].metal === 'Prata 925' && env[0].itens[0].fotos.length === 0 && env[0].devolucao.modo === 'retirar', 'envia fabricação sem exigir foto');
    await page.goto(page.url().split('?')[0] + '?tipo=servico'); await page.waitForTimeout(700);
    t.ok(await page.locator('#blocoChegada').isVisible(), 'serviço pergunta como a peça chega');
    await page.fill('#fNome', 'Maria Teste'); await page.fill('#fTel', '32999990000'); await page.fill('#itens textarea[data-f="descricao"]', 'corrente partida');
    await page.locator('#btnEnviar').click(); await page.waitForTimeout(300);
    t.ok(/foto/i.test(await page.locator('#formErro').innerText()) && env.length === 1, 'serviço continua exigindo foto da peça');
    t.igual(page.errosJs.length, 0, 'sem erro de JavaScript: ' + page.errosJs.join(' | '));
    await page.context().close();
  } },
  { nome: 'Card do ADM com aviso (era do PDV até 16/12)', rodar: async ({ t }) => {
    const i = ler('index.html');
    t.ok(/titulo:'SERVIÇO ON LINE', desc:'Serviço ou fabricação/.test(i), 'card reorganizado');
    t.ok(/grupo==='caixa' && sub==='reforma'\) return __badgeReforma/.test(i) && /resumoAvisos/.test(i), 'card mostra quantos pedidos esperam a loja');
  } },
] };
