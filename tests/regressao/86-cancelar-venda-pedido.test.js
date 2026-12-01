/* 01/12 (REGRAS.md R-074): o card Cancelamento foi dividido nos botões Cancelar venda (Venda) e Cancelar pedido (Pedido). */
module.exports = { casos: [
  { nome: 'Sem card Cancelamento; duas telas ocultas (venda e pedido) abertas pelos botões', bug: 'cancelamento num card só', rodar: async ({ t, ler }) => {
    const i = ler('index.html');
    t.ok(!/titulo:'CANCELAMENTO'/.test(i), 'card Cancelamento excluído');
    t.ok(/src:'vendas\.html\?modo=cancelamento&tipo=venda'/.test(i) && /src:'vendas\.html\?modo=cancelamento&tipo=pedido'/.test(i), 'duas telas');
    t.ok(/x!=='cancv' && x!=='cancp'/.test(i), 'sem cartão no PDV');
    t.ok(/cancelamento_venda:\['pdvg','cancv'\]/.test(i) && /cancelamento_pedido:\['pdvg','cancp'\]/.test(i), 'atalhos dos botões');
  } },
  { nome: 'Botões ao lado de Nova venda e de Novo pedido', bug: 'sem botão cancelar', rodar: async ({ t, ler }) => {
    const v = ler('vendas.html'), o = ler('painel-ordens.html');
    t.ok(/id="btnCancelarVendaLista"[^\n]*\n[^\n]*id="btnNovaVendaLista"/.test(v) && /alvo:'cancelamento_venda'/.test(v), 'Venda');
    t.ok(/id="btnCancelarPedidoPainel"[^\n]*<button class="btn btn-accent" id="btnNovoPedidoPainel"/.test(o) && /alvo:'cancelamento_pedido'/.test(o), 'Pedido');
    t.ok(/TIPO_CANC==='venda' \? vs : TIPO_CANC==='pedido' \? os : vs\.concat\(os\)/.test(v), 'cada tela só com a sua via');
  } },
  { nome: 'Cancelar via paga manda para o botão certo', bug: 'aviso apontava para o card', rodar: async ({ t }) => {
    const fs = require('fs'), path = require('path'), vm = require('vm');
    const msgs = [], av = [];
    const ctx = vm.createContext({ window:{ alert:()=>{}, parent:{ postMessage: m=> msgs.push(m) } }, Date, String, Number, Object, isFinite, JSON });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'cancelamento-regras.js'), 'utf8'), ctx);
    const R = ctx.window.CancRegras, paga = { pagamentos:[{ formaId:'pt_pix', valor:10 }] };
    t.ok(R.soPeloCard(paga, false, m=> av.push(m), true, 'pedido') && R.soPeloCard(paga, false, m=> av.push(m), true, 'venda'), 'bloqueia fora da tela de cancelar');
    t.ok(msgs[0].alvo === 'cancelamento_pedido' && msgs[1].alvo === 'cancelamento_venda' && /CANCELAR PEDIDO/.test(av[0]), 'abre a tela certa');
  } },
] };
