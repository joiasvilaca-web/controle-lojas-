/* 08/12 (Felipe, REGRAS.md R-192): campo Controle de metal no cadastro (Ouro / Prata / Não controla metal). */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
module.exports = { casos: [
  { nome: 'cadastro: campo obrigatório com as 3 opções e gravado', rodar: async ({ t }) => {
    const s = ler('index.html');
    t.ok(/id="pe_controleMetal"/.test(s) && /value="nenhum"/.test(s) && />Não controla metal</.test(s), 'select com Ouro, Prata e Não controla metal');
    t.ok(/Escolha o Controle de metal/.test(s) && /controleMetal: d\.controleMetal\|\|''/.test(s), 'bloqueia sem escolher e grava no cadastro');
  } },
  { nome: 'lançamento: o cadastro manda sobre o nome', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(500);
    const r = await p.evaluate(() => {
      produtosEstoque = [{ id: 'a', nome: 'SERVIÇO OURO X', controleMetal: 'nenhum' }, { id: 'b', nome: 'SERVIÇO Y', controleMetal: 'prata' }, { id: 'c', nome: 'SERVIÇO OURO Z' }];
      return { a: pesoMetalDoItem({ produtoEstoqueId: 'a', produto: 'SERVIÇO OURO X' }), b: pesoMetalDoItem({ produtoEstoqueId: 'b', produto: 'SERVIÇO Y' }), c: pesoMetalDoItem({ produtoEstoqueId: 'c', produto: 'SERVIÇO OURO Z' }), semA: semMetalDoItem({ produtoEstoqueId: 'a' }) };
    });
    t.igual(r.a, '', 'Não controla metal: sem metal mesmo com OURO no nome'); t.igual(r.semA, true, 'item marcado semMetal');
    t.igual(r.b, 'prata', 'cadastro prata vale'); t.igual(r.c, 'ouro', 'sem o campo (antigo) cai no nome');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'servidores respeitam semMetal', rodar: async ({ t }) => {
    for (const f of ['insumos-api.ts', 'inventario-vias.ts']) t.ok(/it\.semMetal\) return ""/.test(ler(f)), f + ' ignora item sem controle de metal');
  } },
] };
