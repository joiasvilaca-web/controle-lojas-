/* 16/12 (redesign Bloco 4 — ADM): o bloco usa adm-base.css (só padrões comuns) + um adm-<tela>.css por tela. Só visual.
   Trava: cada tela carrega seus CSS DEPOIS do <style> local, uma vez só; os arquivos só têm regras em html[data-ds],
   nenhum !important em display (o JS controla), nenhuma cor fixa (só tokens) e nenhuma tela ganha rolagem lateral no celular.
   Para cada tela nova do bloco, acrescente-a em TELAS (ordem = ordem dos <link>). */
const TELAS = {
  'producao.html': ['adm-base.css', 'adm-producao.css'],
  'controle-horas.html': ['adm-base.css', 'adm-horas.css'],
  'ficha-loja.html': ['adm-base.css', 'adm-ficha.css'],
  'inventario.html': ['adm-base.css', 'adm-inventario.css'],
  'inventario-os.html': ['adm-base.css', 'adm-inventario.css'],
  'gastos.html': ['adm-base.css', 'adm-financeiro.css'],
  'conciliacao.html': ['adm-base.css', 'adm-financeiro.css'],
  'os-terceirizada.html': ['adm-base.css', 'adm-terceiros.css'],
  'produtos-app.html': ['adm-base.css', 'adm-terceiros.css'],
  'marketing.html': ['adm-base.css', 'adm-marketing.css'],
  'insumos.html': ['adm-base.css', 'adm-fabrica.css'],
  'reforma-admin.html': ['adm-base.css', 'adm-reforma.css'],
  'transferencias-reposicoes.html': ['adm-base.css', 'adm-transferencias.css'],
};
const semEstouro = async (t, p, nome) => { const r = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); t.ok(r[0] <= r[1] + 1, `${nome}: página com ${r[0]}px numa tela de ${r[1]}px`); };
const partes = s => { const r = []; let d = 0, a = ''; for (const c of s) { if (c === '(') d++; if (c === ')') d--; if (c === ',' && !d) { r.push(a); a = ''; } else a += c; } r.push(a); return r; };
module.exports = { casos: [
  { nome: 'Redesign ADM: cada tela carrega seus CSS depois do <style> local, uma vez só', bug: 'css do bloco antes do estilo local (perde a cascata), repetido ou esquecido', rodar: async ({ t, ler }) => {
    for (const [f, css] of Object.entries(TELAS)) {
      const h = ler(f), fim = h.indexOf('</head>'), fimStyle = h.lastIndexOf('</style>', fim);
      let ant = fimStyle;
      for (const c of css) {
        const tag = `<link rel="stylesheet" href="${c}">`, i = h.indexOf(tag);
        t.ok(i > 0, f + ': link do ' + c);
        t.ok(i > ant && i < fim, f + ': ' + c + ' depois do <style> local (e na ordem) e antes do </head>');
        t.igual(h.split(`href="${c}"`).length - 1, 1, f + ': ' + c + ' uma vez só');
        ant = i;
      }
    }
  } },
  { nome: 'Redesign ADM: CSS do bloco só com regras html[data-ds], sem !important em display e sem cor fixa', bug: 'regra vazando para fora do design system ou escondendo lista controlada pelo JS', rodar: async ({ t, ler }) => {
    const arqs = [...new Set(['adm-base.css', ...Object.values(TELAS).flat()])];
    for (const a of arqs) {
      const css = ler(a).replace(/\/\*[\s\S]*?\*\//g, '');
      t.ok(!/display\s*:[^;}]*!important/i.test(css), a + ': sem !important em display');
      t.ok(!/#[0-9a-f]{3,8}\b/i.test(css.replace(/\[[^\]]*\]/g, '[]')), a + ': sem cor hex fixa (só tokens --t-*)');
      const seletores = []; css.replace(/(^|})\s*([^{}@]+)\{/g, (m, x, s) => { seletores.push(s.trim()); });
      const fora = seletores.filter(s => !/^(to|from|\d+%)$/.test(s) && partes(s).some(x => !/^html\[data-ds\]/.test(x.trim())));
      t.igual(fora.length, 0, a + ': seletores fora de html[data-ds]: ' + fora.slice(0, 3).join(' | '));
    }
  } },
  { nome: 'Redesign ADM: telas do bloco com os CSS aplicados e sem rolagem lateral no celular (claro e escuro)', rodar: async ({ t, abrir }) => {
    for (const f of Object.keys(TELAS)) for (const w of [320, 360, 390]) for (const escuro of [false, true]) {
      const p = await abrir(f, { w, h: 800, ls: escuro ? { vilaca_tema: 'escuro' } : null });
      t.ok(await p.evaluate(() => [...document.styleSheets].some(s => s.href && /adm-base\.css$/.test(s.href))), f + ': adm-base.css carregado @' + w);
      await semEstouro(t, p, f + ' @' + w + (escuro ? ' escuro' : ''));
    }
  } },
] };
