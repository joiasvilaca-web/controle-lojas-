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
  { nome: 'fluxo na tela: R-364 (16/12, Felipe) — não abre mais a pergunta do vídeo ao abrir nem há botão Como usar', rodar: async ({ browser, t }) => {
    const page = await abrir(browser, 'provador.html', { entrar: false, servidor: (b) => b.op === 'config' ? { ok: true, ligado: true, whatsapp: '', tipos: [], limite: 5, restantes: 5, esgotadoHoje: false } : { ok: true } });
    await page.waitForTimeout(600);
    t.ok(!(await page.locator('#intro').isVisible()) && (await page.locator('#btComo').count()) === 0, 'abre direto no app, sem pergunta de vídeo');
    t.igual(page.errosJs.length, 0, 'sem erro de JavaScript: ' + page.errosJs.join(' | '));
    await page.context().close();
  } },
] };
