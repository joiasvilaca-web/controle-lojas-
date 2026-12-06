/* Página pública de links e cartão virtual: nada interno pode vazar e as rotas precisam existir. */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
module.exports = { casos: [
  { nome: 'vercel.json tem as rotas /cliente, /links e /:nome', rodar: async ({ t }) => {
    const v = JSON.parse(ler('vercel.json'));
    t.ok((v.rewrites || []).some(r => r.source === '/cliente' && r.destination === '/links.html'), 'rota /cliente');
    t.ok((v.rewrites || []).some(r => r.source === '/links' && r.destination === '/links.html'), 'rota /links');
    t.ok((v.rewrites || []).some(r => /^\/:nome/.test(r.source) && r.destination === '/cartao.html'), 'rota /:nome');
  } },
  { nome: 'cartao-publico não devolve dado interno', bug: 'cartão público não pode expor funcionário, e-mail, nível ou CPF', rodar: async ({ t }) => {
    const s = ler('cartao-publico.ts');
    ['funcionarioId', 'email', 'nivel', 'cpf', 'senha'].forEach(k => {
      const dentroDeRetorno = new RegExp('json\\(\\{[^}]*\\b' + k + '\\b', 'i').test(s);
      t.ok(!dentroDeRetorno, 'resposta pública não pode conter ' + k);
    });
    t.ok(!/acompanhar\.html\?id=/.test(s.split('op === "acompanhar"')[1].split('op === "clique"')[0]), 'acompanhar público não devolve o link do cartão completo (tem código de retirada)');
    t.ok(/Não encontramos nenhuma via em aberto com esses dados/.test(s), 'erro genérico do acompanhar');
    const ac = s.split('op === "acompanhar"')[1].split('op === "clique"')[0];
    t.ok(!/codigoRetirada|retirada_codigo|retirada_terceiro|wa\.me/.test(ac), 'acompanhar público não devolve código de retirada nem botão de WhatsApp');
    t.ok(/\(32\) 98830-7617/.test(ac), 'informa o número que enviou o link');
    t.ok(!/vendas_pdv/.test(ac), 'acompanhar lista só vias em aberto: nunca compras');
    t.ok(/FORA = \[[^\]]*entregue/.test(ac), 'acompanhar não lista via entregue');
  } },
  { nome: 'páginas públicas só falam com cartao-publico', rodar: async ({ t }) => {
    ['links.html', 'cartao.html'].forEach(f => {
      const s = ler(f);
      t.ok(s.includes('/functions/v1/cartao-publico'), f + ' usa cartao-publico');
      t.ok(!/db-gateway|gestao_config|localStorage|sessionStorage/.test(s), f + ' não toca em área interna');
    });
  } },
  // 06/12 (R-176): Felipe pediu "Acompanhar meu pedido" logo abaixo do Instagram da loja (antes de Serviços).
  { nome: 'Acompanhar meu pedido fica logo abaixo dos contatos (Instagram), antes de Serviços', rodar: async ({ t }) => {
    const s = require('fs').readFileSync(require('path').join(require('../lib/harness').RAIZ, 'links.html'), 'utf8');
    const a = s.indexOf('id="abrirAcomp"'), c = s.indexOf('d.contatos'), b = s.indexOf("<h2>Serviços</h2>");
    t.ok(c > 0 && c < a && a < b, 'contatos → Acompanhar → Serviços');
  } },
] };
