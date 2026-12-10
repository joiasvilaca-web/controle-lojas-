/* R-225 (10/12, Felipe): devolução em 7 dias com código reverso, conferência e estorno. */
module.exports = { casos: [
{ nome: 'R-225: devolução em 7 dias, valor só depois da conferência', bug: 'cliente não tinha como devolver pelo card', rodar: async ({ t, ler }) => {
  const f = ler('promo-devolucao.ts'), h = ler('promo.html'), a = ler('reforma-admin.html');
  t.ok(/PRAZO_DIAS = 7/.test(f) && /prepostagem\/v1\/prepostagens/.test(f) && /remetente: \{ nome: cli\.nome/.test(f), 'prazo de 7 dias e pré-postagem com o cliente como remetente');
  t.ok(/Só devolve o dinheiro depois da conferência OK/.test(f) && /admCancelar/.test(f) && !/credito|crédito de/i.test(f.replace(/NÃO gera crédito|não gera crédito/g, '')), 'dinheiro só após conferência, via cancelamento (sem crédito)');
  t.ok(/Não aceitamos/.test(h) && /Gerar código de postagem/.test(h) && /promo-devolucao/.test(h) && /devForm/.test(h), 'aviso e botão Devolver no card');
  t.ok(/data-pmdev="reemb"/.test(a) && /Conferência OK/.test(a) && /Peça chegou na loja/.test(a), 'painel: receber, conferir e devolver dinheiro');
  t.ok(/user\.nivel === \"diretoria\" \|\| user\.nivel === \"gerente\"/.test(f), 'só gestão mexe');
} },
] };
