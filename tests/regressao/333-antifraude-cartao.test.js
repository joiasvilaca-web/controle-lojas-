/* 30/12 (Felipe, R-417): proteção contra contestação no cartão — cartão só no nome do comprador, entrega só no endereço do cadastro,
 * trava de pedido suspeito, monitor de contestação e dossiê. Não cobra cartão nem fala com a adquirente. */
const { stripTypeScriptTypes } = require('module');
const carregar = ler => import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(ler('antifraude.ts'))).toString('base64'));
const END = { cep: '36000000', logradouro: 'Rua A', numero: '1', complemento: '', bairro: 'Centro', cidade: 'JF', uf: 'MG' };
const PEDIDO = { id: 'p1', cliente: { nome: 'Maria Aparecida da Silva', cpf: '52998224725', endereco: END }, envio: { tipo: 'correios', endereco: END }, pagamento: { metodo: 'cartao' } };
// banco de mentira: cada tabela devolve as linhas dadas, com qualquer filtro
const banco = t => ({ from: nome => { const q = { select: () => q, eq: () => q, gte: () => q, or: () => q, limit: () => q, then: ok => ok({ data: t[nome] || [] }) }; return q; } });

module.exports = { casos: [
{ nome: 'R-417: cartão só no nome do comprador (aceita abreviação) e entrega só no endereço do cadastro', bug: 'compra com cartão de terceiro ou enviada para outro lugar', rodar: async ({ t, ler }) => {
  const a = await carregar(ler);
  t.ok(a.nomeBate('MARIA A SILVA', 'Maria Aparecida da Silva'), 'abreviado passa');
  t.ok(a.nomeBate('maria silva', 'MARIA APARECIDA DA SILVA'), 'sem o nome do meio passa');
  t.ok(!a.nomeBate('JOAO SILVA', 'Maria Aparecida da Silva'), 'outra pessoa da família não passa');
  t.ok(!a.nomeBate('MARIA SOUZA', 'Maria Aparecida da Silva'), 'mesmo primeiro nome, outro sobrenome não passa');
  t.ok(!a.nomeBate('MARIA', 'Maria Silva'), 'só o primeiro nome não passa');
  t.igual(a.regraCartao(PEDIDO, 'MARIA SILVA'), null, 'pedido certo passa');
  t.igual(a.regraCartao({ ...PEDIDO, envio: { tipo: 'correios', endereco: { ...END, numero: '2' } } }, 'MARIA SILVA').motivo, 'endereço diferente', 'outro número barra');
  t.igual(a.regraCartao(PEDIDO, 'JOSE SILVA').motivo, 'nome diferente', 'outro nome barra');
  t.igual(a.regraCartao({ ...PEDIDO, envio: { tipo: 'retirada' } }, 'MARIA SILVA'), null, 'retirada na loja não tem endereço');
  const p = a.dadosProva({ metodo: 'cartao', aparelho: 'ap1', cartao: { nome: 'MARIA SILVA', numero: '4111 1111 1111 1234', cvv: '987' } }, '1.2.3.4', 'nav');
  t.igual(p.finalCartao, '1234', 'guarda só o final'); t.ok(!/4111|987/.test(JSON.stringify(p).replace(p.em, '')), 'nunca número completo nem CVV');
} },
{ nome: 'R-417: sinais de risco travam a postagem até a loja liberar', bug: 'postar peça de pedido suspeito', rodar: async ({ t, ler }) => {
  const a = await carregar(ler);
  t.igual((await a.motivosRisco(banco({}), PEDIDO)).length, 0, 'pedido normal não trava');
  const rec = { em: new Date().toISOString(), resultado: 'recusado', finalCartao: '1111' };
  const m = await a.motivosRisco(banco({ site_pedidos: [{ id: 'outro', cliente: { cpf: '11144477735' }, pagamento: {} }], clientes_cadastro: [{ payload: { cep: '30000000' } }] }),
    { ...PEDIDO, pagamento: { metodo: 'cartao', prova: { aparelho: 'ap1' }, tentativasCartao: [rec, rec, { ...rec, resultado: 'nome diferente', finalCartao: '2222' }] } });
  t.ok(m.length === 4, 'nome de outra pessoa, recusas, aparelho de outro CPF e CEP diferente: ' + m.join(' | '));
  t.ok(/TRAVADO/.test(a.textoTrava({ risco: { motivos: m } })), 'travado');
  t.igual(a.textoTrava({ risco: { motivos: m, liberado: { em: 'x' } } }), '', 'liberado passa');
  t.igual((await a.motivosRisco(banco({}), { ...PEDIDO, pagamento: { metodo: 'pix' } })).length, 0, 'Pix não trava');
} },
{ nome: 'R-417: as duas lojas barram antes de cobrar, travam a postagem e vigiam contestação', bug: 'regra só na tela', rodar: async ({ t, ler }) => {
  const p = ler('promo-api.ts'), o = ler('online-checkout.ts'), api = ler('online-api.ts');
  for (const [s, nome] of [[p, 'promo-api'], [o, 'online-checkout']]) {
    t.ok(s.indexOf('regraCartao(p') > 0 && s.indexOf('regraCartao(p') < s.indexOf('await consultarGateway(pc, p);\n      if (g.aprovado)') + (s === p ? 1e9 : 0), nome + ' confere a regra');
    t.ok(/const trava = textoTrava\(pg\); if \(trava\) return trava;/.test(s), nome + ' não posta travado');
    t.ok(/await motivosRisco\(admin, p\)/.test(s), nome + ' avalia o risco ao confirmar');
  }
  t.ok(/\.in\("status", \["enviado", "entregue"\]\)\.eq\("pagamento->>metodo", "cartao"\)/.test(p), 'monitor dos enviados e entregues');
  t.ok(/SO_GESTAO\.push\("ped_risco_liberar", "ped_dossie"\)/.test(api) && /if \(op === "admRiscoLiberar"\)/.test(p), 'só a gestão libera');
} },
{ nome: 'R-417: na tela, entrega em outro endereço só com Pix, com o aviso do cartão', bug: 'cliente preenche o cartão para ser barrado depois', rodar: async ({ t, browser, ler }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'pt-BR' });
  const page = await ctx.newPage(); const erros = []; page.on('pageerror', e => erros.push(e.message));
  const html = ler('promo.html').replace('<script src="/supabase-config.js"></script>', '<script>window.SUPABASE_URL="https://fake.supabase.co";window.SUPABASE_ANON_KEY="k";</script>');
  await page.route('**/*', r => r.abort());
  await page.route('http://promo.test/**', r => new URL(r.request().url()).pathname === '/promo' ? r.fulfill({ status: 200, contentType: 'text/html', body: html }) : r.abort());
  await page.route(/functions\/v1\//, async r => {
    const b = JSON.parse(r.request().postData() || '{}'); let x = { ok: true };
    if (b.op === 'ver') x = { ok: true, ativa: true, promo: { id: 'p1', titulo: 'CORDAO', precoPromo: 399, precoCheio: 1000, midias: [] }, restam: 10, envio: true, maxEnvio: 10, maxPedido: 5, limitePecas: 1, gateway: 'yapay', parcelasMax: 12, indicacoes: [{ id: 'sem', nome: 'Instagram' }], retirada: [] };
    if (b.op === 'frete') x = { ok: true, opcoes: [{ servico: 'PAC', codigo: '1', valor: 10, prazoDias: 5 }] };
    if (b.op === 'reservar') x = { ok: true, token: 'tk', numero: 1, total: 409, qtd: 1, expiraEm: new Date(Date.now() + 9e5).toISOString() };
    if (b.op === 'pagar') x = { ok: true, pago: false, pix: { copiaCola: 'abc' } };
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) });
  });
  await page.goto('http://promo.test/promo', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(700);
  await page.click('#btComprar'); await page.waitForTimeout(200);
  await page.fill('#dNome', 'Ana Teste'); await page.fill('#dTel', '32999990000'); await page.fill('#dCpf', '52998224725'); await page.fill('#dEmail', 'ana@teste.com'); await page.selectOption('#dIndic', 'sem');
  for (const x of ['e', 'x']) { if (x === 'x') await page.click('.opc[data-mesmo="0"]'); await page.fill('#' + x + 'Cep', '36000000'); await page.fill('#' + x + 'Rua', 'Rua ' + x); await page.fill('#' + x + 'Num', '1'); await page.fill('#' + x + 'Comp', 'casa'); await page.fill('#' + x + 'Bairro', 'B'); await page.fill('#' + x + 'Cid', 'JF'); await page.fill('#' + x + 'Uf', 'MG'); }
  await page.waitForTimeout(300); await page.click('#btReservar'); await page.waitForTimeout(500);
  t.ok(await page.locator('.opc[data-m="cartao"] input').isDisabled(), 'cartão desligado');
  t.ok(/pague por Pix/.test(await page.locator('#semCartao').innerText()), 'explica o motivo');
  t.ok(/no seu próprio nome/.test(await page.locator('#avisoCartao').textContent()), 'aviso do nome');
  t.igual(erros.join(), '', 'sem erro de JavaScript');
  await ctx.close();
  for (const f of ['loja-sacola.js', 'reforma.html']) t.ok(/no seu próprio nome/.test(ler(f)), 'aviso em ' + f);
  const adm = ler('reforma-admin.html');
  t.ok(/data-pmlib=/.test(adm) && /data-pmdos=/.test(adm) && /data-po="dossie"/.test(adm) && /data-po="liberar-risco"/.test(adm), 'painel libera e gera o dossiê nas duas lojas');
} },
] };
