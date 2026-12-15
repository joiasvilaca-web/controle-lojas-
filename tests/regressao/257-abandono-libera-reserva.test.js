/* R-347 (15/12, Felipe): a baixa ABANDONADA libera a reserva de estoque do pedido (a peça vai para a diretoria). */
module.exports = { casos: [
 { nome: 'R-347: abandono libera a reserva de estoque', bug: 'reserva ficava presa depois da baixa ABANDONADA', rodar: async ({ t, ler }) => {
   const h = ler('painel-ordens.html');
   const i = h.indexOf('async function aplicarAbandonoOrdem');
   const f = h.slice(i, h.indexOf('EXCLUSÃO DE O.S.', i));
   t.ok(/estoqueApi\('liberar'[^)]*origemId: order\.id[^)]*motivo:'abandonada'/.test(f), 'chama liberar com motivo abandonada');
   t.ok(f.indexOf("estoqueApi('liberar'") > f.indexOf("order.status = 'abandonada'"), 'libera depois de marcar abandonada');
 } },
] };
