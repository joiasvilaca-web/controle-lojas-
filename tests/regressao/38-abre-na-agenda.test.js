/* 21/11 — Ao abrir o app (login / aba nova), todos caíam na AGENDA quando o acesso tinha o módulo; F5 continua restaurando onde estava.
   16/12 (Felipe, R-354): a tela inicial passou a depender do nível — vendedora no PDV, diretoria e gerente (inclusive Administração)
   no Dashboard (Visão geral, período Dia = total vendido por dia), Oficina no ADM. A Agenda deixou de ser a tela inicial. */
module.exports = { casos: [
  { nome: 'Shell: tela inicial por nível (vendedora → PDV, diretoria/gerente → Dashboard no Dia, oficina → ADM)', bug: 'app abria na Agenda para todos', rodar: async ({ t, ler }) => {
    const s = ler('index.html');
    const i = s.indexOf('function enterShell('); t.ok(i > 0, 'enterShell existe');
    const corpo = s.slice(i, s.indexOf('\nfunction ', i + 10));
    t.ok(/moduloInicial = moduloInicialDoNivel\(permitidos\) \|\| moduloInicial;/.test(corpo), 'enterShell usa a regra por nível');
    t.ok(!/moduloInicial = 'agenda'/.test(corpo), 'a Agenda não é mais a tela inicial');
    t.ok(/if\(!recarga \|\| !moduloInicial\)/.test(corpo), 'F5 na mesma aba continua restaurando (R-351)');
    const ini = s.indexOf('function moduloInicialDoNivel('); t.ok(ini > 0, 'moduloInicialDoNivel existe');
    const fonte = s.slice(ini, s.indexOf('\n}\n', ini) + 2);
    const ls = {}; const sb = { currentUser: null, localStorage: { setItem: (k, v) => { ls[k] = v; } } };
    require('vm').runInNewContext(fonte + '\nthis.f = moduloInicialDoNivel;', sb);
    const todos = ['agenda', 'dashboard', 'pdvg', 'caixa', 'atendimento'].map(id => ({ id }));
    const com = (nivel, perm) => { sb.currentUser = { nivel }; return sb.f(perm || todos); };
    t.igual(com('vendedora'), 'pdvg', 'vendedora abre no PDV');
    t.igual(com('gerente'), 'dashboard', 'gerente (e Administração) abre no Dashboard');
    t.igual(com('diretoria'), 'dashboard', 'diretoria abre no Dashboard');
    t.igual(ls.vilaca_dash_aba, 'geral', 'Dashboard abre na Visão geral (período Dia)');
    t.igual(com('oficina'), 'caixa', 'oficina abre no ADM');
    t.igual(com('vendedora', [{ id: 'caixa' }]), 'caixa', 'vendedora sem PDV cai no ADM');
    t.igual(com('gerente', [{ id: 'pdvg' }]), null, 'sem o módulo: segue a regra antiga (primeiro permitido)');
    t.ok(/const ini = moduloInicialDoNivel\(perm\); if\(ini\) alvo = perm\.find\(m=>m\.id===ini\);/.test(s), 'depois de escolher a loja, vai para a tela do nível');
  } },
] };
