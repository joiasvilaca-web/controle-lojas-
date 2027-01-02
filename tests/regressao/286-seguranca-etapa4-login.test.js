/* R-371 (18/12, Felipe): login sem bloqueio permanente — pausa de 15 min após 6 erros, limite por IP, resposta única. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const { stripTypeScriptTypes } = require('node:module');
const RAIZ = path.join(__dirname, '..', '..');
function montarLogin(estado) {
  const src = fs.readFileSync(path.join(RAIZ, 'db-gateway.ts'), 'utf8');
  const ini = src.indexOf('if (op==="login") {') + 'if (op==="login") {'.length;
  const fim = src.indexOf('      const agente = req.headers.get("user-agent");', ini);
  const consts = ['MAX_TENTATIVAS', 'LOGIN_PAUSA_MIN', 'LOGIN_MAX_IP', 'LOGIN_NUNCA_BLOQUEIA', 'LOGIN_MSG_ERRO'].map(n => src.split('\n').find(l => l.startsWith('const ' + n + ' '))).join('\n');
  const hora = src.split('\n').find(l => l.startsWith('function horaBrasilia('));
  const js = stripTypeScriptTypes(consts + '\n' + hora + '\nasync function login(body, senha, req){\n' + src.slice(ini, fim) + '\nreturn { ok:true, achado };\n}');
  const ctx = vm.createContext({ Date, Math, Number, String, JSON, Array, Promise, console,
    json: x => x,
    usuariosPorNome: (c, n) => c.users.filter(u => u.nome.toLowerCase() === String(n).toLowerCase()),
    emPrimeiroAcesso: u => !!u.primeiroAcesso,
    bcrypt: { compareSync: (s, h) => h === 'hash:' + s },
    ipDe: () => '1.2.3.4', aparelhoDe: () => 'PC',
    aparelhoJaEntrou: async () => false,   // R-435: aqui ninguém vem de aparelho conhecido
    auditar: async (a, b, reg) => { estado.audit.push(reg.acao); },
    rlLoginAtual: async k => estado.ip[k] || 0,
    rlLoginFalha: async k => { estado.ip[k] = (estado.ip[k] || 0) + 1; },
    rpcConfig: async (nome, p) => {
      if (nome === 'cfg_login_falhou') return p.p_user_ids.map(id => { const u = estado.config.users.find(x => x.id === id); u.tentativasFalhas = (u.tentativasFalhas || 0) + 1; if (u.tentativasFalhas >= p.p_max) u.bloqueado = true; return { id, tentativasFalhas: u.tentativasFalhas, bloqueado: !!u.bloqueado }; });
      if (nome === 'cfg_usuario_patch') { Object.assign(estado.config.users.find(x => x.id === p.p_user_id), p.p_patch); return null; }
    },
  });
  vm.runInContext(js + '\nthis.login = login; this.MSG = LOGIN_MSG_ERRO;', ctx);
  return (usuario, s) => { ctx.config = estado.config; return vm.runInContext('login', ctx)({ usuario }, s, { headers: { get: () => '' } }); };
}
function novoEstado() { return { audit: [], ip: {}, config: { users: [
  { id: 'd1', nome: 'FELIPE', nivel: 'diretoria', senhaHash: 'hash:certa' },
  { id: 'v1', nome: 'NOVA', nivel: 'vendedora', senhaHash: null },
  { id: 'v2', nome: 'ANTIGA', nivel: 'vendedora', senhaHash: 'hash:x', bloqueado: true },
] } }; }
module.exports = { casos: [
{ nome: 'R-371: resposta igual para usuário inexistente, sem senha, bloqueado e senha errada', bug: 'a resposta dizia se o usuário existia, se tinha senha e se estava bloqueado', rodar: async ({ t }) => {
  const e = novoEstado(); const login = montarLogin(e);
  const rs = [await login('NINGUEM', 'a'), await login('NOVA', 'a'), await login('ANTIGA', 'a'), await login('FELIPE', 'errada')];
  const txt = rs.map(r => JSON.stringify(r));
  t.ok(rs.every(r => r.ok === false), 'todas recusam');
  t.ok(new Set(txt).size === 1, 'as quatro respostas são idênticas: ' + txt[0]);
  t.ok(!/semSenha|bloqueado|tentativasRestantes/.test(txt[0]), 'sem pistas na resposta');
  const ok = await login('FELIPE', 'certa'); t.ok(ok.ok === true && ok.achado && ok.achado.id === 'd1', 'senha certa entra');
} },
{ nome: 'R-371: 6 senhas erradas = pausa de 15 min, não bloqueio para sempre', bug: 'qualquer pessoa bloqueava a diretoria de propósito errando 6 vezes', rodar: async ({ t }) => {
  const e = novoEstado(); const login = montarLogin(e); const d = e.config.users[0];
  let r; for (let i = 0; i < 6; i++) r = await login('FELIPE', 'errada' + i);
  t.ok(r.pausa === true && /Tente de novo às \d\d:\d\d/.test(r.motivo), '6º erro avisa a pausa com a hora');
  t.ok(!d.bloqueado, 'usuário NÃO fica bloqueado');
  t.ok(d.pausaAte > Date.now() + 14 * 60000 && d.pausaAte <= Date.now() + 15 * 60000, 'pausa de 15 min');
  t.ok(d.tentativasFalhas === 0, 'contador volta a zero');
  t.ok(e.audit.includes('login_pausa'), 'fica no Log como login_pausa');
  r = await login('FELIPE', 'certa'); t.ok(r.ok === false && r.pausa === true, 'na pausa nem a senha certa entra (a senha não é testada)');
  d.pausaAte = Date.now() - 1; r = await login('FELIPE', 'certa'); t.ok(r.ok === true, 'passada a pausa, entra normal');
} },
{ nome: 'R-371: limite por IP (30 erros em 15 min) e código protegido', bug: 'sem limite por aparelho para testar vários usuários', rodar: async ({ t, ler }) => {
  const e = novoEstado(); const login = montarLogin(e);
  e.ip['login:ip:1.2.3.4'] = 30; const r = await login('FELIPE', 'certa');
  t.ok(r.ok === false && r.pausa === true, 'IP com 30 erros fica em pausa');
  const g = ler('db-gateway.ts');
  t.ok(/^const CAMPOS_PROTEGIDOS_USER = \[[^\]]*"pausaAte"/m.test(g), 'pausaAte é campo protegido (saveConfig não mexe)');
  t.ok(/\["login_falha","login_bloqueado","login_pausa"\]/.test(g), 'resumo de acessos conta a pausa');
  const i = ler('index.html'); t.ok((i.match(/if\(r && r\.motivo\)/g) || []).length >= 2, 'tela de login e troca de usuário mostram a mensagem do servidor');
} } ] };
