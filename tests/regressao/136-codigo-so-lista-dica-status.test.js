/* 08/12 (Felipe, REGRAS.md R-198): código só lista a via em Pedidos; erro de status na edição aponta o Mudar status. */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
module.exports = { casos: [
  { nome: 'Na lista de Pedidos o código/leitor não abre a edição da via (só lista)', bug: 'ao buscar pelo código a via abria já em edição', rodar: async ({ t }) => {
    const bv = ler('busca-vias.js');
    t.ok(/if \(!naTela && \(viaLeitor \|\| pareceCodigo\(texto\)\)\) \{/.test(bv), 'abertura automática só fora da lista na tela (Venda/Orçamento seguem)');
    t.ok(/opts\.aoDigitar\(texto\)/.test(bv), 'a lista da tela recebe o texto digitado');
    t.ok(!/a via abre sozinha\.'/.test(ler('painel-ordens.html').split('botaoExtra')[1] || ''), 'a dica de Pedidos não promete abrir sozinha');
  } },
  { nome: 'Barra de status na edição da via aponta o botão Mudar status', bug: 'vendedora tentava mudar status pela edição e ficava sem saída', rodar: async ({ t }) => {
    const po = ler('painel-ordens.html');
    t.ok(/const DICA_MUDAR_STATUS = ' Para mudar o status, use o botão MUDAR STATUS ao lado de Buscar pedido/.test(po), 'texto da dica');
    t.ok((po.match(/\+ DICA_MUDAR_STATUS/g) || []).length >= 4, 'dica nos 4 bloqueios de status da edição');
  } },
] };
