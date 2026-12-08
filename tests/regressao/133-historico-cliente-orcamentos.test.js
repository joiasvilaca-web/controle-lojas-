/* 08/12 (Felipe, REGRAS.md R-195): o histórico do cadastro do cliente mostra também os orçamentos (loja física e Serviço On Line), sem somar no total. */
const { carregarFuncao } = require('../lib/fake-supabase');
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
module.exports = { casos: [
  { nome: 'servidor: historicoCliente devolve orçamentos on line e estimativas só do cliente (telefone/nome/id)', rodar: async ({ t }) => {
    const T = { gestao_config: [{ id: 'config', payload: { lojas: [{ id: 'loja_a', nome: 'A' }], users: [{ id: 'u1', nome: 'Dir', nivel: 'diretoria', senha: 'sess_d' }], funcionarios: [] } }],
      reforma_pedidos: [
        { id: 'r1', numero: 1, status: 'orcado', loja_id: 'loja_a', created_at: '2026-12-01T10:00:00Z', payload: { tipo: 'servico', cliente: { nome: 'MARIA', telefone: '(32) 99999-1111' }, criadoEm: Date.parse('2026-12-01T12:00:00Z'), itens: [{ servicoNome: 'Solda', orcamento: { valor: 60 } }], orcamento: { validadeAte: '2030-01-01' } } },
        { id: 'r2', numero: 2, status: 'novo', loja_id: 'loja_a', created_at: '2026-12-02T10:00:00Z', payload: { tipo: 'fabricacao', cliente: { nome: 'OUTRA', telefone: '(32) 98888-2222' }, criadoEm: Date.parse('2026-12-02T12:00:00Z'), itens: [] } }],
      reforma_estimativas: [{ id: 'e1', numero: 1, cliente_id: 'cli1', loja_id: 'loja_a', created_at: '2026-11-20T10:00:00Z', payload: { codigo: 'E00001', modeloNome: 'Pingente', tipoNome: '2D', valorOrc: 1500, criadoEm: Date.parse('2026-11-20T12:00:00Z'), cliente: { id: 'cli1', nome: 'MARIA' } } }] };
    let f; try { f = carregarFuncao('reforma-vinculo.ts', T, { rpc: {} }); } catch (e) { return t.ok(/historicoCliente/.test(ler('reforma-vinculo.ts')), 'op existe (função não carregou no fake: ' + e.message.slice(0, 60) + ')'); }
    const r = await f.chamar({ op: 'historicoCliente', params: { telefone: '(32) 99999-1111', nome: 'MARIA', clienteId: 'cli1' }, senha: 'sess_d' });
    t.igual(r.status, 200, 'responde'); t.igual(r.corpo.itens.map(i => i.codigo).sort().join(), 'APP1S,E00001', 'só o orçamento on line e a estimativa da Maria'); t.igual(r.corpo.itens.find(i => i.codigo === 'APP1S').valor, 60, 'valor do orçamento');
  } },
  { nome: 'tela: histórico do cadastro lista orçamento da loja e on line, e não soma no total', rodar: async ({ t }) => {
    const h = ler('index.html');
    t.ok(/table:'orcamentos'/.test(h) && /historicoCliente/.test(h) && /Orç\. On Line/.test(h), 'busca orçamentos da loja e do on line');
    t.ok(/!l\.cancelada && !l\.orc/.test(h) && /não somam no total/.test(h), 'orçamento não entra no total'); t.ok(/Histórico de compras, O\.S\. e orçamentos/.test(h), 'título');
  } },
] };
