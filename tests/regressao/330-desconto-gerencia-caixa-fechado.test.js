/* 30/12 (Felipe, REGRAS.md R-414): com o caixa fechado, a gerente só consegue dar desconto no pedido, até o que falta pagar. */
const H = require('../lib/harness');
const item = { id:'i1', produto:'8 CORDÃO OURO 18K', quantidade:1, valorUnitario:1560, precoOriginal:1560, ajusteTipo:'nenhum', ajustePerc:40 };
const pags = [{ formaId:'din', valor:238.5, data:'2026-12-15' }, { formaId:'car', valor:837, valorBase:837, noTotal:true, data:'2026-12-15', parcelas:5 }];
async function abrir(browser, nivel, gravou){
  const p = await H.abrir(browser, 'painel-ordens.html', { servidor: b => { if (b.op === 'upsert') { gravou.push(b); return { ok:true }; } return undefined; } });
  await p.evaluate(async a => {
    currentUser = { id:'u1', nome:'GER', nivel:a.nivel, lojas:['loja_mc'] };
    config.users = [currentUser, { id:'dir1', nome:'DIR', nivel:'diretoria' }];
    config.lojas = config.lojas && config.lojas.length ? config.lojas : [{ id:'loja_mc', nome:'MC', ativo:true }];
    caixaFechadoEm = async () => ({ fechado:true, por:'CAMILA' });
    const o = { id:'oD', codigoVia:'MC9P', cliente:'CLIENTE TESTE', status:'em_producao', lojaId:'loja_mc', data:'2026-12-15', vendedora:'Ana', valorTotal:1699.5, valorAVista:1560, acrescimoCartao:139.5, itens:[a.item], pagamentos:a.pags };
    orders.unshift(o); snapOrdem(o); window.__av = []; const _t = showToast; showToast = (m, x) => { window.__av.push(m); _t(m, x); };
    await openEditModal('oD');
  }, { nivel, item, pags });
  return p;
}
module.exports = { casos: [
  { nome: 'R-414: gerente dá 40% com o caixa fechado; o excesso é barrado', bug: 'MC299P: só a diretoria conseguia corrigir o desconto esquecido', rodar: async ({ t, browser }) => {
    const gravou = [];
    const p = await abrir(browser, 'gerente', gravou);
    t.igual(await p.locator('#editSave').count(), 0, 'o resto continua só leitura (R-045)');
    await p.click('#btnDescGerencia');
    await p.fill('#dgValor', '50'); await p.fill('#dgMotivo', 'esqueceu o desconto'); await p.click('#dgOk'); await p.waitForTimeout(200);
    t.igual(gravou.filter(b => b.table === 'ordens_servico').length, 0, '50% passa do que falta: não grava');
    await p.fill('#dgValor', '40'); await p.click('#dgOk'); await p.waitForTimeout(800);
    const r = await p.evaluate(() => orders.find(x => x.id === 'oD'));
    t.ok(r.valorTotal === 1075.5 && r.valorAVista === 936 && r.itens[0].valorUnitario === 936 && r.itens[0].ajusteTipo === 'desconto', 'valores: ' + JSON.stringify([r.valorTotal, r.valorAVista, r.itens[0]]));
    t.igual(JSON.stringify(r.pagamentos), JSON.stringify(pags), 'pagamentos intactos');
    t.ok(r.observacoes.length === 1 && r.observacoes[0].notificarPara.join() === 'dir1' && /ESQUECEU/.test(r.observacoes[0].descricao), 'diretoria avisada com o motivo');
    t.ok(gravou.some(b => b.table === 'ordens_servico' && b.params.row.payload.valorTotal === 1075.5), 'foi para o servidor');
    t.igual(p.errosJs.join(), '', 'sem erro de JavaScript');
    await p.context().close();
  } },
  { nome: 'R-414: vendedora não tem o botão', bug: '—', rodar: async ({ t, browser }) => {
    const p = await abrir(browser, 'vendedora', []);
    t.igual(await p.locator('#btnDescGerencia').count(), 0, 'sem botão para vendedora');
    await p.context().close();
  } },
] };
