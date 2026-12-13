module.exports = { casos: [
 { nome: 'R-331: variação acompanha pedido/O.S., transferência e ajustes; banco cria/zera/marca pendência', bug: 'transferência, pedido e inventário mexiam no estoque sem mexer nas variações', rodar: async ({ t, ler }) => {
   const sql = ler('sql/r331-variacoes-movimentos.sql'), ea = ler('estoque-api.ts'), po = ler('painel-ordens.html'), tr = ler('transferencias-reposicoes.html');
   t.ok(/add column if not exists variacao/.test(sql) && /varPendente/.test(sql) && /not v_achou and p_quantidade > 0/.test(sql), 'banco: coluna, cria variação na entrada, marca pendência');
   t.ok(/variacao: vr \|\| null/.test(ea) && /r\.variacao \? "@@VAR:"/.test(ea) && /vrDev/.test(ea), 'reserva, baixa e devolução por variação');
   t.ok(/data-itvar=/.test(po) && /Escolha a variação de:/.test(po) && /it\.produtoEstoqueId\+'@@'\+it\.variacao/.test(po), 'pedido escolhe e reserva a variação');
   t.ok(/variacao:it\.variacao\|\|''/.test(po), 'edição do pedido mantém a variação');
   t.ok(/data-item-f="variacao"/.test(tr) && /@@VAR:" \+ item\.variacao \+ "@@Transferência/.test(tr) && /escolha a variação/.test(tr), 'transferência escolhe, baixa e dá entrada na mesma variação');
 } },
] };
