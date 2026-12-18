/* R-379 (18/12, Felipe; caso Larissa, pedidos #92 e #93 da Promoção pagos com 32 s de diferença): COMPRA REPETIDA.
 * Mesmo CPF + mesma peça nas últimas 24 h: pedido em aberto → continua nele (ou é fechado antes do novo); já pago → só segue se a cliente confirmar;
 * o aparelho lembra a compra; o painel marca "Possível compra repetida" até a loja falar com a cliente. */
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
{ nome: 'R-379 servidor: Promoção e Loja On Line checam compra repetida antes de reservar', bug: 'cliente pagou duas vezes a mesma peça em dois pedidos (#92 e #93)', rodar: async ({ t, ler }) => {
  for (const f of ['promo-api.ts', 'online-checkout.ts']) {
    const s = ler(f);
    t.ok(/async function comprasRepetidas\(cli: any, produtos: string\[\], semId: any = null\)/.test(s) && /eq\("cliente->>cpf", cpf\)\.in\("origem", \["promo", "online"\]\)\.gte\("created_at", new Date\(Date\.now\(\) - 24 \* 3600e3\)/.test(s), f + ': mesmo CPF, Promoção e Loja On Line, últimas 24 h');
    t.ok(/token: meu \? p\.token : null/.test(s) && /const contatoRep = /.test(s), f + ': link do outro pedido só volta se e-mail ou celular também batem');
    const r = s.slice(s.indexOf('async function opReservar'));
    t.ok(/if \(rep\.pagos\.length && !b\.confirmarRepeticao\) return \{ repetida: \{ tipo: "pago"/.test(r), f + ': já pago → pede confirmação antes de reservar');
    t.ok(/if \(abertos\.length && !b\.novoPedido\) return \{ repetida: \{ tipo: "aberto"/.test(r), f + ': pedido em aberto → oferece continuar nele');
    t.ok(/const r = await encerrarAberto(Promo|Online)\(pc, a\.id\); if \(r\.pago\) return/.test(r) && /if \(!r\.ok\) return \{ error/.test(r), f + ': pedido novo só depois de fechar o aberto (se já tinha pago, avisa)');
    t.ok(/envio\.repeticaoConfirmada = repConf/.test(r), f + ': guarda que a cliente confirmou a compra repetida');
    const enc = s.slice(s.indexOf('async function encerrarAberto'), s.indexOf('async function encerrarAberto') + 1500);
    t.ok(/cancelarCobrancaPendente\(pc, p\)/.test(enc) && /if \(c\.aprovado\) \{ await confirmarPago/.test(enc) && /if \(!c\.ok\) return \{ ok: false/.test(enc), f + ': fecha a cobrança na adquirente antes (nunca duas cobranças vivas)');
  }
  const ck = ler('online-checkout.ts');
  t.ok(/if \(!orc && !daFila\) \{\s*const rep = await comprasRepetidas/.test(ck) && /if \(\(p\.envio \|\| \{\}\)\.orcamento\) continue;   \/\/ pedido do Orçamento On Line/.test(ck), 'Orçamento On Line e fila da live ficam de fora');
  const pa = ler('promo-api.ts');
  t.ok(/if \(op === "admRepeticaoOk"\)/.test(pa) && /repeticaoOk: \{ em: ag, por: user\.nome, obs \}/.test(pa) && /await marcarRepetidas\(peds\)/.test(pa), 'painel da Promoção: marca e deixa a loja dar baixa com o que a cliente disse');
  const oa = ler('online-api.ts');
  t.ok(/if \(p\.repetida && !pg\.repeticaoOk && !env\.repeticaoConfirmada\) return \{ cod: "alerta", texto: "Possível compra repetida/.test(oa), 'Loja On Line: vira alerta antes de enviar');
  t.ok(oa.indexOf('if (p.repetida && !pg.repeticaoOk') > oa.indexOf('if (p.status === "enviado") return'), 'alerta só antes de postar (enviado/entregue/cancelado não)');
  t.ok((oa.match(/await marcarRepetidas\(visiveis\);   \/\/ R-379/g) || []).length === 2 && /if \(op === "ped_repeticao_ok"\)/.test(oa) && !/"ped_repeticao_ok"/.test(oa.slice(oa.indexOf('const SO_GESTAO'), oa.indexOf('const SO_GESTAO') + 300)), 'fila e lista do painel; a vendedora da loja pode dar baixa');
  const adm = ler('reforma-admin.html');
  t.ok(/data-po="repeticao-ok"/.test(adm) && /olApi\('ped_repeticao_ok', \{ id, obs \}\)/.test(adm) && /data-pmrep=/.test(adm) && /pmApi\('admRepeticaoOk'/.test(adm), 'botão "Falei com a cliente — pode seguir" nos dois painéis');
  t.ok(/⚠ Possível compra repetida — fale com a cliente/.test(adm), 'aparece na fila de pendências');
} },
{ nome: 'R-379 promo.html: aviso de compra repetida, confirmação e o aparelho lembra a compra', rodar: async ({ t, ler }) => {
  const p = ler('promo.html');
  t.ok(/if \(r && r\.repetida\) \{ avisoRepetida\(r\.repetida\); return; \}/.test(p) && /Object\.assign\(\{ cliente:cliente, receber:receber, qtd:st\.qtd, indicacao:indic \}, st\.rep \|\| \{\}\)/.test(p), 'reserva trata o aviso e reenvia com a confirmação');
  t.ok(/confirmarRepeticao:true/.test(p) && /novoPedido:true/.test(p) && /Quero comprar outra peça/.test(p) && /Continuar o pedido #/.test(p), 'botões: ver/continuar o pedido ou confirmar a compra nova');
  t.ok((p.match(/irPedidoPago\(\);/g) || []).length === 3 && /localStorage\.setItem\('vilaca_compras_v1'/.test(p) && /compraRecente\(\)/.test(p), 'pagamento aprovado fica lembrado no aparelho e a vitrine avisa');
  t.ok(/✓ Pagamento aprovado\.<\/b> Não precisa pagar de novo/.test(p), 'tela do pedido pago diz que não precisa pagar de novo');
} },
{ nome: 'R-379 sacola: já pago pede confirmação; aberto oferece continuar', bug: 'pedido repetido sem aviso', rodar: async ({ browser, t, ler }) => {
  let n = 0;
  const resp = b => {
    if (b.op === 'sacola') return SAC;
    if (b.op === 'frete') return { ok: true, grupos: [{ chave: 'loja_ec', lojaId: 'loja_ec', lojaNome: 'Vilaça Ecommerce', servicos: [{ servico: 'PAC', codigo: '03298', valor: 22.01, prazoDias: 9 }] }] };
    if (b.op === 'reservar') { n++; if (!b.confirmarRepeticao) return { repetida: { tipo: 'pago', numero: 92, token: null, origem: 'online', pagoEm: '2026-12-11T15:23:20Z' } };
      if (!b.novoPedido) return { repetida: { tipo: 'aberto', numero: 95, token: null, origem: 'online' } };
      return { ok: true, grupo: 'g', expiraEm: new Date(Date.now() + 900e3).toISOString(), pedidos: [{ token: 'tk1', numero: 96, lojaId: 'loja_ec', lojaNome: 'Vilaça Ecommerce', total: 1522.01, totalCartao: 1822.01, frete: 22.01, retirada: false, producao: false }], total: 1522.01, totalCartao: 1822.01 }; }
    if (b.op === 'pagar') return { ok: true, resultados: [{ token: 'tk1', numero: 96, ok: true, pago: false, pix: { copiaCola: '000201PIX', qrImagem: '' } }] };
    if (b.op === 'status') return { ok: true, pedidos: [{ token: 'tk1', numero: 96, lojaNome: 'Vilaça Ecommerce', status: 'aguardando_pagamento', pago: false, total: 1522.01, expiraEm: new Date(Date.now() + 800e3).toISOString(), pix: { copiaCola: '000201PIX', qrImagem: '' }, recusado: false, emAnalise: false, itens: [], envio: {} }] };
    return {};
  };
  const page = await abrir(browser, ler, 'http://loja.test/loja?sacola=1', resp);
  await page.fill('#cNomeC', 'Larissa Teste'); await page.fill('#cCpf', '11144477735'); await page.fill('#cMail', 'l@x.com'); await page.fill('#cTel', '14999998888');
  await page.fill('#eCep', '17232134'); await page.fill('#eRua', 'Rua A'); await page.fill('#eNum', '10'); await page.fill('#eBai', 'Centro'); await page.fill('#eCid', 'Cidade'); await page.fill('#eUf', 'SP');
  await page.click('text=Calcular frete'); await page.waitForTimeout(500);
  await page.click('input[name="ent_loja_ec"]'); await page.waitForTimeout(100);
  await page.click('#btFim'); await page.waitForTimeout(800);
  let txt = await page.locator('#sacRep').textContent().catch(() => '');
  t.ok(/Você já comprou esta peça em 11\/12\/2026,? 12:23 \(pedido #92\)/.test(txt) && /Não precisa pagar de novo/.test(txt) && /Ver meu pedido #92/.test(txt), 'mostra o pedido pago (horário de Brasília) e o link: ' + txt);
  t.ok(!page.chamadas.some(c => c.op === 'pagar'), 'não cobra nada enquanto a cliente não confirma');
  await page.click('text=Quero comprar outra peça'); await page.waitForTimeout(800);
  txt = await page.locator('#sacRep').textContent().catch(() => '');
  t.ok(/pedido #95 com esta peça esperando pagamento/.test(txt) && /Fazer um pedido novo \(o #95 será cancelado\)/.test(txt), 'depois avisa do pedido em aberto');
  await page.click('text=Fazer um pedido novo'); await page.waitForTimeout(1200);
  const ult = page.chamadas.filter(c => c.op === 'reservar').pop();
  t.ok(ult && ult.confirmarRepeticao === true && ult.novoPedido === true, 'reenvia com as duas confirmações');
  txt = await page.locator('#app').textContent(); t.ok(/Pedido #96/.test(txt) && /000201PIX/.test(txt), 'segue para o Pix do pedido novo');
  t.ok(page.errosJs.length === 0, 'sem erro de JS: ' + page.errosJs.join('|'));
  await page.context().close();
} },
] };
