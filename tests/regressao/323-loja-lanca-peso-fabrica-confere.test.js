/* R-406 etapa 2 (29/12, Felipe): quem lança o peso é a LOJA. Serviço: peso da joia em cada item. Pedido (8): responder se vai pedra ou
 * acessório; se vai, o peso dela. A FÁBRICA só troca o status: ao receber a via vê o peso e responde CONCORDO ou NÃO CONCORDO; se não concorda,
 * corrige ali, passa a valer o peso dela e a vendedora, a gerência da loja e a diretoria são avisadas. O peso de saída a loja lança ao receber. */
const H = require('../lib/harness.js');
const prep = async (p, status) => p.evaluate((status) => {
  orders.forEach(o => { o.status = 'entregue'; });
  const o = orders[0]; o.status = status; o.lojaId = 'loja_mc'; o.pesoObrigatorio = true; o.vendedora = 'ANA'; o.vendedoraId = 'uVend'; delete o.pesoConferidoFabrica;
  o.itens = [{ id: 'x1', produto: '1 - SERVIÇO OURIVESARIA OURO 18K', tipoItem: 'servico', quantidade: 1, valorUnitario: 80, pesoEntrada: 2 }];
  config.users = (config.users || []).filter(u => !/^u(Vend|Ger|GerJn|Dir|Outra)$/.test(u.id)).concat([
    { id: 'uVend', nome: 'ANA', nivel: 'vendedora', lojas: ['loja_mc'] }, { id: 'uOutra', nome: 'BIA', nivel: 'vendedora', lojas: ['loja_mc'] },
    { id: 'uGer', nome: 'GER MC', nivel: 'gerente', lojas: ['loja_mc'] }, { id: 'uGerJn', nome: 'GER JN', nivel: 'gerente', lojas: ['loja_jn'] }, { id: 'uDir', nome: 'DIR', nivel: 'diretoria' }]);
  currentUser.nivel = 'oficina'; window.alert = () => {}; renderView(); return o.codigoVia;
}, status);
const bipar = async (p, cod) => { await p.locator('#fbLeitor').fill(cod); await p.locator('#fbLeitor').press('Enter'); await p.waitForTimeout(500); };

