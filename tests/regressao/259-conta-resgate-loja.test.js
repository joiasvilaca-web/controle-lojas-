/* R-344 (15/12, Felipe): resgate da conta da cliente pela loja — só diretoria/gerente, documento conferido, histórico, sessões apagadas. */
module.exports = { casos: [
 { nome: 'R-344: servidor — resgate só gestão, com documento e motivo, limpa Google/provas/sessões', bug: 'resgate por vendedora, sem conferência, ou deixando Google/sessões antigas', rodar: async ({ t, ler }) => {
   const a = ler('online-api.ts');
   t.ok(/op === "contaBuscar" \|\| op === "contaResgatar"\) \{ if \(!\(user\.nivel === "diretoria" \|\| user\.nivel === "gerente"\)\)/.test(a), 'só diretoria e gerente');
   const i = a.indexOf('async function opConta'), f = a.slice(i, a.indexOf('R-344 RESGATE FIM', i));
   t.ok(/documentoConferido !== true/.test(f) && !/motivo\.length < 5/.test(f) && !/motivo = String/.test(f), 'exige documento conferido; sem campo motivo (15/12)');
   t.ok(/google_sub: null, google_email: null, google_em: null, provas/.test(f), 'desvincula o Google e zera as provas (fica só o contato novo)');
   t.ok(/via: "loja"/.test(f) && /from\("clientes_sessoes"\)\.delete\(\)\.eq\("conta_id", c\.id\)/.test(f), 'prova via loja e apaga todas as sessões');
   t.ok(/Resgate na loja por/.test(f) && /mascEmail\(c\.email\)/.test(f), 'histórico com quem, motivo e contato anterior mascarado');
   t.ok(/já pertence a outra conta/.test(f), 'não rouba contato de outra conta');
   t.ok(!/email: c\.email,|telefone: c\.telefone,/.test(f.slice(f.indexOf('contaBuscar'), f.indexOf('// contaResgatar'))), 'a busca só devolve contato mascarado');
 } },
 { nome: 'R-344: tela do resgate — só gestão, sem innerHTML com dado da cliente', bug: 'card visível para vendedora ou XSS pelo nome da cliente', rodar: async ({ t, ler }) => {
   const h = ler('reforma-admin.html'); const i = h.indexOf('function cfgResgate');
   const f = h.slice(i, h.indexOf('\n}\n', i));
   t.ok(/olApi\('contaBuscar'/.test(f) && /olApi\('contaResgatar'/.test(f) && /documentoConferido:true/.test(f), 'chama as duas ops e envia a conferência');
   t.ok(!/innerHTML/.test(f), 'nenhum dado da cliente vira HTML');
   t.ok(/Conferi o documento com foto/.test(f), 'caixa obrigatória do documento');
   const r = h.indexOf('function renderConfig'); t.ok(/!INIT\.gestao/.test(h.slice(r, r + 400)) && /cfgResgate\(box\)/.test(h.slice(r, i)), 'card só aparece para quem é gestão (renderConfig já bloqueia os outros)');
 } },
] };
