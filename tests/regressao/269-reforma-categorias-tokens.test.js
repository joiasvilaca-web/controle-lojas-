/* 16/12 (redesign Bloco 4): as cores de categoria do Serviço On Line vêm do JS (hex inline). O CSS novo as troca por tokens por seletor de atributo,
   SEM mexer no JS. Trava: todo hex de categoria usado no JS tem mapeamento no adm-reforma.css (cor nova no JS sem mapa = fica fora do tema). */
module.exports = { casos: [
  { nome: 'Serviço On Line: todo hex de categoria do JS tem mapeamento em adm-reforma.css', bug: 'hex novo no JS ficava com cor fixa no tema escuro', rodar: async ({ t, ler }) => {
    const h = ler('reforma-admin.html'), css = ler('adm-reforma.css');
    const bloco = h.slice(h.indexOf('const OL_TAGS'), h.indexOf('const OL_TAGS') + 700) + h.slice(h.indexOf("const cor = { servico:"), h.indexOf("const cor = { servico:") + 200) + h.slice(h.indexOf("const cor = { nota_cancelar:"), h.indexOf("const cor = { nota_cancelar:") + 300);
    const usados = [...new Set((bloco.match(/#[0-9a-f]{6}/g) || []))];
    t.ok(usados.length >= 6, 'achou as cores de categoria: ' + usados.join(','));
    for (const c of usados) t.ok(css.includes('color:' + c + '"]') && css.includes('solid ' + c + '"]'), c + ' mapeado (texto e borda)');
    t.ok(/--t-cat-servico/.test(css) && /--t-cat-live/.test(css), 'tokens --t-cat-* definidos');
  } },
] };
