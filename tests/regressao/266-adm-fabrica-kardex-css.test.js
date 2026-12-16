/* 16/12 (redesign Bloco 4): o Kardex da Fábrica ganhou selo por tipo e quantidade +/−, só em CSS.
   Trava: cada tipo do NOMES_TIPO tem selo .b-<TIPO> no adm-fabrica.css; a Fábrica carrega os dois CSS; o JS do Kardex (badge b-${m.tipo}, .neg) segue igual. */
module.exports = { casos: [
  { nome: 'Fábrica: todo tipo de movimento do Kardex tem selo no adm-fabrica.css e o markup do Kardex segue igual', bug: 'tipo novo sem selo ficava sem cor / markup alterado quebraria o CSS', rodar: async ({ t, ler }) => {
    const h = ler('insumos.html'), css = ler('adm-fabrica.css');
    const m = h.match(/const NOMES_TIPO = \{([^}]*)\}/); t.ok(m, 'NOMES_TIPO existe');
    const tipos = [...m[1].matchAll(/([A-Z_]+)\s*:/g)].map(x => x[1]);
    t.ok(tipos.length >= 10, 'achou os tipos: ' + tipos.join(','));
    for (const tp of tipos) t.ok(css.includes('.b-' + tp), 'selo .b-' + tp + ' no adm-fabrica.css');
    t.ok(h.includes('class="badge b-${m.tipo}"'), 'markup do selo do Kardex preservado');
    t.ok(/Number\(m\.quantidade\)<0\?'neg':''/.test(h), 'classe .neg da quantidade preservada');
    t.ok(h.includes('data-rot="Quantidade"'), 'data-rot="Quantidade" preservado');
  } },
] };
