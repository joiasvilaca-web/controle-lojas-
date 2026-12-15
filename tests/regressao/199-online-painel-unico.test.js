/* R-273 (12/12, Felipe): Vilaça On Line bloco 8 — painel único dos serviços on line (fila única + abrir), desligado até ele mandar. */
const { abrir } = require('../lib/harness');
const INIT = (gestao) => ({ ok: true, user: { id: 'u1', nome: 'ANA', nivel: gestao ? 'gerente' : 'vendedora', lojas: ['loja_mc'] }, gestao, lojaEnvio: 'loja_ec', whatsappNumero: '5532988307617',
  lojas: [{ id: 'loja_mc', nome: 'MARECHAL' }, { id: 'loja_ec', nome: 'ECOMMERCE' }], lojasPublicas: [], serviceTypes: [], servicos: [], config: {}, frete: {} });
const FILA = { ok: true, contadores: { alerta: 1, agenda: 0, nota: 1, etiqueta: 0, postar: 0, retirada: 1, fabrica: 2 }, pendentes: 3, gestao: false, live: { titulo: 'Live', pagando: 1, fila: 2 },
  itens: [ { id: 'p-nota', numero: 11, cliente: '<img src=x onerror=window.__xss=1>', loja: 'loja_mc', cod: 'nota', texto: 'Falta anexar a nota fiscal', desde: '2026-12-10T10:00:00Z' },
           { id: 'p-alerta', numero: 12, cliente: 'Bia', loja: 'loja_ec', cod: 'alerta', texto: 'ALERTA da adquirente', desde: '2026-12-12T10:00:00Z' },
           { id: 'p-ret', numero: 13, cliente: 'Carla', loja: 'loja_mc', cod: 'retirada', texto: 'Pronto para retirada na loja', desde: '2026-12-11T10:00:00Z' } ] };
const PEDS = (gestao) => ({ ok: true, gestao, pedidos: [
  { id: 'p-nota', numero: 11, status: 'pago', loja: 'loja_mc', cliente: 'Ana Maria', total: 500, itens: [{ nome: 'Anel', quantidade: 1 }], envio: { tipo: 'correios' }, nota: { numero: null, arquivo: false, chave: false }, via: null, situacao: { cod: 'nota', texto: 'Falta anexar a nota fiscal' } },
  { id: 'p-ret', numero: 13, status: 'pago', loja: 'loja_mc', cliente: 'Carla', total: 300, itens: [{ nome: 'Brinco', quantidade: 1 }], envio: { tipo: 'retirada' }, nota: { numero: null, arquivo: false, chave: false }, via: null, situacao: { cod: 'retirada', texto: 'Pronto para retirada na loja' } } ] });
