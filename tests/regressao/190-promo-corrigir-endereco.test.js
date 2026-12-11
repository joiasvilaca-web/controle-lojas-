/* R-258 (11/12, Felipe): gestão corrige o endereço de entrega antes da etiqueta. */
module.exports = { casos: [
{ nome: 'R-258: corrigir endereço antes da etiqueta', bug: 'CEP errado da cliente travava a etiqueta e ninguém conseguia corrigir', rodar: async ({ t, ler }) => {
  const a = ler('promo-api.ts'), r = ler('reforma-admin.html');
  const op = a.slice(a.indexOf('if (op === "admEndereco")'), a.indexOf('if (op === "admRastrear")'));
  t.ok(op.length > 200 && /if \(env\.codigoRastreio\) return \{ error:/.test(op) && /\["pago", "conferido", "separado"\]\.includes\(p\.status\)/.test(op), 'só pedido pago sem etiqueta');
  t.ok(/cotarFrete\(/.test(op) && /enderecosAnteriores/.test(op) && /Endereço de entrega corrigido — de: /.test(op) && /Nada foi cobrado nem devolvido/.test(op), 'confere nos Correios, guarda o antigo, histórico e aviso de frete');
  t.ok(/data-pmend=/.test(r) && /function pmModalEndereco\(p\)/.test(r) && /pmApi\('admEndereco'/.test(r), 'botão e modal no painel');
} },
] };
