/* 28/12 (Felipe, REGRAS.md R-398): Reforma Joias sem pós-venda automático; aviso de pronto e outras lojas seguem iguais.
 * Roda os DOIS laços reais do robô (venda e pedido) com registros de mentira: nada sai para fora. */
const ts = require('typescript');
module.exports = { casos: [
  { nome: 'robô: pós-venda da Reforma não entra na fila; pronto da Reforma e pós-venda das outras lojas entram', bug: '52 pós-vendas acumulados para o mesmo telefone', rodar: async ({ t, ler }) => {
    const s = ler('acompanhamento-auto.ts');
    const a = s.indexOf('    if (pv.auto && pv.desde) {'), b = s.indexOf('    if (po.auto && po.desde) {'), fim = s.indexOf('        if (!data || data.length < 1000) break;', b);
    t.ok(a > 0 && b > a && fim > b, 'achou os laços');
    const def = s.match(/const semPosVendaAuto = .*/)[0];
    const corpo = ts.transpileModule(`async function roda(admin, pv, po, agora, cfg, cand) { ${def}\n${s.slice(a, fim)} break; } } }`, { compilerOptions: { target: 'ES2022' } }).outputText;
    const agoraMs = Date.now(), dia = ms => new Date(ms).toISOString().slice(0, 10);
    const venda = (id, lojaId) => ({ id, payload: { lojaId, data: dia(agoraMs - 40 * 864e5), criadoEm: agoraMs - 40 * 864e5, telefone: 'x' } });
    const os = (id, lojaId, status) => ({ id, payload: { lojaId, status, statusEm: agoraMs, recebidoEm: agoraMs, telefone: 'x' } });
    const banco = { vendas_pdv: [venda('v_rj', 'loja_rj'), venda('v_mc', 'loja_mc'), venda('v_ec', 'loja_ec')], ordens_servico: [os('o_rj', 'loja_rj', 'entregue'), os('o_mc', 'loja_mc', 'entregue'), os('p_rj', 'loja_rj', 'pronto')] };
    const admin = { from: tab => ({ select: () => ({ gte: () => ({ range: async () => ({ data: banco[tab] }) }) }) }) };
    const cand = [];
    const amb = { diasEntre: (x, y) => Math.round((Date.parse(y) - Date.parse(x)) / 864e5), diaDe: dia, celular: x => x, preencher: x => x, preencherOS: x => x, MSG_POSVENDA_PADRAO: '', MSG_OS_PRONTO: '', MSG_OS_POSVENDA: '', PRONTO_SALDO_DESDE: 0, POSVENDA_NA_ENTREGA_DESDE: 0, saldoAbertoOS: () => 100, fiadoPagoOS: async () => 0 };
    const roda = new Function(...Object.keys(amb), corpo + '\nreturn roda;')(...Object.values(amb));
    await roda(admin, { auto: true, desde: '2026-01-01' }, { auto: true, desde: '2026-01-01' }, { dia: dia(agoraMs) }, {}, cand);
    t.igual(cand.map(c => c.tipo + ':' + c.id).sort().join(), 'os_posvenda:o_mc,os_pronto:p_rj,posvenda:v_ec,posvenda:v_mc');
  } },
] };
