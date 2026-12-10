/* 08/12 (Felipe, REGRAS.md R-194): Ordem de Produção — vendedora solicita; gerente de cada OUTRA loja libera (a loja que pede não precisa);
 * loja rejeitada sai do pedido sem mexer em estoque; Fábrica cria e só a diretoria libera; dia cheio na agenda exige liberação da diretoria
 * (1 vaga/dia, configurável); 1 item por ordem; cliente interessado vira tarefa para a vendedora quando distribui. */
const { carregarFuncao } = require('../lib/fake-supabase');
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');

function cenario(){
  const T = {
    gestao_config: [{ id: 'config', payload: { lojas: [{ id: 'loja_a', nome: 'A', abreviacao: 'A' }, { id: 'loja_b', nome: 'B', abreviacao: 'B' }, { id: 'loja_c', nome: 'C', abreviacao: 'C' }],
      users: [{ id: 'u1', nome: 'Dir', nivel: 'diretoria', senha: 'sess_dir' }, { id: 'u2', nome: 'Ven', nivel: 'vendedora', lojas: ['loja_a'], senha: 'sess_ven' },
        { id: 'g_b', nome: 'GerB', nivel: 'gerente', lojas: ['loja_b'], senha: 'sess_gb' }, { id: 'g_c', nome: 'GerC', nivel: 'gerente', lojas: ['loja_c'], senha: 'sess_gc' },
        { id: 'u3', nome: 'Ofi', nivel: 'oficina', senha: 'sess_ofi' }], funcionarios: [], fator: { venda: { joiaVilacaOuro: 2600 } } } }],
    produtos_estoque: [{ id: 'm0', payload: { id: 'm0', nome: '8 BRINCO F2,8 OURO 18K', codigoInterno: 'PRD000012', tipoVenda: 'joiaVilacaOuro', fator: '2.8', estoquePorLoja: { loja_a: 1, loja_b: 2, loja_c: 3 } } }],
    ordens_producao: [], insumos_movimentos: [], estoque_movimentos: [], agenda_tarefas: [], painel_ordens_kv: [], clientes_cadastro: [],
    insumos: [{ id: 'ins_ouro750', ativo: true, payload: { categoria: 'metal', nome: 'OURO 18K', unidade: 'g' } }],
  };
  let n = 0; const f = carregarFuncao('producao-api.ts', T, { rpc: { proximo_codigo_op: () => ++n } });
  return { T, ch: (senha, op, params) => f.chamar({ op, params, senha }) };
}
const item = q => ({ produto: { tipo: 'BRINCO', metal: 'ouro', fator: 2.8 }, qtdPorLoja: q });

