/* 16/12 (Felipe): app do cliente — "o botão de compra dá erro". O aviso de erro do Finalizar compra nascia escondido (display:none)
   e nunca aparecia: a cliente tocava e não acontecia nada. Também: variações já abertas, foto do app na sacola, "1 dia útil". */
const H = require('../lib/harness'); const path = require('path'); const fs = require('fs');
const PECA = { id: 'p1', slug: 'pingente', nome: 'Pingente', preco: 399, disponivel: true, selo: 'pronta', seloTexto: 'Pronta entrega', fotos: [], variacoes: [{ nome: 'FILHA', qtd: 2 }, { nome: 'FILHO', qtd: 0 }] };
const SACOLA = { ok: true, fila: false, erros: [], problemas: [], subtotal: 399, parcelasMax: 12, misto: false, grupos: [{ chave: 'loja_ec', lojaId: 'loja_ec', lojaNome: 'Vilaça Ecommerce', subtotal: 399, subtotalCartao: 478.8, producao: false, retiradaOk: false, linhas: [{ produtoId: 'p1', nome: 'PINGENTE', foto: null, preco: 399, quantidade: 1, entrega: 'estoque', variacao: 'FILHA' }] }] };
async function abrir(browser, busca, ls) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'pt-BR' });
  if (ls) await ctx.addInitScript(o => { for (const k in o) try { localStorage.setItem(k, o[k]); } catch (e) { } }, ls);
  const p = await ctx.newPage(); p.errosJs = []; p.on('pageerror', e => p.errosJs.push(e.message)); p.chamadas = [];
  await p.route(/^file:\/\/\/[^/]+\.(js|css)$|^file:\/\/\/cli\//, r => { const f = path.join(H.RAIZ, new URL(r.request().url()).pathname); return fs.existsSync(f) ? r.fulfill({ status: 200, contentType: /css$/.test(f) ? 'text/css' : 'text/javascript', body: fs.readFileSync(f, 'utf8') }) : r.fulfill({ status: 404, body: '' }); });
  await p.route(/^https?:\/\//, async r => {
    if (!/functions\/v1\//.test(r.request().url())) return r.fulfill({ status: 200, contentType: 'text/javascript', body: '' });
    let b = {}; try { b = JSON.parse(r.request().postData() || '{}'); } catch (e) { } p.chamadas.push(b.op);
    const res = b.op === 'peca' ? { ligada: true, peca: PECA, relacionados: [] } : b.op === 'sacola' ? SACOLA : b.op === 'frete' ? { grupos: [{ chave: 'loja_ec', servicos: [{ servico: 'SEDEX', codigo: '1', valor: 10, prazoDias: 1 }, { servico: 'PAC', codigo: '2', valor: 16, prazoDias: 5 }] }] } : { error: 'Peça esgotou agora.' };
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(res) });
  });
  await p.goto('file://' + path.join(H.RAIZ, 'loja.html') + busca, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(900);
  return p;
}
module.exports = { casos: [
  { nome: 'Sacola: o erro do Finalizar compra aparece na tela (validação e recusa do servidor)', bug: '#sacErro nascia com display:none e nunca era mostrado: tocar em Finalizar compra não fazia nada', rodar: async ({ browser, t }) => {
    const p = await abrir(browser, '?sacola=1', { vilaca_sacola_v1: JSON.stringify([{ id: 'p1', qtd: 1, v: 'FILHA' }]) });
    await p.waitForSelector('#btFim'); t.ok(!(await p.locator('#sacErro').isVisible()), 'sem erro, o aviso fica escondido');
    await p.click('#btFim'); await p.waitForTimeout(200);
    t.ok(await p.locator('#sacErro').isVisible(), 'aviso visível quando falta o celular'); t.ok(/celular/i.test(await p.locator('#sacErro').innerText()), 'texto do aviso');
    await p.fill('#cTel', '32999998888'); await p.fill('#eCep', '36010000'); await p.getByRole('button', { name: 'Calcular frete' }).click(); await p.waitForTimeout(400);
    t.ok(!(await p.locator('#sacErro').isVisible()), 'o aviso some quando o erro é limpo');
    t.ok(/SEDEX — R\$ 10,00 · 1 dia útil/.test(await p.locator('#fretes').innerText()), '"1 dia útil" no singular'); t.ok(/5 dias úteis/.test(await p.locator('#fretes').innerText()), 'plural mantido');
    await p.locator('#fretes input[type=radio]').first().click(); await p.click('#btFim'); await p.waitForTimeout(400);
    t.ok(p.chamadas.includes('reservar'), 'chamou a reserva'); t.ok(await p.locator('#sacErro').isVisible(), 'recusa do servidor aparece'); t.ok(/esgotou/.test(await p.locator('#sacErro').innerText()), 'mensagem do servidor na tela');
    t.igual(await p.locator('#btFim').innerText(), 'Finalizar compra', 'botão volta a ficar livre'); t.igual(p.errosJs.length, 0, 'sem erro de JS'); await p.context().close();
  } },
  { nome: 'Peça com variações: as opções já aparecem abertas e a escolha é obrigatória', bug: 'as variações ficavam escondidas atrás do botão Ver variações; a cliente não achava onde escolher', rodar: async ({ browser, t }) => {
    const p = await abrir(browser, '?p=pingente'); await p.waitForSelector('.peca');
    t.ok(await p.getByRole('button', { name: /FILHA · 2 un\./ }).isVisible(), 'variação visível sem tocar em nada'); t.ok(await p.getByRole('button', { name: /FILHO · esgotada/ }).isDisabled(), 'esgotada não pode ser escolhida');
    await p.getByRole('button', { name: 'Adicionar à sacola' }).click(); await p.waitForTimeout(200);
    t.ok(/Escolha a variação antes de adicionar/.test(await p.locator('.corpo').innerText()), 'sem escolha não adiciona'); t.igual(await p.evaluate(() => localStorage.getItem('vilaca_sacola_v1')), null, 'sacola intacta');
    t.igual(p.errosJs.length, 0, 'sem erro de JS'); await p.context().close();
  } },
  { nome: 'Servidor: a sacola usa a foto tratada do app (mesma da vitrine)', bug: 'a peça aparecia sem foto na sacola (o checkout só lia as fotos do cadastro)', rodar: async ({ t, ler }) => {
    const s = ler('online-checkout.ts'); t.ok(/from\("app_produtos"\)\.select\("produto_id,fotos"\)\.in\("produto_id", ids\)/.test(s), 'lê as fotos do app'); t.ok(/const foto = fotoApp\(id\) \|\| /.test(s), 'foto do app vem primeiro');
  } },
] };
