/* R-312 (13/12, Felipe): card ADM "O.S. TERCEIRIZADA" — terceirizados, lotes, envio (foto + texto), pendência automática, receber. */
module.exports = { casos: [
 { nome: 'R-312: função — regras de envio, lote e recebimento', bug: 'via enviada sem foto/texto, lote despachado editável ou pendência travando a vendedora', rodar: async ({ t, ler }) => {
   const api = ler('terceirizada-api.ts');
   t.ok(/sessaoValida/.test(api) && api.indexOf('não autorizado') < api.indexOf('op === "loteAdd"'), 'tudo exige sessão');
   const add = api.slice(api.indexOf('if (op === "loteAdd")'), api.indexOf('if (op === "loteItemEditar"'));
   t.ok(/txt\.length < 3/.test(add) && /!fotos\.length/.test(add), 'texto e foto obrigatórios');
   t.ok(/lote\.status !== "aberto"/.test(add), 'lote despachado não aceita item');
   t.ok(/o\.status = "pendencia"/.test(add) && /notificarPara: \[\]/.test(add) && /origem: "terceirizada"/.test(add), 'via vira PENDÊNCIA com observação sem Ciente (não trava a vendedora)');
   t.ok(/PODE_ENVIAR/.test(add) && /já está com um terceirizado/.test(add), 'não duplica via em dois lotes');
   const ed = api.slice(api.indexOf('if (op === "loteItemEditar"'), api.indexOf('if (op === "loteDespachar")'));
   t.ok(/lote\.status !== "aberto"/.test(ed) && /status_antes/.test(ed), 'só edita/tira item com lote aberto; tirar devolve o status anterior');
   const rec = api.slice(api.indexOf('if (op === "receber")'));
   t.ok(/lote\.status === "aberto"/.test(rec) && /o\.status = "em_producao"/.test(rec) && /delete o\.terceirizado/.test(rec), 'receber só de lote despachado; volta para EM PRODUÇÃO e limpa a tag');
   t.ok(/podeValores = nivel === "diretoria" \|\| nivel === "oficina"/.test(api) && /podePagar = nivel === "diretoria"/.test(api), 'cadastro/valores: diretoria e oficina; pagar: só diretoria');
   t.ok(/if \(!podeValores\) delete x\.valor/.test(api), 'valor do terceirizado escondido de quem não pode ver');
   t.ok(/producao-api/.test(api) && /op_/i.test(api), 'ordem de produção também pode ir');
 } },
 { nome: 'R-312: SQL fechado e card no ADM para todos', bug: 'tabelas abertas ou card escondido', rodar: async ({ t, ler }) => {
   const sql = ler('sql/terceirizada.sql'), idx = ler('index.html');
   for (const tb of ['terceirizados', 'terc_lotes', 'terc_itens', 'terc_pagamentos', 'terc_links']) t.ok(new RegExp('alter table public\\.' + tb + ' enable row level security').test(sql), tb + ' com RLS');
   t.ok(/revoke all on public\.terceirizados[^;]*from anon, authenticated/.test(sql), 'sem acesso direto');
   t.ok(/terc:\s*\{ label:'O\.S\. Terceirizada'/.test(idx) && /if\(currentUser\) out\.push\('terc'\)/.test(idx) && /x==='terc'/.test(idx), 'card para todos, inclusive a Oficina');
   const oficina = ler('insumos.html'); t.ok(/tagTerc/.test(oficina) && /TERCEIRIZADO ·/.test(oficina), 'tag TERCEIRIZADO/RETORNO na Oficina');
 } },
 { nome: 'R-312: tela — enviar com foto e texto obrigatórios, lote aberto e despachar (navegador)', bug: 'tela deixa enviar sem foto ou sem perguntar do lote aberto', rodar: async ({ browser, t, ler }) => {
   const page = await browser.newPage(); const erros = []; page.on('pageerror', e => erros.push(String(e)));
   const html = ler('os-terceirizada.html').replace('<script src="supabase-config.js"></script>', '<script>window.SUPABASE_URL="https://fake.supabase.co";window.SUPABASE_ANON_KEY="k";</script>').replace(/<script src="(tema|leitor-codigo|maiusculas)\.js"><\/script>/g, '').replace('<link rel="stylesheet" href="tema.css">', '');
   await page.route('http://terc.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: html }));
   const lote = { id: 'lote_1', codigo: 'LT-0001', terceirizado_id: 't1', terceirizado: 'JOAO', status: 'aberto', criado_em: '2026-12-13T10:00:00Z', criado_por: 'ANA', itens: [] };
   const chamadas = [];
   await page.route(/functions\/v1\/terceirizada-api/, async r => {
     const b = JSON.parse(r.request().postData() || '{}'); chamadas.push(b.op);
     let out = { ok: true };
     if (b.op === 'init') out = { ok: true, nivel: 'diretoria', podeValores: true, podePagar: true, terceirizados: [{ id: 't1', nome: 'JOAO', ativo: true }] };
     if (b.op === 'lotes') out = { ok: true, lotes: [] };
     if (b.op === 'loteAberto') out = { ok: true, lote };
     if (b.op === 'buscarVia') out = { ok: true, via: { id: 'os1', codigo: 'MC12P', tipo: 'SERVIÇO', statusNome: 'EM PRODUÇÃO' }, com: null };
     if (b.op === 'loteAdd') { lote.itens.push({ id: 'i1', codigo: 'MC12P', texto: b.params.texto, retorno: b.params.retorno, fotos: b.params.fotos, status: 'enviado' }); out = { ok: true, lote }; }
     if (b.op === 'loteDespachar') { lote.status = 'despachado'; out = { ok: true, lote }; }
     await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
   });
   await page.goto('http://terc.test/os-terceirizada.html', { waitUntil: 'domcontentloaded' });
   await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { origin: location.origin, data: { type: 'auth', user: { senha: 'sess_x' } } })));
   await page.waitForTimeout(300);
   t.ok(await page.locator('#btnTerc').isVisible(), 'diretoria vê TERCEIRIZADOS');
   page.on('dialog', d => d.accept());
   await page.click('#btnEnviar'); await page.click('#btnSegue'); await page.waitForTimeout(300);
   t.ok(chamadas.includes('loteAberto') && !chamadas.includes('loteAbrir'), 'pergunta do lote aberto e continua nele');
   await page.fill('#inBusca', 'MC12P'); await page.press('#inBusca', 'Enter'); await page.waitForSelector('#fSalva');
   await page.click('#fSalva'); await page.waitForTimeout(200);
   t.ok(!chamadas.includes('loteAdd'), 'sem texto e sem foto não envia');
   await page.fill('#fTexto', 'trocar o fecho'); await page.click('#fSalva'); await page.waitForTimeout(200);
   t.ok(!chamadas.includes('loteAdd'), 'só com texto, sem foto, ainda não envia');
   await page.evaluate(() => { FOTOS.push({ driveUrl: 'data:image/jpeg;base64,AAAA', nome: 'x.jpg' }); desenharFotos(); });
   await page.check('#fRet'); await page.click('#fSalva'); await page.waitForTimeout(300);
   t.ok(chamadas.includes('loteAdd') && /MC12P/.test(await page.locator('#itensLote').innerText()) && /RETORNO/.test(await page.locator('#itensLote').innerText()), 'com foto e texto entra no lote, marcado RETORNO');
   await page.click('#btnDesp'); await page.waitForSelector('#dEtq'); await page.click('#dMaos'); await page.waitForTimeout(300);
   t.ok(chamadas.includes('loteDespachar') && (await page.locator('#btnDesp').count()) === 0 && (await page.locator('[data-ed]').count()) === 0, 'despachado trava: sem botão de despachar, editar ou tirar');
   t.ok(!erros.length, 'sem erro de JS: ' + erros.join(' | ')); await page.close();
 } } ] };
