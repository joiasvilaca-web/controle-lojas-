/* 23/12 (Felipe, REGRAS.md R-392): via paga em CARTÃO ou DINHEIRO devolve item (ou parte da quantidade) SEM gerar crédito:
   estorno feito na operadora ou dinheiro do caixa. Vale na Venda e no Pedido. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const raiz = path.join(__dirname, '..', '..');
const ler = f => fs.readFileSync(path.join(raiz, f), 'utf8');
function carregar(){
  const ctx = { window: {}, document: undefined, console };
  ctx.window.window = ctx.window; vm.createContext(ctx);
  ['condicoes-pagamento.js', 'cancelamento-regras.js'].forEach(f => vm.runInContext(ler(f), ctx, { filename: f }));
  return ctx.window;
}
const config = { formasPagamento: [{ id: 'pt_din', nome: 'DINHEIRO' }, { id: 'pt_pix', nome: 'PIX' }, { id: 'pt_cart', nome: 'CARTÃO' }] };
module.exports = { casos: [
  { nome: 'opcoesDevolucao acha cartão (com fator do acréscimo) e dinheiro nos pagamentos', rodar: async ({ t }) => {
    let w; try { w = carregar(); } catch (e) { t.ok(false, 'carregar: ' + e.message); return; }
    const via = { pagamentos: [{ formaId: 'pt_cart', valor: 1200, valorBase: 1000, data: '2026-12-01' }, { formaId: 'pt_din', valor: 300 }] };
    const o = w.CancRegras.opcoesDevolucao(via, config);
    t.ok(o.cartao && o.cartao.formaId === 'pt_cart' && Math.abs(o.cartao.fator - 1.2) < 1e-9 && o.cartao.pago === 1200, 'cartão com fator 1,2');
    t.ok(o.dinheiro && o.dinheiro.formaId === 'pt_din', 'dinheiro achado');
    const real = w.CancRegras.opcoesDevolucao({ acrescimoCartao: 405.6, pagamentos: [{ formaId: 'pt_cart', valor: 2433.6, valorBase: 2433.6, parcelas: 12 }] }, config);
    t.ok(real.cartao && Math.abs(real.cartao.fator - 1.2) < 1e-9, 'via real (MC327V): fator 1,2 vem do acrescimoCartao da via, mesmo com valorBase igual ao valor');
    const pix = w.CancRegras.opcoesDevolucao({ pagamentos: [{ formaId: 'pt_pix', valor: 500 }] }, config);
    t.ok(pix.lista.length === 1 && pix.lista[0].tipo === 'outra' && /PIX/.test(pix.lista[0].rotulo), 'via só em Pix: aparece a opção PIX (sem crédito)');
    const ouro = w.CancRegras.opcoesDevolucao({ pagamentos: [{ formaId: 'pt_ouro', valor: 500 }] }, { formasPagamento: [{ id: 'pt_ouro', nome: 'OURO - TROCA' }] });
    t.ok(ouro.lista.length === 0, 'via só em ouro: sem opção (segue crédito)');
  } },
  { nome: 'dividirItem separa a linha: 2 de 3 voltam, estoque proporcional, total preservado', rodar: async ({ t }) => {
    let w; try { w = carregar(); } catch (e) { t.ok(false, 'carregar: ' + e.message); return; }
    const it = { id: 'a', produto: 'Cordão', quantidade: 3, valorUnitario: 100, estoqueConsumidoItem: { p1: 3, p2: 6 } };
    const parte = w.CancRegras.dividirItem(it, 2, 'novo');
    t.ok(parte !== it && parte.id === 'novo' && parte.quantidade === 2 && it.quantidade === 1, 'duas linhas: 2 devolvidas, 1 fica');
    t.ok(parte.estoqueConsumidoItem.p1 === 2 && it.estoqueConsumidoItem.p1 === 1 && parte.estoqueConsumidoItem.p2 === 4 && it.estoqueConsumidoItem.p2 === 2, 'estoque dividido na proporção');
    t.ok(parte.quantidade * parte.valorUnitario + it.quantidade * it.valorUnitario === 300, 'soma da via não muda');
    const inteira = { quantidade: 2, valorUnitario: 10 };
    t.ok(w.CancRegras.dividirItem(inteira, 2, 'x') === inteira, 'devolver tudo não divide');
  } },
  { nome: 'Venda e Pedido: opções sem crédito, quantidade, quem lançou e marca na devolução', rodar: async ({ t }) => {
    for (const [arq, forma, qtd] of [['vendas.html', 'dv_forma', 'dv_qtd'], ['painel-ordens.html', 'do_forma', 'do_qtd']]) {
      const s = ler(arq);
      t.ok(/__dev:/.test(s) && /opcDev\.lista\.map/.test(s), arq + ': uma opção de devolução para cada forma de pagamento da via');
      t.ok(new RegExp('id="' + qtd + '"').test(s), arq + ': campo da quantidade');
      t.ok(!/senhaGerenciaSempre\('devolucao_sem_credito'/.test(s) && /reg\.lancadoPor = semCred\.por/.test(s), arq + ': R-418 (30/12) sem senha, registra quem lançou');
      t.ok(/<option value="__credito">VAI TROCAR/.test(s), arq + ': pode gerar crédito para troca');
      t.ok(/dividirItem\(item, qtd/.test(s) && /estornoOperadora/.test(s) && /semCredito = true/.test(s), arq + ': divide a linha e marca estorno/sem crédito');
      const i = s.indexOf("forma.indexOf('__dev:')===0");
      const j = s.indexOf("forma === '__credito'", i) > 0 ? s.indexOf("forma === '__credito'", i) : s.indexOf("forma==='__credito'", i);
      t.ok(i > 0 && j > i, arq + ': a forma vira a do pagamento antes do ramo de crédito (nunca cria crédito)');
    }
  } },
] };
