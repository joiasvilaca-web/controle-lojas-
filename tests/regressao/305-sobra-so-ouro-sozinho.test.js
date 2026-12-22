/* 22/12 (Felipe, REGRAS.md R-390): crédito de sobra só nasce se o OURO paga SOZINHO. Ouro com cartão/Pix/dinheiro junto não pode passar do total
   (o cartão cobre só o que falta, com os 20%); o valor do cartão é automático (campo somente leitura). */
const fs = require('fs'), path = require('path');
const lerFonte = f => fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8');
module.exports = { casos: [
  { nome: 'Sobra de ouro: só com ouro sozinho; ouro + cartão/Pix passando do total NÃO vira crédito', bug: 'ouro + cartão deixava sobra virar crédito do cliente (JN186P)', rodar: async ({ t, abrir }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      const cfg = { formasPagamento: [{ id: 'f_ouro', nome: 'OURO - TROCA', ouro: true }, { id: 'f_cartao', nome: 'CARTÃO', cartao: true }, { id: 'f_pix', nome: 'PIX' }] };
      const E = (pags, total) => OuroPag.excesso(pags, total, cfg);
      return {
        sozinho: E([{ formaId: 'f_ouro', valor: 1000 }], 800),
        ouroCartao: E([{ formaId: 'f_ouro', valor: 700 }, { formaId: 'f_cartao', valor: 240 }], 800),
        ouroPix: E([{ formaId: 'f_ouro', valor: 500 }, { formaId: 'f_pix', valor: 400 }], 800),
        exato: E([{ formaId: 'f_ouro', valor: 500 }, { formaId: 'f_cartao', valor: 360 }], 800),
      };
    });
    t.ok(r.sozinho.ex === 200 && r.sozinho.ok === true, 'ouro sozinho acima do total: sobra vira crédito');
    t.ok(r.ouroCartao.ex > 0 && r.ouroCartao.ok === false, 'ouro + cartão acima do total: bloqueado, sem crédito');
    t.ok(r.ouroPix.ex > 0 && r.ouroPix.ok === false, 'ouro + Pix acima do total: bloqueado, sem crédito');
    t.ok(r.exato.ex === 0, 'ouro + cartão fechando exato: sem sobra');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
  } },
  { nome: 'Cartão: valor automático (somente leitura) e mensagem explica a regra, na Venda e no Pedido', rodar: async ({ t }) => {
    for (const f of ['vendas.html', 'painel-ordens.html']) {
      const s = lerFonte(f);
      t.ok(/readonly title="Cartão: o sistema calcula o valor/.test(s), f + ': campo do cartão somente leitura');
      t.ok(/_pg\._auto = true; drawRows\(\); return;/.test(s), f + ': digitar no cartão volta ao valor automático');
      t.ok(/Só o ouro, pagando sozinho, pode passar do total/.test(s), f + ': mensagem explica a regra');
    }
  } },
] };
