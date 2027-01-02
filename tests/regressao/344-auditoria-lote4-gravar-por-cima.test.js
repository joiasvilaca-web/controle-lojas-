/* 02/01/2027 (Felipe, REGRAS.md R-427): Lote 4 da auditoria — gravação por cima (confere o servidor antes de salvar). */
const vm = require('vm');
module.exports = { casos: [
  { nome: 'Mescla: o que mudou no servidor não se perde; conflito vale a tela e é avisado', bug: 'a tela antiga gravava a via inteira e apagava pagamento/status lançado em outro computador', rodar: async ({ t, ler }) => {
    const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(ler('mesclar3.js'), ctx); const M = ctx.window.Mesclar3;
    const base = { id: 'o1', status: 'em_producao', obs: 'A', pagamentos: [{ formaId: 'f', valor: 100 }], itens: [{ id: 'i1', q: 1 }, { id: 'i2', q: 1 }], historico: [{ em: '1', acao: 'criou' }], msgEnviadas: {} };
    const local = JSON.parse(JSON.stringify(base)); local.obs = 'B'; local.itens[0].q = 2; local.historico.push({ em: '3', acao: 'editou obs' });
    const serv = JSON.parse(JSON.stringify(base)); serv.status = 'pronto'; serv.pagamentos.push({ formaId: 'f', valor: 50 }); serv.itens[1].q = 5; serv.itens.push({ id: 'i3', q: 1 }); serv.historico.push({ em: '2', acao: 'fábrica: pronto' }); serv.msgEnviadas = { pronto: 'x' };
    const r = M.objeto(local, base, serv, { uniao: ['historico'] });
    t.igual(local.status, 'pronto', 'status da Fábrica chega');
    t.igual(local.pagamentos.length, 2, 'pagamento lançado em outro computador não some');
    t.igual(local.obs, 'B', 'o que a tela mudou continua');
    t.igual(JSON.stringify(local.itens.map(i => i.q)), '[2,5,1]', 'itens juntados um a um (tela + servidor + novo)');
    t.igual(local.historico.length, 3, 'histórico soma as duas linhas novas');
    t.igual(local.msgEnviadas.pronto, 'x', 'marca de aviso enviado não volta atrás (não reenvia)');
    t.igual(r.conflitos.length, 0);
    const l2 = JSON.parse(JSON.stringify(base)); l2.status = 'entregue'; const s2 = JSON.parse(JSON.stringify(base)); s2.status = 'pronto';
    const r2 = M.objeto(l2, base, s2, {}); t.ok(l2.status === 'entregue' && r2.conflitos.join() === 'status', 'os dois mudaram o mesmo campo: vale a tela e avisa');
    const l3 = JSON.parse(JSON.stringify(base)); l3.itens = l3.itens.filter(i => i.id !== 'i2'); const s3 = JSON.parse(JSON.stringify(base)); s3.obs = 'Z';
    M.objeto(l3, base, s3, {}); t.ok(l3.itens.length === 1 && l3.obs === 'Z', 'item apagado na tela continua apagado');
    const l4 = { id: 'x', historico: [], autoAgenda: { em: 1 } }, s4 = { id: 'x', historico: [], autoAgenda: { em: 1 } }, r4 = { id: 'x' };
    M.objeto(l4, s4, r4, {}); t.ok(Array.isArray(l4.historico) && l4.autoAgenda === undefined, 'campo apagado no servidor sai; valor-padrão vazio da tela fica');
    const cfgB = { users: [{ id: 'u1', nome: 'A', sessoes: [1] }], metasMensais: { a: 1 } }, cfgL = JSON.parse(JSON.stringify(cfgB)), cfgS = JSON.parse(JSON.stringify(cfgB));
    cfgL.users[0].nome = 'AA'; cfgS.users[0].sessoes = [1, 2]; cfgS.users.push({ id: 'u2', nome: 'NOVO' }); cfgS.metasMensais = { a: 9 };
    M.objeto(cfgL, cfgB, cfgS, {});
    t.ok(cfgL.users.length === 2 && cfgL.users[0].nome === 'AA' && cfgL.users[0].sessoes.length === 2 && cfgL.metasMensais.a === 9, 'configuração: usuário novo, sessão e meta do servidor ficam');
  } },
  { nome: 'Telas e servidor usam a conferência antes de gravar', bug: 'pedido, configuração, cliente, transferência e robô gravavam a cópia antiga inteira', rodar: async ({ t, ler }) => {
    const po = ler('painel-ordens.html'), ix = ler('index.html'), tr = ler('transferencias-reposicoes.html'), g = ler('db-gateway.ts'), ro = ler('acompanhamento-auto.ts'), mk = ler('marketing.html');
    for (const [n, s] of [['pedidos', po], ['shell', ix], ['transferências', tr]]) t.ok(/<script src="mesclar3\.js"><\/script>/.test(s), n + ' carrega a mescla');
    t.ok(/Mesclar3\.objeto\(order, JSON\.parse\(__base\), f\.data\.payload, \{ uniao:\['historico','acoesLog'\] \}\)/.test(po), 'pedido: junta antes de gravar');
    t.ok(/else if\(await storageGet\('os_excluida_'\+order\.id, true\)\)\{ __sumidas\.push\(order\); return; \}/.test(po), 'pedido excluído não é recriado');
    t.ok(/Mesclar3\.objeto\(config, __configBase, f\.data, \{\}\)/.test(ix) && ix.indexOf('Mesclar3.objeto(config, __configBase') < ix.indexOf("op:'saveConfig', params:{ payload: config }"), 'configuração: junta antes de salvar');
    t.ok(/payload:novo \}, manterSaldos:true \}/.test(ix) && /manterSaldos:true/.test(mk), 'edição de cadastro pede para manter os saldos');
    t.ok(/CLIENTE_SALDOS=\["credito","creditoMovimentos","fiadoDebitos","cashback"\]/.test(g) && /table==="clientes_cadastro" && params\.manterSaldos===true/.test(g), 'servidor repõe crédito, fiado e cashback do banco');
    t.ok(/async function gravarSoMudancas\(/.test(ro) && (ro.match(/await gravarSoMudancas\(f\.tabela, f\.id, regLido, reg, /g) || []).length === 2 && !/from\(f\.tabela\)\.update\(\{ payload: reg,/.test(ro), 'robô grava só o que mudou');
    t.ok(/if\(!\(await podeExcluirTransf\(tab, state\[tab\]\.find/.test(tr) && /!wasUnsavedNew && !\(await podeExcluirTransf\(key, r\)\)/.test(tr), 'transferência com baixa sem entrada não é excluída');
    t.ok(/itensMudaramDepoisDaBaixa\(r, antes\)/.test(tr) && /Mesclar3\.objeto\(record, JSON\.parse\(__baseTransf\.get\(record\.id\)\), f, \{\}\)/.test(tr), 'transferência: itens travados depois da baixa e mescla ao gravar');
  } },
] };
