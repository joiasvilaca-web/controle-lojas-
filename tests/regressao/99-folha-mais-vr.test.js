/* 02/12 (Felipe, REGRAS.md R-153): relatório nome + folha + VR + soma. */
module.exports = { casos: [
  { nome: 'Folha: Exportar Folha + VR', bug: 'sem relatório de folha + VR', rodar: async ({ t, ler }) => {
    const l = ler('lancamentos.html');
    t.ok(/id="exportarFolhaVR"/.test(l) && /exportarFolhaVR'\)\.addEventListener\('click', exportarFolhaVR\)/.test(l), 'botão ligado');
    t.ok(/\['Nome','Total da folha \(R\$\)','Total do VR \(R\$\)','Folha \+ VR \(R\$\)'\]/.test(l), 'colunas');
  } },
] };
