/* R-274 (12/12, Felipe): Vilaça On Line bloco 9 — /cliente e cartão da vendedora levam à loja; live programada; indicação. DESLIGADO até ele mandar. */
const path = require('path');
const { RAIZ } = require('../lib/harness');
// página pública (sem login): define SUPABASE_URL/KEY antes do script e responde as funções com o servidor falso
async function abrir(browser, arquivo, { servidor }) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 }, hasTouch: true, isMobile: true, timezoneId: 'America/Sao_Paulo', locale: 'pt-BR', acceptDownloads: true });
  await ctx.addInitScript(() => { window.SUPABASE_URL = 'https://teste.supabase.co'; window.SUPABASE_ANON_KEY = 'anon'; });
  const page = await ctx.newPage(); page.errosJs = []; page.on('pageerror', e => page.errosJs.push(e.message));
  await page.route(/functions\/v1\//, async r => { let b = {}; try { b = JSON.parse(r.request().postData() || '{}'); } catch (e) { } const x = (b.params && b.op === 'clique') ? b : b; const res = servidor(x); await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(res === undefined ? { ok: true } : res) }); });
  await page.route(/fonts\.(googleapis|gstatic)\.com|jsdelivr/, r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.goto('file://' + path.join(RAIZ, arquivo), { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(400);
  return page;
}
const LINKS = { ok: true, contatos: [{ titulo: 'WhatsApp', url: 'https://wa.me/5532988307617' }], botoes: [], grupos: [], lojas: [] };
const futuro = (d) => new Date(Date.now() + d * 86400e3).toISOString();
function servidor(estado, faixa, promo) {
  return (b) => {
    estado.chamadas.push(b);
    if (b.op === 'links') return LINKS;
    if (b.op === 'faixa') return faixa;
    if (b.op === 'ver') return promo || { ativa: false };
    if (b.op === 'cartao') return { ok: true, nome: 'Ana', contatos: [{ titulo: 'WhatsApp', url: 'https://wa.me/5532988307617' }], lojas: [] };
    return { ok: true };
  };
}
async function linksPagina(browser, faixa, promo) {
  const estado = { chamadas: [] };
  const page = await abrir(browser, 'links.html', { servidor: servidor(estado, faixa, promo) });
  await page.waitForTimeout(900);
  return { page, estado };
}
module.exports = { casos: [
{ nome: 'R-274: servidor — faixa só com a chave ligada, live sem peças; indicação validada; chaves de clique; sem mensagem', bug: 'live vazando peças/preço antes da hora; indicação inventada bloqueando compra; mensagem saindo sozinha', rodar: async ({ t, ler }) => {
  const pub = ler('online-public.ts'), api = ler('online-api.ts'), ck = ler('online-checkout.ts'), cp = ler('cartao-publico.ts');
  t.ok(pub.indexOf('if (!ch || (ch as any).payload?.ligada !== true) return json({ ligada: false })') < pub.indexOf('body.op === "faixa"'), 'faixa atrás da chave: desligada responde só { ligada:false }');
  const faixa = pub.split('body.op === "faixa"')[1].split('const ctx = await carregar()')[0];
  t.ok(/eq\("status", "ao_vivo"\)/.test(faixa) && /eq\("status", "rascunho"\)\.gt\("agendada_para", new Date\(\)\.toISOString\(\)\)/.test(faixa), 'ao vivo ou a próxima programada no futuro');
  t.ok(!/campanha|itens|preco|produtos_estoque/.test(faixa), 'a faixa nunca toca peças nem preços');
  t.ok(/agendada_para/.test(api) && /não pode ser no passado/.test(api) && /if \(!bruto\) agendada = null/.test(api), 'live_salvar: grava, limpa se vazio, recusa passado');
  t.ok(/indicacaoDe\(p\)/.test(api) && /origem_link/.test(api), 'lista do painel mostra a indicação');
  t.ok(/\^cartao:\(\[a-z0-9-\]\{1,40\}\)\$/.test(ck) && /v === "cliente"/.test(ck) && /\(cont\[p\.base\] > 1 \|\| RES\.includes\(p\.base\)\) && p\.abrev/.test(ck), 'indicação só "cliente" ou cartao:<apelido de vendedora ativa>');
  t.ok(/indicacaoValida\(b\.indicacao, cfg\)[\s\S]{0,200}update\(\{ origem_link: ind \}\)/.test(ck) && /catch \(e\) \{ console\.error\("indicação"/.test(ck), 'grava origem_link sem nunca bloquear a compra');
  t.ok(/"loja-on-line", "minha-conta", "live", "live-agenda"\]/.test(cp), 'estatística aceita as 4 chaves novas');
  [pub, api.split('R-274')[0] ? api : api].forEach(() => {});
  t.ok(!/wa\.me|whatsapp|sendMail|\.send\(|enviarMensagem/i.test(faixa), 'faixa não manda mensagem nenhuma');
} },
{ nome: 'R-274: /cliente com a chave DESLIGADA fica igual (nenhum botão novo)', bug: 'botões do On Line aparecendo com a loja fora do ar', rodar: async ({ t, browser }) => {
  const { page, estado } = await linksPagina(browser, { ligada: false });
  t.ok(await page.locator('[data-chave="loja-on-line"],[data-chave="minha-conta"],[data-chave="live"],[data-chave="live-agenda"],.livebox').count() === 0, 'nenhum botão do On Line');
  t.ok(await page.locator('#abrirAcomp').count() === 1, 'página de sempre carregou');
  t.ok(estado.chamadas.some(c => c.op === 'faixa'), 'só pergunta a faixa');
  t.igual(page.errosJs.length, 0, 'sem erro de JS');
  await page.context().close();
} },
{ nome: 'R-274: /cliente ligada — no topo, 3 estados da live, agenda (.ics), Promoção continua acima, sem HTML injetado', bug: 'live sem data; .ics inválido; título virando HTML; On Line acima da Promoção', rodar: async ({ t, browser }) => {
  // programada (Brasília: 2026-12-20 19:00 = 22:00Z)
  let r = await linksPagina(browser, { ligada: true, live: { estado: 'programada', titulo: '<img src=x onerror=window.__xss=1>Live do Natal', quando: '2026-12-20T22:00:00.000Z' } }, { ativa: true, esgotado: false, restam: 5, promo: { titulo: 'Anel' } });
  let page = r.page;
  const ordem = await page.evaluate(() => Array.from(document.getElementById('conteudo').children).slice(0, 6).map(e => (e.getAttribute('data-chave') || e.className)));
  t.igual(JSON.stringify(ordem.slice(0, 4)), JSON.stringify(['promocao', 'loja-on-line', 'livebox', 'minha-conta']), 'Promoção acima; depois Loja On Line, Live, Minha conta; tudo antes dos contatos');
  const txt = await page.locator('.livebox').innerText();
  t.ok(/Próxima live: dom, 20\/12 às 19h/.test(txt), 'data e hora em Brasília: ' + txt.replace(/\n/g, ' '));
  t.ok(await page.evaluate(() => !window.__xss) && await page.locator('.livebox img').count() === 0, 'título malicioso não vira HTML');
  t.ok((await page.locator('[data-chave="loja-on-line"]').getAttribute('href')) === '/loja?de=cliente' && (await page.locator('[data-chave="minha-conta"]').getAttribute('href')) === '/conta', 'links da loja e da conta');
  t.ok(/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/.test(await page.locator('.livebox a').getAttribute('href')) && /dates=20261220T220000Z%2F20261220T230000Z|dates=20261220T220000Z\/20261220T230000Z/.test(await page.locator('.livebox a').getAttribute('href')), 'link do Google Agenda em UTC');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#agIcs')]);
  const ics = require('fs').readFileSync(await dl.path(), 'utf8');
  t.ok(/BEGIN:VCALENDAR/.test(ics) && /DTSTART:20261220T220000Z/.test(ics) && /DTEND:20261220T230000Z/.test(ics) && /TRIGGER:-PT10M/.test(ics) && /URL:https:\/\/vilaca\.app\/live/.test(ics) && /\r\n/.test(ics) && /END:VCALENDAR/.test(ics), '.ics válido: início UTC, 1 h, lembrete 10 min, link da live');
  t.ok(r.estado.chamadas.some(c => c.op === 'clique' && c.params && c.params.chave === 'live-agenda'), 'clique em Adicionar à agenda é contado');
  t.igual(page.errosJs.length, 0, 'sem erro de JS');
  await page.context().close();
  // ao vivo
  r = await linksPagina(browser, { ligada: true, live: { estado: 'ao_vivo', titulo: 'Live' } }); page = r.page;
  t.ok(/Ao vivo agora/.test(await page.locator('[data-chave="live"]').innerText()) && (await page.locator('[data-chave="live"]').getAttribute('href')) === '/live?de=cliente', 'ao vivo → /live');
  await page.context().close();
  // nenhuma
  r = await linksPagina(browser, { ligada: true, live: { estado: 'nenhuma' } }); page = r.page;
  t.ok(/Nenhuma live programada/.test(await page.locator('.btn.apagado').innerText()) && await page.locator('.btn.apagado').getAttribute('href') === null, 'sem live → "Nenhuma live programada" sem link');
  await page.context().close();
} },
{ nome: 'R-274: cartão da vendedora e loja levam a indicação', bug: 'compra sem saber quem indicou; botão do cartão sem a indicação', rodar: async ({ t, browser, ler }) => {
  const estado = { chamadas: [] };
  const page = await abrir(browser, 'cartao.html', { servidor: servidor(estado, { ligada: true, live: { estado: 'nenhuma' } }) });
  await page.waitForTimeout(900);
  t.ok(/\/loja\?de=cartao:/.test((await page.locator('[data-chave],a.btn.vinho').first().getAttribute('href')) || ''), 'botão Loja On Line do cartão leva ?de=cartao:<apelido> (primeiro do cartão)');
  await page.context().close();
  const off = await abrir(browser, 'cartao.html', { servidor: servidor({ chamadas: [] }, { ligada: false }) });
  await off.waitForTimeout(900);
  t.ok(await off.locator('a[href*="/loja"]').count() === 0, 'desligada: cartão sem botão novo');
  await off.context().close();
  const sac = ler('loja-sacola.js');
  t.ok(/vilaca_de_v1/.test(sac) && /sessionStorage\.setItem\(DE, d\)/.test(sac) && /\^\(cliente\|cartao:\[a-z0-9-\]\{1,40\}\)\$/.test(sac) && /indicacao:indicacao\(\)/.test(sac), 'loja-sacola guarda ?de= só na aba e manda no reservar');
  const site = ler('site.html'), ra = ler('reforma-admin.html');
  t.ok(/Programar para \(horário de Brasília\)/.test(site) && /liveDataIso/.test(site) && /Date\.UTC\(\+m\[1\], \+m\[2\]-1, \+m\[3\], \+m\[4\]\+3/.test(site), 'SITE › Lives: "Programar para" convertido de Brasília para UTC');
  t.ok(/Indicação: \$\{escapeHtml\(p\.indicacao\)\}/.test(ra), 'aba Loja On Line mostra a indicação');
} },
] };
