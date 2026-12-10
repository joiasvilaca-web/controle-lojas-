/* 02/12 (Felipe, REGRAS.md R-155): cancelamento por lançamento em duplicidade não gera crédito. */
module.exports = { casos: [
  { nome: 'Cancelar: opção lançamento em duplicidade (sem crédito, com senha da gerência)', bug: 'JV127V duplicada virou crédito de 4.999 para a cliente', rodar: async ({ t, ler }) => {
    const v = ler('vendas.html'), o = ler('painel-ordens.html'), c = ler('caixa.html');
    t.ok(/id="cv_duplicada"/.test(v) && /id="co_duplicada"/.test(o), 'caixa de seleção em Venda e Pedido');
    t.ok(/senhaGerenciaSempre\('cancelar_duplicidade'/.test(v) && /senhaGerenciaSempre\('cancelar_duplicidade'/.test(o), 'sempre pede senha da gerência');
    t.ok(!/ehVendedoraDaLoja\(lojaId\)\) return \{ nome: currentUser\.nome, proprio: true \};\n[^\n]*\n[^\n]*\n\}\nasync function senhaGerenciaSempre/.test(v), 'atalho da própria loja não vale para duplicidade');
    t.ok(/dest\.tipo === 'duplicidade'\)\{[^\n]*\n\s*venda\.caixaSaidaCancelamento = 0;/.test(v) && /dest\.tipo === 'duplicidade'\)\{[^\n]*\n\s*order\.caixaSaidaCancelamento = 0;/.test(o), 'sem saída do caixa e sem crédito');
    t.ok(/t==='duplicidade' \? 'lançamento em duplicidade/.test(c), 'fechamento do caixa mostra o destino');
  } },
] };
