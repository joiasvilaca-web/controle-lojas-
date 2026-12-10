/* 08/12 (Felipe, REGRAS.md R-193): Ordem de Produção — item = produto do cadastro ("8 TIPO Ffator METAL" + complemento), criado na hora se não existir;
 * peso de saída ÷ peças vira o peso do cadastro; conferência da loja dá entrada sozinha no estoque; a Fábrica cria a ordem (já aprovada). */
const { carregarFuncao } = require('../lib/fake-supabase');
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');

function cenario(){
  const T = {
    gestao_config: [{ id: 'config', payload: { lojas: [{ id: 'loja_a', nome: 'A', abreviacao: 'A' }, { id: 'loja_b', nome: 'B', abreviacao: 'B' }],
      users: [{ id: 'u1', nome: 'Dir', nivel: 'diretoria', senha: 'sess_dir' }, { id: 'u3', nome: 'Ofi', nivel: 'oficina', senha: 'sess_ofi' }], funcionarios: [],
      fator: { venda: { joiaVilacaOuro: 2600 } } } }],
    produtos_estoque: [{ id: 'm1', payload: { id: 'm1', nome: '8 BRINCO F1,0 OURO 18K', codigoInterno: 'PRD000010', tipoVenda: 'joiaVilacaOuro', categoriaId: 'cat_b', subcategoriaId: 'sub_o', fator: '1', precoVenda: 2600, estoquePorLoja: { loja_a: 5, loja_b: 5 } } },
      { id: 'm0', payload: { id: 'm0', nome: '8 BRINCO F2,8 OURO 18K', codigoInterno: 'PRD000012', tipoVenda: 'joiaVilacaOuro', fator: '2.8', peso: 1, estoquePorLoja: { loja_a: 1, loja_b: 0 } } }],
    ordens_producao: [], insumos_movimentos: [], estoque_movimentos: [],
    insumos: [{ id: 'ins_ouro750', ativo: true, payload: { categoria: 'metal', nome: 'OURO 18K', unidade: 'g' } }],
  };
  let n = 0; const f = carregarFuncao('producao-api.ts', T, { rpc: { proximo_codigo_op: () => ++n } });
  return { T, ch: (senha, op, params) => f.chamar({ op, params, senha }) };
}
const libera = async (ch, id) => (await ch('sess_dir', 'aprovarDiretoria', { id, aprovar: true })).status;
const it = (produto, q, extra) => Object.assign({ produto, qtdPorLoja: q }, extra || {});

