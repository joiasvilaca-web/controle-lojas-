/* 16/12 (Felipe): R-354 a R-360 — tela inicial por nível, perfil Administração, loja só no topo para gerente/adm,
   Dashboard enxuto, Venda só do dia + pendências + sem Cancelar (cartão CANCELAMENTO no ADM), Pedido sem Agenda/Cancelar,
   Orçamento sem filtro (quadro por escopo) e Resumo do caixa por dia com setas. */
const H = require('../lib/harness'); const vm = require('vm');
const ONTEM = new Date(Date.now() - 86400e3).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const loginComo = (nivel, extra) => b => { if (b && (b.op === 'login' || b.op === 'validarSessao')) return { ok: true, user: Object.assign({ id: 'u1', nome: 'Ana', apelido: 'Ana', nivel, funcionarioId: 'f1', lojas: ['loja_jn'], permissoes: null }, extra || {}) }; };
const comoNivel = (p, nivel, lojas, perfil) => p.evaluate(([n, l, pf]) => { Object.assign(currentUser, { nivel: n, nome: 'Ana', apelido: 'Ana', funcionarioId: 'f1', lojas: l, permissoes: pf ? { _perfil: pf } : null }); }, [nivel, lojas, perfil || '']);
module.exports = { casos: [
  { nome: 'Venda (R-357): vendedora vê só as vendas de HOJE dela na loja do topo, sem filtros nem Cancelar; pendências no topo por escopo', bug: 'lista de vendas com filtros, outras datas e botão Cancelar confundia a vendedora', rodar: async ({ browser, t }) => {
    const p = await H.abrir(browser, 'vendas.html'); await p.waitForTimeout(800);
    await p.evaluate((ontem) => {
      window.__lojaAtual = { id: 'loja_jn', nome: 'Jardim Norte' };
      const v = id => vendas.find(x => x.id === id);
      Object.assign(v('v1'), { vendedora: 'Ana', lojaId: 'loja_jn' });                                  // hoje, dela, paga
      Object.assign(v('v2'), { vendedora: 'Bia', lojaId: 'loja_jn', pagamentos: [], valorTotal: 0 });   // hoje, de outra, sem pagamento lançado
      Object.assign(v('v3'), { vendedora: 'Ana', lojaId: 'loja_mc', data: ontem, pagamentos: [], valorTotal: 0 });   // ontem, dela, outra loja, sem pagamento
    }, ONTEM);
    const ver = async (nivel, lojas, perfil) => { await comoNivel(p, nivel, lojas, perfil); await p.evaluate(() => renderView()); await p.waitForTimeout(400);
      return { lista: await p.locator('#tabelaVendasWrap').innerText(), pend: await p.locator('#vendasPendBox').innerText(), filtros: await p.locator('.filters[role=search]:visible').count(), cancel: await p.locator('#btnCancelarVendaLista').count(), nova: await p.locator('#btnNovaVendaLista:visible').count() }; };
    let r = await ver('vendedora', ['loja_jn']);
    t.ok(/JN1V/.test(r.lista) && !/JN2V/.test(r.lista) && !/JN3V/.test(r.lista), 'vendedora: só a venda de hoje dela, na loja do topo: ' + r.lista.slice(0, 160));
    t.igual(r.filtros, 0, 'vendedora: sem filtros (loja, data)'); t.igual(r.cancel, 0, 'sem botão Cancelar'); t.igual(r.nova, 1, 'Nova venda continua');
    t.ok(/JN3V/.test(r.pend) && !/JN2V/.test(r.pend) && /Sem pagamento lançado/.test(r.pend), 'vendedora: pendências só dela (qualquer loja/data)');
    r = await ver('gerente', ['loja_jn']);
    t.ok(/JN1V/.test(r.lista) && /JN2V/.test(r.lista) && !/JN3V/.test(r.lista), 'gerente: todas as vendas de hoje da loja do topo');
    t.ok(/JN2V/.test(r.pend) && !/JN3V/.test(r.pend), 'gerente: pendências das lojas dela');
    r = await ver('gerente', ['loja_jn'], 'administrativo');
    t.ok(/JN2V/.test(r.pend) && /JN3V/.test(r.pend), 'administração: pendências de todas as lojas');
    r = await ver('diretoria', ['loja_mc', 'loja_jn']);
    t.ok(/JN2V/.test(r.pend) && /JN3V/.test(r.pend), 'diretoria: pendências de todas as lojas'); t.igual(r.filtros, 1, 'diretoria mantém os filtros'); t.igual(r.cancel, 0, 'diretoria também sem Cancelar');
    t.igual(await p.locator('.menu-mais-lista [data-cancelar], [data-cancelar]').count(), 0, 'menu da linha sem "Cancelar venda"');
    t.igual(p.errosJs.length, 0, 'sem erro de JS: ' + p.errosJs.join(' | ')); await p.context().close();
  } },
  { nome: 'Pedido (R-358): Agenda só para a Fábrica; sem Cancelar; BUSCAR VIA abre popup', bug: 'Agenda e Cancelar sobrando para loja', rodar: async ({ browser, t }) => {
    for (const nivel of ['vendedora', 'gerente', 'diretoria', 'oficina']) {
      const p = await H.abrir(browser, 'painel-ordens.html', { servidor: loginComo(nivel, { lojas: ['loja_mc'] }) }); await p.waitForTimeout(900);
      const abas = await p.evaluate(() => tabsForLevel().map(x => x.id));
      t.igual(abas.includes('agenda'), nivel === 'oficina', nivel + ': Agenda ' + (nivel === 'oficina' ? 'aparece' : 'não aparece'));
      t.igual(await p.locator('#btnCancelarPedidoPainel, #btnAgendaPainel').count(), 0, nivel + ': sem Cancelar e sem botão Agenda');
      t.igual(await p.locator('#btnBuscarViaPed:visible').count(), 1, nivel + ': BUSCAR VIA');
      t.igual(p.errosJs.length, 0, nivel + ': sem erro de JS: ' + p.errosJs.join(' | ')); await p.context().close();
    }
  } },
  { nome: 'Orçamento (R-359): sem filtro; o quadro mostra os da vendedora, das lojas da gerente e todos para diretoria/adm', bug: 'filtros e orçamentos alheios no quadro', rodar: async ({ browser, t }) => {
    const p = await H.abrir(browser, 'orcamentos.html'); await p.waitForTimeout(900);
    t.igual(await p.locator('.filters:visible').count(), 0, 'sem barra de filtro');
    await p.evaluate(() => { const q = id => orcamentos.find(x => x.id === id);
      Object.assign(q('q1'), { vendedora: 'Ana', lojaId: 'loja_mc' }); Object.assign(q('q2'), { vendedora: 'Bia', lojaId: 'loja_mc' }); Object.assign(q('q3'), { vendedora: 'Bia', lojaId: 'loja_jn' }); });
    const escopo = (nivel, lojas, perfil) => comoNivel(p, nivel, lojas, perfil).then(() => p.evaluate(() => orcamentos.filter(orcNoEscopo).map(o => o.id).sort().join(',')));
    t.igual(await escopo('vendedora', ['loja_mc']), 'q1', 'vendedora: só os dela');
    t.igual(await escopo('gerente', ['loja_mc']), 'q1,q2', 'gerente: os das lojas dela');
    t.igual(await escopo('gerente', ['loja_mc'], 'administrativo'), 'q1,q2,q3', 'administração: todos');
    t.igual(await escopo('diretoria', []), 'q1,q2,q3', 'diretoria: todos');
    t.ok(/const passaBase = o=>\{ if\(!orcNoEscopo\(o\)\) return false;/.test(H.ler('orcamentos.html')), 'o escopo entra no quadro/lista');
    t.igual(p.errosJs.length, 0, 'sem erro de JS: ' + p.errosJs.join(' | ')); await p.context().close();
  } },
  { nome: 'Resumo do caixa (R-360): um dia por vez com setas, sem de/até/hoje/pesquisar/seleção de loja; abre em hoje', bug: 'tela do caixa com filtros demais', rodar: async ({ browser, t }) => {
    const p = await H.abrir(browser, 'caixa.html', { servidor: loginComo('vendedora') }); await p.waitForTimeout(1500);
    t.igual(await p.locator('#cx_dia:visible').count(), 1, 'campo do dia');
    t.igual(await p.locator('#cx_dia').inputValue(), H.hoje, 'começa em hoje');
    t.ok(await p.locator('#cx_prox').isDisabled(), 'seta para frente desligada em hoje');
    await p.locator('#cx_ant').click(); await p.waitForTimeout(400);
    t.igual(await p.locator('#cx_dia').inputValue(), ONTEM, 'seta para trás volta um dia');
    t.ok(!(await p.locator('#cx_prox').isDisabled()), 'seta para frente liga');
    t.igual(await p.locator('#cx_hoje:visible, #cx_pesquisar:visible').count(), 0, 'sem Hoje e sem Pesquisar');
    t.igual(await p.locator('.cx-simples .campo:visible').count(), 0, 'sem de/até e sem loja');
    t.igual(p.errosJs.length, 0, 'sem erro de JS: ' + p.errosJs.join(' | ')); await p.context().close();
    const d = await H.abrir(browser, 'caixa.html'); await d.waitForTimeout(1500);
    t.igual(await d.locator('#cx_dia').count(), 0, 'diretoria mantém a barra completa'); await d.context().close();
  } },
  { nome: 'Dashboard (R-356): vendedora/gerente — meta no topo, gráficos recolhidos, Visão geral só com o total líquido', bug: 'dashboard cheio de gráficos para a vendedora', rodar: async ({ browser, t }) => {
    const s = H.ler('dashboard.html');
    t.ok(/function dashEnxuto\(\)\{ return !!\(currentUser && \(currentUser\.nivel === "vendedora" \|\| currentUser\.nivel === "gerente"\)\); \}/.test(s), 'enxuto para vendedora e gerente (inclusive Administração)');
    const i1 = s.indexOf('id="secMetasTopo"'), i2 = s.indexOf('id="secServOnline"', i1), i3 = s.indexOf('id="dashGfxRec"', i1);
    t.ok(i1 > 0 && i2 > i1 && i3 > i2, 'meta do mês no topo, acima do Serviço On Line; gráficos depois');
    t.ok(/<details class="section dash-gfx-rec" id="dashGfxRec"><summary>/.test(s), 'gráficos recolhidos (só abrem ao tocar)');
    t.ok(/Meu total líquido/.test(s) && /% da minha loja/.test(s) && /% do meu grupo/.test(s), 'Minhas vendas: meu total líquido, % da loja, % do grupo');
    t.ok(/ehMeuReg\(o\)/.test(s.slice(s.indexOf('function renderServicosOnline'), s.indexOf('function renderServicosOnline') + 4000)), 'Serviço On Line: só as dela em andamento');
  } },
  { nome: 'Shell e DP (R-354/R-355): Administração = gerente em todas as lojas; função atualiza sozinha; cartão CANCELAMENTO no PDV', bug: 'perfil Administrativo com acesso menor que o da gerente', rodar: async ({ t }) => {
    const d = H.ler('dp.html');
    t.ok(/const VERSAO_FN_ADM = 2;/.test(d) && /nome:'Administração', nivelBase:'gerente'/.test(d) && /permissoes:permissoesPadrao\('gerente'\)/.test(d), 'Administração com as permissões da gerente');
    t.ok(!/MODULOS_FORA_DO_ADM/.test(d), 'nada tirado da Administração');
    t.ok(/\(Number\(config\.funcoesAcesso\[i\]\.v\)\|\|0\) < VERSAO_FN_ADM\)\{ config\.funcoesAcesso\[i\] = funcaoAdministrativo\(\); reaplicarFuncao/.test(d), 'função antiga é atualizada ao abrir o DP');
    const s = H.ler('index.html');
    t.ok(/out\.push\('cancel'\)/.test(s) && /cancelamento:\['pdvg','cancel'\]/.test(s), 'CANCELAMENTO no PDV e atalho (R-361)');
    t.ok(/'Administração'/.test(s), 'rótulo do nível mostra Administração');
  } },
] };
