/* 30/11 (Felipe, REGRAS.md R-044): Cancelamento pergunta "Via inteira" ou "Selecionar item"; item usa a devolução de item que já existe. */
const vm = require('vm');
module.exports = { casos: [
  { nome: 'Cancelar: pergunta via inteira x item; item abre a devolução (venda aqui, pedido no card Pedido)', bug: 'só cancelava a via inteira', rodar: async ({ t, ler }) => {
    const v = ler('vendas.html'), o = ler('painel-ordens.html');
    t.ok(/cancEscolherInteiraOuItem\(r\);/.test(v) && /id="cc_inteira"/.test(v) && /Via inteira/.test(v) && /id="cc_item"/.test(v) && /Selecionar item/.test(v), 'modal com as duas opções');
    t.ok(/if\(r\.tipo==='venda'\) abrirDevolucaoItem\(r\.reg\);/.test(v) && /registroId:'devolver:'\+r\.reg\.id/.test(v), 'item: venda devolve aqui; pedido vai para o card Pedido');
    t.ok(/else if\(devolver\) abrirDevolverItemOrdem\(alvo\);/.test(o), 'card Pedido abre a devolução do item');
    const i = v.indexOf('function cancItensDisponiveis'), j = v.indexOf('function cancViaInteira');
    const ctx = vm.createContext({}); vm.runInContext(v.slice(i, j) + ';this.f = cancItensDisponiveis;', ctx);
    t.igual(ctx.f({ tipo:'venda', reg:{ itens:[{ produto:'A' }, { produto:'B', devolvido:true }, { produto:'C', trocado:true }] } }).length, 1, 'venda: só itens não devolvidos/trocados');
    t.igual(ctx.f({ tipo:'pedido', reg:{ itens:[{ valorUnitario:0 }, { valorUnitario:50 }] } }).length, 1, 'pedido: só itens com valor');
  } },
  { nome: 'Devoluções do mês mostram também os itens devolvidos', bug: 'item devolvido não aparecia na aba Devoluções', rodar: async ({ t, ler }) => {
    const v = ler('vendas.html');
    t.ok(/t\.tipoMov==='devolucao' && String\(t\.data\|\|''\)\.slice\(0,7\)===__canc\.mes/.test(v) && /oque: 'Item: '/.test(v) && /<th>O que saiu<\/th>/.test(v), 'linha do item com o que saiu');
  } },
] };
