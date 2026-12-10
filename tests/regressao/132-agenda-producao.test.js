/* 08/12 (Felipe, REGRAS.md R-194 "pode fazer"): a Agenda da fábrica mostra as Ordens de Produção que ocupam vaga (chip PRODUÇÃO n/vagas e lista no dia). */
const { carregarFuncao } = require('../lib/fake-supabase');
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
module.exports = { casos: [
  { nome: 'servidor: agendaMes devolve só ordens que ocupam vaga (inclui aguardando), para qualquer usuário do módulo', rodar: async ({ t }) => {
    const T = { gestao_config: [{ id: 'config', payload: { lojas: [{ id: 'loja_a', nome: 'A' }], users: [{ id: 'u1', nome: 'Dir', nivel: 'diretoria', senha: 'sess_d' }, { id: 'u2', nome: 'Ven', nivel: 'vendedora', lojas: ['loja_a'], senha: 'sess_v' }], funcionarios: [] } }],
      ordens_producao: [
        { id: 'o1', payload: { codigo: 'OP-001', status: 'aprovado', dataPrevista: '2026-12-21', itens: [{ descricao: '8 BRINCO F2,8 OURO 18K' }], criadoPor: 'Dir' } },
        { id: 'o2', payload: { codigo: 'OP-002', status: 'aguardando_lojas', dataPrevista: '2026-12-22', itens: [] } },
        { id: 'o3', payload: { codigo: 'OP-003', status: 'distribuido', dataPrevista: '2026-12-21', itens: [] } },
        { id: 'o4', payload: { codigo: 'OP-004', status: 'recusado', dataPrevista: '2026-12-21', itens: [] } }],
      painel_ordens_kv: [], insumos: [], produtos_estoque: [], agenda_tarefas: [] };
    const f = carregarFuncao('producao-api.ts', T, { rpc: {} });
    for (const senha of ['sess_d', 'sess_v']) { const r = await f.chamar({ op: 'agendaMes', params: {}, senha }); t.igual(r.status, 200, 'responde');
      t.igual(r.corpo.ordens.map(o => o.codigo).sort().join(), 'OP-001,OP-002', 'só as que ocupam vaga (não distribuída nem recusada)'); t.igual(r.corpo.vagasPorDia, 1, 'vagas por dia'); }
  } },
  { nome: 'tela: Agenda da fábrica mostra chip PRODUÇÃO e a lista no dia', rodar: async ({ t }) => {
    const h = ler('painel-ordens.html');
    t.ok(/agendaMes/.test(h) && /chipProd/.test(h) && />PRODUÇÃO</.test(h), 'chip no calendário'); t.ok(/Ordem de Produção \(fábrica\)/.test(h), 'lista no modal do dia');
  } },
] };
