/* 07/12 (Felipe, REGRAS.md R-191): orçamento On Line aprovado — a vendedora troca o item pelo nome padrão da loja; texto do cliente vira observação travada. */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
module.exports = { casos: [
  { nome: 'servidor: a via do Ciente nasce com item a trocar e observação travada do cliente', rodar: async ({ t }) => {
    const s = ler('reforma-api.ts'); const g = s.split('op === "gerarOS"')[1].split('op === "checkout"')[0];
    t.ok(/trocarPeloPadrao: true/.test(g) && /nomeCliente:/.test(g), 'itens marcados para trocar pelo nome padrão');
    t.ok(/DESCRIÇÃO DO CLIENTE/.test(g) && /travada: true/.test(g), 'observação travada com o texto do cliente');
  } },
  { nome: 'Pedido: item do on-line vira linha a trocar; não salva sem trocar; observação travada sem editar/excluir', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const r = await p.evaluate(() => {
      const itens = itensDoOrcamentoParaOS({ itens: [{ produto: 'SERVIÇO - SOLDA', nomeCliente: 'SOLDA: ANEL PARTIDO', trocarPeloPadrao: true, avulso: false, valorUnitario: 80, quantidade: 1 }] });
      const it = itens[0];
      const holder = { itens };
      const bloqueia = !validarCatalogoItensOs(holder, null);
      const cont = document.createElement('div'); document.body.appendChild(cont);
      const ord = { observacoes: [{ id: 'o1', nome: 'SERVIÇO ON LINE', descricao: 'DESCRIÇÃO DO CLIENTE (APP1S): PEÇA 1 — SOLDA: ANEL PARTIDO', criadoEm: Date.now(), notificarPara: [], fotos: [], travada: true }, { id: 'o2', nome: 'ANA', descricao: 'outra', criadoEm: Date.now() - 5, notificarPara: [], fotos: [] }] };
      mountObservacoes(cont, ord, false);
      return { prod: it.produto, trocar: it.trocarPeloPadrao, modo: it._modo, valor: it.valorUnitario, bloqueia, edits: cont.querySelectorAll('[data-obsedit]').length, travada: /travada/.test(cont.innerText),
        bloqStatus: bloqueioTrocaItemOnline({ status: 'aguardando', codigoVia: 'X1', itens: [{ trocarPeloPadrao: true, produtoEstoqueId: '' }] }, 'enviado_fabrica'),
        livre: bloqueioTrocaItemOnline({ status: 'aguardando', itens: [{ trocarPeloPadrao: false, produtoEstoqueId: 'p1' }] }, 'enviado_fabrica') };
    });
    t.igual(r.prod, '', 'o nome do cliente não vira nome do item'); t.igual(r.trocar, true, 'marcado para trocar'); t.igual(r.modo, 'editar', 'linha aberta para escolher o produto');
    t.igual(r.valor, 80, 'valor aprovado mantido'); t.igual(r.bloqueia, true, 'sem trocar não salva');
    t.igual(r.edits, 1, 'só a observação da vendedora tem editar (a do cliente é travada)'); t.ok(r.travada, 'mostra que está travada');
    t.ok(/troque o item do cliente/.test(r.bloqStatus), 'não sai de APROVADO sem trocar'); t.igual(r.livre, '', 'item já trocado segue normal');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'orcamento-online.js e Venda: itens sem vínculo + texto do cliente', rodar: async ({ t }) => {
    const o = ler('orcamento-online.js'), v = ler('vendas.html');
    t.ok(/obsCliente:obsCliente\(on\)/.test(o) && /trocarPeloPadrao:true/.test(o) && /avulso:false/.test(o), 'comoOrcamento entrega itens a trocar e o texto do cliente');
    t.ok(/trocarPeloPadrao: trocar/.test(v) && /DESCRIÇÃO DO CLIENTE/.test(v), 'Venda: item a trocar e texto do cliente na observação do item');
  } },
] };
