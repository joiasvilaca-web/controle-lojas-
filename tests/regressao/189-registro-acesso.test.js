/* R-257 (11/12, Felipe): login grava IP/aparelho, avisa aparelho novo; trava leve do F12 só na gestão. */
module.exports = { casos: [
{ nome: 'R-257: IP, aparelho e aparelho novo no login', bug: 'login não gravava IP nem reconhecia aparelho', rodar: async ({ t, ler }) => {
  const g = ler('db-gateway.ts'), i = ler('index.html'), l = ler('log.html');
  t.ok(/function ipDe\(/.test(g) && /function aparelhoDe\(/.test(g) && /async function aparelhoConhecido\(/.test(g), 'helpers de IP e aparelho');
  t.ok(/acao:"login_aparelho_novo"/.test(g) && /detalhe:\{ ip, aparelho: apNome, aparelhoId: apId\|\|null, novo: !conhecido \}/.test(g), 'login grava detalhe e gera aparelho novo');
  t.ok(/op==="acessosResumo"/.test(g) && /aparelhosNovos/.test(g), 'op acessosResumo');
  t.ok(/localStorage\.getItem\('vilaca_aparelho'\)/.test(i) && /aparelhoId: aparelhoId\(\)/.test(i), 'index envia aparelhoId');
  t.ok(/login_aparelho_novo/.test(l) && /acessosResumo/.test(l) && /btnAcessos/.test(l), 'Log mostra acessos');
} },
{ nome: 'R-257: trava leve do F12 só na gestão', bug: 'inspecionar livre nas telas da gestão', rodar: async ({ t, ler }) => {
  const tema = ler('tema.js'), promo = ler('promo.html'), log = ler('log.html');
  t.ok(/contextmenu/.test(tema) && /F12/.test(tema) && /vilaca_dev/.test(tema), 'tema.js bloqueia F12/botão direito com liberação ?dev=1');
  t.ok(/src="tema\.js"/.test(log) && !/src="tema\.js"/.test(promo), 'páginas públicas não carregam a trava');
} },
] };
