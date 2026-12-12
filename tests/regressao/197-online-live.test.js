/* R-271 (12/12, Felipe): Vilaça On Line bloco 6 — Live: vídeo + compra + fila de 5 min; aviso da vez só na tela. */
async function abrir(browser, ler, resp, init) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'pt-BR' });
  const page = await ctx.newPage(); page.chamadas = []; page.errosJs = []; page.on('pageerror', e => page.errosJs.push(e.message));
  const html = ler('live.html').replace('<script src="/supabase-config.js"></script>', '<script>window.SUPABASE_URL="https://fake.supabase.co";window.SUPABASE_ANON_KEY="k";</script>');
  await page.route('http://live.test/**', r => r.request().url().endsWith('.js') ? r.fulfill({ status: 200, contentType: 'application/javascript', body: ler('loja-sacola.js') }) : r.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await page.route(/fonts\.g|traycheckout|viacep|youtube/, r => r.abort());
  await page.route(/functions\/v1\/online-checkout/, async r => { const b = JSON.parse(r.request().postData() || '{}'); page.chamadas.push(b); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(resp(b)) }); });
  if (init) await page.addInitScript(init);
  await page.goto('http://live.test/live', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(700);
  return page;
}
const LIVE = { ok: true, live: { id: 'live_1', titulo: 'Live de alianças', plataforma: 'youtube', youtubeId: 'abcDEF12345', url: 'https://youtu.be/abcDEF12345' },
  itens: [ { id: 'ci1', produtoId: 'p1', codigo: '1', nome: 'Aliança ouro', preco: 900, precoCheio: 1200, restam: 2, foto: null, pagando: 0, fila: 0 },
           { id: 'ci2', produtoId: 'p2', codigo: '2', nome: '<img src=x onerror=window.__xss=1>', preco: 500, precoCheio: null, restam: 0, foto: null, pagando: 1, fila: 2 },
           { id: 'ci3', produtoId: 'p3', codigo: '3', nome: 'Brinco', preco: 300, precoCheio: null, restam: 0, foto: null, pagando: 0, fila: 0 } ] };
