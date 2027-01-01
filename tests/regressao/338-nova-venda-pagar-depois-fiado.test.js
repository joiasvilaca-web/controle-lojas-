/* R-421 (01/01/2027, Felipe): quem leva item hoje paga agora pelo menos esse item; só fica para depois o que ainda vai ficar pronto; fiado avisa gerente e diretor. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const H = require('../lib/harness');
const abrir = async (browser, itens) => {
  const p = await H.abrir(browser, 'painel-ordens.html?modo=unica', { w: 420 }); await p.waitForTimeout(800);
  await p.evaluate(i => { const B = { _modo: 'ok', quantidade: 1 }; window.__itensHolder.itens.splice(0, 9, ...i.map((x, n) => ({ id: 'i' + n, ...B, ...x })));
    const d = document.createElement('div'); d.id = 'pg'; document.body.prepend(d); window.__h = { pagamentos: [], momentoPagamento: '' }; mountPagamentos(d, window.__h, () => 'loja_mc'); }, itens);
  return p;
};
const LEVA = { produto: '8 ANEL', destino: 'leva', valorUnitario: 300 }, FAB = { produto: '8 COLAR', destino: 'fabricar', valorUnitario: 700 }, AJ = { produto: '9 BRINCO', destino: 'ajuste', valorUnitario: 200 };
const lancar = (p, l) => p.evaluate(l => { window.__h.pagamentos = l; window.__pagRedraw(); return { txt: document.querySelector('#pg #pagHoje').innerText, bt: !!document.querySelector('#pg #btnSaldoDepois') }; }, l);
module.exports = { casos: [
  { nome: 'com item que leva hoje: só Pagar agora, mínimo do item, resto depois', bug: 'regra nova R-421', rodar: async ({ t, browser }) => {
    const p = await abrir(browser, [LEVA, FAB, AJ]);
    t.ok(await p.evaluate(() => document.querySelector('#pg #pagMomVolta').disabled && document.querySelector('#pg #pagMomEnc').checked && window.__h.momentoPagamento === 'na_encomenda'), 'Pagar depois travado e Pagar agora marcado');
    const a = await lancar(p, [{ formaId: 'din', valor: 299 }]), b = await lancar(p, [{ formaId: 'din', valor: 300 }]);
    t.ok(/R\$\s?300,00/.test(a.txt) && /falta R\$\s?1,00/.test(a.txt) && /até R\$\s?900,00/.test(a.txt) && !a.bt, 'abaixo do mínimo não oferece deixar o resto: ' + JSON.stringify(a));
    t.ok(b.bt && !/falta/.test(b.txt), 'mínimo pago: libera o restante para depois');
    await p.evaluate(() => document.querySelector('#pg #btnSaldoDepois').click());
    const r = await p.evaluate(() => ({ l: window.__h.pagamentos.map(x => [x.formaId, x.valor, !!x.resto].join()).join('|'), av: /notificados/.test(document.querySelector('#pg #pagHoje').innerText) }));
    t.ok(r.l === 'din,300,false|__fiado,900,true' && !r.av, 'o restante fica marcado e não é venda no fiado: ' + JSON.stringify(r));
    const s = await lancar(p, [{ formaId: 'din', valor: 1 }, { formaId: '__fiado', valor: 1199, resto: true }]);
    t.ok(/falta R\$\s?299,00/.test(s.txt), 'restante não conta como pago hoje');
    const f = await lancar(p, [{ formaId: '__fiado', valor: 1200 }]);
    t.ok(/gerente e o diretor vão ser notificados/.test(f.txt) && !/falta/.test(f.txt), 'fiado escolhido vale e mostra o aviso');
    t.igual(p.errosJs.join(), '', 'sem erro'); await p.context().close();
  } },
  { nome: 'nada para levar hoje: Pagar depois liberado', bug: 'regra nova R-421', rodar: async ({ t, browser, ler }) => {
    const p = await abrir(browser, [FAB, AJ]);
    t.ok(await p.evaluate(() => { const v = document.querySelector('#pg #pagMomVolta'); const livre = !v.disabled && window.__h.momentoPagamento === ''; v.click(); return livre && window.__h.momentoPagamento === 'na_volta'; }), 'escolhe Pagar depois');
    await p.evaluate(() => { window.__itensHolder.itens.push({ id: 'n', produto: '8 ANEL', destino: 'leva', valorUnitario: 50, quantidade: 1, _modo: 'ok' }); window.__pagRedraw(); });
    t.ok(await p.evaluate(() => window.__h.momentoPagamento === 'na_encomenda'), 'incluiu item que leva: volta para Pagar agora');
    t.ok(/p\._modo!=='editar' && TelaUnica\.valeHoje\(p\)/.test(ler('painel-ordens.html')), 'ao lançar confere de novo'); await p.context().close();
  } },
  { nome: 'gerência e diretoria veem as vendas no fiado em Avisos', bug: 'regra nova R-421', rodar: async ({ t, ler }) => {
    const ctx = vm.createContext({ window: {}, Date, String, Number, Object, Math, Array, JSON }); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'avisos-core.js'), 'utf8'), ctx);
    const ag = Date.parse('2027-01-10T15:00:00Z'), h = ag - 3600e3, f = (v, x) => [{ formaId: '__fiado', valor: v, ...x }];
    const l = ctx.window.AvisosCore.regras.fiadosRecentes([{ id: 'v1', criadoEm: h, status: 'ativa', pagamentos: f(50) }, { id: 'v2', criadoEm: h, status: 'cancelada', pagamentos: f(50) }, { id: 'v3', criadoEm: ag - 9 * 86400e3, pagamentos: f(50) }, { id: 'v4', criadoEm: h, pagamentos: [{ formaId: 'din', valor: 5 }] }],
      [{ id: 'o1', criadoEm: h - 1, telaUnica: true, status: 'aguardando', pagamentos: f(900) }, { id: 'o2', criadoEm: h, telaUnica: true, pagamentos: f(900, { resto: true }) }, { id: 'o3', criadoEm: h, pagamentos: f(900) }], ag);
    t.igual(l.map(x => x.id + x.valor.replace(/\s/g, '')).join(), 'fiado:v1R$50,00,fiado:o1R$900,00', 'só fiado de verdade');
    t.ok(/fiadosRecentes\(vendasAv/.test(ler('avisos.html')) && /a gerente e o diretor vão ser notificados/.test(ler('vendas.html')), 'aba em Avisos e aviso na Venda');
  } },
] };
