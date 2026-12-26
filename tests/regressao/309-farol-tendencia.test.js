/* 26/12 (Felipe, REGRAS.md R-103): botão Tendência ao lado do Farol do ouro. O Farol não muda; a tendência só consulta e só busca ao apertar. */
module.exports = { casos: [
  { nome: 'Na tela: painel fechado ao abrir, abre no toque, cabe no celular e não dá erro', bug: 'tendência abrindo sozinha ou estourando a tela', rodar: async ({ t, abrir }) => {
    let pedidos = 0;
    const tend = { ok: true, versao: 1, direcao: 'ALTA', precoAtual: 660, atualizadoEm: new Date().toISOString(), fontes: { historico: 'Yahoo Finance' },
      d7: { esperadoPct: 0.5, valor: 663.3, min: 652, max: 675, oscilacaoPct: 1.8 }, d30: null,
      fatores: [{ id: 'onca7', nome: 'Onça em dólar (7 dias)', pesoPct: 18, nota: 0.5, contribuicao: 0.09, efeito: 'ALTA', valor: '+1,5%' }],
      noticias: { resumo: '<img src=x onerror=window.__xss=1>', gatilhos: [{ id: 'fed', nome: 'Fed', situacao: '<b>corte</b>', efeito: 'ALTA', forca: 2, data: '2026-12-16', fonte: 'Reuters' }], eventos: [] },
      teste: { d7: { semanas: 50, comSinal: 30, acertoPct: 60, erroModeloPct: 1.5, erroSimplesPct: 1.6, ganhou: true }, d30: null } };
    const servidor = b => b.op === 'farol' ? { ok: true, versao: 3, atualizadoEm: new Date().toISOString(), precos: { ouroBRLg: 660 }, farol: 'ESPERAR', metricas: { atual: 660, ontem: 655, varDia: 0.76 } }
      : b.op === 'tendencia' ? (b.soCache ? { ok: true, vazio: true } : (pedidos++, tend)) : undefined;
    const p = await abrir('dashboard.html', { w: 360, h: 800, servidor });
    await p.waitForSelector('#vgFarol .farol-badge', { timeout: 15000 });
    t.igual(await p.locator('#vgFarol .farol-badge').textContent(), 'ESPERAR', 'farol mostra a resposta do servidor');
    t.ok(await p.locator('#vgTendPainel').isHidden(), 'painel fechado ao abrir');
    t.igual(pedidos, 0, 'nenhuma leitura completa antes do toque');
    t.ok(/Cotação de \d{2}\/\d{2}/.test(await p.locator('.vg-farol-info').textContent()), 'hora da cotação no cartão');
    await p.click('#vgTendBtn'); await p.waitForSelector('#vgTendPainel .farol-tempo');
    t.igual(pedidos, 1, 'uma leitura completa no toque');
    t.ok(/ALTA/.test(await p.locator('#vgTendBtn').textContent()) && /663,30/.test(await p.locator('#vgTendBtn').textContent()), 'botão mostra direção e valor');
    t.ok(await p.evaluate(() => !window.__xss && !document.querySelector('#vgTendPainel img') && document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'texto da IA não vira HTML e a tela não estoura');
    await p.click('#vgTendBtn');
    t.ok(await p.locator('#vgTendPainel').isHidden(), 'segundo toque fecha');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript');
  } },
  { nome: 'Farol continua igual e ganha o botão Tendência ao lado', bug: 'farol sem leitura de tendência', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/<div class="dash-sub">Ouro agora<\/div>/.test(d) && /<div class="dash-sub">Devo comprar ouro agora\?<\/div><span class="farol-badge farol-\$\{escapeHtml\(f\)\}">\$\{escapeHtml\(f\)\}<\/span>/.test(d), 'preço e resposta do farol como antes');
    t.ok(/op:"farol", forcar: !!forcar/.test(d), 'farol usa a mesma operação');
    t.ok(/id="vgTendBtn"/.test(d) && /Tendência próx\. 7 dias/.test(d) && /id="vgTendPainel"[^>]*hidden/.test(d), 'botão ao lado e painel fechado');
  } },
  { nome: 'Tendência só busca fora ao apertar; ao abrir a tela só lê o que já foi calculado', bug: 'gasto de IA a cada abertura do Painel', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/buscarTendencia\(\{ soCache:true \}\)/.test(d), 'abertura só com soCache');
    t.ok(/bt\.onclick = \(\)=>alternarTendencia\(\)/.test(d), 'leitura completa no clique');
    t.ok(/Só consulta: não gera compra nem lançamento/.test(d) && /estimativa/.test(d), 'aviso de consulta e de estimativa');
    t.ok(/Cotação de /.test(d) && /fonte: goldprice\.dev/.test(d) && /America\/Sao_Paulo/.test(d), 'hora (Brasília), variação e fonte no cartão');
  } },
  { nome: 'Texto vindo da IA e das fontes sai sempre escapado no painel', bug: 'HTML de notícia injetado na tela', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    const f = d.slice(d.indexOf('function tendenciaPainelHtml'), d.indexOf('function renderSecaoMargem'));
    t.ok(f.length > 500, 'função do painel existe');
    ['g.situacao', 'g.nome', 'x.nome', 'x.valor', 'nt.resumo', 'e.evento', 't.direcao'].forEach(c => t.ok(f.includes('escapeHtml(' + c + ')'), c + ' escapado'));
    t.ok(!/\$\{(g\.situacao|g\.fonte|nt\.resumo|e\.evento|x\.valor)\}/.test(f), 'nenhum campo de texto cru');
  } },
  { nome: 'Função mercado-ouro: farol intacto, tendência só para a gestão, sem inventar', bug: 'farol alterado ou tendência aberta', rodar: async ({ t, ler }) => {
    const s = ler('mercado-ouro.ts');
    t.ok(/if \(b\.op === "farol"\) \{/.test(s) && /c\.payload\.versao === 3/.test(s) && /if \(faixa <= 0\.35\) farolTecnico = "COMPRAR"; else if \(faixa >= 0\.70\) farolTecnico = "ESPERAR";/.test(s), 'regra do farol igual');
    t.ok(s.indexOf('if (nivel !== "diretoria" && nivel !== "gerente")') < s.indexOf('if (b.op === "tendencia")'), 'sessão e nível antes da tendência');
    t.ok(/if \(b\.soCache\) return json\(\{ ok: true, vazio: true \}\)/.test(s), 'soCache não busca fora');
    t.ok(/catch \(_e\) \{ return null; \}\s*\/\/ sem busca na web não há notícia: não inventa/.test(s), 'sem busca = sem notícia');
    const pesos = [...s.matchAll(/id: "\w+", nome: "[^"]+", peso: ([0-9.]+)/g)].map(m => Number(m[1]));
    t.ok(pesos.length === 9 && Math.abs(pesos.reduce((a, b) => a + b, 0) - 1) < 1e-9, 'nove fatores, pesos somam 1');
    t.ok(!/insert|\.delete\(|vendas|gastos|lancamentos/.test(s.slice(s.indexOf('v5 (26/12/2026) — TENDÊNCIA'))), 'tendência não grava compra nem lançamento');
  } },
] };
