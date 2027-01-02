/* 02/01/2027 — R-435 (auditoria, itens 27 e 47): quem está de fora não trava o login da equipe; via nova/cancelada com o caixa de hoje fechado fica no Log. */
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
  const ctx = vm.createContext({ Date, Math, Number, String, JSON, Array, Promise, Set, console, json: x => x,
    usuariosPorNome: (c, n) => c.users.filter(u => u.nome.toLowerCase() === String(n).toLowerCase()),
    emPrimeiroAcesso: u => !!u.primeiroAcesso, bcrypt: { compareSync: (s, h) => h === 'hash:' + s },
    ipDe: () => estado.ipAtual, aparelhoDe: () => 'PC', auditar: async () => {},
    aparelhoJaEntrou: async (uid, ap) => !!ap && ap.length >= 8 && (estado.aparelhos[uid] || []).includes(ap),
    rlLoginAtual: async k => estado.rl[k] || 0, rlLoginFalha: async k => { estado.rl[k] = (estado.rl[k] || 0) + 1; },
    rpcConfig: async (nome, p) => {
      if (nome === 'cfg_login_falhou') return p.p_user_ids.map(id => { const u = estado.config.users.find(x => x.id === id); u.tentativasFalhas = (u.tentativasFalhas || 0) + 1; return { id, tentativasFalhas: u.tentativasFalhas }; });
      if (nome === 'cfg_usuario_patch') { Object.assign(estado.config.users.find(x => x.id === p.p_user_id), p.p_patch); return null; }
    } });
  vm.runInContext(js + '\nthis.login = login;', ctx);
  return (usuario, s, aparelhoId) => { ctx.config = estado.config; return vm.runInContext('login', ctx)({ usuario, aparelhoId }, s, { headers: { get: () => '' } }); };
}
module.exports = { casos: [
  { nome: 'Senha errada vinda de fora pausa a conta, mas não o aparelho que já entrou nela', bug: 'qualquer pessoa travava o login de uma funcionária errando a senha dela 6 vezes', rodar: async ({ t }) => {
    const estado = { ipAtual: '9.9.9.9', rl: {}, aparelhos: { v1: ['ap_loja_marechal_1'] }, config: { users: [{ id: 'v1', nome: 'ANA', nivel: 'vendedora', senhaHash: 'hash:certa' }] } };
    const login = montarLogin(estado);
    for (let i = 0; i < 6; i++) await login('ana', 'errada', 'ap_de_fora_qualquer');
    const u = estado.config.users[0];
    t.ok(Number(u.pausaAte) > Date.now(), 'a conta entrou em pausa para quem está de fora');
    const fora = await login('ana', 'certa', 'ap_de_fora_qualquer');
    t.ok(fora.ok === false && fora.pausa === true, 'de fora, nem a senha certa entra durante a pausa (como antes)');
    const semId = await login('ana', 'certa', '');
    t.ok(semId.ok === false && semId.pausa === true, 'sem identificação de aparelho também fica na pausa');
    estado.ipAtual = '10.0.0.5';
    const daLoja = await login('ana', 'certa', 'ap_loja_marechal_1');
    t.ok(daLoja.ok === true && daLoja.achado.id === 'v1', 'o aparelho da loja, que já entrou nessa conta, entra normalmente');
  } },
  { nome: 'Aparelho conhecido tem a própria contagem: 6 erros pausam só ele, sem mexer na conta', bug: '—', rodar: async ({ t }) => {
    const estado = { ipAtual: '10.0.0.5', rl: {}, aparelhos: { v1: ['ap_loja_marechal_1', 'ap_loja_marechal_2'] }, config: { users: [{ id: 'v1', nome: 'ANA', nivel: 'vendedora', senhaHash: 'hash:certa' }] } };
    const login = montarLogin(estado);
    for (let i = 0; i < 6; i++) { const r = await login('ana', 'errada', 'ap_loja_marechal_1'); t.ok(r.ok === false, 'senha errada não entra'); }
    const u = estado.config.users[0];
    t.ok(!u.pausaAte && !u.tentativasFalhas, 'a conta não entra em pausa nem soma erro');
    const r = await login('ana', 'certa', 'ap_loja_marechal_1');
    t.ok(r.ok === false && r.pausa === true && /neste aparelho/.test(r.motivo), 'o aparelho que errou 6 vezes espera 15 minutos');
    const outro = await login('ana', 'certa', 'ap_loja_marechal_2');
    t.ok(outro.ok === true, 'outro aparelho conhecido da mesma conta segue entrando');
    const fora = await login('ana', 'certa', 'ap_novo_de_casa_1');
    t.ok(fora.ok === true, 'aparelho novo com a senha certa entra (a conta não está em pausa)');
  } },
  { nome: 'Via nova ou cancelamento com o caixa de hoje fechado fica no Log', bug: 'o servidor não registrava nada', rodar: async ({ t, ler }) => {
    const s = ler('db-gateway.ts');
    const i = s.indexOf('// R-435: via nova ou cancelamento com o caixa de hoje FECHADO fica no Log');
    t.ok(i > s.indexOf('const{error}=await admin.from(table).upsert(row);'), 'registra depois de gravar a via');
    const b = s.slice(i, i + 1300);
    t.ok(/table==="vendas_pdv"\|\|table==="ordens_servico"/.test(b) && /const novaVia = !antesRow, cancelou = !!paC && !viaCancelada\(paC\) && viaCancelada\(row\.payload\);/.test(b), 'só venda e pedido, só via nova ou cancelamento');
    t.ok(/acao:"caixa_fechado_movimento",modulo:"Caixa"/.test(b) && /fechadoPor: por/.test(b), 'grava no Log quem fechou o caixa');
    t.ok(!/return json\(\{error/.test(b), 'não barra ninguém: a regra da tela continua a mesma');
    const f = s.slice(s.indexOf('async function caixaHojeFechadoPor('), s.indexOf('function viaCancelada('));
    t.ok(/"caixa_fech:"\+lojaId\+":"\+hojeBRT\(\)/.test(f) && /data\.value\.fechado===true/.test(f), 'confere o caixa de hoje da loja da via');
  } },
] };
