/* 06/12 (Felipe, REGRAS.md R-173): Vilacinha vigia — ao preencher Pedido/Venda/Orçamento, avisa na hora o que fere a regra ou parece errado e mostra o caminho. */
module.exports = { casos: [
  { nome: 'Regras: zerado, desconto alto, cortesia alta, pagamento a mais, telefone, cliente genérico, outra vendedora, edição (tirou pagamento, zerou valor)', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      const it = x => Object.assign({ id: 'i' + Math.random(), _modo: 'ok', produto: '1 - SERVIÇO OURIVESARIA', quantidade: 1, valorUnitario: 100 }, x);
      const R = c => Vigia.regras(c).map(a => a.k.split(':')[0]);
      document.body.insertAdjacentHTML('beforeend', '<input id="tC" value="MARIA SILVA"><input id="tT" value=""><input id="tV" value="TANIA"><input id="tG" value="CLIENTE"><select id="tS"><option value="entregue" selected>e</option></select>');
      const u = { nivel: 'vendedora', nome: 'PATRICIA' };
      return {
        zerado: R({ tela: 'pedido', itens: { itens: [it({ valorUnitario: 0 })] } }),
        cortesiaBaixa: R({ tela: 'pedido', itens: { itens: [it({ valorUnitario: 0, semCobranca: 'cortesia', valorCheio: 50 })] } }),
        cortesiaAlta: R({ tela: 'pedido', itens: { itens: [it({ valorUnitario: 0, semCobranca: 'cortesia', valorCheio: 900 })] } }),
        desconto: R({ tela: 'venda', itens: { itens: [it({ precoOriginal: 1000, valorUnitario: 200 })] } }),
        excede: R({ tela: 'pedido', itens: { itens: [] }, pag: { valorTotal: 100, _excede: 50, pagamentos: [] } }),
        tel: R({ tela: 'pedido', itens: { itens: [] }, campos: { cliente: 'tC', telefone: 'tT' } }),
        gen: R({ tela: 'venda', itens: { itens: [] }, campos: { cliente: 'tG' } }),
        vend: R({ tela: 'venda', itens: { itens: [] }, usuario: u, campos: { vendedora: 'tV' } }),
        entrega: R({ tela: 'pedido-edicao', itens: { itens: [] }, pag: { valorTotal: 300, pagamentos: [{ formaId: 'pt_pix', valor: 100 }] }, campos: { status: 'tS' }, original: { pagamentos: [] } }),
        tirou: R({ tela: 'pedido-edicao', itens: { itens: [] }, pag: { valorTotal: 300, pagamentos: [] }, original: { pagamentos: [{ formaId: 'pt_pix', valor: 300 }] } }),
        zerou: R({ tela: 'pedido-edicao', itens: { itens: [it({ id: 'a', valorUnitario: 0, semCobranca: 'cortesia', valorCheio: 80 })] }, original: { status: 'pronto', itens: [{ id: 'a', valorUnitario: 80 }] } }),
        ok: R({ tela: 'pedido', itens: { itens: [it({})] }, pag: { valorTotal: 100, _excede: 0, pagamentos: [{ formaId: 'pt_pix', valor: 100 }] } }),
      };
    });
    t.ok(r.zerado.includes('zerado'), 'item zerado sem cortesia');
    t.ok(!r.cortesiaBaixa.length && r.cortesiaAlta.includes('cortalta'), 'cortesia normal passa; cortesia em item caro avisa');
    t.ok(r.desconto.includes('desc'), 'desconto acima de 60%');
    t.ok(r.excede.includes('excede'), 'pagamento maior que o total');
    t.ok(r.tel.includes('tel'), 'pedido sem telefone');
    t.ok(r.gen.includes('cliGen'), 'cliente genérico');
    t.ok(r.vend.includes('vend'), 'via no nome de outra vendedora');
    t.ok(r.entrega.includes('entregaSaldo'), 'ENTREGUE com saldo a pagar');
    t.ok(r.tirou.includes('tirouPag'), 'retirou pagamento já lançado');
    t.ok(r.zerou.includes('zerou'), 'item que tinha valor virou cortesia');
    t.igual(r.ok.length, 0, 'via certa: nenhum aviso');
  } },
  { nome: 'Na tela: Vilacinha aparece ao preencher, mostra o caminho, não repete o mesmo aviso e volta se o erro voltar; Conversar abre o chat', bug: 'vendedora tentando burlar sem orientação', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    await p.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<div id="vgRaiz"><input id="vgCampo"></div>');
      window.__vh = { itens: [{ id: 'a', _modo: 'ok', produto: '1 - SERVIÇO CRAVAÇÃO', quantidade: 1, valorUnitario: 50 }] };
      window.__perg = null; window.Copiloto = { perguntarSobre: t => { window.__perg = t; } };
      Vigia.observar({ tela: 'pedido', raiz: document.getElementById('vgRaiz'), itens: __vh, pag: null });
    });
    await p.evaluate(() => { __vh.itens[0].valorUnitario = 0; });
    await p.locator('#vgCampo').fill('x'); await p.waitForTimeout(1300);
    t.igual(await p.locator('#vgBal').count(), 1, 'Vilacinha aparece');
    const txt = await p.locator('#vgBal').innerText();
    t.ok(/valor zerado/i.test(txt) && /CORTESIA ou GARANTIA/.test(txt) && /Caminho/.test(txt), 'explica e mostra o caminho');
    await p.locator('#vgBal [data-vg="ok"]').click(); await p.locator('#vgCampo').fill('xy'); await p.waitForTimeout(1300);
    t.igual(await p.locator('#vgBal').count(), 0, 'não repete o mesmo aviso');
    await p.evaluate(() => { __vh.itens[0].valorUnitario = 70; }); await p.locator('#vgCampo').fill('xyz'); await p.waitForTimeout(1300);
    await p.evaluate(() => { __vh.itens[0].valorUnitario = 0; }); await p.locator('#vgCampo').fill('xyzw'); await p.waitForTimeout(1300);
    t.igual(await p.locator('#vgBal').count(), 1, 'corrigiu e errou de novo: avisa de novo');
    await p.locator('#vgBal [data-vg="falar"]').click(); await p.waitForTimeout(200);
    t.ok(/Por que isso é um problema/.test(await p.evaluate(() => window.__perg || '')), 'Conversar com o Vilacinha leva a pergunta ao chat');
    await p.evaluate(() => document.getElementById('vgRaiz').remove()); await p.locator('body').click(); await p.waitForTimeout(1200);
    t.igual(await p.locator('#vgBal').count(), 0, 'fechou a tela: para de vigiar');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Ligado no Pedido (novo e edição), Venda (nova e edição) e Orçamento; chat no shell', rodar: async ({ t, ler }) => {
    const po = ler('painel-ordens.html'), v = ler('vendas.html'), o = ler('orcamentos.html'), i = ler('index.html'), c = ler('copiloto.js');
    t.ok(/tela:'pedido', raiz/.test(po) && /tela:'pedido-edicao'/.test(po), 'Pedido novo e edição');
    t.ok(/tela:'venda', raiz/.test(v) && /tela:'venda-edicao'/.test(v), 'Venda nova e edição');
    t.ok(/tela:'orcamento'/.test(o), 'Orçamento');
    t.ok(/vigiaConversar/.test(i) && /perguntarSobre/.test(c), 'Conversar abre o chat do Vilacinha no app');
  } },
] };
