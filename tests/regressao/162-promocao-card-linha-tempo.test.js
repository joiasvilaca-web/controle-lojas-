/* R-224 (10/12, Felipe): card do cliente com linha do tempo. */
module.exports = { casos: [
{ nome: 'R-224: linha do tempo no card e botão Ver card do cliente', bug: 'card só mostrava situação e rastreio, sem passo a passo', rodar: async ({ t, ler }) => {
  const h = ler('promo.html'), a = ler('promo-marcos.ts'), r = ler('reforma-admin.html');
  t.ok(/class="linha"/.test(h) && /Pagamento confirmado/.test(h) && /Nota fiscal emitida/.test(h) && /Etiqueta gerada/.test(h) && /Pedido postado nos Correios/.test(h) && /'Entregue'/.test(h), 'passos da linha do tempo');
  t.ok(/marcos/.test(a) && /promo-marcos/.test(h) && !/user\.nome|\.por\b/.test(a), 'função promo-marcos devolve só datas');
  t.ok(/Ver card do cliente/.test(r) && /\/promo(cao)?\?pedido=/.test(r), 'botão no painel');
} },
] };
