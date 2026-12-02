/* 02/12 (Felipe, REGRAS.md R-151): quem aparece na folha. */
module.exports = { casos: [
  { nome: 'Folha: inativos (DP desligado) somem; Wladislan, Tirza e Carolina entram', bug: 'funcionários faltando/sobrando na folha', rodar: async ({ t, ler }) => {
    const l = ler('lancamentos.html');
    t.ok(/FOLHA_CATEG = \["SILVANO","WLADISLAN"\]/.test(l), 'Wladislan calcula como Silvano');
    t.ok(/"TIRZA"/.test(l.match(/FOLHA_ORDEM_TODOS = \[[^\]]*\]/)[0]), 'Tirza na folha');
    t.ok(/FOLHA_FIXOS_TODOS = \[[^\]]*"CAROLINA"/.test(l), 'Carolina fixa como Amanda');
    t.ok(/function inativosDaFolha/.test(l) && /FOLHA_INATIVOS = inativosDaFolha\(fichas\)/.test(l), 'inativos vêm do DP');
    t.ok(/const folhaOrdem = \(\) => FOLHA_ORDEM_TODOS\.filter\(n=> !FOLHA_INATIVOS\.includes\(n\)\)/.test(l), 'inativos filtrados da lista');
  } },
] };
