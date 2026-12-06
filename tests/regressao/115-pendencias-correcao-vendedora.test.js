/* 06/12 (Felipe, REGRAS.md R-171): vias antigas com erro de valor/pagamento — aviso firme à responsável, "Ir para a via",
   bloqueio de vendas e pedidos até corrigir, explicação obrigatória ao Felipe quando envolve dinheiro, alertas (zerou, pagou, entregue). */
const prep = () => {
  const reg = { vias: [
    { id: 'v1', via: 'MC1P', vendedora: 'PATY', vendedoraId: 'func_p', lojaId: 'loja_mc', cliente: 'ANA', status: 'em_producao', entregue: false, tipo: 'zerado', itens: [{ n: '1 - SERVIÇO OURIVESARIA', v: 0, q: 1, sc: '' }], valorTotal: 0 },
    { id: 'v2', via: 'MC2P', vendedora: 'PATY', vendedoraId: 'func_p', lojaId: 'loja_mc', cliente: 'BIA', status: 'entregue', entregue: true, tipo: 'zerado', itens: [{ n: '1 - SERVIÇO CRAVAÇÃO', v: 0, q: 1, sc: '' }], valorTotal: 0 },
    { id: 'v3', via: 'JN3P', vendedora: 'MEIRE', vendedoraId: 'func_m', lojaId: 'loja_jn', cliente: 'CIDA', status: 'pronto', entregue: false, tipo: 'sem_pagamento', itens: [{ n: '1 - SERVIÇO CRAVAÇÃO', v: 50, q: 1, sc: '' }], valorTotal: 0 },
  ] };
  const vias = {
    v1: { id: 'v1', status: 'em_producao', itens: [{ produto: 'OURIVESARIA', valorUnitario: 0, quantidade: 1 }], pagamentos: [] },
    v2: { id: 'v2', status: 'entregue', itens: [{ produto: 'CRAVAÇÃO', valorUnitario: 0, quantidade: 1 }], pagamentos: [] },
    v3: { id: 'v3', status: 'pronto', itens: [{ produto: 'CRAVAÇÃO', valorUnitario: 50, quantidade: 1 }], pagamentos: [] },
  };
  const gravados = [];
  window.__pcVias = vias; window.__pcGrav = gravados;
  window.__pcGw = async (b) => {
    if (b.op === 'kvGet') return { value: reg };
    if (b.op === 'selectOne') return { data: { payload: JSON.parse(JSON.stringify(vias[b.params.value])) } };
    if (b.op === 'upsert') { vias[b.params.row.id] = b.params.row.payload; gravados.push(b.params.row.id); return { ok: true }; }
    return {};
  };
  PendCorr._limparCache();
};
module.exports = { casos: [
  { nome: 'Avaliação: zerado, cortesia, entregue, pagamento, zerar valor que existia', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      const e = { tipo: 'zerado', entregue: false, itens: [{ n: 'X', v: 0, q: 1, sc: '' }] };
      const eEnt = Object.assign({}, e, { entregue: true });
      const eVal = { tipo: 'sem_pagamento', entregue: false, itens: [{ n: 'X', v: 50, q: 1, sc: '' }] };
      const A = PendCorr.avaliar;
      return {
        zerado: A(e, { itens: [{ valorUnitario: 0 }], pagamentos: [] }).etapa,
        cortesia: A(e, { itens: [{ valorUnitario: 0, semCobranca: 'cortesia' }], pagamentos: [] }).etapa,
        entregueCort: A(eEnt, { itens: [{ valorUnitario: 0, semCobranca: 'cortesia' }], pagamentos: [] }),
        entregueExpl: A(eEnt, { itens: [{ valorUnitario: 0, semCobranca: 'cortesia' }], pagamentos: [], correcaoR171: { justificativa: 'cliente era funcionária, serviço cortesia', em: 1 } }).etapa,
        pagou: A(e, { itens: [{ valorUnitario: 80 }], valorTotal: 80, pagamentos: [{ formaId: 'pix', valor: 80 }] }),
        zerou: A(eVal, { itens: [{ valorUnitario: 0, semCobranca: 'cortesia' }], pagamentos: [] }),
        semItem: A({ tipo: 'sem_item', itens: [] }, { itens: [], pagamentos: [] }).problemas.length,
      };
    });
    t.igual(r.zerado, 'corrigir', 'item zerado: falta corrigir');
    t.igual(r.cortesia, 'ok', 'marcou cortesia (não entregue): resolvida sem explicação');
    t.igual(r.entregueCort.etapa, 'explicar', 'entregue: precisa explicar ao Felipe');
    t.ok(r.entregueCort.alertas.some(a => /ENTREGUE/.test(a)), 'alerta de via entregue');
    t.igual(r.entregueExpl, 'ok', 'entregue com explicação: resolvida');
    t.igual(r.pagou.etapa, 'explicar', 'lançou pagamento: precisa explicar');
    t.ok(r.pagou.alertas.some(a => /PAGAMENTO LANÇADO/.test(a) && /caixa/.test(a)), 'alerta de pagamento (conferir caixa)');
    t.ok(r.zerou.zerou && r.zerou.alertas.some(a => /ZEROU/.test(a)) && r.zerou.etapa === 'explicar', 'zerar valor que existia: alerta e exige explicação');
    t.ok(r.semItem > 0, 'via sem item: falta corrigir');
  } },
  { nome: 'Bloqueio e tela da vendedora: lista firme, Ir para a via, explicação gravada; outra vendedora não é afetada', bug: 'vendedora seguia lançando com vias erradas', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    await p.evaluate(prep);
    const r1 = await p.evaluate(async () => {
      const msgs = []; const pode = await PendCorr.podeLancar(__pcGw, { id: 'u1', nivel: 'vendedora', funcionarioId: 'func_p' }, m => msgs.push(m));
      const outra = await PendCorr.podeLancar(__pcGw, { id: 'u9', nivel: 'vendedora', funcionarioId: 'func_x' }, () => {});
      const dir = await PendCorr.podeLancar(__pcGw, { id: 'u0', nivel: 'diretoria' }, () => {});
      return { pode, outra, dir, msg: msgs[0] || '' };
    });
    t.igual(r1.pode, false, 'responsável fica bloqueada para lançar');
    t.ok(/BLOQUEADA PARA VENDAS E PEDIDOS/.test(r1.msg) && /MC1P/.test(r1.msg) && /MC2P/.test(r1.msg), 'mensagem firme com o número das vias');
    t.ok(r1.outra && r1.dir, 'quem não tem pendência (e a diretoria) segue livre');
    await p.evaluate(() => { window.__pcIr = null; PendCorr.verificar({ gatewayCall: __pcGw, user: { id: 'u1', nivel: 'vendedora', funcionarioId: 'func_p', nome: 'PATRICIA' }, abrirVia: id => { window.__pcIr = id; } }, true, true); });
    await p.waitForTimeout(400);
    const txt = await p.locator('#pcOv').innerText();
    t.ok(/VOCÊ ESTÁ BLOQUEADA/.test(txt) && /MC1P/.test(txt) && /MC2P/.test(txt), 'tela lista as vias dela');
    t.igual(await p.locator('#pcOv [data-ir]').count(), 2, 'botão "Ir para a via" em todas');
    t.igual(await p.locator('#pcBar').count(), 1, 'tarja vermelha de bloqueio fica no app');
    await p.locator('#pcOv [data-ir="v1"]').click(); await p.waitForTimeout(200);
    t.igual(await p.evaluate(() => window.__pcIr), 'v1', 'Ir para a via abre a via certa');
    // corrige: v1 cortesia (resolve sozinha); v2 cortesia mas entregue (pede explicação)
    await p.evaluate(() => { __pcVias.v1.itens[0].semCobranca = 'cortesia'; __pcVias.v2.itens[0].semCobranca = 'cortesia'; window.alert = () => {}; });
    await p.evaluate(() => PendCorr.verificar({ gatewayCall: __pcGw, user: { id: 'u1', nivel: 'vendedora', funcionarioId: 'func_p', nome: 'PATRICIA' }, abrirVia: () => {} }, true, true));
    await p.waitForTimeout(400);
    t.igual(await p.locator('#pcOv .pc-card').count(), 1, 'sobra só a via entregue');
    t.ok(/ENTREGUE/.test(await p.locator('#pcOv .pc-card').innerText()), 'cobra explicação da via entregue');
    await p.locator('#pcOv textarea').fill('Cliente é da família, o polimento foi cortesia autorizada pela gerente.');
    await p.locator('#pcOv [data-enviar]').click(); await p.waitForTimeout(600);
    const fim = await p.evaluate(async () => ({ c: __pcVias.v2.correcaoR171, pode: await PendCorr.podeLancar(__pcGw, { id: 'u1', nivel: 'vendedora', funcionarioId: 'func_p' }, () => {}) }));
    t.ok(fim.c && /família/.test(fim.c.justificativa) && fim.c.alertas.some(a => /ENTREGUE/.test(a)), 'explicação gravada na via com os alertas');
    t.igual(fim.pode, true, 'tudo resolvido: vendas e pedidos liberados');
    t.igual(await p.locator('#pcBar').count(), 0, 'tarja some');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Diretoria recebe o retorno (antes × agora, alertas, explicação)', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    await p.evaluate(prep);
    await p.evaluate(() => { __pcVias.v3.itens[0].semCobranca = 'cortesia'; __pcVias.v3.itens[0].valorUnitario = 0; __pcVias.v3.correcaoR171 = { justificativa: 'cliente reclamou e eu dei de cortesia', em: Date.now(), por: 'MEIRE' }; try{ localStorage.clear(); }catch(e){} });
    await p.evaluate(() => PendCorr.abrirDiretoria({ gatewayCall: __pcGw, user: { id: 'dir', nivel: 'diretoria' }, abrirVia: () => {} }, false));
    await p.waitForTimeout(400);
    const txt = await p.locator('#pcOv').innerText();
    t.ok(/JN3P/.test(txt) && /MEIRE/.test(txt) && /ZEROU/.test(txt) && /cliente reclamou/.test(txt), 'mostra via, quem, alerta de valor zerado e a explicação');
    t.ok(/PATY 2/.test(txt), 'resume quem ainda está pendente');
    await p.locator('#pcCiente').click(); await p.waitForTimeout(200);
    await p.evaluate(() => PendCorr.abrirDiretoria({ gatewayCall: __pcGw, user: { id: 'dir', nivel: 'diretoria' }, abrirVia: () => {} }, false));
    await p.waitForTimeout(300);
    t.igual(await p.locator('#pcOv').count(), 0, 'depois do Ciente, só reaparece com explicação nova');
  } },
] };
