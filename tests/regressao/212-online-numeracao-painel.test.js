/* R-287 (12/12, Felipe): módulo On Line — numeração nova, painel/tags/busca, impressão em lote, cancelar enviado, carrinho abandonado, checkout. */
module.exports = { casos: [
{ nome: 'R-287: código novo = loja + tipo + nº do pedido + V/S (venda ON/PM; via da fábrica ON...S), com a adquirente na observação', bug: 'EC96V sem relação com o pedido #', rodar: async ({ t, ler }) => {
  const c = ler('online-checkout.ts');
  t.ok(/function codigoOnline\(loja: string, tipo: string, numero: any, fim: "V" \| "S"\)/.test(c), 'função do código');
  t.ok(/codigoVia = codigoOnline\(ab, "ON", p\.numero, "V"\)/.test(c) && /const codigoVia = codigoOnline\(ab, "ON", p\.numero, "S"\)/.test(c), 'On Line: venda V e via da fábrica S');
  t.ok(!/codigo_\$\{ab\}_venda/.test(c) && !/codigo_\$\{ab\}_pedido/.test(c), 'não usa mais o contador antigo');
  const ex = new Function(c.slice(c.indexOf('function codigoOnline'), c.indexOf('\n', c.indexOf('function codigoOnline'))).replace(/: string|: any|: "V" \| "S"/g, '') + '; return codigoOnline;')();
  t.igual(ex('ec', 'ON', 220, 'V'), 'ECON220V', 'ex.: ECON220V');
  t.ok(/function obsAdquirente/.test(c) && /nome: "ADQUIRENTE"/.test(c) && /infoInterna: obsAdquirente/.test(c), 'nº da adquirente + pedido do site na observação da via');
  const p = ler('promo-api.ts'); t.ok(/PM\$\{Number\(p\.numero\)\}V/.test(p) && /PEDIDO DO SITE #/.test(p), 'Promoção: PM + número + V e observação');
} },
{ nome: 'R-287: painel por etapa, tags, busca única, lote e relatório na Loja On Line', bug: 'não dava para ver o que falta nem imprimir tudo', rodar: async ({ t, ler }) => {
  const a = ler('online-api.ts'), h = ler('reforma-admin.html');
  t.ok(/contadores\[sit\.cod\]/.test(a) && /rastreio: env\.codigoRastreio/.test(a) && /codigo: pg\.codigoVia/.test(a), 'servidor devolve contadores, código e rastreio');
  t.ok(/id="olContadores"/.test(h) && /id="olBusca"/.test(h) && /const OL_TAGS/.test(h) && /function olFiltrados/.test(h), 'contadores, busca e tags');
  t.ok(/id="olLoteEtq"/.test(h) && /id="olLoteNotas"/.test(h) && /id="olRelat"/.test(h) && /function olRelatorio/.test(h) && /async function olImprimirNotasLote/.test(h), 'lote de etiquetas, notas e relatório');
  t.ok(/async function olImprimirEtiqueta\(ids\)/.test(h) && /for\(const id of ids\)/.test(h), 'etiquetas em lote num PDF só');
} },
{ nome: 'R-287: cancelar pedido já postado (peça não volta ao estoque sozinha) e carrinho abandonado desligado', bug: '#219 sem botão de cancelar', rodar: async ({ t, ler }) => {
  const c = ler('online-checkout.ts'), a = ler('online-api.ts'), h = ler('reforma-admin.html');
  t.ok(/\["pago", "conferido", "separado", "enviado"\]\.includes\(p\.status\)/.test(c) && /b\.postadoCiente !== true/.test(c) && /if \(p\.status !== "enviado"\)/.test(c), 'enviado só com ciência e sem devolver estoque');
  t.ok(/postadoCiente: b\.postadoCiente === true/.test(a) && /Cancelar e estornar/.test(h) && /\['pago','conferido','separado','enviado'\]/.test(h) && /JÁ FOI POSTADO/.test(h), 'botão e aviso na tela');
  t.ok(/async function lembretesAbandono/.test(c) && /ab\.ligado !== true\) return 0/.test(c) && /gte\("created_at", ab\.desde\)/.test(c) && /if \(pg\.abandono\) continue/.test(c), 'abandono: desligado por padrão, só depois de ligar, um aviso só');
  t.ok(/canal: "email"/.test(c) && !/marketing_fila/.test(c.slice(c.indexOf('async function lembretesAbandono'), c.indexOf('const esc2'))), 'só e-mail, sem WhatsApp');
  const l = ler('loja-sacola.js'); t.ok(/autocomplete: AUTO\[id\]/.test(l) && /t\.id === 'cCpf'/.test(l) && /calcFrete\(\); \} \}\)/.test(l), 'checkout: autopreenchimento, máscara de CPF/CEP e frete automático');
} } ] };
