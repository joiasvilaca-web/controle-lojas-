/* R-370 (17/12, Felipe): auditoria de segurança — etapa 3. */
module.exports = { casos: [
{ nome: "R-370: funções de escape também trocam a aspa simples (')", bug: "texto com ' quebrava atributo HTML e abria brecha de XSS", rodar: async ({ t, ler }) => {
  const alvos = [
    ['reforma-admin.html', /function escapeHtml\(s\)\{[^\n]*\}/],
    ['reforma.html', /function esc\(s\)\{[^\n]*\}/],
    ['marketing.html', /function escapeHtml\(s\)\{[^\n]*\}/],
    ['gastos.html', /const esc = s=>[^\n]*;/],
    ['lancamentos.html', /function esc\(s\)\{[^\n]*\}/],
    ['vilaca-extras.js', /function esc\(s\)\{[^\n]*\}/],
    ['termo-ouro.html', /const esc = s => [^\n]*;/],
    ['salvar-seguro.js', /function esc\(s\)\{[^\n]*\}/],
    ['atendimento.html', /const esc = s => String\(s == null[^\n]*;/],
  ];
  for (const [arq, re] of alvos) {
    const m = ler(arq).match(re); t.ok(!!m, arq + ': achou a função');
    if (!m) continue;
    const src = m[0].startsWith('const') ? m[0].replace(/^const (\w+) = /, 'return ').replace(/;$/, '') : m[0] + '; return ' + m[0].match(/function (\w+)/)[1];
    const f = new Function(src)();
    t.ok(f(`a'b"<c>&`) === 'a&#39;b&quot;&lt;c&gt;&amp;', arq + ': escapa & < > " e \'');
  }
} },
{ nome: 'R-370: telas que recebem a sessão (auth) só aceitam mensagem da própria origem', bug: 'produtos-app, O.S. terceirizada, controle de horas, insumos, produção e reforma-admin aceitavam auth de qualquer site', rodar: async ({ t, ler }) => {
  for (const arq of ['produtos-app.html', 'os-terceirizada.html', 'controle-horas.html', 'insumos.html', 'producao.html', 'reforma-admin.html']) {
    const h = ler(arq); const i = h.search(/d\.type *=== *'auth'|d\.type!=='auth'/);
    const antes = h.slice(Math.max(0, i - 400), i);
    t.ok(/if\(ev\.source !== window && ev\.origin !== window\.location\.origin\) return;/.test(antes), arq + ': confere ev.origin antes de usar a sessão');
  }
  t.ok(/ev\.source !== window\.parent \|\| \(ev\.source !== window && ev\.origin !== window\.location\.origin\)/.test(ler('site.html')), 'site.html confere origem e janela pai');
} },
{ nome: 'R-370: busca de cliente não deixa mudar o filtro do banco', bug: 'termo com parênteses/aspas ia direto para o .or() do PostgREST', rodar: async ({ t, ler }) => {
  const g = ler('db-gateway.ts'); const m = g.match(/const termo=termoBruto\.replace\((\/[^\n]*?\/g),/);
  t.ok(!!m, 'searchClients limpa o termo');
  const re = eval(m[1]); const limpo = 'ana),id.neq.0,(x"\\:'.replace(re, ' ');
  t.ok(!/[,()"\\:]/.test(limpo), 'sem vírgula, parênteses, aspas, barra e dois-pontos');
  t.ok('123.456.789-00'.replace(re, ' ') === '123.456.789-00', 'CPF com ponto e traço continua buscando');
  const a = ler('atendimento-api.ts'); t.ok(/String\(body\.busca\)\.replace\(\/\[%,\(\)"\\\\:\]\/g/.test(a), 'busca do Atendimento também limpa');
} } ] };
