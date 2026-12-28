/* 28/12 (Felipe, REGRAS.md R-396): no Pedido, "É presente?" só com Produto e "Ajuste de medida (cortesia)?" só com Serviço. */
module.exports = { casos: [
  { nome: 'blocos seguem o tipo do item; escondido não valida nem grava', rodar: async ({ browser, t, ler }) => {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    await page.setContent('<div id="a"></div><div id="b"></div>');
    await page.addScriptTag({ content: ler('crm-cliente.js') });
    const po = ler('painel-ordens.html'), i = po.indexOf('function pedidoTemTipo('); t.ok(i > 0);
    await page.addScriptTag({ content: po.slice(i, po.indexOf('\n}', i) + 2) });
    const r = await page.evaluate(() => {
      const $ = id => document.getElementById(id), C = window.CrmCliente, vis = () => [/presente\?/.test($('a').textContent), /Ajuste de medida/.test($('b').textContent)].join();
      let itens = [{ tipoItem: 'produto' }], cli = { nome: 'ANA' };
      const vendas = [{ id: 'v1', cliente: 'ANA', data: '2026-12-01', codigoVia: 'MC1V', itens: [{ produto: 'ANEL' }] }];
      C.montarBlocos($('a'), () => itens.filter(x => x.produto), () => pedidoTemTipo(itens, 'produto'));
      C.montarCortesia($('b'), () => cli, () => vendas, () => pedidoTemTipo(itens, 'servico'));
      const o = { novo: vis() };
      document.querySelector('[data-m=presente]').click(); o.exige = C.validar();
      itens = [{ tipoItem: 'servico' }]; C.atualizar(); o.servico = vis(); o.semTrava = C.validar(); o.semPresente = C.dados().presente;
      itens = [{ tipoItem: 'servico', produto: 'AJUSTE' }, { tipoItem: 'produto' }]; C.atualizar(); o.linhaVazia = vis();
      document.querySelector('[data-c="1"]').click(); $('crm_cv').value = 'v1'; $('crm_cv').onchange(); $('crm_cna').value = '17'; $('crm_cna').oninput();
      o.cortesia = (C.dados().cortesia || {}).vendaId;
      C.aoEscolher(null); cli = { nome: 'BIA' }; C.atualizar(); o.outroCliente = C.dados().cortesia;
      cli = { nome: 'ANA' }; itens = [{ tipoItem: 'servico', produto: 'AJUSTE' }, { tipoItem: 'produto', produto: 'ANEL' }]; C.atualizar(); o.misto = vis(); o.volta = (C.dados().presente || {}).modo;
      itens = [{ tipoItem: 'produto', produto: 'ANEL' }]; C.atualizar(); o.produto = vis(); o.semCortesia = C.dados().cortesia;
      return o;
    });
    t.igual(r.novo, 'true,false'); t.ok(/para quem/.test(r.exige));
    t.igual(r.servico, 'false,true'); t.igual(r.semTrava, ''); t.igual(r.semPresente, null);
    t.igual(r.linhaVazia, 'false,true', 'linha vazia não conta'); t.igual(r.cortesia, 'v1');
    t.igual(r.outroCliente, null, 'venda de outro cliente não fica ligada');
    t.igual(r.misto, 'true,true'); t.igual(r.volta, 'presente'); t.igual(r.produto, 'true,false'); t.igual(r.semCortesia, null);
    await ctx.close();
  } },
  { nome: 'o Pedido usa o tipo dos itens; a Venda continua sempre com É presente?', rodar: async ({ t, ler }) => {
    const po = ler('painel-ordens.html');
    t.ok(/pedidoTemTipo\(tempItensHolder\.itens,'produto'\)/.test(po) && /pedidoTemTipo\(tempItensHolder\.itens,'servico'\)/.test(po));
    t.ok(!/pedidoTemTipo/.test(ler('vendas.html')));
  } },
] };
