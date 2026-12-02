/* 02/12 (Felipe, REGRAS.md R-154): via de antes do termo edita sem código; diretoria libera sem código. */
const vm = require('vm');
module.exports = { casos: [
  { nome: 'Ouro: via anterior ao termo não pede código; diretoria libera; gerente não', bug: 'MC131V (14/11) travava pedindo código ao editar', rodar: async ({ t, ler }) => {
    const pedidos = [];
    const win = { OuroItens: { ouroPago: (pags)=> (pags||[]).reduce((a,p)=> a + (p.formaId==='ouro' ? Number(p.valor)||0 : 0), 0) },
      OuroPag: { temOuro: (pags)=> (pags||[]).some(p=> p.formaId==='ouro' && Number(p.valor)>0) },
      Autorizacao: { pedir: async (o)=>{ pedidos.push(o); return win.__resp; } } };
    win.window = win; win.document = { getElementById: ()=>null, createElement: ()=>({ style:{}, classList:{add(){},remove(){}}, addEventListener(){}, querySelector:()=>null, querySelectorAll:()=>[] }), body:{ appendChild(){} }, head:{ appendChild(){} } };
    vm.runInNewContext(ler('ouro-core.js'), win);
    const OT = win.OuroTermo;
    t.ok(OT.TERMO_DESDE === '2026-11-27', 'corte do termo = 27/11');
    const antiga = { data:'2026-11-14', pagamentos:[{ formaId:'ouro', valor:1210 },{ formaId:'pix', valor:610 }] };
    const lg = OT.legadoDe(antiga, {});
    t.ok(lg && lg.ouroAntes === 1210, 'via de 14/11 é legado com ouro 1210');
    const h = { pagamentos: antiga.pagamentos.map(p=>({...p})), termo:{ viaCodigo:'MC131V' }, ouroLegado: lg };
    t.ok(OT.erro(h, {}) === null && h.termo.dispensado && h.termo.dispensado.motivo === 'anterior ao termo', 'edita sem código e marca anterior ao termo');
    const h2 = { pagamentos:[{ formaId:'ouro', valor:1500 }], termo:{ viaCodigo:'MC131V' }, ouroLegado: lg };
    t.ok(/código do cliente/.test(OT.erro(h2, {}) || ''), 'mudou o ouro: pede o código');
    t.ok(OT.legadoDe({ data:'2026-11-28', pagamentos: antiga.pagamentos }, {}) === null, 'via de depois do termo não é legado');
    t.ok(OT.legadoDe({ data:'2026-11-14', pagamentos: antiga.pagamentos, ouroTermo:{ status:'confirmado' } }, {}) === null, 'termo confirmado não é legado');
    const msgs = []; const diz = (m, ruim)=> msgs.push({ m, ruim });
    const h3 = { pagamentos:[{ formaId:'ouro', valor:900 }], termo:{ viaCodigo:'MC200V' } };
    win.__resp = { nome:'Camila', nivel:'gerente' };
    t.ok((await OT.liberarPelaDiretoria(h3, diz)) === false && !h3.termo.dispensado && /diretoria/.test(msgs[0].m), 'gerente não libera');
    win.__resp = { nome:'Felipe', nivel:'diretoria' };
    t.ok((await OT.liberarPelaDiretoria(h3, diz)) === true && h3.termo.dispensado.nivel === 'diretoria' && h3.termo.dispensado.por === 'Felipe', 'diretoria libera e grava na via');
    t.ok(pedidos[0].acao === 'ouro_termo_liberado_diretoria' && OT.erro(h3, {}) === null, 'vai para o LOG e a via salva');
    const ex = ler('vilaca-extras.js');
    t.ok(/id="oiLiberarDir"/.test(ex) && /liberarPelaDiretoria\(holder, diz\)/.test(ex), 'botão Liberar com senha da diretoria');
    t.ok(/ouroLegado: \(window\.OuroTermo && OuroTermo\.legadoDe\)/.test(ler('vendas.html')) && /ouroLegado: \(window\.OuroTermo && OuroTermo\.legadoDe\)/.test(ler('painel-ordens.html')), 'Venda e Pedido passam a via antiga');
  } },
] };
