/* 02/12 (Felipe, REGRAS.md R-156): travas do crédito do cliente. */
const vm = require('vm');
function carregar(ler, respostas){
  const win = { SUPABASE_URL:'https://x', SUPABASE_ANON_KEY:'k', __perguntas:[], confirm: (m)=>{ win.__perguntas.push(m); return win.__confirma; } };
  win.window = win;
  const fetchFalso = async (url, o)=>{ const b = JSON.parse(o.body); win.__ultimo = b; if(respostas.falha) throw new Error('rede'); return { json: async ()=> ({ data: respostas[b.op] || [] }) }; };
  vm.runInNewContext(ler('credito-guardas.js'), Object.assign(win, { fetch: fetchFalso, AbortController, setTimeout, clearTimeout }));
  return win;
}
const DIA = Date.parse('2026-11-16T14:10:00-03:00');
module.exports = { casos: [
  { nome: 'Via gêmea: avisa ao lançar e trava o crédito ao cancelar (caso Janaina)', bug: 'venda lançada 2x e cancelada virou crédito de 4.999', rodar: async ({ t, ler }) => {
    const resp = {}; const win = carregar(ler, resp); const G = win.CreditoGuardas;
    const jv126 = { id:'v1', codigoVia:'JV126V', cliente:'JANAINA MARTIS RIBEIRO', telefone:'(32) 98817-0603', valorTotal:4999.01, status:'ativa', criadoEm:DIA, pagamentos:[{ formaId:'pt_pix', valor:4999.01 }] };
    const jv127 = { id:'v2', codigoVia:'JV127V', cliente:'Janaína Martis Ribeiro', telefone:'32988170603', valorTotal:4999, status:'ativa', criadoEm:DIA + 23*60000, pagamentos:[{ formaId:'pt_pix', valor:4999 }] };
    const outra = { id:'v3', codigoVia:'JV128V', cliente:'OUTRA PESSOA', telefone:'', valorTotal:4999, status:'ativa', criadoEm:DIA, pagamentos:[{ formaId:'pt_pix', valor:4999 }] };
    const g = G.gemeasEm(jv127, [jv126, jv127, outra], 'venda');
    t.ok(g.length === 1 && g[0].codigo === 'JV126V' && g[0].igual === true, 'acha a gêmea (mesmo cliente com acento/telefone, R$ 0,01 de diferença)');
    t.ok(G.gemeasEm(jv127, [Object.assign({}, jv126, { status:'cancelada' })], 'venda').length === 0, 'via cancelada não conta');
    t.ok(G.gemeasEm(jv127, [Object.assign({}, jv126, { criadoEm: DIA - 26*3600000 })], 'venda').length === 0, 'outro dia não conta');
    win.__confirma = false;
    t.ok((await G.confirmarNovaVia(jv127, { locais:[jv126], tipoLocal:'venda' })) === false && /duplicidade/.test(win.__perguntas[0]) && /JV126V/.test(win.__perguntas[0]), 'ao lançar: pergunta e respeita o Cancelar');
    t.ok((await G.confirmarNovaVia(outra, { locais:[jv126], tipoLocal:'venda' })) === true, 'cliente diferente lança direto');
    const menor = Object.assign({}, jv126, { id:'v9', valorTotal:300, pagamentos:[{ formaId:'pt_pix', valor:300 }] });
    t.ok((await G.confirmarNovaVia(menor, { locais:[jv126], tipoLocal:'venda' })) === true, 'mesmo cliente com outro valor lança sem perguntar');
    const pedidos = []; const pedir = async (acao, resumo)=>{ pedidos.push({ acao, resumo }); return win.__senha; };
    win.__senha = null;
    let r = await G.liberarCreditoNoCancelamento(jv127, 4999, { locais:[jv126], tipoLocal:'venda', pedirSenha: pedir });
    t.ok(r.ok === false && pedidos[0].acao === 'credito_com_outra_via' && /DUPLICIDADE/.test(pedidos[0].resumo) && /JV126V/.test(pedidos[0].resumo), 'ao cancelar: sem senha, não gera crédito');
    win.__senha = { nome:'CAMILA' };
    r = await G.liberarCreditoNoCancelamento(jv127, 4999, { locais:[jv126], tipoLocal:'venda', pedirSenha: pedir });
    t.ok(r.ok === true && r.autorizadoPor === 'CAMILA', 'com senha da gerência, libera e guarda quem liberou');
    r = await G.liberarCreditoNoCancelamento(menor, 300, { locais:[jv126], tipoLocal:'venda', pedirSenha: pedir });
    t.ok(/outra via no mesmo dia/.test(pedidos[2].resumo), 'outra via no dia com valor diferente também pede senha (caso Lays)');
    t.ok((await G.liberarCreditoNoCancelamento(outra, 4999, { locais:[jv126], tipoLocal:'venda', pedirSenha: pedir })).ok === true && pedidos.length === 3, 'sem outra via: segue sem senha');
    resp.gemeas = [{ id:'o1', tipo:'pedido', codigo:'MC183P', valor:7800, recebido:7800, igual:true }];
    const mc261 = { id:'v7', cliente:'MARCELO', valorTotal:7800, criadoEm:DIA, status:'ativa', pagamentos:[{ formaId:'cartao', valor:7800 }] };
    const gs = await G.gemeas(mc261, { locais:[], tipoLocal:'venda', sessao:'sess_x' });
    t.ok(gs.length === 1 && gs[0].codigo === 'MC183P' && win.__ultimo.op === 'gemeas' && win.__ultimo.dia === '2026-11-16', 'venda x pedido: pergunta ao servidor (caso Marcelo)');
    resp.falha = true;
    t.ok((await G.gemeas(mc261, { locais:[], sessao:'sess_x' })).length === 0, 'servidor fora: não trava a loja');
  } },
  { nome: 'Sobra de ouro alta e devolução acima do recebido pedem senha; cadastro relido do servidor', bug: 'sobra de ouro de 27.840 virou crédito sem conferência', rodar: async ({ t, ler }) => {
    const win = carregar(ler, {}); const G = win.CreditoGuardas;
    const pedidos = []; const pedir = async (acao, resumo)=>{ pedidos.push({ acao, resumo }); return win.__senha; };
    t.ok(G.LIMITE_SOBRA_OURO === 500, 'limite da sobra de ouro = R$ 500');
    t.ok((await G.liberarSobraOuro(220, 0, { pedirSenha: pedir })) === true && pedidos.length === 0, 'sobra pequena passa direto');
    win.__senha = null;
    t.ok((await G.liberarSobraOuro(27840, 0, { cliente:'ISABELA', pedirSenha: pedir })) === null && pedidos[0].acao === 'credito_sobra_ouro', 'sobra alta sem senha: não passa');
    win.__senha = { nome:'FELIPE' };
    t.ok((await G.liberarSobraOuro(27840, 0, { pedirSenha: pedir })).nome === 'FELIPE', 'sobra alta com senha: passa');
    t.ok((await G.liberarSobraOuro(6200, 6200, { pedirSenha: pedir })) === true, 'edição sem aumentar a sobra não pede de novo');
    const fiada = { pagamentos:[{ formaId:'pt_pix', valor:2210 }, { formaId:'__fiado', valor:1040 }], trocas:[] };
    t.ok(G.tetoDevolucaoCredito(fiada) === 2210, 'teto = só o que entrou (fiado em aberto não conta)');
    const comCred = { pagamentos:[{ formaId:'__credito', valor:500 }, { formaId:'pt_dinheiro', valor:100 }], trocas:[{ diferenca:-200, formaDiferenca:'__credito' }] };
    t.ok(G.tetoDevolucaoCredito(comCred) === 400, 'crédito usado volta; o que já foi devolvido desconta');
    win.__senha = null; const n = pedidos.length;
    t.ok((await G.liberarDevolucaoCredito(fiada, 2000, { pedirSenha: pedir })) === true && pedidos.length === n, 'devolução dentro do teto passa');
    t.ok((await G.liberarDevolucaoCredito(fiada, 3250, { pedirSenha: pedir })) === null && pedidos[n].acao === 'credito_devolucao_acima_do_recebido', 'acima do teto sem senha: não passa');
    const cli = { id:'c1', credito:1000, creditoMovimentos:[{ valor:1000 }] };
    await G.atualizarCliente(async ()=> ({ data:{ payload:{ id:'c1', credito:0, creditoMovimentos:[{ valor:1000 }, { valor:-1000 }], fiadoDebitos:[] } } }), cli);
    t.ok(cli.credito === 0 && cli.creditoMovimentos.length === 2, 'saldo da tela é trocado pelo do servidor');
    await G.atualizarCliente(async ()=> { throw new Error('rede'); }, cli);
    t.ok(cli.credito === 0, 'falha de conexão não estraga o cadastro em memória');
  } },
  { nome: 'Venda, Pedido e Início ligados às travas', bug: 'trava existia mas a tela não chamava', rodar: async ({ t, ler }) => {
    const v = ler('vendas.html'), o = ler('painel-ordens.html'), i = ler('index.html');
    for (const [nome, s] of [['Venda', v], ['Pedido', o]]) {
      t.ok(/<script src="credito-guardas\.js"><\/script>/.test(s), nome + ': carrega o módulo');
      t.ok(/CreditoGuardas\.confirmarNovaVia\(/.test(s), nome + ': avisa duplicidade ao lançar');
      t.ok(/CreditoGuardas\.liberarCreditoNoCancelamento\(/.test(s), nome + ': trava o crédito no cancelamento');
      t.ok((s.match(/CreditoGuardas\.liberarSobraOuro\(/g) || []).length >= 2, nome + ': sobra de ouro (nova e edição)');
      t.ok(/CreditoGuardas\.liberarDevolucaoCredito\(/.test(s), nome + ': devolução como crédito');
      t.ok(/CreditoGuardas\.atualizarCliente\(gatewayCall/.test(s), nome + ': relê o cadastro');
    }
    t.ok(/async function mostrarAuditoriaCredito\(\)/.test(i) && (i.match(/mostrarAuditoriaCredito\(\)\)/g) || []).length === 2 && /currentUser\.nivel !== 'diretoria'/.test(i), 'Início: popup da auditoria só para a diretoria, nas duas entradas');
    const fn = ler('creditos-guarda.ts');
    t.ok(/b\.op === "gemeas"/.test(fn) && /user\.nivel !== "diretoria"/.test(fn) && /b\.op === "auditoria"/.test(fn) && /b\.op === "visto"/.test(fn), 'função do servidor: gêmeas para todos, auditoria só diretoria');
  } },
] };
