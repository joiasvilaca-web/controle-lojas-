/* 16/12 (Felipe, REGRAS.md R-362 e R-363): (1) pendência "nota sem número" abre popup só para digitar o número (Salvar/Cancelar) e sai da pendência;
   (2) assistência técnica de relógio (serviços PRD008349/PRD008350): nasce EM PRODUÇÃO, não vai para a Fábrica, Fábrica não vê, vai para o terceirizado (marca) e só sai em PRONTO. */
module.exports = { casos: [
  { nome: 'Pendência de nota (R-362): linha clicável, popup Salvar/Cancelar e gravação só do nº da nota no servidor', bug: 'a vendedora tinha que abrir a via inteira só para digitar o número da nota', rodar: async ({ t, ler }) => {
    const js = ler('pendencias-correcao.js'), api = ler('pendencias-api.ts');
    t.ok(/data-nota=/.test(js) && /function popupNota/.test(js) && /pcNotaSalvar/.test(js) && /pcNotaCancel/.test(js), 'linha da nota clicável com popup Salvar e Cancelar');
    t.ok(/op:'notaNumero'/.test(js), 'o popup grava pelo servidor (op notaNumero) e refaz a conferência');
    t.ok(/op === "notaNumero"/.test(api) && /replace\(\/\\D\/g, ""\)/.test(api) && /p\.numeroNota = numero/.test(api), 'servidor grava só o número (só dígitos)');
    t.ok(/!minha\(p\.vendedoraId\) && !gestao/.test(api.slice(api.indexOf('op === "notaNumero"'), api.indexOf('op === "explicar"'))), 'só a vendedora da via (ou gestão) grava');
    t.ok(/data-cardir=/.test(js), 'as demais pendências abrem a via inteira ao tocar na linha');
  } },
  { nome: 'Assistência de relógio (R-363): via nasce EM PRODUÇÃO, fora do ENVIAR PARA FÁBRICA e invisível para a Fábrica', bug: 'relógio para assistência seguia para a Fábrica e gerava pendência lá', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const r = await p.evaluate(async () => {
      orders.forEach(o => { o.status = 'entregue'; });
      const o = orders[0]; o.status = 'aguardando'; o.lojaId = 'loja_mc'; o.pesoObrigatorio = true; o.data = '2020-01-01';
      o.itens = [{ id: 'a1', produto: '1 SERVIÇO RELÓGIO (ASSISTÊNCIA TÉCNICA)', tipoItem: 'servico', quantidade: 1, valorUnitario: 0, produtoEstoqueId: 'prodest_svc008350' }];
      await saveOrders();
      const mista = bloqueioAssistenciaMista(o.itens.concat([{ id: 'a2', produto: 'ALIANÇA', produtoEstoqueId: 'x' }]));
      const nivel = currentUser.nivel; currentUser.nivel = 'oficina';
      const fabricaVe = viaVisivelParaFabrica(o); const fabricaMuda = podeMudarStatus('em_producao', 'oficina_pronto', o);
      currentUser.nivel = 'vendedora'; currentUser.lojas = ['loja_mc'];
      const antes = podeMudarStatus('em_producao', 'pronto', o);
      o.terceirizadoRelogio = { nome: 'TECHNOS' };
      const trava = podeMudarStatus('em_producao', 'entregue', o), sai = podeMudarStatus('em_producao', 'pronto', o);
      currentUser.nivel = nivel;
      return { st: o.status, ass: o.assistenciaTec, peso: o.pesoObrigatorio, env: viasParaEnviarFabrica('loja_mc').some(x => x.id === o.id), mista, fabricaVe, fabricaMuda, antes, trava, sai, marcas: MARCAS_RELOGIO.length };
    });
    t.igual(r.st, 'em_producao', 'a via de assistência nasce EM PRODUÇÃO'); t.ok(r.ass === true && r.peso === false, 'marcada como assistência, sem peso obrigatório da Fábrica');
    t.ok(!r.env, 'não entra no ENVIAR PARA FÁBRICA'); t.ok(/não mistura/.test(r.mista), 'relógio não mistura com outras peças');
    t.ok(!r.fabricaVe && !r.fabricaMuda, 'a Fábrica não vê nem muda a via de assistência');
    t.ok(r.antes, 'a vendedora marca PRONTO'); t.ok(!r.trava && r.sai, 'em terceirizado só sai para PRONTO'); t.ok(r.marcas >= 13, 'marcas de relógio cadastradas (Seiko, Technos, Casio, Orient…)');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Assistência de relógio (R-363): botão Enviar para terceirizado lista as marcas e a via fica em terceirizado; Fábrica (insumos) não lista', bug: 'sem como registrar com qual representante o relógio está', rodar: async ({ t, abrir, ler }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    await p.evaluate(async () => {
      orders.forEach(o => { o.status = 'entregue'; });
      const o = orders[0]; o.status = 'em_producao'; o.assistenciaTec = true; o.lojaId = 'loja_mc';
      o.itens = [{ id: 'a1', produto: '1 SERVIÇO RELÓGIO (JUIZ DE FORA)', tipoItem: 'servico', quantidade: 1, valorUnitario: 0, produtoEstoqueId: 'prodest_svc008349' }];
      openEditModal(o.id, false);
    }); await p.waitForTimeout(600);
    t.igual(await p.locator('#btnEnvTercRel').count(), 1, 'botão Enviar para terceirizado na via');
    await p.locator('#btnEnvTercRel').click(); await p.waitForTimeout(300);
    t.ok((await p.locator('[data-marca]').count()) >= 13, 'lista as marcas');
    await p.locator('[data-marca="TECHNOS"]').click(); await p.waitForTimeout(600);
    t.igual(await p.evaluate(() => orders[0].terceirizadoRelogio && orders[0].terceirizadoRelogio.nome), 'TECHNOS', 'via fica em terceirizado da marca');
    const ins = ler('insumos.html');
    t.ok(/function ehViaAssistencia/.test(ins) && /filter\(v=> !ehViaAssistencia\(v\)\)/.test(ins), 'tela da Fábrica (insumos) não lista a assistência');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
] };