module.exports = { casos: [
{ nome: 'R-271: servidor — atrás da chave, fila justa, sem mensagem à cliente, peça rápida fora da vitrine', bug: 'live vendendo desligada, furar a fila, mandar mensagem ou peça de live aparecendo na loja', rodar: async ({ t, ler }) => {
  const c = ler('online-checkout.ts'), a = ler('online-api.ts'), sql = ler('docs/vilaca-online-bloco6.sql');
  t.ok(/op === "live"\) return json\(await opLive/.test(c) && c.indexOf('onlineLigado()))') < c.indexOf('op === "live"') && c.indexOf('onlineLigado()))') < c.indexOf('op === "fila"'), 'live e fila ficam atrás da chave ligada');
  t.ok(/if \(op === "reservar"\) return json\(await opReservar\(b\)\)/.test(c) && !/b\._daFila|b\.daFila/.test(c), 'o navegador nunca consegue pedir "vez da fila" (só o servidor chama com daFila)');
  t.ok(/!daFila && emFila\.has\(x\.id\)/.test(c) && /ciFila = ci \|\| daFila \? null/.test(c), 'quem já espera não é ultrapassado: comprador novo entra na fila mesmo com peça livre');
  t.ok(/Na fila da live o pagamento é só por Pix/.test(c) && /precisa ser comprada sozinha/.test(c) && /Na fila da live é 1 peça por vez/.test(c), 'fila: só Pix, peça sozinha, 1 por vez');
  t.ok(/live_pegar_proximo/.test(c) && /v_ci\.quantidade - v_ci\.vendidos - v_proc < 1/.test(sql) && /for update skip locked/.test(sql) && /revoke execute on function public\.live_pegar_proximo/.test(sql), 'próximo da fila só com peça livre, com trava de linha e função fechada ao público');
  t.ok(/and quantidade > v_q/.test(sql) && /set status = 'liberada'[^;]*where id = v_ci\.reserva_id/.test(sql) && /set status = 'ativa', quantidade = v_q/.test(sql), 'correção do bloco 4: vender a ÚLTIMA peça da campanha fecha a reserva (a tabela não aceita quantidade 0)');
  const trecho = c.slice(c.indexOf('// ---------- R-271 live: fila'), c.indexOf('async function pedidoPorToken'));
  t.ok(trecho.length > 2000 && !/whatsapp|gmail|send-email|disparo|fetch\(/i.test(trecho), 'a fila nunca envia mensagem nem chama serviço de fora (aviso só na tela)');
  t.ok(/body: \{\}/.test(trecho) && /fecharFila/.test(trecho), 'dados do pedido saem da fila quando ela termina para a pessoa');
  t.ok(/site: \{ publicado: false, nome \}/.test(a) && /live: true, temporario: true/.test(a), 'peça rápida nasce fora da vitrine e marcada live');
  t.ok(/if \(!ch\.painel\) return json\(\{ error: "Vilaça On Line está desligado" \}, 403\)/.test(a) && a.indexOf('ch.painel') < a.lastIndexOf('op === "lives_listar"'), 'painel da live atrás da chave painel');
  t.ok(/\^\[A-Za-z0-9_-\]\{6,20\}\$/.test(c) && /startsWith\("https:\/\/"\)/.test(c), 'link do vídeo validado (só id do YouTube e https)');
  t.ok(/encerrarCampanha\(lv\.campanha_id/.test(a) && /Só há \$\{Math\.max\(0, livre\)\} livre/.test(a), 'encerrar devolve a sobra; entrar ao vivo não vende mais do que há na loja');
  t.ok(/"source": "\/live", "destination": "\/live\.html"/.test(ler('vercel.json')), 'rota /live');
  const ag = ler('AGENTS.md'); t.ok(/Todo o resto só sai com AÇÃO HUMANA/.test(ag), 'regra fixa do disparo intacta (live não cria mensagem nova)');
} },
{ nome: 'R-271: /live mostra o vídeo, as peças, "pagando", fila e esgotada; nada vira HTML', bug: 'vídeo recarregando, peça esgotada comprável ou nome executando script', rodar: async ({ browser, t, ler }) => {
  const page = await abrir(browser, ler, b => b.op === 'live' ? LIVE : { ok: true });
  t.ok(await page.locator('.video iframe[src^="https://www.youtube-nocookie.com/embed/abcDEF12345"]').count() === 1, 'vídeo do YouTube embutido');
  const txt = await page.locator('#app').textContent();
  t.ok(/Ao vivo/.test(txt) && /Peça 1/.test(txt) && /Restam 2/.test(txt) && /R\$\s*900,00/.test(txt), 'peça com código, quantidade e preço');
  t.ok(/1 pessoa pagando/.test(txt) && /2 pessoas na fila/.test(txt), 'mostra quem está pagando e a fila');
  t.ok(await page.locator('.pc button', { hasText: 'Comprar' }).count() === 1 && await page.locator('.pc button', { hasText: 'Entrar na fila' }).count() === 1, 'livre = Comprar; ocupada = Entrar na fila');
  t.ok(await page.locator('.pc button:disabled', { hasText: 'Esgotada' }).count() === 1, 'esgotada de vez fica desligada');
  t.ok(await page.evaluate(() => !window.__xss) && await page.locator('#app img[src="x"]').count() === 0, 'nome de peça nunca vira HTML');
  await page.evaluate(() => { window.__marca = document.querySelector('.video iframe'); });
  await page.waitForTimeout(5600);
  t.ok(await page.evaluate(() => window.__marca === document.querySelector('.video iframe')), 'a lista atualiza sozinha SEM recarregar o vídeo');
  t.ok(page.errosJs.length === 0, 'sem erro de JS: ' + page.errosJs.join('|'));
  await page.context().close();
} },
{ nome: 'R-271: live no Instagram vira botão; sem live e desligada mostram mensagem', bug: 'iframe de rede que não permite, link perigoso ou loja aparecendo antes da hora', rodar: async ({ browser, t, ler }) => {
  let page = await abrir(browser, ler, b => ({ ok: true, live: { id: 'l2', titulo: 'Live IG', plataforma: 'instagram', youtubeId: null, url: 'https://instagram.com/vilacajoias/live' }, itens: [] }));
  t.ok(await page.locator('iframe').count() === 0 && await page.locator('a[href="https://instagram.com/vilacajoias/live"][target="_blank"]').count() === 1, 'Instagram: só botão "Assistir agora"');
  await page.context().close();
  page = await abrir(browser, ler, b => ({ ok: true, live: { id: 'l3', titulo: 'x', plataforma: 'instagram', youtubeId: null, url: 'javascript:alert(1)' }, itens: [] }));
  t.ok(await page.locator('a[href^="javascript"]').count() === 0, 'link que não é https não aparece');
  await page.context().close();
  page = await abrir(browser, ler, b => ({ ok: true, live: null }));
  t.ok(/Nenhuma live agora/.test(await page.locator('#app').textContent()), 'sem live no ar');
  await page.context().close();
  page = await abrir(browser, ler, b => ({ ligada: false, error: 'x' }));
  t.ok(/Em breve/.test(await page.locator('#app').textContent()) && await page.locator('.pc').count() === 0, 'desligada: só "em breve"');
  await page.context().close();
} },
{ nome: 'R-271: fila — espera, chega a vez (Pix na tela, só Pix), sair da fila e vez perdida', bug: 'cartão na fila, cobrança repetida, ou pessoa sem saber que chegou a vez', rodar: async ({ browser, t, ler }) => {
  let fase = 0;
  const resp = b => {
    if (b.op === 'fila') return fase === 0 ? { ok: true, status: 'aguardando', posicao: 2 } : { ok: true, status: 'na_vez', tokens: ['tkA'], vezAte: new Date(Date.now() + 300000).toISOString() };
    if (b.op === 'status') return { ok: true, pedidos: [{ token: 'tkA', numero: 9, lojaNome: 'Vilaça Ecommerce', status: 'aguardando_pagamento', pago: false, total: 500, expiraEm: new Date(Date.now() + 300000).toISOString(), pix: b.pagou ? null : (fase === 2 ? { copiaCola: '000201PIXCOPIA', qrImagem: null } : null), itens: [] }] };
    if (b.op === 'pagar') { fase = 2; return { ok: true, resultados: [{ token: 'tkA', ok: true }] }; }
    if (b.op === 'filaSair') return { ok: true };
    return { ok: true, live: null };
  };
  const page = await abrir(browser, ler, resp, () => { try { localStorage.setItem('vilaca_fila_v1', JSON.stringify({ token: 'ftok', em: Date.now() })); } catch (e) {} });
  let txt = await page.locator('#app').textContent();
  t.ok(/Você está na fila/.test(txt) && /2ª/.test(txt) && /5 minutos/.test(txt), 'espera mostra a posição e explica os 5 minutos');
  fase = 1; await page.waitForTimeout(4600);
  t.ok(page.chamadas.some(c => c.op === 'pagar' && c.metodo === 'pix' && (c.tokens || [])[0] === 'tkA'), 'na vez o Pix é gerado sozinho e SÓ Pix');
  await page.waitForTimeout(1500);
  txt = await page.locator('#app').textContent();
  t.ok(/Pedido #9/.test(txt) && /000201PIXCOPIA/.test(txt), 'o Pix aparece na tela');
  t.ok(page.chamadas.filter(c => c.op === 'pagar').length === 1, 'cobrança gerada uma vez só');
  t.ok(await page.evaluate(() => !localStorage.getItem('vilaca_fila_v1')), 'a fila é limpa do aparelho');
  t.ok(page.errosJs.length === 0, 'sem erro de JS: ' + page.errosJs.join('|'));
  await page.context().close();
  // sair da fila
  const p2 = await abrir(browser, ler, b => b.op === 'fila' ? { ok: true, status: 'aguardando', posicao: 3 } : { ok: true, live: null }, () => { try { localStorage.setItem('vilaca_fila_v1', JSON.stringify({ token: 'f2', em: Date.now() })); } catch (e) {} });
  await p2.click('text=Sair da fila'); await p2.waitForTimeout(500);
  t.ok(p2.chamadas.some(c => c.op === 'filaSair' && c.token === 'f2'), 'sair da fila avisa o servidor');
  await p2.context().close();
  // vez perdida
  const p3 = await abrir(browser, ler, b => b.op === 'fila' ? { ok: true, status: 'perdeu', erro: 'O seu tempo para pagar acabou e a peça passou para a próxima pessoa.' } : { ok: true, live: null }, () => { try { localStorage.setItem('vilaca_fila_v1', JSON.stringify({ token: 'f3', em: Date.now() })); } catch (e) {} });
  t.ok(/passou para a próxima pessoa/.test(await p3.locator('#app').textContent()), 'vez perdida explica o motivo');
  await p3.context().close();
} },
{ nome: 'R-271: painel — aba Lives, peça rápida com foto e liberar peça', bug: 'aba Lives aparecendo desligada ou peça criada sem poder liberar', rodar: async ({ t, ler }) => {
  const s = ler('site.html');
  t.ok(/ONLINE\.painel \? \[\{ id:'lives', label:'Lives' \}(, \{ id:'pedon', label:'Pedidos on line' \})?\] : \[\]/.test(s), 'aba Lives só aparece com a chave painel ligada');
  t.ok(/apiOnline\('live_liberar'/.test(s) && /apiOnline\('live_item'/.test(s) && /apiOnline\('live_status'/.test(s) && /capture="environment"/.test(s), 'painel libera, cria peça rápida (câmera) e liga/encerra a live');
  t.ok(/pararLives\(\)/.test(s) && /livesTimer = setTimeout\(renderLives, 8000\)/.test(s), 'fila e "pagando" atualizam sozinhos só enquanto a aba está aberta');
  t.ok(!/innerHTML = [^;]*\$\{l\.titulo\}/.test(s), 'título da live sempre escapado');
} },
] };
