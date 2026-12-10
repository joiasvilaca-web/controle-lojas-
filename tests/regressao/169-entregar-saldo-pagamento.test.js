/* R-231 (10/12, Felipe): Entregar com saldo abre o Pagamento da via. */
module.exports = { casos: [
{ nome: 'R-231: Entregar com saldo vai para o pagamento', bug: 'entregar com saldo só mostrava aviso', rodar: async ({ t, ler }) => {
  const po = ler('painel-ordens.html');
  const fn = po.slice(po.indexOf('async function entregarGuiado'), po.indexOf('function abrirEscolhaStatus'));
  t.ok(/saldoRealDaOrdem\(ord\)/.test(fn) && /openEditModal\(ord\.id, false, true\)/.test(fn) && fn.indexOf('openEditModal') < fn.indexOf("trocarStatusOrdem(ord, 'entregue'"), 'saldo abre Pagamento antes da entrega');
} },
] };
