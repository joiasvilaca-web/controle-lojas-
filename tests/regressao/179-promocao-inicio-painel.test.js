/* R-243 (11/12, Felipe): coluna Promoção no Início do Serviço On Line + Painel de métricas da promoção. */
module.exports = { casos: [
{ nome: 'R-243: Início mostra a Promoção e há painel de métricas', bug: 'a promoção não aparecia no Início e não havia números para acompanhar', rodar: async ({ t, ler }) => {
  const h = ler('reforma-admin.html');
  t.ok(/async function carregarAvisoPromo\(box\)/.test(h) && /carregarAvisoPromo\(box\)/.test(h) && /if\(!\(INIT && INIT\.gestao\)\) return;/.test(h), 'Início: coluna Promoção só para a gestão');
  t.ok(/data-pm-go="aguardando"|lin\('aguardando'/.test(h) && /lin\('nota'/.test(h) && /lin\('etiqueta'/.test(h) && /lin\('postar'/.test(h), 'Início: linhas Aguardando · Nota · Etiqueta · Postar');
  t.ok(/data-mt/.test(h) && /\['promo','Promoção'\]/.test(h) && /if\(pmVista==='painel'\) return pmPainel\(\);/.test(h), 'Painel › Métricas tem o botão Promoção (R-342)');
  t.ok(/function pmMetricas\(todos, promo, periodo\)/.test(h) && /recupValor/.test(h) && /autoCancel/.test(h) && /mediana/.test(h) && /porIndic/.test(h) && /horas\[pmHoraBR/.test(h), 'painel: conversão, tempo até pagar, lembretes, indicação, hora');
  t.ok(/timeZone:'America\/Sao_Paulo'/.test(h.slice(h.indexOf('function pmHoraBR'), h.indexOf('function pmQtd'))), 'horários do painel em Brasília');
  t.ok(/definirBadge|reformaResumo/.test(h) && !/pmApi\('admPedidos'\)[^;]*reformaResumo/.test(h), 'badge do card não foi alterado (R-183/R-188)');
} },
] };
