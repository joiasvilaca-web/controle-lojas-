/* R-419 (01/01/2027, Felipe): agendamento automático da Nova venda — manda o maior prazo, na 1ª data com vaga dele; o resto vai junto sem autorização
 * e ocupa a vaga do tipo dele (o dia lota ou sobra vaga para os próximos). */
const H = require('../lib/harness');
const TIPOS = [
  { id: 'fs', nome: 'FABRICACAO SEM CRAVACAO', grupoId: 'gf', maxPorDia: 2, prazoMinimoDias: 15 }, { id: 'fc', nome: 'FABRICACAO COM CRAVACAO', grupoId: 'gf', maxPorDia: 2, prazoMinimoDias: 20 },
  { id: 'as', nome: 'ALIANÇA SEM CRAVACAO', grupoId: 'ga', maxPorDia: 2, prazoMinimoDias: 7 }, { id: 'ac', nome: 'ALIANÇA COM CRAVACAO', grupoId: 'ga', maxPorDia: 2, prazoMinimoDias: 12 },
  { id: 'ss', nome: 'SERVIÇO SEM CRAVACAO', grupoId: 'gs', maxPorDia: 3, prazoMinimoDias: 7 }, { id: 'sc', nome: 'SERVIÇO COM CRAVACAO', grupoId: 'gs', maxPorDia: 3, prazoMinimoDias: 12 },
  { id: 'gr', nome: 'GRAVACAO COPO/JOIA', maxPorDia: 10, prazoMinimoDias: 2 },
  { id: 'ra', nome: 'RELOGIO ASSISTENCIA AUTORIZADA', maxPorDia: 2, prazoMinimoDias: 30 }, { id: 'rj', nome: 'RELOGIO ASSISTENCIA JUIZ DE FORA', maxPorDia: 2, prazoMinimoDias: 10 }];
const PRODS = [{ id: 'p8', nome: '8 ANEL F1,0 OURO 18K', tipoVenda: 'joiaVilacaOuro', precoVenda: 1000, vendavel: true, estoquePorLoja: {} }, { id: 's1', nome: '1 SERVIÇO OURO SOLDA ANEL', tipo: 'Serviço', precoVenda: 80, vendavel: true, estoquePorLoja: {} }];
const cfg = Object.assign({}, H.cfg, { serviceTypes: TIPOS });
const servidor = b => b.op === 'getConfig' ? { ok: true, data: cfg } : /select(Page|All)/.test(b.op) && b.table === 'produtos_estoque' ? { ok: true, data: PRODS.map(p => ({ id: p.id, payload: p })), fim: true } : undefined;
const abrir = async (browser, arq) => { const p = await H.abrir(browser, arq, { w: 420, servidor }); await p.waitForTimeout(800); await p.evaluate(T => { config.serviceTypes = T; orders = [];
  window.F = (n = 1) => ({ id: 'f' + Math.random(), produto: '8 ANEL F1,0 OURO 18K', produtoEstoqueId: 'p8', destino: 'fabricar', quantidade: n, _modo: 'ok' });
  window.S = (nome = '1 SERVIÇO OURO SOLDA ANEL', n = 1) => ({ id: 's' + Math.random(), produto: nome, tipoItem: 'servico', destino: 'fabrica', quantidade: n, _modo: 'ok' }); }, TIPOS); return p; };
