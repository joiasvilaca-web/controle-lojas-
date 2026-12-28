/* R-403 (28/12, Felipe; caso RJ131P): "achei que o débito seria o fiado". Pedido ganha FIADO na lista de formas:
 * vira débito do cliente no cadastro, não conta no caixa, e a edição acerta o débito junto. */
const H = require('../lib/harness.js');
const cfg = Object.assign({}, H.cfg, { formasPagamento: [{ id: 'pix', nome: 'PIX' }, { id: 'din', nome: 'DINHEIRO' }, { id: 'deb', nome: 'DÉBITO', tPag: '04' }] });
const servidor = b => b.op === 'getConfig' ? { ok: true, data: cfg } : b.op === 'kvGet' ? { ok: true, value: null } : undefined;
const montar = (p, o) => p.evaluate(o => {
  window.__cli = { id: 'c1', nome: 'FULANO', telefone: '(32) 99999-0000', credito: 0, fiadoDebitos: o.debitos || [] }; window.__salvos = [];
  acharClienteDaOrdem = async () => o.semCliente ? null : window.__cli;
  CreditoGuardas.atualizarCliente = async (g, c) => c;
  salvarUmCliente = async c => { window.__salvos.push(JSON.parse(JSON.stringify(c.fiadoDebitos))); return true; };
}, o);
const editar = (p, ordem, novo) => p.evaluate(async ([ordem, novo]) => {
  const pf = await prepararFiadoEdicao(ordem, Object.assign({ status: ordem.status, cliente: 'FULANO', telefone: '32999990000' }, novo));
  if (pf.ok) await aplicarFiadoEdicao(Object.assign({}, ordem, { fiadoDebitoId: pf.debitoId }), pf);
  return { ok: pf.ok, erro: pf.erro || '', deb: window.__cli.fiadoDebitos, salvou: window.__salvos.length };
}, [ordem, novo]);
const base = { id: 'o1', codigoVia: 'RJ1P', lojaId: 'loja_mc', status: 'pronto', valorTotal: 100 };
const pag = (formaId, valor) => ({ formaId, valor });
module.exports = { casos: [
{ nome: 'R-403 lista de formas do Pedido tem FIADO, separado do DÉBITO, já com o que falta', bug: 'lançou DÉBITO achando que era fiado; o Pedido não tinha a opção', rodar: async ({ t, browser }) => {
  for (const w of [1300, 360]) {
    const p = await H.abrir(browser, 'painel-ordens.html', { w, servidor });
    const c = await p.evaluate(() => {
      const c = document.createElement('div'); c.id = 'tst'; document.body.prepend(c);
      window.__h = { valorTotal: 100, pagamentos: [{ formaId: 'din', valor: 40 }, { formaId: '', valor: '', _modo: 'editar' }], momentoPagamento: 'na_encomenda' };
      mountPagamentos(c, window.__h);
      return [...c.querySelectorAll('[data-pagform] option')].map(o => o.textContent);
    });
    t.igual(c.filter(x => /^FIADO/.test(x)).length, 1, 'uma opção FIADO'); t.ok(c.includes('DÉBITO'), 'DÉBITO continua (cartão de débito)');
    await p.selectOption('#tst [data-pagform]', '__fiado');
    t.igual(await p.inputValue('#tst [data-pagvalor]'), '60', 'vem com o que falta');
    await p.click('#tst [data-pagok]');
    const r = await p.evaluate(() => ({ h: window.__h.pagamentos, txt: document.getElementById('tst').innerText, rec: valorRecebidoDe({ pagamentos: window.__h.pagamentos }) }));
    t.igual(r.h.find(x => x.formaId === '__fiado').valor, 60, 'lançou 60 de fiado'); t.ok(r.h.find(x => x.formaId === '__fiado').saldoDepois, 'marcado como saldo');
    t.ok(/débito no cadastro do cliente/i.test(r.txt), 'explica para onde vai'); t.igual(r.rec, 40, 'fiado não conta como recebido');
    t.igual(p.errosJs.length, 0, 'sem erro de JS ' + p.errosJs.join('|')); await p.context().close();
  }
} },
{ nome: 'R-403 edição: DÉBITO trocado por FIADO cria o débito; voltar para dinheiro tira; valor acompanha', bug: 'a edição mudava o pagamento e não mexia no cadastro', rodar: async ({ t, browser }) => {
  const p = await H.abrir(browser, 'painel-ordens.html', { servidor });
  await montar(p, {});
  let r = await editar(p, { ...base, pagamentos: [pag('deb', 100)] }, { pagamentos: [pag('__fiado', 100)] });
  t.ok(r.ok && r.deb.length === 1 && r.deb[0].valor === 100 && r.deb[0].valorPago === 0 && r.deb[0].numero === 'RJ1P', 'débito criado ' + JSON.stringify(r));
  const id = r.deb[0].id, com = { ...base, fiadoDebitoId: id, pagamentos: [pag('__fiado', 100)] };
  r = await editar(p, com, { pagamentos: [pag('__fiado', 60), pag('din', 40)] }); t.ok(r.deb.length === 1 && r.deb[0].valor === 60, 'baixou para 60');
  r = await editar(p, { ...com, pagamentos: [pag('__fiado', 60)] }, { pagamentos: [pag('din', 100)] }); t.igual(r.deb.length, 0, 'quitou na via: sai do cadastro');
  const n = r.salvou; r = await editar(p, { ...base, pagamentos: [pag('din', 100)] }, { pagamentos: [pag('din', 100)] }); t.igual(r.salvou, n, 'sem mudança no fiado não grava cliente');
  r = await editar(p, { ...base, status: 'rascunho', pagamentos: [pag('__fiado', 100)] }, { status: 'rascunho', pagamentos: [pag('__fiado', 100)] }); t.igual(r.deb.length, 0, 'rascunho não gera débito');
  r = await editar(p, { ...base, status: 'rascunho', pagamentos: [pag('__fiado', 100)] }, { status: 'aguardando', pagamentos: [pag('__fiado', 100)] }); t.igual(r.deb.length, 1, 'rascunho que virou pedido gera');
  await p.context().close();
} },
{ nome: 'R-403 travas: sem cadastro não lança; fiado já recebido ou pendurado não diminui', bug: '—', rodar: async ({ t, browser }) => {
  const p = await H.abrir(browser, 'painel-ordens.html', { servidor });
  await montar(p, { semCliente: true });
  let r = await editar(p, { ...base, pagamentos: [pag('deb', 100)] }, { pagamentos: [pag('__fiado', 100)] }); t.ok(!r.ok && /cadastro/.test(r.erro), 'pede cliente no cadastro');
  await montar(p, { debitos: [{ id: 'fd1', valor: 100, valorPago: 50 }] });
  const com = { ...base, fiadoDebitoId: 'fd1', pagamentos: [pag('__fiado', 100)] };
  r = await editar(p, com, { pagamentos: [pag('din', 100)] }); t.ok(!r.ok && /já pagou/.test(r.erro) && r.salvou === 0, 'não apaga o que já foi pago');
  r = await editar(p, { ...com, fiadoPenduradoValor: 100 }, { pagamentos: [pag('__fiado', 80), pag('din', 20)] }); t.ok(!r.ok && /pendurado/.test(r.erro), 'pendurado se recebe no cadastro');
  await p.context().close();
} },
{ nome: 'R-403 tela de edição de verdade: troca DÉBITO por FIADO, salva e grava pedido e cliente', bug: 'RJ131P', rodar: async ({ t, browser }) => {
  const gravou = [];
  const p = await H.abrir(browser, 'painel-ordens.html', { servidor: b => { if (b.op === 'upsert') { gravou.push(b); return { ok: true }; } return servidor(b); } });
  await montar(p, {});
  await p.evaluate(async hoje => {
    bloqueadoPorCaixaFechado = async () => false; caixaFechadoEm = async () => null; validarCatalogoItensOs = () => true; confirmarDisponibilidadeOrdem = async () => true;
    const o = { id: 'oF', codigoVia: 'RJ1P', cliente: 'FULANO', telefone: '(32) 99999-0000', status: 'pronto', lojaId: 'loja_mc', data: hoje, serviceTypeId: 'st1', serviceTypeName: 'SERVIÇO', vendedora: 'Ana', valorTotal: 100, momentoPagamento: 'na_encomenda', emissaoNota: 'nao', historico: [], criadoEm: Date.now(),
      itens: [{ id: 'i1', descricao: 'Conserto', avulso: true, tipo: 'servico', quantidade: 1, valorUnitario: 100 }], pagamentos: [{ formaId: 'deb', valor: 100, data: hoje }] };
    orders.unshift(o); snapOrdem(o); window.__av = []; const _t = showToast; showToast = (m, x) => { window.__av.push(m); _t(m, x); }; await openEditModal('oF');
  }, H.hoje);
  await p.click('#pagamentoContainerEdit [data-pagedit="0"]');
  await p.selectOption('#pagamentoContainerEdit [data-pagform]', '__fiado');
  t.igual(await p.inputValue('#pagamentoContainerEdit [data-pagvalor]'), '100', 'valor cheio');
  await p.click('#pagamentoContainerEdit [data-pagok]');
  await p.evaluate(() => { confirm = () => true; }); await p.click('#editSave'); await p.waitForTimeout(1200);
  const r = await p.evaluate(() => ({ av: window.__av, deb: window.__cli.fiadoDebitos, o: orders.find(x => x.id === 'oF') }));
  t.ok(r.o.pagamentos.length === 1 && r.o.pagamentos[0].formaId === '__fiado' && r.o.fiadoDebitoId, 'pedido com fiado: ' + JSON.stringify([r.av, r.o.pagamentos]));
  t.ok(r.deb.length === 1 && r.deb[0].valor === 100 && r.deb[0].id === r.o.fiadoDebitoId, 'débito ligado à via');
  t.ok(gravou.some(b => b.table === 'ordens_servico' && b.params.row.payload.fiadoDebitoId === r.o.fiadoDebitoId), 'foi para o servidor já ligado');
  await p.context().close();
} },
] };
