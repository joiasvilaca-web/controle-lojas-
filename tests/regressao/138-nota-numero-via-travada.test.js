/* R-200 — via paga/caixa fechado: botão que grava só o nº da nota. */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
module.exports = { casos: [
  { nome: 'botão Informar nº da nota na via só-leitura sem número', bug: 'vendedora não conseguia colocar o nº da nota (JN76P)', rodar: async ({ t }) => {
    const h = ler('painel-ordens.html');
    t.ok(/id="btnSoNota"/.test(h) && /somenteLeitura && !opts\.soPagamento && order\.emissaoNota==='sim' && !String\(order\.numeroNota/.test(h), 'botão só em via com nota e sem número');
    const i = h.indexOf("getElementById('btnSoNota')"), blk = h.slice(i, i + 700);
    t.ok(/replace\(\/\\D\/g,''\)/.test(blk) && /order\.numeroNota = n/.test(blk) && /addHistorico/.test(blk) && /saveOrders\(\)/.test(blk), 'só dígitos, histórico e grava');
    t.ok(!/order\.(valorTotal|pagamentos|itens|status)\s*=/.test(blk), 'não mexe em outro campo');
    t.ok(/bloqueioDiretoria\(order, currentUser, 'editar'/.test(h), 'R-045 continua valendo');
  } },
] };
