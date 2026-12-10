/* R-213 (10/12, Felipe): botão "Em promoção" no produto — início/fim, desconto % ou valor final; fora da janela volta ao padrão. */
const path = require('path');
module.exports = { casos: [
  { nome: 'R-213: conta da promoção (vigente, agendada, vencida, finalizada)', bug: 'produto ficava preso no desconto do tipo, sem promoção temporária', rodar: async ({ t }) => {
    delete globalThis.PromoProduto; require(path.join(__dirname, '..', '..', 'promo-produto.js'));
    const P = globalThis.PromoProduto, ini = '2026-12-10T08:00:00-03:00', fim = '2026-12-12T20:00:00-03:00';
    const dentro = Date.parse('2026-12-11T12:00:00-03:00'), antes = Date.parse('2026-12-09T12:00:00-03:00'), depois = Date.parse('2026-12-12T20:00:00-03:00');
    const pd = { promocao: { modo: 'desconto', desconto: 30, inicio: ini, fim } }, pv = { promocao: { modo: 'valor', valorVenda: 700, inicio: ini, fim } };
    let c = P.calcular(pd, 1000, 10, dentro); t.ok(c.promo && c.desconto === 30 && c.valorVenda === 700 && c.tabela === 1000, 'por desconto: 1000 -30% = 700');
    c = P.calcular(pv, 1000, 10, dentro); t.ok(c.promo && c.valorVenda === 700 && c.desconto === 30, 'por valor final: 700 vira 30% de desconto');
    c = P.calcular(pd, 1000, 10, antes); t.ok(!c.promo && c.desconto === 10 && c.valorVenda === 900, 'antes do início: padrão do tipo (10%)');
    c = P.calcular(pd, 1000, 10, depois); t.ok(!c.promo && c.valorVenda === 900, 'no minuto do fim: já voltou ao padrão');
    c = P.calcular({ promocao: { ...pd.promocao, encerrada: true } }, 1000, 10, dentro); t.ok(!c.promo && c.valorVenda === 900, 'promoção finalizada: padrão');
    c = P.calcular({}, 1000, 0, dentro); t.ok(!c.promo && c.valorVenda === 1000, 'produto sem promoção: valor de tabela');
    t.ok(P.paraIso('2026-12-10T08:00') === '2026-12-10T08:00:00-03:00' && P.deIso('2026-12-10T08:00:00-03:00') === '2026-12-10T08:00' && P.fmt(ini) === '10/12/2026 08:00', 'datas em horário de Brasília');
  } },
  { nome: 'R-213: botão no produto, PDV, etiqueta, consulta e site usam a promoção', bug: 'promoção definida mas ignorada em alguma tela', rodar: async ({ t, ler }) => {
    const o = ler('orcamentos.html'), b = ler('buscador-api.ts'), i = ler('index.html'), v = ler('vendas.html'), c = ler('consulta-preco.html'), s = ler('site-public.ts');
    t.ok(/id="pe_promoWrap"/.test(i) && /id="pe_btnPromo"/.test(i) && /id="pe_btnPromoFim"/.test(i) && /'Em promoção'/.test(i), 'botões Em promoção / Finalizar no produto');
    t.ok(/currentUser\.nivel==='diretoria' \|\| currentUser\.nivel==='gerente'/.test(i.split('function renderPromoProduto')[1].slice(0, 400)), 'só gerente e diretoria');
    t.ok(/promocao: \(d\.promocao && !d\.promocao\.encerrada\) \? d\.promocao : null/.test(i) && /PromoProduto\.calcular\(d, valorProduto, vt\.desconto\)/.test(i), 'salva no produto e troca desconto atual/valor de venda');
    t.ok(/PromoProduto\.calcular\(produto, tabela, desc\)/.test(i), 'etiqueta usa a promoção');
    t.ok(/PromoProduto\.calcular\(produto, _b, _d\)/.test(v) && /promo-produto\.js/.test(v), 'PDV aplica o desconto da promoção');
    t.ok(/PromoProduto\.calcular\(produto, _b, _d\)/.test(o) && /promo-produto\.js/.test(o), 'Orçamento aplica o desconto da promoção');
    t.ok(/emPromo \? brl2\(vProm\)/.test(b) && /promocaoValor/.test(b), 'assistente de busca mostra o valor promocional');
    t.ok(/precoHtml\(p\)/.test(c) && /promo-produto\.js/.test(c), 'consulta de preço mostra a promoção');
    t.ok(/"promocao"\]/.test(s) && /precoDe: preco < base \? base/.test(s), 'site mostra preço promocional e o antigo riscado');
  } },
] };
