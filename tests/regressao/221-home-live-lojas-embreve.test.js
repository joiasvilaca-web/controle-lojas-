/* R-297/R-298/R-299 (12/12, Felipe): lojas, live com aviso opcional, categoria vazia e chave de retorno. */
module.exports = { casos: [ { nome: 'R-297..299: lojas sem endereço no cartão; aviso só de inscritos; Em breve; ligada=false', bug: 'aviso para quem não pediu ou tela sem volta', rodar: async ({ t, ler }) => {
  const j = ler('cli/home.js'), api = ler('online-api.ts'), pub = ler('online-public.ts'), sw = ler('sw.js');
  t.ok(/Em breve/.test(j) && /ligada === false|ligada===false/.test(j) && /location\.replace\('\/loja'\)/.test(j), 'Em breve e volta para a loja antiga');
  t.ok(/push_%/.test(api) && /home_push_estado/.test(api) && !/whatsapp|sendgrid|resend/i.test(api.slice(api.indexOf('async function avisarLive'), api.indexOf('async function avisarLive') + 2500)), 'aviso só a inscritos, uma vez, sem WhatsApp/e-mail');
  t.ok(/addEventListener\('push'/.test(sw) && /addEventListener\('fetch'/.test(sw), 'service worker tem push (aviso de live) e fetch (app instalável)');
  t.ok(/ligada: false/.test(pub) || /ligada:false/.test(pub), 'API devolve ligada:false');
} } ] };
