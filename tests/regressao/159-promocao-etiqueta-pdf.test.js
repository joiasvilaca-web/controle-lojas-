/* R-221 (10/12, Felipe): etiqueta dos Correios em PDF pronta para imprimir. */
module.exports = { casos: [
{ nome: 'R-221: botão Imprimir etiqueta e função promo-rotulo', bug: 'só aparecia o código de rastreio, sem a etiqueta para imprimir', rodar: async ({ t, ler }) => {
  const h = ler('reforma-admin.html'), f = ler('promo-rotulo.ts');
  t.ok(/function pmImprimirEtiqueta\(|async function pmImprimirEtiqueta\(/.test(h) && /data-pmimp/.test(h) && /LINEAR_100_150/.test(h), 'botões A4 e térmica');
  t.ok(/rotulo\/assincrono\/pdf/.test(f) && /rotulo\/download\/assincrono/.test(f) && /codigosObjeto: \[codigo\]/.test(f), 'pede o rótulo e baixa o PDF pelo código existente');
  t.ok(/nivel === "diretoria" \|\| user\.nivel === "gerente"/.test(f), 'só gestão');
} },
] };
