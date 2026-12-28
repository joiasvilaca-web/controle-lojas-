/* 28/12 (Felipe, REGRAS.md R-397): a seção "Ações de acompanhamento" saiu do Pedido para todos; a lista continua desenhando. */
module.exports = { casos: [
  { nome: 'Pedido (diretoria): sem a seção, lista desenha sem erro; Venda e Orçamento mantêm', rodar: async ({ t, abrir, ler }) => {
    const p = await abrir('painel-ordens.html');
    const r = await p.evaluate(async () => {
      if(window.__renderTabelaOS) window.__renderTabelaOS();
      await new Promise(f => setTimeout(f, 200));
      return { tela: !!document.getElementById('tabelaWrap'), secao: !!document.getElementById('acompanhamentoOS'), texto: /Ações de acompanhamento/.test(document.body.innerText) };
    });
    t.ok(r.tela, 'tela de Lançados abriu'); t.ok(!r.secao && !r.texto, 'sem a seção');
    t.ok(/id="posVendaBox"/.test(ler('vendas.html')) && /Ações de acompanhamento/.test(ler('orcamentos.html')));
  } },
] };
