/* 01/12 (REGRAS.md R-069): busca única no PDV (via + preço + buscador num campo só). */
module.exports = { casos: [
  { nome: 'PDV tem um campo só de busca; sem caixas separadas de preço e buscador', bug: 'três buscas separadas', rodar: async ({ t, ler }) => {
    const i = ler('index.html');
    t.ok(/<span class="vh-label">BUSCAR<\/span>/.test(i), 'caixa BUSCAR');
    t.ok(!/vh-label">BUSCAR PREÇO|BUSCAR VIA<\/span>|id="inpBuscaPreco"|Buscador\.html\(\)/.test(i), 'caixas antigas fora');
    t.ok(/ehCodigoDeVia\(c\)\) navegarParaCodigoVia/.test(i) && /Buscador\.buscar\(termo, 'tudo', \{ auto:true \}\)/.test(i), 'código abre direto; o resto vai ao Buscador');
  } },
  { nome: 'Lupa do topo e atalho "/" abrem a mesma busca; oficina só vias', bug: 'duas telas de busca', rodar: async ({ t, ler }) => {
    const i = ler('index.html');
    t.ok(/btn\.addEventListener\('click', abrirBuscaUnica\)/.test(i) && /abrirBuscaUnica\(\);\n  \}\);/.test(i), 'lupa e /');
    t.ok(/nivel!=='oficina'\) Buscador\.abrir\(\)/.test(i), 'oficina fora do Buscador');
  } },
  { nome: 'Buscador: janela com campo, onde procurar, leitor e abre sozinho quando acha um só', bug: 'busca sem campo na janela', rodar: async ({ t, ler }) => {
    const b = ler('buscador.js');
    t.ok(/id="bdInp"/.test(b) && /id="bdSel"/.test(b) && /Leitor\.ligar\(inp/.test(b), 'campo, seletor e leitor');
    t.ok(/opts && opts\.auto && itens\.length === 1/.test(b), 'abre direto se for um só');
  } },
] };
