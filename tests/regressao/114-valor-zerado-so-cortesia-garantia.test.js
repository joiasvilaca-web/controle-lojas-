/* 06/12 (Felipe, REGRAS.md R-170): item com valor zerado só salva como CORTESIA ou GARANTIA; pedido sem item não salva;
   via com item zerado (não cortesia/garantia) ou sem item não vai para ENTREGUE. */
module.exports = { casos: [
  { nome: 'Salvar: item zerado bloqueia (pede cortesia/garantia ou valor); cortesia/garantia e item com valor passam; sem item bloqueia', bug: 'vias entregues com valor zerado e sem pagamento', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const r = await p.evaluate(() => {
      const msgs = []; window.showToast = m => msgs.push(String(m));
      const it = (x) => Object.assign({ id: 'i' + Math.random(), _modo: 'ok', produto: '1 - SERVIÇO OURIVESARIA OURO 18K', quantidade: 1, valorUnitario: 80 }, x);
      const h = (itens) => ({ itens });
      const out = {
        zerado: validarValorItensOs(h([it({ valorUnitario: 0 })])),
        vazio: validarValorItensOs(h([it({ valorUnitario: '' })])),
        cortesia: validarValorItensOs(h([it({ valorUnitario: 0, semCobranca: 'cortesia' })])),
        garantia: validarValorItensOs(h([it({ valorUnitario: 0, semCobranca: 'garantia' })])),
        misto: validarValorItensOs(h([it({}), it({ valorUnitario: 0, semCobranca: 'cortesia' })])),
        cobrado: validarValorItensOs(h([it({})])),
        semItem: validarValorItensOs(h([])),
      };
      const hz = h([it({ valorUnitario: 0 })]); validarValorItensOs(hz); out.abriuItem = hz.itens[0]._modo;
      currentUser.nivel = 'oficina'; out.oficina = validarValorItensOs(h([it({ valorUnitario: 0 })])); currentUser.nivel = 'diretoria';
      return { out, msgs };
    });
    t.igual(r.out.zerado, false, 'valor 0 sem cortesia/garantia: não salva');
    t.igual(r.out.vazio, false, 'valor em branco: não salva');
    t.ok(r.out.cortesia && r.out.garantia && r.out.misto && r.out.cobrado, 'cortesia, garantia, mistura e item cobrado salvam');
    t.igual(r.out.semItem, false, 'pedido sem item não salva');
    t.igual(r.out.abriuItem, 'editar', 'o item zerado abre para corrigir');
    t.ok(r.msgs.some(m => /CORTESIA ou GARANTIA/.test(m) && /entra na estatística/.test(m)), 'mensagem explica: cortesia/garantia ou digite o valor');
    t.ok(r.msgs.some(m => /pelo menos um item/.test(m)), 'mensagem de pedido sem item');
    t.igual(r.out.oficina, true, 'Oficina não é barrada (não lança item nem valor)');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'ENTREGUE: barra via com item zerado ou sem item; libera cortesia/garantia', bug: 'peça entregue sem valor lançado', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const r = await p.evaluate(async () => {
      const msgs = []; window.showToast = m => msgs.push(String(m));
      const it = (x) => Object.assign({ id: 'i' + Math.random(), produto: 'SERVIÇO', quantidade: 1, valorUnitario: 0 }, x);
      return {
        zerado: await bloqueioSaldoEntrega({ itens: [it({})], valorTotal: 0, pagamentos: [] }),
        semItem: await bloqueioSaldoEntrega({ itens: [], valorTotal: 0, pagamentos: [] }),
        cortesia: await bloqueioSaldoEntrega({ itens: [it({ semCobranca: 'cortesia' })], valorTotal: 0, pagamentos: [] }),
        msgs,
      };
    });
    t.igual(r.zerado, true, 'item zerado: não entrega');
    t.igual(r.semItem, true, 'sem item: não entrega');
    t.igual(r.cortesia, false, 'cortesia: entrega');
    t.ok(r.msgs.some(m => /valor zerado/.test(m) && /CORTESIA ou GARANTIA/.test(m)), 'mensagem orienta a corrigir');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
] };
