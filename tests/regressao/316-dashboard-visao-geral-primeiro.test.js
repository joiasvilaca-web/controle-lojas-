/* 28/12 (Felipe, REGRAS.md R-400): na diretoria, a Visão geral é o primeiro item do Dashboard; nada some; gerente/vendedora seguem a R-356. */
module.exports = { casos: [
  { nome: 'diretoria: Visão geral é o primeiro bloco e o título vem antes do Farol; todos os blocos continuam', bug: 'Visão geral abaixo de outros cartões', rodar: async ({ t, abrir }) => {
    for (const [w, h] of [[1300, 900], [360, 800]]) {
      const gasto = { id: 'g1', payload: { id: 'g1', descricao: 'Luz', valor: 100, vencimento: '2026-01-05', pago: false, lojaId: 'loja_mc' } };
      const p = await abrir('dashboard.html', { w, h, servidor: b => b.table === 'gastos' ? { ok: true, data: [gasto], fim: true } : undefined });
      await p.waitForSelector('#secVisaoGeral .vg-kpi.destaque', { timeout: 15000 });
      if (process.env.FOTO) await p.screenshot({ path: process.env.FOTO + w + '.png', fullPage: true });
      const r = await p.evaluate(() => {
        const ids = ['secVisaoGeral', 'secContasHoje', 'secAlertasRH', 'secServOnline', 'secPromoDash', 'secInteligencia', 'secGraficos'];
        const pos = ids.map(i => [...document.querySelectorAll('*')].indexOf(document.getElementById(i)));
        const vg = document.getElementById('secVisaoGeral'), tit = [...vg.querySelectorAll('h2')][0], fa = document.getElementById('vgFarol');
        const y = e => e.getBoundingClientRect().top;
        const vis = [...document.querySelectorAll('#mainContent h2')].filter(e => e.offsetParent).sort((a, b) => y(a) - y(b))[0];
        return { pos, uma: ids.every(i => document.querySelectorAll('#' + i).length === 1), tit: tit.textContent, vis: vis.textContent, farolDepois: !!fa && y(fa) > y(vg.querySelector('.vg-kpi.destaque')), estoura: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
      });
      t.ok(r.uma && r.pos.every((v, i) => v > 0 && (!i || v > r.pos[i - 1])), 'todos os blocos, na ordem nova: ' + r.pos);
      t.igual(r.vis, 'Visão geral', 'primeiro título na tela'); t.igual(r.tit, 'Visão geral');
      t.ok(r.farolDepois, 'Farol abaixo dos números'); t.ok(!r.estoura, 'não estoura em ' + w);
      t.igual(p.errosJs.length, 0, p.errosJs.join());
    }
  } },
] };
