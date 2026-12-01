/* 29/11 — contratos das regras do REGRAS.md que ainda não tinham teste (R-051, R-054, R-071, R-092, R-100). */
const fs = require('fs'), path = require('path'), vm = require('vm');
const RAIZ = path.join(__dirname, '..', '..');
function ouro(){ const ctx = vm.createContext({ window:{}, Math, Number, String, Object, Array, isFinite, JSON }); vm.runInContext(fs.readFileSync(path.join(RAIZ, 'ouro-core.js'), 'utf8'), ctx); return ctx.window.OuroCore; }
module.exports = { casos: [
  { nome: 'R-051 Dashboard: recebido líquido separado do lançado para pagamento futuro; O.S. pelo dia lançado', bug: 'dia fechado mostrava venda', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/Total líquido vendido/.test(d) && /Total a receber/.test(d) && /const aReceber = futuro;/.test(d), 'líquido e a receber (a receber = lançado p/ futuro, R-059)');
    t.ok(/recLiq/.test(d) && /Devolução \(cancelamento\)/.test(d), 'líquido desconta cancelamento');
    t.ok(/CaixaCalc\.diaLancamento\(o\)/.test(d), 'O.S. pelo dia em que foi lançada');
  } },
  { nome: 'R-054 Caixa: saídas do escritório fora do saldo da loja', bug: '—', rodar: async ({ t, ler }) => {
    t.ok(/saidasEscritorio/.test(ler('caixa.html')) && /totEscritorio/.test(ler('caixa.html')), 'separado no fechamento');
  } },
  { nome: 'R-071 Orçamento: o visto de enviado não é apagado ao salvar (mescla com o robô)', bug: '✓ sumia', rodar: async ({ t, ler }) => {
    const o = ler('orcamentos.html');
    t.ok(/async function mesclarCamposDoRobo\(o\)/.test(o) && /await mesclarCamposDoRobo\(o\)/.test(o), 'salvar mescla antes');
  } },
  { nome: 'R-092 Reportar problema: botão no Vilacinha chama reportar-problema', bug: '—', rodar: async ({ t, ler }) => {
    const c = ler('copiloto.js');
    t.ok(/function cartaoProblema\(\)/.test(c) && /reportar-problema/.test(c) && /op:'reportar'/.test(c), 'cartão e chamada');
  } },
  { nome: 'R-100 Ouro: teores sem centavos, último dígito zero (0–5 desce, 6–9 sobe); 18k = digitado', bug: '—', rodar: async ({ t }) => {
    const O = ouro();
    t.igual(O.arredondar(1234), 1230); t.igual(O.arredondar(1235), 1230); t.igual(O.arredondar(1236), 1240);
    const cfg = { fator:{ compraMetal:{ ouroBalcaoDia:300 } } };
    t.igual(O.precoGrama(cfg, '18'), 300);
    t.ok(O.precoGrama(cfg, '14') % 10 === 0, '14k termina em zero');
    t.igual(O.LIMITE_AJUSTE_PCT, 5);
  } },
] };
