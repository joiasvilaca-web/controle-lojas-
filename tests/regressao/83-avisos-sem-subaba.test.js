/* 01/12 (REGRAS.md R-068): Avisos abre direto em Pendências, sem sub aba. */
module.exports = { casos: [
  { nome: 'Avisos não manda sub aba para a barra do app', bug: 'sub aba Pendências desnecessária', rodar: async ({ t, ler }) => {
    const a = ler('avisos.html');
    t.ok(/function abasDoModulo\(\)\{ return \[\]; \}/.test(a), 'sem abas no módulo Avisos');
  } },
] };
