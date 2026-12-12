/* R-269 (12/12, Felipe): Vilaça On Line bloco 4 — sacola e pagamento com várias peças; cada loja cobra a sua; retirada só no Pix. */
const SAC = { ok: true, erros: [], problemas: [], parcelasMax: 12, subtotal: 1500, misto: false,
  grupos: [{ chave: 'loja_ec', lojaId: 'loja_ec', lojaNome: 'Vilaça Ecommerce', subtotal: 1500, subtotalCartao: 1800, producao: false, retiradaOk: false,
    linhas: [{ produtoId: 'p1', nome: 'Anel Solitário', foto: null, preco: 1500, precoCheio: 0, quantidade: 1, entrega: 'estoque', prazoMinDias: null }] }] };
async function abrir(browser, ler, url, resp) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'pt-BR' });
  const page = await ctx.newPage(); page.chamadas = []; page.errosJs = []; page.on('pageerror', e => page.errosJs.push(e.message));
  const html = ler('loja.html').replace('<script src="/supabase-config.js"></script>', '<script>window.SUPABASE_URL="https://fake.supabase.co";window.SUPABASE_ANON_KEY="k";</script>');
  await page.route('http://loja.test/**', r => r.request().url().endsWith('.js') ? r.fulfill({ status: 200, contentType: 'application/javascript', body: ler('loja-sacola.js') }) : r.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await page.route(/fonts\.g|traycheckout|viacep/, r => r.abort());
  await page.route(/functions\/v1\/online-checkout/, async r => { const b = JSON.parse(r.request().postData() || '{}'); page.chamadas.push(b); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(resp(b)) }); });
  await page.addInitScript(() => { try { if (!localStorage.getItem('vilaca_sacola_v1')) localStorage.setItem('vilaca_sacola_v1', JSON.stringify([{ id: 'p1', qtd: 1 }])); } catch (e) {} });
  await page.goto(url, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(700);
  return page;
}
module.exports = { casos: [
{ nome: 'R-269: servidor — tudo atrás da chave, só Yapay, preço/frete do servidor, um pedido por loja, nada de aviso ao cliente', bug: 'sacola vendendo com a loja desligada, preço vindo do navegador ou mensagem automática à cliente', rodar: async ({ t, ler }) => {
  const a = ler('online-checkout.ts');
  t.ok(/onlineLigado\(\)\)\) return json\(\{ ligada: false/.test(a) && a.indexOf('onlineLigado()))') < a.indexOf('op === "sacola"'), 'chave ligada vem antes de sacola/frete/reservar/pagar');
  t.ok(/if \(op === "status"\) return json\(await opStatus/.test(a) && a.indexOf('op === "status"') < a.indexOf('onlineLigado()))'), 'status e aviso da adquirente funcionam mesmo desligada (cobrança já feita não se perde)');
  t.ok(/gateway !== "yapay" \|\| !lojaCfg\.yapayTestadoEm/.test(a) && /g.gateway === "yapay" && l.yapayTestadoEm|l\.gateway === "yapay" && l\.yapayTestadoEm/.test(a), 'só vende loja com Yapay configurada e testada');
  t.ok(/order_number: "online_" \+ p\.numero \+ "_" \+ Date\.now\(\)\.toString\(36\)/.test(a), 'R-254: número de pedido novo a cada tentativa');
  t.ok(/cobrandoEm/.test(a) && /90e3/.test(a) && /em análise pela operadora/.test(a) && /Não conseguimos confirmar o pagamento anterior/.test(a), 'R-256/R-260: trava de 90 s, cartão em análise não cobra de novo, confere antes de cobrar');
  t.ok(/Retirada na loja é só com Pix/.test(a) && /Cartão é só com entrega pelos Correios/.test(a), 'retirada só no Pix (reservar e pagar)');
  t.ok(/cotarFrete\(pc, origem, end\.cep, g\.subtotal\)/.test(a) && /\.find\(\(x\) => String\(x\.codigo\) === String\(en\.codigo\)\)/.test(a), 'frete cotado no servidor (o navegador só escolhe o serviço)');
  t.ok(!/b\.preco|b\.frete|b\.total|\.preco\s*=\s*num\(i\./.test(a), 'nunca lê preço/frete/total do navegador');
  t.ok(/agrupar\(linhas/.test(a) && /online_reservar/.test(a), 'um pedido por loja, reserva tudo-ou-nada pelo banco');
  t.ok(!/enviarEmail|gmail|evolution|enviar-via|notificarCompra|wa\.me|\/messages/i.test(a.replace(/function b64u8[\s\S]*?\nconst esc2 = [^\n]*\n/, '')) && /ab\.ligado !== true\) return 0/.test(a), 'não manda mensagem à cliente (WhatsApp/e-mail) — regra fixa do disparo');
  t.ok(!/sk_|service_role['"]\s*:|yapay_token_[a-z]+['"]\s*,\s*['"][A-Za-z0-9]{10}/.test(a), 'sem segredo no código');
} },
{ nome: 'R-269: SQL — reserva tudo-ou-nada, campanha desconta da reserva dela e devolve ao soltar', bug: 'venda de peça já reservada ou sobra de campanha perdida', rodar: async ({ t, ler }) => {
  const q = ler('docs/vilaca-online-bloco4.sql');
  t.ok(/'campanha','online'/.test(q), "reserva aceita a origem 'online'");
  t.ok(/raise exception 'ERRO:A peça/.test(q) && /raise exception 'ERRO:Restam só/.test(q) && /raise exception 'ERRO:O limite é de/.test(q), 'falta de peça/limite por CPF desfaz tudo (exception = rollback)');
  t.ok(/for update/.test(q) && /produtos_estoque where id = it->>'produtoId' for update/.test(q), 'trava a linha do estoque ao reservar (nunca vende duas vezes a mesma peça)');
  t.ok(/update estoque_reservas set quantidade = quantidade - v_q[^;]*and quantidade > v_q/.test(q) && /set status = 'liberada'[^;]*where id = v_ci\.reserva_id and status = 'ativa'/.test(q) && /quantidade = quantidade \+ v_q/.test(q) && /set status = 'ativa', quantidade = v_q[^;]*status = 'liberada'/.test(q), 'a campanha empresta a peça ao pedido (a última peça fecha a reserva em vez de ficar com 0) e recebe de volta ao expirar');
} },
{ nome: 'R-269: sacola no navegador — peça, dados, entrega, Pix gerado e código para copiar', bug: 'sacola sem total, sem frete ou sem Pix', rodar: async ({ browser, t, ler }) => {
  const resp = b => {
    if (b.op === 'sacola') return SAC;
    if (b.op === 'frete') return { ok: true, grupos: [{ chave: 'loja_ec', lojaId: 'loja_ec', lojaNome: 'Vilaça Ecommerce', servicos: [{ servico: 'SEDEX', codigo: '03220', valor: 32.5, prazoDias: 3 }] }] };
    if (b.op === 'reservar') return { ok: true, grupo: 'g', expiraEm: new Date(Date.now() + 900e3).toISOString(), pedidos: [{ token: 'tk1', numero: 7, lojaId: 'loja_ec', lojaNome: 'Vilaça Ecommerce', total: 1532.5, totalCartao: 1832.5, frete: 32.5, retirada: false, producao: false }], total: 1532.5, totalCartao: 1832.5 };
    if (b.op === 'pagar') return { ok: true, resultados: [{ token: 'tk1', numero: 7, ok: true, pago: false, pix: { copiaCola: '000201PIXCOPIAECOLA', qrImagem: '' } }] };
    if (b.op === 'status') return { ok: true, pedidos: [{ token: 'tk1', numero: 7, lojaNome: 'Vilaça Ecommerce', status: 'aguardando_pagamento', pago: false, total: 1532.5, expiraEm: new Date(Date.now() + 800e3).toISOString(), pix: { copiaCola: '000201PIXCOPIAECOLA', qrImagem: '' }, recusado: false, emAnalise: false, itens: [], envio: {} }] };
    return {};
  };
  const page = await abrir(browser, ler, 'http://loja.test/loja?sacola=1', resp);
  let txt = await page.locator('#app').textContent();
  t.ok(/Anel Solitário/.test(txt) && /R\$\s*1\.500,00/.test(txt) && /Enviado por Vilaça Ecommerce/.test(txt), 'mostra a peça e a loja que cobra');
  await page.fill('#cNomeC', 'Maria Souza'); await page.fill('#cCpf', '11144477735'); await page.fill('#cMail', 'm@x.com'); await page.fill('#cTel', '32999998888');
  await page.fill('#eCep', '36010000'); await page.fill('#eRua', 'Rua A'); await page.fill('#eNum', '10'); await page.fill('#eBai', 'Centro'); await page.fill('#eCid', 'Juiz de Fora'); await page.fill('#eUf', 'MG');
  await page.click('text=Calcular frete'); await page.waitForTimeout(500);
  txt = await page.locator('#fretes').textContent(); t.ok(/SEDEX/.test(txt) && /32,50/.test(txt), 'frete do servidor aparece');
  await page.click('input[name="ent_loja_ec"]'); await page.waitForTimeout(100);
  txt = await page.locator('#totais').textContent(); t.ok(/Total: R\$\s*1\.532,50/.test(txt), 'total = peças + frete');
  await page.click('#btFim'); await page.waitForTimeout(1200);
  txt = await page.locator('#app').textContent();
  t.ok(/Pedido #7/.test(txt) && /000201PIXCOPIAECOLA/.test(txt), 'mostra o Pix para copiar');
  const res = page.chamadas.find(c => c.op === 'reservar'); const pg = page.chamadas.find(c => c.op === 'pagar');
  t.ok(res && res.entregas.loja_ec.codigo === '03220' && res.metodo === 'pix' && !/"preco"|"frete"|"total"/i.test(JSON.stringify(res)), 'manda só peça/quantidade/serviço, nunca preço');
  t.ok(pg && pg.tokens[0] === 'tk1' && pg.metodo === 'pix', 'pagamento pede o Pix do pedido reservado');
  t.ok(page.errosJs.length === 0, 'sem erro de JS: ' + page.errosJs.join('|'));
  await page.context().close();
} },
{ nome: 'R-269: peça com problema pode ser tirada da sacola e retirada só aparece com Pix', bug: 'cliente preso com peça esgotada ou retirada oferecida no cartão', rodar: async ({ browser, t, ler }) => {
  const comRetirada = JSON.parse(JSON.stringify(SAC)); comRetirada.grupos[0].lojaId = 'loja_jn'; comRetirada.grupos[0].chave = 'loja_jn'; comRetirada.grupos[0].lojaNome = 'Jardim Norte'; comRetirada.grupos[0].retiradaOk = true;
  comRetirada.problemas = [{ id: 'p9', erro: '"Brinco X" esgotou.' }]; comRetirada.erros = ['"Brinco X" esgotou.'];
  let tirou = false; const limpa = JSON.parse(JSON.stringify(comRetirada)); limpa.problemas = []; limpa.erros = [];
  const page = await abrir(browser, ler, 'http://loja.test/loja?sacola=1', b => b.op === 'sacola' ? (tirou ? limpa : comRetirada) : { ok: true, grupos: [] });
  let txt = await page.locator('#app').textContent();
  t.ok(/esgotou/.test(txt) && /Tirar da sacola/.test(txt) && !/Finalizar compra/.test(txt), 'peça com problema aparece com botão para tirar e trava o fechamento');
  tirou = true; await page.click('text=Tirar da sacola'); await page.waitForTimeout(600);
  await page.click('input[value="cartao"]'); await page.waitForTimeout(100);
  txt = await page.locator('#fretes').textContent(); t.ok(!/Retirar na loja/.test(txt), 'no cartão não oferece retirada');
  await page.click('input[value="pix"]'); await page.waitForTimeout(100);
  txt = await page.locator('#fretes').textContent(); t.ok(/Retirar na loja/.test(txt) && /só com Pix/.test(txt), 'no Pix oferece retirada na loja');
  t.ok(page.errosJs.length === 0, 'sem erro de JS: ' + page.errosJs.join('|'));
  await page.context().close();
} },
] };
