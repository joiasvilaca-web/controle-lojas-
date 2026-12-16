/* R-275 (12/12, Felipe): Vilaça On Line bloco 10 — /gestao abre o sistema; vilaca.app puro vira a loja só com a chave "raiz"; equipe nunca é desviada. */
const path = require('path');
const { RAIZ } = require('../lib/harness');
// abre o index.html simulando o endereço "/" (a página lê window.__CAMINHO_TESTE) e responde online-public com o servidor falso
async function abrirRaiz(browser, { raiz, ls = {}, caminho = '/', url = '', falhar = false, standalone = false }) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 }, timezoneId: 'America/Sao_Paulo', locale: 'pt-BR' });
  await ctx.addInitScript(o => { window.__CAMINHO_TESTE = o.caminho; for (const k in o.ls) try { localStorage.setItem(k, o.ls[k]); } catch (e) { } if (o.standalone) Object.defineProperty(window.navigator, 'standalone', { get: () => true }); }, { caminho, ls, standalone });
  const page = await ctx.newPage(); page.chamadas = []; page.pedidos = []; page.on('request', r => page.pedidos.push(r.url()));
  await page.route(/functions\/v1\//, async r => {
    let b = {}; try { b = JSON.parse(r.request().postData() || '{}'); } catch (e) { }
    page.chamadas.push(b.op);
    if (b.op === 'raiz' && falhar) return r.abort();
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b.op === 'raiz' ? { raiz } : { ok: true, data: [] }) });
  });
  await page.route(/rest\/v1\/|fonts\.|jsdelivr|cdnjs/, r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto('file://' + path.join(RAIZ, 'index.html') + url, { waitUntil: 'domcontentloaded' }).catch(() => { });
  await page.waitForTimeout(900);
  return page;
}
const naLoja = (p) => p.pedidos.some(u => /\/(loja|home\.html)$/.test(u));   // R-296: a raiz agora leva à tela inicial do cliente
module.exports = { casos: [
{ nome: 'R-275: endereços — /gestao abre o sistema antes de /:nome; app instalado abre em /gestao; apelidos reservados; sem Tray', bug: '/gestao virando cartão de vendedora; mexendo na Tray', rodar: async ({ t, ler }) => {
  const v = JSON.parse(ler('vercel.json')).rewrites, ig = v.findIndex(r => r.source === '/gestao'), ic = v.findIndex(r => /^\/:nome/.test(r.source));
  t.ok(ig >= 0 && v[ig].destination === '/index.html' && ig < ic, '/gestao → index.html, antes da regra /:nome');
  const m = JSON.parse(ler('manifest.json')); t.ok(m.start_url === '/gestao' && m.id === '/', 'app instalado abre em /gestao, mantendo a identidade');
  t.ok(/vilaca-gestao-v9/.test(ler('sw.js')) && /\(loja\|live\|conta\|home/.test(ler('sw.js')), 'cache do app novo; /loja, /live e /conta fora do cache');
  const cp = ler('cartao-publico.ts'), ck = ler('online-checkout.ts');
  t.ok(/APELIDOS_RESERVADOS = \["gestao", "loja", "live", "conta", "cliente", "links", "promo", "promocao", "provador"\]/.test(cp) && /APELIDOS_RESERVADOS\.includes\(p\.base\)/.test(cp) && /RES = \["gestao", "loja", "live", "conta", "cliente", "links", "promo", "promocao", "provador"\]/.test(ck), 'apelidos reservados nos dois lugares (cartão e indicação)');
  const pub = ler('online-public.ts');
  t.ok(pub.indexOf('body.op === "raiz"') < pub.indexOf('payload?.ligada !== true) return json({ ligada: false })') && /ligada === true && \(ch as any\)\?\.payload\?\.raiz === true/.test(pub), 'op raiz: só verdadeira com loja ligada E raiz ligada; responde mesmo com a loja desligada');
  /* 16/12 (Felipe): o link "Área da equipe" saiu das telas do cliente — a equipe entra direto por vilaca.app/gestao. */
  ['loja.html', 'live.html', 'conta.html', 'home.html'].forEach(f => t.ok(!/Área da equipe/.test(ler(f)), f + ': sem o link "Área da equipe"'));
  ['loja.html', 'live.html', 'conta.html', 'home.html'].forEach(f => t.ok(/<link rel="icon"[^>]*href="\/cli\/icones\/icon-192\.png"/.test(ler(f)), f + ': ícone na aba do navegador'));
  const todos = ['index.html', 'online-public.ts', 'vercel.json'].map(ler).join('\n');
  t.ok(!/vilacajoias\.com\.br|traycheckout/i.test(ler('online-public.ts')) && !/redirects/.test(ler('vercel.json')), 'nada da Tray neste bloco');
} },
{ nome: 'R-275: raiz DESLIGADA — o sistema abre como sempre', bug: 'equipe ou cliente desviado com a chave desligada', rodar: async ({ t, browser }) => {
  const p = await abrirRaiz(browser, { raiz: false });
  t.ok(!naLoja(p), 'não foi para a loja'); t.ok(await p.locator('#raizEspera').count() === 0, 'tela liberada (sem véu)'); t.ok(p.chamadas.includes('raiz'), 'perguntou a chave uma vez');
  await p.context().close();
} },
{ nome: 'R-275: raiz LIGADA — visitante vai para /loja; equipe, app instalado, ?gestao, /gestao e /index.html nunca', bug: 'equipe trancada fora; cliente vendo o login', rodar: async ({ t, browser }) => {
  let p = await abrirRaiz(browser, { raiz: true });
  t.ok(naLoja(p), 'visitante sem marca → /loja'); await p.context().close();
  p = await abrirRaiz(browser, { raiz: true, ls: { vilaca_sessao_v2: '{"senha":"x","expiraEm":9999999999999}' } });
  t.ok(naLoja(p), 'R-300: sessão salva no endereço puro → tela do cliente (equipe entra por /gestao)'); await p.context().close();
  p = await abrirRaiz(browser, { raiz: true, ls: { vilaca_equipe: '1' } });
  t.ok(naLoja(p), 'R-300: marca de equipe no endereço puro → tela do cliente'); await p.context().close();
  p = await abrirRaiz(browser, { raiz: true, standalone: true });
  t.ok(!naLoja(p), 'app instalado → sistema'); await p.context().close();
  p = await abrirRaiz(browser, { raiz: true, url: '?gestao' });
  t.ok(!naLoja(p), '?gestao → sistema'); await p.context().close();
  p = await abrirRaiz(browser, { raiz: true, caminho: '/gestao' });
  t.ok(!naLoja(p) && !p.chamadas.includes('raiz'), '/gestao → sistema, sem consulta'); await p.context().close();
  p = await abrirRaiz(browser, { raiz: true, caminho: '/index.html' });
  t.ok(!naLoja(p) && !p.chamadas.includes('raiz'), '/index.html → sistema, sem consulta'); await p.context().close();
} },
{ nome: 'R-275: servidor fora do ar não tranca ninguém; resposta fica 10 min; login grava a marca de equipe', bug: 'equipe presa em branco quando a função falha', rodar: async ({ t, browser, ler }) => {
  const p = await abrirRaiz(browser, { raiz: true, falhar: true });
  t.ok(!naLoja(p) && await p.locator('#raizEspera').count() === 0, 'consulta falhou → sistema aparece (sem véu)'); await p.context().close();
  const q = await abrirRaiz(browser, { raiz: true, ls: { vilaca_raiz_v1: JSON.stringify({ v: true, t: Date.now() - 60000 }) } });
  t.ok(naLoja(q) && !q.chamadas.includes('raiz'), 'resposta guardada há 1 min vale (vai direto, sem consultar)'); await q.context().close();
  const r = await abrirRaiz(browser, { raiz: true, ls: { vilaca_raiz_v1: JSON.stringify({ v: true, t: Date.now() - 11 * 60000 }) } });
  t.ok(naLoja(r) && r.chamadas.includes('raiz'), 'resposta de 11 min já venceu: consulta de novo'); await r.context().close();
  const i = ler('index.html');
  t.ok(/localStorage\.setItem\('vilaca_equipe', '1'\)/.test(i.split('function salvarSessao')[1].split('function lerSessao')[0]) && !/removeItem\('vilaca_equipe'\)/.test(i), 'login grava a marca; sair não apaga');
  t.ok(i.indexOf('src="supabase-config.js"') < i.indexOf('R-275') && i.indexOf('R-275') < i.indexOf('src="tema.js"'), 'decisão roda logo depois da config, antes de tudo');
} },
] };
