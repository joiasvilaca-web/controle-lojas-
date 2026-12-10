/* 01/12 (Felipe, REGRAS.md R-144; 08/12 R-193 troca descrição livre por produto do cadastro e deixa a Fábrica criar): ORDEM DE PRODUÇÃO (fábrica, tipo REPOSIÇÃO LOJAS). Sem valor; fora de caixa/gráficos/descontos; peso de saída baixa o insumo;
 * status aprovado → enviado p/ fábrica → em produção/pendência → liberado fábrica → distribuído (exige conferência das lojas); achada pelo código na busca do Pedido e na Oficina. */
const { carregarFuncao } = require('../lib/fake-supabase');

function cenario(){
  const T = {
    gestao_config: [{ id: 'config', payload: {
      lojas: [{ id: 'loja_a', nome: 'A', abreviacao: 'A' }, { id: 'loja_b', nome: 'B', abreviacao: 'B' }, { id: 'int', nome: 'Oficina', interna: true }],
      users: [
        { id: 'u1', nome: 'Dir', nivel: 'diretoria', senha: 'sess_dir' },
        { id: 'u2', nome: 'Ger', nivel: 'gerente', senha: 'sess_ger', lojas: ['loja_a'] },
        { id: 'u3', nome: 'Ofi', nivel: 'oficina', senha: 'sess_ofi' },
        { id: 'u4', nome: 'Ven', nivel: 'vendedora', senha: 'sess_ven', lojas: ['loja_a'] },
      ], funcionarios: [], fator: { venda: { joiaVilacaOuro: 2600, joiaVilacaPrata: 180 } } } }],
    produtos_estoque: [
      { id: 'm1', payload: { id: 'm1', nome: '8 BRINCO F1,0 OURO 18K', codigoInterno: 'PRD000010', tipoVenda: 'joiaVilacaOuro', categoriaId: 'cat_b', subcategoriaId: 'sub_o', fator: '1', precoVenda: 2600, estoquePorLoja: { loja_a: 5, loja_b: 5 } } },
      { id: 'm2', payload: { id: 'm2', nome: '8 PINGENTE F1,0 PRATA 925', codigoInterno: 'PRD000011', tipoVenda: 'joiaVilacaPrata', categoriaId: 'cat_p', subcategoriaId: 'sub_p', fator: '1', precoVenda: 180, estoquePorLoja: { loja_a: 5, loja_b: 5 } } },
    ], estoque_movimentos: [],
    ordens_producao: [], insumos_movimentos: [],
    insumos: [{ id: 'ins_ouro750', ativo: true, payload: { categoria: 'metal', nome: 'OURO 18K', unidade: 'g' } }],
  };
  let n = 0;
  const f = carregarFuncao('producao-api.ts', T, { rpc: { proximo_codigo_op: () => ++n } });
  const ch = (senha, op, params) => f.chamar({ op, params, senha });
  return { T, ch };
}
const dados = (extra) => Object.assign({ titulo: 'Natal', dataPrevista: '2026-12-21', itens: [
  { produto: { tipo: 'BRINCO', metal: 'ouro', fator: 2.8, complemento: 'ARGOLA' }, qtdPorLoja: { loja_a: 3, loja_b: 2 }, pesoSaida: 12.5 }] }, extra || {});

