/* R-350 (16/12, Felipe): O.S. Terceirizada — PAGAMENTOS A EFETUAR (o que já foi devolvido e não foi pago, com baixa por lote) e Ver itens de qualquer lote (em andamento ou recebido). */
const H = require('../lib/harness');
const item = (id, cod, st, valor, lote) => ({ id, codigo: cod, texto: 'SOLDAR E POLIR ' + cod, status: st, retorno: false, valor, pago: false, fotos: [], lote_id: lote });
const LOTE_A = { id: 'l1', codigo: 'LT-0001', terceirizado: 'ANTONIO DA SOLDA', terceirizado_id: 't1', status: 'despachado', criado_em: '2026-12-10T12:00:00Z', criado_por: 'TESTE', itens: [item('i1', 'MC1P', 'enviado', null, 'l1')] };
const LOTE_R = { id: 'l2', codigo: 'LT-0002', terceirizado: 'ANTONIO DA SOLDA', terceirizado_id: 't1', status: 'recebido', criado_em: '2026-12-01T12:00:00Z', criado_por: 'TESTE', itens: [Object.assign(item('i2', 'JN7P', 'recebido', 80, 'l2'), { recebido_em: '2026-12-12T12:00:00Z', recebido_por: 'TESTE' }), item('i3', 'MC9P', 'recebido', null, 'l2')] };
const abrirTela = async (browser, w, chamadas) => {
  const servidor = b => {
    chamadas.push(b);
    if (b.op === 'init') return { ok: true, nivel: 'diretoria', podeValores: true, podePagar: true, quem: 'TESTE', terceirizados: [{ id: 't1', nome: 'ANTONIO DA SOLDA', apelido: 'TONHO', ativo: true, pix: '32999990000' }] };
    if (b.op === 'lotes') return { ok: true, lotes: (b.status || (b.params && b.params.status)) === 'recebidos' ? [LOTE_R] : [LOTE_A] };
    if (b.op === 'avisos') return { ok: true, prontos: [], retirada: [] };
    if (b.op === 'resumoTerceirizados') return { ok: true, devendo: { t1: { total: 80, itens: [{ id: 'i2', codigo: 'JN7P', texto: 'SOLDAR', valor: 80, lote: 'LT-0002', loteId: 'l2', recebido: true }] } }, semValor: { t1: [{ id: 'i3', codigo: 'MC9P', texto: 'POLIR', valor: null, lote: 'LT-0002', loteId: 'l2', recebido: true }] }, pagamentos: [] };
    if (b.op === 'terceirizadoPagar') return { ok: true, total: 80, gastoId: 'g1', qtd: 1, forma: 'PIX' };
    return { ok: true };
  };
  const p = await H.abrir(browser, 'os-terceirizada.html', { w, h: 800, entrar: false, servidor });
  await p.evaluate(() => window.postMessage({ type: 'auth', user: { nome: 'TESTE', nivel: 'diretoria', senha: 'x' } }, '*')); await p.waitForTimeout(900);
  return p;
};
const campo = (b, k) => (b && (b[k] !== undefined ? b[k] : (b.params || {})[k]));
module.exports = { casos: [
  { nome: 'R-350: PAGAMENTOS mostra o que foi devolvido, por lote, e dá baixa pelo lote', bug: 'não havia um lugar para ver e pagar o que se deve aos terceirizados', rodar: async ({ browser, t }) => {
    const ch = []; const p = await abrirTela(browser, 1100, ch);
    t.ok(await p.locator('#btnPagar:visible').count() === 1, 'botão PAGAMENTOS à vista para a diretoria');
    t.ok(/80,00/.test(await p.locator('#btnPagar').innerText()), 'botão mostra o total a pagar');
    await p.locator('#btnPagar').click(); await p.waitForTimeout(500);
    const txt = await p.locator('#modalBox').innerText();
    t.ok(/PAGAMENTOS/.test(txt) && /A receber/.test(txt) && /LT-0002/.test(txt) && /JN7P/.test(txt), 'lista o lote devolvido e a via');
    t.ok(/Devolvidos sem valor/.test(txt) && /MC9P/.test(txt), 'mostra o que voltou sem valor');
    t.ok(/Pix: 32999990000/.test(txt), 'mostra a chave Pix do terceirizado');
    // 16/12 (Felipe): escolher o terceirizado e filtrar os pagamentos feitos
    t.ok(await p.locator('#pgTerc option[value="t1"]').count() === 1 && await p.locator('#mVoltar:visible').count() === 1, 'seletor de terceirizado e botão Voltar');
    await p.selectOption('#pgTerc', 't1'); await p.waitForTimeout(200);
    t.ok(/LT-0002/.test(await p.locator('#pgReceber').innerText()), 'filtrando pelo terceirizado ainda lista o lote');
    p.once('dialog', d => d.accept());
    await p.locator('[data-pgl="l2"]').click(); await p.waitForTimeout(600);
    const pg = ch.find(b => b.op === 'terceirizadoPagar');
    t.ok(pg && campo(pg, 'loteId') === 'l2' && campo(pg, 'terceirizadoId') === 't1' && campo(pg, 'forma') === 'PIX', 'paga só aquele lote, com a forma escolhida');
    t.igual(p.errosJs.length, 0, 'sem erro de JS: ' + p.errosJs.join(' | ')); await p.context().close();
  } },
  { nome: 'R-350: Ver itens abre os itens do lote; filtro Recebidos lista os lotes já recebidos', bug: 'lote enviado/recebido não abria para ver os itens e o recebido sumia da tela', rodar: async ({ browser, t }) => {
    for (const w of [390, 1100]) {
      const ch = []; const p = await abrirTela(browser, w, ch);
      await p.locator('[data-ver="l1"]').click(); await p.waitForTimeout(400);
      t.ok(/LT-0001/.test(await p.locator('#modalBox').innerText()) && /MC1P/.test(await p.locator('#modalBox').innerText()), 'itens do lote despachado (' + w + ')');
      await p.evaluate(() => fecharModal()); await p.waitForTimeout(500);
      await p.locator('[data-fl="recebidos"]').click(); await p.waitForTimeout(600);
      t.ok(ch.some(b => b.op === 'lotes' && campo(b, 'status') === 'recebidos'), 'pede os lotes recebidos (' + w + ')');
      await p.locator('[data-ver="l2"]').click(); await p.waitForTimeout(400);
      const txt = await p.locator('#modalBox').innerText();
      t.ok(/LT-0002/.test(txt) && /JN7P/.test(txt) && /RECEBIDA/.test(txt) && /80,00/.test(txt), 'itens do lote recebido, com status e valor (' + w + ')');
      t.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sem rolagem lateral (' + w + ')');
      if (process.env.CAP) await p.screenshot({ path: process.env.CAP + '/itens-' + w + '.png' });
      t.igual(p.errosJs.length, 0, 'sem erro de JS'); await p.context().close();
    }
  } },
  { nome: 'R-350: servidor — a pagar inclui lote recebido; baixa por lote; lista de recebidos', bug: 'só entrava no a pagar o que o terceirizado marcava como despachado', rodar: async ({ t, ler }) => {
    const api = ler('terceirizada-api.ts');
    t.ok(/const devolvido = \(i: any\) => i\.terc_lotes\.terc_status === "despachado" \|\| i\.terc_lotes\.status === "recebido" \|\| i\.status === "recebido"/.test(api), 'devolvido = despachado pelo terceirizado ou recebido');
    t.ok(/p\.status === "recebidos"/.test(api), 'op lotes aceita recebidos');
    t.ok(/loteId = texto\(p\.loteId, 80\)/.test(api) && /!loteId \|\| i\.terc_lotes\.id === loteId/.test(api), 'pagamento por lote');
    t.ok(/if \(!podePagar\) return erro\("Só a diretoria paga terceirizados\."/.test(api), 'só a diretoria paga');
    t.ok(/semValor/.test(api), 'devolvido sem valor aparece para informar o valor');
  } },
] };
