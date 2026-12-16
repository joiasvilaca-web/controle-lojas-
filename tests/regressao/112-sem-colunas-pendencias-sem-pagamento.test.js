/* 04/12 (Felipe, REGRAS.md R-168): vendedora/gerente não têm colunas nem lista de status — a via se acha só pelo "Buscar pedido".
   16/12 (Felipe, R-358): a pendência segue a regra da Venda — vendedora vê as DELA, gerente as das lojas dela, diretoria/adm todas
   (antes: só vendedora/gerente, pela loja); a busca fica no popup do BUSCAR VIA.
   Sem busca aparecem os cards de PENDÊNCIA (botão "Falar com cliente") e os pedidos SEM PAGAMENTO LANÇADO com valor zerado. */
module.exports = { casos: [
  { nome: 'Vendedora sem busca: sem colunas/lista/alternador; só pendências e sem pagamento; buscar traz a lista', bug: 'vendedoras se perdendo nas colunas de status', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    await p.evaluate(() => {
      currentUser.nivel = 'vendedora'; currentUser.lojas = ['loja_mc']; currentUser.nome = 'Ana'; currentUser.apelido = 'Ana'; currentUser.funcionarioId = 'f1';
      orders.forEach(o => { if (o.status === 'pendencia') o.status = 'aguardando'; o.observacoes = []; o.vendedora = 'Ana'; });
      const o1 = orders.find(o => o.id === 'o1'); o1.status = 'pendencia'; o1.telefone = '11999990000'; o1.lojaId = 'loja_mc';
      const o4 = orders.find(o => o.id === 'o4'); o4.status = 'pendencia'; o4.lojaId = 'loja_mc'; o4.vendedora = 'Bia';
      o4.observacoes = [{ id: 'ob4', origem: 'oficina', nome: 'Oficina', descricao: '[OFICINA] De outra vendedora', criadoEm: Date.now() }];
      o1.observacoes = [{ id: 'ob1', origem: 'oficina', nome: 'Oficina', descricao: '[OFICINA] Pedra solta, falta autorização', criadoEm: Date.now() }];
      const o2 = orders.find(o => o.id === 'o2'); o2.status = 'pendencia'; o2.lojaId = 'loja_mc';
      o2.observacoes = [{ id: 'ob2', origem: 'oficina', nome: 'Oficina', descricao: '[OFICINA] Já resolvida', ciente: true, criadoEm: Date.now() }];
      const o3 = orders.find(o => o.id === 'o3'); o3.status = 'pendencia'; o3.lojaId = 'loja_jn'; o3.vendedora = 'Bia';
      o3.observacoes = [{ id: 'ob3', origem: 'oficina', nome: 'Oficina', descricao: '[OFICINA] Outra loja', criadoEm: Date.now() }];
      renderView();
    }); await p.waitForTimeout(500);
    t.igual(await p.locator('.tabela-card:visible').count(), 0, 'sem lista/colunas de status');
    t.igual(await p.locator('#quadroOS').count(), 0, 'sem quadro');
    t.igual(await p.locator('.modo-os:visible').count(), 0, 'sem alternador Lista/Quadro');
    t.igual(await p.locator('.av-pend-card').count(), 1, 'só a pendência aberta DELA (resolvida, de outra vendedora e de outra loja ficam de fora)');
    t.ok(/Pedra solta/.test(await p.locator('.av-pend-card').innerText()), 'mostra o motivo da Oficina');
    t.igual(await p.locator('.av-pend-card [data-rc=editar]:has-text("Falar com cliente")').count(), 1, 'botão "Falar com cliente"');
    t.igual(await p.locator('#btnBuscarViaPed:visible').count(), 1, 'o BUSCAR VIA continua');
    await p.locator('#btnBuscarViaPed').click(); await p.waitForTimeout(250);
    await p.locator('#bvSecaoPedidos .bv-campo').fill('maria'); await p.locator('#bvSecaoPedidos .bv-campo').press('Enter'); await p.waitForTimeout(500);
    t.ok(await p.locator('.tabela-os tbody tr').count() >= 1, 'buscando, a lista com os resultados aparece');
    t.igual(await p.locator('.av-pend-card').count(), 0, 'buscando, os cards somem');
    await p.locator('#btnLimparBuscaOS').click(); await p.waitForTimeout(300);
    t.igual(await p.locator('.tabela-card:visible').count(), 0, 'limpou: volta sem lista');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Sem pagamento lançado e valor zerado aparece na tela; garantia/cortesia e já pagas ficam de fora', bug: 'vias sem pagamento passando batido', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const info = await p.evaluate(() => {
      currentUser.nivel = 'vendedora'; currentUser.lojas = ['loja_mc'];
      orders.forEach(o => { o.lojaId = 'loja_mc'; });
      const o2 = orders.find(o => o.id === 'o2'); o2.status = 'aguardando'; o2.valorTotal = 0; o2.pagamentos = []; o2.itens = [{ nome: 'Aliança', valor: 100 }];
      const lista = orders.filter(o => !['rascunho', 'cancelado', 'abandonada'].includes(o.status) && semPagamentoLancado(o)).map(o => o.id);
      renderView();
      return lista;
    }); await p.waitForTimeout(500);
    t.ok(info.length > 0, 'há via sem pagamento lançado na base de teste');
    t.igual(await p.locator('.av-sp-linha').count(), info.length, 'cada via sem pagamento lançado vira uma linha');
    if (info.length) t.igual(await p.locator('[data-sp-pagar]').count(), info.length, 'botão para lançar o pagamento em cada uma');
    await p.evaluate(() => { const o = orders.find(x => x.id === 'o1'); o.itens = (o.itens || [{ nome: 'x', valor: 0 }]).map(i => Object.assign({}, i, { semCobranca: 'cortesia' })); o.pagamentos = []; renderView(); }); await p.waitForTimeout(400);
    t.igual(await p.locator('.av-sp-linha:has-text("MC1P")').count(), 0, 'via toda cortesia fica de fora (R-167)');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Diretoria e Oficina seguem com quadro/lista como antes', bug: 'mudança de tela atingindo quem não pediu', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    t.igual(await p.locator('#quadroOS').count(), 1, 'diretoria: quadro');
    await p.evaluate(() => { orders.forEach(o => { o.observacoes = []; if (o.status === 'pendencia') o.status = 'aguardando'; });
      const a = orders.find(o => o.id === 'o1'); a.status = 'pendencia'; a.lojaId = 'loja_mc'; a.observacoes = [{ id: 'x1', origem: 'oficina', descricao: '[OFICINA] A', criadoEm: Date.now() }];
      const b = orders.find(o => o.id === 'o3'); b.status = 'pendencia'; b.lojaId = 'loja_jn'; b.observacoes = [{ id: 'x3', origem: 'oficina', descricao: '[OFICINA] B', criadoEm: Date.now() }]; renderView(); }); await p.waitForTimeout(400);
    t.igual(await p.locator('.av-pend-card').count(), 2, 'diretoria: vê as pendências de todas as lojas (R-358), com o quadro');
    t.igual(await p.locator('#quadroOS').count(), 1, 'diretoria: o quadro continua');
    await p.evaluate(() => { currentUser.nivel = 'oficina'; renderView(); }); await p.waitForTimeout(400);
    t.igual(await p.locator('.av-os').count(), 0, 'oficina: sem os avisos');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
] };
