/* 01/12 (Felipe, REGRAS.md R-148): botão "Conferir caixa" com mensagens de parabéns / não autorizado. */
module.exports = { casos: [
  { nome: 'Conferir caixa: parabéns sem pendência, não autorizado com pendência', bug: 'botão e avisos do fechamento', rodar: async ({ t, ler }) => {
    const c = ler('caixa.html');
    t.ok(/id="cx_fechar"[^>]*>\$\{ic\('check'\)\} Conferir caixa</.test(c), 'botão chama Conferir caixa');
    t.ok(/Parabéns! O caixa está correto, pode fechar\./.test(c), 'mensagem de parabéns');
    t.ok(/Corrija suas pendências\. Você não está autorizado a fechar o caixa\./.test(c), 'mensagem de pendência');
    t.ok(/umDia && !fechado && tudoOk \? `<button[^>]*id="fc_confirmar"[^>]*>Fechar caixa do dia/.test(c), 'fechar só com tudo certo');
  } },
] };
