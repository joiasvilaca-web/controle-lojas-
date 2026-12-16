/* 16/12 (Felipe): R-349 — aviso "Vias que não foram para a fábrica" e bolinhas dos botões (ENVIAR / RECEBER por loja, loja e fábrica);
   tela do cliente — ordem nova (promoção, redes, cartões, produtos soltos com filtro de tipo, rodapé). */
const H = require('../lib/harness'); const path = require('path'); const fs = require('fs');
const ONTEM = Date.now() - 26 * 3600e3;
const loginComo = nivel => b => { if (b && (b.op === 'login' || b.op === 'validarSessao')) return { ok: true, user: { id: 'u1', nome: 'Ana', apelido: 'Ana', nivel, funcionarioId: 'f1', lojas: ['loja_mc', 'loja_jn'], permissoes: null } }; };
module.exports = { casos: [
  { nome: 'Pedidos: aviso "Vias que não foram para a fábrica" — ficou para trás, virou o dia, some ao enviar; vendedora só vê as dela', bug: 'via aprovada ficava parada na loja sem nenhum aviso', rodar: async ({ browser, t }) => {
    const p = await H.abrir(browser, 'painel-ordens.html', { servidor: loginComo('vendedora') }); await p.waitForTimeout(900);
    await p.evaluate((ontem) => {
      orders.forEach((o, i) => { o.lojaId = 'loja_mc'; o.status = 'entregue'; o.vendedora = 'Ana'; });
      Object.assign(orders[0], { status: 'aguardando', criadoEm: ontem });                                   // virou o dia
      Object.assign(orders[1], { status: 'aguardando', criadoEm: Date.now() - 3600e3 });                     // ficou para trás (envio depois dela)
      Object.assign(orders[2], { status: 'enviado_fabrica', enviadoFabricaEm: Date.now() - 600e3 });         // o envio
      Object.assign(orders[3], { status: 'aguardando', criadoEm: Date.now() - 3600e3, vendedora: 'Bia' });   // de outra vendedora
      Object.assign(orders[4], { status: 'aguardando', criadoEm: ontem, autorizacao: { status: 'pendente' } }); // esperando liberação: fora
      renderView();
    }, ONTEM); await p.waitForTimeout(400);
    const box = p.locator('.av-parada'); t.igual(await box.count(), 1, 'quadro do aviso aparece');
    const txt = await box.innerText();
    t.ok(/MC1P/.test(txt), 'via de ontem entra'); t.ok(/MC2P/.test(txt) && /Ficou para trás/.test(txt), 'via não bipada no último envio entra');
    t.ok(!/MC4P/.test(txt), 'vendedora não vê a via de outra vendedora'); t.ok(!/MC5P/.test(txt), 'via esperando liberação não entra'); t.ok(!/MC3P/.test(txt), 'via enviada não entra');
    t.igual(await box.locator('.av-sp-linha.atrasada').count(), 1, 'fica vermelha depois de 1 dia');
    await p.evaluate(() => { orders[0].status = 'enviado_fabrica'; orders[1].status = 'cancelado'; window.__renderTabelaOS(); }); await p.waitForTimeout(300);
    t.igual(await p.locator('.av-parada').count(), 0, 'some sozinho quando a via é enviada ou cancelada');
    t.igual(p.errosJs.length, 0, 'sem erro de JS: ' + p.errosJs.join(' | ')); await p.context().close();
  } },
  { nome: 'Bolinhas por loja: RECEBER DA FÁBRICA (loja) e RECEBER DAS LOJAS (fábrica) mostram quantas vias devem chegar e quais', bug: 'ninguém via quantas vias estavam a caminho', rodar: async ({ browser, t }) => {
    let p = await H.abrir(browser, 'painel-ordens.html'); await p.waitForTimeout(900);
    await p.evaluate(() => { orders.forEach(o => { o.status = 'entregue'; }); Object.assign(orders[0], { status: 'oficina_pronto', lojaId: 'loja_mc' }); Object.assign(orders[1], { status: 'oficina_pronto', lojaId: 'loja_mc' }); Object.assign(orders[2], { status: 'oficina_pronto', lojaId: 'loja_jn' }); renderView(); }); await p.waitForTimeout(300);
    const b = p.locator('#bolsReceberFab .bol-loja');
    t.igual(await b.count(), 2, 'uma bolinha por loja'); t.igual(await b.nth(0).getAttribute('data-loja'), 'MC', 'MC primeiro'); t.igual(await b.nth(0).getAttribute('data-n'), '2', 'MC: 2 vias'); t.igual(await b.nth(1).getAttribute('data-n'), '1', 'JN: 1 via');
    const dica = await b.nth(0).getAttribute('data-dica'); t.ok(/MC1P/.test(dica) && /MC2P/.test(dica) && /para chegar da fábrica/.test(dica), 'ao passar o mouse mostra os números das vias: ' + dica);
    await b.nth(0).hover(); await p.waitForTimeout(150);
    t.ok(await b.nth(0).evaluate(e => /MC1P/.test(getComputedStyle(e, '::after').content)), 'balão aparece ao passar o mouse');
    await p.context().close();
    p = await H.abrir(browser, 'painel-ordens.html', { servidor: loginComo('oficina') }); await p.waitForTimeout(900);
    await p.evaluate(() => { orders.forEach(o => { o.status = 'entregue'; }); Object.assign(orders[0], { status: 'enviado_fabrica', lojaId: 'loja_jn' }); renderView(); }); await p.waitForTimeout(300);
    const f = p.locator('#bolsFabReceber .bol-loja'); t.igual(await f.count(), 2, 'fábrica: bolinha por loja');
    t.igual(await p.locator('#bolsFabReceber .bol-loja[data-loja="JN"]').getAttribute('data-n'), '1', 'fábrica: 1 via para chegar da JN'); t.ok(await p.locator('#bolsFabReceber .bol-loja[data-loja="MC"]').evaluate(e => e.classList.contains('zero')), 'loja sem via fica apagada');
    t.igual(await p.locator('.av-parada').count(), 0, 'a Fábrica não vê o aviso de via parada na loja'); t.igual(p.errosJs.length, 0, 'sem erro de JS: ' + p.errosJs.join(' | ')); await p.context().close();
  } },
  { nome: 'Avisos (regra única): via parada na loja entra no grupo; impressão que falhou também; nada para a Fábrica', bug: 'aviso só existia na tela de Pedidos', rodar: async ({ t, ler }) => {
    const sb = { window: {} }; require('vm').runInNewContext(ler('avisos-core.js'), sb); const R = sb.window.AvisosCore.regras;
    const agora = Date.parse('2026-12-16T15:00:00-03:00'), o = (x) => Object.assign({ id: 'a', status: 'aguardando', lojaId: 'l1', criadoEm: agora - 3600e3 }, x);
    t.igual(R.viaParadaNaLoja(o({}), {}, agora), '', 'lançada hoje, sem envio: ainda não é aviso');
    t.ok(/Ficou para trás/.test(R.viaParadaNaLoja(o({}), R.ultimoEnvioPorLoja([o({}), { lojaId: 'l1', enviadoFabricaEm: agora - 60e3 }]), agora)), 'envio depois dela: aviso na hora');
    t.ok(/Lançada em/.test(R.viaParadaNaLoja(o({ criadoEm: agora - 30 * 3600e3 }), {}, agora)), 'virou o dia');
    t.ok(/não foi impressa/.test(R.viaParadaNaLoja(o({ viaFabricaFalhou: true }), {}, agora)), 'impressão falhou');
    t.igual(R.viaParadaNaLoja(o({ viaFabricaFalhou: true, viaFabricaImpressaEm: 1 }), {}, agora), '', 'impressa depois: sai');
    t.igual(R.viaParadaNaLoja(o({ criadoEm: 1, autorizacao: { status: 'pendente' } }), {}, agora), '', 'esperando liberação: fora'); t.igual(R.viaParadaNaLoja(o({ criadoEm: 1, status: 'enviado_fabrica' }), {}, agora), '', 'enviada: fora');
    t.ok(/!oficina && R\.viaParadaNaLoja/.test(ler('avisos-core.js')) && /grupo:'Vias que não foram para a fábrica'/.test(ler('avisos-core.js')), 'grupo na Agenda, nunca para a Fábrica');
    t.ok(/titulo:'Vias que não foram para a fábrica'/.test(ler('avisos.html')) && /currentUser\.nivel!=='oficina'/.test(ler('avisos.html')), 'grupo em PAINEL › Avisos');
    const s = ler('painel-ordens.html'); t.ok(/if\(tipoVia === 'fabrica' && r !== false\) try\{ marcarViaFabricaImpressa\(order, true\)/.test(s) && /if\(!oficinaOk\) marcarViaFabricaImpressa\(order, false\)/.test(s), 'marca de impressão da via da fábrica');
  } },
  { nome: 'Tela do cliente: promoção, redes, cartões, produtos soltos com filtro de tipo, rodapé — sem cartões de categoria', bug: 'os cartões (YouTube, grupos, lojas) ficavam no fim e os produtos atrás de cartões de categoria', rodar: async ({ browser, t }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'pt-BR' }); const p = await ctx.newPage(); p.errosJs = []; p.on('pageerror', e => p.errosJs.push(e.message));
    await p.route(/^file:\/\/\/[^/]+\.(js|css|json)$|^file:\/\/\/cli\//, r => { const f = path.join(H.RAIZ, new URL(r.request().url()).pathname); return fs.existsSync(f) && /\.(js|css)$/.test(f) ? r.fulfill({ status: 200, contentType: /css$/.test(f) ? 'text/css' : 'text/javascript', body: fs.readFileSync(f, 'utf8') }) : r.fulfill({ status: 404, body: '' }); });
    const prod = (i, cat) => ({ id: 'p' + i, slug: 'peca-' + i, nome: 'Peça ' + i, preco: 100 + i, disponivel: true, foto: null, categoria: cat, categoriaSlug: cat.toLowerCase() });
    await p.route(/^https?:\/\//, async r => { if (!/functions\/v1\//.test(r.request().url())) return r.fulfill({ status: 200, contentType: 'text/javascript', body: '' });
      let b = {}; try { b = JSON.parse(r.request().postData() || '{}'); } catch (e) { }
      const res = b.op === 'home' ? { ligada: true, promo: { ligada: true, titulo: 'Promo', preco: 'R$ 99' }, redes: [{ tipo: 'instagram', nome: 'Instagram', link: 'https://instagram.com/x' }], categorias: [{ id: 'aneis', nome: 'Anéis', imagem: 'aneis', slugs: ['anel'] }], botoes: {}, lojas: [], live: {} }
        : b.op === 'vitrine' ? { ligada: true, total: 3, categorias: [{ nome: 'Anel', slug: 'anel' }, { nome: 'Brinco', slug: 'brinco' }], produtos: [prod(1, 'Anel'), prod(2, 'Brinco'), prod(3, 'Anel')] } : {};
      await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(res) }); });
    await p.goto('file://' + path.join(H.RAIZ, 'home.html'), { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#compre .prod', { timeout: 8000 }).catch(() => { });
    const ordem = await p.evaluate(() => [...document.querySelectorAll('#raiz > *')].map(e => e.matches('.promo') ? 'promo' : e.matches('.redes3') ? 'redes' : e.matches('.btns') ? 'cartoes' : e.matches('#compre') ? 'produtos' : e.matches('footer') ? 'rodape' : null).filter(Boolean).join(' > '));
    t.igual(ordem, 'promo > redes > cartoes > produtos > rodape', 'ordem da tela');
    t.igual(await p.locator('.fotos .ft').count(), 0, 'sem cartões de categoria'); t.igual(await p.locator('#compre .prod').count(), 3, 'produtos soltos');
    t.igual((await p.locator('.tipos .tipo').allInnerTexts()).join('|'), 'Tudo|Anel|Brinco', 'só o filtro de tipo');
    await p.locator('.tipos .tipo', { hasText: 'Brinco' }).click(); await p.waitForTimeout(150);
    t.igual(await p.locator('#compre .prod').count(), 1, 'filtro mostra só o tipo escolhido'); t.ok(/\/loja\?p=peca-2$/.test(await p.locator('#compre .prod a').first().getAttribute('href')), 'a peça abre na loja (onde escolhe variação)');
    t.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sem rolagem lateral'); t.igual(p.errosJs.length, 0, 'sem erro de JS: ' + p.errosJs.join(' | ')); await ctx.close();
  } },
] };
