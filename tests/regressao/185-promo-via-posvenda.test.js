/* R-253 (11/12, Felipe): venda do site manda a mesma mensagem da venda do PDV; pós-venda na entrega; sem avaliação do atendimento (só Google). */
module.exports = { casos: [
{ nome: 'R-253: mensagem da venda, pós-venda na entrega e só Google', bug: 'venda do site não tinha a via nem o pós-venda; o link pedia avaliação do atendimento', rodar: async ({ t, ler }) => {
  const a = ler('promo-api.ts'), r = ler('retirada-terceiro.ts'), v = ler('via.html');
  t.ok(/async function notificarCompra\(p: any, codigoVia: string, vendaId = ""\)/.test(a) && /notificarCompra\(\{ \.\.\.p, envio \}, codigoVia, vendaId\)/.test(a), 'aviso da compra recebe a venda');
  t.ok(/via\.html\?t=venda&id=/.test(a) && /Todas as informações da sua via podem ser visualizadas pelo link/.test(a) && /registro_tabela: vendaId \? "venda" : "promo"/.test(a), 'mesma mensagem da venda do PDV, com o link da via');
  t.ok(/async function processarPosVenda\(\)/.test(a) && /eq\("status", "entregue"\)/.test(a.slice(a.indexOf('async function processarPosVenda'))) && /registro_tabela: "posvenda", registro_id: String\(pg\.vendaId\)/.test(a) && /marcar: \{ tabela: "vendas_pdv", chave: "posvenda", posVenda: true \}/.test(a), 'pós-venda no modelo pos_venda_garantia ao entregar');
  t.ok(/\.is\("pagamento->>posVendaEm", null\)/.test(a) && /if \(h < 8 \|\| h >= 21\) return 0;/.test(a) && /!pg\.estorno/.test(a), 'uma vez por pedido, 8h–21h, sem estorno');
  const pl = a.slice(a.indexOf('async function processarLembretes'), a.indexOf('const pc = await promoConfig(); const lc'));
  t.ok(/processarPosVenda\(\)/.test(pl), 'pós-venda roda antes da chave dos lembretes (independe dela)');
  t.ok(/promo, pendente: !promo && !a && elegivel/.test(r) && /google: promo \? googlePromo/.test(r) && /promoEntregue = !!sp && sp\.status === "entregue"/.test(r), 'venda do site: sem avaliação do atendimento; Google só entregue');
  t.ok(/out\.via\.promo = \{ link: "https:\/\/vilaca\.app\/promocao\?pedido="/.test(r) && /Acompanhar o envio do meu pedido/.test(v) && /!data\.via\.promo && !window\.__rt/.test(v), 'via com botão do acompanhamento e sem código de retirada');
} },
] };
