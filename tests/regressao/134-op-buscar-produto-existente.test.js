/* 08/12 (Felipe, REGRAS.md R-196): na Ordem de Produção o 1º passo é BUSCAR o produto "8" que já existe; só se não existir cadastra novo.
 * Produto existente: dados e fator ficam; ao lançar o peso de saída, só o peso do cadastro é atualizado. */
const { carregarFuncao } = require('../lib/fake-supabase');
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
function cenario(){
  const T = { gestao_config: [{ id: 'config', payload: { lojas: [{ id: 'loja_a', nome: 'A', abreviacao: 'A' }], users: [{ id: 'u1', nome: 'Dir', nivel: 'diretoria', senha: 'sess_dir' }], funcionarios: [], fator: { venda: { joiaVilacaOuro: 2600 } } } }],
    produtos_estoque: [{ id: 'm0', payload: { id: 'm0', nome: '8 BRINCO F2,8 OURO 18K', codigoInterno: 'PRD000012', tipoVenda: 'joiaVilacaOuro', fator: '2.8', peso: 1, categoriaId: 'cat_b', estoquePorLoja: { loja_a: 1 } } },
      { id: 'm9', payload: { id: 'm9', nome: '9 RELOGIO X', codigoInterno: 'PRD000099', estoquePorLoja: {} } }],
    ordens_producao: [], insumos_movimentos: [], estoque_movimentos: [], agenda_tarefas: [], painel_ordens_kv: [], clientes_cadastro: [],
    insumos: [{ id: 'ins_ouro750', ativo: true, payload: { categoria: 'metal', nome: 'OURO 18K', unidade: 'g' } }] };
  let n = 0; const f = carregarFuncao('producao-api.ts', T, { rpc: { proximo_codigo_op: () => ++n } });
  return { T, ch: (senha, op, params) => f.chamar({ op, params, senha }) };
}
module.exports = { casos: [
  { nome: 'produtoLista acha só os produtos "8" pelo nome/código e mostra o estoque', rodar: async ({ t }) => {
    const { ch } = cenario();
    const r = await ch('sess_dir', 'produtoLista', { busca: 'brinco f2,8' }); t.igual(r.status, 200, 'responde'); t.igual(r.corpo.produtos.length, 1, 'achou o brinco'); t.igual(r.corpo.produtos[0].estoque[0].qtd, 1, 'estoque da loja');
    t.igual((await ch('sess_dir', 'produtoLista', { busca: 'relogio' })).corpo.produtos.length, 0, 'produto que não é "8" não aparece');
    t.igual((await ch('sess_dir', 'produtoLista', { busca: 'PRD000012' })).corpo.produtos.length, 1, 'acha pelo código');
  } },
  { nome: 'ordem com produto existente (produtoId): não cria produto novo, fator e dados ficam, só o peso muda', rodar: async ({ t }) => {
    const { T, ch } = cenario();
    const o = await ch('sess_dir', 'salvar', { dados: { dataPrevista: '2026-12-21', itens: [{ produtoId: 'm0', qtdPorLoja: { loja_a: 2 }, pesoSaida: 6 }] } });
    t.igual(o.status, 200, 'salva'); t.igual(T.produtos_estoque.length, 2, 'não criou produto novo'); t.igual(o.corpo.ordem.itens[0].descricao, '8 BRINCO F2,8 OURO 18K', 'nome do cadastro');
    await ch('sess_dir', 'status', { id: o.corpo.ordem.id, status: 'em_producao' });
    const p = T.produtos_estoque.find(x => x.id === 'm0').payload; t.igual(p.peso, 3, 'peso do cadastro = 6 g ÷ 2 peças'); t.igual(p.fator, '2.8', 'fator permanece'); t.igual(p.categoriaId, 'cat_b', 'demais dados permanecem');
  } },
  { nome: 'tela: 1º busca o produto existente; cadastrar novo só por escolha', rodar: async ({ t }) => {
    const h = ler('producao.html');
    t.ok(/produtoLista/.test(h) && /1º Buscar o produto que já existe/.test(h), 'busca primeiro'); t.ok(/cadastrar produto novo/.test(h) && /data-novo/.test(h), 'opção de cadastrar novo'); t.ok(/Trocar produto/.test(h), 'trocar produto');
  } },
] };
