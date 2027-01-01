/* R-413 (30/12, Felipe): NOVA VENDA — tela única de venda + pedido. Destino por item, ajuste como serviço, conferência antes de salvar,
 * nada para a Fábrica = venda, só a peça de vitrine sai do estoque, Fábrica não recebe peça de vitrine, fechamento por item. */
const vm = require('vm');
const ts = require('typescript');
const H = require('../lib/harness');
const PRODS = [
  { id: 'p8', nome: '8 ANEL F1,0 OURO 18K', precoVenda: 1000, vendavel: true, estoquePorLoja: { loja_mc: 3 } },
  { id: 'p9', nome: '9 BRINCO OURO 18K', precoVenda: 500, vendavel: true, estoquePorLoja: { loja_mc: 3 } },
  { id: 's1', nome: '1 - SERVIÇO OURO SOLDA', precoVenda: 80, vendavel: true, tipoProduto: 'Serviço', tipo: 'Serviço', categoria: 'SERVIÇO', estoquePorLoja: {} },
];
const cfg = Object.assign({}, H.cfg, { serviceTypes: [{ id: 'st1', nome: 'SERVIÇO', prazoMinimoDias: 1, maxPorDia: 10 }, { id: 'st2', nome: 'FABRICAÇÃO', prazoMinimoDias: 7, maxPorDia: 10 }] });
const servidor = chamadas => b => {
  chamadas.push(b);
  if (b.op === 'getConfig') return { ok: true, data: cfg };
  if ((b.op === 'selectPage' || b.op === 'selectAll') && b.table === 'produtos_estoque') return { ok: true, data: PRODS.map(p => ({ id: p.id, payload: p })), fim: true };
  return undefined;
};
module.exports = { casos: [
  { nome: 'destinos, ajuste, conferência, estoque e via da Fábrica', bug: 'regra nova R-413', rodar: async ({ t, browser }) => {
    const p = await H.abrir(browser, 'painel-ordens.html?modo=unica', { w: 420, servidor: servidor([]) });
    await p.waitForTimeout(800); await p.evaluate(() => TelaUnica.abrir('itens'));
    const tela = await p.evaluate(() => ({ titulo: (document.querySelector('.page-title') || {}).textContent, continuar: !!document.getElementById('tuContinuar'),
      pagVisivel: !!(document.getElementById('pagamentoContainerNova') || {}).offsetParent, salvarVisivel: !!(document.getElementById('btnSalvarOrdem') || {}).offsetParent, prods: produtosEstoque.length }));
    t.ok(tela.titulo === 'Lançar via' && tela.continuar && !tela.pagVisivel && !tela.salvarVisivel, 'abre direto em Lançar via, sem pagamento nem salvar antes de conferir: ' + JSON.stringify(tela));
    const inp = p.locator('#itensContainerNova input.prod-ac-input').first();
    await inp.fill('8 ANEL'); await p.waitForTimeout(300); await inp.press('ArrowDown'); await inp.press('Enter'); await p.waitForTimeout(300);
    t.igual(await p.locator('[data-tudest]').allTextContents().then(a => a.join('|')), 'Leva hoje|Ajuste|Fabricar', 'produto 8 mostra os três botões');
    await p.click('#itensContainerNova [data-itadd]'); await p.waitForTimeout(150);
    t.ok(await p.locator('.venda-item-compact').count() === 0, 'sem escolher o destino o OK não confirma');
    await p.click('#tuContinuar');
    t.ok(await p.locator('#tuConfere').count() === 0, 'sem escolher o destino não continua');
    await p.click('[data-tudest="ajuste"]'); await p.waitForTimeout(200);
    t.ok(await p.locator('[data-tuaj] textarea').count() === 0 && await p.locator('[data-tuaj] [data-tusrv]').count() === 1 && await p.locator('[data-tuaj] [data-tusem]').count() === 2, 'ajuste abre o serviço cadastrado (sem texto livre), valor, cortesia e garantia');
    await p.click('[data-tuaj] [data-tusrv]'); await p.waitForTimeout(150);
    t.igual(await p.locator('[data-tusrvid] b').allTextContents().then(a => a.join('|')), '1 - SERVIÇO OURO SOLDA', 'a lista traz os serviços cadastrados');
    await p.locator('[data-tusrvid]').first().dispatchEvent('mousedown'); await p.waitForTimeout(200);
    t.igual(await p.inputValue('[data-tuaj] [data-tuf="valorUnitario"]'), '80', 'o preço vem do cadastro');
    await p.fill('[data-tuaj] [data-tuf="valorUnitario"]', '90'); await p.locator('[data-tuaj] [data-tuf="valorUnitario"]').blur(); await p.waitForTimeout(200);
    await p.fill('[data-tuaj] [data-tuf="pesoEntrada"]', '3.2');
    await p.click('#itensContainerNova [data-itadd]'); await p.waitForTimeout(250);   // um toque só, logo depois de digitar
    t.ok(await p.locator('.item-row').count() === 0 && await p.locator('.venda-item-compact:visible').count() === 1 && await p.locator('[data-itnovo]:visible').count() === 1, 'depois do OK vira uma linha e libera outro item');
    await p.click('#tuContinuar'); await p.waitForTimeout(200);
    const conf = await p.locator('#tuConfere').innerText();
    t.ok(/Vai para a Fábrica: 1 item/.test(conf) && /SERVIÇO OURO SOLDA \(8 ANEL/.test(conf), 'conferência mostra o que vai: ' + conf.replace(/\s+/g, ' '));
    await p.click('#tuOk'); await p.waitForTimeout(300);
    const r = await p.evaluate(() => {
      const itens = window.__itensHolder.itens, l = TelaUnica.lista(itens), peca = l.find(i => i.destino === 'ajuste'), aj = l.find(i => i.ajusteDe);
      const o = { telaUnica: true, itens: l, lojaId: 'loja_mc' };
      return { n: l.length, aj: [aj.tipoItem, aj.valorUnitario, aj.pesoMetal, aj.pesoEntrada], semPeso: pesoMetalDoItem(peca), agendaPeca: classeItemAgenda(peca), agendaAj: classeItemAgenda(aj),
        plano: planoConsumoDaOrdem(o).itens.map(i => i.produtoId), minimo: TelaUnica.minimoHoje(itens, 1090), minimoDesc: TelaUnica.minimoHoje(itens, 981), letra: TelaUnica.tipoDaLetra(itens),
        pag: (TelaUnica.abrir('pagamento'), !!document.getElementById('pagamentoContainerNova').offsetParent), pesoOk: validarPesoEntradaOs({ itens: l }),
        fabr: (() => { const x = { id: 'z', produtoEstoqueId: 'p8', produto: '8 ANEL F1,0 OURO 18K', destino: 'fabricar', quantidade: 1 }; return planoConsumoDaOrdem({ telaUnica: true, itens: [x], lojaId: 'loja_mc' }).itens.length; })() };
    });
    t.ok(r.n === 2 && r.aj[0] === 'servico' && Number(r.aj[1]) === 90 && r.aj[2] === 'ouro' && Number(r.aj[3]) === 3.2, 'o ajuste é um item de serviço ligado à peça: ' + JSON.stringify(r));
    t.ok(r.semPeso === '' && r.agendaPeca === null && r.agendaAj === 'servico' && r.pesoOk === true, 'peça de vitrine fora do peso e da agenda; o ajuste agenda e pesa');
    t.ok(r.plano.join() === 'p8' && r.fabr === 0, 'só a peça de vitrine sai do estoque; fabricação não mexe');
    t.ok(r.minimo === 0 && r.minimoDesc === 0 && r.letra === 'FABRICAÇÃO' && r.pag, 'R-421: peça em ajuste fica pronta depois, não entra no mínimo de hoje; letra P; pagamento aparece depois de conferir');
    const via = await p.evaluate(() => { let html = ''; const orig = window.abrirImpressaoBobina; window.abrirImpressaoBobina = (t, h) => { html = h; };
      const itens = TelaUnica.lista(window.__itensHolder.itens); const o = { id: 'x', telaUnica: true, itens, cliente: 'C', lojaId: 'loja_mc', data: '2027-01-10', pagamentos: [], valorTotal: 1090, status: 'aguardando' };
      printOrderBase(o, 'fabrica'); const fab = html; printOrderBase(o, 'cliente'); window.abrirImpressaoBobina = orig; return { fab, cli: html }; });
    t.ok(/SERVIÇO OURO SOLDA \(8 ANEL/.test(via.fab) && !/>8 ANEL F1,0 OURO 18K x1/.test(via.fab), 'via da Fábrica só com o que é dela');
    t.ok(/FOI PARA A FÁBRICA/.test(via.cli) && !/ENTREGUE HOJE/.test(via.cli), 'via do cliente separa o que saiu hoje do que foi para a Fábrica');
    t.igual(p.errosJs.join(), '', 'sem erro de JavaScript');
    await p.context().close();
  } },
  { nome: 'nada para a Fábrica vira venda; 9 já vem em Leva hoje', bug: 'regra nova R-413', rodar: async ({ t, browser }) => {
    const p = await H.abrir(browser, 'painel-ordens.html?modo=unica', { w: 420, servidor: servidor([]) });
    await p.waitForTimeout(800); await p.evaluate(() => TelaUnica.abrir('itens'));
    const inp = p.locator('#itensContainerNova input.prod-ac-input').first();
    await inp.fill('9 BRINCO'); await p.waitForTimeout(300); await inp.press('ArrowDown'); await inp.press('Enter'); await p.waitForTimeout(300);
    t.ok(await p.locator('[data-tudest]').allTextContents().then(a => a.join('|')) === 'Ajuste' && await p.evaluate(() => window.__itensHolder.itens[0].destino) === 'leva', '9 só tem o botão Ajuste; sem ele, leva hoje');
    await p.locator('#itensContainerNova [data-itadd]').first().click(); await p.waitForTimeout(300);
    await p.evaluate(() => { location.__ = 0; window.__naoNavegar = true; });
    await p.click('#tuContinuar'); await p.waitForTimeout(200);
    t.ok(/Nada vai para a Fábrica/.test(await p.locator('#tuConfere').innerText()), 'conferência avisa que nada vai');
    await p.click('#tuOk'); await p.waitForTimeout(1500);
    t.ok(/vendas\.html/.test(p.url()), 'segue para a Venda: ' + p.url());
    const salvo = await p.evaluate(() => { try { return JSON.parse(sessionStorage.getItem('tuVenda')); } catch (e) { return null; } });
    t.ok(salvo && salvo.itens.length === 1 && salvo.itens[0].produtoEstoqueId === 'p9', 'leva o item escolhido para a venda');
    const v = await H.abrir(browser, 'vendas.html', { w: 420, servidor: servidor([]) });
    await v.waitForTimeout(800);
    await v.evaluate(d => window.postMessage({ type: 'telaUnicaVenda', dados: d }, '*'), salvo);
    await v.evaluate(d => { pendingTelaUnica = d; processarTelaUnicaPendente(); }, Object.assign({ }, salvo, { cliente: { nome: 'CLIENTE TESTE', telefone: '32999990000' }, vendedora: '' }));
    await v.waitForTimeout(500);
    const nv = await v.evaluate(() => ({ itens: (window.__itensHolder.itens || []).filter(i => i.produtoEstoqueId).map(i => [i.produto, Number(i.valorUnitario), i._modo]), cliente: (document.getElementById('v_cliente') || {}).value }));
    t.ok(nv.itens.length >= 1 && nv.itens[0][0] === '9 BRINCO OURO 18K' && nv.itens[0][1] === 500 && nv.cliente === 'CLIENTE TESTE', 'a Venda abre já com o item e o cliente: ' + JSON.stringify(nv));
    t.igual(v.errosJs.join(), '', 'sem erro de JavaScript na Venda');
    await v.context().close(); await p.context().close();
  } },
  { nome: 'fechamento por item e peça de vitrine fora da Fábrica; cartão só fora da produção', bug: 'regra nova R-413', rodar: async ({ t, ler }) => {
    const api = ler('lancamentos-api.ts');
    const src = ts.transpileModule('const nb = (v: any) => Number(v) || 0; const semAcento = (s: any) => String(s || "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toUpperCase().trim();\n'
      + api.slice(api.indexOf('function catDoItemVenda'), api.indexOf('// Mesma lógica de dp.html')), { compilerOptions: { target: 'es2022' } }).outputText;
    const ctx = {}; vm.createContext(ctx); vm.runInContext(src + '\nthis.fatias = fatias;', ctx);
    const f = ctx.fatias({ telaUnica: true, serviceTypeName: 'SERVIÇO', itens: [{ produtoEstoqueId: 'v', quantidade: 1, valorUnitario: 900 }, { avulso: true, tipoItem: 'servico', quantidade: 1, valorUnitario: 100 }] }, 'os', { prods: { v: { tv: 'joiaVilacaOuro' } }, cats: {} });
    t.ok(Math.abs(f.FABRICACAO - 0.9) < 1e-9 && Math.abs(f.SERVICO - 0.1) < 1e-9, '8 conta Fabricação e o ajuste conta Serviço: ' + JSON.stringify(f));
    const ins = ler('insumos-api.ts');
    t.ok(/itemDaFabrica = \(i: any\) => !\(i && \(i\.destino === "leva" \|\| i\.destino === "ajuste"\)\)/.test(ins) && (ins.match(/itemDaFabrica\(i\)|filter\(itemDaFabrica\)/g) || []).length === 2, 'Fábrica (lista e link) não recebe peça de vitrine');
    const ix = ler('index.html'); t.ok(!/location\.hostname!=='vilaca\.app'/.test(ix) && /subs\.includes\('nova'\)\) subs = subs\.filter\(x=>x!=='pdv' && x!=='os'\)/.test(ix), 'NOVA VENDA é o cartão único; Venda e Pedido saem da lista');
    t.ok(/Consultar vendas/.test(ler('tela-unica.js')) && /Acompanhar pedidos/.test(ler('tela-unica.js')), 'consulta das vias por dentro');
    t.ok(/b\.op === "entradaFabricada"/.test(ler('estoque-api.ts')), 'peça fabricada cancelada pronta tem como entrar no estoque');
  } },
] };