function servidor(estado, o) {
  return (body) => {
    estado.chamadas.push(body);
    if (body.op === 'init') return INIT(o.gestao);
    if (body.op === 'resumo' || body.op === 'resumoAvisos') return { ok: true, servico: { novos: 1, ciente: 0, envio: 0 }, fabricacao: { novos: 0, ciente: 0, envio: 0 }, total: 1 };
    if (body.op === 'listar') return { ok: true, pedidos: [{ id: 's1', codigo: 'MC7S', status: 'novo', lojaId: 'loja_mc', criadoEm: '2026-12-09T10:00:00Z', cliente: { nome: 'DORA SILVA' }, tipo: 'servico', nItens: 1, nAprovados: 0, resumo: 'Solda' }, { id: 's2', codigo: 'MC8S', status: 'os_gerada', lojaId: 'loja_mc', criadoEm: '2026-12-09T10:00:00Z', cliente: { nome: 'EVA' }, tipo: 'servico', nItens: 1, nAprovados: 1, resumo: 'Solda' }] };
    if (body.op === 'config') return { ok: true, ligada: o.painel, painel: o.painel };
    if (body.op === 'painel_fila') return o.painel ? FILA : { error: 'Vilaça On Line está desligado' };
    if (body.op === 'ped_listar') return PEDS(o.gestao);
    if (body.op === 'admInit') return { ok: true, promos: [] };
    if (body.op === 'admPedidos') return { ok: true, pedidos: [] };
    return undefined;
  };
}
async function entrar(browser, o) {
  const estado = { chamadas: [] };
  const page = await abrir(browser, 'reforma-admin.html', { entrar: false, servidor: servidor(estado, o) });
  await page.evaluate(() => { window.__msgs = []; const pm = window.parent.postMessage.bind(window.parent); window.parent.postMessage = (m, x) => { window.__msgs.push(m); return pm(m, x); }; });
  await page.evaluate(() => window.postMessage({ type: 'auth', user: { id: 'u1', nome: 'ANA', senha: 's', lojas: ['loja_mc'] } }, '*'));
  await page.waitForTimeout(1100);
  return { page, estado };
}
module.exports = { casos: [
{ nome: 'R-273: servidor — painel atrás da chave, por loja, nota/etiqueta só gestão, Promoção intocada', bug: 'vendedora vendo pedido de outra loja ou gerando etiqueta; painel funcionando desligado', rodar: async ({ t, ler }) => {
  const a = ler('online-api.ts');
  t.ok(/const opPainel = op === "config" \|\| op === "painel_fila" \|\| \(typeof op === "string" && \(op\.startsWith\("ped_"\) \|\| op\.startsWith\("postagem_"\)\)\)/.test(a) && /podeSite\(user\) \|\| \(opPainel && podeReforma\(user\)\)/.test(a), 'card On Line (módulo reforma) só alcança config, painel_fila, ped_* e postagem_* (R-281); campanhas e lives seguem só com SITE');
  t.ok(a.indexOf('if (!ch.painel) return json') < a.indexOf('if (opPainel) return await opPed('), 'tudo atrás da chave painel');
  t.ok(/lojas: user\.nivel === "diretoria" \? null : lojasDaSessao\(user, senha\)/.test(a) && /q = q\.in\("loja_id", ac\.lojas\)/.test(a) && /if \(!ac\.lojas\.length\) return \[\]/.test(a), 'diretoria vê tudo; os outros só as suas lojas (e a extra da sessão)');
  t.ok(/if \(ac\.lojas && !ac\.lojas\.includes\(String\(p\.loja_id\)\)\) return json\(\{ error: "Este pedido é de outra loja\." \}, 403\)/.test(a), 'ação em pedido de outra loja é recusada');
  t.ok(/const SO_GESTAO = \["ped_nota", "ped_nota_chave", "ped_etiqueta", "ped_postado", "ped_etiqueta_pdf", "ped_etiqueta_impressa", "ped_cancelar", "ped_nota_cancelada", "ped_nota_xml"\]/.test(a) && /SO_GESTAO\.includes\(op\) && !ac\.gestao/.test(a) && a.indexOf('SO_GESTAO.includes(op) && !ac.gestao') < a.indexOf('if (op === "ped_nota")'), 'nota, etiqueta e postado só gerência/diretoria');
  const fila = a.slice(a.indexOf('if (op === "painel_fila")'), a.indexOf('if (op === "ped_listar")'));
  t.ok(/split\(\/\\s\+\/\)\[0\]/.test(fila) && !/telefone|cpf|email|endereco/i.test(fila), 'fila leva só o 1º nome da cliente');
  t.ok(/if \(ac\.site\)/.test(fila), 'live só para quem tem o SITE');
  const lista = a.slice(a.indexOf('if (op === "ped_listar")'), a.indexOf('if (SO_GESTAO.includes(op)'));
  t.ok(!/codigoRetirada/.test(lista) && !/codigoRetirada/.test(fila), 'o código de retirada nunca vai para a tela da equipe');
  const trecho = a.slice(a.indexOf('type Acesso'), a.indexOf('// ==== R-294 HOME INÍCIO'));
  t.ok(!/whatsapp|gmail|send-email|disparo|evolution/i.test(trecho.replace(/chamarCheckout/g, '')), 'painel não manda mensagem');
  t.ok(!/painel_fila|online-api/.test(ler('promo-api.ts')), 'promo-api (produção) intocada');
} },
{ nome: 'R-273: chave desligada — Início idêntico (sem painel, sem aba, sem fila)', bug: 'painel novo aparecendo antes do Felipe mandar', rodar: async ({ browser, t }) => {
  const { page, estado } = await entrar(browser, { painel: false, gestao: true });
  t.igual(await page.locator('#tab-inicio .page-title').innerText(), 'Serviço On Line', 'título como antes');
  t.ok(await page.locator('#olFilaBar:visible').count() === 0 && await page.locator('#olColLoja').count() === 0, 'sem fila e sem coluna Loja On Line');
  const tabs = await page.evaluate(() => (window.__msgs.find(m => m && m.type === 'tabs') || {}).tabs || []);
  t.ok(tabs.some(x => x.id === 'inicio' && x.label === 'Painel') && !tabs.some(x => x.id === 'lojaol') && !(await page.evaluate(() => pedSegs().some(x => x[0] === 'produtos'))), 'abas R-342 (Painel · Pedidos · Cadastrar · Configurações); Produtos só com a chave');
  t.ok(!estado.chamadas.some(c => c.op === 'painel_fila'), 'nem pergunta a fila ao servidor');
  await page.evaluate(() => setTab('lojaol')); await page.waitForTimeout(200);
  t.ok(!estado.chamadas.some(c => c.op === 'ped_listar'), 'aba Loja On Line não carrega desligada');
  t.igual(page.errosJs.length, 0, 'sem erro de JavaScript: ' + page.errosJs.join(' | '));
  await page.context().close();
} },
{ nome: 'R-273: chave ligada — contadores, fila só ao tocar, alerta primeiro, Abrir leva à tela certa', bug: 'lista carregando sozinha, fora de ordem ou nome virando HTML', rodar: async ({ browser, t }) => {
  const { page, estado } = await entrar(browser, { painel: true, gestao: false });
  t.igual(await page.locator('#tab-inicio .page-title').innerText(), 'On Line', 'título On Line');
  const tabs = await page.evaluate(() => (window.__msgs.find(m => m && m.type === 'tabs') || {}).tabs || []);
  t.ok(tabs.some(x => x.id === 'inicio' && x.label === 'Painel') && tabs.some(x => x.id === 'pedidos') && await page.evaluate(() => pedSegs().some(x => x[0] === 'produtos')), 'abas Painel e Pedidos (botão Produtos = Loja On Line) — R-342');
  const col = await page.locator('#olColLoja').innerText();
  t.ok(/Loja On Line/i.test(col) && /Falta anexar a nota fiscal\s*1/.test(col) && /Pronto para retirada\s*1/.test(col) && /Na fábrica[^0-9]*2/.test(col), 'coluna Loja On Line com contadores: ' + col.replace(/\n/g, ' | '));
  t.ok(/Ao vivo agora — 1 pagando, 2 na fila/.test(await page.locator('#olColLive').innerText()), 'coluna Live');
  t.ok(await page.evaluate(() => window.__msgs.some(m => m && m.type === 'reformaResumo' && m.total === 4)), 'bolinha do card soma serviço (1) + loja on line (3)');
  t.ok(await page.locator('#olFila:visible').count() === 0 && !estado.chamadas.some(c => c.op === 'listar'), 'a fila NÃO carrega sozinha');
  await page.click('#olFilaVer'); await page.waitForTimeout(700);
  const linhas = await page.locator('#olFila .ol-lin').allInnerTexts();
  t.igual(linhas.length, 5, 'serviço novo + 3 da loja + live (via já gerada e Promoção sem gestão ficam fora): ' + linhas.length);
  t.ok(/ALERTA da adquirente/.test(linhas[0]) && /MC7S/.test(linhas[1]) && /#11/.test(linhas[2]), 'alerta primeiro, depois o mais antigo');
  t.ok(!estado.chamadas.some(c => c.op === 'admPedidos'), 'vendedora não puxa a Promoção');
  t.ok(await page.evaluate(() => !window.__xss) && /<img src=x/.test(linhas[2]), 'nome da cliente não vira HTML');
  await page.locator('#olFila [data-ol-or="loja"]').click(); await page.waitForTimeout(150);
  t.igual(await page.locator('#olFila .ol-lin').count(), 3, 'filtro por origem');
  await page.locator('#olFila .ol-lin', { hasText: '#11' }).locator('[data-ol-ab]').click(); await page.waitForTimeout(600);
  t.ok(await page.locator('#tab-lojaol.active').count() === 1 && estado.chamadas.some(c => c.op === 'ped_listar' && c.somentePendentes === true), 'Abrir leva à aba Loja On Line, só pendentes');
  t.ok(await page.locator('#olPedBox [data-po="nota"]').count() === 0 && await page.locator('#olPedBox [data-po="etiqueta"]').count() === 0 && await page.locator('#olPedBox [data-po="retirada"]').count() === 1, 'vendedora: sem nota/etiqueta, com Confirmar retirada');
  t.igual(page.errosJs.length, 0, 'sem erro de JavaScript: ' + page.errosJs.join(' | '));
  await page.context().close();
  const g = await entrar(browser, { painel: true, gestao: true });
  await g.page.evaluate(() => setTab('lojaol')); await g.page.waitForTimeout(500);
  t.ok(await g.page.locator('#olPedBox [data-po="nota"]').count() === 1, 'gestão vê Anexar nota');
  await g.page.context().close();
} },
{ nome: 'R-273: shell — card vira ON LINE só com a chave; aba saiu do SITE', bug: 'nome do card mudando com o On Line desligado', rodar: async ({ t, ler }) => {
  const i = ler('index.html');
  t.ok(/function aplicarCardOnline\(\)\{\s*if\(!__onlinePainel\) return;/.test(i) && /t\.textContent = 'ON LINE'/.test(i), 'rótulo ON LINE só com a chave ligada');
  t.ok(/titulo:'SERVIÇO ON LINE'/.test(i), 'nome padrão do card continua SERVIÇO ON LINE');
  t.ok(/onlineApiShell\('painel_fila'\)/.test(i) && /total \+= Number\(f\.pendentes\)\|\|0/.test(i), 'bolinha soma a Loja On Line');
  t.ok(!/pedon|renderPedOn/.test(ler('site.html')) && /id:'lives', label:'Lives'/.test(ler('site.html')), 'SITE: sem Pedidos on line, Lives continua');
} },
] };
