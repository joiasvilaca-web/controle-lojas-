/* 06/12 (Felipe, REGRAS.md R-175): Fábrica (ex-Oficina) — via nova exige peso de entrada no serviço, peso de saída para sair da Fábrica
   e conferência do peso na loja para PRONTO (diferença avisa a Fábrica; vale o peso da Fábrica). Vias antigas sem a regra. */
module.exports = { casos: [
  { nome: 'Peso de entrada obrigatório no serviço de metal (via nova); relógio/sem metal e Fábrica não são barrados', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      const msgs = []; window.showToast = m => msgs.push(m);
      const it = x => Object.assign({ id: 'i' + Math.random(), _modo: 'ok', produto: '1 - SERVIÇO OURIVESARIA OURO 18K', tipoItem: 'servico', quantidade: 1, valorUnitario: 80 }, x);
      const out = {
        sem: validarPesoEntradaOs({ itens: [it({})] }),
        com: validarPesoEntradaOs({ itens: [it({ pesoEntrada: 2 })] }),
        relogio: validarPesoEntradaOs({ itens: [it({ produto: '1 - SERVIÇO RELÓGIO (ASSISTÊNCIA TÉCNICA)' })] }),
        produto: validarPesoEntradaOs({ itens: [it({ tipoItem: 'produto', produto: '8 ANEL F1,0 OURO 18K' })] }),
      };
      currentUser.nivel = 'oficina'; out.fabrica = validarPesoEntradaOs({ itens: [it({})] }); currentUser.nivel = 'diretoria';
      return { out, msgs };
    });
    t.ok(!r.out.sem && r.out.com, 'serviço de ouro sem peso de entrada não salva; com peso salva');
    t.ok(r.out.relogio && r.out.produto && r.out.fabrica, 'relógio, produto e a Fábrica não são barrados');
    t.ok(r.msgs.some(m => /Peso de entrada obrigatório/.test(m)), 'mensagem explica');
  } },
  { nome: 'Status: sair da Fábrica exige peso de saída; PRONTO exige conferência na loja; via antiga não exige', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      const it = x => Object.assign({ id: 'a', produto: '1 - SERVIÇO OURIVESARIA OURO 18K', tipoItem: 'servico', pesoEntrada: 2 }, x);
      return {
        saidaFalta: bloqueioPesoStatus({ pesoObrigatorio: true, itens: [it({})] }, 'oficina_pronto'),
        saidaOk: bloqueioPesoStatus({ pesoObrigatorio: true, itens: [it({ pesoSaida: 1.92 })] }, 'oficina_pronto'),
        prontoFalta: bloqueioPesoStatus({ pesoObrigatorio: true, itens: [it({ pesoSaida: 1.92 })] }, 'pronto'),
        prontoOk: bloqueioPesoStatus({ pesoObrigatorio: true, itens: [it({ pesoSaida: 1.92, pesoLoja: 1.9 })] }, 'pronto'),
        antiga: bloqueioPesoStatus({ itens: [it({})] }, 'pronto'),
      };
    });
    t.ok(/Peso de saída obrigatório/.test(r.saidaFalta) && !r.saidaOk, 'sem peso de saída não sai da Fábrica');
    t.ok(/Receber da Fábrica/.test(r.prontoFalta) && !r.prontoOk, 'PRONTO só com a conferência do peso na loja');
    t.igual(r.antiga, '', 'via antiga (sem pesoObrigatorio) segue como antes');
  } },
  { nome: 'Receber da Fábrica: peso de cada item obrigatório; diferença grava aviso para a Fábrica', bug: 'peça voltava sem conferir o peso', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const cod = await p.evaluate(() => {
      orders.forEach(o => { o.status = 'entregue'; });
      const o = orders[0]; o.status = 'oficina_pronto'; o.lojaId = 'loja_mc'; o.pesoObrigatorio = true;
      o.itens = [{ id: 'x1', produto: '1 - SERVIÇO OURIVESARIA OURO 18K', tipoItem: 'servico', quantidade: 1, valorUnitario: 80, pesoEntrada: 2, pesoSaida: 1.92 }];
      config.users = (config.users || []).concat([{ id: 'uFab', nivel: 'oficina' }]);
      window.alert = () => {}; renderView(); return o.codigoVia;
    }); await p.waitForTimeout(400);
    await p.locator('#btnReceberFabrica').click(); await p.waitForTimeout(400);
    await p.locator('#rfLeitor').fill(cod); await p.locator('#rfLeitor').press('Enter'); await p.waitForTimeout(300);
    // 16/12 (R-362): o Receber não tem mais lista com caixinhas — ao bipar, abre a conferência do peso (mesma regra R-175)
    t.igual(await p.locator('#blPesoBox:visible input').count(), 1, 'ao bipar a via, pede o peso de cada item');
    await p.locator('#blPesoCancel').click(); await p.waitForTimeout(300);
    t.igual(await p.evaluate(() => orders[0].status), 'oficina_pronto', 'sem o peso conferido não recebe');
    await p.locator('#rfLeitor').fill(cod); await p.locator('#rfLeitor').press('Enter'); await p.waitForTimeout(300);
    await p.locator('#blPesoBox input').fill('1.90'); await p.locator('#blPesoOk').click(); await p.waitForTimeout(800);
    const o = await p.evaluate(() => ({ st: orders[0].status, L: orders[0].itens[0].pesoLoja, obs: (orders[0].observacoes || []).map(x => x.descricao + '|' + (x.notificarPara || []).join(',')) }));
    t.igual(o.st, 'pronto', 'com o peso conferido, vira PRONTO');
    t.igual(o.L, 1.9, 'peso conferido na loja gravado na via (o da Fábrica continua valendo)');
    t.ok(o.obs.some(x => /CONFERÊNCIA DE PESO NA LOJA/.test(x) && /uFab/.test(x)), 'diferença gera aviso para a Fábrica');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Fábrica (insumos): peso de saída obrigatório na via nova antes de liberar; quebra do serviço configurável (R-406 trocou a perda de 4%)', rodar: async ({ t, ler }) => {
    const s = ler('insumos.html'), api = ler('insumos-api.ts');
    t.ok(/v\.pesoObrigatorio\)\{   \/\/ 06\/12 \(R-175\)/.test(s) && /Peso de saída obrigatório/.test(s), 'tela da Fábrica barra antes de lançar material e status');
    t.ok(/quebraServicoPct/.test(s) && /quebraPedidoPct/.test(s) && /A recuperar<span class="sub">purificação/.test(s), 'campos da quebra do serviço e do pedido; coluna A recuperar (purificação) continua para o que já existia');
    t.ok(/tipo: "QUEBRA"/.test(api) && /quebra_extra/.test(api) && /Peso de saída obrigatório para liberar/.test(api), 'servidor: quebra padrão, quebra acima do padrão e trava da saída');
  } },
] };
