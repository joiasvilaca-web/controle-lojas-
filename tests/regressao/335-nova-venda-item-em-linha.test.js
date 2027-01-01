/* R-413 (01/01, Felipe): NOVA VENDA — venda ou serviço a cada item, na mesma via; OK vira linha; observação só da via; serviço com peso de entrada
 * obrigatório e sem peso de saída; presente e aro em seção própria (aro só com anel/aliança vendido); sem a pergunta repetida de ajuste cortesia. */
const H = require('../lib/harness');
const PRODS = [
  { id: 'p8', nome: '8 ANEL F1,0 OURO 18K', precoVenda: 1000, vendavel: true, estoquePorLoja: { loja_mc: 3 } },
  { id: 'p9', nome: '9 BRINCO OURO 18K', precoVenda: 500, vendavel: true, estoquePorLoja: { loja_mc: 3 } },
  { id: 's1', nome: '1 - AJUSTE DE ANEL', precoVenda: 60, vendavel: true, tipoProduto: 'Serviço', tipo: 'Serviço', categoria: 'SERVIÇO', estoquePorLoja: {} },
  { id: 's2', nome: '1 - CONSERTO DE RELÓGIO', precoVenda: 60, vendavel: true, tipo: 'Serviço', estoquePorLoja: {} },
  { id: 's3', nome: '1 - BANHO SEM PESO', precoVenda: 30, vendavel: true, tipo: 'Serviço', controleMetal: 'nenhum', estoquePorLoja: {} },
];
const cfg = Object.assign({}, H.cfg, { serviceTypes: [{ id: 'st1', nome: 'SERVIÇO', prazoMinimoDias: 1, maxPorDia: 10 }, { id: 'st2', nome: 'FABRICAÇÃO', prazoMinimoDias: 7, maxPorDia: 10 }] });
const servidor = b => b.op === 'getConfig' ? { ok: true, data: cfg }
  : (b.op === 'selectPage' || b.op === 'selectAll') && b.table === 'produtos_estoque' ? { ok: true, data: PRODS.map(p => ({ id: p.id, payload: p })), fim: true } : undefined;
