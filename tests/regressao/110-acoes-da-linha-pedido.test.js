/* 04/12 (Felipe, REGRAS.md R-165): linha do pedido com os botões à vista (sem os 3 pontinhos); vendedora e gerente sem
   Devolver item e sem Excluir pedido; Histórico da via dentro da via (Ver detalhes / Editar). */
async function comNivel(abrir, nivel, w) {
  const p = await abrir('painel-ordens.html', { w: w || 1300, ls: { vilaca_modo_os_v2: 'lista' } }); await p.waitForTimeout(500);
  await p.evaluate(n => { currentUser.nivel = n; currentUser.lojas = ['loja_mc']; renderView(); const h = document.getElementById('filtroHoje'); h.checked = false; h.dispatchEvent(new Event('input')); }, nivel);
  await p.waitForTimeout(400);
  await p.locator('#btnBuscarViaPed').click(); await p.waitForTimeout(250);   // 16/12 (R-358): a busca fica no popup do BUSCAR VIA
  await p.locator('#bvSecaoPedidos .bv-campo').fill('maria'); await p.locator('#bvSecaoPedidos .bv-campo').press('Enter'); await p.waitForTimeout(500);   // R-168: vendedora/gerente só veem a lista ao buscar
  return p;
}
const acoes = p => p.evaluate(() => { const tr = document.querySelector('.tabela-os tbody tr'); const tem = s => !!tr.querySelector(s);
  return { ver: tem('td.acoes .acoes-linha > [data-view]'), mail: tem('td.acoes .acoes-linha > [data-mail]'), retirada: tem('td.acoes .acoes-linha > [data-retirada]'), wa: tem('td.acoes .acoes-linha > [data-wa]'),
    editar: tem('[data-edit]'), imprimir: tem('[data-print]'), menu: tem('.menu-mais'), devolver: tem('[data-devitem]'), excluir: tem('[data-del]'), historico: tem('[data-hist]') }; });
module.exports = { casos: [
  { nome: 'Vendedora e gerente: tudo à vista, sem 3 pontinhos, sem Devolver item e sem Excluir pedido', bug: 'botões escondidos nos 3 pontinhos; vendedora/gerente com Devolver item', rodar: async ({ t, abrir }) => {
    for (const nivel of ['vendedora', 'gerente']) {
      const p = await comNivel(abrir, nivel); const a = await acoes(p);
      t.ok(a.ver && a.mail && a.retirada && a.wa && a.editar && a.imprimir, nivel + ': Ver, WhatsApp, e-mail, Retirada, Editar e Imprimir visíveis na linha');
      t.ok(!a.menu && !a.devolver && !a.excluir, nivel + ': sem 3 pontinhos, sem Devolver item, sem Excluir pedido');
      t.ok(!a.historico, nivel + ': Histórico da via não fica mais na linha');
      t.igual(await p.evaluate(() => { const w = document.getElementById('tabelaWrap'); return w.scrollWidth - w.clientWidth; }), 0, nivel + ': a lista cabe na tela (status não fica coberto)');
      t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
    }
  } },
  { nome: 'Diretoria: botões à vista e 3 pontinhos só com Devolver item e Excluir pedido', rodar: async ({ t, abrir }) => {
    const p = await comNivel(abrir, 'diretoria'); const a = await acoes(p);
    t.ok(a.ver && a.mail && a.retirada && a.wa, 'Ver, WhatsApp, e-mail e Retirada visíveis');
    t.ok(a.menu && a.devolver && a.excluir && !a.historico, 'menu só com Devolver item e Excluir pedido');
    t.igual(await p.evaluate(() => document.querySelectorAll('.tabela-os tbody tr .menu-mais-lista')[0].querySelectorAll('button').length), 2, 'dois itens no menu');
  } },
  { nome: 'Histórico da via dentro da via: aparece e funciona em Ver detalhes (só leitura) e em Editar', bug: 'histórico só pelos 3 pontinhos', rodar: async ({ t, abrir }) => {
    const p = await comNivel(abrir, 'vendedora');
    await p.locator('.tabela-os tbody tr').first().locator('[data-view]').click(); await p.waitForTimeout(900);
    t.igual(await p.locator('#btnHistoricoVia:visible:enabled').count(), 1, 'Ver detalhes: botão Histórico da via ligado (o resto fica só leitura)');
    await p.locator('#btnHistoricoVia').click(); await p.waitForTimeout(600);
    t.igual(await p.locator('.rt-ov').count(), 1, 'abre o histórico por cima da via');
    await p.evaluate(() => { document.querySelectorAll('.rt-ov').forEach(e => e.remove()); closeModal(); }); await p.waitForTimeout(300);
    await p.locator('.tabela-os tbody tr').first().locator('[data-edit]').click(); await p.waitForTimeout(900);
    t.igual(await p.locator('#btnHistoricoVia:visible:enabled').count(), 1, 'Editar: botão Histórico da via presente');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
] };
