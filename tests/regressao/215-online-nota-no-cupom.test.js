/* R-290 (12/12, Felipe): nota fiscal no cupom de 80 mm (pedidos antigos sem DANFE na etiqueta). */
module.exports = { casos: [ { nome: 'R-290: botão por pedido e em lote imprime o DANFE simplificado em bobina de 80 mm, sem depender da etiqueta', bug: 'nota só saía na etiqueta ou em A4', rodar: async ({ t, ler }) => {
  const h = ler('reforma-admin.html'), a = ler('online-api.ts');
  t.ok(/data-po="cupom"/.test(h) && /if\(a==='cupom'\) return olImprimirCupom\(id\)/.test(h) && /id="olLoteCupom"/.test(h), 'botão por pedido e em lote');
  t.ok(/!p\.danfeNaEtiqueta/.test(h) && /p\.nota\.chave/.test(h), 'lote só pega pedido com chave e sem DANFE na etiqueta');
  const f = h.slice(h.indexOf('async function olImprimirCupom'), h.indexOf('/* R-287: notas dos pedidos da lista atual'));
  t.ok(/@page\{size:80mm auto;margin:0;\}/.test(f) && /code128C\(d\.chave\)/.test(f) && /ped_danfe_cupom/.test(f) && /window\.print\(\)/.test(f), 'cupom 80 mm com código de barras da chave e impressão');
  t.ok(/CHAVE DE ACESSO/.test(f) && /PROTOCOLO DE AUTORIZACAO DE USO/.test(f) && /DESTINATARIO/.test(f), 'campos do DANFE simplificado');
  const c = a.slice(a.indexOf('if (op === "ped_danfe_cupom")'), a.indexOf('if (op === "ped_danfe_cupom")') + 420);
  t.ok(/!ac\.gestao/.test(c) && /chaveNFe/.test(c) && /danfeDe\(p\)/.test(c), 'só gerência/diretoria e exige a chave da nota');
  t.ok(/async function danfeDe\(p: any\)/.test(a), 'dados do DANFE sem precisar da etiqueta');
} } ] };
