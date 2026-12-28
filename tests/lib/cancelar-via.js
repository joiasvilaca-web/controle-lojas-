/* Ajuda dos testes 317 e 318: abre a janela real de cancelar (Venda e Pedido) com cadastro, senha e gravação trocados por contadores. */
const H = require('./harness.js');
const cfg = Object.assign({}, H.cfg, { formasPagamento: [{ id: 'pix', nome: 'PIX' }, { id: 'din', nome: 'DINHEIRO' }, { id: 'cart', nome: 'CARTÃO', cartao: true }, { id: 'deb', nome: 'DÉBITO' }, { id: 'ouro', nome: 'OURO - TROCA' }] });
const servidor = b => b.op === 'getConfig' ? { ok: true, data: cfg } : b.op === 'kvGet' ? { ok: true, value: null } : undefined;
const TELAS = [
  { arq: 'vendas.html?modo=cancelamento', pre: 'cv', abrir: 'abrirCancelarVenda', status: 'cancelada' },
  { arq: 'painel-ordens.html', pre: 'co', abrir: 'abrirCancelarOrdem', status: 'cancelado' },
];
const janela = async (p, T, pagamentos, o = {}) => {
  await p.evaluate(([T, pagamentos, o]) => {
    const hoje = new Date().toLocaleDateString('en-CA');
    window.__r = { credito: 0, senha: [], salvou: 0, avisos: [], ouro: 0 }; window.__negar = !!o.negar;
    const via = window.__via = Object.assign({ id: 'x1', lojaId: 'loja_mc', codigoVia: 'MC1', cliente: 'FULANO', data: hoje, criadoEm: Date.now(), status: T.pre === 'cv' ? 'ativa' : 'aguardando', valorTotal: 100, itens: [], historico: [], pagamentos: pagamentos.map(([formaId, valor]) => ({ formaId, valor, data: hoje })) }, o.via || {});
    creditarCliente = async (c, v) => { window.__r.credito += v; return true; };
    caixaFechadoEm = async () => o.fechado ? { fechado: true, por: 'ANA' } : null; bloqueadoPorCaixaFechado = async () => false;
    CreditoGuardas.liberarCreditoNoCancelamento = async () => ({ ok: true });
    OuroVia.estornar = async () => { window.__r.ouro++; };
    senhaGerenciaSempre = async (acao, resumo) => { window.__r.senha.push(acao); window.__r.resumo = resumo; return window.__negar ? null : { nome: 'GERENTE' }; };
    showToast = m => window.__r.avisos.push(m);
    if (T.pre === 'cv') { localizarClienteDaVenda = async () => ({ id: 'c1' }); reverterEfeitosVenda = async () => null; vendaSalvar = async () => { window.__r.salvou++; return true; }; vendas = [via]; }
    else { localizarClienteDaOrdem = async () => ({ id: 'c1' }); reverterFiadoECreditoOrdem = async () => {}; saveOrders = async () => { window.__r.salvou++; }; estoqueAoCancelarOuExcluir = async () => {}; orders = [via]; __viaDoCardCancel = via.id; }
    return window[T.abrir](via);
  }, [T, pagamentos, o]);
  await p.waitForSelector('#' + T.pre + '_motivo'); await p.fill('#' + T.pre + '_motivo', 'teste');
};
const acao = (p, T, v) => p.check(`input[name="${T.pre}_acao"][value="${v}"]`);
const confirmar = async (p, T, marcar = true) => { if (marcar) await p.check('#' + T.pre + '_ok'); await p.click('#' + T.pre + '_confirmar'); await p.waitForTimeout(250); return p.evaluate(() => ({ r: window.__r, via: JSON.parse(JSON.stringify(window.__via)) })); };
module.exports = { cfg, servidor, TELAS, janela, acao, confirmar };
