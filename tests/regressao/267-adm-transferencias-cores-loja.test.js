/* 16/12 (redesign Bloco 4): Transferências mantém o mapa FIXO de cor por loja (decisão do Felipe) e o CSS novo não mexe nele. */
module.exports = { casos: [
  { nome: 'Transferências: LOJA_CORES e LOJA_CORES_CLARAS intactos; adm-transferencias.css não redefine cor de loja', bug: 'redesign trocar a cor de loja pelo registro (JN verde) mudaria o que as lojas reconhecem', rodar: async ({ t, ler }) => {
    const h = ler('transferencias-reposicoes.html'), css = ler('adm-transferencias.css');
    t.ok(h.includes('const LOJA_CORES = { MC:"#1D5FBF", JV:"#C1440E", JN:"#B8860B", EC:"#7B4CB0", RJ:"#B93A33" };'), 'LOJA_CORES igual');
    t.ok(h.includes('const LOJA_CORES_CLARAS = { MC:"#EAF2FF", JV:"#FFF1E6", JN:"#FFF6E0", EC:"#F3ECFB", RJ:"#FBE9E7" };'), 'LOJA_CORES_CLARAS igual');
    t.ok(!/store-stamp|\.stamp|LOJA_CORES|corDaLoja/.test(css), 'o CSS novo não toca no carimbo/cor da loja');
    for (const id of ['pwd-overlay', 'gerente-alert-overlay', 'home-launch-grid']) t.ok(h.includes(id), id + ' presente');
  } },
] };
