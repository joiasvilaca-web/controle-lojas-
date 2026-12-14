/* 22/11 (Felipe): avaliação do ATENDIMENTO na 1ª mensagem (venda e pedido); Google só no pós-venda (venda) e no PEDIDO ENTREGUE,
 * que passa a receber o pós-venda sozinho no dia da entrega (modelo de Utilidade). */
const { pegar } = require('../lib/ts-func.js');
module.exports = { casos: [
  { nome: 'Link: Google só no pedido entregue', bug: 'Google aparecia já na 1ª abertura da via', rodar: async ({ t, ler }) => {
    const r = ler('retirada-terceiro.ts');
    t.ok(/google: promo \? googlePromo : \(tipo === "os" && via\.status === "entregue" \? li\.google : null\)/.test(r) && /googlePromo = promo && promoEntregue \?/.test(r), 'servidor só devolve o Google do pedido entregue');
    t.ok(/via\.status !== "abandonada",/.test(r), 'via abandonada não pede avaliação');
    const c = ler('ciente-via.js'), a = ler('avaliacao-via.js');
    t.ok(/else if\(a && a\.google && AV && AV\.soGoogle\) AV\.soGoogle\(ov, a, fim, chamar\);/.test(c) && /function soGoogle\(ov, a, fim(, chamar)?\)/.test(a), 'pedido entregue já avaliado: mostra só o Google (uma vez por aparelho)');
  } },
  { nome: 'Ordem das etapas: primeiro o Google, depois as estrelas do atendente', bug: 'Felipe pediu a ordem invertida', rodar: async ({ t, ler }) => {
    const a = ler('avaliacao-via.js');
    t.ok(/if\(direto\) etapaGoogle\(fim\); else etapaGoogle\(etapaEstrelas\);/.test(a), 'Google abre antes; estrelas depois');
    t.ok(/function etapaEstrelas\(\)\{/.test(a) && /      fim\(\);\n    \}\n    ov\.querySelector\('\[data-pular\]'\)/.test(a), 'estrelas fecha o fluxo');
    // 06/12 (Felipe): 5 estrelas → Google da loja da via na hora
    t.ok(/if\(!pulou && est===5 && o && o\.client/.test(a) && /so:'google'/.test(a) && /etapaGoogle\(fim\); return;/.test(a), '5 estrelas pede o Google na hora');
    t.ok(/so === "google"/.test(ler('get-order-status.ts')) && /AV\.etapas\(ov, a, chamar, fim, false, o\)/.test(ler('ciente-via.js')), 'link do Google vem da loja da via');
  } },
  { nome: 'Toque em Avaliar no Google fica no Histórico da via', bug: 'Histórico sem o registro do Google', rodar: async ({ t, ler }) => {
    const r = ler('retirada-terceiro.ts');
    t.ok(/if \(acao === "google"\)/.test(r) && /if \(l\.google\) \{ ev\.push/.test(r), 'servidor registra e o histórico mostra');
    t.ok(/chamar\(\{acao:'google'\}\)/.test(ler('avaliacao-via.js')) && /AV\.soGoogle\(ov, a, fim, chamar\)/.test(ler('ciente-via.js')), 'link avisa o servidor no toque');
  } },
  { nome: 'Robô: pós-venda do pedido no dia da entrega (só entregas a partir de 22/11)', bug: 'Google do pedido só 7 dias depois', rodar: async ({ t, ler }) => {
    const s = ler('acompanhamento-auto.ts');
    t.ok(/Number\(o\.recebidoEm\) >= POSVENDA_NA_ENTREGA_DESDE \|\| diasEntre\(diaDe\(Number\(o\.recebidoEm\)\), agora\.dia\) >= diasPV/.test(s), 'entrega nova sai no mesmo dia; antigas seguem os N dias');
    t.ok(/if \(it\.tipo === "posvenda" \|\| it\.tipo === "os_posvenda"\) return \{ nome: "pos_venda_garantia"/.test(s), 'modelo de garantia (Utilidade) com botão do Google');
  } },
] };
