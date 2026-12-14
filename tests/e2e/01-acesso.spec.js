const { ROBOS, BASE, novaSessao, entrar, sessao } = require('./lib');
const MENU_PADRAO = ['PAINEL', 'PDV', 'ADM', 'AGENDA', 'LANÇAMENTOS', 'CONFIGURAÇÕES', 'AJUDA'];
const rotulos = p => p.evaluate(() => [...document.querySelectorAll('.side-label')].map(e => e.textContent.trim()).filter(x => x && !/^(Tema|Sair)/.test(x)));
module.exports = {
  titulo: 'Login, sessão e menu por nível',
  casos: [
    { nome: 'os 4 níveis entram e veem o menu certo', rodar: async (c) => {
      const esperado = { diretoria: MENU_PADRAO, gerente: MENU_PADRAO, vendedora: MENU_PADRAO, oficina: ['ADM', 'AGENDA', 'CONFIGURAÇÕES', 'AJUDA'] };
      for (const nivel of Object.keys(ROBOS)) {
        const p = await sessao(c, nivel);
        c.t.ok(await p.locator('#btnLogoutShell').isVisible(), nivel + ': entrou no sistema (botão Sair visível)');
        c.t.ok((await p.locator('#btnAvatarUser').getAttribute('title')).includes(ROBOS[nivel]), nivel + ': usuário certo no avatar');
        const r = await rotulos(p);
        c.t.ok(JSON.stringify(r) === JSON.stringify(esperado[nivel]), nivel + ': menu = ' + esperado[nivel].join(', ') + (JSON.stringify(r) === JSON.stringify(esperado[nivel]) ? '' : ' (veio: ' + r.join(', ') + ')'));
        c.t.ok(await p.locator('#faixaAmbiente').count() > 0, nivel + ': faixa "TESTE" visível (impossível confundir com a produção)');
      }
    } },
    { nome: 'usuário que não existe é recusado e não entra', rodar: async (c) => {
      const p = await novaSessao(c.browser); (c.paginas = c.paginas || []).push(p);
      await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#loginUser');
      await p.fill('#loginUser', 'ROBO INEXISTENTE'); await p.fill('#loginPass', 'senha-errada-123'); await p.click('#btnLogin'); await p.waitForTimeout(3000);
      c.t.ok(await p.locator('#loginUser').isVisible(), 'continua na tela de login');
      c.t.ok(!(await p.locator('#btnLogoutShell').isVisible().catch(() => false)), 'não abriu o sistema');
    } },
    { nome: 'recarregar a página mantém a sessão; sair volta ao login', rodar: async (c) => {
      const p = await sessao(c, 'vendedora');
      await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(3500);
      c.t.ok(await p.locator('#btnLogoutShell').isVisible().catch(() => false), 'após recarregar continua logada');
      await p.locator('#btnLogoutShell').click(); await p.waitForTimeout(2500);
      const sair = p.getByRole('button', { name: /^(Sair|Confirmar|Sim)/ }); if (await sair.first().isVisible().catch(() => false)) { await sair.first().click(); await p.waitForTimeout(2000); }
      c.t.ok(await p.locator('#loginUser').isVisible().catch(() => false), 'depois de Sair mostra o login de novo');
    } },
    { nome: 'a página do sistema de teste está ligada ao banco de teste', rodar: async (c) => {
      const p = await sessao(c, 'diretoria');
      const amb = await p.evaluate(() => ({ a: window.AMBIENTE, u: window.SUPABASE_URL }));
      c.t.ok(amb.a === 'teste' && /mpgkvstzigeaimuynpxc/.test(amb.u), 'AMBIENTE=teste e banco mpgkvstzigeaimuynpxc');
    } },
  ],
};
