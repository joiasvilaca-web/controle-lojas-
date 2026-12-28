/* 28/12 (Felipe, REGRAS.md R-402): cancelar a via inteira mostra para onde vai cada valor; crédito só em troca e com senha. */
const CC = require('../../caixa-calc.js');
const { pegar } = require('../lib/ts-func.js');
const { cfg, servidor, TELAS, janela, acao, confirmar } = require('../lib/cancelar-via.js');
const mov = (T, via) => CC.movimentos({ vendas: T.pre === 'cv' ? [via] : [], ordens: T.pre === 'co' ? [via] : [], gastos: [], formas: cfg.formasPagamento, lojas: [] }, '2000-01-01', '2999-01-01', '');
const MISTA = [['cart', 40], ['pix', 20], ['din', 10], ['ouro', 30]];
module.exports = { casos: [
  { nome: 'Desistiu, pagamento misto: conferência por forma, ouro obrigatório, saída certa no caixa', bug: 'via mista virava crédito sem dizer para onde ia', rodar: async ({ t, abrir }) => {
    for (const T of TELAS) for (const w of [1300, 360]) {
      const p = await abrir(T.arq, { w, h: 800, servidor }), conf = '#' + T.pre + '_conf', ouro = '#' + T.pre + '_ouro';
      await janela(p, T, MISTA); await acao(p, T, 'devolver');
      let f = await confirmar(p, T, false); t.ok(f.via.status !== T.status && /devolver o ouro/.test(f.r.avisos.join()), 'pede como devolver o ouro');
      await p.selectOption(ouro, 'dinheiro'); const txt = (await p.innerText(conf)).replace(/\s+/g, ' ');
      t.ok(/Crédito novo para o cliente R\$ 0,00/.test(txt) && /Sai da gaveta R\$ 40,00/.test(txt) && /Devolver por Pix R\$ 20,00/.test(txt) && /Estornar no cartão R\$ 40,00/.test(txt), txt);
      if (process.env.FOTO) { await p.locator('#' + T.pre + '_ok').scrollIntoViewIfNeeded(); await p.waitForTimeout(400); await p.screenshot({ path: process.env.FOTO + 'dv_' + T.pre + w + '.png' }); }
      const fora = await p.evaluate(() => { const b = document.getElementById('modalBox').getBoundingClientRect(); return [...document.querySelectorAll('#modalBox .field, #modalBox .field *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > b.right + 1 || r.left < b.left - 1); }).map(e => e.tagName + '#' + e.id).join(); }); t.igual(fora, '', 'cabe na janela em ' + w);
      f = await confirmar(p, T);
      t.igual(f.r.credito, 0); t.igual(f.r.senha.join(), 'cancelar_devolver'); t.igual(f.r.ouro, 0, 'ouro ficou na loja: não sai do estoque');
      const m = mov(T, f.via); t.igual(m.saidas.map(s => s.forma + s.valor).sort().join(), 'CARTÃO40,DINHEIRO40,PIX20'); t.igual(m.totSaidas, 100);
      t.igual(f.via.cancelamentoDestino.estornoCartao.valor, 40);
      await janela(p, T, MISTA); await acao(p, T, 'devolver'); await p.selectOption(ouro, 'ouro'); f = await confirmar(p, T);
      t.igual(f.r.ouro, 1, 'ouro devolvido sai do estoque'); t.igual(mov(T, f.via).saidas.map(s => s.forma + s.valor).sort().join(), 'CARTÃO40,DINHEIRO10,OURO - TROCA30,PIX20');
      t.igual(p.errosJs.length, 0, p.errosJs.join()); await p.context().close();
    }
  } },
  { nome: 'Trocar: vira crédito só com senha; não valeu com Pix no meio não oferece motivo de cartão', bug: 'crédito saía sem senha', rodar: async ({ t, abrir }) => {
    for (const T of TELAS) {
      const p = await abrir(T.arq, { servidor });
      await janela(p, T, MISTA, { negar: true }); await acao(p, T, 'credito'); let f = await confirmar(p, T); t.ok(!f.r.credito && f.via.status !== T.status, 'sem senha, sem crédito');
      await janela(p, T, MISTA); await acao(p, T, 'credito'); f = await confirmar(p, T);
      t.igual(f.r.credito, 100); t.igual(f.r.senha.join(), 'cancelar_credito'); t.igual(f.via.cancelamentoDestino.tipo, 'credito'); t.igual(f.via.caixaSaidaCancelamento, 0);
      await janela(p, T, MISTA); await acao(p, T, 'nao_valeu');
      t.igual((await p.locator('#' + T.pre + '_porque option').evaluateAll(l => l.map(o => o.value).join())), ',duplicada,erro');
      await p.selectOption('#' + T.pre + '_porque', 'erro'); await p.check('#' + T.pre + '_ok'); await acao(p, T, 'devolver'); await p.selectOption('#' + T.pre + '_ouro', 'pix');
      t.ok(!(await p.isChecked('#' + T.pre + '_ok')), 'mudou a escolha: confere de novo');
      await p.context().close();
    }
    const p = await abrir('painel-ordens.html', { servidor }); await janela(p, TELAS[1], [['pix', 100]]);
    t.ok(await p.evaluate(async () => (await aplicarCancelamentoOrdem(window.__via, 'X')) === false && window.__via.status === 'aguardando' && !window.__r.credito), 'mudar o status não cancela nem credita');
  } },
  { nome: 'Não valeu com caixa fechado ou de outro mês: o passado não muda, a saída entra hoje', bug: '—', rodar: async ({ t, abrir }) => {
    for (const T of TELAS) {
      const p = await abrir(T.arq, { servidor }), velha = { data: '2026-01-10', criadoEm: Date.parse('2026-01-10T15:00:00Z') };
      await p.evaluate(() => { currentUser.nivel = 'diretoria'; });
      for (const o of [{ fechado: true }, { via: Object.assign({ pagamentos: [{ formaId: 'pix', valor: 100, data: '2026-01-10' }] }, velha) }]) {
        await janela(p, T, [['pix', 100]], o); await acao(p, T, 'nao_valeu'); await p.selectOption('#' + T.pre + '_porque', 'duplicada'); const f = await confirmar(p, T);
        const m = mov(T, f.via); t.igual(f.via.cancelamentoDestino.tipo, 'duplicidade'); t.ok(!f.via.cancelamentoDestino.semMovimento && m.totEntradas === 100 && m.totSaidas === 100 && f.r.credito === 0, JSON.stringify(o));
      }
      await p.context().close();
    }
  } },
  { nome: 'Via que não valeu: fora da venda e da comissão, igual em Dashboard, Lançamentos e DP', bug: '—', rodar: async ({ t, ler }) => {
    const f = pegar('lancamentos-api.ts', ['VENDEDORAS_FIXAS','VENDEDORAS','LOJAS','CATEGORIAS','LOJA_ID_PARA_MODULO','NAO_RECEBIDAS','ALIAS_NOME','semAcento','primeiroNome','r2','nb','dataLocal','chaveDoRegistro','catDoItemVenda','catDoPedido','fatias','calcularAutoCompleto']);
    const pg = [{ formaId: 'pix', valor: 100, data: '2026-12-20' }], dest = { tipo: 'nao_valeu', valor: 100, semMovimento: true };
    const vendas = [{ id: 'a', lojaId: 'loja_mc', vendedora: 'ANA', data: '2026-12-20', status: 'cancelada', canceladoEm: '2026-12-21', cancelamentoDestino: dest, pagamentos: pg, itens: [] }, { id: 'b', lojaId: 'loja_mc', vendedora: 'ANA', data: '2026-12-20', pagamentos: pg, itens: [] }];
    const ordens = [{ id: 'o', lojaId: 'loja_mc', vendedora: 'ANA', status: 'cancelado', criadoEm: Date.parse('2026-12-20T15:00:00Z'), canceladoEm: '2026-12-21', cancelamentoDestino: dest, pagamentos: pg }];
    const L = f.calcularAutoCompleto('2026-12', { idParaChave: {}, nomeParaChave: { ANA: 'ANA' }, prods: {}, cats: {}, ordens, vendas }).lojas.MARECHAL, M = CC.movimentosVenda({ vendas, ordens, formas: [], lojas: [] }, '2026-12-01', '2026-12-31', '');
    t.igual([L.bruto, L.devolucao, M.totEntradas, M.totSaidas].join(), '100,0,100,0');
    t.ok((ler('dp.html').match(/anulada\([vo]\)\) return/g) || []).length === 2, 'DP');
    t.ok(!CC.anulada({ status: 'ativa', cancelamentoDestino: dest }), 'via reaberta volta a contar');
  } },
  { nome: 'Conferir caixa: estorno pendente aparece e só sai quando o gerente confere', bug: 'ninguém conferia o estorno na operadora', rodar: async ({ t, abrir }) => {
    const via = { id: 'v9', codigoVia: 'MC9V', lojaId: 'loja_mc', loja: 'X', cliente: 'FULANO', data: '2026-12-20', status: 'cancelada', canceladoEm: Date.parse('2026-12-20T15:00:00Z'), valorTotal: 50, caixaSaidaCancelamento: 50, pagamentos: [{ formaId: 'cart', valor: 50, data: '2026-12-20' }], cancelamentoDestino: { tipo: 'devolvido', valor: 50, partes: [{ formaId: 'cart', nome: 'CARTÃO', valor: 50, como: 'mesma' }], estornoCartao: { valor: 50, pendente: true } } };
    const gravou = [];
    const p = await abrir('caixa.html', { servidor: b => { if (b.op === 'selectAll') return { ok: true, data: b.table === 'vendas_pdv' ? [{ id: 'v9', payload: via }] : [] }; if (b.op === 'selectOne') return { ok: true, data: { id: 'v9', payload: Object.assign({}, via, { obsNova: 'mudou no servidor' }) } }; if (b.op === 'upsert') { gravou.push(b.params.row.payload); return { ok: true }; } return servidor(b); } });
    p.on('dialog', d => d.accept());
    await p.evaluate(() => { const b = document.querySelector('#caixaFechar, #btnFecharCaixa, [id*="echar"]'); window.__temBotao = b && b.id; });
    const id = await p.evaluate(() => window.__temBotao); t.ok(id, 'botão Conferir caixa'); await p.click('#' + id); await p.waitForSelector('[data-estorno]');
    t.ok(/MC9V/.test(await p.innerText('#modalBox')), 'aparece mesmo sendo de outro dia'); 
    if (process.env.FOTO) await p.screenshot({ path: process.env.FOTO + 'caixa.png' });
    await p.click('[data-estorno]'); await p.waitForFunction(() => !document.querySelector('[data-estorno]'));
    t.igual(gravou.length, 1); t.ok(gravou[0].cancelamentoDestino.estornoCartao.pendente === false && gravou[0].cancelamentoDestino.estornoCartao.conferidoPor && gravou[0].obsNova, 'gravou por cima da versão nova do servidor');
    t.igual(p.errosJs.length, 0, p.errosJs.join());
  } },
] };
