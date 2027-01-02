/* 02/01/2027 — R-434: reservar peça da vitrine pelo Orçamento (foto obrigatória, data de término, aviso para tirar a via, tarja preta RESERVA). */
const vm = require('vm');
const { abrir } = require('../lib/harness');
function pega(html, nome) { const i = html.indexOf('function ' + nome + '('); if (i < 0) throw new Error('não achei ' + nome); let d = 0; for (let j = html.indexOf('{', i); j < html.length; j++) { if (html[j] === '{') d++; else if (html[j] === '}') { d--; if (d === 0) return html.slice(i, j + 1); } } }
module.exports = { casos: [
  { nome: 'Orçamento: botão Reservar só em peça de vitrine; foto e data obrigatórias', bug: 'reserva de vitrine não existia no orçamento', rodar: async ({ t, ler }) => {
    const h = ler('orcamentos.html');
    const ctx = { Date }; vm.createContext(ctx);
    vm.runInContext(['itemDeVitrine', 'reservaVitrineDoItem', 'reservaVitrineValendo'].map(n => pega(h, n)).join('\n'), ctx);
    t.ok(ctx.itemDeVitrine({ produtoEstoqueId: 'p1', produto: '9 - ANEL OURO' }) === true, 'código 9 do estoque: pode');
    t.ok(ctx.itemDeVitrine({ produtoEstoqueId: 'p1', produto: '8 - ALIANÇA' }) === false, 'código 8 (fabricar): não pode');
    t.ok(ctx.itemDeVitrine({ produtoEstoqueId: '', produto: '9 - ANEL', avulso: true }) === false, 'item avulso (fora do estoque): não pode');
    const o = { reservasVitrine: [{ produtoEstoqueId: 'p1', codigoVia: 'A', venceEm: '2020-01-01T00:00:00Z' }, { produtoEstoqueId: 'p1', codigoVia: 'B', venceEm: new Date(Date.now() + 86400000).toISOString() }] };
    t.ok(ctx.reservaVitrineDoItem(o, { produtoEstoqueId: 'p1' }).codigoVia === 'B', 'vale a última reserva do item');
    t.ok(ctx.reservaVitrineValendo(o.reservasVitrine[1]) === true && ctx.reservaVitrineValendo(o.reservasVitrine[0]) === false, 'reserva vencida não conta como valendo');
    const f = pega(h, 'abrirReservarVitrine');
    t.ok(/type="file" id="rv_foto" accept="image\/\*" capture="environment"/.test(f), 'campo de foto abre a câmera');
    t.ok(/if\(!fotoDataUrl\)\{ msg\('Tire a foto da joia para reservar\.'\)/.test(f) && /if\(!fim\)\{ msg\('Informe a data em que a reserva termina\.'\)/.test(f), 'sem foto ou sem data não reserva');
    t.ok(/vitrine: true, fotoVitrine: fotoUrl, fimReserva: fim, orcamentoId: o\.id/.test(f), 'manda a reserva de vitrine para o servidor');
    t.ok(/reservaVitrineItemHtml\(o, it, ix\)/.test(h) && /ligarReservaVitrine\(o\);/.test(h), 'o detalhe do orçamento mostra e liga o botão');
    t.ok(/Cupom\.imprimir\(config, 'Reserva', linhas\.join\(''\), r\.codigoVia, 'reservas', Cupom\.tarja \? Cupom\.tarja\('RESERVA'\)/.test(pega(h, 'printReservaVitrine')), 'via sai com a tarja RESERVA no topo');
  } },
  { nome: 'Tarja preta RESERVA é desenho (sai na impressão) e vai no topo da via', bug: 'cor de fundo não sai na impressão térmica', rodar: async ({ t, ler }) => {
    const c = ler('cupom.js');
    const ctx = { window: {}, document: { createElement: () => ({ style: {}, setAttribute() {} }), body: { appendChild() {} } } }; ctx.window.document = ctx.document; vm.createContext(ctx);
    vm.runInContext(c, ctx);
    const tj = ctx.window.Cupom.tarja('RESERVA');
    t.ok(/<svg[^>]*>.*<rect width="300" height="50" fill="#000"\/>.*fill="#fff"[^>]*>RESERVA<\/text><\/svg>/.test(tj), 'retângulo preto com texto branco em SVG');
    t.ok(!/background/.test(tj), 'não depende de cor de fundo');
    t.ok(ctx.window.Cupom.tarja('<b>').includes('&lt;b&gt;'), 'texto escapado');
    t.ok(ctx.window.Cupom.html(ctx.window.Cupom.cfg({}, 'reservas'), 'Reserva', '<div>corpo</div>', 'MC1R', tj).indexOf('cupom-tarja') < ctx.window.Cupom.html(ctx.window.Cupom.cfg({}, 'reservas'), 'Reserva', '<div>corpo</div>', 'MC1R', tj).indexOf('corpo'), 'a tarja vem antes do corpo da via');
    const via = ctx.window.Cupom.html(ctx.window.Cupom.cfg({ impressao: { reservas: { logo: true } } }, 'reservas'), 'Reserva', '<div>corpo</div>', 'MC1R', tj);
    t.ok(via.indexOf('cupom-tarja') > 0 && (via.indexOf('<img') < 0 || via.indexOf('cupom-tarja') < via.indexOf('<img')), 'a tarja fica acima da logo');
    const v = ler('vendas.html'), p = pega(v, 'printReserva');
    t.ok(/Cupom\.tarja\('RESERVA'\)/.test(p) && /Cupom\.imprimir\(config, 'Reserva', linhas\.join\(''\), r\.codigoVia, 'reservas', tarja\)/.test(p), 'a via da Reserva do PDV também sai com a tarja');
  } },
  { nome: 'Servidor: reserva de vitrine exige foto e data; aviso da via só para a vendedora e o gerente; confirmação grava quem tirou', bug: '—', rodar: async ({ t, ler }) => {
    const s = ler('reservas-api.ts');
    t.ok(/const vitrine = !atual && r\.vitrine === true;/.test(s), 'só na criação');
    t.ok(/return json\(\{ error: "Tire a foto da joia para reservar\." \}\)/.test(s) && /return json\(\{ error: "Informe a data em que a reserva termina \(hoje ou depois\)\." \}\)/.test(s), 'foto e data obrigatórias no servidor');
    t.ok(/Date\.parse\(fim \+ "T23:59:59-03:00"\)/.test(s), 'vale até o fim do dia, horário de Brasília');
    t.ok(/viaRetirada: atual \? atual\.viaRetirada : undefined/.test(s), 'a tela não consegue marcar a via como retirada ao salvar');
    t.ok(/startsWith\("9"\)/.test(s), 'continua valendo: só código 9');
    const i = s.indexOf('if (b.op === "viasParaRetirar")'), u = s.indexOf('if (!user) return json({ error: "não autorizado" })');
    t.ok(i > u && u > 0, 'lista só com sessão');
    const bloco = s.slice(i, i + 1500);
    t.ok(/r\.vitrine === true && !r\.viaRetirada && \["vencida", "cancelada"\]\.includes\(situacao\(r\)\)/.test(bloco), 'só reserva de vitrine que acabou e ainda sem confirmação');
    t.ok(/nv === "gerente" \?/.test(bloco) && /nv === "vendedora" \?/.test(bloco) && /: false;/.test(bloco), 'gerente (lojas dele) e vendedora (as dela); os demais não recebem');
    t.ok(/if \(situacao\(r\) === "reservada"\) return json\(\{ error: "A reserva ainda está valendo/.test(s) && /r\.viaRetirada = \{ por: nome, em:/.test(s), 'confirmar só depois que acaba, gravando quem e quando');
    const x = ler('index.html'), m = pega(x, 'mostrarReservasVitrine');
    t.ok(/op:'viasParaRetirar'/.test(m) && /op:'confirmarViaRetirada', id: r\.id/.test(m) && /rotulo:'Já tirei a via', primario:true/.test(m), 'pop-up na tela inicial com a confirmação');
    t.ok((x.match(/\.then\(\(\)=> mostrarReservasVitrine\(\)\)/g) || []).length === 2, 'aparece toda vez que o app abre');
  } },
  { nome: 'Na tela: Reservar aparece só na peça 9, barra sem foto/data, reserva, marca o orçamento e imprime a via', bug: '—', rodar: async ({ t, browser }) => {
    const enviados = [];
    const page = await abrir(browser, 'orcamentos.html', { servidor: (b) => {
      if (b.dataUrl) { enviados.push({ foto: true }); return { url: 'https://drive.test/foto.jpg', fileId: 'f1' }; }
      if (b.op === 'salvar' && b.reserva) { enviados.push(b.reserva); return { ok: true, data: { id: 'res_t1', codigoVia: 'MC7R', venceEm: '2031-03-10T02:59:59.000Z' } }; }
      return undefined; } });
    await page.waitForTimeout(600);
    try {
      await page.evaluate(() => {
        window.__impressoes = []; Cupom.imprimir = function (c, titulo, html, via, tipo, topo) { window.__impressoes.push({ titulo, via, tipo, topo: topo || '', html }); return true; };
        window.__o = { id: 'orc_t1', codigoVia: 'MC5O', cliente: 'MARIA TESTE', telefone: '31999990000', loja: 'MARECHAL', lojaId: 'loja_mc', vendedora: 'TESTE', data: '2031-03-01', validade: '2031-03-20', status: (statusList()[0] || {}).id, valorTotal: 300,
          itens: [{ produto: '9 - ANEL OURO 18K', produtoEstoqueId: 'p9', quantidade: 1, valorUnitario: 200 }, { produto: '8 - ALIANÇA SOB MEDIDA', produtoEstoqueId: 'p8', quantidade: 1, valorUnitario: 100 }] };
        abrirDetalheOrcamento(window.__o);
      });
      t.igual(await page.locator('[data-resvit]').count(), 1, 'um botão Reservar (só na peça 9)');
      await page.locator('[data-resvit]').click();
      await page.locator('#rv_ok').click();
      t.ok((await page.locator('#rv_msg').textContent()).includes('Tire a foto'), 'sem foto: barra e avisa');
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
      await page.locator('#rv_foto').setInputFiles({ name: 'joia.png', mimeType: 'image/png', buffer: png });
      await page.waitForSelector('#rv_previa img');
      await page.locator('#rv_ok').click();
      t.ok((await page.locator('#rv_msg').textContent()).includes('Informe a data'), 'sem data: barra e avisa');
      await page.locator('#rv_fim').fill('2031-03-09');
      await page.locator('#rv_ok').click();
      await page.waitForSelector('[data-resvit-print]', { timeout: 8000 });
      const r = await page.evaluate(() => ({ rv: window.__o.reservasVitrine, hist: (window.__o.historico || []).map(h => h.acao).join(' | '), imp: window.__impressoes, botoes: document.querySelectorAll('[data-resvit]').length, selo: !!Array.from(document.querySelectorAll('.badge')).find(b => b.textContent === 'RESERVA') }));
      const res = enviados.find(x => x.vitrine);
      t.ok(enviados[0] && enviados[0].foto, 'a foto sobe antes de reservar');
      t.ok(res && res.fotoVitrine === 'https://drive.test/foto.jpg' && res.fimReserva === '2031-03-09' && res.orcamentoId === 'orc_t1' && res.itens.length === 1 && res.itens[0].produtoEstoqueId === 'p9' && res.lojaId === 'loja_mc', 'reserva enviada com foto, data, orçamento e só a peça escolhida');
      t.ok(r.rv && r.rv.length === 1 && r.rv[0].reservaId === 'res_t1' && r.rv[0].codigoVia === 'MC7R', 'o orçamento guarda a reserva');
      t.ok(/Peça reservada na vitrine: 9 - ANEL OURO 18K — reserva MC7R até 09\/03\/2031/.test(r.hist), 'histórico do orçamento');
      t.ok(r.botoes === 0 && r.selo, 'item passa a mostrar RESERVA no lugar do botão');
      t.ok(r.imp.length === 1 && r.imp[0].tipo === 'reservas' && r.imp[0].via === 'MC7R' && /<svg/.test(r.imp[0].topo) && />RESERVA<\/text>/.test(r.imp[0].topo) && /Reservada até 09\/03\/2031/.test(r.imp[0].html), 'via impressa com a tarja RESERVA no topo e a data');
      t.igual(page.errosJs.length, 0, 'sem erro de JavaScript: ' + page.errosJs.join(' | '));
    } finally { await page.context().close(); }
  } },
] };
