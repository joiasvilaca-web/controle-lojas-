const { BASE, novaSessao } = require('./lib');
const ROTAS = ['/loja', '/promo', '/cliente', '/conta', '/live', '/provador', '/links'];
module.exports = {
  titulo: 'Páginas públicas (cliente) abrem sem erro de código',
  casos: ROTAS.map(rota => ({ nome: 'página pública ' + rota + ' abre e mostra conteúdo', rodar: async c => {
    const p = await novaSessao(c.browser); (c.paginas = c.paginas || []).push(p);
    await p.goto(BASE + rota, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(4000);
    const txt = await p.evaluate(() => document.body.innerText.trim());
    c.t.ok(txt.length > 20, rota + ': tem conteúdo (' + txt.length + ' caracteres)');
    c.t.ok(!/Application error|Internal Server Error|Cannot GET/i.test(txt), rota + ': sem tela de erro do servidor');
    c.t.ok((p.errosJs || []).length === 0, rota + ': sem erro de JavaScript' + ((p.errosJs || []).length ? ' → ' + p.errosJs[0] : ''));
  } })),
};
