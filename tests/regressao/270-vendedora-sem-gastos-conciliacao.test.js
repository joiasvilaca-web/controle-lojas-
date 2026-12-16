/* 16/12 (Felipe, R-348): vendedora não vê Gastos nem Conciliação; gerente e diretoria continuam vendo. */
const H = require('../lib/harness');
module.exports = { casos: [
  { nome: 'Vendedora: Gastos e Conciliação desligados (padrão e permissão salva); gerente e diretoria mantêm', bug: 'vendedora enxergava Gastos e Conciliação', rodar: async ({ browser, t }) => {
    const page = await H.abrir(browser, 'index.html', { entrar: false });
    const r = await page.evaluate(() => {
      const ativo = (u, k) => !!(permissoesDoUsuario(u)[k] || {}).ativo;
      const salvaAtiva = { nivel: 'vendedora', permissoes: { gastos: { ativo: true }, conciliacao: { ativo: true } } };
      return { vPad: [ativo({ nivel: 'vendedora' }, 'gastos'), ativo({ nivel: 'vendedora' }, 'conciliacao')],
        vSalva: [ativo(salvaAtiva, 'gastos'), ativo(salvaAtiva, 'conciliacao')],
        vOutros: [ativo({ nivel: 'vendedora' }, 'vendas'), ativo({ nivel: 'vendedora' }, 'os'), ativo({ nivel: 'vendedora' }, 'transferencias')],
        g: [ativo({ nivel: 'gerente' }, 'gastos'), ativo({ nivel: 'gerente' }, 'conciliacao')], d: [ativo({ nivel: 'diretoria' }, 'gastos'), ativo({ nivel: 'diretoria' }, 'conciliacao')] };
    });
    t.igual(r.vPad.join(), 'false,false', 'vendedora padrão sem Gastos/Conciliação');
    t.igual(r.vSalva.join(), 'false,false', 'vendedora com permissão salva ativa continua sem');
    t.igual(r.vOutros.join(), 'true,true,true', 'o resto da vendedora não mudou');
    t.igual(r.g.join(), 'true,true', 'gerente mantém');
    t.igual(r.d.join(), 'true,true', 'diretoria mantém');
    t.igual(page.errosJs.length, 0, 'sem erro de JavaScript');
    await page.context().close();
  } },
] };
