/* R-279 (12/12, Felipe): relatório de notas imprime Loja On Line + Promoção, só com etiqueta, sem os que já têm DANFE na etiqueta. */
module.exports = { casos: [
{ nome: 'R-279: fila de notas junta On Line e Promoção; só imprime com etiqueta e sem DANFE embutido', bug: 'notas da Loja On Line fora do relatório de impressão', rodar: async ({ t, ler }) => {
  const a = ler('promo-api.ts'); const f = a.slice(a.indexOf('op === "admNotasFila"'), a.indexOf('op === "admNotasImpressas"'));
  t.ok(/\.in\("origem", \["promo", "online"\]\)/.test(f), 'busca as duas origens');
  t.ok(/danfeNaEtiqueta\) continue/.test(f) && /origem: \(p as any\)\.origem/.test(f), 'pula quem já tem DANFE na etiqueta e devolve a origem');
  const h = ler('reforma-admin.html');
  t.ok(/n\.origem==='online'\?'\(On Line\)'/.test(h), 'linha mostra a origem');
  t.ok(/pmImprimirNotas\(N\.filter\(n=>!n\.impressaEm && n\.rastreio\)\)/.test(h) && /pmImprimirNotas\(N\.filter\(n=>n\.rastreio\)\)/.test(h), 'imprime só os com etiqueta');
  t.ok(/admNotasImpressas/.test(h) && /op === "admNotasImpressas"/.test(a), 'marca como impressa depois');
} }
] };
