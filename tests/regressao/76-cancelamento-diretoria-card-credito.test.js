/* 30/11 (Felipe, REGRAS.md R-045, R-046, R-047, R-048):
 * via paga + caixa fechado → só a diretoria edita (30/12 R-418: cancelar/devolver liberados);
 * cancelar via/item paga → só no card Cancelamento; o valor pago vira crédito do cliente; card Cancelamento no PDV. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const RAIZ = path.join(__dirname, '..', '..');
function regras(){ const avisos = []; const ctx = vm.createContext({ window:{ alert: m=> avisos.push(m), parent:{ postMessage(){} } }, Date, String, Number, Object, isFinite, JSON }); vm.runInContext(fs.readFileSync(path.join(RAIZ, 'cancelamento-regras.js'), 'utf8'), ctx); return { R: ctx.window.CancRegras, avisos }; }
module.exports = { casos: [
  { nome: 'R-045: via paga com caixa fechado — só diretoria edita', bug: 'vendedora/gerente editavam e cancelavam via de caixa fechado', rodar: async ({ t }) => {
    const { R, avisos } = regras();
    const fechado = { 'loja_mc:2026-11-25': { por:'CAMILA' } };
    const cx = async (l, d)=> fechado[l+':'+d] || null;
    const paga = { lojaId:'loja_mc', data:'2026-11-25', pagamentos:[{ formaId:'pt_pix', valor:100, data:'2026-11-25' }] };
    t.ok(await R.bloqueioDiretoria(paga, { nivel:'vendedora' }, 'editar', cx, m=> avisos.push(m)), 'vendedora bloqueada para editar');
    t.ok(!(await R.bloqueioDiretoria(paga, { nivel:'vendedora' }, 'cancelar', cx)), 'R-418 (30/12): cancelar e devolver liberados');
    t.ok(await R.bloqueioDiretoria(paga, { nivel:'gerente' }, 'editar', cx, m=> avisos.push(m)), 'gerente bloqueada');
    t.ok(!(await R.bloqueioDiretoria(paga, { nivel:'diretoria' }, 'editar', cx)), 'diretoria passa');
    t.ok(/Só a DIRETORIA/.test(avisos[0]) && /25\/11\/2026/.test(avisos[0]), 'mensagem com o dia');
    t.ok(!(await R.bloqueioDiretoria({ lojaId:'loja_mc', data:'2026-11-25', pagamentos:[{ formaId:'__fiado', valor:100 }] }, { nivel:'vendedora' }, 'editar', cx)), 'só fiado não é paga');
    t.ok(!(await R.bloqueioDiretoria({ lojaId:'loja_mc', data:'2026-11-26', pagamentos:[{ formaId:'pt_pix', valor:100, data:'2026-11-26' }] }, { nivel:'vendedora' }, 'editar', cx)), 'caixa do dia aberto: passa');
    t.ok(await R.bloqueioDiretoria({ lojaId:'loja_mc', criadoEm: new Date(2026,10,20,10).getTime(), data:'2026-12-10', pagamentos:[{ formaId:'pt_pix', valor:50, data:'2026-11-25' }] }, { nivel:'gerente' }, 'editar', cx, ()=>{}), 'pedido: vale o dia do pagamento (não a data de entrega)');
  } },
  { nome: 'R-046/R-047: cancelar via paga só no card; valor vira crédito', bug: 'cancelava fora do card e perguntava devolver em dinheiro', rodar: async ({ t, ler }) => {
    const { R } = regras();
    t.ok(R.soPeloCard({ pagamentos:[{ formaId:'pt_pix', valor:10 }] }, false, ()=>{}, false) && !R.soPeloCard({ pagamentos:[{ formaId:'pt_pix', valor:10 }] }, true, ()=>{}, false), 'fora do card bloqueia; no card passa');
    const v = ler('vendas.html'), o = ler('painel-ordens.html');
    t.ok(/<script src="cancelamento-regras\.js"><\/script>/.test(v) && /<script src="cancelamento-regras\.js"><\/script>/.test(o), 'as duas telas usam a mesma regra');
    t.ok(/CancRegras\.soPeloCard\(venda, MODO_CANCEL/.test(v) && (o.match(/CancRegras\.soPeloCard\(order, __viaDoCardCancel===order\.id/g) || []).length === 3, 'travas em cancelar/devolver (venda e pedido)');
    t.ok(/dest = \{ tipo:'credito' \};/.test(v) && /dest = \{ tipo:'credito' \};/.test(o) && !/dest = await perguntarDestinoEstorno\(recebido, !!cli, 'Esta venda'\)/.test(v) && !/dest = await perguntarDestinoEstorno\(recebido, !!cliDest, 'Este pedido'\)/.test(o), 'cancelamento da via: sempre crédito');
    t.ok(/soCredito \? `<select id="dv_forma" disabled><option value="__credito" selected>/.test(v) && /soCredito \? `<select id="do_forma" style="width:100%" disabled><option value="__credito" selected>/.test(o), 'item de via paga: só crédito');
    t.ok(/CancRegras\.bloqueioDiretoria\(v, currentUser, 'editar'/.test(v) && /CancRegras\.bloqueioDiretoria\(order, currentUser, 'editar', caixaFechadoEm, showToast\)\) somenteLeitura = true/.test(o), 'editar: venda e pedido');
  } },
  { nome: 'R-048 (substituída pela R-074): cancelamento no PDV, agora pelos botões Cancelar venda / Cancelar pedido', bug: '—', rodar: async ({ t, ler }) => {
    const s = ler('index.html');
    const pdv = s.slice(s.indexOf('const PDV_SUBMODULOS'), s.indexOf('const CAIXA_SUBMODULOS'));
    const adm = s.slice(s.indexOf('const CAIXA_SUBMODULOS'), s.indexOf('let caixaSubAtual'));
    t.ok(/cancv: +\{ label:'Cancelar venda'/.test(pdv) && /cancp: +\{ label:'Cancelar pedido'/.test(pdv) && !/cancv:|cancp:|cancel:/.test(adm), 'submódulos no PDV');
    t.ok(/if\(ativo\('vendas'\)\) out\.push\('cancv'\);/.test(s) && /if\(ativo\('os'\)\) out\.push\('cancp'\);/.test(s) && /\['pdv','reserva','os','orc','cancv','cancp'\]/.test(s), 'permissão');
    // 16/12 (Felipe, R-357/R-361): o atalho "cancelamento" abre o cartão CANCELAMENTO do PDV (os botões Cancelar saíram das vias)
    t.ok(/cancelamento:\['pdvg','cancel'\]/.test(s) && /cancel: +\{ label:'Cancelamento'/.test(pdv), 'atalho abre o cartão CANCELAMENTO no PDV');
  } },
] };
