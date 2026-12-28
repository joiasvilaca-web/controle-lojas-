/* 02/12 (Felipe, REGRAS.md R-155): cancelamento por lançamento em duplicidade não gera crédito.
   28/12 (R-402): a duplicidade virou motivo de "A venda não valeu"; na tela de verdade é conferida no teste 318. */
const fs = require('fs'), path = require('path'), vm = require('vm');
module.exports = { casos: [
  { nome: 'Cancelar: opção lançamento em duplicidade (sem crédito, com senha da gerência)', bug: 'JV127V duplicada virou crédito de 4.999 para a cliente', rodar: async ({ t, ler }) => {
    const v = ler('vendas.html'), o = ler('painel-ordens.html'), c = ler('caixa.html');
    const ctx = vm.createContext({ window:{}, Date, String, Number, Object, Math, isFinite, JSON }); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'cancelamento-regras.js'), 'utf8'), ctx); const R = ctx.window.CancRegras;
    const cfg = { formasPagamento:[{ id:'pix', nome:'PIX' }] }, partes = R.partesDaVia({ pagamentos:[{ formaId:'pix', valor:4999 }] }, cfg);
    const pl = R.planoCancelamento(partes, { acao:'nao_valeu', porque:'duplicada' }, true), reg = {};
    t.ok(/CancRegras\.destinoHtml\('cv'/.test(v) && /CancRegras\.destinoHtml\('co'/.test(o), 'escolha em Venda e Pedido');
    t.ok(R.pedidoDeSenha(pl, 'a venda X').acao === 'cancelar_duplicidade' && /senhaGerenciaSempre\(senha\.acao, senha\.resumo, venda\.id/.test(v) && /senhaGerenciaSempre\(senha\.acao, senha\.resumo, order\.id/.test(o), 'sempre pede senha da gerência');
    t.ok(!/ehVendedoraDaLoja\(lojaId\)\) return \{ nome: currentUser\.nome, proprio: true \};\n[^\n]*\n[^\n]*\n\}\nasync function senhaGerenciaSempre/.test(v), 'atalho da própria loja não vale para duplicidade');
    R.gravarDestino(reg, pl, 'GERENTE');
    t.ok(pl.credito === 0 && reg.caixaSaidaCancelamento === 0 && reg.cancelamentoDestino.tipo === 'duplicidade' && reg.cancelamentoDestino.semMovimento === true, 'sem saída do caixa e sem crédito');
    t.ok(/t==='duplicidade' \? 'lançamento em duplicidade/.test(c), 'fechamento do caixa mostra o destino');
  } },
] };
