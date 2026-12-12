/* R-292 (12/12, Felipe): um PDF com todas as etiquetas da Promoção. */
module.exports = { casos: [ { nome: 'R-292: botão Etiquetas de todos + promo-rotulo em lote', bug: 'imprimir etiqueta pedido a pedido', rodar: async ({ t, ler }) => {
  const f = ler('promo-rotulo.ts'), h = ler('reforma-admin.html');
  t.ok(/b\.lote/.test(f) && /pdf-lib/.test(f) && /slice\(i, i \+ 30\)/.test(f) && /\["pago", "conferido", "separado"\]/.test(f), 'lote em blocos de 30, só pedidos pagos não postados');
  t.ok(/id="pmEtiqTodas"/.test(h) && /lote:true/.test(h), 'botão no painel da Promoção chama o lote');
} } ] };
