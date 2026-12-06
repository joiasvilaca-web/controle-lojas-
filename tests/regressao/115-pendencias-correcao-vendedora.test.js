/* 06/12 (Felipe, REGRAS.md R-171/R-172): pendências obrigatórias — aviso firme à responsável, "Ir para a via", bloqueio de vendas e pedidos,
   explicação ao Vilaça quando envolve dinheiro, pendência da Oficina (ciente), liberação de urgência (2x/dia), Sair, retorno à diretoria. */
const prep = () => {
  const reg = [
    { id: 'v1', via: 'MC1P', vendedora: 'PATY', vendedoraId: 'func_p', lojaId: 'loja_mc', cliente: 'ANA', status: 'em_producao', entregue: false, tipo: 'zerado', itens: [{ n: '1 - SERVIÇO OURIVESARIA', v: 0, q: 1, sc: '' }], valorTotal: 0 },
    { id: 'v2', via: 'MC2P', vendedora: 'PATY', vendedoraId: 'func_p', lojaId: 'loja_mc', cliente: 'BIA', status: 'entregue', entregue: true, tipo: 'zerado', itens: [{ n: '1 - SERVIÇO CRAVAÇÃO', v: 0, q: 1, sc: '' }], valorTotal: 0 },
    { id: 'v3', via: 'JN3P', vendedora: 'MEIRE', vendedoraId: 'func_m', lojaId: 'loja_jn', cliente: 'CIDA', status: 'pronto', entregue: false, tipo: 'sem_pagamento', itens: [{ n: '1 - SERVIÇO CRAVAÇÃO', v: 50, q: 1, sc: '' }], valorTotal: 0 },
    { id: 'n1', tabela: 'vendas_pdv', via: 'JN9V', vendedora: 'PATY', vendedoraId: 'func_p', lojaId: 'loja_jn', cliente: 'DORA', status: 'ativa', tipo: 'nota_sem_numero', itens: [] },
  ];
  const vias = {
    v1: { id: 'v1', status: 'em_producao', itens: [{ produto: 'OURIVESARIA', valorUnitario: 0, quantidade: 1 }], pagamentos: [] },
    v2: { id: 'v2', status: 'entregue', itens: [{ produto: 'CRAVAÇÃO', valorUnitario: 0, quantidade: 1 }], pagamentos: [] },
    v3: { id: 'v3', status: 'pronto', itens: [{ produto: 'CRAVAÇÃO', valorUnitario: 50, quantidade: 1 }], pagamentos: [] },
    n1: { id: 'n1', status: 'ativa', emissaoNota: 'sim', numeroNota: '' },
    p1: { id: 'p1', codigoVia: 'MC7P', cliente: 'EVA', status: 'pendencia', vendedoraId: 'func_p', lojaId: 'loja_mc', observacoes: [{ id: 'ob1', origem: 'oficina', descricao: '[OFICINA] Pedra quebrada', criadoEm: 1 }] },
  };
  const urg = [];
  window.__pc = { vias, urg, chamadas: [] };
  const fid = u => u.funcionarioId;
  PendCorr.API.chamar = async (user, b) => {
    __pc.chamadas.push(b.op);
    const hoje = urg.filter(x => x.u === user.id);
    if (b.op === 'minhas') {
      const v = reg.filter(e => e.vendedoraId === fid(user)).map(e => ({ e, p: JSON.parse(JSON.stringify(vias[e.id])) }));
      const po = Object.values(vias).filter(p => p.status === 'pendencia' && p.vendedoraId === fid(user) && !p.observacoes[0].ciente).map(p => ({ id: p.id, p: JSON.parse(JSON.stringify(p)) }));
      return { ok: true, vias: v, pendOficina: po, urg: { restantes: 2 - hoje.length, ativa: hoje.some(x => !x.c) } };
    }
    if (b.op === 'urgencia') { if (hoje.length >= 2) return { ok: false, error: 'já usou' }; urg.push({ u: user.id }); return { ok: true, restantes: 2 - hoje.length - 1 }; }
    if (b.op === 'consumir') { const x = hoje.find(y => !y.c); if (x) x.c = 1; return { ok: !!x }; }
    if (b.op === 'ciente') { vias[b.id].observacoes[0].ciente = true; return { ok: true }; }
    if (b.op === 'explicar') { vias[b.id].correcaoR171 = { justificativa: b.texto, em: Date.now(), por: 'PATY', alertas: b.alertas }; return { ok: true }; }
    if (b.op === 'diretoria') return { ok: true, vias: reg.map(e => ({ e, p: vias[e.id] })), urgencias: [{ nome: 'PATY', em: Date.now(), pendentes: 3, consumidaEm: Date.now(), onde: 'pedido' }] };
    return { ok: false };
  };
};
const PATY = { id: 'u1', nivel: 'vendedora', funcionarioId: 'func_p', nome: 'PATRICIA', senha: 'sess_x' };
module.exports = { casos: [
  { nome: 'Avaliação: zerado, cortesia, entregue, pagamento, zerar valor, nota sem número, pago a mais', rodar: async ({ t, abrir }) => {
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
        notaSem: A({ tipo: 'nota_sem_numero' }, { emissaoNota: 'sim', numeroNota: '' }).etapa,
        notaCom: A({ tipo: 'nota_sem_numero' }, { emissaoNota: 'sim', numeroNota: '123' }).etapa,
        maisSem: A({ tipo: 'pago_a_mais', itens: [] }, { valorTotal: 184, pagamentos: [{ valor: 680 }, { valor: 1000 }] }).etapa,
        maisOk: A({ tipo: 'pago_a_mais', itens: [] }, { valorTotal: 1680, pagamentos: [{ valor: 680 }, { valor: 1000 }] }).etapa,
      };
    });
    t.igual(r.zerado, 'corrigir', 'item zerado: falta corrigir');
    t.igual(r.cortesia, 'ok', 'marcou cortesia (não entregue): resolvida sem explicação');
    t.igual(r.entregueCort.etapa, 'explicar', 'entregue: precisa explicar ao Vilaça');
    t.igual(r.entregueExpl, 'ok', 'entregue com explicação: resolvida');
    t.ok(r.pagou.etapa === 'explicar' && r.pagou.alertas.some(a => /PAGAMENTO LANÇADO/.test(a) && /caixa/.test(a)), 'pagamento lançado: alerta de caixa e explicação');
    t.ok(r.zerou.zerou && r.zerou.alertas.some(a => /ZEROU/.test(a)) && r.zerou.etapa === 'explicar', 'zerar valor que existia: alerta e explicação');
    t.ok(r.semItem > 0, 'via sem item: falta corrigir');
    t.ok(r.notaSem === 'corrigir' && r.notaCom === 'ok', 'nota "Sim" sem número: corrigir; com número: ok');
    t.ok(r.maisSem === 'corrigir' && r.maisOk === 'explicar', 'pago a mais: corrigir, depois explicar (retorno ao Vilaça)');
  } },
  { nome: 'Tela da vendedora: pendências, Oficina com ciente, Ir para a via, Sair, explicação; bloqueio e urgência 2x/dia', bug: 'vendedora seguia lançando com vias erradas', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    await p.evaluate(prep);
    await p.evaluate(u => { window.__ir = []; window.__saiu = 0; PendCorr.verificar({ user: u, abrirVia: (id, tipo) => __ir.push(id + ':' + tipo), sair: () => { __saiu++; } }, true, true); }, PATY);
    await p.waitForTimeout(500);
    const txt = await p.locator('#pcOv').innerText();
    t.ok(/VOCÊ ESTÁ BLOQUEADA/.test(txt) && /MC1P/.test(txt) && /MC2P/.test(txt) && /JN9V/.test(txt) && /MC7P/.test(txt), 'lista vias com erro, nota sem número e pendência da Oficina');
    t.ok(/Pedra quebrada/.test(txt) && /Vilaça/.test(txt) && !/Felipe/.test(txt), 'mostra o motivo da Oficina; o chefe aparece como Vilaça');
    t.igual(await p.locator('#pcOv [data-ir]').count(), 4, 'Ir para a via em todas');
    t.ok(await p.locator('#pcSair').count() === 1 && await p.locator('#pcUrg').count() === 1, 'botões Sair do login e Preciso lançar uma via');
    await p.locator('#pcOv [data-ir="n1"]').click(); await p.waitForTimeout(200);
    t.igual(await p.evaluate(() => __ir[0]), 'n1:venda', 'Ir para a via abre a venda');
    await p.evaluate(u => PendCorr.verificar({ user: u, abrirVia: () => {}, sair: () => { __saiu++; } }, true, true), PATY); await p.waitForTimeout(400);
    await p.locator('#pcOv [data-rc="ciente"]').click(); await p.waitForTimeout(500);
    t.ok(await p.evaluate(() => __pc.vias.p1.observacoes[0].ciente === true), 'ciente da Oficina gravado');
    t.ok(!/MC7P/.test(await p.locator('#pcOv').innerText()), 'pendência da Oficina sai da lista');
    await p.locator('#pcSair').click(); await p.waitForTimeout(200);
    t.igual(await p.evaluate(() => __saiu), 1, 'Sair do login funciona');
    // bloqueio e urgência
    const r = await p.evaluate(async u => {
      const msgs = []; let conf = 0; window.confirm = () => { conf++; return true; };
      const a = await PendCorr.podeLancar(null, u, m => msgs.push(m), 'pedido');
      const b = await PendCorr.podeLancar(null, u, m => msgs.push(m), 'pedido');
      const c = await PendCorr.podeLancar(null, u, m => msgs.push(m), 'pedido');
      return { a, b, c, conf, msgs, urg: __pc.urg.length };
    }, PATY);
    t.ok(r.a && r.b, 'com OK na confirmação, a urgência libera o lançamento (2 vezes)');
    t.igual(r.c, false, 'a 3ª vez no dia fica bloqueada');
    t.ok(r.msgs.some(m => /Vilaça foi avisado/.test(m) && /mais 1 vez/.test(m)), 'avisa que o Vilaça foi avisado e quantas restam');
    t.ok(r.msgs.some(m => /BLOQUEADA PARA VENDAS E PEDIDOS/.test(m) && /2 liberações/.test(m)), 'depois das 2, só a mensagem de bloqueio');
    // corrige e explica
    await p.evaluate(() => { __pc.vias.v1.itens[0].semCobranca = 'cortesia'; __pc.vias.v2.itens[0].semCobranca = 'cortesia'; __pc.vias.n1.numeroNota = '555'; window.alert = () => {}; });
    await p.evaluate(u => PendCorr.verificar({ user: u, abrirVia: () => {} }, true, true), PATY); await p.waitForTimeout(400);
    t.igual(await p.locator('#pcOv .pc-card').count(), 1, 'sobra só a via entregue (explicação)');
    await p.locator('#pcOv textarea').fill('Cliente é da família, o polimento foi cortesia autorizada pela gerente.');
    await p.locator('#pcOv [data-enviar]').click(); await p.waitForTimeout(500);
    t.ok(await p.evaluate(async u => (await PendCorr.podeLancar(null, u, () => {})) === true, PATY), 'tudo resolvido: liberada');
    t.igual(await p.locator('#pcBar').count(), 0, 'tarja some');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Outra vendedora e a diretoria não são bloqueadas; diretoria recebe retorno e urgências', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    await p.evaluate(prep);
    const r = await p.evaluate(async () => ({ outra: await PendCorr.podeLancar(null, { id: 'u9', nivel: 'vendedora', funcionarioId: 'func_x' }, () => {}), dir: await PendCorr.podeLancar(null, { id: 'd', nivel: 'diretoria' }, () => {}) }));
    t.ok(r.outra && r.dir, 'sem pendência (ou diretoria): livre');
    await p.evaluate(() => { __pc.vias.v3.itens[0].semCobranca = 'cortesia'; __pc.vias.v3.itens[0].valorUnitario = 0; __pc.vias.v3.correcaoR171 = { justificativa: 'cliente reclamou e eu dei de cortesia', em: Date.now(), por: 'MEIRE' }; try{ localStorage.clear(); }catch(e){} });
    await p.evaluate(() => PendCorr.abrirDiretoria({ user: { id: 'dir', nivel: 'diretoria' }, abrirVia: () => {} }, false)); await p.waitForTimeout(400);
    const txt = await p.locator('#pcOv').innerText();
    t.ok(/JN3P/.test(txt) && /MEIRE/.test(txt) && /ZEROU/.test(txt) && /cliente reclamou/.test(txt), 'via, quem, alerta de valor zerado e explicação');
    t.ok(/Pularam o aviso/.test(txt) && /PATY/.test(txt), 'mostra quem usou a liberação de urgência');
    await p.locator('#pcCiente').click(); await p.waitForTimeout(200);
    await p.evaluate(() => { PendCorr.API.chamar = async () => ({ ok: true, vias: [], urgencias: [] }); });
    await p.evaluate(() => PendCorr.abrirDiretoria({ user: { id: 'dir', nivel: 'diretoria' }, abrirVia: () => {} }, false)); await p.waitForTimeout(300);
    t.igual(await p.locator('#pcOv').count(), 0, 'depois do Ciente, só reaparece com novidade');
  } },
] };
