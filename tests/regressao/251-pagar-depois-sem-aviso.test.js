module.exports = { casos: [
 { nome: 'R-340: aviso "Sem pagamento lançado" olha o valor dos itens', bug: 'Vias pagar depois COM valor (JN271S, JV245P, JV240S, JV238S, JN260S, JV76P) apareciam no aviso vermelho porque valorTotal fica vazio até pagar.', rodar: async ({ t }) => {
   const fs = require('fs'), path = require('path'); const ler = f => fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8');
   const pega = (f, nome) => { const s = ler(f); const a = s.indexOf('function ' + nome + '('); return s.slice(a, s.indexOf('\n', a)); };
   for (const f of ['painel-ordens.html', 'dashboard.html']) {
     const fn = new Function(pega(f, 'semPagamentoLancado') + '; return semPagamentoLancado;')();
     const it = v => ({ valorUnitario: v, quantidade: 1 });
     t.ok(fn({ momentoPagamento: 'na_volta', itens: [it(40)], pagamentos: [] }) === false, f + ': pagar depois com valor NÃO avisa');
     t.ok(fn({ momentoPagamento: 'na_volta', itens: [it(13000)], valorTotal: 0, pagamentos: [] }) === false, f + ': pagar depois com valor e total 0 NÃO avisa');
     t.ok(fn({ momentoPagamento: 'na_volta', itens: [it(0)], pagamentos: [] }) === true, f + ': pagar depois com valor zerado AVISA');
     t.ok(fn({ momentoPagamento: 'agora', itens: [it(0)], pagamentos: [] }) === true, f + ': na hora com valor zerado AVISA');
     t.ok(fn({ itens: [{ semCobranca: 'garantia', valorUnitario: 0 }], pagamentos: [] }) === false, f + ': garantia/cortesia fica fora do aviso');
   }
   t.ok(/function itensValorZeradoOs/.test(ler('painel-ordens.html')) && ler('painel-ordens.html').includes('validarValorItensOs(tempItensHolder'), 'bloqueio de via zerada (R-170) continua ao criar');
 } },
] };
