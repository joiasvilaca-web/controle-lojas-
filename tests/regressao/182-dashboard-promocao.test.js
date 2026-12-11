/* R-247 (11/12, Felipe): Promoção no Dashboard — pagos hoje/mês/ano + situação fixa; Serviços On Line com processos fixos. */
module.exports = { casos: [
{ nome: 'R-247: Dashboard mostra Promoção (pagos por período, situação fixa)', bug: 'a Promoção não estava no Dashboard', rodar: async ({ t, ler }) => {
  const d = ler('dashboard.html');
  t.ok(/<div class="section" id="secPromoDash"><\/div>/.test(d) && /if\(ehGestaoDash\) renderPromoDash\(\);/.test(d), 'cartão Promoção só para a gestão');
  t.ok(/op:"admPedidos"/.test(d) && /senha: __gatewaySenha/.test(d), 'usa a API da Promoção com a sessão');
  t.ok((d.match(/\(fixo\)/g) || []).length >= 2, 'situação marcada como fixa (Promoção e Serviços On Line)'); t.ok(/kpiHtml\("Valor pago hoje", fmtMoeda\(m\.dia\.v\)/.test(d), 'valor pago em destaque');
  const bloco = d.slice(d.indexOf('const PROMO_ETAPAS'), d.indexOf('async function renderPromoDash'));
  const f = new Function(bloco + '; return promoMetricasDash;')();
  const fut = new Date(Date.now() + 3600e3).toISOString(), pas = new Date(Date.now() - 3600e3).toISOString();
  const L = [
    { status: 'pago', pagamento: { pagoEm: '2026-12-11T15:00:00Z', totalCobrado: 120 }, itens: [{ quantidade: 2 }] },
    { status: 'entregue', pagamento: { pagoEm: '2026-12-02T15:00:00Z' }, total: 60, itens: [{}] },
    { status: 'enviado', pagamento: { pagoEm: '2026-03-01T15:00:00Z' }, total: 50, itens: [{}] },
    { status: 'conferido', pagamento: { pagoEm: '2026-12-12T02:30:00Z' }, total: 10, itens: [{}] },
    { status: 'aguardando_pagamento', pagamento: { expiraEm: fut }, itens: [{}] },
    { status: 'reservado', pagamento: { expiraEm: pas }, itens: [{}] },
    { status: 'cancelado', pagamento: {}, itens: [{}] } ];
  const m = f(L, '2026-12-11');
  t.igual(m.dia.n, 2, 'hoje: 2 pagos (23h30 de Brasília ainda é dia 11)'); t.igual(m.dia.pecas, 3, 'hoje: 3 peças'); t.igual(m.dia.v, 130, 'hoje: R$ 130');
  t.igual(m.mes.n, 3, 'mês: 3'); t.igual(m.ano.n, 4, 'ano: 4');
  const e = Object.fromEntries(m.etapas.map(x => [x.k, x.n]));
  t.igual(e.aguardando, 1, 'aguardando: só a reserva valendo'); t.igual(e.pago, 1, 'falta nota'); t.igual(e.conferido, 1, 'falta etiqueta'); t.igual(e.enviado, 1, 'enviado');
  t.igual(e.entregue, 1, 'entregue aparece na situação'); t.igual(m.emAndamento, 4, 'em andamento não soma entregue nem cancelado'); t.igual(m.meses[11].n, 4, 'dez: 4 peças'); t.igual(m.meses[2].n, 1, 'mar: 1 peça');
} },
] };