module.exports = { casos: [
  { nome: 'R-406 pedido (8): a loja responde se vai pedra ou acessório; se vai, o peso dela é obrigatório', bug: 'pedra do cliente ia para a Fábrica sem peso', rodar: async ({ t, abrir, ler }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      const msgs = []; window.showToast = m => msgs.push(m);
      const it = x => Object.assign({ id: 'i' + Math.random(), _modo: 'ok', produto: '8 ANEL F1,0 OURO 18K', tipoItem: 'produto', quantidade: 1, valorUnitario: 900 }, x);
      const out = { semResposta: validarPesoEntradaOs({ itens: [it({})] }), nao: validarPesoEntradaOs({ itens: [it({ acessorio: 'nao' })] }),
        simSemPeso: validarPesoEntradaOs({ itens: [it({ acessorio: 'sim' })] }), simComPeso: validarPesoEntradaOs({ itens: [it({ acessorio: 'sim', pesoEntrada: 0.4 })] }),
        semMetal: validarPesoEntradaOs({ itens: [it({ produto: '8 CAIXA DE PRESENTE' })] }), antiga: validarPesoEntradaOs({ itens: [it({})] }, null, false) };
      return { out, msgs };
    });
    t.ok(!r.out.semResposta && r.out.nao, 'sem responder não salva; respondeu NÃO, salva');
    t.ok(!r.out.simSemPeso && r.out.simComPeso, 'respondeu SIM: só salva com o peso da pedra/acessório');
    t.ok(r.out.semMetal && r.out.antiga, 'produto sem ouro/prata e via antiga não são barrados');
    t.ok(r.msgs.some(m => /o que vai para a Fábrica \(nada, acessório, ouro ou os dois\)/.test(m)) && r.msgs.some(m => /Peso obrigatório do que vai para a Fábrica/.test(m))   /* R-409: texto novo (seleção ouro × acessório) */, 'as duas mensagens explicam o que falta');
    const s = ler('painel-ordens.html');
    t.ok(/data-itfield="acessorio"/.test(s) && /pesoRegra: 2,/.test(s) && /acessorio:it\.acessorio/.test(s), 'pergunta no item, via nova marcada e a resposta não se perde ao editar');
    t.ok(/data-itfield="pesoSaida"[^>]*\$\{soVePeso\(\)\?'disabled':''\}/.test(s) && /data-itfield="pesoEntrada"[^>]*\$\{soVePeso\(\)\?'disabled':''\}/.test(s), 'a Fábrica vê o peso no item, mas não edita');
    await p.context().close();
  } },
  { nome: 'R-406 Fábrica recebe a via: vê o peso da loja; CONCORDO muda o status; cancelar não recebe', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const cod = await prep(p, 'enviado_fabrica'); await p.waitForTimeout(400);
    t.igual(await p.evaluate(() => bloqueioPesoStatus(orders[0], 'em_producao')), '', 'R-410: a conferência do peso não trava mais a mudança de status');
    await p.locator('#btnFabReceber').click(); await p.waitForTimeout(400);
    await bipar(p, cod);
    const txt = (await p.innerText('#fbPesoBox')).replace(/\s+/g, ' ');
    t.ok(/2 g/.test(txt) && await p.locator('#fbConcordo:visible').count() === 1 && await p.locator('#fbNaoConcordo:visible').count() === 1, 'mostra o peso lançado pela loja com Concordo e Não concordo: ' + txt);
    t.igual(await p.locator('#fbPesoBox input').count(), 0, 'a Fábrica não digita peso para concordar');
    await p.locator('#fbPesoCancel').click(); await p.waitForTimeout(300);
    t.ok(await p.evaluate(() => orders[0].status === 'em_producao' && !orders[0].pesoConferidoFabrica), 'R-410: a via é recebida mesmo sem conferir (a conferência fica para depois)');
    await bipar(p, cod); await p.locator('#fbConcordo').click(); await p.waitForTimeout(800);
    const o = await p.evaluate(() => ({ st: orders[0].status, c: orders[0].pesoConferidoFabrica, e: orders[0].itens[0].pesoEntrada, obs: (orders[0].observacoes || []).filter(x => /PESO CORRIGIDO/.test(x.descricao)).length }));
    t.ok(o.st === 'em_producao' && o.c && o.c.concordou === true && o.e === 2 && o.obs === 0, 'concordou: via EM PRODUÇÃO, peso da loja mantido, sem aviso');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
    await p.context().close();
  } },
  { nome: 'R-406 NÃO CONCORDO: a Fábrica corrige, passa a valer o peso dela e avisa vendedora, gerência da loja e diretoria', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const cod = await prep(p, 'enviado_fabrica'); await p.waitForTimeout(400);
    await p.locator('#btnFabReceber').click(); await p.waitForTimeout(400);
    await bipar(p, cod); await p.locator('#fbNaoConcordo').click(); await p.waitForTimeout(300);
    t.igual(await p.inputValue('#fbPesoBox input'), '2', 'abre o campo já com o peso da loja para corrigir');
    await p.locator('#fbPesoOk').click(); await p.waitForTimeout(300);
    t.ok(await p.evaluate(() => orders[0].status === 'em_producao' && !orders[0].pesoConferidoFabrica), 'não concordou e não mudou o peso: a via segue (R-410), mas a conferência não é gravada');
    await p.locator('#fbPesoBox input').fill('2.2'); await p.locator('#fbPesoOk').click(); await p.waitForTimeout(800);
    const o = await p.evaluate(() => { const o = orders[0], it = o.itens[0], ob = (o.observacoes || []).find(x => /PESO CORRIGIDO PELA FÁBRICA/.test(x.descricao)) || {};
      return { st: o.status, e: it.pesoEntrada, loja: it.pesoEntradaLoja, cor: it.pesoCorrigido, c: o.pesoConferidoFabrica, txt: ob.descricao || '', av: (ob.notificarPara || []).filter(id => /^u[A-Z]/.test(id)).sort().join(',') }; });
    t.ok(o.st === 'em_producao' && o.e === 2.2 && o.loja === 2 && o.cor && o.cor.de === 2 && o.cor.para === 2.2 && o.c.concordou === false, 'via recebida com o peso da Fábrica; o da loja fica guardado');
    t.ok(/A LOJA LANÇOU 2 G E A FÁBRICA PESOU 2,2 G/.test(o.txt) && /PASSA A VALER O PESO DA FÁBRICA/.test(o.txt), 'aviso diz os dois pesos: ' + o.txt);
    t.igual(o.av, 'uDir,uGer,uVend', 'avisa a vendedora da via, a gerência da loja e a diretoria (não a outra vendedora nem a gerência de outra loja)');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
    await p.context().close();
  } },
  { nome: 'R-406 Fábrica › Vias: mesma conferência ao receber; liberar não pede peso nem ouro; recuperado na purificação volta para a bancada', rodar: async ({ t, browser, ler }) => {
    const env = [], via = st => ({ id: 'os1', codigoVia: 'MC900P', cliente: 'CLIENTE', lojaId: 'loja_mc', serviceTypeName: 'SERVIÇO', status: st, pesoObrigatorio: true, pesoConferido: false, observacoes: [], historicoOficina: [], historicoLocal: [], fotos: [], busca: 'mc900p',
      itens: [{ id: 'x1', idx: 0, descricao: 'SERVIÇO OURIVESARIA OURO 18K', qtd: 1, pesoEntrada: 2, pesoSaida: null, pesoMetal: 'ouro', tipoItem: 'servico', fotos: [] }] });
    let st = 'enviado_fabrica', conf = false;
    const servidor = b => {
      const p = b.params || {};
      if (b.op === 'init') return { ok: true, perm: { ativo: true, vias: true, saldos: true, movimentos: true, cadastro: false, baixaVia: true }, lojas: H.cfg.lojas,
        insumos: [{ id: 'ins_ouro750', nome: 'OURO 18K (750)', categoria: 'metal', unidade: 'g', ativo: true }, { id: 'ins_solda', nome: 'SOLDA', categoria: 'outro', unidade: 'g', ativo: true }] };
      if (b.op === 'vias') return { ok: true, vias: [via(st)] };
      if (b.op === 'viaAtualizar') { env.push(p); if (p.status) st = p.status; if (p.conferencia) conf = true; return { ok: true, via: Object.assign(via(st), { pesoConferido: conf }) }; }   /* R-410: recebe sem conferir */
      if (b.op === 'saldos') return { ok: true, saldos: {} };
      if (b.op === 'resumoOuro') return { ok: true, diretoria: true, quebraServicoPct: 2, quebraPedidoPct: 5, controleOuroDesde: '2027-01-02T12:00:00Z', metais: [{ id: 'ins_ouro750', nome: 'OURO 18K (750)', unidade: 'g', total: 100, emProcesso: 0, vias: 0, bancada: 100, desde: '2027-01-02T12:00:00Z', quebra: { servico: 1, pedido: 1, baseServico: 50, basePedido: 20, recuperado: 0.5 }, ultimo: null }] };
      if (b.op === 'contagens') return { ok: true, contagens: [] };
      if (b.op === 'movimentos') return { ok: true, movimentos: [] };
      if (b.op === 'recuperado') { env.push(Object.assign({ op: 'recuperado' }, p)); return { ok: true, quantidade: p.quantidade }; }
      return undefined;
    };
    const p = await H.abrir(browser, 'insumos.html', { w: 1300, entrar: false, servidor });
    p.on('dialog', d => d.accept());
    await p.evaluate(() => window.postMessage({ type: 'auth', user: { id: 'u1', nome: 'TESTE', nivel: 'diretoria', senha: 'sess_x' } }, '*'));
    await p.waitForSelector('[data-via="os1"]', { timeout: 6000 }); await p.evaluate(() => setTab('vias'));
    await p.click('[data-via="os1"]'); await p.waitForSelector('#vmAcoes [data-acao="recebido"]');
    await p.click('#vmAcoes [data-acao="recebido"]'); await p.waitForSelector('#vmAcoes [data-acao="conferir"]');
    t.ok(env.length === 1 && env[0].status === 'em_producao' && env[0].conferencia === undefined, 'R-410: RECEBIDO muda o status sem pedir a conferência');
    env.shift();
    await p.click('#vmAcoes [data-acao="conferir"]'); await p.waitForSelector('#cfSim');
    t.ok(/2 g/.test(await p.innerText('#viaModal2Box')) && await p.locator('#viaModal2Box input').count() === 0, 'CONFERIR PESO abre a conferência com o peso da loja, sem campo para digitar');
    await p.click('#cfNao'); await p.waitForSelector('#cfOk'); await p.fill('#cfPesos .mpPeso', '2,3'); await p.click('#cfOk'); await p.waitForTimeout(600);
    t.ok(env.length === 1 && env[0].status === undefined && env[0].conferencia.pesos[0].entrada === 2.3 && env[0].conferencia.pesos[0].id === 'x1', 'não concordou: manda o peso corrigido, sem mexer no status');
    t.igual(await p.locator('#vmAcoes [data-acao="conferir"]').count(), 0, 'conferido: o botão CONFERIR PESO some');
    await p.waitForSelector('#vmAcoes [data-acao="produzido"]'); await p.click('#vmAcoes [data-acao="produzido"]'); await p.waitForSelector('#mpSalvar');
    const opc = await p.locator('#mpLinhas .mpIns option').allInnerTexts();
    t.ok(opc.length === 1 && /SOLDA/.test(opc[0]) && await p.locator('#viaModal2Box .mpPeso').count() === 0, 'LIBERADO FÁBRICA: sem campo de peso e sem ouro/prata no gasto de material: ' + opc.join('|'));
    await p.click('#mpSalvar'); await p.waitForTimeout(600);
    t.ok(env[1] && env[1].status === 'oficina_pronto' && env[1].pesos === undefined, 'libera sem mandar peso');
    await p.evaluate(() => { fecharModalVia(); setTab('saldos'); }); await p.waitForSelector('#ouroBox table');
    t.ok(/recuperado na purificação 0,50 g/.test(await p.innerText('#ouroBox')), 'resumo mostra o que já voltou da purificação');
    await p.click('#btnRecuperado'); await p.fill('#rcQtd', '12,5'); await p.click('#rcSalvar'); await p.waitForTimeout(500);
    t.ok(env[2] && env[2].op === 'recuperado' && env[2].quantidade === 12.5 && env[2].insumoId === 'ins_ouro750', 'lança o recuperado na purificação');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
    if (process.env.FOTO) await p.screenshot({ path: process.env.FOTO + 'saldos2.png', fullPage: true });
    await p.context().close();
    const api = ler('insumos-api.ts'), op = ler('producao-api.ts');
    t.ok(!/conferir: true \}, 400\)/.test(api) && /concordou: true, auto: true/.test(api) && /PASSA A VALER O PESO DA FÁBRICA/.test(api), 'servidor (R-410): recebe sem conferir, concordo automático ao liberar; corrigiu, vale o peso da Fábrica');
    t.ok(/u\.nivel === "diretoria" \|\| \(u\.nivel === "gerente" && Array\.isArray\(u\.lojas\) && u\.lojas\.includes\(lojaVia\)\)\s*\|\| \(o\.vendedoraId \? u\.id === o\.vendedoraId/.test(api), 'servidor avisa vendedora, gerência da loja e diretoria');
    t.ok(/if \(op === "recuperado"\) \{[^\n]*\n\s*soDiretoria\(\);/.test(api) && /purificacao: true/.test(api) && /r4\(falta - qb\.recuperado\)/.test(api), 'recuperado: só a diretoria; abate a quebra real do inventário');
    t.ok(/tipo: "QUEBRA"/.test(op) && /quebraPedidoPct/.test(op) && /controleOuroDesde/.test(op) && /metal\.has\(ins\)/.test(op), 'Ordem de Produção lança a quebra do pedido, só em metal e só depois do saldo inicial');
  } },
] };
