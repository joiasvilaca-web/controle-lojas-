/* 29/11 — decisões do Felipe (REGRAS.md R-020 e R-060):
 * 1) Fiado segue o preço do cartão. Só a Venda oferece Fiado; Pedido/Orçamento não podem passar a oferecer Fiado sem a regra do cartão.
 * 2) Pedido: salvar = APROVADO = dispara o WhatsApp; RASCUNHO não dispara. */
module.exports = { casos: [
  { nome: 'Fiado = preço do cartão (Venda liga fiadoPrazo); Pedido/Orçamento não oferecem Fiado como forma', bug: 'Fiado cobrava à vista', rodar: async ({ t, ler }) => {
    t.ok(/CondPag\.fiadoPrazo = true/.test(ler('vendas.html')), 'Venda: Fiado no preço do cartão');
    ['painel-ordens.html', 'orcamentos.html'].forEach(f => {
      const s = ler(f);
      const ofereceFiado = /<option value="__fiado"/.test(s);
      t.ok(!ofereceFiado || /CondPag\.fiadoPrazo = true/.test(s), f + ': se oferecer Fiado, tem de ligar o preço do cartão');
    });
  } },
  { nome: 'Pedido: salvar dispara (APROVADO); rascunho não dispara', bug: '—', rodar: async ({ t, ler }) => {
    const s = ler('painel-ordens.html');
    const i = s.indexOf("getElementById('btnSalvarRascunho').addEventListener");
    t.ok(i > 0, 'botão de rascunho existe');
    const bloco = s.slice(i, s.indexOf("showToast('Rascunho salvo.')", i));
    t.ok(bloco.length > 0 && /status: STATUS\.RASCUNHO/.test(bloco) && !/sendWhatsApp\(/.test(bloco), 'rascunho não chama o envio');
    t.ok(/avisoEnviado = \(await sendWhatsApp\(novaOrdem\)\) === true/.test(s), 'salvar o pedido envia');
  } },
] };
