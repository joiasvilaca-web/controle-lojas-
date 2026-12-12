/* R-280 (12/12, Felipe): nota anexada gera a etiqueta; etiqueta sai com o DANFE simplificado (código de barras Code 128 da chave). */
module.exports = { casos: [
{ nome: 'R-280: código de barras da chave (Code 128-C) idêntico ao da biblioteca de referência', bug: 'DANFE da etiqueta com código de barras ilegível', rodar: async ({ t, ler }) => {
  const h = ler('reforma-admin.html'); const i = h.indexOf('function code128C'); const f = h.slice(i, h.indexOf('async function olImprimirEtiqueta'));
  const code128C = new Function(f + '; return code128C;')();
  const chave = '31261200000000000191550010000000011000000015';
  t.igual(code128C(chave), '2112322123213212211122322122222122222122222122222122222221224121213113212122222213122122222122222122222221222213122122222122222122221132221123132331112', 'larguras das barras = biblioteca python-barcode');
  t.igual(code128C(chave).length, 151, 'start + 22 pares + dígito + stop');
} },
{ nome: 'R-280: anexar a nota gera a etiqueta; botão imprime etiqueta + DANFE e tira a nota do relatório', bug: 'etiqueta separada da nota e DANFE solto', rodar: async ({ t, ler }) => {
  const a = ler('online-api.ts');
  t.ok(/return json\(\{ ok: true, \.\.\.lig, \.\.\.\(await etiquetaAuto\(p\.id, quem\)\) \}\)/.test(a) && /\.\.\.\(await etiquetaAuto\(p\.id, quem\)\)/.test(a.slice(a.indexOf('op === "ped_nota_chave"'))), 'nota (arquivo ou chave) chama a etiqueta automática');
  t.ok(/async function etiquetaAuto/.test(a) && /gerarEtiquetaPed\(p, quem\)/.test(a), 'usa as mesmas travas da etiqueta (NF-e, pagamento ao vivo, peça pronta)');
  t.ok(/rotulo\/assincrono\/pdf/.test(a) && /rotulo\/download\/assincrono/.test(a) && /formatoRotulo: "ET"/.test(a), 'pede o PDF da etiqueta aos Correios');
  t.ok(/"ped_etiqueta_pdf", "ped_etiqueta_impressa"/.test(a), 'só gerência/diretoria');
  t.ok(/danfeNaEtiqueta: true/.test(a), 'marca a etiqueta com DANFE');
  t.ok(/CORREIOS_REFORMA/.test(a) && /from\("reforma_config"\)/.test(a), 'Correios: cai na conta do Serviço On Line');
  const h = ler('reforma-admin.html');
  t.ok(/data-po="imprimir-etq"/.test(h) && /Imprimir etiqueta \+ DANFE/.test(h) && /async function olImprimirEtiqueta/.test(h) && /ped_etiqueta_impressa/.test(h) && /DANFE SIMPLIFICADO/.test(h), 'tela: botão, folha do DANFE e marcação');
  const p = ler('promo-api.ts'); t.ok(/danfeNaEtiqueta\) continue/.test(p), 'relatório de notas pula quem já saiu com DANFE');
} }
] };