module.exports = { casos: [
  { nome: 'vendedora solicita: só as OUTRAS lojas precisam liberar (gerente de cada uma); a loja dela não', rodar: async ({ t }) => {
    const { T, ch } = cenario();
    const r = await ch('sess_ven', 'salvar', { dados: { dataPrevista: '2026-12-21', itens: [item({ loja_a: 2, loja_b: 1, loja_c: 1 })] } });
    t.igual(r.status, 200, 'vendedora pode solicitar'); const o = r.corpo.ordem; t.igual(o.status, 'aguardando_lojas', 'espera as gerentes');
    t.igual(Object.keys(o.aprovacoes).sort().join(), 'loja_b,loja_c', 'só B e C liberam; A (quem pediu) não');
    t.ok(T.agenda_tarefas.length >= 2, 'cada gerente recebe uma tarefa');
    t.igual((await ch('sess_gb', 'aprovarLoja', { id: o.id, lojaId: 'loja_c', aprovar: true })).status, 403, 'gerente de B não libera C');
    t.igual((await ch('sess_gb', 'aprovarLoja', { id: o.id, lojaId: 'loja_b', aprovar: true })).corpo.ordem.status, 'aguardando_lojas', 'falta C');
    t.igual((await ch('sess_gc', 'aprovarLoja', { id: o.id, lojaId: 'loja_c', aprovar: true })).corpo.ordem.status, 'aprovado', 'todas liberaram: segue para a Fábrica');
  } },
  { nome: 'rejeição tira a loja do pedido e não mexe no estoque; se todas rejeitam, a ordem é recusada', rodar: async ({ t }) => {
    const { T, ch } = cenario();
    const o = (await ch('sess_ven', 'salvar', { dados: { dataPrevista: '2026-12-21', itens: [item({ loja_a: 2, loja_b: 1, loja_c: 1 })] } })).corpo.ordem;
    t.igual((await ch('sess_gb', 'aprovarLoja', { id: o.id, lojaId: 'loja_b', aprovar: false })).status, 400, 'rejeitar exige motivo');
    await ch('sess_gb', 'aprovarLoja', { id: o.id, lojaId: 'loja_b', aprovar: false, motivo: 'sem espaço' });
    const f = (await ch('sess_gc', 'aprovarLoja', { id: o.id, lojaId: 'loja_c', aprovar: true })).corpo.ordem;
    t.igual(f.status, 'aprovado', 'segue sem a loja B'); const obt = (await ch('sess_dir', 'obter', { id: o.id })).corpo.ordem; t.ok(!obt.itens[0].qtdPorLoja.loja_b, 'B saiu do pedido');
    t.igual(T.produtos_estoque[0].payload.estoquePorLoja.loja_b, 2, 'estoque de B intacto'); t.igual(T.estoque_movimentos.length, 0, 'nenhum movimento de estoque');
    const o2 = (await ch('sess_ven', 'salvar', { dados: { dataPrevista: '2026-12-22', itens: [item({ loja_b: 1 })] } })).corpo.ordem;
    await ch('sess_gb', 'aprovarLoja', { id: o2.id, lojaId: 'loja_b', aprovar: false, motivo: 'não' }); t.igual((await ch('sess_dir', 'obter', { id: o2.id })).corpo.ordem.status, 'recusado', 'ninguém quer: recusada');
  } },
  { nome: 'Fábrica cria e só a diretoria libera; dia cheio exige a diretoria; vagas por dia configurável; 1 item por ordem', rodar: async ({ t }) => {
    const { T, ch } = cenario();
    const a = (await ch('sess_ofi', 'salvar', { dados: { dataPrevista: '2026-12-21', itens: [item({ loja_b: 1 })] } })).corpo.ordem; t.igual(a.status, 'aguardando_diretoria', 'Fábrica espera a diretoria');
    t.igual((await ch('sess_gb', 'aprovarDiretoria', { id: a.id, aprovar: true })).status, 403, 'gerente não libera pela diretoria');
    t.igual((await ch('sess_dir', 'aprovarDiretoria', { id: a.id, aprovar: true })).corpo.ordem.status, 'aprovado', 'diretoria libera');
    const b = (await ch('sess_gb', 'salvar', { dados: { dataPrevista: '2026-12-21', itens: [item({ loja_b: 1 })] } })).corpo.ordem; t.igual(b.status, 'aguardando_diretoria', 'dia 21 já tem 1 ordem (1 vaga): pede liberação de data');
    t.igual((await ch('sess_dir', 'proximaData', { a: '2026-12-21' })).corpo.data, '2026-12-22', 'sugere a próxima data livre');
    t.igual((await ch('sess_ven', 'salvarConfig', { vagasPorDia: 3 })).status, 403, 'só a diretoria muda as vagas');
    await ch('sess_dir', 'salvarConfig', { vagasPorDia: 2 });
    const g = () => ch('sess_gb', 'salvar', { dados: { dataPrevista: '2026-12-23', itens: [item({ loja_b: 1 })] } });
    t.igual((await g()).corpo.ordem.status, 'aprovado', 'com 2 vagas, a 1ª do dia 23 passa'); t.igual((await g()).corpo.ordem.status, 'aprovado', 'a 2ª também'); t.igual((await g()).corpo.ordem.status, 'aguardando_diretoria', 'a 3ª passa do limite: diretoria libera');
    t.igual((await ch('sess_dir', 'salvar', { dados: { itens: [item({ loja_b: 1 }), item({ loja_c: 1 })] } })).status, 400, '2 itens na mesma ordem: recusado');
  } },
  { nome: 'cliente interessado: ao distribuir, vira tarefa para a vendedora', rodar: async ({ t }) => {
    const { T, ch } = cenario();
    const o = (await ch('sess_dir', 'salvar', { dados: { dataPrevista: '2026-12-21', cliente: { id: 'c1', nome: 'Maria', telefone: '11999' }, itens: [item({ loja_a: 1 })] } })).corpo.ordem;
    t.igual(o.status, 'aprovado', 'diretoria cria já aprovada'); t.igual(o.cliente.nome, 'MARIA', 'guarda o cliente');
    await ch('sess_dir', 'status', { id: o.id, status: 'liberado_fabrica' });
    const iid = (await ch('sess_dir', 'obter', { id: o.id })).corpo.ordem.itens[0].id; await ch('sess_dir', 'conferir', { id: o.id, lojaId: 'loja_a', recebido: { [iid]: 1 } });
    const antes = T.agenda_tarefas.length; t.igual((await ch('sess_dir', 'status', { id: o.id, status: 'distribuido' })).status, 200, 'distribui');
    const tar = T.agenda_tarefas.slice(antes); t.ok(tar.some(x => /MARIA/i.test(x.titulo + x.descricao)), 'tarefa cita a cliente');
    await ch('sess_dir', 'status', { id: o.id, status: 'distribuido' }); t.igual(T.agenda_tarefas.length, antes + tar.length, 'não duplica a tarefa');
  } },
  { nome: 'tela: pop-up "já verificou nas lojas", aprovações das lojas/diretoria, cliente interessado e 1 item', rodar: async ({ t }) => {
    const h = ler('producao.html');
    t.ok(/já verificou nas lojas/i.test(h) && /popupVerificou/.test(h), 'pop-up antes de solicitar'); t.ok(/aprovarLoja/.test(h) && /aprovarDiretoria/.test(h), 'botões de liberação');
    t.ok(/clientesBuscar/.test(h) && /Cliente interessado/.test(h), 'cliente interessado'); t.ok(!/btnAddItem/.test(h), 'sem adicionar item'); t.ok(/salvarConfig/.test(h), 'vagas por dia');
  } },
] };
