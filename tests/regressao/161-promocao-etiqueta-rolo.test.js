/* R-223 (10/12, Felipe): etiqueta para impressora de rolo. */
module.exports = { casos: [
{ nome: 'R-223: botão rolo com tamanho configurável', bug: 'só havia A4 e térmica fixa', rodar: async ({ t, ler }) => {
  const h = ler('reforma-admin.html');
  t.ok(/function pmLayoutRolo/.test(h) && /LINEAR_100_80/.test(h) && /LINEAR_100_150/.test(h) && /data-pmrolo/.test(h) && /Imprimir etiqueta \(rolo\)/.test(h), 'rolo 10x15/10x8 configurável');
} },
] };
