/* R-311 (13/12, Felipe): link da via para fábrica terceirizada — detalhes e fotos, sem valores e sem dados do cliente. */
module.exports = { casos: [
 { nome: 'R-311: função pública só com token e sem dado sensível', bug: 'via exposta com valores ou dados do cliente', rodar: async ({ t, ler }) => {
   const api = ler('insumos-api.ts');
   const a = api.indexOf('async function viaPublica'), b = api.indexOf('/* ---------- PESO DAS PEÇAS');
   const pub = api.slice(a, b);
   t.ok(a > 0 && b > a, 'viaPublica existe');
   t.ok(/\^\[a-f0-9\]\{40\}\$/.test(pub) && /revogado/.test(pub) && /expira_em/.test(pub), 'exige token válido, não revogado e dentro do prazo');
   t.ok(!/o\.cliente|o\.telefone|cpf|o\.vendedora|valor|pagament|total|preco|desconto|sinal/i.test(pub.replace(/\/\/[^\n]*/g, '')), 'não lê valores, pagamento, cliente, telefone, CPF nem vendedora');
   t.ok(/slice\(-200\)/.test(pub) && /fotosDe\(x\.fotos\)/.test(pub) && /x\.nome/.test(pub) && !/slice\(-20\)/.test(pub), 'todas as observações, inclusive internas, com autor e fotos (13/12)');
   t.ok(/fotosDe\(o\.fotos\)/.test(pub) && /diaAntes\(o\.data/.test(pub), 'manda fotos e a entrega 1 dia antes');
   t.ok(api.indexOf('b.op === "viaPublica"') < api.indexOf('if (!user) return json({ error: "não autorizado" }'), 'é o único ponto antes da sessão');
   const lk = api.slice(api.indexOf('if (op === "viaLink"'), api.indexOf('if (op === "via") {'));
   t.ok(/precisa\("vias"\)/.test(lk) && /getRandomValues\(new Uint8Array\(20\)\)/.test(lk) && /30 \* 86400e3/.test(lk), 'criar link exige acesso às vias; token aleatório; 30 dias');
 } },
 { nome: 'R-311: botão na via e página pública', bug: 'sem como mandar a via para fábrica de fora', rodar: async ({ t, ler }) => {
   const tela = ler('insumos.html'), pg = ler('via-fabrica.html'), sql = ler('sql/via-links.sql');
   t.ok(/Compartilhar com fábrica terceirizada/.test(tela) && /viaLinkRevogar/.test(tela) && /via-fabrica\.html\?t=/.test(tela), 'botão, link e desativar');
   t.ok(/op:'viaPublica'/.test(pg) && /noindex/.test(pg) && /Não contém valores/.test(pg) && !/R\$/.test(pg), 'página pública sem valores e fora dos buscadores');
   t.ok(/enable row level security/.test(sql) && /revoke all on public\.via_links from anon, authenticated/.test(sql), 'tabela fechada (só servidor)');
 } },
 { nome: 'R-311: página desenha o cartão com fotos (navegador)', bug: 'cartão sem fotos ou com HTML do servidor executado', rodar: async ({ browser, t, ler }) => {
   const page = await browser.newPage(); const erros = []; page.on('pageerror', e => erros.push(String(e)));
   const html = ler('via-fabrica.html').replace('<script src="/supabase-config.js"></script>', '<script>window.SUPABASE_URL="https://fake.supabase.co";window.SUPABASE_ANON_KEY="k";</script>');
   await page.route('http://via.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: html }));
   await page.route(/functions\/v1\/insumos-api/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, via: { codigoVia: 'MC12P', tipo: 'FABRICAÇÃO', entregaAte: '2026-12-20', status: 'enviado_fabrica', cravacao: true, descricao: 'Anel <img src=x onerror=window.__xss=1>', itens: [{ descricao: 'ANEL OURO', qtd: 1, fotos: ['https://fotos.test/a.jpg'] }], fotos: ['https://fotos.test/b.jpg'], observacoes: [] } }) }));
   await page.route(/fotos\.test/, r => r.abort());
   await page.goto('http://via.test/via-fabrica.html?t=' + 'a'.repeat(40), { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(500);
   const txt = await page.evaluate(() => document.body.innerText);
   t.ok(/MC12P/.test(txt) && /20\/12\/2026/.test(txt) && /CRAVAÇÃO/.test(txt), 'código, entrega e cravação');
   t.ok(await page.locator('.fotos img').count() === 2, 'fotos do item e da via');
   t.ok(!(await page.evaluate(() => window.__xss)) && !erros.length, 'texto do servidor não vira HTML; sem erro de JS'); await page.close();
 } } ] };
