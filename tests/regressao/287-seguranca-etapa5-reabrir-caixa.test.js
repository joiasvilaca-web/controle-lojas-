/* R-372 (18/12, Felipe): reabrir caixa fechado fora da gestão só com autorização da gerência conferida no servidor. */
const { pegar } = require('../lib/ts-func');
function fakeAdmin(linhas) {
  return { from: () => {
    const f = []; let lim = 1e9;
    const q = {
      select: () => q, eq: (c, v) => { f.push(r => String(r[c]) === String(v)); return q; },
      gte: (c, v) => { f.push(r => r[c] >= v); return q; }, order: () => q, limit: n => { lim = n; return q; },
      insert: async row => { linhas.push(Object.assign({ id: linhas.length + 1, em: new Date().toISOString() }, row)); return { error: null }; },
      then: (ok, er) => Promise.resolve({ data: linhas.filter(r => f.every(fn => fn(r))).slice(0, lim), error: null }).then(ok, er),
    };
    return q;
  } };
}
module.exports = { casos: [
{ nome: 'R-372: autorização da gerência vale UMA vez, só para quem pediu, a mesma ação e o mesmo caixa', bug: 'reabrir caixa só pedia a senha na tela; chamando o servidor direto, qualquer vendedora reabria', rodar: async ({ t }) => {
  const agora = new Date().toISOString(), velho = new Date(Date.now() - 20 * 60000).toISOString();
  const linhas = [
    { id: 1, acao: 'autorizacao_gerencial', usuario_id: 'v1', registro_id: 'loja_mc:2026-12-18', em: agora, detalhe: { acao: 'reabrir_caixa', autorizadoPor: 'GERENTE' } },
    { id: 2, acao: 'autorizacao_gerencial', usuario_id: 'v1', registro_id: 'loja_mc:2026-12-17', em: velho, detalhe: { acao: 'reabrir_caixa' } },
    { id: 3, acao: 'autorizacao_gerencial', usuario_id: 'v1', registro_id: 'loja_rj:2026-12-18', em: agora, detalhe: { acao: 'editar_via_entregue' } },
  ];
  const { consumirAutorizacao } = pegar('db-gateway.ts', ['consumirAutorizacao'], { admin: fakeAdmin(linhas) });
  const v1 = { id: 'v1', nome: 'ANA', nivel: 'vendedora' }, v2 = { id: 'v2', nome: 'BIA', nivel: 'vendedora' };
  t.ok(!(await consumirAutorizacao(v2, 'reabrir_caixa', 'loja_mc:2026-12-18')), 'outra pessoa não usa a autorização da colega');
  t.ok(!(await consumirAutorizacao(v1, 'reabrir_caixa', 'loja_rj:2026-12-18')), 'autorização de outra ação não serve');
  t.ok(!(await consumirAutorizacao(v1, 'reabrir_caixa', 'loja_mc:2026-12-17')), 'autorização de mais de 15 min não vale');
  const a = await consumirAutorizacao(v1, 'reabrir_caixa', 'loja_mc:2026-12-18');
  t.ok(a && a.id === 1, 'autorização certa vale');
  t.ok(linhas.some(l => l.acao === 'autorizacao_usada' && l.detalhe.autorizacaoId === 1 && l.detalhe.autorizadoPor === 'GERENTE'), 'uso fica no Log com quem autorizou');
  t.ok(!(await consumirAutorizacao(v1, 'reabrir_caixa', 'loja_mc:2026-12-18')), 'a mesma autorização não vale duas vezes');
} },
{ nome: 'R-372: kvSet confere a autorização ao tirar o "fechado" de um caixa (fora da gestão)', bug: 'kvSet gravava o caixa reaberto sem conferir nada', rodar: async ({ t, ler }) => {
  const g = ler('db-gateway.ts'); const i = g.indexOf('if (op==="kvSet")'); const m = g.slice(i, i + 1400);
  t.ok(/\/\^caixa_fech:\/\.test\(String\(chave\)\) && !ehGestao\(user\)/.test(m), 'só caixa_fech e só fora da gestão (gestão reabre direto, como hoje)');
  t.ok(/estavaFechado && !\(novo && novo\.fechado===true\)/.test(m), 'só quando um caixa FECHADO deixaria de estar fechado (fechar continua livre)');
  t.ok(/consumirAutorizacao\(user, "reabrir_caixa", String\(chave\)\.slice\("caixa_fech:"\.length\)\)/.test(m), 'registro = loja:dia, o mesmo que a tela manda');
  t.ok(m.indexOf('consumirAutorizacao') < m.indexOf('.upsert('), 'confere ANTES de gravar');
  t.ok(/registroId: lojaId\+':'\+de/.test(ler('caixa.html')), 'a tela manda loja:dia como registro');
} } ] };
