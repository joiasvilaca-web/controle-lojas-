/* 30/12 (Felipe, REGRAS.md R-418): vendedora devolve/cancela sem senha (vai trocar = crédito) e a gerência recebe aviso. */
const fs = require('fs'), path = require('path'), vm = require('vm');
module.exports = { casos: [
  { nome: 'Aviso da gerência: lista devoluções e cancelamentos pagos dos últimos 7 dias', bug: 'sem senha e sem aviso, a gerência não ficava sabendo', rodar: async ({ t, ler }) => {
    const ctx = vm.createContext({ window:{}, Date, String, Number, Object, Math, Array, JSON }); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'avisos-core.js'), 'utf8'), ctx);
    const R = ctx.window.AvisosCore.regras, agora = Date.parse('2026-12-30T20:00:00Z'), h = agora - 3600e3, velho = agora - 9*86400e3;
    const dev = (id, forma, em) => ({ id, tipoMov:'devolucao', formaDiferenca:forma, itemAntigoDescricao:'1x BRINCO', itemAntigoValor:343.2, criadoEm:em, feitoPor:'ANA' });
    const l = R.cancelamentosRecentes(
      [{ id:'v1', codigoVia:'JN1V', lojaId:'loja_jn', cliente:'X', status:'ativa', trocas:[dev('t1','__credito',h), dev('t2','pix',h-1), dev('t3','pix',velho), Object.assign(dev('t4','pix',h), { desfeita:true })] },
       { id:'v2', status:'cancelada', canceladoEm:h-2, canceladoPor:'ANA', cancelamentoDestino:{ tipo:'credito', valor:100 } },
       { id:'v3', status:'cancelada', canceladoEm:h }],
      [{ id:'p1', status:'cancelado', canceladoEm:h-3, cancelamentoDestino:{ tipo:'devolvido', valor:50 } }], agora);
    t.igual(l.map(x => x.id).join(), 't1,t2,v2,p1');
    t.igual(l.map(x => x.saiDinheiro).join(), 'false,true,false,true');
    const a = ler('avisos.html');
    t.ok(/if\(souGestao\)\{\n    const vendasAv/.test(a) && /data-cienteloc/.test(a), 'só gerência/diretoria, com Ciente');
  } },
  { nome: 'Caixa fechado: vendedora cancela e devolve, mas não edita', bug: 'troca dias depois travava em "só a diretoria"', rodar: async ({ t, ler }) => {
    const ctx = vm.createContext({ window:{}, Date, String, Number, Object, Math, Array, JSON, isFinite }); vm.runInContext(ler('cancelamento-regras.js'), ctx); const R = ctx.window.CancRegras;
    const via = { lojaId:'l', data:'2026-12-20', pagamentos:[{ formaId:'pix', valor:100, data:'2026-12-20' }] }, cx = async () => ({ fechado:true, por:'ANA' }), u = { nivel:'vendedora' };
    t.ok(!(await R.bloqueioDiretoria(via, u, 'cancelar', cx, () => {})), 'cancela');
    t.ok(!(await R.bloqueioDiretoria(via, u, 'devolver o item', cx, () => {})), 'devolve item');
    t.ok(await R.bloqueioDiretoria(via, u, 'editar', cx, () => {}), 'editar segue só diretoria');
    t.ok(!(await R.podeAnular(via, cx)), 'o dia já fechado não muda');
  } },
  { nome: 'Item de via paga em Pix: a janela oferece crédito para troca e a devolução', bug: 'JN788V: cliente ia trocar e a tela só devolvia o dinheiro', rodar: async ({ t, ler }) => {
    for (const [arq, id] of [['vendas.html','dv_forma'], ['painel-ordens.html','do_forma']]) {
      const s = ler(arq);
      t.ok(new RegExp('id="' + id + '"[^>]*><option value="" selected>Escolha…</option><option value="__credito">VAI TROCAR').test(s), arq + ': vai trocar, sem nada pré-marcado');
      t.ok(/DESISTIU — /.test(s), arq + ': desistiu devolve o dinheiro');
    }
  } },
] };
