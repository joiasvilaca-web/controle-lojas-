/* 28/12 (Felipe, REGRAS.md R-401 e R-402; caso JN807V): via inteira paga em cartão que não passou não vira crédito. */
const CC = require('../../caixa-calc.js');
const { cfg, servidor, TELAS, janela, acao, confirmar } = require('../lib/cancelar-via.js');
const mov = (T, via) => CC.movimentos({ vendas: T.pre === 'cv' ? [via] : [], ordens: T.pre === 'co' ? [via] : [], gastos: [], formas: cfg.formasPagamento, lojas: [] }, '2000-01-01', '2999-01-01', '');
module.exports = { casos: [
  { nome: 'Cartão não passou: obriga escolher, pede senha, sem crédito e fora do caixa', bug: 'JN807V: cartão não passou e virou crédito de 849,60', rodar: async ({ t, abrir }) => {
    for (const T of TELAS) for (const w of [1300, 360]) {
      const p = await abrir(T.arq, { w, h: 800, servidor }), pg = [['cart', 60], ['deb', 40]];
      await janela(p, T, pg);
      t.igual(await p.locator(`input[name="${T.pre}_acao"]:checked`).count(), 0, 'nada vem marcado');
      let f = await confirmar(p, T, false); t.ok(f.via.status !== T.status && /Escolha o que aconteceu/.test(f.r.avisos.join()), T.arq + ': não cancela sem escolher');
      await acao(p, T, 'nao_valeu'); f = await confirmar(p, T, false); t.ok(/por que a venda não valeu/.test(f.r.avisos.join()), 'pede o porquê');
      await p.selectOption('#' + T.pre + '_porque', 'cartao_nao_passou'); f = await confirmar(p, T, false);
      t.ok(f.via.status !== T.status && !f.r.senha.length && /marque "Conferi"/.test(f.r.avisos.join()), 'não cancela sem conferir');
      if (process.env.FOTO) { await p.locator('#' + T.pre + '_ok').scrollIntoViewIfNeeded(); await p.waitForTimeout(400); await p.screenshot({ path: process.env.FOTO + 'nv_' + T.pre + w + '.png' }); }
      await p.evaluate(() => { window.__negar = true; }); f = await confirmar(p, T); t.ok(f.via.status !== T.status && !f.r.salvou, 'sem senha não cancela');
      await janela(p, T, pg); await acao(p, T, 'nao_valeu'); await p.selectOption('#' + T.pre + '_porque', 'cartao_nao_passou'); f = await confirmar(p, T);
      t.igual(f.via.status, T.status); t.igual(f.r.credito, 0, 'sem crédito'); t.igual(f.r.senha.join(), 'cancelar_nao_valeu'); t.igual(f.r.salvou, 1);
      t.igual(f.via.caixaSaidaCancelamento, 0); t.igual(f.via.cancelamentoDestino.autorizadoPor, 'GERENTE');
      const m = mov(T, f.via); t.igual(m.entradas.length + m.saidas.length, 0, 'como se não existisse');
      t.igual(p.errosJs.length, 0, p.errosJs.join()); await p.context().close();
    }
  } },
  { nome: 'Cliente desistiu no cartão: cada cartão devolve o seu, sem crédito, e fica a conferir na operadora', bug: 'cancelamento virava crédito', rodar: async ({ t, abrir }) => {
    for (const T of TELAS) {
      const p = await abrir(T.arq, { servidor }); await janela(p, T, [['cart', 60], ['deb', 40]]); await acao(p, T, 'devolver');
      const f = await confirmar(p, T), m = mov(T, f.via);
      t.igual(f.r.credito, 0); t.igual(m.totEntradas - m.totSaidas, 0, 'caixa zerado'); t.igual(m.saidas.map(s => s.forma + s.valor).sort().join(), 'CARTÃO60,DÉBITO40');
      t.ok(f.via.cancelamentoDestino.estornoCartao.pendente === true && f.via.cancelamentoDestino.estornoCartao.valor === 100, 'pendente de conferência');
      await p.context().close();
    }
  } },
  { nome: 'Cancelamento R-401 já gravado (estorno_cartao) continua igual no caixa', bug: '—', rodar: async ({ t, ler }) => {
    const v = { lojaId: 'l', data: '2026-12-24', status: 'cancelada', canceladoEm: '2026-12-24', caixaSaidaCancelamento: 849.6, cancelamentoDestino: { tipo: 'estorno_cartao', valor: 849.6 }, pagamentos: [{ formaId: 'cart', valor: 849.6, data: '2026-12-24' }] };
    const m = mov(TELAS[0], v); t.ok(m.totEntradas === 849.6 && m.totSaidas === 849.6 && m.saidas[0].forma === 'CARTÃO');
    const c = ler('caixa.html'); t.ok(/estornados no cartão \(sem crédito\)/.test(c) && /'Estornado no cartão \(sem crédito\)'/.test(c));
  } },
] };
