/* 02/01/2027 — R-436 (auditoria, item 42): linha que falha na baixa do estoque não fica com a reserva presa para sempre. */
const { stripTypeScriptTypes } = require('node:module'); const vm = require('vm');
function montar(ler, estado) {
  const src = ler('estoque-api.ts');
  const ini = src.indexOf('if (b.op === "baixar") {') + 'if (b.op === "baixar") {'.length, fim = src.indexOf('if (b.op === "devolver") {');
  const corpo = src.slice(ini, src.lastIndexOf('}', fim));
  const js = stripTypeScriptTypes('async function baixar(b, tipo, origemId, nome){\n' + corpo + '\n}');
  const q = (tabela) => { const f = {}; let upd = null; const o = {
    select() { return o; }, update(v) { upd = v; return o; }, eq(c, v) { f[c] = v; return o; },
    maybeSingle: async () => ({ data: tabela === 'produtos_estoque' ? (estado.produtos.includes(f.id) ? { id: f.id } : null) : null, error: null }),
    then(ok) { const linhas = estado.reservas.filter(r => Object.keys(f).every(c => String(r[c]) === String(f[c])));
      if (upd) { linhas.forEach(r => Object.assign(r, upd)); return ok({ data: linhas.map(r => ({ id: r.id })), error: null }); }
      return ok({ data: linhas.map(r => ({ ...r })), error: null }); } }; return o; };
  const ctx = vm.createContext({ Number, String, Object, console, json: x => x, agoraIso: () => 'agora',
    admin: { from: q, rpc: async (n, p) => { estado.chamadas.push(p.p_produto_id); const e = estado.erro[p.p_produto_id]; if (e && e.vezes > 0) { e.vezes--; return { data: null, error: { message: e.msg } }; } return { data: 5, error: null }; } } });
  vm.runInContext(js + '\nthis.baixar = baixar;', ctx);
  return () => ctx.baixar({ tipoMovimento: 'VENDA_PEDIDO' }, 'os', 'os1', 'ANA');
}
const reservas = () => [{ id: 1, produto_id: 'pA', loja_id: 'l1', quantidade: 1, origem_tipo: 'os', origem_id: 'os1', status: 'ativa' }, { id: 2, produto_id: 'pB', loja_id: 'l1', quantidade: 1, origem_tipo: 'os', origem_id: 'os1', status: 'ativa' }];
module.exports = { casos: [
  { nome: 'Produto que não existe mais: a reserva é solta, as outras peças baixam', bug: 'a reserva voltava para ativa e ficava presa para sempre', rodar: async ({ t, ler }) => {
    const e = { reservas: reservas(), produtos: ['pA'], chamadas: [], erro: { pB: { vezes: 9, msg: 'produto pB não encontrado' } } };
    const r = await montar(ler, e)();
    t.ok(e.reservas[0].status === 'baixada' && r.saldos.pA.l1 === 5, 'a peça que existe é baixada');
    t.ok(e.reservas[1].status === 'liberada' && /não existe mais/.test(e.reservas[1].observacao), 'a reserva do produto apagado é solta');
    t.ok(r.ok === false && r.falhas.length === 1 && /reserva solta/.test(r.falhas[0]), 'a tela é avisada');
    t.igual(e.chamadas.filter(x => x === 'pB').length, 1, 'não tenta descontar de novo o que não existe');
  } },
  { nome: 'Erro passageiro: tenta mais uma vez e baixa', bug: 'uma falha de momento deixava a baixa pela metade', rodar: async ({ t, ler }) => {
    const e = { reservas: reservas(), produtos: ['pA', 'pB'], chamadas: [], erro: { pB: { vezes: 1, msg: 'tempo esgotado' } } };
    const r = await montar(ler, e)();
    t.ok(r.ok === true && e.reservas[1].status === 'baixada' && e.chamadas.filter(x => x === 'pB').length === 2, 'a segunda tentativa baixou');
  } },
  { nome: 'Erro que continua: a reserva volta para ativa (como antes) e a falha é informada', bug: '—', rodar: async ({ t, ler }) => {
    const e = { reservas: reservas(), produtos: ['pA', 'pB'], chamadas: [], erro: { pB: { vezes: 9, msg: 'banco fora' } } };
    const r = await montar(ler, e)();
    t.ok(r.ok === false && e.reservas[1].status === 'ativa' && /banco fora/.test(r.falhas[0]) && e.reservas[0].status === 'baixada', 'segura a peça para nova tentativa');
  } },
] };
