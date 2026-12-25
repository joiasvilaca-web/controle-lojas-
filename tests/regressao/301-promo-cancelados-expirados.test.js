/* R-386 (19/12, Felipe): Cancelados e Expirados em colunas separadas; tag Loja/Cliente pelo histórico. */
const vm = require('vm');
module.exports = { casos: [
{ nome: 'R-386 colunas separadas e tag de quem encerrou', bug: 'cancelados e expirados misturados, sem saber quem cancelou', rodar: async ({ t, ler }) => {
  const h = ler('reforma-admin.html');
  t.ok(/\{ k:'cancelado', t:'Cancelados'/.test(h) && /\{ k:'expirado', t:'Expirados'/.test(h) && !/Cancelados \/ expirados/.test(h), 'duas colunas');
  t.ok(/PM_COLS\.filter\(c=>!c\.fim\)/.test(h) && /\$\{pmTagQuem\(p\)\}/.test(h), 'painel e card');
  const ini = h.indexOf('function pmQuemEncerrou'), fim = h.indexOf('function pmTagQuem');
  const ctx = {}; vm.runInNewContext(h.slice(ini, fim) + ';this.f=pmQuemEncerrou;', ctx); const f = ctx.f;
  t.ok(f({status:'cancelado',historico:[{acao:'Cancelado: Cancelado a pedido do cliente',por:'FELIPE SOUSA'}]}).txt==='Loja · FELIPE (a pedido do cliente)', 'loja');
  t.ok(f({status:'cancelado',historico:[{acao:'Cancelado automaticamente: sem pagamento em 48 h',por:'SISTEMA'}]}).txt==='Cliente · não pagou', 'cliente não pagou');
  t.ok(f({status:'cancelado',historico:[{acao:'Cancelado sem lembrete: a cliente concluiu a compra no pedido #9',por:'SISTEMA'}]}).txt==='Cliente · fez outro pedido', 'cliente outro pedido');
  t.ok(f({status:'expirado'}).loja===false && f({status:'cancelado'}).loja===null && f({status:'pago'})===null, 'expirado e sem registro');
}},
  { nome: 'Filtro por quem encerrou (Loja / Cliente / Sem registro) nos Cancelados e Expirados', bug: 'não dava para ver só o que o cliente cancelou', rodar: async ({ t, ler }) => {
    const s = ler('reforma-admin.html');
    t.ok(/data-pmquem=/.test(s) && /function pmCasaQuem\(p\)/.test(s) && /function pmBarraQuem\(lista\)/.test(s), 'barra de filtro existe');
    t.ok(/c\.k==='cancelado'\|\|c\.k==='expirado'\) it = it\.filter\(pmCasaQuem\)/.test(s), 'filtro só vale para Cancelados e Expirados');
    t.ok(/pmBarraQuem\(lista\) \+ PM_COLS\.map/.test(s), 'barra aparece acima das colunas');
  } },
] };
