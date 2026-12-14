/* R-236 (10/12, Felipe): estatística de links conta a Promoção. */
module.exports = { casos: [
{ nome: 'R-236: clique no card, visita da página e quadro Promoção na estatística', bug: 'promoção fora das métricas', rodar: async ({ t, ler }) => {
  const f = ler('cartao-publico.ts'), p = ler('promo.html'), a = ler('reforma-admin.html');
  t.ok(/CHAVES_FIXAS = \[[^\]]*"promocao"[^\]]*\]/.test(f), 'chave promocao aceita');
  t.ok(/String\(params\.pagina\) === "promocao" \? "promocao"/.test(f) && /promoV/.test(f) && /promocao: \{ visitas: promoV\.n/.test(f), 'visita da promoção contada e devolvida');
  t.ok(/pagina:'promocao'/.test(p) && /op:'visita'/.test(p), 'promo.html registra visita');
  t.ok(/d\.promocao/.test(a) && /Promoção \(vilaca\.app\/promocao\)/.test(a), 'quadro Promoção no painel');
} },
] };
