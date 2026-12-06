/* 01/12 (REGRAS.md R-073): o card REFORMA mudou do ADM para o PDV. */
module.exports = { casos: [
  { nome: 'Reforma é submódulo e card do PDV, não do ADM', bug: 'card no lugar errado', rodar: async ({ t, ler }) => {
    const i = ler('index.html');
    const pdv = i.slice(i.indexOf('const PDV_SUBMODULOS'), i.indexOf('const CAIXA_SUBMODULOS'));
    const cx = i.slice(i.indexOf('const CAIXA_SUBMODULOS'), i.indexOf('let caixaSubAtual'));
    t.ok(/reforma:\{ label:'Orçamento de serviço on line'[^}]*reforma-admin\.html/.test(pdv) && !/reforma:/.test(cx), 'submódulo no PDV');
    const g = i.slice(i.indexOf('const GRUPO_CARDS'), i.indexOf('Segundo nível de cartões'));
    const gp = g.slice(g.indexOf('pdvg:'), g.indexOf('caixa: {')), gc = g.slice(g.indexOf('caixa: {'), g.indexOf('dashboard:'));
    t.ok(/titulo:'SERVIÇO ON LINE'/.test(gp) && !/titulo:'SERVIÇO ON LINE'/.test(gc), 'card no PDV');
    t.ok(/if\(ativo\('reforma'\)\) out\.push\('reforma'\)/.test(i) && /reforma:\['pdvg','reforma'\]/.test(i), 'permissão e atalho antigo');
  } },
] };
