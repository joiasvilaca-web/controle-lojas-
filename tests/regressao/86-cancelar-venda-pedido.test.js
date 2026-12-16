/* 01/12 (REGRAS.md R-074): o card Cancelamento foi dividido nos botões Cancelar venda (Venda) e Cancelar pedido (Pedido).
   16/12 (Felipe, R-357): os botões Cancelar saíram para todos; o cancelamento volta a ser feito num cartão só — CANCELAMENTO, no ADM
   (vendas e pedidos juntos) — 16/12 depois: no PDV (R-361). As duas telas ocultas do PDV continuam (atalhos antigos), sem cartão. */
module.exports = { casos: [
  { nome: 'Sem card Cancelamento; duas telas ocultas (venda e pedido) abertas pelos botões', bug: 'cancelamento num card só', rodar: async ({ t, ler }) => {
    const i = ler('index.html');
    const pdv = i.slice(i.indexOf('const PDV_SUBMODULOS'), i.indexOf('const CAIXA_SUBMODULOS'));
    const adm = i.slice(i.indexOf('const CAIXA_SUBMODULOS'), i.indexOf('let caixaSubAtual'));
    t.ok(/cancel: \{ label:'Cancelamento', icon:'↩️', src:'vendas\.html\?modo=cancelamento', permModulo:'cancelamento' \}/.test(pdv) && !/cancel:/.test(adm), 'cartão CANCELAMENTO no PDV (vendas e pedidos), fora do ADM (R-361)');
    t.ok(/if\(ativo\('vendas'\) \|\| ativo\('os'\)\) out\.push\('cancel'\);/.test(i) && /cancel:\{ icone:'undo', +titulo:'CANCELAMENTO'/.test(i), 'cartão aparece para quem tem Venda ou Pedido');
    t.ok(/src:'vendas\.html\?modo=cancelamento&tipo=venda'/.test(i) && /src:'vendas\.html\?modo=cancelamento&tipo=pedido'/.test(i), 'duas telas');
    t.ok(/x!=='cancv' && x!=='cancp'/.test(i), 'sem cartão no PDV');
    t.ok(/cancelamento_venda:\['pdvg','cancv'\]/.test(i) && /cancelamento_pedido:\['pdvg','cancp'\]/.test(i), 'atalhos dos botões');
  } },
  { nome: 'Sem botão Cancelar na Venda nem no Pedido (R-357); menu da venda sem "Cancelar venda"', bug: 'cancelamento em vários lugares', rodar: async ({ t, ler }) => {
    const v = ler('vendas.html'), o = ler('painel-ordens.html');
    t.ok(!/id="btnCancelarVendaLista"/.test(v) && /id="btnNovaVendaLista"/.test(v) && !/data-cancelar=/.test(v), 'Venda: sem Cancelar; Nova venda continua');
    t.ok(!/id="btnCancelarPedidoPainel"/.test(o) && /id="btnNovoPedidoPainel"/.test(o), 'Pedido: sem Cancelar; Novo pedido continua');
    t.ok(/TIPO_CANC==='venda' \? vs : TIPO_CANC==='pedido' \? os : vs\.concat\(os\)/.test(v), 'cada tela só com a sua via');
  } },
  { nome: 'Cancelar via paga manda para o botão certo', bug: 'aviso apontava para o card', rodar: async ({ t }) => {
    const fs = require('fs'), path = require('path'), vm = require('vm');
    const msgs = [], av = [];
    const ctx = vm.createContext({ window:{ alert:()=>{}, parent:{ postMessage: m=> msgs.push(m) } }, Date, String, Number, Object, isFinite, JSON });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'cancelamento-regras.js'), 'utf8'), ctx);
    const R = ctx.window.CancRegras, paga = { pagamentos:[{ formaId:'pt_pix', valor:10 }] };
    t.ok(R.soPeloCard(paga, false, m=> av.push(m), true, 'pedido') && R.soPeloCard(paga, false, m=> av.push(m), true, 'venda'), 'bloqueia fora da tela de cancelar');
    t.ok(msgs[0].alvo === 'cancelamento' && msgs[1].alvo === 'cancelamento' && /cartão CANCELAMENTO/.test(av[0]) && !/no ADM/.test(av[0]), 'abre o cartão CANCELAMENTO (R-357/R-361)');
  } },
] };
