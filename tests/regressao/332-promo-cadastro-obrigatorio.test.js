/* 30/12 (Felipe, R-416): cadastro obrigatório na compra da Promoção, confirmado por código no celular ou e-mail. */
async function abrir(browser, ler, obrigatorio) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'pt-BR' });
  const page = await ctx.newPage(); page.chamadas = []; page.errosJs = []; page.on('pageerror', e => page.errosJs.push(e.message));
  const html = ler('promo.html').replace('<script src="/supabase-config.js"></script>', '<script>window.SUPABASE_URL="https://fake.supabase.co";window.SUPABASE_ANON_KEY="k";</script>');
  await page.route('**/*', r => r.abort());
  await page.route('http://promo.test/**', r => new URL(r.request().url()).pathname === '/promo' ? r.fulfill({ status: 200, contentType: 'text/html', body: html }) : r.abort());
  const ver = { ok: true, ativa: true, promo: { id: 'p1', titulo: 'CORDAO', precoPromo: 399, precoCheio: 1000, midias: [] }, restam: 10, envio: true, maxEnvio: 10, maxPedido: 5, limitePecas: 1, indicacoes: [{ id: 'sem', nome: 'Instagram' }], retirada: [], cadastroObrigatorio: obrigatorio };
  await page.route(/functions\/v1\//, async r => {
    const b = JSON.parse(r.request().postData() || '{}'); page.chamadas.push(b);
    let x = { ok: true };
    if (b.op === 'ver') x = ver;
    if (b.op === 'compraCodigo') x = { ok: true, token: 't'.repeat(48), texto: 'Enviamos um código.' };
    if (b.op === 'compraConfirmar') x = { ok: true, achou: true, dados: { nome: 'ANA TESTE', cpf: '52998224725', telefone: '32999990000', email: 'ana@teste.com', cep: '36000000', logradouro: 'RUA A', numero: '1', complemento: '', bairro: 'CENTRO', cidade: 'CIDADE', uf: 'MG' } };
    if (b.op === 'frete') x = { ok: true, opcoes: [{ servico: 'PAC', codigo: '1', valor: 10, prazoDias: 5 }] };
    if (b.op === 'reservar') x = { error: 'parou no teste' };
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) });
  });
  await page.goto('http://promo.test/promo', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(700);
  await page.click('#btComprar'); await page.waitForTimeout(200);
  return page;
}
module.exports = { casos: [
{ nome: 'R-416: código antes dos dados; cadastro aparece preenchido e é salvo antes de reservar', bug: 'compra sem cadastro', rodar: async ({ t, browser, ler }) => {
  const p = await abrir(browser, ler, true);
  t.igual(await p.locator('#dNome').count(), 0, 'sem os dados antes do código');
  await p.click('.opc[data-tem="1"]'); await p.fill('#cadCt', '32999990000'); await p.click('#cadEnviar'); await p.waitForTimeout(300);
  await p.fill('#cadCod', '123456'); await p.click('#cadOk'); await p.waitForTimeout(600);
  t.igual(await p.inputValue('#dNome'), 'ANA TESTE', 'nome preenchido');
  t.igual(await p.inputValue('#eRua'), 'RUA A', 'endereço preenchido');
  await p.selectOption('#dIndic', 'sem'); await p.click('.opc[data-mesmo="1"]'); await p.waitForTimeout(400);
  await p.click('#btReservar'); await p.waitForTimeout(500);
  const ops = p.chamadas.map(c => c.op).filter(o => /compraSalvar|reservar/.test(o));
  t.igual(ops.join(), 'compraSalvar,reservar', 'salva e depois reserva');
  t.igual((p.chamadas.find(c => c.op === 'reservar').params || {}).cadToken, 't'.repeat(48), 'reserva leva o comprovante');
  t.igual(p.errosJs.join(), '', 'sem erro de JavaScript');
  await p.context().close();
} },
{ nome: 'R-416: chave desligada mantém a compra como era', bug: 'exigência ligada sem o Felipe ligar', rodar: async ({ t, browser, ler }) => {
  const p = await abrir(browser, ler, false);
  t.igual(await p.locator('#dNome').count(), 1, 'vai direto aos dados'); t.igual(p.errosJs.join(), '', 'sem erro');
  await p.context().close();
} },
{ nome: 'R-416: servidor exige o comprovante e não mostra cadastro antes do código', bug: 'burlar pela API ou vazar dados', rodar: async ({ t, ler }) => {
  const a = ler('promo-api.ts'), c = ler('online-conta.ts');
  t.ok(/pc\.cadastroObrigatorio === true && !\(await cadastroConfirmado\(b\.cadToken, cliente\.cpf\)\)/.test(a), 'promo-api recusa sem comprovante');
  t.ok(/lerPend\(b\.token, "compra", \["ok"\]\)/.test(c) && /const chave = "compra-" \+ c\.tipo/.test(c), 'salvar só confirmado; código da compra não entra em /conta');
  t.ok(/return \{ confirmar: \{ tipo, v: depois \} \}/.test(c), 'troca de contato pede código');
} },
] };
