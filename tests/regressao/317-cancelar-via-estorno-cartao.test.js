/* 28/12 (Felipe, REGRAS.md R-401; caso JN807V): cancelar a via inteira paga em cartão com estorno, sem gerar crédito. */
const H = require('../lib/harness.js');
const CC = require('../../caixa-calc.js');
const cfg = Object.assign({}, H.cfg, { formasPagamento: [{ id: 'pix', nome: 'PIX' }, { id: 'din', nome: 'DINHEIRO' }, { id: 'cart', nome: 'CARTÃO', cartao: true }, { id: 'deb', nome: 'DÉBITO' }, { id: 'ouro', nome: 'OURO - TROCA' }] });
const servidor = b => b.op === 'getConfig' ? { ok: true, data: cfg } : b.op === 'kvGet' ? { ok: true, value: null } : undefined;
const TELAS = [
  { arq: 'vendas.html?modo=cancelamento', pre: 'cv', abrir: 'abrirCancelarVenda', status: 'cancelada', motivo: 'cv_motivo', ok: 'cv_confirmar', dupl: 'cv_duplicada' },
  { arq: 'painel-ordens.html', pre: 'co', abrir: 'abrirCancelarOrdem', status: 'cancelado', motivo: 'co_motivo', ok: 'co_confirmar', dupl: 'co_duplicada' },
];
/* abre a janela real de cancelar, com o cadastro e a gravação trocados por contadores */
const janela = (p, T, pagamentos) => p.evaluate(([T, pagamentos]) => {
  window.__r = { credito: 0, senha: [], salvou: 0, avisos: [] };
  const via = window.__via = { id: 'x1', lojaId: 'loja_mc', codigoVia: 'MC1', cliente: 'FULANO', data: hojeT(), criadoEm: Date.now(), status: T.pre === 'cv' ? 'ativa' : 'aguardando', valorTotal: 100, itens: [], historico: [], pagamentos };
  function hojeT() { return new Date().toLocaleDateString('en-CA'); }
  creditarCliente = async (c, v) => { window.__r.credito += v; return true; };
  senhaGerenciaSempre = async (acao) => { window.__r.senha.push(acao); return window.__negar ? null : { nome: 'GERENTE' }; };
  showToast = m => window.__r.avisos.push(m);
  if (T.pre === 'cv') { localizarClienteDaVenda = async () => ({ id: 'c1' }); reverterEfeitosVenda = async () => null; vendaSalvar = async () => { window.__r.salvou++; return true; }; vendas = [via]; }
  else { localizarClienteDaOrdem = async () => ({ id: 'c1' }); reverterFiadoECreditoOrdem = async () => {}; saveOrders = async () => { window.__r.salvou++; }; estoqueAoCancelarOuExcluir = async () => {}; orders = [via]; __viaDoCardCancel = via.id; }
  return window[T.abrir](via);
}, [T, pagamentos]);
const fim = p => p.waitForTimeout(400).then(() => p.evaluate(() => ({ r: window.__r, via: JSON.parse(JSON.stringify(window.__via)) })));
module.exports = { casos: [
  { nome: 'Venda e Pedido no cartão: obriga escolher; estorno não gera crédito, pede senha e zera o caixa', bug: 'JN807V: cartão não passou e virou crédito de 849,60', rodar: async ({ t, abrir }) => {
    for (const T of TELAS) for (const w of [1300, 360]) {
      const p = await abrir(T.arq, { w, h: 800, servidor }); const op = v => `input[name="${T.pre}_destino"][value="${v}"]`;
      const hj = await p.evaluate(() => new Date().toLocaleDateString('en-CA'));
      const pg = [{ formaId: 'cart', valor: 60, data: hj }, { formaId: 'deb', valor: 40, data: hj }];
      await janela(p, T, pg); await p.waitForSelector(op('estorno_cartao'));
      if (process.env.FOTO) await p.screenshot({ path: process.env.FOTO + T.pre + w + '.png' });
      t.igual(await p.locator(`input[name="${T.pre}_destino"]:checked`).count(), 0, 'nada vem marcado');
      await p.fill('#' + T.motivo, 'cartao nao passou'); await p.click('#' + T.ok);
      let f = await fim(p); t.ok(f.via.status !== T.status && /Escolha o que fazer/.test(f.r.avisos.join()), T.arq + ' não cancela sem escolher');
      await p.evaluate(() => { window.__negar = true; }); await p.check(op('estorno_cartao')); await p.click('#' + T.ok);
      f = await fim(p); t.ok(f.via.status !== T.status && !f.r.credito && !f.r.salvou, 'sem senha não cancela');
      await p.evaluate(() => { window.__negar = false; }); await janela(p, T, pg); await p.waitForSelector(op('estorno_cartao'));
      await p.fill('#' + T.motivo, 'cartao nao passou'); await p.check(op('estorno_cartao')); await p.click('#' + T.ok);
      f = await fim(p);
      t.igual(f.via.status, T.status, T.arq + ' cancelou'); t.igual(f.r.credito, 0, 'sem crédito'); t.igual(f.r.senha.join(), 'cancelar_estorno_cartao'); t.igual(f.r.salvou, 1, 'gravou uma vez');
      t.igual(f.via.cancelamentoDestino.tipo, 'estorno_cartao'); t.igual(f.via.cancelamentoDestino.autorizadoPor, 'GERENTE'); t.igual(f.via.caixaSaidaCancelamento, 100);
      const ehOS = T.pre === 'co', m = CC.movimentos({ vendas: ehOS ? [] : [f.via], ordens: ehOS ? [f.via] : [], gastos: [], formas: cfg.formasPagamento, lojas: [] }, '2000-01-01', '2999-01-01', '');
      t.igual(m.totEntradas - m.totSaidas, 0, 'caixa zerado'); t.igual(m.saidas.map(s => s.forma + s.valor).sort().join(), 'CARTÃO60,DÉBITO40', 'cada cartão devolve o seu');
      t.igual(p.errosJs.length, 0, p.errosJs.join()); await p.context().close();
    }
  } },
  { nome: 'Crédito do cliente e duplicidade continuam; Pix, dinheiro ou ouro no meio não mostram a escolha', rodar: async ({ t, abrir }) => {
    for (const T of TELAS) {
      const p = await abrir(T.arq, { servidor }), hj = await p.evaluate(() => new Date().toLocaleDateString('en-CA')), op = `input[name="${T.pre}_destino"]`;
      await p.evaluate(() => { if (window.CreditoGuardas) CreditoGuardas.liberarCreditoNoCancelamento = async () => ({ ok: true }); });
      const cart = { formaId: 'cart', valor: 100, data: hj };
      await janela(p, T, [cart]); await p.fill('#' + T.motivo, 'x'); await p.check(op + '[value="credito"]'); await p.click('#' + T.ok);
      let f = await fim(p); t.igual(f.r.credito, 100, T.arq + ' crédito como antes'); t.igual(f.via.caixaSaidaCancelamento, 0); t.igual(f.via.cancelamentoDestino.tipo, 'credito');
      await janela(p, T, [cart]); await p.fill('#' + T.motivo, 'x'); await p.check('#' + T.dupl); await p.click('#' + T.ok);
      f = await fim(p); t.igual(f.via.cancelamentoDestino.tipo, 'duplicidade'); t.igual(f.r.credito, 0);
      for (const id of ['pix', 'din', 'ouro']) { await janela(p, T, [cart, { formaId: id, valor: 10, data: hj }]); await p.waitForSelector('#' + T.motivo); t.igual(await p.locator(op).count(), 0, T.arq + ' com ' + id + ': sem a escolha'); }
      await p.fill('#' + T.motivo, 'x'); await p.click('#' + T.ok); f = await fim(p); t.igual(f.r.credito, 110, 'mista segue virando crédito');
      await janela(p, T, [cart, { formaId: '__credito', valor: 10, data: hj }]); await p.waitForSelector('#' + T.motivo); t.igual(await p.locator(op).count(), 2, 'crédito usado junto não atrapalha');
      t.igual(p.errosJs.length, 0, p.errosJs.join()); await p.context().close();
    }
  } },
  { nome: 'Caixa mostra "estornado no cartão", nunca "devolvido em dinheiro"', rodar: async ({ t, ler }) => {
    const c = ler('caixa.html'); t.ok(/estornados no cartão \(sem crédito\)/.test(c) && /'Estornado no cartão \(sem crédito\)'/.test(c));
  } },
] };
