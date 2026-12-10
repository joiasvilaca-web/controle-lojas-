/* 02/12 (Felipe, REGRAS.md R-152): relatório só do VR. */
module.exports = { casos: [
  { nome: 'Folha: Exportar VR (nome, loja, valor)', bug: 'sem relatório só do VR', rodar: async ({ t, ler }) => {
    const l = ler('lancamentos.html');
    t.ok(/id="exportarVR"/.test(l) && /exportarVR'\)\.addEventListener\('click', exportarVR\)/.test(l), 'botão ligado');
    t.ok(/\['Nome','Loja','VR \(R\$\)'\]/.test(l) && /valFolha\(l,'vr'\)/.test(l), 'colunas nome, loja, VR');
  } },
] };
