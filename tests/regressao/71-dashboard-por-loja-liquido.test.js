/* 29/11 (Felipe, REGRAS.md R-057): Dashboard › Por loja = vendas recebidas + pedidos recebidos − cancelamentos = líquido, por loja e TOTAL DAS LOJAS. */
module.exports = { casos: [
  { nome: 'Por loja: vendas, pedidos, cancelamentos e líquido por loja + total, pela conta do Caixa', bug: 'mostrava só o lançado (vendas + O.S.)', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/mvP\.entradas\.forEach\(m=>\{ const r = recL\(m\.lojaId\); if\(m\.ehOS\) r\.pedidos \+= m\.valor; else r\.vendas \+= m\.valor; \}\)/.test(d), 'entradas separadas em vendas e pedidos');
    t.ok(/tipo === "Devolução \(cancelamento\)"\)\.forEach\(m=>\{ recL\(m\.lojaId\)\.canc \+= m\.valor; \}\)/.test(d), 'cancelamento por loja');
    t.ok(/liq: r\.vendas \+ r\.pedidos - r\.canc/.test(d) , 'líquido e total');
    t.ok(/let fatiasLoja = recLojas\.map\(r=> \(\{ nome:r\.nome, valor:r\.liq \}\)\)/.test(d) && /const pzLoja = pizza\(fatiasLoja, "Total líquido por loja"\)/.test(d) && /\$\{pzLoja\}/.test(d), 'pizza do líquido por loja (R-059 substituiu a tabela)');
  } },
] };
