/* 07/12 (Felipe, REGRAS.md R-186): orçamento do Serviço On Line vinculado à via presencial (Pedido/Venda), código P/S/V + APP. */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
function carregar(){ const w = {}; new Function('window', 'document', ler('orcamento-online.js'))(w, {}); return w.OrcOnline; }
module.exports = { casos: [
  { nome: 'Código da via: P (Fabricação/Aliança), S (resto), V (venda), APP colado no fim', bug: 'via do app sem identificação / letras trocadas', rodar: async ({ t }) => {
    const O = carregar();
    t.ok(O.letraPedido('Aliança') === 'P' && O.letraPedido('FABRICAÇÃO') === 'P', 'aliança e fabricação = P');
    t.ok(['Conserto','Cravação','Gravação','Banho','Relógio','Ourivesaria'].every(n => O.letraPedido(n) === 'S'), 'resto = S');
    t.ok(O.codigo('JN461P', 'S', true) === 'JN461SAPP', 'JN461SAPP');
    t.ok(O.codigo('JN458', 'P', true) === 'JN458PAPP', 'JN458PAPP');
    t.ok(O.codigo('JN460V', 'V', true) === 'JN460VAPP', 'JN460VAPP');
    t.ok(O.codigo('JN459', 'S', false) === 'JN459S', 'sem app: só a letra');
  } },
  { nome: 'Pedido e Venda avisam do Serviço On Line, perguntam ao cliente e convertem', bug: 'cliente com orçamento on line passava despercebido', rodar: async ({ t }) => {
    const po = ler('painel-ordens.html'), vd = ler('vendas.html');
    t.ok(/orcamento-online\.js/.test(po) && /orcamento-online\.js/.test(vd), 'módulo carregado nas duas telas');
    t.ok(/OrcOnline\.abertos\(__gatewaySenha, cliente\)/.test(po) && /avisarOnLineOuOrcamentos\(clienteFinal\)/.test(vd), 'aviso ao escolher o cliente');
    t.ok(/OrcOnline\.converter\(__gatewaySenha/.test(po) && /OrcOnline\.converter\(__gatewaySenha/.test(vd), 'converte nas duas telas');
    t.ok(/tabela:'vendas_pdv'/.test(vd) && /tabela:'ordens_servico'/.test(po), 'tabela da via correta');
    t.ok(/OrcOnline\.sincronizar\(__gatewaySenha, o\.id\)/.test(po), 'status da via completa a linha do tempo');
    t.ok(/ehCodigoDeVia[\s\S]{0,200}PSVO/.test(ler('index.html')), 'busca por código aceita APP');
  } },
  { nome: 'Via do Ciente (tela on line) segue o número da loja + letra + APP', bug: 'via do on line com numeração própria (APP12S)', rodar: async ({ t }) => {
    const v = ler('reforma-vinculo.ts'), a = ler('reforma-admin.html');
    t.ok(/renumerarViaCiente/.test(v) && /codigo_\$\{abrev\}_pedido/.test(v) && /\$\{abrev\}\$\{n\}\$\{letra\}APP/.test(v), 'servidor renumera: loja+número+letra+APP, mesma sequência do pedido');
    t.ok(/renumerarViaCiente/.test(a) && /reforma-vinculo/.test(a), 'tela chama a renumeração logo após o Ciente');
  } },
  { nome: 'Servidor: converterPresencial e sincronizarVia completam a linha do tempo', bug: 'linha do tempo do on line ficava parada', rodar: async ({ t }) => {
    const api = ler('reforma-vinculo.ts');
    t.ok(/abertosDoCliente/.test(api) && /converterPresencial/.test(api) && /sincronizarVia/.test(api), 'ops existem');
    t.ok(/"presencial"/.test(api) && /"convertido"/.test(api) && /via_pronto/.test(api) && /"entregue"/.test(api), 'eventos presencial/convertido/pronto/entregue');
  } },
] };
