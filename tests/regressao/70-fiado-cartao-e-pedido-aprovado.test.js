/* 29/11 — decisões do Felipe (REGRAS.md R-020 e R-060; R-384 em 18/12 mudou o preço):
 * 1) Fiado segue o preço À VISTA (R-384; antes, cartão). Só a Venda oferece Fiado; Pedido/Orçamento não podem passar a oferecer Fiado sem a regra do cartão.
 * 2) Pedido: salvar = APROVADO = dispara o WhatsApp; RASCUNHO não dispara. */
module.exports = { casos: [
  { nome: 'Fiado = preço À VISTA (R-384 mudou a R-020); Pedido/Orçamento não oferecem Fiado como forma', bug: 'Fiado cobrava o preço do cartão depois da R-384', rodar: async ({ t, ler }) => {
    const v = ler('vendas.html');
    t.ok(/CondPag\.fiadoPrazo = false/.test(v) && !/CondPag\.fiadoPrazo = true/.test(v), 'Venda: Fiado no preço à vista (R-384, 18/12)');
    ['painel-ordens.html', 'orcamentos.html'].forEach(f => {
      const s = ler(f);
      t.ok(!/<option value="__fiado"/.test(s), f + ': não oferece Fiado como forma de pagamento (o Pedido só pendura o saldo, com autorização)');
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
