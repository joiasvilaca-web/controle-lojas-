/* R-246 (11/12, Felipe): Serviços On Line no módulo Dashboard (compacto: entrou hoje/mês/ano, vias por processo, gráfico 12 meses). Substitui a R-245. */
module.exports = { casos: [
{ nome: 'R-246: Dashboard mostra Serviços On Line', bug: 'a seção foi parar no painel da Promoção em vez do módulo Dashboard', rodar: async ({ t, ler }) => {
  const d = ler('dashboard.html'), r = ler('reforma-admin.html');
  t.ok(/<div class="section" id="secServOnline"><\/div>/.test(d) && /if\(mostraFinanceiro\) renderServicosOnline\(\);/.test(d), 'seção ligada na Visão geral do Dashboard');
  t.ok(/o\.origem === "reforma"/.test(d) && /timeZone:"America\/Sao_Paulo"/.test(d), 'só vias do Serviço On Line, data de Brasília');
  t.ok(!/pmSvDesenhar|id="pnSv"/.test(r), 'saiu do painel da Promoção (R-245 substituída)');
  const bloco = d.slice(d.indexOf('const SOL_FIM'), d.indexOf('function renderServicosOnline'));
  const f = new Function('vgEhCanc', 'window', 'valorRecebidoDe', bloco + '; return solMetricas;')(x => x && (x.status === 'cancelado' || x.status === 'cancelada'), {}, o => (o.pagamentos || []).reduce((t, p) => t + p.valor, 0));
  const L = [ { status: 'aguardando', data: '2026-12-11', valorTotal: 100, pagamentos: [{ valor: 40 }] }, { status: 'em_producao', data: '2026-12-02', valorTotal: 50 }, { status: 'entregue', data: '2026-03-10', valorTotal: 30 }, { status: 'cancelado', data: '2026-12-11', valorTotal: 999 }, { status: 'pronto', data: '2025-12-20', valorTotal: 10 } ];
  const m = f(L, '2026-12-11');
  t.igual(m.dia.n, 1, 'hoje: 1 via (cancelada não conta)'); t.igual(m.dia.v, 100, 'hoje: R$ 100'); t.igual(m.dia.pago, 40, 'hoje: pago R$ 40'); t.igual(m.entregues, 1, 'entregue (total) aparece');
  t.igual(m.mes.n, 2, 'mês: 2'); t.igual(m.ano.n, 3, 'ano: 3'); t.igual(m.ano.v, 180, 'ano: R$ 180');
  t.igual(m.emAndamento, 3, 'em andamento: tira entregue e cancelada'); t.igual(m.proc.aguardando, 1, 'processo aprovado');
  t.igual(m.meses.length, 12, '12 meses'); t.igual(m.meses[11].k, '2026-12', 'último mês = atual'); t.igual(m.meses[11].n, 2, 'dez: 2'); t.igual(m.meses[0].k, '2026-01', 'primeiro = jan'); t.igual(m.meses[2].n, 1, 'mar: 1');
} },
] };
