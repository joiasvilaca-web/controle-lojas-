/* 16/12 (Felipe, R-351): (1) a via enviada para a fábrica não aparecia para quem já estava com a tela de Pedidos aberta — só depois de
   atualizar a página; (2) ao atualizar, o app voltava para os cartões do PDV em vez da tela em que a pessoa estava. */
const H = require('../lib/harness');
const via = (i, st) => ({ id: 'os_auto' + i, cliente: 'CLIENTE AUTO ' + i, telefone: '(32) 99999-000' + i, lojaId: 'loja_mc', status: st, data: H.hoje, criadoEm: Date.now() - i * 1000, codigoVia: 'MC90' + i + 'P', via: 'MC90' + i + 'P', itens: [], pagamentos: [], total: 100, serviceTypeId: '', vendedor: 'TESTE' });
module.exports = { casos: [
  { nome: 'Pedidos: via lançada/alterada em outro computador aparece sozinha, sem atualizar a página', bug: 'a tela só lia as vias ao abrir; a Fábrica não via a via enviada', rodar: async ({ browser, t }) => {
    let fila = [], pedidos = 0, desde = null;
    const servidor = b => {
      if (b && b.op === 'selectAll' && b.table === 'ordens_servico') return { ok: true, data: [{ id: 'os_auto1', payload: via(1, 'aguardando'), updated_at: '2026-12-16T10:00:00.000Z' }] };
      if (b && b.op === 'mudancas') { pedidos++; desde = b.params && b.params.desde; const d = fila; fila = []; return { data: d, mx: d.length ? d[d.length - 1].updated_at : null, mais: false }; }
    };
    const p = await H.abrir(browser, 'painel-ordens.html', { servidor }); await p.waitForTimeout(1500);
    t.ok(/CLIENTE AUTO 1/.test(await p.locator('#mainContent').innerText()), 'via inicial na lista'); t.ok(!/CLIENTE AUTO 2/.test(await p.locator('#mainContent').innerText()), 'via 2 ainda não existe');
    fila = [{ id: 'os_auto2', payload: via(2, 'enviado_fabrica'), updated_at: '2026-12-16T10:05:00.000Z' }, { id: 'os_auto1', payload: Object.assign(via(1, 'em_producao')), updated_at: '2026-12-16T10:05:01.000Z' }];
    await p.evaluate(() => window.__sincOrdens()); await p.waitForTimeout(400);
    t.igual(desde, '2026-12-16T10:00:00.000Z', 'pede só o que mudou depois da última via lida');
    t.ok(/CLIENTE AUTO 2/.test(await p.locator('#mainContent').innerText()), 'via nova apareceu sem atualizar a página');
    t.igual(await p.evaluate(() => orders.find(o => o.id === 'os_auto1').status), 'em_producao', 'status alterado por outra pessoa chegou');
    // alteração local ainda não gravada não é atropelada
    await p.evaluate(() => { orders.find(o => o.id === 'os_auto2').obsLocal = 'EDITANDO'; });
    fila = [{ id: 'os_auto2', payload: via(2, 'pronto'), updated_at: '2026-12-16T10:06:00.000Z' }];
    await p.evaluate(() => window.__sincOrdens()); await p.waitForTimeout(300);
    t.igual(await p.evaluate(() => orders.find(o => o.id === 'os_auto2').obsLocal), 'EDITANDO', 'não passa por cima do que está sendo alterado aqui');
    // com janela aberta não redesenha; redesenha quando fecha
    await p.evaluate(() => { const o = orders.find(x => x.id === 'os_auto2'); delete o.obsLocal; snapOrdem(o); openModal('<div id="jTeste">janela</div>'); });
    fila = [{ id: 'os_auto3', payload: via(3, 'aguardando'), updated_at: '2026-12-16T10:07:00.000Z' }];
    await p.evaluate(() => window.__sincOrdens()); await p.waitForTimeout(300);
    t.ok(await p.locator('#jTeste').count() === 1, 'janela aberta continua aberta'); t.ok(!/CLIENTE AUTO 3/.test(await p.locator('#mainContent').innerText()), 'não redesenha por baixo da janela');
    await p.evaluate(() => { closeModal(); return window.__sincOrdens(); }); await p.waitForTimeout(300);
    t.ok(/CLIENTE AUTO 3/.test(await p.locator('#mainContent').innerText()), 'redesenha assim que a janela fecha');
    t.ok(pedidos >= 4, 'consultou o servidor'); t.igual(p.errosJs.length, 0, 'sem erro de JS'); await p.context().close();
  } },
  { nome: 'Servidor e tela: consulta só o que mudou, a cada 30 s, e nada com a tela escondida', bug: 'sem atualização automática', rodar: async ({ t, ler }) => {
    const g = ler('db-gateway.ts'); t.ok(/if \(op==="mudancas"\)/.test(g), 'gateway tem a consulta de mudanças'); t.ok(/table!=="ordens_servico"\) return json\(\{error:"tabela sem mudanças"\},400\)/.test(g), 'só para pedidos');
    t.ok(/mudancas[\s\S]{0,900}filtrarPorLojaDoUsuario\(brutas,table,user\)/.test(g), 'respeita as lojas da pessoa');
    const s = ler('painel-ordens.html'); t.ok(/setInterval\(sincronizarOrdensRemotas, 30000\)/.test(s), 'a cada 30 s'); t.ok(/!osTelaVisivel\(\)/.test(s), 'não consulta com a tela escondida');
  } },
  { nome: 'Atualizar a página volta para a mesma tela (grupo + sub-tela)', bug: 'ao atualizar no PDV › Pedido o app voltava para os cartões do PDV', rodar: async ({ t, ler }) => {
    const s = ler('index.html');
    t.ok(/sub: \(moduloAtual && typeof subAtualDoGrupo === 'function'\) \? \(subAtualDoGrupo\(moduloAtual\) \|\| null\) : null/.test(s), 'a sessão guarda a sub-tela');
    t.ok(/addEventListener\('pagehide', \(\)=>\{ try\{ if\(__gatewaySenha && moduloAtual\) salvarSessao\(\)/.test(s), 'grava a tela ao atualizar/fechar');
    t.ok(/enterShell\(s\.modulo \|\| null, s\.sub \|\| null\)/.test(s), 'a restauração passa a sub-tela');
    t.ok(/if\(alvo && recarga && subInicial\) definirSubDoGrupo\(alvo\.id, subInicial\)/.test(s), 'só na recarga (abrir o app segue a regra da Agenda)');
  } },
] };