module.exports = { casos: [
  { nome: 'Cria OP-001 sem valor; só diretoria/gerente criam; vendedora não entra', bug: 'módulo novo precisa de acesso certo', rodar: async ({ t }) => {
    const { T, ch } = cenario();
    const c = await ch('sess_dir', 'salvar', { dados: dados() });
    t.igual(c.status, 200, 'diretoria cria'); t.igual(c.corpo.ordem.codigo, 'OP-001', 'código OP-001'); t.igual(c.corpo.ordem.status, 'aprovado', 'nasce aprovada');
    t.igual(c.corpo.ordem.totalPecas, 5, '3+2 peças'); t.ok(!('valor' in c.corpo.ordem) && !JSON.stringify(c.corpo.ordem).match(/valor|preco|desconto/i), 'sem campo de valor/preço/desconto');
    t.igual((await ch('sess_ger', 'salvar', { dados: dados() })).status, 200, 'gerente cria');
    const of = await ch('sess_ofi', 'salvar', { dados: dados({ dataPrevista: '2026-12-22' }) }); t.igual(of.status, 200, 'Fábrica cria (R-193)'); t.igual(of.corpo.ordem.status, 'aguardando_diretoria', 'ordem da Fábrica espera a diretoria (R-194)');
    t.igual((await ch('sess_ven', 'listar', {})).corpo.ordens.length, 0, 'vendedora só vê as que ela pediu (R-194)');
    t.igual((await ch('sess_ofi', 'listar', {})).status, 200, 'oficina vê');
    t.igual(T.insumos_movimentos.length, 0, 'aprovada não baixa insumo');
  } },
  { nome: 'Peso de saída baixa o insumo a partir de ENVIADO P/ FÁBRICA, acerta ao mudar o peso e devolve ao excluir', bug: 'peso tem de baixar o estoque de insumo', rodar: async ({ t }) => {
    const { T, ch } = cenario();
    const id = (await ch('sess_dir', 'salvar', { dados: dados() })).corpo.ordem.id;
    const r = await ch('sess_dir', 'status', { id, status: 'enviado_fabrica' });
    t.igual(r.status, 200, 'envia para a fábrica');
    const soma = () => Math.round(T.insumos_movimentos.filter(m => m.tipo === 'PECA_SAIDA' && m.os_id === id).reduce((s, m) => s + Number(m.quantidade), 0) * 10000) / 10000;
    t.igual(soma(), -12.5, 'baixou 12,5 g de ouro');
    const porLoja = l => Math.round(T.insumos_movimentos.filter(m => m.tipo === 'PECA_SAIDA' && m.os_id === id && m.loja_id === l).reduce((s, m) => s + Number(m.quantidade), 0) * 10000) / 10000;
    t.igual(porLoja('loja_a'), -7.5, 'loja A (3 de 5 peças) baixa 7,5 g'); t.igual(porLoja('loja_b'), -5, 'loja B (2 de 5 peças) baixa 5 g');
    t.ok(T.insumos_movimentos.every(m => m.local === 'oficina' && m.insumo_id === 'ins_ouro750'), 'sai da Oficina de cada loja');
    const ordem = (await ch('sess_dir', 'obter', { id })).corpo.ordem;
    ordem.itens[0].pesoSaida = 10;
    t.igual((await ch('sess_dir', 'salvar', { id, dados: Object.assign(dados(), { itens: ordem.itens }) })).status, 200, 'edita o peso');
    t.igual(soma(), -10, 'só a diferença é lançada (agora 10 g)');
    await ch('sess_ofi', 'status', { id, status: 'em_producao' }); t.igual(soma(), -10, 'mudar de status não duplica a baixa');
    t.igual((await ch('sess_ger', 'excluir', { id })).status, 403, 'gerente não exclui');
    t.igual((await ch('sess_dir', 'excluir', { id })).status, 200, 'diretoria exclui');
    t.igual(soma(), 0, 'excluir devolve o peso');
    t.igual(T.ordens_producao.length, 0, 'ordem apagada');
  } },
  { nome: 'Item com peso sem metal é recusado; quantidade por loja é obrigatória', bug: 'dados incompletos', rodar: async ({ t }) => {
    const { ch } = cenario();
    const semMetal = await ch('sess_dir', 'salvar', { dados: dados({ itens: [{ descricao: 'X', qtdPorLoja: { loja_a: 1 }, pesoSaida: 5 }] }) });
    t.igual(semMetal.status, 400, 'peso sem metal recusado');
    const semQtd = await ch('sess_dir', 'salvar', { dados: dados({ itens: [{ descricao: 'X', qtdPorLoja: {} }] }) });
    t.igual(semQtd.status, 400, 'sem quantidade recusado');
  } },
  { nome: 'Fluxo de status: Oficina só mexe em produção/pendência/liberado; DISTRIBUÍDO exige conferência de cada loja', bug: 'fluxo da fábrica', rodar: async ({ t }) => {
    const { ch } = cenario();
    const id = (await ch('sess_dir', 'salvar', { dados: dados() })).corpo.ordem.id;
    t.igual((await ch('sess_ofi', 'status', { id, status: 'distribuido' })).status, 403, 'Fábrica não distribui ordem aprovada'); t.igual((await ch('sess_ofi', 'status', { id, status: 'em_producao' })).status, 200, 'Fábrica começa a produzir direto da ordem aprovada (R-193)');
    await ch('sess_dir', 'status', { id, status: 'enviado_fabrica' });
    t.igual((await ch('sess_ofi', 'status', { id, status: 'distribuido' })).status, 403, 'Oficina não distribui');
    t.igual((await ch('sess_ofi', 'status', { id, status: 'pendencia' })).status, 400, 'pendência pede explicação');
    t.igual((await ch('sess_ofi', 'status', { id, status: 'pendencia', obs: 'falta pedra' })).status, 200, 'pendência com observação');
    t.igual((await ch('sess_ofi', 'status', { id, status: 'em_producao' })).status, 200, 'volta para em produção');
    t.igual((await ch('sess_ofi', 'status', { id, status: 'liberado_fabrica' })).status, 200, 'liberado fábrica');
    t.igual((await ch('sess_dir', 'status', { id, status: 'distribuido' })).status, 409, 'distribuído sem conferir é barrado');
    const rec = { }; (await ch('sess_dir', 'obter', { id })).corpo.ordem.itens.forEach(i => { rec[i.id] = i.qtdPorLoja.loja_a || 0; });
    t.igual((await ch('sess_ger', 'conferir', { id, lojaId: 'loja_b', recebido: {} })).status, 403, 'gerente só confere a própria loja');
    t.igual((await ch('sess_ger', 'conferir', { id, lojaId: 'loja_a', recebido: rec })).status, 200, 'gerente confere a loja dele');
    t.igual((await ch('sess_dir', 'status', { id, status: 'distribuido' })).status, 409, 'ainda falta a loja B');
    const recB = {}; (await ch('sess_dir', 'obter', { id })).corpo.ordem.itens.forEach(i => { recB[i.id] = (i.qtdPorLoja.loja_b || 0) - 1 < 0 ? 0 : (i.qtdPorLoja.loja_b || 0); });
    const cb = await ch('sess_dir', 'conferir', { id, lojaId: 'loja_b', recebido: recB });
    t.igual(cb.status, 200, 'diretoria confere a loja B');
    t.igual((await ch('sess_dir', 'status', { id, status: 'distribuido' })).status, 200, 'distribuído depois de conferir tudo');
  } },
  { nome: 'Fora dos números do negócio: OP não aparece nas tabelas de caixa/vendas/pedidos e a busca do Pedido a acha pelo código', bug: 'OP não pode interferir em gráficos, descontos nem caixa', rodar: async ({ t, ler }) => {
    const ap = ler('producao-api.ts'), ofi = ler('producao-oficina.ts'), bv = ler('busca-vias.js'), ix = ler('index.html'), ins = ler('insumos.html'), dash = ler('dashboard.html');
    t.ok(!/ordens_servico|vendas|caixa_|lancamentos/.test(ap.replace(/\/\/.*$/gm, '')), 'producao-api não toca em ordens_servico/vendas/caixa');
    t.ok(!/ordens_producao/.test(dash) && !/ordens_producao/.test(ler('caixa.html')) && !/ordens_producao/.test(ler('caixa-calc.js')), 'Dashboard, Caixa e caixa-calc não leem ordens_producao');
    t.ok(/buscarOP/.test(bv) && /producao-api/.test(bv) && /tipo === 'pedido' \? await buscarOP/.test(bv), 'busca de vias do Pedido também acha a OP');
    t.ok(/\^OP-\?\\d\+\$/.test(ix) && /abrirOrdemProducao/.test(ix), 'barra BUSCAR VIA / leitor abre a OP pelo código (OP-001)');
    t.ok(/producao-oficina/.test(ins) && /consumoVia:'baixa'/.test(ins) && /viaAtualizar:'atualizar'/.test(ins), 'Oficina lista, busca e dá baixa na OP como em uma via');
    t.ok(/producao:\{ ativo:true \}/.test(ix) && !/producao:\{ ativo:false \}/.test(ix) && !/producao:\{ ativo: nivel!=='vendedora' \}/.test(ix) && /CAIXA_SUBMODULOS|producao:\{ label:'Ordem de produção'/.test(ix), 'módulo em ADM: todos, inclusive vendedora (R-194, 08/12; antes vendedora não)');
  } },
  { nome: 'Oficina enxerga a OP como via: lista por status, acha por OP-001, muda status/peso e dá baixa de material na loja de origem', bug: 'Oficina precisa dar baixa na OP', rodar: async ({ t }) => {
    const { T, ch } = cenario();
    const id = (await ch('sess_dir', 'salvar', { dados: dados() })).corpo.ordem.id;
    await ch('sess_dir', 'status', { id, status: 'enviado_fabrica' });
    T.insumos.push({ id: 'ins_cobre', ativo: true, payload: { categoria: 'metal', nome: 'COBRE', unidade: 'g' } });
    T.insumos_movimentos.push({ id: 1, insumo_id: 'ins_cobre', loja_id: 'loja_a', local: 'oficina', tipo: 'COMPRA', quantidade: 100, valor_unit: 2 });
    const ofi = carregarFuncao('producao-oficina.ts', T, { fetch: async (url, o) => {
      const b = JSON.parse(o.body); const prod = carregarFuncao('producao-api.ts', T, { rpc: { proximo_codigo_op: () => 9 } });
      const r = await prod.chamar(b); return { ok: r.status < 400, status: r.status, json: async () => r.corpo };
    } });
    const co = (op, params) => ofi.chamar({ op, params, senha: 'sess_ofi' });
    const lista = await co('vias', { status: ['enviado_fabrica', 'em_producao', 'pendencia', 'oficina_pronto'] });
    t.igual(lista.corpo.vias.length, 1, 'OP enviada à fábrica aparece na lista da Oficina');
    t.igual(lista.corpo.vias[0].serviceTypeName, 'REPOSIÇÃO LOJAS', 'como tipo REPOSIÇÃO LOJAS');
    t.igual((await co('via', { codigo: 'op-1' })).corpo.via.codigoVia, 'OP-001', 'achada pelo código (op-1 → OP-001)');
    t.igual((await co('atualizar', { id, status: 'em_producao' })).status, 200, 'Oficina → em produção');
    const pr = await co('atualizar', { id, status: 'oficina_pronto', pesos: [{ idx: 0, saida: '11,5' }] });
    t.igual(pr.status, 200, 'Oficina → liberado fábrica com peso'); t.igual(pr.corpo.via.status, 'oficina_pronto', 'status volta mapeado');
    t.igual(Math.round(T.insumos_movimentos.filter(m => m.os_id === id && m.tipo === 'PECA_SAIDA').reduce((s, m) => s + Number(m.quantidade), 0) * 100) / 100, -11.5, 'peso informado pela Oficina acerta o saldo (11,5 g)');
    const b = await co('baixa', { osId: id, itens: [{ insumoId: 'ins_cobre', quantidade: 3 }] });
    t.igual(b.status, 200, 'baixa de material'); const m = T.insumos_movimentos.find(x => x.tipo === 'CONSUMO');
    t.ok(m && m.os_id === id && m.codigo_via === 'OP-001' && m.loja_id === 'loja_a' && Number(m.quantidade) === -3, 'CONSUMO de 3 g na Oficina da loja de origem, ligado à OP-001');
    t.igual((await co('baixa', { osId: id, itens: [{ insumoId: 'ins_cobre', quantidade: 500 }] })).status, 409, 'saldo insuficiente avisa (como na via)');
  } },
] };
