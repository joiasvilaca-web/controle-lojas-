/* 01/12 (Felipe, REGRAS.md R-145): via fábrica com campos de peso/esboço/SOBRA e cupom sem sobra de papel. */
module.exports = { casos: [
  { nome: 'Cupom ignora margens salvas (sem sobra em cima/embaixo) e não soma 1 mm', bug: 'sobra de papel nas vias', rodar: async ({ t, ler }) => {
    const c = ler('cupom.js');
    t.ok(/margemSupMm: 0,/.test(c) && /margemInfMm: 0,/.test(c), 'margens sempre 0');
    t.ok(/Math\.ceil\(h \* 25\.4 \/ 96\), Number\(c\.larguraBobina\) \+ 1\)/.test(c), 'altura exata do conteúdo (mínimo = largura, para não sair virado)');
    t.ok(!/Math\.min\(54/.test(c), 'Via Caixa na mesma largura das outras');
  } },
  { nome: 'Via fábrica (R-406): topo só com o DESENHO, menor; o peso sai escrito em cada item; sem peso à mão, peso de saída e SOBRA', bug: 'via fábrica sem campos', rodar: async ({ t, ler }) => {
    const c = ler('cupom.js'), p = ler('painel-ordens.html');
    const topo = c.slice(c.indexOf('function topoFabrica'), c.indexOf('function desenharCodigo'));
    t.ok(/DESENHO:/.test(topo) && /min-height:18mm/.test(topo), 'topo só com o desenho, menor (18 mm; era 26 mm)');
    t.ok(!/PESO ENTRADA:|PESO SAÍDA:|SOBRA:/.test(topo), 'saíram o peso à mão, o peso de saída e a SOBRA');
    t.ok(/if\(fabrica && pesoTem\(it\.pesoEntrada\)\) linhas\.push/.test(p) && /PESO DE ENTRADA/.test(p) && /PEDRA\/ACESSÓRIO/.test(p), 'o peso lançado pela loja sai escrito em cada item da via da Fábrica');
  } },
  { nome: 'Ordem de produção também imprime via fábrica com o mesmo topo', bug: 'via da oficina sem peso/esboço/sobra', rodar: async ({ t, ler }) => {
    const p = ler('producao.html');
    t.ok(/<script src="cupom\.js">/.test(p) && /id="btnViaFabrica"/.test(p), 'botão e cupom.js na ordem de produção');
    t.ok(/Cupom\.topoFabrica\(pesoEntrada\)/.test(p) && /VIA FÁBRICA/.test(p), 'mesmo topo da via fábrica');
    t.ok(!/R\$/.test(p.slice(p.indexOf('function imprimirViaFabricaOP'), p.indexOf('async function abrirOrdem'))), 'sem valores em R$');
  } },
] };
