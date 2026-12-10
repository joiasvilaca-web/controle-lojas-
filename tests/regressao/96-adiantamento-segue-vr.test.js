/* 02/12 (Felipe, REGRAS.md R-150): Adiant. acompanha o VR da divisão do total do mês. */
module.exports = { casos: [
  { nome: 'Folha: adiantamento = VR, a menos que digitado à mão', bug: 'adiantamento não mudava com o VR', rodar: async ({ t, ler }) => {
    const l = ler('lancamentos.html');
    t.ok(/vale: inp\.vale!=null \? Number\(inp\.vale\)\|\|0 : null,/.test(l), 'sem valor digitado, vale fica nulo (segue o VR)');
    t.ok(/R\.vale = c\.vale!=null \? r2\(c\.vale\) : R\.vr;/.test(l), 'vale = VR da divisão');
    t.ok(!/Number\(p\.valeAdiant\)\|\|0,/.test(l), 'padrão fixo de 500 saiu');
  } },
] };
