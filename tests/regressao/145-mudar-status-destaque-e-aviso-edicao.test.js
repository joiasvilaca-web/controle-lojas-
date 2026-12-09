/* R-207: botão Mudar status em destaque; vendedora/gerente que mexe no Status da edição recebe aviso e o campo volta. */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
module.exports = { casos: [
  { nome: 'botão Mudar status sai em destaque (classe dest) na busca de Pedidos', bug: '09/12: vendedora não achava o botão', rodar: async ({ t }) => {
    const b = ler('busca-vias.js'), p = ler('painel-ordens.html');
    t.ok(/\.bv-b\.dest\{background:#c2410c/.test(b), 'estilo de destaque');
    t.ok(/opts\.botaoExtra\.destaque \? ' dest'/.test(b), 'classe aplicada quando destaque');
    t.ok(/rotulo:'Mudar status', destaque:true/.test(p), 'Pedidos pede destaque');
  } },
  { nome: 'edição da via: vendedora/gerente que troca o Status é avisada e o campo volta', rodar: async ({ t }) => {
    const p = ler('painel-ordens.html');
    const m = p.match(/statusSel\.addEventListener\('change', \(\)=>\{\s*if\(\(currentUser\.nivel==='vendedora' \|\| currentUser\.nivel==='gerente'\)[^]*?MUDAR STATUS[^]*?\}\);/);
    t.ok(m, 'listener existe');
    t.ok(/statusSel\.value = order\.status/.test(m[0]), 'volta ao status da via');
    t.ok(/order\.status!=='rascunho'/.test(m[0]), 'rascunho fica de fora');
  } },
] };
