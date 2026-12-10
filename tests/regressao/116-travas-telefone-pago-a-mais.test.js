/* 06/12 (Felipe, REGRAS.md R-172): pedido sem telefone do cliente não salva; pagamentos acima do total travam (sobra de ouro continua virando crédito). */
module.exports = { casos: [
  { nome: 'Pagamento acima do total marca a via para travar o salvar; sem excesso, não', bug: 'via com pagamento maior que o total (JN186P)', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const r = await p.evaluate(() => {
      const box = document.createElement('div'); document.body.appendChild(box);
      window.__itensHolder = { itens: [{ id: 'a', _modo: 'ok', produto: 'X', quantidade: 1, valorUnitario: 100 }] };
      const h = { valorTotal: 100, pagamentos: [{ formaId: 'pt_pix', valor: 150, pessoa: 'PF' }], momentoPagamento: 'na_encomenda', emissaoNota: 'nao' };
      mountPagamentos(box, h, () => 'loja_mc');
      const excede = h._excede;
      h.pagamentos = [{ formaId: 'pt_pix', valor: 100, pessoa: 'PF' }]; window.__pagRedraw();
      return { excede, depois: h._excede };
    });
    t.ok(r.excede > 0, 'pagamento acima do total fica marcado (' + r.excede + ')');
    t.igual(r.depois, 0, 'acertado, libera');
  } },
  { nome: 'Salvar pedido: trava telefone vazio e pagamento acima do total; trava aparece no código de salvar (novo e edição)', rodar: async ({ t, ler }) => {
    const s = ler('painel-ordens.html');
    t.ok(/Telefone do cliente é obrigatório\. Cadastre o celular/.test(s), 'pedido novo sem telefone não salva');
    t.ok(/Telefone do cliente é obrigatório\. Preencha o DDD/.test(s), 'edição sem telefone não salva');
    t.ok(/tempPagHolder && tempPagHolder\._excede > 0/.test(s) && /editPagHolder && editPagHolder\._excede > 0/.test(s), 'pagamento acima do total trava no novo e na edição');
    t.ok(/if\(exOuro && exOuro\.ok\) holder\._excede = 0/.test(s), 'sobra do ouro (vira crédito) não trava');
    t.ok(/PendCorr\.podeLancar\(gatewayCall, currentUser, alert, 'pedido'\)/.test(s) && /PendCorr\.podeLancar\(gatewayCall, currentUser, alert, MODO_RESERVA/.test(ler('vendas.html')), 'trava de pendências em Pedido e Venda/Reserva');
  } },
] };