const abrir = async (browser, arq) => { const p = await H.abrir(browser, arq, { w: 420, servidor }); await p.waitForTimeout(800); if (/unica/.test(arq)) await p.evaluate(() => TelaUnica.abrir('itens')); return p; };
const escolher = async (p, txt) => { const i = p.locator('#itensContainerNova input.prod-ac-input').first(); await i.fill(txt); await p.waitForTimeout(300); await i.press('ArrowDown'); await i.press('Enter'); await p.waitForTimeout(300); };
const ok = async p => { await p.click('#itensContainerNova [data-itadd]'); await p.waitForTimeout(250); };
const linhas = p => p.locator('.venda-item-compact:visible').count();
module.exports = { casos: [
  { nome: 'venda e depois serviço na mesma via', bug: 'R-413: item não virava linha e as perguntas se repetiam', rodar: async ({ t, browser }) => {
    const p = await abrir(browser, 'painel-ordens.html?modo=unica');
    t.igual(await p.locator('.item-tipo label').allInnerTexts().then(a => a.map(x => x.trim()).join('|')), 'Venda|Serviço', 'o item começa por Venda ou Serviço');
    await escolher(p, '9 BRINCO');
    t.ok(!await p.locator('[data-itfield="observacaoItem"]').isVisible() && !await p.locator('[data-itfield="pesoSaida"]').isVisible(), 'sem observação por item e sem peso de saída');
    await ok(p); t.igual(await linhas(p), 1, 'a venda virou linha');
    await p.click('[data-itnovo]'); await p.waitForTimeout(200);
    await p.locator('.item-tipo label', { hasText: 'Serviço' }).click(); await p.waitForTimeout(200);
    await escolher(p, 'AJUSTE DE ANEL');
    t.ok(await p.locator('[data-itfield="pesoEntrada"]').isVisible() && !await p.locator('[data-itfield="pesoSaida"]').isVisible(), 'serviço: peso de entrada aparece, saída não');
    await ok(p); t.igual(await linhas(p), 1, 'serviço sem peso de entrada não confirma');
    await p.fill('[data-itfield="pesoEntrada"]', '2.5'); await ok(p);
    t.igual(await linhas(p), 2, 'com o peso, o serviço vira a segunda linha');
    t.ok(!await p.locator('#crmBlocos').isVisible() && await p.locator('#crmCortesia').innerHTML() === '', 'nada de presente junto do item; sem pergunta repetida de cortesia');
    await p.click('#tuContinuar'); await p.waitForTimeout(200); await p.click('#tuOk'); await p.waitForTimeout(400);
    const txt = await p.locator('#crmBlocos').innerText();
    t.ok(/presente/i.test(txt) && !/Aro/i.test(txt), 'seção do presente sem aro: o anel é do serviço: ' + txt.replace(/\s+/g, ' '));
    await p.locator('[data-m="nao"]').click(); await p.waitForTimeout(200);   // respondeu o presente: abre Observações
    t.ok(await p.locator('#f_infoInterna').isVisible() && await p.locator('#itensContainerNova #crmBlocos').count() === 0, 'observação interna única da via');
    const via = await p.evaluate(() => { let h = ''; const o = window.abrirImpressaoBobina; window.abrirImpressaoBobina = (a, b) => { h = b; };
      const v = { id: 'x', telaUnica: true, itens: TelaUnica.lista(window.__itensHolder.itens), cliente: 'C', lojaId: 'loja_mc', data: '2027-01-10', pagamentos: [], valorTotal: 560, status: 'aguardando', infoInterna: 'DIMINUIR PARA O ARO 18' };
      printOrderBase(v, 'fabrica'); const f = h; printOrderBase(v, 'cliente'); window.abrirImpressaoBobina = o; return { f, c: h }; });
    t.ok(/DIMINUIR PARA O ARO 18/.test(via.f) && !/DIMINUIR PARA O ARO 18/.test(via.c), 'a observação interna sai na via da Fábrica e nunca na do cliente');
    t.igual(p.errosJs.join(), '', 'sem erro de JavaScript'); await p.context().close();
  } },
  { nome: 'anel vendido pergunta o aro; ajuste só com serviço cadastrado; trocar o produto limpa o ajuste', bug: 'R-413: ajuste era texto livre', rodar: async ({ t, browser }) => {
    const p = await abrir(browser, 'painel-ordens.html?modo=unica');
    await escolher(p, '8 ANEL'); await p.click('[data-tudest="ajuste"]'); await p.waitForTimeout(200);
    await p.click('[data-tusrv]'); await p.waitForTimeout(150);
    t.igual(await p.locator('[data-tusrvid] b').allTextContents().then(a => a.join('|')), '1 - AJUSTE DE ANEL|1 - BANHO SEM PESO', 'lista só os serviços do cadastro (relógio fica de fora)');
    await p.fill('[data-tusrv]', 'QUALQUER COISA'); await p.waitForTimeout(150); await ok(p);
    t.igual(await linhas(p), 0, 'texto livre não passa');
    await p.click('[data-tusrv]'); await p.fill('[data-tusrv]', 'AJUSTE'); await p.waitForTimeout(150); await p.locator('[data-tusrvid]').first().dispatchEvent('mousedown'); await p.waitForTimeout(200);
    await ok(p); t.igual(await linhas(p), 0, 'ajuste sem peso de entrada não confirma');
    await p.click('[data-tusem="cortesia"]'); await p.waitForTimeout(150); await p.fill('[data-tuaj] [data-tuf="pesoEntrada"]', '3'); await ok(p);
    t.ok(/AJUSTE DE ANEL\s*Peso de entrada: 3 g\s*Cortesia/.test(await p.locator('.tu-resumo').innerText()), 'a linha resume o ajuste');
    await p.click('#tuContinuar'); await p.waitForTimeout(200); await p.click('#tuOk'); await p.waitForTimeout(400);
    t.ok(/Aro/i.test(await p.locator('#crmBlocos').innerText()), 'anel vendido: pergunta o aro');
    const a = await p.evaluate(() => { const l = TelaUnica.lista(window.__itensHolder.itens), aj = l.find(i => i.ajusteDe);
      return { id: aj.produtoEstoqueId, metal: aj.pesoMetal, cheio: aj.valorCheio, plano: planoConsumoDaOrdem({ telaUnica: true, itens: l, lojaId: 'loja_mc' }).itens.map(i => i.produtoId).join(), sem: TelaUnica.exigePeso({ tipoItem: 'servico', produtoEstoqueId: 's3', produto: '1 - BANHO SEM PESO' }) }; });
    t.ok(a.id === 's1' && a.metal === 'ouro' && a.cheio === 60 && a.plano === 'p8' && a.sem === false, 'ajuste ligado ao cadastro; só a peça sai do estoque; "Não controla metal" não pede peso: ' + JSON.stringify(a));
    await p.click('[data-tusec="itens"] .tu-cab'); await p.click('.venda-item-compact:visible [data-iteditar]'); await p.waitForTimeout(200); await p.click('[data-paclear]'); await p.waitForTimeout(200);
    t.igual(await p.evaluate(() => TelaUnica.lista(window.__itensHolder.itens).length), 0, 'trocar o produto tira o ajuste antigo');
    t.igual(p.errosJs.join(), '', 'sem erro de JavaScript'); await p.context().close();
  } },
  { nome: 'seções recolhidas abrem conforme preenche; 9 liga e desliga o ajuste', bug: 'R-413 (01/01): tela comprida demais', rodar: async ({ t, browser }) => {
    const p = await H.abrir(browser, 'painel-ordens.html?modo=unica', { w: 420, servidor }); await p.waitForTimeout(800);
    const aberta = () => p.evaluate(() => [...document.querySelectorAll('.tu-sec:not(.tu-fechada)')].map(e => e.dataset.tusec).join());
    const visiveis = () => p.locator('.tu-cab:visible b').allTextContents().then(a => a.join('|'));
    t.igual(await aberta() + ' / ' + await visiveis(), 'cliente / Cliente e vendedora|Itens', 'começa no cliente, com os itens recolhidos');
    await p.evaluate(() => { window.__clientePedidoSel = { nome: 'CLIENTE TESTE' }; const s = document.getElementById('f_vendedora'); s.innerHTML = '<option value="V1" selected>VENDEDORA UM</option>'; s.dispatchEvent(new Event('change')); });
    t.ok(await aberta() === 'itens' && /CLIENTE TESTE · VENDEDORA UM/.test(await p.locator('[data-tusec="cliente"] .tu-cab').innerText()), 'cliente e vendedora prontos: recolhe com o resumo e abre os itens');
    await escolher(p, '9 BRINCO'); await p.click('[data-tudest="ajuste"]'); await p.waitForTimeout(150); t.igual(await p.locator('[data-tuaj]').count(), 1, 'Ajuste liga');
    await p.click('[data-tudest="ajuste"]'); await p.waitForTimeout(150); t.ok(await p.locator('[data-tuaj]').count() === 0 && await p.evaluate(() => window.__itensHolder.itens.length === 1 && window.__itensHolder.itens[0].destino === 'leva'), 'tocar de novo desliga e volta a levar hoje');
    await ok(p); const w = (await p.locator('[data-itnovo]').boundingBox()).width; t.ok(w < 200, 'Adicionar item é um botão, não uma barra: ' + w);
    await p.click('[data-itnovo]'); await p.waitForTimeout(150); await p.locator('.item-tipo label', { hasText: 'Serviço' }).click(); await p.waitForTimeout(150); await escolher(p, 'AJUSTE DE ANEL'); await p.fill('[data-itfield="pesoEntrada"]', '2'); await ok(p);
    await p.click('#tuContinuar'); await p.waitForTimeout(150); await p.click('#tuOk'); await p.waitForTimeout(300);
    t.igual(await aberta() + ' / ' + await visiveis(), 'presente / Cliente e vendedora|Itens|Presente|Observações|Agendamento|Pagamento', 'depois de conferir, abre o presente');
    const passos = []; for (let i = 0; i < 3; i++) { await p.locator('.tu-prox:visible').click(); await p.waitForTimeout(150); passos.push(await aberta()); }
    t.igual(passos.join(), 'obs,agenda,pagamento', 'Próximo abre a seguinte e recolhe a anterior');
    await p.locator('[data-tusec="itens"] .tu-cab').click(); t.igual(await aberta(), 'itens', 'tocar em outra seção abre ela e recolhe a atual');
    await p.evaluate(() => { window.__clientePedidoSel = null; }); await p.locator('#btnSalvarOrdem, #btnSolicitarPerm').locator('visible=true').first().click(); await p.waitForTimeout(200);
    t.igual(await aberta(), 'cliente', 'ao lançar faltando o cliente, abre a seção dele');
    t.igual(p.errosJs.join(), '', 'sem erro de JavaScript'); await p.context().close();
  } },
  { nome: 'foto só em serviço e em produto 8 para fabricar', bug: 'R-413 (01/01)', rodar: async ({ t, browser }) => {
    const p = await abrir(browser, 'painel-ordens.html?modo=unica'); const foto = () => p.locator('[data-itfotobtn]:visible').count(); const r = [await foto()];
    await escolher(p, '8 ANEL'); r.push(await foto());
    for (const d of ['leva', 'ajuste', 'fabricar']) { await p.click(`[data-tudest="${d}"]`); await p.waitForTimeout(150); r.push(await foto()); }
    await p.evaluate(() => { window.__itensHolder.itens[0].fotos = ['data:image/png;base64,AA']; }); await p.click('[data-tudest="leva"]'); await p.waitForTimeout(150);
    t.igual(await p.evaluate(() => window.__itensHolder.itens[0].fotos.length), 0, 'saiu de Fabricar: a foto não fica escondida na via');
    await p.click('[data-paclear]'); await p.waitForTimeout(150); await escolher(p, '9 BRINCO'); r.push(await foto()); await p.click('[data-tudest="ajuste"]'); await p.waitForTimeout(150); r.push(await foto());
    await p.locator('.item-tipo label', { hasText: 'Serviço' }).click(); await p.waitForTimeout(150); r.push(await foto());
    t.igual(r.join(), '0,0,0,0,2,0,0,2', 'vazio, 8 sem destino, leva, ajuste, fabricar, 9 leva, 9 ajuste, serviço');
    t.igual(p.errosJs.join(), '', 'sem erro de JavaScript'); await p.context().close();
  } },
  { nome: 'só serviço não mostra a seção do presente', bug: 'R-413', rodar: async ({ t, browser }) => {
    const p = await abrir(browser, 'painel-ordens.html?modo=unica');
    await p.locator('.item-tipo label', { hasText: 'Serviço' }).click(); await p.waitForTimeout(150); await escolher(p, 'AJUSTE DE ANEL'); await p.fill('[data-itfield="pesoEntrada"]', '2'); await ok(p);
    await p.click('#tuContinuar'); await p.waitForTimeout(150); await p.click('#tuOk'); await p.waitForTimeout(300);
    t.ok(!await p.locator('[data-tusec="presente"]').isVisible() && await p.locator('#f_infoInterna').isVisible(), 'pula direto para Observações'); await p.context().close();
  } },
  { nome: 'Pedido antigo não muda', bug: 'escopo: só a Nova venda', rodar: async ({ t, browser }) => {
    const p = await abrir(browser, 'painel-ordens.html');
    await p.evaluate(() => { modoNovaOrdem = true; renderView(); }); await p.waitForTimeout(500);
    await p.locator('.item-tipo label', { hasText: 'Serviço' }).click(); await p.waitForTimeout(200); await escolher(p, 'AJUSTE DE ANEL');
    t.ok(await p.locator('[data-itfield="observacaoItem"]').isVisible() && await p.locator('[data-itfield="pesoSaida"]').isVisible() && /Produto/.test(await p.locator('.item-tipo').innerText()), 'observação do item e peso de saída continuam no Pedido');
    await p.context().close();
  } },
] };
