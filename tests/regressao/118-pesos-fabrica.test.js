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
        produto: validarPesoEntradaOs({ itens: [it({ tipoItem: 'produto', produto: '8 ANEL F1,0 OURO 18K' })] }, null, false),   // via antiga: sem a pergunta da pedra
      };
      currentUser.nivel = 'oficina'; out.fabrica = validarPesoEntradaOs({ itens: [it({})] }); currentUser.nivel = 'diretoria';
      return { out, msgs };
    });
    t.ok(!r.out.sem && r.out.com, 'serviço de ouro sem peso de entrada não salva; com peso salva');
    t.ok(r.out.relogio && r.out.produto && r.out.fabrica, 'relógio, produto e a Fábrica não são barrados');
    t.ok(r.msgs.some(m => /Peso de entrada obrigatório/.test(m)), 'mensagem explica');
  } },
  { nome: 'Status: R-406 sair da Fábrica não exige peso; PRONTO exige o peso lançado na loja; via antiga não exige', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      const it = x => Object.assign({ id: 'a', produto: '1 - SERVIÇO OURIVESARIA OURO 18K', tipoItem: 'servico', pesoEntrada: 2 }, x);
      return {
        saidaFalta: bloqueioPesoStatus({ pesoObrigatorio: true, itens: [it({})] }, 'oficina_pronto'),   // R-406: a Fábrica não lança mais peso de saída
        saidaOk: bloqueioPesoStatus({ pesoObrigatorio: true, itens: [it({ pesoSaida: 1.92 })] }, 'oficina_pronto'),
        prontoFalta: bloqueioPesoStatus({ pesoObrigatorio: true, itens: [it({ pesoSaida: 1.92 })] }, 'pronto'),
        prontoOk: bloqueioPesoStatus({ pesoObrigatorio: true, itens: [it({ pesoSaida: 1.92, pesoLoja: 1.9 })] }, 'pronto'),
        antiga: bloqueioPesoStatus({ itens: [it({})] }, 'pronto'),
      };
    });
    t.ok(!r.saidaFalta && !r.saidaOk, 'R-406: a via sai da Fábrica sem peso de saída (quem lança é a loja, ao receber)');
    t.ok(/Receber da Fábrica/.test(r.prontoFalta) && !r.prontoOk, 'PRONTO só com a conferência do peso na loja');
    t.igual(r.antiga, '', 'via antiga (sem pesoObrigatorio) segue como antes');
  } },
  { nome: 'Receber da Fábrica: peso de cada item obrigatório; R-406: o peso da loja é o peso de saída da via', bug: 'peça voltava sem conferir o peso', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const cod = await p.evaluate(() => {
      orders.forEach(o => { o.status = 'entregue'; });
      const o = orders[0]; o.status = 'oficina_pronto'; o.lojaId = 'loja_mc'; o.pesoObrigatorio = true;
      o.itens = [{ id: 'x1', produto: '1 - SERVIÇO OURIVESARIA OURO 18K', tipoItem: 'servico', quantidade: 1, valorUnitario: 80, pesoEntrada: 2 }];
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
    const o = await p.evaluate(() => ({ st: orders[0].status, L: orders[0].itens[0].pesoLoja, S: orders[0].itens[0].pesoSaida, h: JSON.stringify(orders[0].historico || orders[0].history || []), obs: (orders[0].observacoes || []).map(x => x.descricao + '|' + (x.notificarPara || []).join(',')) }));
    t.igual(o.st, 'pronto', 'com o peso conferido, vira PRONTO');
    t.ok(o.L === 1.9 && o.S === 1.9, 'R-406: o peso que a loja pesou vira o peso de saída da via');
    t.ok(!o.obs.some(x => /uFab/.test(x)), 'a Fábrica não é mais cobrada pelo peso de saída');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Fábrica (insumos): R-406 não lança peso nem ouro/prata no gasto de material; quebra do serviço e do pedido configuráveis', rodar: async ({ t, ler }) => {
    const s = ler('insumos.html'), api = ler('insumos-api.ts');
    t.ok(!/Peso de saída obrigatório/.test(s) && /A Fábrica não lança peso/.test(s) && /x\.categoria!=='metal'/.test(s), 'tela da Fábrica só mostra o peso e não lança ouro/prata como material');
    t.ok(/quebraServicoPct/.test(s) && /quebraPedidoPct/.test(s) && /A recuperar<span class="sub">purificação/.test(s), 'campos da quebra do serviço e do pedido; coluna A recuperar (purificação) continua para o que já existia');
    t.ok(/tipo: "QUEBRA"/.test(api) && /quebra_extra/.test(api) && !/Peso de saída obrigatório para liberar/.test(api), 'servidor: quebra padrão, quebra acima do padrão e sem a trava da saída');
  } },
] };
