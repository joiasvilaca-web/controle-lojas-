// Mede tempo de carga e peso das páginas (somente leitura). Uso: node tests/e2e/baseline.js [base]
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'https://vilaca.app';
const ROTAS = ['/', '/loja', '/promo', '/cliente', '/conta', '/live', '/provador', '/links'];
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const out = [];
  for (const r of ROTAS) {
    const ctx = await b.newContext({ serviceWorkers: 'block' }); const p = await ctx.newPage();
    let bytes = 0, reqs = 0, falhas = 0;
    await p.route(/jsdelivr|googleapis|gstatic|google-analytics|googletagmanager/, rt => rt.abort());
    p.on('response', async rs => { reqs++; try { const l = rs.headers()['content-length']; bytes += l ? +l : (await rs.body()).length; } catch {} });
    p.on('requestfailed', () => falhas++);
    const t0 = Date.now();
    await p.goto(BASE + r, { waitUntil: 'domcontentloaded' }).catch(() => {});
    const dcl = Date.now() - t0;
    await p.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    const total = Date.now() - t0;
    const nav = await p.evaluate(() => { const n = performance.getEntriesByType('navigation')[0] || {}; return { ttfb: Math.round(n.responseStart || 0) }; }).catch(() => ({}));
    out.push({ rota: r, ttfb_ms: nav.ttfb, dcl_ms: dcl, rede_parada_ms: total, requisicoes: reqs, kb: Math.round(bytes / 1024) });
    await ctx.close();
  }
  console.table(out); require('fs').writeFileSync('/tmp/baseline-' + BASE.replace(/\W+/g, '_') + '.json', JSON.stringify(out, null, 1));
  await b.close();
})();
