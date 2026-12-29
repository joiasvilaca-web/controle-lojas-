/* R-406 (29/12, Felipe): controle de ouro simples. Entrada e saída são débito e crédito normais; a QUEBRA (perda definitiva) é um
 * percentual do serviço e outro do pedido (8). Resumo "devo ter na bancada", inventário (devo ter × tenho), correção e sugestão de %. */
const vm = require('vm');
const H = require('../lib/harness.js');
function nucleo(ler) {
  const api = ler('insumos-api.ts');
  const pega = (a, b) => { const i = api.indexOf(a), j = api.indexOf(b, i); if (i < 0 || j < 0) throw new Error('trecho não achado: ' + a); return api.slice(i, j); };
  const src = [pega('const num = (v: unknown)', '\n'), pega('const finalidadeDoTipo', '\n'),
    pega('const STATUS_PESO', '/** alvo[insumoId]').replace(/const PESO_METAL_PADRAO[^\n]*\n/, ''), pega('/* QUEBRA-CORE:inicio', '/* QUEBRA-CORE:fim */')]
    .join('\n').replace(/: (any|unknown|number|string)\b/g, '');
  const ctx = {}; vm.createContext(ctx); vm.runInContext(src + '\nthis.quebraDaVia = quebraDaVia; this.sugestaoQuebra = sugestaoQuebra;', ctx);
  return ctx;
}
const MAPA = { ouro: 'ins_ouro750', prata: 'ins_prata925' };
const serv = x => Object.assign({ tipoItem: 'servico', produto: '1 - SERVIÇO OURO POLIMENTO' }, x);
const prod = x => Object.assign({ tipoItem: 'produto', produto: '8 ANEL F1,0 OURO 18K' }, x);

/* servidor falso da tela (guarda estado entre as chamadas) */
function servidorFalso(nivel) {
  const e = { desde: null, pS: 2, pP: 5, bancada: 120, emProcesso: 30, contagens: [], id: 0, chamadas: [] };
  const resumo = () => ({ ok: true, diretoria: nivel === 'diretoria', quebraServicoPct: e.pS, quebraPedidoPct: e.pP, controleOuroDesde: e.desde,
    metais: [{ id: 'ins_ouro750', nome: 'OURO 18K (750)', unidade: 'g', total: e.bancada + e.emProcesso, emProcesso: e.emProcesso, vias: 4, bancada: e.bancada, desde: e.desde,
      quebra: { servico: 1.2, pedido: 0.8, baseServico: 60, basePedido: 16 }, ultimo: e.contagens.filter(c => c.acertada).map(c => ({ id: c.id, em: c.created_at, devo: c.saldo_sistema, tenho: c.quantidade_real, por: 'TESTE', inicial: c.payload.inicial }))[0] || null }] });
  return Object.assign(b => {
    const p = b.params || {}; e.chamadas.push(b.op);
    if (b.op === 'init') return { ok: true, perm: { ativo: true, vias: false, saldos: true, movimentos: nivel === 'diretoria', cadastro: false, baixaVia: false }, lojas: H.cfg.lojas, insumos: [{ id: 'ins_ouro750', nome: 'OURO 18K (750)', categoria: 'metal', unidade: 'g', ativo: true }] };
    if (b.op === 'saldos') return { ok: true, saldos: { ins_ouro750: { loja_mc: { loja: 0, oficina: e.bancada + e.emProcesso, purificacao: 0 } } } };
    if (b.op === 'resumoOuro') return resumo();
    if (b.op === 'contagens') return { ok: true, contagens: e.contagens.slice().reverse() };
    if (b.op === 'contar') {
      const inicial = !e.desde, falta = e.bancada - p.quantidade;
      e.contagens.push({ id: ++e.id, insumo_id: p.insumoId, created_at: new Date().toISOString(), quantidade_real: p.quantidade, saldo_sistema: e.bancada, acertada: false,
        payload: { modelo: p.modelo, inicial, por: { nome: 'TESTE' }, obs: p.obs, pct: { servico: e.pS, pedido: e.pP }, sugestao: inicial ? null : { servico: 3, pedido: 7.5, realG: 3, realPct: 3.95, lancadoG: 2, baseG: 76 } } });
      return { ok: true, id: e.id, devo: e.bancada, tenho: p.quantidade, falta, inicial };
    }
    if (b.op === 'acertarContagem') { const c = e.contagens.find(x => x.id === p.id); c.acertada = true; e.bancada = c.quantidade_real; if (c.payload.inicial) e.desde = '2027-01-02T12:00:00Z'; return { ok: true }; }
    if (b.op === 'salvarConfig') { e.pS = p.quebraServicoPct; e.pP = p.quebraPedidoPct; return { ok: true, quebraServicoPct: e.pS, quebraPedidoPct: e.pP }; }
    return undefined;
  }, { e });
}
async function abrirSaldos(browser, nivel, w) {
  const servidor = servidorFalso(nivel);
  const p = await H.abrir(browser, 'insumos.html', { w: w || 1300, entrar: false, servidor });
  p.on('dialog', d => d.accept());
  await p.evaluate(n => window.postMessage({ type: 'auth', user: { id: 'u1', nome: 'TESTE', nivel: n, senha: 'sess_x' } }, '*'), nivel);
  await p.waitForSelector('#ouroBox table', { timeout: 5000 }); await p.waitForTimeout(300);
  return { p, servidor };
}