module.exports = { casos: [
  { nome: 'plano: maior prazo manda, resto junto; vagas por tipo', bug: 'regra nova R-419', rodar: async ({ t, browser }) => {
    const p = await abrir(browser, 'painel-ordens.html');
    const r = await p.evaluate(() => {
      const v = (i, c, f) => { const x = planoAgendaVia(i, c, f); return x && [x.principal, x.qtd, JSON.stringify(x.vagasTipo), x.falta].join(' '); };
      const al = { id: 'a', produto: '8 ALIANÇA F5,0 OURO 18K', destino: 'fabricar', _modo: 'ok' }, leva = { id: 'l', produto: '8 ANEL', destino: 'leva', _modo: 'ok' };
      return [v([F(), S(), S()], 'nao'), v([F(), S()], 'sim'), v([F()], ''), v([S(), S('1 SERVIÇO CRAVAÇÃO OURO')], ''), v([al, S()], 'nao'), v([al, F()], 'nao'), v([S('1 SERVIÇO GRAVAÇÃO JOIAS')], ''), v([leva], ''), v([F(), S(undefined, 5)], 'nao'), v([S(undefined, 5)], ''), v([F(), S()], '', 'fc'), v([F(), S('1 SERVIÇO CRAVAÇÃO OURO')], ''), v([F(), S('1 SERVIÇO CRAVAÇÃO OURO')], 'nao'), v([S('1 SERVIÇO RELÓGIO (JUIZ DE FORA)'), S()], ''), v([S('1 SERVIÇO RELÓGIO (ASSISTÊNCIA TÉCNICA)'), F()], 'nao')];
    });
    t.igual(r.join(' | '), ['fs 1 {"fs":1,"ss":2} ', 'fc 1 {"fc":1,"ss":1} ', ' 0 {} cravacao', 'sc 2 {"ss":1,"sc":1} ', 'as 1 {"as":1,"ss":1} ', 'fs 1 {"as":1,"fs":1} ', 'gr 1 {"gr":1} ', '', 'fs 1 {"fs":1,"ss":5} ', 'ss 3 {"ss":5} ', 'fc 1 {"ss":1,"fc":1} ', 'fc 1 {"fc":1,"sc":1} ', 'fc 1 {"fc":1,"sc":1} ', 'rj 1 {"rj":1,"ss":1} ', 'ra 1 {"fs":1,"ra":1} '].join(' | '), 'planos');
    const d = await p.evaluate(() => {
      const dia = proximaDataDisponivel('fs', null, 1), base = { data: dia, status: 'aguardando' };
      const livre = id => { const x = checkSlot(id, dia, null, 1); return [x.ocupadas, x.quantidadeOk].join(); };
      const o = []; orders = [{ id: '1', serviceTypeId: 'fs', vagas: 1, vagasTipo: { fs: 1, ss: 1 }, ...base }]; o.push(livre('fs'), livre('ss'));
      orders = [{ id: '1', serviceTypeId: 'fs', vagas: 1, vagasTipo: { fs: 1, ss: 5 }, ...base }]; o.push(livre('fs'), livre('sc'));
      orders = [{ id: '1', serviceTypeId: 'ss', vagas: 2, ...base }]; o.push(livre('fs'), livre('ss'));
      orders = [{ id: '1', serviceTypeId: 'fs', vagas: 2, ...base }]; const pula = proximaDataDisponivel('fs', null, 1) > dia; orders = [{ id: '1', serviceTypeId: 'ss', vagas: 3, ...base }]; const naoPula = proximaDataDisponivel('fs', null, 1) === dia;
      return o.join(' ') + ' ' + pula + ' ' + naoPula; });
    t.igual(d, '1,true 1,true 1,true 5,false 0,true 2,true true true', 'sobra vaga quando cabe; lota quando passa; serviço lotado não segura a fabricação; via antiga conta igual');
    await p.context().close();
  } },
  { nome: 'tela: pergunta só a cravação, marca a data e lança sem autorização', bug: 'regra nova R-419', rodar: async ({ t, browser }) => {
    const p = await abrir(browser, 'painel-ordens.html?modo=unica'); await p.evaluate(() => {
      window.__itensHolder.itens.splice(0, 9, { ...F(), valorUnitario: 1000, acessorio: 'nao' }, { ...S(undefined, 5), produtoEstoqueId: 's1', valorUnitario: 80, pesoEntrada: 2 });
      const d = proximaDataDisponivel('fs', null, 1); window.__dia = d; orders = [{ id: 'x', serviceTypeId: 'ss', vagas: 3, data: d, status: 'aguardando' }];
      TelaUnica.abrir('itens'); TelaUnica.conferir(); });
    await p.click('#tuOk'); await p.waitForTimeout(300); await p.evaluate(() => TelaUnica.abrir('agenda'));
    t.ok(await p.locator('[data-tucrav]:visible').count() === 2 && !await p.locator('#f_servico').isVisible() && !await p.locator('#f_data').isVisible(), 'antes de responder, só a pergunta da cravação');
    await p.click('[data-tucrav="nao"]'); await p.waitForTimeout(200);
    const r = await p.evaluate(() => ({ tipo: document.getElementById('f_servico').value, ok: document.getElementById('f_data').value === window.__dia, txt: document.getElementById('tuAgenda').innerText, lancar: document.getElementById('btnSalvarOrdem').style.display !== 'none', perm: document.getElementById('btnSolicitarPerm').style.display }));
    t.ok(r.tipo === 'fs' && r.ok && /SERVIÇO SEM CRAVACAO \(5\)/.test(r.txt) && r.lancar && r.perm === 'none', 'vai na data da fabricação com o serviço lotado, sem pedir permissão: ' + JSON.stringify(r));
    await p.click('[data-tucrav="sim"]'); await p.waitForTimeout(200);
    t.ok(await p.evaluate(() => document.getElementById('f_servico').value === 'fc' && document.getElementById('f_data').value > window.__dia), 'com cravação, a data vai para o prazo maior');
    t.igual(p.errosJs.join(), '', 'sem erro de JavaScript'); await p.context().close();
  } },
  { nome: 'editar a via de verdade recalcula as vagas por tipo', bug: 'planoEdit já existia dentro do Salvar', rodar: async ({ t, browser }) => {
    const p = await abrir(browser, 'painel-ordens.html');
    await p.evaluate(async hoje => { window.__av = []; showToast = m => window.__av.push(m); bloqueadoPorCaixaFechado = async () => false; caixaFechadoEm = async () => null; validarCatalogoItensOs = () => true; confirmarDisponibilidadeOrdem = async () => true; confirm = () => true;
      const o = { id: 'oV', codigoVia: 'RJ1P', via: 'RJ-1', cliente: 'FULANO', telefone: '(32) 99999-0000', status: 'aguardando', lojaId: 'loja_mc', data: hoje, serviceTypeId: 'fs', serviceTypeName: 'F', vendedora: 'Ana', valorTotal: 1000, momentoPagamento: 'na_volta', emissaoNota: 'nao', historico: [], criadoEm: Date.now(), pagamentos: [], telaUnica: true, cravacao: 'nao', vagas: 1, vagasTipo: { fs: 1 },
        itens: [{ ...F(), valorUnitario: 1000 }, { ...S(undefined, 2), valorUnitario: 0, produtoEstoqueId: 's1', semCobranca: 'cortesia' }] };
      orders = [o]; snapOrdem(o); await openEditModal('oV'); }, H.hoje);
    await p.waitForTimeout(400); await p.click('#editSave'); await p.waitForTimeout(1200);
    const r = await p.evaluate(() => ({ v: JSON.stringify(orders.find(x => x.id === 'oV').vagasTipo), av: window.__av }));
    t.ok(r.v === '{"fs":1,"ss":2}', 'vagas por tipo depois de salvar: ' + JSON.stringify(r)); t.igual(p.errosJs.join(), '', 'sem erro'); await p.context().close();
  } },
  { nome: 'gravação da via e da edição levam as vagas por tipo; agenda mostra os dois tipos', bug: 'regra nova R-419', rodar: async ({ t, browser, ler }) => {
    const h = ler('painel-ordens.html');
    t.ok((h.match(/vagas: qtdNovaVia\(\), \.\.\.\(tempItensHolder\.telaUnica/g) || []).length === 2 && /vagas: qtdEdit\(\), \.\.\.\(agendaEdit\(\)/.test(h), 'grava vagasTipo ao lançar, no rascunho e ao editar');
    const p = await abrir(browser, 'painel-ordens.html');
    const n = await p.evaluate(() => { const d = new Date(); agendaYear = d.getFullYear(); agendaMonth = d.getMonth(); const iso = todayStr(); orders = [{ id: '1', cliente: 'A', lojaId: 'loja_mc', serviceTypeId: 'fs', serviceTypeName: 'F', vagas: 1, vagasTipo: { fs: 1, ss: 2 }, data: iso, status: 'aguardando' }];
      agendaEscopo = 'todas'; agendaFiltroTipo = ''; modoNovaOrdem = false; currentTab = 'agenda'; renderView(); const a = document.querySelectorAll('.cal-chip').length; agendaFiltroTipo = 'ss'; renderView(); return [a, document.querySelectorAll('.cal-chip').length].join(); });
    t.igual(n, '2,1', 'um chip por tipo; filtrando Serviço, a via da fabricação aparece só com o serviço'); t.igual(p.errosJs.join(), '', 'sem erro'); await p.context().close();
  } },
] };
