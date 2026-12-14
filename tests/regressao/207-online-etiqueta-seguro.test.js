/* R-282 (12/12, Felipe): DANFE da etiqueta sem valor; seguro = 30% das peças. */
module.exports = { casos: [
{ nome: 'R-282: valor declarado 30% do subtotal e DANFE sem valor', bug: 'valor do pedido impresso na etiqueta / envio sem seguro', rodar: async ({ t, ler }) => {
  const a = ler('online-api.ts'); t.ok(/codigoServicoAdicional: "019", valorDeclarado: String\(r2\(num\(p\.subtotal\) \* 0\.30\)\)/.test(a), 'seguro 30% do subtotal');
  const h = ler('reforma-admin.html'); const f = h.slice(h.indexOf('async function olImprimirEtiqueta'), h.indexOf('function olArquivoB64')); t.ok(!/Valor total/.test(f), 'DANFE sem valor');
} } ] };
