/* 16/12 (Felipe, Bloco 4 do redesign, R-073 alterada): o card SERVIÇO ON LINE volta para o ADM. Teste de TELA: abre o app como diretoria. */
const H = require('../lib/harness');
module.exports = { casos: [
  { nome: 'Shell: SERVIÇO ON LINE aparece nos cartões do ADM e não nos do PDV; abre a tela do módulo', bug: 'card no grupo errado depois da mudança', rodar: async ({ browser, t }) => {
    const page = await H.abrir(browser, 'index.html', { w: 1300, h: 900, entrar: false });
    await page.evaluate(() => { window.exigirTermos = async () => true; });
    await page.fill('#loginUser', 'TESTE'); await page.fill('#loginPass', 'x'); await page.click('#btnLogin'); await page.waitForTimeout(2500);
    t.ok(await page.evaluate(() => !!currentPermissoes), 'entrou no app (permissões carregadas)');
    await page.evaluate(() => mostrarGrupoHome('pdvg')); await page.waitForTimeout(300);
    t.ok(await page.locator('#vendasHomeBotoes [data-grupo="pdvg"][data-sub="reforma"]').count() === 0, 'PDV sem o card');
    t.ok(await page.locator('#vendasHomeBotoes [data-grupo="pdvg"][data-sub="nova"]').count() === 1, 'PDV segue com a Nova venda (31/12: cartão único)');
    await page.evaluate(() => mostrarGrupoHome('caixa')); await page.waitForTimeout(300);
    t.ok(await page.locator('#vendasHomeBotoes [data-grupo="caixa"][data-sub="reforma"]').count() === 1, 'ADM com o card SERVIÇO ON LINE');
    t.ok(/SERVIÇO ON LINE|ON LINE/.test(await page.locator('#vendasHomeBotoes [data-grupo="caixa"][data-sub="reforma"]').innerText()), 'título do card');
    t.ok(await page.locator('#vendasHomeBotoes [data-grupo="caixa"][data-sub="transf"]').count() === 1, 'ADM segue com Transferências');
    await page.evaluate(() => abrirSubDoGrupo('caixa', 'reforma')); await page.waitForTimeout(600);
    t.ok(await page.locator('iframe[src*="reforma-admin.html"]').count() === 1, 'abre o reforma-admin no ADM');
    t.igual(page.errosJs.length, 0, 'sem erro de JavaScript: ' + page.errosJs.join(' | '));
    await page.context().close();
  } },
] };
