module.exports = { casos: [
 { nome: 'R-340: via "Pagar depois" não entra no aviso "Sem pagamento lançado e com valor zerado"', bug: 'Vias JN271S, JV245P, JV240S, JV238S, JN260S e JV76P (pagar depois, sem pagamento ainda) apareciam no aviso vermelho.', rodar: async ({ t }) => {
   const fs = require('fs'), path = require('path'); const ler = f => fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8');
   const pega = (f, nome) => { const s = ler(f); const a = s.indexOf('function ' + nome + '('); const b = s.indexOf('\n', a); return s.slice(a, b); };
   for (const f of ['painel-ordens.html', 'dashboard.html', 'vendas.html']) {
     const fn = new Function(pega(f, 'semPagamentoLancado') + '; return semPagamentoLancado;')();
     t.ok(fn({ momentoPagamento: 'na_volta', itens: [{}], pagamentos: [] }) === false, f + ': pagar depois sem pagamento NÃO é aviso');
     t.ok(fn({ momentoPagamento: 'agora', itens: [{}], pagamentos: [] }) === true, f + ': pagamento na hora, zerado e sem pagamento, continua no aviso');
     t.ok(fn({ itens: [{}], pagamentos: [] }) === true, f + ': sem o campo, continua no aviso');
   }
 } },
] };
