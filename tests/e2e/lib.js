/* Testes de clique (Fase 1 do "tapa geral", 13/12) — rodam SÓ no ambiente de TESTE.
 * Regras de segurança embutidas (não dá para desligar sem editar este arquivo):
 *  1. Se o endereço não for teste.vilaca.app (ou treino.), o teste recusa rodar.
 *  2. Se a tela não estiver ligada ao banco de teste (mpgkvstzigeaimuynpxc), o teste recusa rodar.
 *  3. Qualquer chamada que envie WhatsApp/e-mail, cobre no cartão/Pix, emita etiqueta Correios ou
 *     chame IA paga é BLOQUEADA no navegador antes de sair (e registrada em `bloqueadas`).
 *  4. Só usuários ROBO (criados no banco de teste). Senha vem de ROBO_SENHA (variável de ambiente), nunca do repositório.
 * As bibliotecas do jsdelivr (bloqueado na sandbox) vêm do npm na mesma versão (VENDOR_DIR). */
const path = require('path'), fs = require('fs');
const { chromium } = require('playwright');

const BASE = process.env.E2E_BASE || 'https://teste.vilaca.app';
const BANCO_TESTE = 'mpgkvstzigeaimuynpxc';
const VENDOR = process.env.VENDOR_DIR || '/tmp/vendor/node_modules';
const CHROME = process.env.CHROME_PATH || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);

