/* R-344 (15/12, Felipe): "Recuperar conta on line" dentro do cadastro do cliente, só diretoria/gerente, CPF preenchido, sem motivo, código ao e-mail novo. */
module.exports = { casos: [
{ nome: 'R-344: botão no cadastro do cliente — só gestão, CPF já preenchido, sem motivo, sem innerHTML com dado da cliente', bug: 'vendedora vendo o botão, ou dado da cliente virando HTML', rodar: async ({ t, ler }) => {
  const h = ler('index.html');
  t.ok(/nivel==='diretoria'\|\|currentUser\.nivel==='gerente'\)\)\?`<button[^`]*id="ccBtnContaOnline"/.test(h.replace(/\s/g, '')) || /id="ccBtnContaOnline"/.test(h) && /currentUser\.nivel==='gerente'\)\)\?`<button class="btn btn-ghost btn-sm" id="ccBtnContaOnline"/.test(h), 'botão só para diretoria e gerente');
  const f = h.slice(h.indexOf('function abrirRecuperarContaOnline'), h.indexOf('function openClienteModalCadastro'));
  t.ok(/\$\('rcCpf'\)\.value = onlyDigitsCli\(cli && cli\.cpf/.test(f) && /rcBuscar'\)\.click\(\)/.test(f), 'CPF já preenchido e busca automática');
  t.ok(!/motivo/i.test(f) && /op:'contaResgatar'/.test(f) && /etapa==='codigo'/.test(f) && /documentoConferido:true/.test(f), 'sem motivo; código ao e-mail novo; documento conferido');
  t.ok(!/innerHTML/.test(f.slice(f.indexOf("$('rcBuscar').addEventListener"))), 'resposta do servidor só por textContent');
} }
] };
