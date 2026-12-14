// Mede, logado (diretoria, no TESTE), quantas requisições/bytes cada tela gasta. Somente leitura.
// Uso: ROBO_SENHA=... node tests/e2e/medir-rede.js
const L = require('./lib');
(async () => {
  const b = await L.abrirNavegador(); const c = { browser: b, paginas: [] };
  const p = await L.sessao(c, 'diretoria');
  const reg = []; let cur = null;
  p.on('response', r => { if (!cur) return; const u = r.url(); const kb = (+(r.headers()['content-length'] || 0)) / 1024;
    const tipo = /\.(js)(\?|$)/.test(u) ? 'js' : /\.css(\?|$)/.test(u) ? 'css' : /\.html(\?|$)|\/$/.test(u) ? 'html' : /db-gateway|supabase\.co/.test(u) ? 'dados' : 'outro';
    let op = ''; if (tipo === 'dados') { try { const b = JSON.parse(r.request().postData() || '{}'); op = (b.op || b.action || '') + ':' + (b.tabela || b.table || b.params && b.params.tabela || ''); } catch {} op = op || u.split('/').slice(-2).join('/'); } cur.push({ tipo, status: r.status(), kb, u, op }); });
  global.TODOS = []; const medir = async (nome, fn) => { cur = []; const t0 = Date.now(); await fn(); await p.waitForTimeout(2500); const ms = Date.now() - t0 - 2500;
    const s = k => cur.filter(x => x.tipo === k); if (/PDV > pdv|PDV > os/.test(nome)) console.log(nome, JSON.stringify(Object.entries(s('dados').reduce((a, x) => (a[x.op] = (a[x.op] || 0) + 1, a), {})).slice(0, 900)));
    reg.push({ tela: nome, ms, reqs: cur.length, js_css_304: cur.filter(x => /js|css/.test(x.tipo) && x.status === 304).length, js_css_200: cur.filter(x => /js|css/.test(x.tipo) && x.status === 200).length, dados: s('dados').length, dados_kb: Math.round(s('dados').reduce((a, x) => a + x.kb, 0)), total_kb: Math.round(cur.reduce((a, x) => a + x.kb, 0)) }); };
  await p.waitForTimeout(3000); const rotulos = await p.evaluate(() => [...document.querySelectorAll('.side-label')].map(e => e.textContent.trim()).filter(x => x && !/^(Tema|Sair)/.test(x)));
  for (const rot of rotulos.filter(r => !process.env.SO || new RegExp(process.env.SO).test(r))) {
    try { await medir(rot, () => L.abrirModulo(p, rot)); } catch (e) { console.log('pulou', rot, e.message.slice(0, 60)); continue; }
    const subs = await p.evaluate(() => [...document.querySelectorAll('[data-sub]')].filter(e => e.offsetParent).map(e => e.dataset.sub));
    for (const sub of subs) { if (sub === 'outraloja') continue; try { await L.abrirModulo(p, rot); await medir(rot + ' > ' + sub, () => L.abrirSub(p, sub, /./)); } catch (e) { console.log('pulou', rot, sub, e.message.slice(0, 60)); } }
  }
  const ops = {}; (global.TODOS || []).forEach(x => ops[x] = (ops[x] || 0) + 1); console.table(reg); require('fs').writeFileSync(process.env.SAIDA || '/tmp/rede.json', JSON.stringify(reg, null, 1)); await b.close();
})();
