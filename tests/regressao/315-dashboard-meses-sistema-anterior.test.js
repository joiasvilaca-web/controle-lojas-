/* 28/12 (Felipe, REGRAS.md R-399): Dashboard › Mês e Ano somam os fechamentos mensais do sistema anterior, sem contar duas vezes. */
const cent = s => Number(String(s).replace(/[^\d,-]/g, '').replace(',', '.'));
const pag = (v, d) => [{ formaId: 'pix', valor: v, data: d }];
const vd = (id, loja, dia, v) => ({ id, payload: { id, codigoVia: id, lojaId: loja, data: dia, valorTotal: v, cliente: 'X', vendedora: 'Ana', itens: [], pagamentos: pag(v, dia) } });
const HIST = [{ mes: '2025-12', lojaId: 'loja_mc', bruto: 7000, devolucao: 0 }, { mes: '2026-01', lojaId: 'loja_mc', bruto: 1000, devolucao: 100 }, { mes: '2026-10', lojaId: 'loja_mc', bruto: 500, devolucao: 0 }, { mes: '2026-10', lojaId: 'loja_jn', bruto: 300, devolucao: 50 }];
const VENDAS = [vd('a', 'loja_mc', '2026-10-01', 90), vd('b', 'loja_mc', '2026-11-03', 200), vd('c', 'loja_jn', '2026-09-02', 40)];   // a = já está no fechamento de 10/2026; c = mês sem fechamento
const kpi = p => p.locator('#secVisaoGeral .vg-kpi.destaque').first();
/* só com os botões da tela: tipo de período e ◀ ▶ até chegar no rótulo pedido */
const ver = (p, per, rotulo) => p.evaluate(([per, rotulo]) => {
  const bp = () => document.getElementById('barraPeriodoG'), lbl = () => bp().querySelector('[data-nav-g="-1"]').nextElementSibling.textContent;
  bp().querySelector(`[data-per-g="${per}"]`).click();
  if (!rotulo) return lbl();
  bp().querySelector('[data-nav-g="0"]').click();
  for (let n = 0; n < 600 && lbl() !== rotulo; n++) bp().querySelector('[data-nav-g="-1"]').click();
  return lbl();
}, [per, rotulo]).then(async r => { await p.waitForTimeout(250); return r; });
module.exports = { casos: [
  { nome: 'diretoria: ano e mês somam o fechamento guardado; dia não; sem contar duas vezes', bug: 'Mês/Ano só mostravam o que foi lançado no app', rodar: async ({ t, abrir }) => {
    let buscas = 0, falhar = true;
    const p = await abrir('dashboard.html', { servidor: b => b.op === 'historicoLojas' ? (buscas++, falhar ? { error: 'x' } : { ok: true, ate: '2026-11', data: HIST }) : b.table === 'vendas_pdv' ? { ok: true, data: VENDAS, fim: true } : b.table === 'ordens_servico' ? { ok: true, data: [], fim: true } : undefined });
    await p.waitForSelector('#secVisaoGeral .vg-kpi.destaque', { timeout: 15000 });
    t.igual(buscas, 0, 'no Dia não busca');
    const num = async () => cent(await kpi(p).locator('.num').textContent());
    await ver(p, 'ano', '2026');
    t.ok(/Não deu para somar/.test(await kpi(p).textContent()), 'falha avisa na tela'); falhar = false;
    await p.click('#btnHistDeNovo'); await p.waitForSelector('#vgHistNota');
    t.igual(await num(), 900 + 500 + 250 + 200 + 40, 'ano 2026');
    const pz = await p.evaluate(() => [...document.querySelectorAll('#secGraficos .vg-card')].find(c => /Total líquido por loja/.test(c.textContent)).textContent);
    t.ok(/1\.600,00/.test(pz) && /290,00/.test(pz), 'pizza por loja soma igual: ' + pz);
    await ver(p, 'mes', 'outubro de 2026'); t.igual(await num(), 750, 'outubro só pelo fechamento');
    await ver(p, 'ano', '2025'); t.igual(await num(), 7000, 'ano só do sistema anterior');
    await ver(p, 'mes', 'novembro de 2026'); t.igual(await num(), 200, 'novembro só pelo app'); t.igual(await p.locator('#vgHistNota').count(), 0);
    await ver(p, 'mes', 'outubro de 2026'); t.ok(/01\/10/.test(await ver(p, 'dia')), 'mesmo mês, dia 1'); t.igual(await num(), 90, 'dia continua só com o app');
    await ver(p, 'ano', '2026'); await p.evaluate(() => { const c = document.querySelector('[data-loja-g="loja_mc"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(250);
    t.igual(await num(), 290, 'respeita a loja escolhida');
    t.igual(p.errosJs.length, 0, p.errosJs.join());
  } },
  { nome: 'gerente: só a loja dela no total; pizza do grupo sem contar duas vezes. Vendedora não busca', rodar: async ({ t, abrir }) => {
    const appLoja = (de, ate) => [['loja_mc', 'Marechal Center'], ['loja_jn', 'Jardim Norte']].map(([id, nome]) => ({ nome, liq: VENDAS.filter(v => v.payload.lojaId === id && v.payload.data >= de && v.payload.data <= ate).reduce((a, v) => a + v.payload.valorTotal, 0) }));
    for (const nivel of ['gerente', 'vendedora']) {
      let buscas = 0;
      const p = await abrir('dashboard.html', { servidor: b => b.op === 'historicoLojas' ? (buscas++, { ok: true, ate: '2026-11', data: HIST }) : b.op === 'login' || b.op === 'validarSessao' ? { ok: true, user: { id: 'u2', nome: 'GER', nivel, lojas: ['loja_mc'], permissoes: null } }
        : b.de && b.ate ? { lojas: appLoja(b.de, b.ate) } : b.table === 'vendas_pdv' ? { ok: true, data: VENDAS.filter(v => v.payload.lojaId === 'loja_mc'), fim: true } : b.table === 'ordens_servico' ? { ok: true, data: [], fim: true } : undefined });
      // caminho real: módulo dentro do app, login recebido por mensagem (é ele que traz as lojas da pessoa)
      await p.evaluate(nivel => { window.addEventListener('message', e => { if (e.data && e.data.type === 'ready') f.contentWindow.postMessage({ type: 'auth', user: { id: 'u2', nome: 'GER', nivel, lojas: ['loja_mc'], senha: 'sess_x' } }, '*'); });
        const f = document.createElement('iframe'); f.id = 'mod'; f.style.cssText = 'width:1200px;height:800px'; f.src = location.href; document.body.innerHTML = ''; document.body.appendChild(f); }, nivel);
      const fr = await (await p.waitForSelector('#mod')).contentFrame();
      await fr.waitForSelector('#secVisaoGeral .vg-kpi.destaque', { timeout: 15000, state: 'attached' });
      await ver(fr, 'ano', '2026'); await p.waitForTimeout(600);
      const total = cent(await kpi(fr).locator('.num').textContent());
      if (nivel === 'vendedora') { t.igual(buscas, 0, 'vendedora não busca'); t.igual(total, 290, 'vendedora como antes'); }
      else {
        t.igual(total, 900 + 500 + 200, 'gerente: só a loja dela');
        const pz = await fr.evaluate(() => [...document.querySelectorAll('#secGraficos .vg-card')].find(c => /Total líquido por loja/.test(c.textContent)).textContent);
        t.ok(/1\.600,00/.test(pz) && /290,00/.test(pz), 'pizza do grupo: ' + pz);
      }
      t.igual(p.errosJs.length, 0, p.errosJs.join());
    }
  } },
  { nome: 'servidor: só diretoria/gerente, só meses antes do automático', rodar: async ({ t, ler }) => {
    const s = ler('lancamentos-api.ts'), i = s.indexOf('b.op === "historicoLojas"'), op = s.slice(i, i + 900);
    t.ok(i > 0 && /if \(!gestor\) return json\(\{ error: "sem permissão" \}, 403\)/.test(op) && /\.eq\("tipo", "loja"\)\.lt\("mes", AUTO_DESDE\)/.test(op) && !/upsert|insert|delete|update/.test(op.slice(0, 750)));
    t.ok(/"TIRZA", "CAMILA"/.test(s) && /FOLHA_CATEG = \["SILVANO", "WLADISLAN"\]/.test(s), 'folha da v31 preservada');
  } },
] };
