/* R-268 (12/12, Felipe): Vilaça On Line bloco 3 — loja unificada /loja, desligada por chave. */
const MOCK = { ligada: true, destaque: { tipo: 'promocao', nome: 'Brinco Ponto de Luz', preco: 399, precoDe: 520, restam: 75, fim: new Date(Date.now() + 5 * 3600e3).toISOString(), slug: 'brinco-ponto', foto: null },
  categorias: [{ slug: 'aneis', nome: 'Anéis' }, { slug: 'brincos', nome: 'Brincos' }], total: 3,
  produtos: [
    { id: '1', slug: 'anel-solitario', nome: 'Anel Solitário Ouro 18k', preco: 1290, precoDe: null, selo: 'pronta', seloTexto: 'Pronta entrega', sub: '', disponivel: true, parcela: { n: 12, valor: 129 }, foto: null, categoriaSlug: 'aneis' },
    { id: '2', slug: 'alianca-classica', nome: 'Aliança Clássica 4 mm', preco: 2480, precoDe: null, selo: 'producao', seloTexto: 'Feita para você', sub: 'a partir de 10 dias', disponivel: true, parcela: null, foto: null, categoriaSlug: 'aneis' },
    { id: '3', slug: 'x', nome: '<img src=x onerror=window.__xss=1>', preco: 399, precoDe: 520, selo: 'promocao', seloTexto: 'Promoção', sub: 'restam 75', disponivel: true, parcela: null, foto: null, categoriaSlug: 'brincos' },
  ] };
async function abrirLoja(browser, ler, url, resposta) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'pt-BR' });
  const page = await ctx.newPage(); page.pedidos = []; page.errosJs = []; page.on('pageerror', e => page.errosJs.push(e.message));
  const html = ler('loja.html').replace('<script src="/supabase-config.js"></script>', '<script>window.SUPABASE_URL="https://fake.supabase.co";window.SUPABASE_ANON_KEY="k";</script>');
  await page.route('http://loja.test/**', r => r.request().url().endsWith('.js') ? r.fulfill({ status: 200, contentType: 'application/javascript', body: ler('loja-sacola.js') }) : r.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await page.route(/fonts\.g/, r => r.abort());
  await page.route(/functions\/v1\/online-public/, async r => { const b = JSON.parse(r.request().postData() || '{}'); page.pedidos.push(b); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(resposta(b)) }); });
  await page.goto(url, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(600);
  return page;
}
module.exports = { casos: [
{ nome: 'R-268: com a chave desligada a /loja mostra só "em breve" e nenhuma peça', bug: 'loja aparecendo antes de o Felipe mandar', rodar: async ({ browser, t, ler }) => {
  const page = await abrirLoja(browser, ler, 'http://loja.test/loja', () => ({ ligada: false }));
  const txt = await page.locator('#app').textContent();   // textContent: innerText aplicaria o maiúsculas do CSS
  t.ok(/Loja em breve/.test(txt) && !/Pronta entrega|R\$/.test(txt), 'só a mensagem neutra');
  t.ok(page.errosJs.length === 0, 'sem erro de JS: ' + page.errosJs.join('|'));
  await page.context().close();
} },
{ nome: 'R-268: vitrine com faixa de destaque, selos, filtro e texto da peça sem HTML', bug: 'selo errado ou HTML do produto executado', rodar: async ({ browser, t, ler }) => {
  const page = await abrirLoja(browser, ler, 'http://loja.test/loja', () => MOCK);
  const txt = await page.locator('#app').textContent();   // textContent: innerText aplicaria o maiúsculas do CSS
  t.ok(/Promoção/.test(txt) && /Restam 75/.test(txt) && /R\$ 399,00/.test(txt), 'faixa de promoção com preço e restam');
  t.ok(/Pronta entrega/.test(txt) && /Feita para você/.test(txt) && /a partir de 10 dias/.test(txt) && /ou 12x de R\$ 129,00/.test(txt), 'selos e textos dos cartões');
  t.ok(await page.locator('.prod').count() === 3 && await page.locator('.chip').count() === 3, 'três cartões e chips Tudo/Anéis/Brincos');
  t.ok(!(await page.evaluate(() => window.__xss)), 'nome com HTML aparece como texto (não executa)');
  await page.locator('.liga').click(); await page.waitForTimeout(400);
  t.ok(page.pedidos.some(p => p.op === 'vitrine' && p.soPronta === true), 'chave "Só pronta entrega" pede só as prontas ao servidor');
  await page.locator('.chip', { hasText: 'Brincos' }).click(); await page.waitForTimeout(400);
  t.ok(page.pedidos.some(p => p.categoria === 'brincos'), 'filtro por categoria vai ao servidor');
  await page.context().close();
} },
{ nome: 'R-268: página da peça produção mostra o prazo e botão da sacola', bug: 'prazo da peça sob encomenda sem aparecer', rodar: async ({ browser, t, ler }) => {
  const peca = Object.assign({}, MOCK.produtos[1], { fotos: [], descricao: 'Aliança de ouro.\n\nFeita à mão.', numerosAro: ['16', '17'], prazoMinDias: 10, personalizavel: true });
  const page = await abrirLoja(browser, ler, 'http://loja.test/loja?p=alianca-classica', () => ({ ligada: true, peca, relacionados: [] }));
  const txt = await page.locator('#app').textContent();   // textContent: innerText aplicaria o maiúsculas do CSS
  t.ok(/Aliança Clássica 4 mm/.test(txt) && /Pronta a partir de 10 dias/.test(txt) && /Aros: 16, 17/.test(txt) && /Feita à mão/.test(txt), 'nome, prazo, aros e descrição');
  t.ok(await page.locator('button.bt', { hasText: 'Adicionar à sacola' }).count() === 1 && await page.locator('button.bt[disabled]').count() === 0, 'botão da sacola ligado pelo bloco 4 (R-269)');
  await page.context().close();
} },
{ nome: 'R-268: servidor público só lê, respeita a chave e deixa a Reforma de fora', bug: 'API pública gravando ou vazando custo', rodar: async ({ t, ler }) => {
  const a = ler('online-public.ts'), v = ler('vercel.json');
  t.ok(/payload\?\.ligada !== true\) return json\(\{ ligada: false \}\)/.test(a), 'ligada=false devolve só { ligada:false }');
  t.ok(!/\.(insert|update|upsert|delete)\(/.test(a), 'não grava nada');
  t.ok(/l !== LOJA_REFORMA/.test(a) && /reservas|estoque_reservas/.test(a), 'Reforma fora e estoque livre desconta reservas');
  t.ok(!/custo|fornecedor|fiscal|precoCusto/.test(a.replace(/\/\/.*$/gm, '')), 'nunca lê custo/fornecedor/fiscal');
  t.ok(/replace\(\/<\[\^>\]\+>\/g, ""\)/.test(a), 'descrição sai como texto puro');
  t.ok(v.indexOf('"/loja"') > 0 && v.indexOf('"/loja"') < v.indexOf('/:nome('), 'rota /loja vem antes da rota genérica do cartão da vendedora');
} },
] };
