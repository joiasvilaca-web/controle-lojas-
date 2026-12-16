/* 16/12 (Felipe): PDV no celular — nada sai da tela e os botões ficam alinhados (Venda e Pedido). */
const H = require('../lib/harness');
const pr = (id, nome, cod, preco, est, tipo) => ({ id, payload: { id, nome, codigo: cod, codigoInterno: cod, tipoVenda: tipo || 'joiaVilacaOuro', precoVenda: preco, estoquePorLoja: est } });
const PRODS = [pr('p1', '1 - ANEL SOLITÁRIO OURO 18K', 'PRD000101', 2600, { loja_mc: 3 }), pr('p2', '8 BRINCO ARGOLA OURO 18K', 'PRD000102', 1450, { loja_mc: 5 })];
const servidor = b => { if (b && (b.op === 'selectPage' || b.op === 'selectAll') && b.table === 'produtos_estoque') return { ok: true, data: PRODS, fim: true }; };
const dentro = (p, sel) => p.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.offsetParent).every(e => { const r = e.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1; }), sel);
const mesmaLinha = (p, sel) => p.evaluate(s => { const t = [...document.querySelectorAll(s)].filter(e => e.offsetParent).map(e => Math.round(e.getBoundingClientRect().top)); return t.length > 1 && t.every(v => Math.abs(v - t[0]) <= 2); }, sel);
module.exports = { casos: [
  { nome: 'Pedido novo no celular: desconto do item e barra de ações cabem na tela (340 e 390 px)', bug: 'o campo R$ do desconto do item saía da tela (ficava cortado)', rodar: async ({ browser, t }) => {
    for (const w of [340, 390]) {
      const p = await H.abrir(browser, 'painel-ordens.html', { w, h: 800, servidor }); await p.waitForTimeout(1200);
      await p.getByRole('button', { name: /Novo pedido/ }).first().click(); await p.waitForTimeout(1200);
      t.ok(await p.locator('.item-row-desc').count() > 0, 'linha de desconto do item existe (' + w + ')');
      t.ok(await dentro(p, '.item-row-desc > *'), 'desconto do item dentro da tela (' + w + ')');
      t.ok(await dentro(p, '.ped-acoes .btn'), 'botões de ação dentro da tela (' + w + ')');
      t.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sem rolagem lateral (' + w + ')');
      t.ok(await mesmaLinha(p, '.item-row-desc > .btn-ajuste'), 'Desc./Acrés./Cortesia/Garantia na mesma linha (' + w + ')');
      t.ok(await mesmaLinha(p, '#btnLimparOrdem, #btnCancelarPreench, #btnSalvarRascunho'), 'Limpar/Cancelar/Salvar rascunho na mesma linha (' + w + ')');
      t.igual(p.errosJs.length, 0, 'sem erro de JS'); await p.context().close();
    }
  } },
  { nome: 'Pedido (lista) no celular: Buscar ao lado do campo; Mudar status e Entregar lado a lado', bug: 'botões quebravam em linhas de tamanhos diferentes', rodar: async ({ browser, t }) => {
    const p = await H.abrir(browser, 'painel-ordens.html', { w: 390, h: 800 }); await p.waitForTimeout(1200);
    // 16/12 (Felipe, R-357/R-358): a busca fica no popup do BUSCAR VIA e o Cancelar saiu do Pedido
    t.ok(await p.locator('#btnBuscarViaPed').count() === 1 && await dentro(p, '#btnBuscarViaPed, #btnEnviarFabrica, #btnReceberFabrica, #btnNovoPedidoPainel'), 'botões do topo (BUSCAR VIA, Enviar/Receber, Novo pedido) dentro da tela');
    await p.locator('#btnBuscarViaPed').click(); await p.waitForTimeout(300);
    t.ok(await mesmaLinha(p, '.bv-secao > .bv-linha > .bv-campo, .bv-secao > .bv-linha > .bv-b.pri'), 'campo e Buscar na mesma linha');
    t.ok(await mesmaLinha(p, '.bv-secao > .bv-linha > .bv-b.dest'), 'Mudar status e Entregar na mesma linha');
    t.ok(await dentro(p, '#bvPopPed .bv-caixa, #bvPopPed .bv-b, #bvPopPed .bv-campo'), 'popup e botões dentro da tela');
    t.igual(await p.locator('#btnCancelarPedidoPainel').count(), 0, 'sem Cancelar no Pedido');
    await p.context().close();
  } },
  { nome: 'Venda nova no celular: barra de baixo e itens dentro da tela; vendedora e data lado a lado', bug: 'a barra de baixo passava 8 px da largura da tela', rodar: async ({ browser, t }) => {
    for (const w of [340, 390]) {
      const p = await H.abrir(browser, 'vendas.html', { w, h: 800, servidor }); await p.waitForTimeout(1200);
      await p.getByRole('button', { name: /Nova venda/ }).first().click(); await p.waitForTimeout(1200);
      t.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sem rolagem lateral (' + w + ')');
      t.ok(await dentro(p, '.pdv-barra, .pdv-barra .btn, .item-row-desc > *'), 'barra e desconto dentro da tela (' + w + ')');
      t.ok(await mesmaLinha(p, '.pdv-barra-acoes .btn'), 'Limpar/Cancelar/Lançar na mesma linha (' + w + ')');
      t.ok(await mesmaLinha(p, '#v_vendedora, #v_data'), 'vendedora e data lado a lado (' + w + ')');
      t.ok(await p.evaluate(() => [...document.querySelectorAll('.pdv-barra .btn')].every(b => b.getBoundingClientRect().height >= 43.5)), 'botões com 44 px de toque (' + w + ')');
      await p.context().close();
    }
  } },
] };
