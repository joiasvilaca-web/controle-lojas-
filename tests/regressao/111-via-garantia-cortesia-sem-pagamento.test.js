/* 04/12 (Felipe, REGRAS.md R-167): via toda em garantia/cortesia não mostra forma de pagamento nem "pagar agora/depois" e salva com valor zero;
   o valor cheio continua guardado (estatísticas). */
module.exports = { casos: [
  { nome: 'Via toda em cortesia/garantia: sem pagamento; volta ao normal se algum item for cobrado', bug: 'via zerada exigia escolher pagar agora/depois e forma de pagamento', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const r = await p.evaluate(() => {
      const box = document.createElement('div'); document.body.appendChild(box);
      const item = (extra) => Object.assign({ id: 'i' + Math.random(), _modo: 'ok', produto: 'X', quantidade: 1, valorUnitario: 100 }, extra);
      window.__itensHolder = { itens: [item({ semCobranca: 'cortesia', valorUnitario: 0, valorCheio: 100 })] };
      const h = { valorTotal: null, pagamentos: [], momentoPagamento: '', emissaoNota: '' };
      mountPagamentos(box, h, () => 'loja_mc');
      const a = { nota: !!box.querySelector('#pagSemCobranca'), radios: box.querySelectorAll('input[name=pagMomento]').length, add: !!box.querySelector('#btnAddPagamento'), momento: h.momentoPagamento, total: h.valorTotal, pags: h.pagamentos.length, nota2: h.emissaoNota, texto: box.innerText };
      window.__itensHolder.itens.push(item({ semCobranca: 'garantia', valorUnitario: 0, valorCheio: 50 })); window.__pagRedraw();
      const b = { texto: box.querySelector('#pagSemCobranca').innerText };
      window.__itensHolder.itens.push(item({}));   // um item cobrado: volta o pagamento normal
      window.__pagRedraw();
      const c = { nota: !!box.querySelector('#pagSemCobranca'), radios: box.querySelectorAll('input[name=pagMomento]').length, momento: h.momentoPagamento, flag: h.semCobranca };
      window.__itensHolder.itens = [item({ semCobranca: 'cortesia', valorUnitario: 0, valorCheio: 100 })];
      const h2 = { valorTotal: 100, pagamentos: [{ formaId: 'pix', valor: 100 }], momentoPagamento: 'na_encomenda', emissaoNota: 'nao' };
      const box2 = document.createElement('div'); document.body.appendChild(box2); mountPagamentos(box2, h2, () => 'loja_mc');
      const d = { nota: !!box2.querySelector('#pagSemCobranca'), pags: h2.pagamentos.length };
      return { a, b, c, d, cheio: window.__itensHolder.itens[0].valorCheio };
    });
    t.ok(r.a.nota && r.a.radios === 0 && !r.a.add, 'cortesia: aparece só o aviso "sem cobrança"; sem Pagar agora/depois e sem forma de pagamento');
    t.ok(/cortesia/.test(r.a.texto) && !/Pagar agora|Adicionar forma/.test(r.a.texto), 'texto do aviso');
    t.ok(r.a.momento === 'na_volta' && r.a.total === 0 && r.a.pags === 0 && r.a.nota2 === 'nao', 'a via fica pronta para salvar: valor 0, sem pagamento, sem nota');
    t.ok(/cortesia e garantia/.test(r.b.texto), 'mistura de cortesia e garantia');
    t.ok(!r.c.nota && r.c.radios === 2 && r.c.momento === '' && r.c.flag === false, 'com um item cobrado, o pagamento normal volta e pede a escolha de novo');
    t.ok(!r.d.nota && r.d.pags === 1, 'via que já recebeu dinheiro não perde o pagamento (segue o bloco normal)');
    t.igual(r.cheio, 100, 'valor cheio do item continua guardado para as estatísticas');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Estatísticas e avisos já tratam via sem cobrança (valorCheio) e a via impressa diz "Sem cobrança"', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html'), p = ler('painel-ordens.html'), a = ler('avisos-core.js');
    t.ok(/valorCheio/.test(d) && /semCobranca === "cortesia"/.test(d), 'dashboard soma o valor cheio de cortesia/garantia');
    t.ok(/every\(it=>it\.semCobranca\)/.test(p) && /every\(function\(it\)\{ return it\.semCobranca; \}\)/.test(a), 'sem aviso de "sem pagamento" para via sem cobrança');
    t.ok(/Sem cobrança \('\+\(order\.itens\.every/.test(p), 'via impressa: "Sem cobrança (cortesia/garantia)" em vez de momento do pagamento');
  } },
] };
