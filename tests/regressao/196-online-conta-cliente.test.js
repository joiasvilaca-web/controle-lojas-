/* R-270 (12/12, Felipe): Vilaça On Line bloco 5 — conta da cliente por código (e-mail/WhatsApp), sem senha. */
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
{ nome: 'R-270: servidor — código só ao contato cadastrado, hash, limites, sessão em hash, atrás da chave', bug: 'código vazando para outro contato, guardado em claro ou sem limite', rodar: async ({ t, ler }) => {
  const a = ler('online-conta.ts');
  t.ok(/onlineLigado\(\)\)\) return json\(\{ ligada: false/.test(a), 'tudo atrás da chave ligada');
  t.ok(/enviarEmailCodigo\(conta\.email, codigo\)/.test(a) && /enviarWhatsCodigo\(conta\.telefone, codigo, wm\)/.test(a), 'envia para o e-mail/celular DA CONTA (não o digitado)');
  t.ok(/Se existir uma conta com esse contato/.test(a) && !/Conta não encontrada|não existe conta/i.test(a), 'resposta igual exista a conta ou não (sem enumerar)');
  t.ok(/sha256\(\(await pepper\(\)\)/.test(a) && !/codigo_hash: codigo\b/.test(a), 'código guardado só como hash com segredo');
  t.ok(/porContato \|\| 0\) >= 3 \|\| \(porIp \|\| 0\) >= 10/.test(a) && /MAX_TENTATIVAS = 5/.test(a) && /VALE_CODIGO_MIN = 10/.test(a), 'limites: 3 por contato/15 min, 10 por IP/h, 5 tentativas, 10 min');
  t.ok(/\.eq\("usado", false\)\.select\("id"\)/.test(a), 'uso único (gasta o código antes de abrir a sessão)');
  t.ok(/update\(\{ tentativas: t0 \+ 1 \}\)\.eq\("id", row\.id\)\.eq\("tentativas", t0\)/.test(a) && !/update\(\{ tentativas: t, usado/.test(a), 'tentativa contada ANTES de conferir, de forma atômica, e um palpite errado nunca reabre o código já usado');
  t.ok(/token_hash: await sha256\(token\)/.test(a) && /MAX_SESSOES = 5/.test(a) && !/sessao: conta/.test(a), 'sessão só como hash, até 5 aparelhos');
  t.ok(/String\(status \|\| ""\)\.toUpperCase\(\) === "APPROVED"|toUpperCase\(\) === "APPROVED"/.test(a), 'WhatsApp só com o modelo aprovado');
  t.ok(!/console\.(log|error)\([^)]*codigo\b[^)]*\)/.test(a.replace(/"envio do código"/g, '')), 'nunca registra o código no log');
  t.ok(!/service_role['"]\s*:|sk_live/.test(a), 'sem segredo no código');
  const c = ler('online-checkout.ts'); t.ok(/"ct_" \+ cli\.cpf/.test(c) && /conta_id: contaId/.test(c), 'a compra cria a conta (CPF) e liga os pedidos');
  t.ok(/"source": "\/conta", "destination": "\/conta\.html"/.test(ler('vercel.json')) && ler('vercel.json').indexOf('"/conta"') < ler('vercel.json').indexOf('/:nome('), 'rota /conta vem antes do cartão da vendedora');
  const ag = ler('AGENTS.md'); t.ok(/\(8\) Código de entrada da conta da cliente/.test(ag) && /Todo o resto só sai com AÇÃO HUMANA/.test(ag), 'item 8 registrado na regra fixa do disparo');
} },
{ nome: 'R-270: /conta desligada mostra só "em breve"', bug: 'conta aparecendo antes de o Felipe mandar', rodar: async ({ browser, t, ler }) => {
  const page = await abrir(browser, ler, () => ({ ligada: false, error: 'x' }));
  const txt = await page.locator('#app').textContent();
  t.ok(/Conta em breve/.test(txt) && !/Enviar código|Pedido #/.test(txt), 'só a mensagem neutra');
  t.ok(page.errosJs.length === 0, 'sem erro de JS: ' + page.errosJs.join('|'));
  await page.context().close();
} },
{ nome: 'R-270: entrada por código e painel com pedidos, rastreio e serviço', bug: 'cliente sem acesso aos pedidos ou HTML do servidor executado', rodar: async ({ browser, t, ler }) => {
  const resp = b => {
    if (b.op === 'config') return { ok: true, whatsapp: true };
    if (b.op === 'codigo') return { ok: true, texto: 'Se existir uma conta com esse contato, enviamos um código.' };
    if (b.op === 'entrar') return b.codigo === '123456' ? { ok: true, sessao: 'a'.repeat(64) } : { error: 'Código inválido ou vencido.' };
    if (b.op === 'eu') return { ok: true, conta: { nome: 'Maria Souza', email: 'm@x.com', telefone: '32999998888' },
      pedidos: [{ token: 'tk1', numero: 7, status: 'enviado', pago: true, aberto: false, total: 1532.5, itens: [{ nome: '<img src=x onerror=window.__xss=1>', quantidade: 1, entrega: 'estoque' }], rastreio: 'AA123BR', codigoRetirada: null, producao: false },
                 { token: 'tk2', numero: 8, status: 'aguardando_pagamento', pago: false, aberto: true, total: 300, itens: [{ nome: 'Brinco', quantidade: 2, entrega: 'producao' }], rastreio: null, codigoRetirada: null, producao: true }],
      servicos: [{ numero: 31, status: 'Orçamento enviado', link: '/reforma.html?t=abc' }, { numero: 32, status: 'x', link: 'javascript:alert(1)' }] };
    return { ok: true };
  };
  const page = await abrir(browser, ler, resp);
  t.ok(await page.locator('#can option[value="whatsapp"]').count() === 1, 'oferece WhatsApp quando o modelo está aprovado');
  await page.fill('#ctt', 'm@x.com'); await page.click('#b1'); await page.waitForTimeout(400);
  t.ok(/enviamos um código/.test(await page.locator('#app').textContent()), 'resposta neutra depois de pedir o código');
  await page.fill('#cod', '000000'); await page.click('#b2'); await page.waitForTimeout(400);
  t.ok(/inválido ou vencido/.test(await page.locator('#app').textContent()), 'código errado mostra erro');
  await page.fill('#cod', '123456'); await page.click('#b2'); await page.waitForTimeout(800);
  const txt = await page.locator('#app').textContent();
  t.ok(/Olá, Maria/.test(txt) && /Pedido #7/.test(txt) && /AA123BR/.test(txt) && /Enviado/.test(txt), 'painel com pedido enviado e rastreio');
  t.ok(/Pedido #8/.test(txt) && /Pagar agora/.test(txt) && /feita para você/.test(txt), 'pedido em aberto com "Pagar agora" e peça de produção');
  t.ok(/Serviço #31/.test(txt) && await page.locator('a[href="/reforma.html?t=abc"]').count() === 1 && await page.locator('a[href^="javascript"]').count() === 0, 'serviço com link só para a Reforma (nunca javascript:)');
  t.ok(await page.evaluate(() => !window.__xss) && await page.locator('#app img[src="x"]').count() === 0, 'nome de peça nunca vira HTML');
  t.ok(await page.evaluate(() => localStorage.getItem('vilaca_conta_v1') === 'a'.repeat(64)), 'sessão guardada no aparelho');
  await page.click('text=Sair'); await page.waitForTimeout(500);
  t.ok(await page.evaluate(() => !localStorage.getItem('vilaca_conta_v1')) && page.chamadas.some(c => c.op === 'sair'), 'sair apaga a sessão aqui e no servidor');
  t.ok(page.errosJs.length === 0, 'sem erro de JS: ' + page.errosJs.join('|'));
  await page.context().close();
} },
{ nome: 'R-270: sessão vencida volta para a entrada', bug: 'cliente preso numa tela vazia com sessão antiga', rodar: async ({ browser, t, ler }) => {
  const page = await abrir(browser, ler, b => b.op === 'eu' ? { error: 'sessao', sessaoExpirada: true } : { ok: true, whatsapp: false }, 'b'.repeat(64));
  t.ok(/Entrar na sua conta/.test(await page.locator('#app').textContent()) && await page.locator('#can').count() === 0, 'volta para a entrada (sem WhatsApp quando não aprovado)');
  t.ok(await page.evaluate(() => !localStorage.getItem('vilaca_conta_v1')), 'sessão vencida é apagada');
  await page.context().close();
} },
] };
