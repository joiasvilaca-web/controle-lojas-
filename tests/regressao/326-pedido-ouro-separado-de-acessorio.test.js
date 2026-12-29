/* R-409 (29/12, Felipe): no pedido, o que a loja manda para a Fábrica é separado em OURO e ACESSÓRIO (pedra, fecho).
 * Acessório não é metal: não entra no saldo. O débito da bancada e a base da quebra são (peso de saída − acessório). */
const vm = require('vm');
function nucleo(ler) {
  const api = ler('insumos-api.ts');
  const pega = (a, b) => { const i = api.indexOf(a), j = api.indexOf(b, i); if (i < 0 || j < 0) throw new Error('trecho não achado: ' + a); return api.slice(i, j); };
  const src = [pega('const num = (v: unknown)', '\n'), pega('const finalidadeDoTipo', '\n'), pega('const STATUS_PESO', '/* QUEBRA-CORE:fim */')]
    .join('\n').replace(/: Record<[^=]*?>(?= =|\))/g, '').replace(/: (any|unknown|number|string)(\[\])?/g, '').replace(/ as [A-Za-z\[\]]+/g, '');
  const ctx = {}; vm.createContext(ctx); vm.runInContext(src + '\nthis.quebraDaVia = quebraDaVia; this.alvoPesos = alvoPesos;', ctx);
  return ctx;
}
const MAPA = { ouro: 'ins_ouro750', prata: 'ins_prata925' };
const prod = x => Object.assign({ tipoItem: 'produto', produto: '8 ANEL F1,0 OURO 18K' }, x);
const via = itens => ({ status: 'oficina_pronto', serviceTypeName: 'PEDIDO', itens });
module.exports = { casos: [
  { nome: 'débito da bancada e quebra = saída − acessório; ouro mandado entra no saldo', bug: 'acessório entrava no saldo como se fosse ouro e não havia como lançar ouro', rodar: async ({ t, ler }) => {
    const n = nucleo(ler);
    const um = (it, k) => { const a = n.alvoPesos(via([prod(it)]), MAPA).alvo.ins_ouro750, q = n.quebraDaVia(via([prod(it)]), MAPA, 2, 10)['ins_ouro750|fabricacao'];
      t.ok(a.ent === k[0] && a.sai === k[1] && (q ? q.base : 0) === k[2], JSON.stringify(it) + ' → entra ' + a.ent + ', sai ' + a.sai + ', base da quebra ' + (q ? q.base : 0) + ' (esperado ' + k.join(' / ') + ')'); };
    um({ acessorio: 'nao', pesoSaida: 6 }, [0, 6, 6]);
    um({ acessorio: 'sim', pesoEntrada: 1, pesoSaida: 6 }, [0, 5, 5]);                              // só acessório: não entra, debita 5
    um({ acessorio: 'ouro', pesoEntrada: 3, pesoSaida: 6 }, [3, 6, 6]);                             // só ouro: entra 3, debita 6
    um({ acessorio: 'ambos', pesoEntrada: 3, pesoAcessorio: 1, pesoSaida: 6 }, [3, 5, 5]);          // exemplo do Felipe
    um({ acessorio: 'sim', pesoEntrada: 1 }, [0, 0, 0]);                                            // acessório na Fábrica não é ouro em processo
    um({ acessorio: 'ouro', pesoEntrada: 3 }, [3, 0, 0]);                                           // ouro em processo
    um({ acessorio: 'sim', pesoEntrada: 7, pesoSaida: 6 }, [0, 0, 0]);                              // nunca negativo
    const s = n.alvoPesos({ status: 'oficina_pronto', itens: [{ tipoItem: 'servico', produto: '1 SERVIÇO OURO SOLDA', acessorio: 'sim', pesoEntrada: 5, pesoSaida: 4.9 }] }, MAPA).alvo.ins_ouro750;
    t.ok(s.ent === 5 && s.sai === 4.9, 'serviço não muda: entrada e saída inteiras');
  } },
  { nome: 'pedido: seleção Não / Acessório / Ouro / Ouro e acessório, com o peso de cada um', bug: 'só existia "Vai pedra ou acessório?"', rodar: async ({ t, abrir, ler }) => {
    const p = await abrir('painel-ordens.html'); await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      window.showToast = () => {};
      const it = x => Object.assign({ id: 'i' + Math.random(), _modo: 'ok', produto: '8 ANEL F1,0 OURO 18K', tipoItem: 'produto', quantidade: 1, valorUnitario: 900 }, x);
      const v = x => validarPesoEntradaOs({ itens: [it(x)] });
      return { opc: Object.keys(ACESS_OPC).join(','), ouroSem: v({ acessorio: 'ouro' }), ouroCom: v({ acessorio: 'ouro', pesoEntrada: 3 }),
        ambosSemAcess: v({ acessorio: 'ambos', pesoEntrada: 3 }), ambosOk: v({ acessorio: 'ambos', pesoEntrada: 3, pesoAcessorio: 1 }), estranho: v({ acessorio: 'xyz', pesoEntrada: 3 }),
        resumo: pesoResumoItem(it({ acessorio: 'ambos', pesoEntrada: 3, pesoAcessorio: 1 })), resumoSim: pesoResumoItem(it({ acessorio: 'sim', pesoEntrada: 1 })) };
    });
    t.ok(r.opc === 'nao,sim,ouro,ambos', 'quatro opções: ' + r.opc);
    t.ok(!r.ouroSem && r.ouroCom, 'Ouro: peso obrigatório');
    t.ok(!r.ambosSemAcess && r.ambosOk, 'Ouro e acessório: os dois pesos obrigatórios');
    t.ok(!r.estranho, 'resposta desconhecida não passa');
    t.ok(/Ouro 3 g/.test(r.resumo) && /Acessório 1 g/.test(r.resumo) && /Pedra\/acessório 1 g/.test(r.resumoSim), 'resumo separa: ' + r.resumo + ' | ' + r.resumoSim);
    const s = ler('painel-ordens.html');
    t.ok(/data-itfield="pesoAcessorio"/.test(s) && /pesoAcessorio:it\.pesoAcessorio/.test(s) && /field==='pesoAcessorio'/.test(s), 'campo do acessório existe, grava e não se perde ao editar');
    t.ok(/pesoAcessorio: pesoNum\(i\.pesoAcessorio\)/.test(ler('insumos-api.ts')) && /acessório à parte/.test(ler('insumos.html')), 'a Fábrica vê o acessório separado na conferência');
  } },
] };