const ROBOS = {
  diretoria: 'ROBO DIRETORIA', gerente: 'ROBO GERENTE', vendedora: 'ROBO VENDEDORA', oficina: 'ROBO OFICINA',
};
const MAPA_CDN = [
  [/supabase-js@2\.119\.0/, 'supabase-js'], [/jsbarcode@3\.11\.6/, 'jsbarcode'], [/qrcode-generator@1\.4\.4/, 'qrcode-generator'],
  [/pdf-lib@1\.17\.1/, 'pdf-lib'], [/pdfjs-dist@3\.11\.174\/build\/pdf\.min\.js/, 'pdfjs'], [/pdfjs-dist@3\.11\.174\/build\/pdf\.worker\.min\.js/, 'pdfjs-worker'], [/xlsx@0\.18\.5/, 'xlsx'],
];
function arquivoCdn(url) {
  const m = MAPA_CDN.find(([re]) => re.test(url)); if (!m) return null;
  const c = { 'supabase-js': 'node_modules/@supabase/supabase-js/dist/umd/supabase.js', 'jsbarcode': 'jsbarcode/dist/JsBarcode.all.min.js', 'qrcode-generator': 'qrcode-generator/qrcode.js',
    'pdf-lib': 'pdf-lib/dist/pdf-lib.min.js', 'pdfjs': 'pdfjs-dist/build/pdf.min.js', 'pdfjs-worker': 'pdfjs-dist/build/pdf.worker.min.js', 'xlsx': 'xlsx/dist/xlsx.full.min.js' }[m[1]];
  const f = path.join(VENDOR, c.replace(/^node_modules\//, ''));
  return fs.existsSync(f) ? f : null;
}
/* Endereços que NUNCA podem sair do navegador nos testes (envio real, cobrança, etiqueta, IA paga). */
const PROIBIDAS = [
  /functions\/v1\/(whatsapp|wa-|zapi|smbot|enviar|atendimento-wa-envio|atendimento-send|notificar)/i,
  /functions\/v1\/(pagamento|pagar|cobrar|mp-|mercadopago|pix-criar|cartao|checkout-pagar)/i,
  /functions\/v1\/(correios|etiqueta|postagem)/i,
  /functions\/v1\/(ia-chat|provador|photoroom)/i,
  /api\.whatsapp|graph\.facebook|api\.mercadopago|api\.pagseguro|api\.infinitepay|viacep-envio|api\.openai|api\.anthropic/i,
];
const PERMITIDAS_LEITURA = [/ia-chat.*"op":"(status|ping)"/];

async function abrirNavegador() {
  return chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'], headless: true });
}
async function novaSessao(browser, { w = 1300, h = 900, nome = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', hasTouch: w < 800, isMobile: w < 800, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.errosJs = []; page.respostasRuins = []; page.bloqueadas = [];
  page.on('pageerror', e => page.errosJs.push(e.message));
  await page.route('**/*', async route => {
    const req = route.request(), url = req.url();
    if (/cdn\.jsdelivr\.net/.test(url)) {
      const f = arquivoCdn(url);
      if (f) return route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(f) });
      return route.abort();
    }
    if (/fonts\.(googleapis|gstatic)\.com|accounts\.google\.com|google-analytics|googletagmanager|facebook\.net|connect\.facebook/.test(url)) return route.abort();
    const corpo = req.postData() || '';
    if (PROIBIDAS.some(re => re.test(url)) && !PERMITIDAS_LEITURA.some(re => re.test(url + corpo))) {
      page.bloqueadas.push(req.method() + ' ' + url.replace(/\?.*/, '') + ' ' + corpo.slice(0, 80));
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, simulado: true, bloqueadoPeloTeste: true }) });
    }
    return route.continue();
  });
  page.on('response', r => { const s = r.status(); if (s >= 400 && /vilaca\.app|supabase\.co/.test(r.url())) page.respostasRuins.push(s + ' ' + r.request().method() + ' ' + r.url().replace(/\?.*/, '')); });
  page.__nome = nome;
  return page;
}
async function garantirTeste(page) {
  const amb = await page.evaluate(() => ({ a: window.AMBIENTE, u: window.SUPABASE_URL })).catch(() => ({}));
  if (!/^https:\/\/(teste|treino)\.vilaca\.app/.test(page.url()) && !/^http:\/\/localhost/.test(page.url())) throw new Error('SEGURANÇA: página fora do ambiente de teste: ' + page.url());
  if (!String(amb.u || '').includes(BANCO_TESTE)) throw new Error('SEGURANÇA: a tela não está ligada ao banco de teste (' + amb.u + ')');
}
async function entrar(page, nivel, caminho = '/') {
  const senha = process.env.ROBO_SENHA; if (!senha) throw new Error('Defina ROBO_SENHA (senha dos usuários ROBO do banco de teste)');
  await page.goto(BASE + caminho, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('#loginUser, #btnLogin, body', { timeout: 20000 });
  await garantirTeste(page);
  if (await page.locator('#loginUser').isVisible().catch(() => false)) {
    await page.fill('#loginUser', ROBOS[nivel]); await page.fill('#loginPass', senha); await page.click('#btnLogin');
    await page.waitForTimeout(2500);
  }
  // termos de uso: o robô aceita (é parte do fluxo real de entrada)
  const aceitar = page.getByRole('button', { name: /Aceitar e continuar/i });
  if (await aceitar.isVisible().catch(() => false)) {
    await page.evaluate(() => { const b = document.getElementById('termosTexto'); b.scrollTop = b.scrollHeight; b.dispatchEvent(new Event('scroll')); });
    await page.waitForTimeout(300);
    await page.check('#termosCheck'); await aceitar.click(); await page.waitForTimeout(3000);
  }
  return page;
}
/* Menu lateral: clica no rótulo (PDV, ADM, CONFIGURAÇÕES…) e depois no cartão da sub-tela (data-sub). */
async function abrirModulo(page, rotulo) {
  await page.locator('.side-label', { hasText: new RegExp('^' + rotulo + '$') }).first().evaluate(el => (el.closest('button,a,[onclick],.side-item') || el.parentElement).click());
  await page.waitForTimeout(1200);
}
async function abrirSub(page, sub, esperaFrame = /./) {
  await page.locator('[data-sub="' + sub + '"]').first().click();
  for (let i = 0; i < 40; i++) { const f = page.frames().find(f => f !== page.mainFrame() && esperaFrame.test(f.url()) && f.url() !== 'about:blank'); if (f) { await f.waitForLoadState('domcontentloaded').catch(() => {}); await f.waitForFunction(() => document.body && document.body.innerText.trim().length > 20, null, { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(1500); return f; } await page.waitForTimeout(500); }
  return null;
}
module.exports = { abrirModulo, abrirSub, BASE, ROBOS, abrirNavegador, novaSessao, entrar, garantirTeste, PROIBIDAS, BANCO_TESTE };

/* abre sessão já logada; registra a página para o runner fechar e coletar erros */
async function sessao(ctx, nivel, opt = {}) {
  const p = await novaSessao(ctx.browser, opt); (ctx.paginas = ctx.paginas || []).push(p);
  await entrar(p, nivel, opt.caminho || '/'); return p;
}
module.exports.sessao = sessao;
