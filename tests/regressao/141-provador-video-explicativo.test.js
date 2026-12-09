/* R-203 — Provador: ao abrir pergunta se quer ver o vídeo; Sim toca, Não abre o app; no fim, "Usar o app". */
const fs = require('fs'), path = require('path');
const { abrir, RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
module.exports = { casos: [
  { nome: 'vídeo e capa existem e a página aponta para eles', rodar: async ({ t }) => {
    t.ok(fs.statSync(path.join(RAIZ, 'provador-tutorial.mp4')).size > 100000, 'vídeo no repositório');
    t.ok(fs.existsSync(path.join(RAIZ, 'provador-tutorial.jpg')), 'capa do vídeo');
    const h = ler('provador.html');
    t.ok(/VIDEO_PADRAO = '\/provador-tutorial\.mp4'/.test(h) && /Quer ver como funciona\?/.test(h), 'pergunta + vídeo padrão');
    t.ok(/id="introSim"/.test(h) && /id="introNao"/.test(h) && /id="introUsar"/.test(h), 'botões Sim, Não e Usar o app');
    t.ok(/addEventListener\('ended'/.test(h) && /'Usar o app'/.test(h), 'no fim do vídeo o botão vira Usar o app');
    t.ok(!/var SLIDES/.test(h), 'popup de 3 telas saiu (R-201 item 4 trocado)');
  } },
  { nome: 'fluxo na tela: abre a pergunta; Sim mostra o vídeo; Usar o app fecha; Não fecha', rodar: async ({ browser, t }) => {
    const page = await abrir(browser, 'provador.html', { entrar: false, servidor: (b) => b.op === 'config' ? { ok: true, ligado: true, whatsapp: '', tipos: [], limite: 5, restantes: 5, esgotadoHoje: false, videos: {} } : undefined });
    await page.waitForTimeout(500);
    await page.locator('#btComo').click(); await page.waitForTimeout(150);   // (no teste a página abre por arquivo; a abertura automática é conferida pelo contrato do 139)
    t.ok(await page.locator('#intro').isVisible() && await page.locator('#introPerg').isVisible(), 'abre perguntando');
    await page.locator('#introSim').click(); await page.waitForTimeout(200);
    t.ok(await page.locator('#introVid').isVisible() && /provador-tutorial\.mp4/.test(await page.locator('#introVideo').getAttribute('src')), 'Sim mostra o vídeo');
    await page.evaluate(() => document.getElementById('introVideo').dispatchEvent(new Event('ended')));
    t.igual(await page.locator('#introUsar').innerText(), 'Usar o app', 'fim do vídeo: Usar o app');
    await page.locator('#introUsar').click(); await page.waitForTimeout(150);
    t.ok(!(await page.locator('#intro').isVisible()), 'Usar o app abre o app');
    await page.locator('#btComo').click(); await page.waitForTimeout(150);
    await page.locator('#introNao').click(); await page.waitForTimeout(150);
    t.ok(!(await page.locator('#intro').isVisible()), 'Não abre o app direto');
    t.igual(page.errosJs.length, 0, 'sem erro de JavaScript: ' + page.errosJs.join(' | '));
    await page.context().close();
  } },
] };
