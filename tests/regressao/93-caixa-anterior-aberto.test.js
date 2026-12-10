/* 01/12 (Felipe, REGRAS.md R-147): não lança via nova com caixa de dia anterior aberto; só no caixa de hoje. */
const vm = require('vm'), fs = require('fs'), path = require('path');
function carregar(ler, kv, vias){
  const ctx = { window:{}, console, Date, Set, Promise };
  vm.createContext(ctx);
  vm.runInContext(ler('caixa-regras.js'), ctx);
  const gw = async b=>{
    if(b.op==='kvGet') return { value: kv[b.params.key] || null };
    if(b.op==='selectAll') return { data: (vias[b.table]||[]).map(payload=>({ payload })) };
    return {};
  };
  return { CR: ctx.window.CaixaRegras, gw };
}
module.exports = { casos: [
  { nome: 'Caixa de dia anterior aberto (com movimento) trava lançamento; fechado ou sem movimento não', bug: 'lançar com caixa anterior aberto', rodar: async ({ t, ler }) => {
    const CR0 = carregar(ler, {}, {}).CR;
    t.ok(CR0.CORTE === '2026-12-01', 'corte 01/12/2026');
    const amanha = new Date('2026-12-02T10:00:00');
    const via = { lojaId:'loja_mc', status:'ativa', criadoEm: new Date('2026-12-01T15:00:00').getTime() };
    let c = carregar(ler, {}, { vendas_pdv:[via] }); c.CR._relogio(()=>amanha);
    t.ok(await c.CR.diaAnteriorAberto('loja_mc', c.gw) === '2026-12-01', 'dia com via e sem fechamento = aberto');
    t.ok(await c.CR.diaAnteriorAberto('loja_jv', c.gw) === null, 'outra loja sem movimento não trava');
    c = carregar(ler, { 'caixa_fech:loja_mc:2026-12-01': { fechado:true } }, { vendas_pdv:[via] }); c.CR._relogio(()=>amanha);
    t.ok(await c.CR.diaAnteriorAberto('loja_mc', c.gw) === null, 'fechado não trava');
    c = carregar(ler, { 'caixa_fech:loja_mc:2026-12-01': { fechado:false } }, {}); c.CR._relogio(()=>amanha);
    t.ok(await c.CR.diaAnteriorAberto('loja_mc', c.gw) === '2026-12-01', 'reaberto e não fechado de novo trava');
  } },
  { nome: 'Tela aberta em outro dia não lança; vendas e pedidos chamam CaixaRegras', bug: 'via lançada no caixa do dia anterior', rodar: async ({ t, ler }) => {
    const c = carregar(ler, {}, {});
    let msg = ''; const ok = await c.CR.podeLancar('loja_mc', c.gw, m=>{ msg = m; }, '2020-01-01');
    t.ok(ok === false && /Recarregue/.test(msg), 'tela de outro dia é recusada');
    t.ok(/CaixaRegras\.podeLancar\(lojaId, gatewayCall/.test(ler('vendas.html')), 'venda confere');
    t.ok(/CaixaRegras\.podeLancar\(loja, gatewayCall/.test(ler('painel-ordens.html')), 'pedido confere');
  } },
] };
