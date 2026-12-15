/* 15/12 (redesign Fase 3): o PDV usa o pdv.css compartilhado — só visual.
   Trava: cada tela do PDV carrega o pdv.css DEPOIS do <style> local; o arquivo só tem regras escopadas em html[data-ds],
   nunca !important em display (o JS controla), nenhuma cor fixa (só tokens) e a página não ganha rolagem lateral no celular. */
const TELAS = ['consulta-preco.html', 'caixa.html', 'orcamentos.html', 'vendas.html', 'painel-ordens.html'];
const semEstouro = async (t, p, nome) => { const r = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); t.ok(r[0] <= r[1] + 1, `${nome}: página com ${r[0]}px numa tela de ${r[1]}px`); };
module.exports = { casos: [
  { nome: 'Redesign PDV: telas carregam o pdv.css depois do <style> local', bug: 'pdv.css antes do estilo local (perde a cascata) ou esquecido', rodar: async ({ t, ler }) => {
    for (const f of TELAS) {
      const h = ler(f), i = h.indexOf('<link rel="stylesheet" href="pdv.css">'), fimStyle = h.lastIndexOf('</style>', h.indexOf('</head>'));
      t.ok(i > 0, f + ': link do pdv.css');
      t.ok(i > fimStyle && i < h.indexOf('</head>'), f + ': pdv.css depois do <style> local e antes do </head>');
      t.igual(h.split('href="pdv.css"').length - 1, 1, f + ': pdv.css uma vez só');
    }
  } },
  { nome: 'Redesign PDV: pdv.css só com regras html[data-ds], sem !important em display e sem cor fixa', bug: 'regra vazando para fora do design system ou escondendo lista controlada pelo JS', rodar: async ({ t, ler }) => {
    const css = ler('pdv.css').replace(/\/\*[\s\S]*?\*\//g, '');
    t.ok(!/display\s*:[^;}]*!important/i.test(css), 'sem !important em display');
    const semAtributos = css.replace(/\[[^\]]*\]/g, '[]');
    t.ok(!/#[0-9a-f]{3,8}\b/i.test(semAtributos), 'sem cor hex fixa (só tokens --t-*)');
    const seletores = []; css.replace(/(^|})\s*([^{}@]+)\{/g, (m, a, s) => { seletores.push(s.trim()); });
    const partes = s => { const r = []; let d = 0, a = ''; for (const c of s) { if (c === '(') d++; if (c === ')') d--; if (c === ',' && !d) { r.push(a); a = ''; } else a += c; } r.push(a); return r; };
    const fora = seletores.filter(s => !/^(to|from|\d+%)$/.test(s) && partes(s).some(x => !/^html\[data-ds\]/.test(x.trim())));
    t.igual(fora.length, 0, 'seletores fora de html[data-ds]: ' + fora.slice(0, 3).join(' | '));
  } },
  { nome: 'Redesign PDV: Consulta de preço com pdv.css aplicado e sem rolagem lateral no celular', rodar: async ({ t, abrir }) => {
    for (const w of [320, 360, 390]) {
      const p = await abrir('consulta-preco.html', { w, h: 800 });
      t.ok(await p.evaluate(() => [...document.styleSheets].some(s => s.href && /pdv\.css$/.test(s.href))), 'pdv.css carregado @' + w);
      await semEstouro(t, p, 'consulta-preco @' + w);
    }
  } },
] };
