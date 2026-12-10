/* 30/11 (Felipe, REGRAS.md R-044): devolução de item — a forma de devolver não vem pré-escolhida (antes vinha CARTÃO e o crédito do cliente não era lançado; caso MC221V). */
module.exports = { casos: [
  { nome: 'Devolver item: "Escolha…" vazio, crédito do cliente como 1ª opção e trava sem forma', bug: 'CARTÃO vinha marcado e o crédito não voltava ao cliente', rodar: async ({ t, ler }) => {
    const v = ler('vendas.html'), o = ler('painel-ordens.html');
    t.ok(/<select id="dv_forma"><option value="" selected>Escolha…<\/option><option value="__credito">CRÉDITO DO CLIENTE/.test(v), 'Venda: sem forma pré-escolhida');
    t.ok(/<select id="do_forma" style="width:100%"><option value="" selected>Escolha…<\/option><option value="__credito">CRÉDITO DO CLIENTE/.test(o), 'Pedido: sem forma pré-escolhida');
    t.ok(/if\(!forma\)\{ showToast\('Escolha como devolver o valor/.test(v) && /if\(!forma\)\{ showToast\('Escolha como devolver o valor/.test(o), 'não deixa confirmar sem escolher');
  } },
] };
