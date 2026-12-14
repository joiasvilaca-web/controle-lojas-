module.exports = { casos: [
 { nome: 'R-336: Cadastro sem os botões antigos "Disponível no app — em vendas / em promoção"', bug: 'Os dois botões antigos conviviam com o bloco novo "APP — tudo num lugar só".', rodar: async ({ t }) => {
   const fs = require('fs'), path = require('path');
   const src = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
   t.ok(!/data-appm="venda"/.test(src) && !/data-appm="promocao"/.test(src), 'botões antigos removidos');
   t.ok(/id="pe_appTog"/.test(src), 'botão ligar/desligar (R-322) continua');
   t.ok(/pe_appTudo/.test(src), 'bloco "APP — tudo num lugar só" (R-333) continua');
   t.ok(/btnAppLote/.test(src), 'marcação em lote (R-318) continua');
 } },
] };
