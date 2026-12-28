/* 28/12 (Felipe, REGRAS.md R-395): no computador, "Tirar foto" do Pedido abre a webcam e não a janela de arquivos. Câmera simulada. */
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..', '..');
const ler = f => fs.readFileSync(path.join(raiz, f), 'utf8');
async function pagina(browser, extra){
  const ctx = await browser.newContext(extra || {});
  await ctx.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => { const c = document.createElement('canvas'); c.width = 320; c.height = 240; const g = c.getContext('2d');
      setInterval(() => { g.fillStyle = '#800'; g.fillRect(0, 0, 320, 240); }, 50); window.__stream = c.captureStream(20); return window.__stream; };
    navigator.mediaDevices.enumerateDevices = async () => [];
  });
  const page = await ctx.newPage();
  await page.route('https://camera.teste/**', r => r.fulfill(r.request().url().endsWith('.js') ? { contentType: 'text/javascript', body: ler('camera-pc.js') }
    : { contentType: 'text/html', body: '<!DOCTYPE html><meta charset="utf-8"><input type="file" accept="image/*" capture="environment" id="cam" style="display:none"><button id="b" onclick="cam.click()">Tirar foto</button><script src="/camera-pc.js"></script><script>cam.onchange=()=>{window.__foto={n:cam.files[0].name,t:cam.files[0].type,s:cam.files[0].size}}</script>' }));
  await page.goto('https://camera.teste/');
  return { ctx, page };
}
module.exports = { casos: [
  { nome: 'computador: abre a webcam, a foto cai no mesmo campo e a câmera desliga', rodar: async ({ browser, t }) => {
    const { ctx, page } = await pagina(browser);
    await page.click('#b'); await page.waitForSelector('#camPcTirar:not([disabled])'); await page.waitForFunction(() => document.getElementById('camPcVideo').videoWidth > 0);
    await page.click('#camPcTirar'); await page.waitForFunction(() => window.__foto);
    const f = await page.evaluate(() => window.__foto);
    t.ok(f.t === 'image/jpeg' && f.s > 500 && /^webcam_/.test(f.n), JSON.stringify(f));
    t.ok(await page.evaluate(() => !document.getElementById('camPc') && window.__stream.getTracks().every(x => x.readyState === 'ended')), 'fechou e desligou');
    await ctx.close();
  } },
  { nome: 'câmera recusada: mostra o código do bloqueio', rodar: async ({ browser, t }) => {
    const { ctx, page } = await pagina(browser);
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Permission denied by system', 'NotAllowedError'); }; });
    await page.click('#b'); await page.waitForSelector('#camPcCodigo');
    t.ok(/NotAllowedError: Permission denied by system/.test(await page.textContent('#camPcCodigo')));
    await ctx.close();
  } },
  { nome: 'celular segue com a câmera do aparelho; o Pedido carrega o script', rodar: async ({ browser, t }) => {
    const { ctx, page } = await pagina(browser, { userAgent: 'Mozilla/5.0 (Linux; Android 14) Mobile' });
    const escolha = page.waitForEvent('filechooser', { timeout: 3000 });
    await page.click('#b'); await escolha;
    t.ok(await page.evaluate(() => !document.getElementById('camPc')));
    t.ok(/<script src="camera-pc\.js"><\/script>/.test(ler('painel-ordens.html')));
    await ctx.close();
  } },
] };
