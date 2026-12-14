/* Roda os testes de clique (só no ambiente de TESTE). Uso:
 *   ROBO_SENHA=... node tests/e2e/run.js            # todos
 *   ROBO_SENHA=... node tests/e2e/run.js 03         # só os que começam com 03
 * Resultado: tests/e2e/relatorio.json (falhas, avisos e nº de checagens por fluxo). */
const fs = require('fs'), path = require('path');
const L = require('./lib');
const filtro = process.argv[2] || '';
const arquivos = fs.readdirSync(__dirname).filter(f => /^\d\d-.*\.spec\.js$/.test(f) && f.startsWith(filtro)).sort();
const relatorio = { quando: new Date().toISOString(), base: L.BASE, fluxos: [], checagens: 0, falhas: [], avisos: [], bloqueadas: [] };

function criarT(fluxo, caso) {
  return {
    ok(c, msg) { relatorio.checagens++; fluxo.checagens++; if (!c) { const f = { fluxo: fluxo.id, caso, msg }; relatorio.falhas.push(f); fluxo.falhas.push(f); console.log('   ✗ ' + msg); } else console.log('   ✓ ' + msg); },
    aviso(msg) { relatorio.avisos.push({ fluxo: fluxo.id, caso, msg }); console.log('   ! ' + msg); },
  };
}
(async () => {
  const browser = await L.abrirNavegador();
  for (const arq of arquivos) {
    const spec = require('./' + arq);
    const fluxo = { id: arq.replace('.spec.js', ''), titulo: spec.titulo, checagens: 0, casos: 0, falhas: [] };
    relatorio.fluxos.push(fluxo);
    console.log('\n▶ ' + fluxo.id + ' — ' + spec.titulo);
    for (const caso of spec.casos) {
      fluxo.casos++;
      console.log(' • ' + caso.nome);
      const t = criarT(fluxo, caso.nome);
      const contexto = { browser, t, L };
      try { await caso.rodar(contexto); }
      catch (e) { for (const [i, pg] of (contexto.paginas || []).entries()) await pg.screenshot({ path: '/tmp/e2e-erro-' + fluxo.id.slice(0, 2) + '-' + (fluxo.casos) + '-' + i + '.png' }).catch(() => {}); t.ok(false, 'ERRO NO TESTE: ' + String(e.message).split('\n').slice(0, 3).join(' ').slice(0, 330)); }
      for (const p of (contexto.paginas || [])) {
        const loc = fluxo.id + ' / ' + caso.nome;
        for (const e of p.errosJs) relatorio.avisos.push({ fluxo: fluxo.id, caso: caso.nome, msg: 'erro de JavaScript na tela: ' + e.slice(0, 200) });
        for (const r of p.respostasRuins) relatorio.avisos.push({ fluxo: fluxo.id, caso: caso.nome, msg: 'resposta ruim: ' + r });
        for (const b of p.bloqueadas) relatorio.bloqueadas.push({ onde: loc, chamada: b });
        await p.context().close().catch(() => {});
      }
    }
  }
  await browser.close();
  // junta avisos repetidos
  const vistos = new Map(); for (const a of relatorio.avisos) { const k = a.msg; if (!vistos.has(k)) vistos.set(k, { ...a, vezes: 0 }); vistos.get(k).vezes++; }
  relatorio.avisos = [...vistos.values()];
  fs.writeFileSync(path.join(__dirname, 'relatorio' + (filtro ? '-' + filtro : '') + '.json'), JSON.stringify(relatorio, null, 1));
  console.log('\n===== ' + relatorio.checagens + ' checagens · ' + relatorio.falhas.length + ' falhas · ' + relatorio.avisos.length + ' avisos · ' + relatorio.bloqueadas.length + ' chamadas bloqueadas');
  process.exit(relatorio.falhas.length ? 1 : 0);
})();