module.exports = { casos: [
  { nome: 'Fábrica cria; item novo cria o produto "8" clonando categoria/preço; existente é reaproveitado', rodar: async ({ t }) => {
    const { T, ch } = cenario();
    const c = await ch('sess_ofi', 'salvar', { dados: { dataPrevista: '2026-12-21', itens: [it({ tipo: 'BRINCO', metal: 'ouro', fator: 3.4, complemento: 'coração' }, { loja_a: 2 })] } });
    t.igual(c.status, 200, 'Fábrica cria'); t.igual(c.corpo.ordem.status, 'aguardando_diretoria', 'ordem da Fábrica espera a diretoria (R-194)');
    const novo = T.produtos_estoque.find(p => p.payload.nome === '8 BRINCO F3,4 OURO 18K CORAÇÃO');
    t.ok(novo, 'criou o produto com o nome montado'); t.igual(novo.payload.categoriaId, 'cat_b', 'copiou a categoria'); t.igual(novo.payload.precoVenda, 8840, 'preço = fator × valor do tipo (3,4 × 2600)');
    t.igual(novo.payload.estoquePorLoja.loja_a, 0, 'estoque nasce zerado');
    await ch('sess_ofi', 'salvar', { dados: { dataPrevista: '2026-12-22', itens: [it({ tipo: 'BRINCO', metal: 'ouro', fator: 2.8 }, { loja_b: 1 })] } }); t.igual(T.produtos_estoque.length, 3, 'o F2,8 já existia e não foi duplicado');
    t.igual((await ch('sess_ofi', 'salvar', { dados: { itens: [it({ tipo: 'BRINCO', metal: 'ouro', fator: 2.8 }, { loja_a: 1 }), it({ tipo: 'BRINCO', metal: 'ouro', fator: 3.4 }, { loja_a: 1 })] } })).status, 400, 'só 1 item por ordem (R-194)');
    t.igual(c.corpo.ordem.itens[0].insumoId, 'ins_ouro750', 'metal do item baixa o insumo certo sozinho');
    t.igual((await ch('sess_ofi', 'salvar', { dados: { itens: [{ descricao: 'texto livre', qtdPorLoja: { loja_a: 1 } }] } })).status, 400, 'item sem produto do cadastro é recusado');
    const b = await ch('sess_ofi', 'produtoBuscar', { tipo: 'BRINCO', metal: 'ouro', fator: 2.8 }); t.ok(b.corpo.existe, 'busca diz que já existe');
  } },
  { nome: 'Peso de saída ÷ peças vira o peso do cadastro (último produzido vale)', rodar: async ({ t }) => {
    const { T, ch } = cenario();
    const id = (await ch('sess_ofi', 'salvar', { dados: { itens: [it({ tipo: 'BRINCO', metal: 'ouro', fator: 2.8 }, { loja_a: 2, loja_b: 2 }, { pesoSaida: 10 })] } })).corpo.ordem.id; await libera(ch, id);
    await ch('sess_ofi', 'status', { id, status: 'em_producao' });
    t.igual(T.produtos_estoque.find(p => p.id === 'm0').payload.peso, 2.5, '10 g ÷ 4 peças = 2,5 g no cadastro'); t.igual(T.produtos_estoque.find(p => p.id === 'm0').payload.fator, '2.8', 'fator não muda');
    const o = (await ch('sess_dir', 'obter', { id })).corpo.ordem; o.itens[0].pesoSaida = 8;
    await ch('sess_dir', 'salvar', { id, dados: { itens: o.itens } });
    t.igual(T.produtos_estoque.find(p => p.id === 'm0').payload.peso, 2, 'nova ordem/peso troca pelo produzido (8 ÷ 4)');
  } },
  { nome: 'Conferência da loja dá entrada sozinha no estoque, sem duplicar', rodar: async ({ t }) => {
    const { T, ch } = cenario();
    const id = (await ch('sess_ofi', 'salvar', { dados: { itens: [it({ tipo: 'BRINCO', metal: 'ouro', fator: 2.8 }, { loja_a: 3, loja_b: 2 })] } })).corpo.ordem.id; await libera(ch, id);
    await ch('sess_ofi', 'status', { id, status: 'liberado_fabrica' });
    const o = (await ch('sess_dir', 'obter', { id })).corpo.ordem; const iid = o.itens[0].id;
    const r = await ch('sess_dir', 'conferir', { id, lojaId: 'loja_a', recebido: { [iid]: 3 } }); t.igual(r.status, 200, 'confere');
    t.igual(T.produtos_estoque.find(p => p.id === 'm0').payload.estoquePorLoja.loja_a, 4, 'estoque 1 + 3 recebidas'); t.igual(T.estoque_movimentos.length, 1, 'gravou o movimento');
    await ch('sess_dir', 'conferir', { id, lojaId: 'loja_a', recebido: { [iid]: 3 } }); t.igual(T.produtos_estoque.find(p => p.id === 'm0').payload.estoquePorLoja.loja_a, 4, 'conferir de novo não duplica');
    await ch('sess_dir', 'conferir', { id, lojaId: 'loja_a', recebido: { [iid]: 2 } }); t.igual(T.produtos_estoque.find(p => p.id === 'm0').payload.estoquePorLoja.loja_a, 3, 'corrigir a contagem acerta só a diferença');
    t.igual((await ch('sess_dir', 'excluir', { id })).status, 409, 'ordem que já deu entrada no estoque não se exclui');
  } },
  { nome: 'tela: item monta o nome (tipo, metal, fator, complemento) e mostra se já existe ou será criado', rodar: async ({ t }) => {
    const h = ler('producao.html');
    t.ok(/data-p="tipo"/.test(h) && /data-p="metal"/.test(h) && /data-p="fator"/.test(h) && /data-p="complemento"/.test(h), 'campos do produto');
    t.ok(/produtoBuscar/.test(h) && /será criado no cadastro/.test(h) && /já está no cadastro/.test(h), 'prévia do nome com checagem no cadastro');
  } },
] };
