/* 01/12 (REGRAS.md R-073): o card REFORMA mudou do ADM para o PDV.
   16/12 (Felipe, Bloco 4 do redesign): voltou para o ADM — o teste agora exige o card no ADM (e fora do PDV). */
module.exports = { casos: [
  { nome: 'Serviço On Line é submódulo e card do ADM, não do PDV', bug: 'card no lugar errado', rodar: async ({ t, ler }) => {
    const i = ler('index.html');
    const pdv = i.slice(i.indexOf('const PDV_SUBMODULOS'), i.indexOf('const CAIXA_SUBMODULOS'));
    const cx = i.slice(i.indexOf('const CAIXA_SUBMODULOS'), i.indexOf('let caixaSubAtual'));
    t.ok(/reforma:\{ label:'Serviço On Line'[^}]*reforma-admin\.html/.test(cx) && !/reforma:/.test(pdv), 'submódulo no ADM');
    const g = i.slice(i.indexOf('const GRUPO_CARDS'), i.indexOf('Segundo nível de cartões'));
    const gp = g.slice(g.indexOf('pdvg:'), g.indexOf('caixa: {')), gc = g.slice(g.indexOf('caixa: {'), g.indexOf('dashboard:'));
    t.ok(/titulo:'SERVIÇO ON LINE'/.test(gc) && !/titulo:'SERVIÇO ON LINE'/.test(gp), 'card no ADM');
    const pp = i.slice(i.indexOf('function subPdvPermitidos'), i.indexOf('function subCaixaPermitidos')), pc = i.slice(i.indexOf('function subCaixaPermitidos'), i.indexOf('function subCaixaPermitidos') + 2500);
    t.ok(/currentPermissoes\['reforma'\] && currentPermissoes\['reforma'\]\.ativo\) out\.push\('reforma'\)/.test(pc) && !/'reforma'/.test(pp), 'permissão `reforma` libera no ADM e não no PDV');
    t.ok(/reforma:\['caixa','reforma'\]/.test(i), 'atalho antigo abre no ADM');
    t.ok(!/data-grupo="pdvg"\]\[data-sub="reforma"/.test(i), 'nenhum seletor do card aponta mais para o PDV');
  } },
] };
