/* 01/12 (Felipe, REGRAS.md R-145): via fábrica com campos de peso/esboço/SOBRA e cupom sem sobra de papel. */
module.exports = { casos: [
  { nome: 'Cupom ignora margens salvas (sem sobra em cima/embaixo) e não soma 1 mm', bug: 'sobra de papel nas vias', rodar: async ({ t, ler }) => {
    const c = ler('cupom.js');
    t.ok(/margemSupMm: 0,/.test(c) && /margemInfMm: 0,/.test(c), 'margens sempre 0');
    t.ok(/Math\.ceil\(h \* 25\.4 \/ 96\);/.test(c), 'altura exata do conteúdo');
  } },
  { nome: 'Via fábrica: topo com PESO ENTRADA (automático), PESO SAÍDA, DESENHO/ESBOÇO e SOBRA', bug: 'via fábrica sem campos', rodar: async ({ t, ler }) => {
    const c = ler('cupom.js'), p = ler('painel-ordens.html');
    t.ok(/PESO ENTRADA:/.test(c) && /PESO SAÍDA:/.test(c) && /DESENHO \/ ESBOÇO DA PEÇA:/.test(c) && /SOBRA:/.test(c), 'campos do topo');
    t.ok(/Cupom\.topoFabrica\(pesoEntradaTotal/.test(p) && /pesoTem\(it && it\.pesoEntrada\)/.test(p), 'peso de entrada vem dos itens da via');
  } },
] };
