/* R-245 (11/12, Felipe): seção Serviços On Line no painel (contagem por dia/mês/ano + andamento fixo das vendas). */
module.exports = { casos: [
{ nome: 'R-245: painel mostra Serviços On Line com período e andamento fixo', bug: 'o painel só mostrava a promoção', rodar: async ({ t, ler }) => {
  const h = ler('reforma-admin.html');
  t.ok(/function pmSvMetricas\(lista, per\)/.test(h) && /async function pmSvDesenhar\(\)/.test(h) && /<div id="pnSv"><\/div>/.test(h) && /pmSvDesenhar\(\);\n\}/.test(h), 'seção ligada ao painel');
  t.ok(/per==='dia'[\s\S]*per==='mes'[\s\S]*per==='ano'/.test(h) && /\['dia','Hoje'\],\['mes','Este mês'\],\['ano','Este ano'\],\['tudo','Tudo'\]/.test(h), 'filtro dia/mês/ano/tudo');
  t.ok(/SV_ANDAMENTO = \[\['aprovado'[\s\S]*\['enviado'/.test(h) && !/SV_ANDAMENTO[^\n]*'entregue'/.test(h), 'andamento termina em Enviado: entregue sai da lista');
  t.ok(/timeZone:'America\/Sao_Paulo'/.test(h.slice(h.indexOf('function pmDiaBR'), h.indexOf('function pmQtd'))) && /pmDiaBR\(new Date\(Number\(p\.criadoEm\)\)/.test(h), 'dia em Brasília');
  // conta simulada
  const bloco = h.slice(h.indexOf('const SV_ANDAMENTO'), h.indexOf('async function pmSvDesenhar'));
  const pmDiaBR = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const f = new Function('pmDiaBR', bloco + '; return { pmSvMetricas };')(pmDiaBR);
  const agora = Date.now(), velho = agora - 400 * 86400000;
  const L = [ { status: 'os_gerada', criadoEm: agora, valor: 100, tipo: 'servico', id: 'a' }, { status: 'entregue', criadoEm: agora, valor: 50, tipo: 'fabricacao', id: 'b' }, { status: 'enviado', criadoEm: velho, valor: 30, tipo: 'servico', id: 'c' }, { status: 'novo', criadoEm: agora, id: 'd' }, { status: 'recusado', criadoEm: agora, id: 'e' } ];
  const m = f.pmSvMetricas(L, 'dia');
  t.igual(m.criados, 4, 'hoje: 4 pedidos'); t.igual(m.vendas, 2, 'hoje: 2 vendas'); t.igual(m.valor, 150, 'valor 150'); t.igual(m.perdidos, 1, '1 perdido'); t.igual(m.entregues, 1, '1 entregue');
  t.igual(m.andamento.length, 2, 'andamento fixo ignora período e tira entregue'); t.igual(m.andamento[0].id, 'c', 'mais antigo primeiro');
  t.igual(f.pmSvMetricas(L, 'tudo').criados, 5, 'tudo: 5');
} },
] };
