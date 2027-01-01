/* R-423 (Felipe aprovou): correções da conferência da tela Lançar via — editar, cartão, mínimo, abandono, estoque e aviso de fiado. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ts = require('typescript');
const H = require('../lib/harness');
const TIPOS = [{ id: 'fs', nome: 'FABRICACAO SEM CRAVACAO', grupoId: 'gf', maxPorDia: 2, prazoMinimoDias: 15 }, { id: 'ss', nome: 'SERVIÇO SEM CRAVACAO', grupoId: 'gs', maxPorDia: 3, prazoMinimoDias: 7 }];
const PRODS = [{ id: 'p8', nome: '8 ANEL F1,0 OURO 18K', tipoVenda: 'joiaVilacaOuro', precoVenda: 1000, vendavel: true, estoquePorLoja: { loja_mc: 3 } }, { id: 's1', nome: '1 SERVIÇO OURO SOLDA ANEL', tipo: 'Serviço', precoVenda: 80, vendavel: true, estoquePorLoja: {} }];
const cfg = Object.assign({}, H.cfg, { serviceTypes: TIPOS });
const servidor = b => b.op === 'getConfig' ? { ok: true, data: cfg } : /select(Page|All)/.test(b.op) && b.table === 'produtos_estoque' ? { ok: true, data: PRODS.map(p => ({ id: p.id, payload: p })), fim: true } : undefined;
const VIA = hoje => ({ id: 'oV', codigoVia: 'MC1P', via: 'MC-1', cliente: 'FULANO', telefone: '(32) 99999-0000', status: 'aguardando', lojaId: 'loja_mc', data: hoje, serviceTypeId: 'fs', serviceTypeName: 'F', vendedora: 'Ana', valorTotal: 1380, momentoPagamento: 'na_encomenda', emissaoNota: 'nao', historico: [], criadoEm: Date.now(), pagamentos: [{ formaId: 'din', valor: 1380, data: hoje }], telaUnica: true, vagas: 1, vagasTipo: { fs: 1, ss: 1 }, estoqueBaixadoEm: Date.now(),
  itens: [{ id: 'l', produto: '8 ANEL F1,0 OURO 18K', produtoEstoqueId: 'p8', destino: 'leva', quantidade: 1, valorUnitario: 300 }, { id: 'f', produto: '8 ANEL F1,0 OURO 18K', produtoEstoqueId: 'p8', destino: 'fabricar', quantidade: 1, valorUnitario: 1000, acessorio: 'nao' }, { id: 's', produto: '1 SERVIÇO OURO SOLDA ANEL', produtoEstoqueId: 's1', tipoItem: 'servico', destino: 'fabrica', quantidade: 1, valorUnitario: 80, pesoEntrada: 2 }] });
const fonte = (arq, ini, fim) => { const s = fs.readFileSync(path.join(__dirname, '..', '..', arq), 'utf8'); const i = s.indexOf(ini); return s.slice(i, s.indexOf(fim, i)); };
module.exports = { casos: [
  { nome: 'editar via mista não apaga item; peça levada fica travada; cartão parcial; fiado não é cobrado de novo', bug: 'conferência: editar apagava item', rodar: async ({ t, browser }) => {
    const p = await H.abrir(browser, 'painel-ordens.html?modo=unica', { w: 1100, servidor }); await p.waitForTimeout(800);
    await p.evaluate(async ({ o, T }) => { config.serviceTypes = T; window.__av = []; showToast = m => window.__av.push(m); bloqueadoPorCaixaFechado = async () => false; caixaFechadoEm = async () => null; orders = [o]; snapOrdem(o); await openEditModal('oV'); }, { o: VIA(H.hoje), T: TIPOS });
    await p.waitForTimeout(500);
    t.ok(await p.locator('[data-iteditar]').count() === 2 && /já saiu · use Devolver/.test(await p.locator('#itensContainerEdit').innerText()), 'só a peça levada fica travada');
    await p.locator('[data-iteditar]').first().click(); await p.waitForTimeout(300); await p.locator('[data-itadd]:visible').first().click(); await p.waitForTimeout(400);
    t.ok(await p.evaluate(() => window.__itensHolder.itens.length === 3) && await p.locator('#viaSepOk2').count() === 0, 'confirmar item não abre "não pode na mesma via"');
    const r = await p.evaluate(async () => { const o = orders[0]; const b = { ...o, pagamentos: [{ formaId: '__fiado', valor: 300 }, { formaId: 'din', valor: 500 }] };
      const a = await saldoRealDaOrdem(b), c = await saldoRealDaOrdem({ ...b, pagamentos: [{ formaId: '__fiado', valor: 300, resto: true }, { formaId: 'din', valor: 500 }] });
      const ab = await calculoAbandonoOrdem({ telaUnica: true, valorTotal: 3000, itens: [{ id: 'a', produto: '8 ANEL', destino: 'leva', valorUnitario: 1000, quantidade: 1 }, { id: 'b', produto: '8 COLAR', destino: 'fabricar', valorUnitario: 2000, quantidade: 1 }], pagamentos: [{ formaId: 'din', valor: 1500 }] });
      return { a, c, ab: [ab.pago, ab.credito, ab.levado].join() }; });
    t.ok(r.a === 580 && r.c === 880, 'fiado escolhido da peça levada não é cobrado na entrega; o restante continua: ' + JSON.stringify(r));
    t.igual(r.ab, '500,400,1000', 'abandono: crédito só do que ficou na loja');
    const d = await p.evaluate(async () => { closeModal(); const o = orders[0]; o.itens[0].devolvido = true; o.itens[0].trocaId = 't1'; snapOrdem(o); await openEditModal('oV'); await new Promise(r => setTimeout(r, 400));
      return { txt: document.querySelector('#itensContainerEdit').innerText, flag: itensOsParaSalvar(window.__itensHolder)[0].devolvido === true && itensOsParaSalvar(window.__itensHolder)[0].trocaId === 't1', min: [TelaUnica.minimoHoje(o.itens, null), TelaUnica.minimoHoje([{ produto: 'X', destino: 'leva', valorUnitario: 300 }], null), TelaUnica.minimoHoje([{ produto: 'X', destino: 'leva', valorUnitario: 300 }], 0)].join() }; });
    t.ok(/devolvido/.test(d.txt) && d.flag, 'editar não desfaz a devolução do item');
    t.igual(d.min, '0,300,0', 'sem total calculado o mínimo continua valendo; só total zero zera');
    t.igual(p.errosJs.join(), '', 'sem erro'); await p.context().close();
  } },
  { nome: 'lançar: cartão aceita valor parcial e o desconto vale no pagamento', bug: 'conferência: cartão puxava o total', rodar: async ({ t, browser }) => {
    const p = await H.abrir(browser, 'painel-ordens.html?modo=unica', { w: 420, servidor }); await p.waitForTimeout(800);
    const r = await p.evaluate(() => { config.formasPagamento = [{ id: 'cc', nome: 'CARTAO DE CREDITO' }, { id: 'din', nome: 'DINHEIRO' }];
      window.__itensHolder.itens.splice(0, 9, { id: 'l', produto: '8 ANEL', destino: 'leva', valorUnitario: 300, quantidade: 1, _modo: 'ok' }, { id: 'f', produto: '8 COLAR', destino: 'fabricar', valorUnitario: 700, quantidade: 1, _modo: 'ok' });
      const d = document.createElement('div'); d.id = 'pg'; document.body.prepend(d); const h = window.__h = { pagamentos: [{ formaId: 'cc', valor: 360, parcelas: 1, _modo: 'editar' }], momentoPagamento: '' }; mountPagamentos(d, h, () => 'loja_mc');
      const inp = d.querySelector('[data-pagvalor]'); const livre = !inp.readOnly; inp.value = '360'; inp.dispatchEvent(new Event('input', { bubbles: true }));
      const v = h.pagamentos[0].valor; h.pagamentos = [{ formaId: 'din', valor: 270 }]; h.descTotalTipo = 'desconto'; h.descTotalModo = 'percentual'; h.descTotalPerc = '10'; window.__pagRedraw();
      return { livre, v, total: h.valorTotal, txt: d.querySelector('#pagHoje').innerText }; });
    t.ok(r.livre && r.v === 360, 'cartão de 360 (300 à vista) fica: ' + JSON.stringify(r));
    t.ok(r.total === 900 && !/falta/.test(r.txt), 'com 10% de desconto o mínimo é 270'); await p.context().close();
  } },
  { nome: 'servidor: aviso de fiado carimbado e entrada de peça só de via cancelada/devolvida', bug: 'conferência: aviso podia ser escondido; estoque sem trava', rodar: async ({ t, ler }) => {
    const src = ts.transpileModule('const r2 = (n: any) => Math.round((Number(n)||0)*100)/100; const viaCancelada = (p: any) => /cancel/i.test(String(p.status||""));\n' + fonte('db-gateway.ts', 'function carimbarAvisoFiado', 'function gestaoDaLoja') + '\nthis.c = carimbarAvisoFiado;', { compilerOptions: { target: 'es2022' } }).outputText;
    const ctx = { Date, String, Number, Math, Array }; vm.createContext(ctx); vm.runInContext(src, ctx);
    const base = pags => ({ payload: { telaUnica: true, status: 'aguardando', valorTotal: 1000, fiadoAviso: { valor: 0 }, itens: [{ destino: 'leva', valorUnitario: 300 }, { destino: 'fabricar', valorUnitario: 700 }], pagamentos: pags } });
    const f = (pags, antes) => { const row = base(pags); ctx.c(row, antes || null, { nome: 'Ana' }); return row.payload.fiadoAviso; };
    t.ok(!f([{ formaId: 'din', valor: 300 }, { formaId: '__fiado', valor: 700, resto: true }]), 'restante depois não é aviso');
    t.igual(f([{ formaId: '__fiado', valor: 1000, resto: true }]).valor, 300, 'marcar como "resto" não esconde a peça levada');
    t.igual(f([{ formaId: '__fiado', valor: 1000 }]).valor, 1000);
    t.igual(f([], { fiadoAviso: { valor: 300, em: 1 } }).em, 1, 'a tela não tira o carimbo');
    const e = ler('estoque-api.ts'); t.ok(/Number\.isInteger\(qtd\)/.test(e) && /a loja não é a da via/.test(e) && /nem o item devolvido/.test(e), 'travas da entrada');
    const c2 = vm.createContext({ window: {}, Date, String, Number, Object, Math, Array, JSON }); vm.runInContext(ler('avisos-core.js'), c2);
    const l = c2.window.AvisosCore.regras.fiadosRecentes([], [{ id: 'x', fiadoAviso: { em: Date.now(), valor: 300 }, pagamentos: [] }], Date.now());
    t.igual(l.length + ':' + l[0].valor.replace(/\s/g, ''), '1:R$300,00');
  } },
] };
