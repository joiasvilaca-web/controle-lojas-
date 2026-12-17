/* R-368 (17/12, Felipe): auditoria de segurança — etapa 1. */
module.exports = { casos: [
{ nome: 'R-368: gateway só exclui por id (sem exclusão em massa)', bug: 'vendedora apagava clientes/produtos/RH por qualquer coluna', rodar: async ({ t, ler }) => {
  const g = ler('db-gateway.ts'); const d = g.slice(g.indexOf('if (op==="delete")'), g.indexOf('if (op==="delete")') + 1500);
  t.ok(/if \(column!=="id"\) return json\(\{error:"exclusão permitida apenas por id"\},400\);/.test(d), 'delete exige column id para todos');
  t.ok(d.indexOf('column!=="id"') < d.indexOf('CAMPO_LOJA_POR_TABELA'), 'a trava vale antes da regra de loja (todas as tabelas)');
} },
{ nome: 'R-368: RH (dp_*) fora da gestão só o próprio registro em selectOne/upsert/delete', bug: 'ficha de RH de outra pessoa legível/editável pelo id', rodar: async ({ t, ler }) => {
  const g = ler('db-gateway.ts');
  t.ok(/const TABELAS_DP=\["dp_funcionarios","dp_registros"\];/.test(g), 'lista das tabelas de RH');
  const so = g.slice(g.indexOf('if (op==="selectOne")'), g.indexOf('if (op==="selectAll")') > g.indexOf('if (op==="selectOne")') ? g.indexOf('if (op==="selectAll")') : g.indexOf('if (op==="selectOne")') + 900);
  t.ok(/TABELAS_DP\.includes\(table\)&&!ehGestao\(user\)&&!dpDoProprio\(data\.payload,user\)\) return json\(\{data:null\}\)/.test(so), 'selectOne esconde RH alheio');
  const up = g.slice(g.indexOf('if (op==="upsert")'), g.indexOf('if (op==="upsert")') + 1400);
  t.ok(/TABELAS_DP\.includes\(table\)&&!ehGestao\(user\)/.test(up) && /dpDoProprio\(row\.payload,user\)/.test(up) && /dpDoProprio\(ex\.payload,user\)/.test(up), 'upsert confere o enviado e o que já existe');
  const dpDoProprio = new Function('return ' + g.match(/function dpDoProprio[\s\S]*?\n/)[0].replace(/: any|: boolean/g, ''))();
  t.ok(dpDoProprio({ funcionarioId: 'f1' }, { funcionarioId: 'f1' }) === true, 'o próprio passa');
  t.ok(dpDoProprio({ funcionarioId: 'f2' }, { funcionarioId: 'f1' }) === false, 'outra pessoa não passa');
  t.ok(dpDoProprio({ funcionarioId: undefined }, { funcionarioId: undefined }) === false, 'sem funcionário vinculado não passa');
} },
{ nome: 'R-368: mensagens entre janelas só da mesma origem (token não vaza para site malicioso)', bug: 'origem "null" aceita: site externo pedia o token pela mensagem ready/appprodEmbed', rodar: async ({ t, ler }) => {
  const h = ler('index.html'); const ini = h.indexOf('function mensagemConfiavel'); const fim = h.indexOf('\n}', ini) + 2;
  const filho = {}, estranho = {}, pai = {};
  const win = { location: { origin: 'https://vilaca.app' }, frames: { length: 1, 0: filho }, parent: pai };
  const doc = { getElementsByTagName: () => [] };
  const fn = new Function('window', 'document', h.slice(ini, fim) + '; return mensagemConfiavel;')(win, doc);
  t.ok(fn({ origin: 'null', source: estranho }) === false, 'origem null recusada');
  t.ok(fn({ origin: 'https://evil.example', source: estranho }) === false, 'outra origem recusada');
  t.ok(fn({ origin: '', source: estranho }) === false, 'origem vazia recusada');
  t.ok(fn({ origin: 'https://vilaca.app', source: estranho }) === false, 'mesma origem mas janela que não é do app (ex.: quem abriu a aba) recusada');
  t.ok(fn({ origin: 'https://vilaca.app', source: filho }) === true, 'iframe do app aceito');
  t.ok(fn({ origin: 'https://vilaca.app', source: pai }) === true, 'janela pai aceita');
  for (const p of ['caixa.html', 'orcamentos.html', 'log.html']) t.ok(!/ev\.origin !== 'null'/.test(ler(p)), p + ' sem exceção para origem null');
} },
{ nome: 'R-368: sessão vencida não vale em gemini-agente e send-email-gmail', bug: 'comparavam u.senha === token sem validade/bloqueio', rodar: async ({ t, ler }) => {
  for (const f of ['gemini-agente.ts', 'send-email-gmail.ts']) {
    const s = ler(f); t.ok(/function sessaoValida/.test(s) && !/u\.senha === senha\)|u\.senha === senhaDoCorpo\)/.test(s.replace(/function sessaoValida[\s\S]*?\n}\n/, '')), f + ' usa sessaoValida');
    const src = s.match(/function sessoesVivas[\s\S]*?\n/)[0] + s.match(/function sessaoValida[\s\S]*?\n}\n/)[0];
    const sv = new Function(src.replace(/: any\[\]|: any|: string|: boolean/g, '') + '; return sessaoValida;')();
    const agora = Date.now();
    t.ok(sv({ senha: 'sess_a', sessaoExpiraEm: agora - 1000 }, 'sess_a') === false, f + ': token vencido recusado');
    t.ok(sv({ senha: 'sess_a', bloqueado: true }, 'sess_a') === false, f + ': usuário bloqueado recusado');
    t.ok(sv({ senha: 'x', sessoes: [{ token: 'sess_b', exp: agora + 60000 }] }, 'sess_b') === true, f + ': sessão múltipla viva aceita');
    t.ok(sv({ senha: '123456' }, '123456') === false, f + ': senha que não é sessão recusada');
  }
} },
{ nome: 'R-368: código do servidor e documentos internos fora do site público', bug: '.ts/.sql/.md/.zip publicados no vilaca.app', rodar: async ({ t, ler }) => {
  const v = ler('.vercelignore'); for (const x of ['*.ts', '*.sql', 'sql/', '*.zip', '*.md']) t.ok(v.split('\n').map(s => s.trim()).includes(x), '.vercelignore tem ' + x);
} } ] };
