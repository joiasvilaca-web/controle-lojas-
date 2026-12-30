/* 30/12 (Felipe, R-415): na conta do cliente, o pedido da Promoção entregue mostra Devolver e abre o card do pedido. */
async function abrir(browser, ler, resp, sessao) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'pt-BR' });
  const page = await ctx.newPage(); page.chamadas = []; page.errosJs = []; page.on('pageerror', e => page.errosJs.push(e.message));
  const html = ler('conta.html').replace('<script src="/supabase-config.js"></script>', '<script>window.SUPABASE_URL="https://fake.supabase.co";window.SUPABASE_ANON_KEY="k";</script>');
  await page.route('http://conta.test/**', r => { const m = /\/(cli\/[a-z-]+\.(js|css))$/.exec(new URL(r.request().url()).pathname); return m ? r.fulfill({ status: 200, contentType: m[2] === 'js' ? 'application/javascript' : 'text/css', body: ler(m[1]) }) : r.fulfill({ status: 200, contentType: 'text/html', body: html }); });   // 13/12: arquivos de /cli são os reais (Vilacinha, R-308)
  await page.route(/fonts\.g/, r => r.abort());
  await page.route(/functions\/v1\/online-conta/, async r => { const b = JSON.parse(r.request().postData() || '{}'); page.chamadas.push(b); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(resp(b)) }); });
  if (sessao) await page.addInitScript(s => { try { localStorage.setItem('vilaca_conta_v1', s); } catch (e) {} }, sessao);
  await page.goto('http://conta.test/conta', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(600);
  return page;
}
module.exports = { casos: [
{ nome: 'R-415: Devolver no pedido entregue; sem botão de devolver fora do prazo', bug: 'o cliente não achava a devolução na conta', rodar: async ({ t, browser, ler }) => {
  const promo = [ { numero: 7, status: 'Entregue', itens: [{ nome: 'ANEL', quantidade: 1 }], token: 'a'.repeat(32), devolverAte: '2027-01-05T15:00:00.000Z' },
                  { numero: 8, status: 'Entregue', itens: [{ nome: 'BRINCO', quantidade: 1 }], token: 'b'.repeat(32), devolverAte: null } ];
  const p = await abrir(browser, ler, b => b.op === 'config' ? { ligada: true } : { ligada: true, ok: true, conta: { nome: 'ANA' }, pedidos: [], servicos: [], promo }, 's'.repeat(32));
  const texto = await p.evaluate(() => document.body.innerText);
  t.igual(await p.locator('button', { hasText: /^Devolver$/ }).count(), 1, 'um botão Devolver: ' + texto);
  t.ok(/devolver até 05\/01\/2027/.test(texto) && await p.locator('button', { hasText: 'Ver pedido' }).count() === 1, 'data limite e Ver pedido');
  const dv = ler('online-conta.ts');
  t.ok(/env\.tipo !== "correios" \|\| p\.devolucao \|\| p\.status !== "entregue"/.test(dv) && /if \(\(em && okEmail\.has\(em\)\) \|\| \(tl && okTel\.has\(tl\)\)\) promo\.push\(\{[^\n]*token: p\.token/.test(dv), 'token só em pedido com contato provado');
  t.igual(p.errosJs.join(), '', 'sem erro de JavaScript');
  await p.context().close();
} },
] };
