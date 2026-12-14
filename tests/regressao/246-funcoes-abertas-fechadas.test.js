module.exports = { casos: [
 { nome: 'R-335: funções do banco só para o servidor; front-end nunca as chama', bug: 'online_reservar, online_liberar, promo_reservar, atendimento_agente_gatilho e credito_auditoria_registrar estavam abertas ao público (anon).', rodar: async ({ t }) => {
   const fs = require('fs'), path = require('path');
   const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'sql', 'r335-fechar-funcoes-abertas.sql'), 'utf8');
   for (const fn of ['online_reservar', 'online_liberar', 'promo_reservar', 'atendimento_agente_gatilho', 'credito_auditoria_registrar']) {
     t.ok(new RegExp('REVOKE EXECUTE ON FUNCTION public\\.' + fn + ' FROM public, anon, authenticated').test(sql), fn + ' fechada (REVOKE)');
     t.ok(new RegExp('GRANT EXECUTE ON FUNCTION public\\.' + fn + ' TO service_role').test(sql), fn + ' liberada só ao servidor');
     for (const h of fs.readdirSync(path.join(__dirname, '..', '..')).filter(x => x.endsWith('.html'))) {
       const src = fs.readFileSync(path.join(__dirname, '..', '..', h), 'utf8');
       t.ok(!new RegExp("\\.rpc\\(\\s*['\"]" + fn).test(src), h + ' não chama ' + fn + ' direto do navegador');
     }
   }
 } },
] };
