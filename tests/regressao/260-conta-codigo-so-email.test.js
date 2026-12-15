/* R-344 (15/12, Felipe): código de entrada só por e-mail; resgate na loja sem motivo, com código enviado ao e-mail novo. */
module.exports = { casos: [
{ nome: 'R-344: entrada só por e-mail (sem WhatsApp/celular para código) e prova = e-mail da conta', bug: 'código indo por WhatsApp/celular ou prova gravada no contato digitado', rodar: async ({ t, ler }) => {
  const c = ler('online-conta.ts'); const j = ler('cli/conta.js');
  t.ok(!/canal === "whatsapp"/.test(c) && !/b\.canal/.test(c), 'servidor ignora pedido de canal');
  t.ok(/whatsapp: false, google/.test(c), 'config nunca oferece WhatsApp');
  t.ok(/código para o e-mail cadastrado/.test(c) && /const canal = "email"/.test(c), 'resposta neutra diz e-mail; canal fixo');
  t.ok(/if \(c\.tipo === "tel"\) return;/.test(c) && /if \(c\.tipo === "tel"\) continue;/.test(c), 'nunca envia código a celular');
  t.ok(/conta\.email \? \{ tipo: "email", v: String\(conta\.email\)/.test(c), 'prova gravada é a do e-mail da conta');
  t.ok(!/id:'can'/.test(j) && !/canal:can/.test(j), 'tela sem seletor de canal');
} },
{ nome: 'R-344: resgate na loja — sem motivo; código vai ao e-mail novo e a loja digita para confirmar', bug: 'resgate aplicado sem provar o e-mail novo, ou exigindo motivo', rodar: async ({ t, ler }) => {
  const f = ler('online-api.ts'); const h = ler('reforma-admin.html');
  t.ok(!/Escreva o motivo/.test(f) && /etapa: "codigo"/.test(f) && /emailCodigoResgate\(email, codigo\)/.test(f), 'envia código ao e-mail novo');
  t.ok(/cod\.length !== 6/.test(f) && /tentativas: t0 \+ 1/.test(f) && /usado: true/.test(f), 'código de 6 dígitos, tentativas contadas, uso único');
  t.ok(!/Motivo \(ex\./.test(h) && /Enviar código ao e-mail/.test(h) && /codigo:cd\.value/.test(h), 'card sem motivo, com campo do código');
  t.ok(!/codigo: codigo/.test(f.slice(f.indexOf('etapa: "codigo"'), f.indexOf('etapa: "codigo"') + 200)), 'o código nunca volta na resposta');
} }
] };
