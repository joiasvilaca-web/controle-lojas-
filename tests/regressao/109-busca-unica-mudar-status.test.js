/* 04/12 (Felipe, REGRAS.md R-164): Pedidos › Lançados com UMA busca só (o resultado aparece na lista, em qualquer data/loja/status)
   e "Mudar status" guiado (acha a via → toca no novo status), passando pelo mesmo caminho da lista (trocarStatusOrdem). */
const salvos = [];
const servidor = b => { if (b.op === 'upsert' || b.op === 'upsertMany') { salvos.push(b.table); return { ok: true, data: [] }; } return undefined; };
module.exports = { casos: [
  { nome: 'Um campo de busca só; digitar mostra os pedidos na lista (até ENTREGUE), sem segunda lista; limpar volta ao quadro', bug: 'dois campos de busca confundindo as vendedoras', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(600);
    t.igual(await p.locator('#bvSecaoPedidos .bv-campo:visible').count(), 1, 'campo "Buscar pedido" visível');
    t.igual(await p.locator('#filtroBusca:visible').count(), 0, '"Filtrar esta lista" não aparece mais');
    t.igual(await p.locator('#quadroOS').count(), 1, 'sem busca: quadro (padrão)');
    await p.locator('#bvSecaoPedidos .bv-campo').fill('maria'); await p.waitForTimeout(500);
    t.igual(await p.locator('.tabela-os tbody tr').count(), 5, 'os 5 pedidos aparecem na lista, inclusive o ENTREGUE');
    t.igual(await p.locator('#quadroOS').count(), 0, 'na busca, sempre em lista (status à mão em cada linha)');
    t.igual(await p.locator('#bvSecaoPedidos .bv-lista:visible').count(), 0, 'sem segunda lista de resultados');
    t.ok(await p.locator('.tabela-os select.status-select').count() >= 4, 'cada linha traz o seletor de status');
    await p.locator('#bvSecaoPedidos .bv-campo').fill('entregue'); await p.waitForTimeout(500);
    t.igual(await p.locator('.tabela-os tbody tr').count(), 1, 'acha também pelo status');
    await p.locator('#btnLimparBuscaOS').click(); await p.waitForTimeout(300);
    t.igual(await p.locator('#bvSecaoPedidos .bv-campo').inputValue(), '', 'Limpar busca esvazia o campo');
    t.igual(await p.locator('#quadroOS').count(), 1, 'e a tela volta ao quadro');
    await p.locator('#bvSecaoPedidos .bv-campo').fill('maria'); await p.waitForTimeout(500);
    await p.evaluate(() => { document.getElementById('filtroServico').dispatchEvent(new Event('input')); }); await p.waitForTimeout(300);   // 04/12 (R-166): a barra de filtros está escondida; o código ainda reage
    t.igual(await p.locator('#bvSecaoPedidos .bv-campo').inputValue(), '', 'mexer num filtro tira a busca (o filtro passa a valer)');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Sem barra de filtros (R-166): só o Buscar; Lista sem busca mostra tudo em andamento', bug: 'filtros confundindo as vendedoras', rodar: async ({ t, abrir }) => {
    for (const nivel of ['diretoria']) {   // vendedora/gerente: sem lista nem colunas (R-168, teste 112)
      const p = await abrir('painel-ordens.html', { ls: { vilaca_modo_os_v2: 'lista' } }); await p.waitForTimeout(500);
      await p.evaluate(n => { currentUser.nivel = n; currentUser.lojas = ['loja_mc']; renderView(); }, nivel); await p.waitForTimeout(400);
      t.igual(await p.locator('.filtros-os:visible, #filtroStatus:visible, #filtroLoja:visible, #filtroData:visible, #btnLimparFiltro:visible').count(), 0, nivel + ': nenhum filtro visível');
      t.igual(await p.locator('#bvSecaoPedidos .bv-campo:visible').count(), 1, nivel + ': o Buscar pedido continua');
      t.igual(await p.locator('.tabela-os tbody tr').count(), 4, nivel + ': Lista mostra os 4 pedidos em andamento (o entregue fica de fora; não filtra por "gerados hoje")');
    }
  } },
  { nome: 'Mudar status guiado: acha a via, toca no status, grava e volta para a próxima', bug: 'difícil localizar a via só para mudar o status', rodar: async ({ t, abrir }) => {
    salvos.length = 0;
    const p = await abrir('painel-ordens.html', { servidor }); await p.waitForTimeout(600);
    await p.locator('#bvSecaoPedidos [data-bv-topo]').click(); await p.waitForTimeout(300);
    await p.locator('#msgBusca').fill('maria'); await p.waitForTimeout(300);
    t.igual(await p.locator('.ms-via').count(), 5, 'lista as vias achadas com o status de cada uma');
    await p.locator('#msgBusca').fill('MC1P'); await p.locator('#msgBusca').press('Enter'); await p.waitForTimeout(300);
    const ops = await p.locator('.ms-opcao').evaluateAll(l => l.map(b => b.dataset.st));
    t.ok(ops.includes('enviado_fabrica') && !ops.includes('aguardando') && !ops.includes('rascunho'), 'código exato + Enter vai direto aos botões; não oferece o status atual nem rascunho');
    await p.locator('.ms-opcao[data-st=enviado_fabrica]').click(); await p.waitForTimeout(1200);
    t.igual(await p.evaluate(() => orders.find(o => o.id === 'o1').status), 'enviado_fabrica', 'status trocado');
    t.ok(salvos.includes('ordens_servico'), 'gravado no banco');
    t.ok(/MC1P agora está em ENVIADO P\/ FÁBRICA/.test(await p.locator('.ms-aviso').innerText()), 'confirma e volta ao campo para a próxima via');
    t.ok(/Status: APROVADO → ENVIADO P\/ FÁBRICA/.test(JSON.stringify(await p.evaluate(() => orders.find(o => o.id === 'o1').historico))), 'histórico da via registra a troca (mesmo caminho da lista)');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Vendedora: a busca acha via de outra loja, mas sem trocar o status dela', bug: 'vendedora trocando status de via de outra loja pela busca', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(600);
    await p.evaluate(() => { currentUser.nivel = 'vendedora'; currentUser.lojas = ['loja_mc']; orders.find(o => o.id === 'o3').lojaId = 'loja_jn'; renderView(); });
    await p.waitForTimeout(400);
    await p.locator('#bvSecaoPedidos .bv-campo').fill('maria'); await p.waitForTimeout(500);
    t.igual(await p.locator('.tabela-os select.status-select[data-id=o3]').count(), 0, 'via de outra loja: só o selo do status');
    t.igual(await p.locator('.tabela-os select.status-select[data-id=o1]').count(), 1, 'via da loja dela: seletor normal');
    t.igual(await p.evaluate(() => { const o = orders.find(x => x.id === 'o3'); return document.querySelectorAll('.tabela-os tbody tr').length && typeof BuscaVias.alvo === 'function' ? BuscaVias.alvo('pedido', o).length > 3 : false; }), true, 'busca usa o mesmo alcance da busca livre (código, cliente, telefone, vendedora, loja, status, data, itens)');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
] };
