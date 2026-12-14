/* Abre TODAS as telas que cada nível enxerga e confere que carregam sem quebrar (sem erro de JavaScript,
 * sem erro 5xx, com conteúdo na tela). Também serve de lista do que cada nível enxerga hoje. */
const { sessao, abrirModulo, abrirSub } = require('./lib');
const SEM_SUB = ['AGENDA', 'LANÇAMENTOS', 'AJUDA'];
async function percorrer(c, nivel) {
  const p = await sessao(c, nivel);
  const rotulos = await p.evaluate(() => [...document.querySelectorAll('.side-label')].map(e => e.textContent.trim()).filter(x => x && !/^(Tema|Sair)/.test(x)));
  const resumo = {};
  for (const rot of rotulos) {
    await abrirModulo(p, rot);
    const subs = await p.evaluate(() => [...document.querySelectorAll('[data-sub]')].filter(e => e.offsetParent).map(e => e.dataset.sub));
    if (!subs.length) {
      const f = p.frames().find(f => f !== p.mainFrame() && f.url() !== 'about:blank' && f.url().startsWith('http'));
      await p.waitForTimeout(2500);
      const txt = f ? await f.evaluate(() => document.body ? document.body.innerText.trim().length : 0).catch(() => 0) : 0;
      c.t.ok(txt > 20, nivel + ' › ' + rot + ': abre e mostra conteúdo' + (f ? ' (' + f.url().replace(/^https:\/\/[^/]+\//, '') + ')' : ''));
      resumo[rot] = [];
      continue;
    }
    resumo[rot] = subs;
    for (const sub of subs) {
      if (sub === 'outraloja') continue;   // abre uma janelinha (não uma tela); coberto no teste 08
      await abrirModulo(p, rot);
      const antes = p.errosJs.length;
      const t0 = Date.now(); const f = await abrirSub(p, sub, /./); const ms = Date.now() - t0;
      c.t.aviso('TEMPO ' + nivel + ' ' + rot + ' > ' + sub + ': ' + ms + ' ms');
      const txt = f ? await f.evaluate(() => document.body ? document.body.innerText.trim().length : 0).catch(() => 0) : 0;
      c.t.ok(!!f && txt > 20, nivel + ' › ' + rot + ' › ' + sub + ': abre' + (f ? ' (' + f.url().replace(/^https:\/\/[^/]+\//, '').slice(0, 40) + ')' : ' — NÃO ABRIU'));
      c.t.ok(p.errosJs.length === antes, nivel + ' › ' + rot + ' › ' + sub + ': sem erro de JavaScript' + (p.errosJs.length > antes ? ': ' + p.errosJs.slice(antes).join(' / ').slice(0, 160) : ''));
    }
  }
  return resumo;
}
module.exports = {
  titulo: 'Todas as telas de cada nível abrem',
  casos: ['diretoria', 'gerente', 'vendedora', 'oficina'].map(n => ({ nome: 'nível ' + n + ': percorre menu e cartões', rodar: async c => { const r = await percorrer(c, n); c.t.aviso('mapa ' + n + ': ' + JSON.stringify(r)); } })),
};