module.exports = { casos: [
  { nome: 'R-406 conta da quebra: serviço = % da entrada; pedido (8) = % da peça sem a pedra; sem peso de saída não lança', bug: 'perda única de 4% para "A recuperar", que nem rodava', rodar: async ({ t, ler }) => {
    const n = nucleo(ler);
    const via = (itens, st) => ({ status: st || 'oficina_pronto', serviceTypeName: 'SERVIÇO', itens });
    const s = n.quebraDaVia(via([serv({ pesoEntrada: 10, pesoSaida: 9.7 }), serv({ pesoEntrada: 5, pesoSaida: 5 })]), MAPA, 2, 5);
    t.igual(JSON.stringify(s), JSON.stringify({ 'ins_ouro750|servico': { q: 0.3, base: 15 } }), 'serviço: 2% de 15 g de entrada = 0,30 g (mesmo se a peça saiu com o mesmo peso)');
    const f = n.quebraDaVia(via([prod({ pesoSaida: 10 }), prod({ pesoEntrada: 0.4, pesoSaida: 10.4 })]), MAPA, 2, 5);
    t.igual(JSON.stringify(f), JSON.stringify({ 'ins_ouro750|fabricacao': { q: 1, base: 20 } }), 'pedido: 5% de 10 g sem pedra + 5% de (10,4 − 0,4 de pedra) = 1,00 g');
    t.igual(JSON.stringify(n.quebraDaVia(via([serv({ pesoEntrada: 10 })]), MAPA, 2, 5)), '{}', 'sem peso de saída ainda não lança quebra');
    t.igual(JSON.stringify(n.quebraDaVia(via([serv({ pesoEntrada: 10, pesoSaida: 10 })], 'aprovado'), MAPA, 2, 5)), '{}', 'via que não foi para a Fábrica não lança');
    t.igual(JSON.stringify(n.quebraDaVia(via([serv({ pesoEntrada: 10, pesoSaida: 10, semMetal: true, produto: '1 - GRAVAÇÃO' })]), MAPA, 2, 5)), '{}', 'item que não controla metal não lança');
    const misto = n.quebraDaVia(via([serv({ pesoEntrada: 4, pesoSaida: 4, produto: '1 - SERVIÇO PRATA POLIMENTO' }), prod({ pesoSaida: 2 })]), MAPA, 2, 5);
    t.ok(misto['ins_prata925|servico'].q === 0.08 && misto['ins_ouro750|fabricacao'].q === 0.1, 'separa por metal e por tipo do item');
  } },
  { nome: 'R-406 sugestão do inventário: a falta sobe os dois percentuais na mesma proporção; sobra desce; sem peça trabalhada não sugere', rodar: async ({ t, ler }) => {
    const n = nucleo(ler);
    const a = n.sugestaoQuebra(2, 5, 1.2, 0.8, 60, 16, 1);   // lançou 2 g, faltou mais 1 g → real 3 g → ×1,5
    t.ok(a.servico === 3 && a.pedido === 7.5 && a.realG === 3 && a.realPct === 3.95, 'faltou 1 g além dos 2 g lançados: 2% → 3% e 5% → 7,5%');
    const b = n.sugestaoQuebra(2, 5, 1.2, 0.8, 60, 16, -1);
    t.ok(b.servico === 1 && b.pedido === 2.5, 'sobrou 1 g: percentuais caem pela metade');
    t.igual(n.sugestaoQuebra(2, 5, 0, 0, 0, 0, 3), null, 'sem peça trabalhada não inventa percentual');
    const c = n.sugestaoQuebra(0, 0, 0, 0, 100, 0, 2);
    t.ok(c.servico === 2 && c.pedido === 0, 'percentual zerado: sugere a falta sobre o peso trabalhado, só onde houve trabalho');
    t.ok(n.sugestaoQuebra(2, 5, 1, 1, 50, 20, 500).servico <= 30, 'nunca sugere acima de 30%');
  } },
  { nome: 'R-406 tela: resumo "devo ter na bancada", saldo inicial, inventário com diferença, correção e sugestão de percentual', rodar: async ({ t, browser }) => {
    const { p, servidor } = await abrirSaldos(browser, 'diretoria');
    await p.evaluate(() => setTab('saldos'));
    const linha = await p.innerText('#ouroBox tbody tr');
    t.ok(/120,00\s*g/.test(linha) && /30,00\s*g/.test(linha) && /4 vias/.test(linha) && /150,00\s*g/.test(linha), 'devo ter 120 g = 150 g na Fábrica − 30 g em processo: ' + linha.replace(/\s+/g, ' '));
    t.ok(/controle ainda não começou/i.test(await p.innerText('#ouroAviso')) && await p.innerText('#btnContar') === 'Conferir saldo inicial', 'avisa que falta o saldo inicial');
    await p.fill('#ctQtd', '100'); await p.click('#btnContar'); await p.waitForSelector('[data-acertar]');
    t.ok(/faltam 20,00\s*g/.test(await p.innerText('#contagemBox')) && await p.innerText('[data-acertar]') === 'Gravar saldo inicial', 'mostra devo ter × tenho e a diferença; ainda não corrigiu');
    t.igual(servidor.e.bancada, 120, 'conferir não mexe no saldo');
    await p.click('[data-acertar]'); await p.waitForTimeout(900);
    t.ok(servidor.e.bancada === 100 && /Saldo corrigido/i.test(await p.innerText('#contagemBox')) && !(await p.innerText('#ouroAviso')).trim(), 'corrigir grava o saldo e o controle começa');
    t.ok(/100,00\s*g/.test(await p.innerText('#ouroBox .ouro-devo')) && /saldo inicial/.test(await p.innerText('#ouroBox')), 'resumo passa a mostrar o novo saldo e o último inventário');
    await p.fill('#ctQtd', '99'); await p.fill('#ctObs', 'contagem de janeiro'); await p.click('#btnContar'); await p.waitForSelector('[data-sugestao]');
    const inv = (await p.innerText('#contagemBox tbody tr')).replace(/\s+/g, ' ');
    t.ok(/faltam 1,00 g/.test(inv) && /3,00 g = 3,95% de 76,00 g/.test(inv) && /Sugestão: serviço 3% · pedido 7,5%/.test(inv) && /contagem de janeiro/i.test(inv), 'inventário mostra a quebra real do período e a sugestão: ' + inv);
    await p.click('[data-sugestao]'); await p.waitForTimeout(500);
    t.ok(servidor.e.pS === 3 && servidor.e.pP === 7.5 && await p.inputValue('#qsPct') === '3' && await p.inputValue('#qpPct') === '7,5', 'usar sugestão grava os dois percentuais');
    await p.fill('#qsPct', '45'); await p.click('#btnQsSalvar'); await p.waitForTimeout(300);
    t.igual(servidor.e.pS, 3, 'percentual fora de 0 a 30 não é enviado');
    t.igual(p.errosJs.length, 0, 'sem erro de JavaScript: ' + p.errosJs.join(' | '));
    if (process.env.FOTO) await p.screenshot({ path: process.env.FOTO + '1300.png', fullPage: true });
    await p.context().close();
  } },
  { nome: 'R-406 Fábrica só vê: sem inventário, sem mudar percentual; no celular cabe na tela', rodar: async ({ t, browser, ler }) => {
    const { p } = await abrirSaldos(browser, 'oficina', 360);
    await p.evaluate(() => setTab('saldos'));
    t.ok(await p.isVisible('#ouroBox .ouro-devo') && !(await p.isVisible('#ctForm')) && !(await p.isVisible('#btnQsSalvar')) && await p.isDisabled('#qsPct'), 'vê o resumo; inventário e percentuais ficam com a diretoria');
    t.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'sem rolagem lateral no celular');
    if (process.env.FOTO) await p.screenshot({ path: process.env.FOTO + '360.png', fullPage: true });
    await p.context().close();
    const api = ler('insumos-api.ts');
    t.ok(/if \(op === "contar" && Number\(p\.modelo\) === 2\) \{[^\n]*\n\s*soDiretoria\(\);/.test(api) && /c\.payload\.modelo === 2\) \{[^\n]*\n\s*soDiretoria\(\);/.test(api) && /\["quebraServicoPct", "quebraPedidoPct"\]\) if \(p\[k\] !== undefined\) \{[^\n]*\n\s*soDiretoria\(\);/.test(api), 'servidor: inventário, correção e percentuais só com a diretoria');
    t.ok(/tipo: "QUEBRA"/.test(api) && !/querPerda\[ins\] = r4/.test(api) && /controleOuroDesde/.test(api), 'servidor: lança QUEBRA, não manda mais nada para "A recuperar" e só vale depois do saldo inicial');
    t.ok(/m\.tipo === "QUEBRA"\) return json\(\{ error: "Peso de peça não se estorna/.test(api), 'quebra não se estorna à mão: corrige pelo peso da via');
  } },
] };
