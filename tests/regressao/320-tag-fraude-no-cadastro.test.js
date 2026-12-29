/* Obs.: o app passa o que se digita para maiúsculas, por isso os textos esperados em caixa alta.
 * R-404 (29/12, Felipe): tag fixa FRAUDE no cadastro do cliente, com informações registradas (quem e quando). */
const H = require('../lib/harness.js');
const abrirCad = async (browser, w, gravou, cli, ver) => {
  const p = await H.abrir(browser, 'index.html', { w, servidor: b => { if (b.op === 'upsert') { gravou.push(b); return { ok: true }; } return undefined; } });
  await p.evaluate(([c, v]) => { currentUser = { id: 'u1', nome: 'TESTE', nivel: 'diretoria' }; openClienteModalCadastro(c, v); }, [cli, !!ver]);
  return p;
};
const maria = { id: 'c1', nome: 'MARIA', telefone: '(32) 99999-0000', observacoes: 'gosta de ouro', tags: [], credito: 5 };
const tag = p => p.locator('#ccTagsBox [data-tagsel]', { hasText: /^FRAUDE$/ });
module.exports = { casos: [
{ nome: 'R-404 marcar FRAUDE abre o campo de informações e grava texto, quem e quando', bug: 'não havia tag de fraude nem lugar próprio para contar o caso', rodar: async ({ t, browser }) => {
  for (const w of [1300, 360]) {
    const g = []; const p = await abrirCad(browser, w, g, maria);
    t.igual(await tag(p).count(), 1, 'tag existe mesmo sem ninguém criar'); t.ok(!(await p.isVisible('#ccFraudeInfo')), 'campo escondido sem a tag');
    await tag(p).click(); t.ok(await p.isVisible('#ccFraudeInfo'), 'campo aparece');
    await p.fill('#ccFraudeInfo', 'Cartão contestado <b>x</b>');
    const cx = await p.locator('#ccFraudeInfo').boundingBox(); t.ok(cx.x >= 0 && cx.x + cx.width <= w, 'cabe na tela');
    if (process.env.FOTO) await p.locator('#ccFraudeBox').screenshot({ path: process.env.FOTO + w + '.png' });
    await p.click('#ccSalvar'); await p.waitForTimeout(400);
    const c = (g.find(b => b.table === 'clientes_cadastro') || { params: { row: { payload: {} } } }).params.row.payload;
    t.ok((c.tags || []).includes('tag_fraude'), 'tag gravada'); t.ok(c.fraudeInfos && c.fraudeInfos.length === 1 && c.fraudeInfos[0].texto === 'CARTÃO CONTESTADO <B>X</B>' && c.fraudeInfos[0].por === 'TESTE' && c.fraudeInfos[0].em, 'informação com autor e data');
    t.ok(/^gosta de ouro$/i.test(c.observacoes) && c.credito === 5, 'o resto do cadastro não muda');
    t.igual(p.errosJs.length, 0, p.errosJs.join('|')); await p.context().close();
  }
} },
{ nome: 'R-404 informação nova soma na anterior; tirar a tag não apaga o histórico; só leitura mostra', bug: '—', rodar: async ({ t, browser }) => {
  const com = { ...maria, tags: ['tag_fraude'], fraudeInfos: [{ em: '2026-12-01T12:00:00Z', por: 'ANA', texto: 'primeiro <i>caso</i>' }] };
  let g = [], p = await abrirCad(browser, 1300, g, com);
  t.ok(/01\/12\/2026.*ANA[\s\S]*primeiro <i>caso<\/i>/.test(await p.innerText('#ccFraudeHist')), 'histórico em texto puro, com data e nome');
  await p.fill('#ccFraudeInfo', 'segundo'); await tag(p).click(); t.ok(!(await p.isVisible('#ccFraudeInfo')) && await p.isVisible('#ccFraudeHist'), 'sem tag: histórico continua');
  await tag(p).click(); await p.click('#ccSalvar'); await p.waitForTimeout(400);
  const c = g.find(b => b.table === 'clientes_cadastro').params.row.payload; t.igual(c.fraudeInfos.map(x => x.texto).join('|'), 'primeiro <i>caso</i>|SEGUNDO', 'somou');
  await p.context().close();
  p = await abrirCad(browser, 1300, [], com, true); t.ok(await p.isVisible('#ccFraudeHist') && !(await p.isVisible('#ccFraudeInfo')), 'só leitura'); await p.context().close();
} },
{ nome: 'R-404 FRAUDE é fixa: aparece no filtro e na lista, sem lápis; tag criada à mão com o mesmo nome não duplica', bug: '—', rodar: async ({ t, browser }) => {
  const p = await H.abrir(browser, 'index.html');
  const r = await p.evaluate(() => {
    const box = document.createElement('div'); document.body.appendChild(box); podeEditarTagsCli = () => true; config = config || {};
    config.tagsClientes = [{ id: 'v', nome: 'VIP', cor: '#000' }]; montarTagsEditor(box, null, {});
    const a = { lista: tagsClientesLista().map(x => x.nome), lapis: [...box.querySelectorAll('[data-tagedit]')].map(b => b.dataset.tagedit), chip: tagsDoClienteHtml({ tags: ['tag_fraude'] }) };
    config.tagsClientes = [{ id: 'z', nome: 'Fraude', cor: '#000' }]; a.dup = tagsClientesLista().length; a.tem = temTagFraude(['z']); return a;
  });
  t.igual(r.lista.join(), 'VIP,FRAUDE', 'na lista'); t.igual(r.lapis.join(), 'v', 'sem lápis na FRAUDE'); t.ok(/FRAUDE/.test(r.chip), 'chip na lista de clientes'); t.ok(r.dup === 1 && r.tem, 'não duplica');
  await p.context().close();
} },
] };
