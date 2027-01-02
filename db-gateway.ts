// db-gateway v76 (18/12/2026, R-373): links de troca de senha (tokenConvite/tokenCadastro) fora do getConfig e protegidos no saveConfig; fora da diretoria o saveConfig não troca o funcionarioId do usuário.
// db-gateway v85 (02/01/2027, R-435): login — aparelho que já entrou na conta não é travado por senha errada vinda de fora; via nova/cancelada com o caixa de hoje fechado fica no Log.
// db-gateway v75 (18/12/2026, R-372): reabrir caixa fechado fora da gestão exige autorização da gerência conferida no servidor (uso único, 15 min).
// db-gateway v74 (18/12/2026, R-371): login sem bloqueio permanente (pausa de 15 min após 6 erros; 30 erros por IP em 15 min); resposta única para usuário inexistente/sem senha/bloqueado/senha errada.
// db-gateway v73 (17/12/2026, R-370): searchClients limpa vírgula, parênteses, aspas, barra e dois-pontos do termo (não muda o filtro do banco).
// db-gateway v72 (17/12/2026, segurança): exclusão só por id (sem apagar em massa); RH (dp_*) fora da gestão só lê/grava/apaga o próprio registro também no selectOne/upsert/delete.
// db-gateway v71 (14/12/2026, R-339): op versaoTabela (produtos_estoque/clientes_cadastro) — nº de linhas + última alteração, para o app reaproveitar a cópia local da lista.
// db-gateway v70 (11/12/2026, R-257): REGISTRO DE ACESSO — login/logout/senha errada gravam IP, aparelho (nome curto) e aparelhoId;
//      1º login de um aparelhoId em cada usuário gera "login_aparelho_novo" (Log > Acessos). op acessosResumo (diretoria): aparelhos novos nos últimos dias.
// db-gateway v64
// v64: (1) SEM SENHA PADRÃO: acabou o primeiro acesso com 123456 (login e op primeiroAcesso recusam). Usuário novo criado no
//      saveConfig entra com params.payload.users[].senhaInicial (≥6, vira hash na hora) ou fica sem acesso até a diretoria
//      definir a senha no DP. (2) LOGIN ATÔMICO: login, falha, logout e loja extra gravam só a parte do usuário no banco
//      (funções SQL cfg_*), sem reescrever a configuração inteira; saveConfig grava com cfg_salvar, que repõe senha/sessões
//      do que está no banco NA HORA de gravar (quem acabou de entrar não é derrubado). mergeConfigKey grava só a chave.
//      (3) Sessão nova não encontrada no cache de 4 s: relê a config antes de responder 401. (4) Oficina acha via de qualquer
//      loja pelo código. (5) op buscaGeral: vias, clientes e produtos numa busca só.
// db-gateway v63
// v63: PRIMEIRO ACESSO. users[].primeiroAcesso (+hashPadrao) => entra com a senha padrão 123456 e é obrigado a criar a nova (op primeiroAcesso). A senha padrão NÃO fica gravada como hash: só vale enquanto senhaHash===hashPadrao (hash aleatório), então outras funções que conferem hash nunca aceitam 123456.
// db-gateway v62
// v62: VELOCIDADE. (1) a config (46 kB) é lida do cache de 4s nas operações só de leitura (antes, TODA chamada ia ao banco buscá-la);
//      login/logout/saveConfig/loja extra seguem lendo fresco. (2) selectAll busca as páginas EM PARALELO (antes: uma depois da outra).
//      (3) selectAll aceita params.leve=true (produtos_estoque sem o bloco `site`, só para telas de leitura).
// db-gateway v54
// v54: AUDITORIA. Toda gravação/exclusão/movimento de estoque/alteração de config, login, logout e entrada/saída de OUTRA LOJA
//      grava uma linha em auditoria_log (quem, quando, loja da sessão, se estava em outra loja, antes/depois). A op
//      `auditoriaLista` (só Diretoria) consulta o log para o cartão LOG em Configurações. Falha ao gravar o log nunca derruba a operação.
// db-gateway v53
// v53: entrarOutraLoja pede a PRÓPRIA senha do usuário (não mais a de gerente/diretor); as permissões continuam as mesmas, só a loja extra é somada.
// db-gateway v52
// v52: saveConfig de quem NÃO é Diretoria (ex.: gerente com módulo Configurações) não altera nivel/lojas/permissoes/funcaoId/ajustes de ninguém nem config.funcoesAcesso (a trava de Funções/Personalizar agora vale no servidor).
// db-gateway v51
// v51: "trabalhar em outra loja". Cada usuário entra na(s) loja(s) configurada(s) no DP (users[].lojas). Para operar
//      noutra loja, op `entrarOutraLoja` { lojaId, senhaGerencial }: um diretor/gerente autoriza com a senha e a SESSÃO
//      (users[].sessoes[].lojaExtra) ganha acesso àquela loja por até LOJA_EXTRA_HORAS. `voltarMinhaLoja` desfaz.
//      5 senhas erradas bloqueiam o usuário (igual ao login). Tudo fica em loja_acessos_log. validarSessao/login devolvem
//      user.lojaExtra. Nada muda para quem não usa o recurso.
// db-gateway v50
// v50: selectAll busca em páginas de 1000 até trazer tudo. Antes, o Supabase cortava a
//      resposta em 1000 linhas sem avisar e, como a ordem é do mais antigo pro mais
//      novo, os registros MAIS RECENTES sumiam de Caixa/Conciliação/Dashboard/Avisos.
// v49: CORREÇÃO — a permissão de escrita exigia que o usuário tivesse TODAS as lojas
//      do registro (every). Em transferência entre duas lojas isso travava quem
//      participava. Agora basta participar de uma delas (some).
// v48: op "aniversariantes" busca no servidor por mês/dia — o Marketing não baixa
//      mais o cadastro inteiro de clientes só pra montar a aba de aniversários.
// v47: upsert/delete/deleteMany passam a respeitar a loja do usuário (antes só a leitura
//      era filtrada — quem chamasse a API direto conseguia gravar/apagar registro de
//      outra loja). Diretoria e gerente seguem sem restrição.
// v46: buscarPorCodigoVia expandido para cobrir orcamentos + transferencias/reposicao/envio_diretoria.
// v45: várias sessões por usuário.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import bcrypt from "npm:bcryptjs@2.4.3";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const MAX_TENTATIVAS = 6;
// R-371: login sem bloqueio permanente — pausa de 15 min; limite por IP; mensagem única
const LOGIN_PAUSA_MIN = 15;
const LOGIN_MAX_IP = 30;
const LOGIN_NUNCA_BLOQUEIA = 1000000;
const LOGIN_MSG_ERRO = "Usuário ou senha incorretos. Se ainda não tem senha ou não consegue entrar, fale com a diretoria.";
function horaBrasilia(ms: number): string { return new Date(ms).toLocaleTimeString("pt-BR",{ timeZone:"America/Sao_Paulo", hour:"2-digit", minute:"2-digit" }); }
async function rlLoginAtual(chave: string): Promise<number> { try { const { data } = await admin.rpc("rl_gerencial_atual",{ p_chave: chave, p_janela_seg: LOGIN_PAUSA_MIN*60 }); return Number(data)||0; } catch { return 0; } }
async function rlLoginFalha(chave: string) { try { await admin.rpc("rl_gerencial_falha",{ p_chave: chave, p_janela_seg: LOGIN_PAUSA_MIN*60 }); } catch (_) { /* nunca trava o login */ } }
const SESSAO_HORAS = 12;
const SESSOES_MAX = 5;
const PAGINA_MAX = 5000;
const LOJA_EXTRA_HORAS = 4;
const MAX_TENTATIVAS_OUTRA_LOJA = 5;
// v52: quem salva a config sem ser Diretoria não altera função/permissões/lojas de ninguém
// tabelas que entram na auditoria de gravação/exclusão (kv de autosave e memória da IA ficam de fora: só geram ruído)
const AUDITAR_TABELAS = ["vendas_pdv","ordens_servico","orcamentos","produtos_estoque","clientes_cadastro","gastos","gastos_fixos","dp_funcionarios","dp_registros","transferencias_controle","reposicao_controle","envio_diretoria_controle","gravacoes_pedidos","marketing_mensagens"];
const CAMPOS_ACESSO_USER = ["nivel","lojas","permissoes","funcaoId","ajustes"];
const CAMPOS_PROTEGIDOS_USER = ["primeiroAcesso","hashPadrao","senha","senhaHash","sessaoExpiraEm","sessoes","tentativasFalhas","bloqueado","bloqueadoEm","tentativasOutraLoja","termos","pausaAte","tokenConvite","tokenExpiraEm","tokenCadastro","tokenCadastroExpiraEm"];   // R-373: links de senha só pela função funcionario-acesso
const SENHA_MIN = 6;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
}

const TABELAS_PERMITIDAS: Record<string, string | string[]> = {
  painel_ordens_kv:["os","ia","dp","config","caixa"],
  ordens_servico:["os","ia","dp","config","caixa"],
  gravacoes_pedidos:["gravacoes"],
  transferencias_controle:["transferencias","ia","dashboard"],
  reposicao_controle:["transferencias","ia","dashboard"],
  envio_diretoria_controle:["transferencias","ia"],
  vendas_pdv:["vendas","os","config","conciliacao","ia","dp","caixa","dashboard"],
  produtos_estoque:["vendas","ia","config","transferencias"],
  estoque_movimentos:["vendas","ia","config","transferencias"],
  orcamentos:["orcamentos","os","vendas","ia","marketing","dashboard"],
  dp_funcionarios:["dp","config","ia","dashboard"],
  dp_registros:["dp","ia"],
  clientes_cadastro:["os","vendas","orcamentos","ia","marketing","config"],
  marketing_mensagens:["marketing"],
  gastos:["gastos","dashboard","caixa"],
  gastos_fixos:["gastos"],
  ia_memoria:["ia"],
  gravacoes_kv:["gravacoes"],
};

const TIPOS_MOVIMENTO_VALIDOS = ["VENDA","CANCELAMENTO_VENDA","TRANSF_SAIDA","TRANSF_ENTRADA","REPOSICAO_ENTRADA","AJUSTE_INVENTARIO","ENTRADA_OURO_TROCA","CRIACAO_INICIAL"];

const CAMPO_LOJA_POR_TABELA: Record<string, string[]> = {
  vendas_pdv:["lojaId"],
  ordens_servico:["lojaId"],
  orcamentos:["lojaId"],
  gastos:["lojaId"],
  transferencias_controle:["lojaOrigemId","lojaDestinoId"],
  reposicao_controle:["lojaId"],
  envio_diretoria_controle:["lojaId"],
};

// v72 (seg. 17/12): tabelas de RH — fora da gestão, cada um só mexe no que é dele (payload.funcionarioId)
const TABELAS_DP=["dp_funcionarios","dp_registros"];
function dpDoProprio(payload: any, user: any): boolean { const meu=user&&user.funcionarioId; return !!meu && !!payload && payload.funcionarioId===meu; }
// R-425: travas que só existiam na tela
const DP_CAMPOS_SO_GESTAO=["salario","cargo","status","dataAdmissao","dataDesligamento","motivoDesligamento","tipoContrato","loja","funcionarioId","id","experiencia1Data","experiencia1Dias","experiencia2Data","experiencia2Dias","criadoEm"];
const CLIENTE_SALDOS=["credito","creditoMovimentos","fiadoDebitos","cashback"];   // R-427
const KV_SO_SERVIDOR=["pendencias_urgencias","pendencias_correcao_r171","producao_config"];   // gravadas só pelas funções donas (pendencias-api, producao-api)
/** Chave que só o servidor grava (R-425). Caixa já fechado também não é regravado fora da gestão (ver kvSet). */
function kvBarrada(table: string, chave: any): boolean { return table==="painel_ordens_kv" && KV_SO_SERVIDOR.includes(String(chave)); }
/** Escrita (upsert/delete) que o perfil não pode fazer nesta tabela; devolve o motivo ou "". */
function escritaBarrada(table: string, user: any, op: string): string {
  if (table==="estoque_movimentos") return "o histórico de movimentos do estoque não é alterado por aqui";
  if (table==="produtos_estoque" && !ehGestao(user) && !moduloAtivoParaUsuario(user,"config")) return "sem permissão: cadastro de produto é do módulo Cadastro";
  if (table==="dp_registros" && !ehGestao(user)) return "sem permissão: registro de RH só pela gerência ou diretoria";
  if (table==="dp_funcionarios" && !ehGestao(user) && op!=="upsert") return "sem permissão: ficha de RH só é excluída pela gerência ou diretoria";
  return "";
}
function ehGestao(user: any): boolean {
  return user && (user.nivel==="diretoria" || user.nivel==="gerente");
}

function filtrarPorLojaDoUsuario(linhas: any[], table: string, user: any): any[] {
  if (ehGestao(user)) return linhas;
  const campos = CAMPO_LOJA_POR_TABELA[table];
  if (!campos) return linhas;
  const lojasDoUsuario: string[] = Array.isArray(user.lojas) ? user.lojas : [];
  return linhas.filter((row: any) => {
    const payload = row.payload||{};
    const valores = campos.map((c)=>payload[c]).filter(Boolean);
    if (valores.length===0) return true;
    return valores.some((v: any)=>lojasDoUsuario.includes(v));
  });
}

/* ── v47: mesma regra de loja, agora também na ESCRITA ────────────────────────
   Sem isto, a trava de loja existia só no navegador: bastava chamar a API direto
   para gravar ou apagar um registro de outra loja (inclusive mudar o lojaId de
   uma venda, o que teria efeito fiscal). Diretoria e gerente seguem livres.
   ──────────────────────────────────────────────────────────────────────────── */
function lojaDoRegistro(payload: any, table: string): string[] {
  const campos = CAMPO_LOJA_POR_TABELA[table];
  if (!campos || !payload) return [];
  return campos.map((c)=>payload[c]).filter(Boolean);
}

function podeEscreverRegistro(payload: any, table: string, user: any): boolean {
  if (ehGestao(user)) return true;
  if (!CAMPO_LOJA_POR_TABELA[table]) return true;
  const lojasDoUsuario: string[] = Array.isArray(user.lojas) ? user.lojas : [];
  const valores = lojaDoRegistro(payload, table);
  // registro sem loja definida: permite (compatível com dados antigos)
  if (valores.length === 0) return true;
  // BASTA PARTICIPAR de uma das lojas do registro. Numa transferência JN->MC, tanto
  // quem pediu quanto quem envia precisam ver e editar; exigir as duas lojas (como
  // na v47) travava justamente quem estava participando da transferência.
  return valores.some((v: any)=>lojasDoUsuario.includes(v));
}

/** Antes de sobrescrever/apagar, confere a loja do registro que JÁ está no banco —
 *  senão daria pra "sequestrar" um registro de outra loja mandando um payload novo. */
async function registroExistentePermitido(table: string, id: any, user: any): Promise<boolean> {
  if (ehGestao(user)) return true;
  if (!CAMPO_LOJA_POR_TABELA[table]) return true;
  if (id === undefined || id === null) return true;
  const { data, error } = await admin.from(table).select("payload").eq("id", id).maybeSingle();
  if (error) return false; // R-380: se a consulta falhar, NÃO libera (antes liberava como se fosse registro novo)
  if (!data) return true; // registro novo
  return podeEscreverRegistro(data.payload, table, user);
}

/** R-380: estoque de loja que não é da pessoa (fora da gestão). Antes aceitava qualquer loja vinda do navegador.
 *  Continua livre o que o balcão faz de verdade: cadastro de produto (módulo config), baixa de venda nova
 *  (venda que tira peça de outra loja) e movimento ligado a uma venda/transferência de que a pessoa participa. */
async function movimentoEmOutraLojaPermitido(user: any, lojaId: string, tipo: string, qtd: number, refId: any): Promise<boolean> {
  if (ehGestao(user)) return true;
  if ((Array.isArray(user.lojas)?user.lojas:[]).includes(lojaId)) return true;
  if ((tipo==="AJUSTE_INVENTARIO"||tipo==="CRIACAO_INICIAL") && moduloAtivoParaUsuario(user,"config")) return true;
  if (tipo==="VENDA" && qtd<0) return true;
  if (!refId) return false;
  const tabela = tipo.startsWith("TRANSF_") ? "transferencias_controle" : (tipo==="VENDA"||tipo==="CANCELAMENTO_VENDA") ? "vendas_pdv" : "";
  if (!tabela) return false;
  const { data, error } = await admin.from(tabela).select("payload").eq("id", String(refId)).maybeSingle();
  if (error || !data || !data.payload) return false;
  const p = data.payload;
  const lojasDoRegistro = [p.lojaId, p.estoqueLojaId, p.lojaSaidaId, p.lojaOrigemId, p.lojaDestinoId, p.dadosNota && p.dadosNota.lojaSaidaId].filter(Boolean);
  if (!lojasDoRegistro.includes(lojaId) && !JSON.stringify(p.trocas||[]).includes(lojaId)) return false;
  return podeEscreverRegistro(p, tabela, user);
}

let __cfgCache: { t: number; v: any } | null = null;
const CFG_TTL_MS = 4000;
async function getConfigPayload(fresco = false): Promise<any> {
  if (!fresco && __cfgCache && Date.now()-__cfgCache.t < CFG_TTL_MS) return __cfgCache.v;
  const { data, error } = await admin.from("gestao_config").select("payload").eq("id","config").maybeSingle();
  if (error) throw error;
  const v = (data&&data.payload)||{};
  if (!fresco) __cfgCache = { t: Date.now(), v };
  return v;
}
/** v64: gravação atômica no banco (funções SQL cfg_*): mexe só no que precisa, com a linha travada. */
async function rpcConfig(fn: string, args: Record<string, unknown>): Promise<any> {
  __cfgCache = null;
  const { data, error } = await admin.rpc(fn, args);
  if (error) throw error;
  return data;
}
async function salvarConfigPayload(payload: any) {
  __cfgCache = null;
  const { error } = await admin.from("gestao_config").upsert({ id:"config", payload, updated_at: new Date().toISOString() });
  if (error) throw error;
}

function normalizarUsuario(s: any): string {
  return String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/\s+/g," ");
}
function usuariosPorNome(config: any, usuario: any): any[] {
  const alvo = normalizarUsuario(usuario);
  if (!alvo) return [];
  const funcionarios = Array.isArray(config.funcionarios)?config.funcionarios:[];
  const users = Array.isArray(config.users)?config.users:[];
  return users.filter((u: any)=>{
    const f = u.funcionarioId?funcionarios.find((x: any)=>x.id===u.funcionarioId):null;
    const nomes = [u.apelido,u.nome,f&&f.apelido,f&&f.nome].filter(Boolean).map(normalizarUsuario);
    return nomes.includes(alvo);
  });
}
const SENHA_PADRAO = "123456";
function emPrimeiroAcesso(u: any): boolean { return !!(u && u.primeiroAcesso===true && u.hashPadrao && u.senhaHash===u.hashPadrao && !u.bloqueado); }
function gerarTokenSessao(): string {
  const bytes = new Uint8Array(32); crypto.getRandomValues(bytes);
  return "sess_"+Array.from(bytes).map((b)=>b.toString(16).padStart(2,"0")).join("");
}
function sessoesVivas(u: any): any[] {
  const agora = Date.now();
  return (Array.isArray(u.sessoes)?u.sessoes:[]).filter((s: any)=>s&&s.token&&(!s.exp||Number(s.exp)>agora));
}
function sessaoValida(u: any, senha: string): boolean {
  if (!u||!senha||typeof senha!=="string"||!senha.startsWith("sess_")) return false;
  if (u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha===senha&&(!u.sessaoExpiraEm||Number(u.sessaoExpiraEm)>agora)) return true;
  return sessoesVivas(u).some((s: any)=>s.token===senha);
}
function findUserBySenha(config: any, senha: string): any {
  return (Array.isArray(config.users)?config.users:[]).find((u: any)=>sessaoValida(u,senha))||null;
}
function abrirSessao(u: any, agente: string|null): { token: string; exp: number } {
  const token = gerarTokenSessao();
  const exp = Date.now()+SESSAO_HORAS*60*60*1000;
  const lista = sessoesVivas(u);
  lista.push({ token, exp, criadoEm: new Date().toISOString(), agente: agente?String(agente).slice(0,120):null });
  while (lista.length>SESSOES_MAX) lista.shift();
  u.sessoes=lista; u.senha=token; u.sessaoExpiraEm=exp;
  return { token, exp };
}
function derrubarTodasSessoes(u: any) { u.sessoes=[]; u.senha=null; u.sessaoExpiraEm=null; }
/** Loja extra autorizada para ESTA sessão (ainda dentro do prazo), ou null. */
function lojaExtraDaSessao(u: any, senha?: string): string|null {
  if (!senha) return null;
  const s = sessoesVivas(u).find((x: any)=>x.token===senha);
  const e = s&&s.lojaExtra;
  return e&&e.id&&Number(e.ate)>Date.now() ? String(e.id) : null;
}
/** Cópia do usuário com a loja extra da sessão somada às lojas próprias (nunca é gravada no banco). */
function comLojaExtra(u: any, senha: string): any {
  const extra = lojaExtraDaSessao(u,senha);
  if (!extra) return u;
  const base: string[] = Array.isArray(u.lojas)?u.lojas:[];
  return { ...u, lojas: base.includes(extra)?base:[...base,extra] };
}
async function logLoja(reg: any) {
  try { const { error } = await admin.from("loja_acessos_log").insert(reg); if (error) console.error("loja_acessos_log",error); } catch (e) { console.error("loja_acessos_log",e); }
}
/* ── R-257: IP e aparelho ── */
function ipDe(req?: Request): string { try { return String((req && (req.headers.get("x-forwarded-for")||req.headers.get("cf-connecting-ip")||"")) || "").split(",")[0].trim().slice(0,64); } catch { return ""; } }
function aparelhoDe(ua: string): string {
  const u = String(ua||""); let so = "Outro";
  if (/iPhone|iPad|iPod/i.test(u)) so = /iPad/i.test(u) ? "iPad" : "iPhone"; else if (/Android/i.test(u)) so = "Android"; else if (/Windows/i.test(u)) so = "Windows"; else if (/Mac OS X|Macintosh/i.test(u)) so = "Mac"; else if (/Linux/i.test(u)) so = "Linux";
  let nav = "Navegador";
  if (/Edg\//i.test(u)) nav = "Edge"; else if (/OPR\/|Opera/i.test(u)) nav = "Opera"; else if (/SamsungBrowser/i.test(u)) nav = "Samsung"; else if (/Firefox\//i.test(u)) nav = "Firefox"; else if (/CriOS|Chrome\//i.test(u)) nav = "Chrome"; else if (/Safari\//i.test(u)) nav = "Safari";
  return so + " · " + nav;
}
/** R-435: este aparelho JÁ entrou nesta conta (conferência estrita: sem id, não conta). */
async function aparelhoJaEntrou(userId: string, aparelhoId: string): Promise<boolean> {
  if (!aparelhoId || aparelhoId.length<8) return false;
  try { const { data } = await admin.from("auditoria_log").select("id").eq("usuario_id", String(userId)).eq("acao", "login").eq("detalhe->>aparelhoId", aparelhoId).limit(1); return !!(data && data.length); } catch { return false; }
}
async function aparelhoConhecido(userId: string, aparelhoId: string): Promise<boolean> {
  if (!aparelhoId) return true;   // app antigo em cache, sem id: não alarma
  const { data } = await admin.from("auditoria_log").select("id").eq("usuario_id", String(userId)).eq("acao", "login").eq("detalhe->>aparelhoId", aparelhoId).limit(1);
  return !!(data && data.length);
}
/* ── v54: AUDITORIA ─────────────────────────────────────────────────────────── */
const ROTULO_TABELA: Record<string,string> = {
  vendas_pdv:"Vendas", ordens_servico:"Pedido/O.S.", orcamentos:"Orçamento", produtos_estoque:"Produtos", estoque_movimentos:"Estoque",
  clientes_cadastro:"Clientes", gastos:"Gastos", gastos_fixos:"Gastos", dp_funcionarios:"DP", dp_registros:"DP",
  transferencias_controle:"Transferências", reposicao_controle:"Transferências", envio_diretoria_controle:"Transferências",
  gravacoes_pedidos:"Gravações", gravacoes_kv:"Gravações", marketing_mensagens:"Marketing", painel_ordens_kv:"Pedido/O.S.", ia_memoria:"IA",
};
const CHAVES_SENSIVEIS = ["senha","senhaHash","sessaoExpiraEm","sessoes","tentativasFalhas","tentativasOutraLoja"];
function cortarValor(v: any, max = 300): any {
  if (v === undefined) return null;
  let t: string; try { t = JSON.stringify(v); } catch { return String(v).slice(0,max); }
  if (t && t.length > max) return t.slice(0,max)+"…";
  return v;
}
function difObj(a: any, b: any, max = 40): Record<string,any> {
  const out: Record<string,any> = {}; let n = 0;
  const ks = new Set([...Object.keys(a||{}), ...Object.keys(b||{})]);
  for (const k of ks) {
    if (CHAVES_SENSIVEIS.includes(k)) continue;
    if (JSON.stringify((a||{})[k]) !== JSON.stringify((b||{})[k])) { out[k] = { de: cortarValor((a||{})[k]), para: cortarValor((b||{})[k]) }; if (++n >= max) break; }
  }
  return out;
}
function nomeDoRegistro(p: any, id: any): string {
  const x = p || {};
  return String(x.codigoVia || x.numero || x.nome || x.descricao || x.titulo || id || "").slice(0,80);
}
/** Diferença entre duas configs: para cada chave, o que entrou/saiu/mudou (listas com id comparadas item a item). */
function difConfig(antes: any, depois: any): Record<string,any> {
  const out: Record<string,any> = {};
  const ks = new Set([...Object.keys(antes||{}), ...Object.keys(depois||{})]);
  for (const k of ks) {
    const a = (antes||{})[k], b = (depois||{})[k];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    const listaId = (x: any) => Array.isArray(x) && x.every((i: any)=>i&&typeof i==="object"&&i.id!==undefined);
    if (listaId(a||[]) && listaId(b||[]) && (Array.isArray(a)||Array.isArray(b))) {
      const A = new Map((a||[]).map((i: any)=>[String(i.id),i])), B = new Map((b||[]).map((i: any)=>[String(i.id),i]));
      const entrou = [...B.keys()].filter(i=>!A.has(i)), saiu = [...A.keys()].filter(i=>!B.has(i));
      const mudou: any[] = [];
      for (const [id,item] of B) { if (A.has(id) && JSON.stringify(A.get(id)) !== JSON.stringify(item)) mudou.push({ id, nome: nomeDoRegistro(item,id), campos: difObj(A.get(id), item, 15) }); if (mudou.length>=30) break; }
      out[k] = { entrou: entrou.map(i=>({ id:i, nome:nomeDoRegistro(B.get(i),i) })).slice(0,30), saiu: saiu.map(i=>({ id:i, nome:nomeDoRegistro(A.get(i),i) })).slice(0,30), mudou };
    } else {
      out[k] = { de: cortarValor(a), para: cortarValor(b) };
    }
  }
  return out;
}
async function auditar(userBase: any, senha: string|null, reg: any, req?: Request) {
  try {
    const extra = userBase && senha ? lojaExtraDaSessao(userBase, senha) : null;
    const proprias: string[] = Array.isArray(userBase && userBase.lojas) ? userBase.lojas : [];
    let detalhe = reg.detalhe ?? null;
    if (detalhe) { const t = JSON.stringify(detalhe); if (t.length > 60000) detalhe = { truncado: true, inicio: t.slice(0,60000) }; }
    const { error } = await admin.from("auditoria_log").insert({
      usuario_id: userBase ? (userBase.id||null) : null,
      usuario_nome: userBase ? (userBase.nome||null) : (reg.usuario_nome||null),
      nivel: userBase ? (userBase.nivel||null) : null,
      loja_sessao: extra || proprias[0] || null,
      loja_extra: extra,
      em_outra_loja: !!extra,
      acao: reg.acao, modulo: reg.modulo||null, tabela: reg.tabela||null, registro_id: reg.registro_id!=null ? String(reg.registro_id) : null,
      resumo: reg.resumo ? String(reg.resumo).slice(0,500) : null, detalhe,
      agente: req ? String(req.headers.get("user-agent")||"").slice(0,160) : null,
    });
    if (error) console.error("auditoria_log", error);
  } catch (e) { console.error("auditoria_log", e); }
}
// R-372: autorização da gerência conferida no servidor. A função autorizar-gestor grava "autorizacao_gerencial" no Log
// (quem pediu, ação, registro); aqui ela vale UMA vez, por 15 min, para a mesma pessoa, ação e registro.
async function consumirAutorizacao(user: any, acao: string, registroId: string): Promise<any> {
  const quem = String(user.id||user.nome);
  const desde = new Date(Date.now()-15*60000).toISOString();
  const { data: auts } = await admin.from("auditoria_log").select("id,detalhe").eq("acao","autorizacao_gerencial").eq("usuario_id",quem).eq("registro_id",registroId).gte("em",desde).order("id",{ascending:false}).limit(10);
  const candidatas = (auts||[]).filter((a: any)=>a&&a.detalhe&&a.detalhe.acao===acao);
  if (!candidatas.length) return null;
  const { data: usadas } = await admin.from("auditoria_log").select("detalhe").eq("acao","autorizacao_usada").eq("registro_id",registroId).gte("em",desde).limit(50);
  const jaUsadas = new Set((usadas||[]).map((u: any)=>String(u&&u.detalhe&&u.detalhe.autorizacaoId)));
  const livre = candidatas.find((a: any)=>!jaUsadas.has(String(a.id)));
  if (!livre) return null;
  await admin.from("auditoria_log").insert({ usuario_id: quem, usuario_nome: user.nome||null, nivel: user.nivel||null, acao:"autorizacao_usada", modulo:"Autorização", registro_id: registroId, resumo: "Autorização da gerência usada: "+acao, detalhe:{ acao, autorizacaoId: livre.id, autorizadoPor: livre.detalhe.autorizadoPor||livre.detalhe.autorizador||null } });
  return livre;
}
/* ── R-384 (18/12, Felipe): FIADO / PENDURA só com autorização da gerência ou diretoria, pedida e respondida à distância.
   A vendedora pede (fiadoAutPedir), a gestão vê o aviso na tela e responde Sim/Não (fiadoAutResponder). Sem resposta em
   15 min o pedido vence e é preciso pedir de novo. Ao gravar a via, o servidor confere: fiado que AUMENTOU só passa com
   uma autorização aprovada, da mesma via e loja, ainda não usada e com valor que cubra o aumento. Vale para Venda (todo
   fiado) e para Pedido (saldo pendurado na entrega — payload.fiadoPenduradoValor). A cobrança diária é da fiado-cobranca. */
const AUT_FIADO_MIN = 15;
const AUT_FIADO_USO_MIN = 120;
function r2(n: any): number { return Math.round((Number(n)||0)*100)/100; }
function hojeBRT(): string { return new Date(Date.now()-3*3600000).toISOString().slice(0,10); }
/** R-435: via nova ou cancelamento com o caixa de HOJE da loja já fechado — devolve quem fechou (ou null). Só registra; não barra. */
async function caixaHojeFechadoPor(lojaId: string): Promise<string|null> {
  if (!lojaId) return null;
  try { const { data } = await admin.from("painel_ordens_kv").select("value").eq("key","caixa_fech:"+lojaId+":"+hojeBRT()).maybeSingle(); return data && data.value && data.value.fechado===true ? String(data.value.por||"—") : null; } catch { return null; }
}
function viaCancelada(p: any): boolean { return !!p && (p.cancelada===true || /cancel/i.test(String(p.status||""))); }
function fiadoAutorizavel(table: string, p: any): number {
  if (!p || viaCancelada(p)) return 0;
  if (table==="ordens_servico") return r2(p.fiadoPenduradoValor);
  if (table==="vendas_pdv") return r2((Array.isArray(p.pagamentos)?p.pagamentos:[]).filter((x: any)=>x&&x.formaId==="__fiado").reduce((s: number,x: any)=>s+(Number(x.valor)||0),0));
  return 0;
}
/* R-423: o aviso de fiado da tela única é gravado pelo SERVIDOR (a tela não consegue tirar). Conta o fiado escolhido e,
   se a peça levada não estiver paga sem fiado, também a parte dela. */
function carimbarAvisoFiado(row: any, antes: any, user: any) {
  const p = row && row.payload; if (!p) return;
  const prev = antes && antes.fiadoAviso; delete p.fiadoAviso;
  if (prev) { p.fiadoAviso = prev; return; }
  if (!(p.telaUnica || (antes && antes.telaUnica)) || viaCancelada(p) || /^(rascunho|abandonada)$/.test(String(p.status||""))) return;
  const pags: any[] = Array.isArray(p.pagamentos) ? p.pagamentos.filter(Boolean) : [];
  const soma = (f: (x: any)=>boolean) => pags.filter(f).reduce((s: number,x: any)=>s+(Number(x.valor)||0),0);
  const itens: any[] = Array.isArray(p.itens) ? p.itens.filter((i: any)=>i && !i.devolvido && !i.semCobranca) : [];
  const val = (i: any) => (Number(i.valorUnitario)||0) * (Number(i.quantidade)||1);
  const bruto = itens.reduce((s: number,i: any)=>s+val(i),0), levado = itens.filter((i: any)=>i.destino==="leva").reduce((s: number,i: any)=>s+val(i),0);
  const levadoFinal = bruto>0 ? levado * ((Number(p.valorTotal)||0) / bruto) : 0;
  const escolhido = soma((x: any)=>x.formaId==="__fiado" && !x.resto && !x.pendurado);
  const semFiado = soma((x: any)=>x.formaId!=="__fiado");
  const valor = r2(Math.max(escolhido, soma((x: any)=>x.formaId==="__fiado") > 0 || pags.length === 0 ? levadoFinal - semFiado : 0));
  if (valor > 0.009) p.fiadoAviso = { em: Date.now(), por: String((user && user.nome) || ""), valor };
}
function gestaoDaLoja(user: any, lojaId: string): boolean {
  if (!ehGestao(user)) return false;
  if (user.nivel==="diretoria") return true;
  const l: string[] = Array.isArray(user.lojas)?user.lojas:[];
  return l.length===0 || !lojaId || l.includes(lojaId);
}
function planoFiadoValido(d: any): string {
  const valor = r2(d && d.valor);
  if (!(valor>0) || valor>1000000) return "valor do fiado inválido";
  if (!String((d&&d.forma)||"").trim()) return "informe a forma de pagamento prevista";
  const ps = Array.isArray(d&&d.parcelas) ? d.parcelas : [];
  if (ps.length<1 || ps.length>12) return "de 1 a 12 parcelas";
  const hoje = hojeBRT(), lim = new Date(Date.now()+400*86400000).toISOString().slice(0,10);
  let soma = 0;
  for (const p of ps) {
    const v = r2(p&&p.valor), ve = String((p&&p.vence)||"");
    if (!(v>0)) return "parcela com valor inválido";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ve) || ve<hoje || ve>lim) return "data de vencimento inválida (de hoje até 400 dias)";
    soma += v;
  }
  if (Math.abs(r2(soma)-valor)>0.02) return "a soma das parcelas não fecha com o valor do fiado";
  if (String((d&&d.telefone)||"").replace(/\D/g,"").length<10) return "o cliente precisa ter telefone (WhatsApp) para receber o aviso das parcelas";
  return "";
}
/* R-385: quem pode liberar (tabela autorizacao_aprovadores: telefone do WhatsApp) e o aviso no WhatsApp de quem a vendedora escolheu. */
async function aprovadoresDaLoja(config: any, lojaId: string): Promise<any[]> {
  const { data } = await admin.from("autorizacao_aprovadores").select("user_id,nome,telefone").eq("ativo", true);
  const users: any[] = Array.isArray(config && config.users) ? config.users : [];
  const out: any[] = [];
  for (const a of data || []) {
    const u = users.find((x: any)=>x && String(x.id)===String(a.user_id));
    if (u && gestaoDaLoja(u, lojaId)) out.push({ id: String(a.user_id), nome: a.nome, nivel: u.nivel, telefone: String(a.telefone||"") });
  }
  return out.sort((x,y)=> (x.nivel===y.nivel ? 0 : x.nivel==="diretoria" ? 1 : -1) || String(x.nome).localeCompare(String(y.nome)));
}
async function hmacLiberar(dado: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("fiado-liberar|" + Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(dado)));
  return Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 20);
}
const brlTxt = (n: any) => "R$ " + r2(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dataTxt = (iso: string) => String(iso||"").split("-").reverse().join("/");
function foneTxt(t: string) { const d = String(t||"").replace(/\D/g,"").replace(/^55(?=\d{10,11}$)/,""); return d.length===11 ? `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}` : d.length===10 ? `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}` : d; }
function waNumero(t: string): string | null { let d = String(t||"").replace(/\D/g,""); if (d.length===13 && d.startsWith("55")) d = d.slice(2); if (d.length!==11 && d.length!==10) return null; return "55"+d; }
async function avisarAprovadorWhatsapp(reg: any, aprovador: any, config: any): Promise<string> {
  try {
    const { data: ml } = await admin.from("meta_modelos").select("status,nome_template").eq("chave","fiado_liberacao").maybeSingle();
    if (!ml || ml.status==="NAO_ENVIADO" || ml.status==="REJECTED") return "modelo do WhatsApp ainda não aprovado pela Meta";   // PENDING: tenta mesmo assim (a tabela pode estar atrasada; a Meta recusa se ainda não aprovou)
    const tk = Deno.env.get("WHATSAPP_CLOUD_TOKEN"), pid = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
    if (!tk || !pid) return "WhatsApp oficial sem chave no servidor";
    const numero = waNumero(aprovador.telefone); if (!numero) return "telefone do aprovador inválido";
    const d = reg.detalhe || {};
    const loja = ((config && config.lojas) || []).find((l: any)=>l && l.id===reg.loja_id);
    const ps = Array.isArray(d.parcelas) ? d.parcelas : [];
    const iguais = ps.every((p: any)=>Math.abs(r2(p.valor)-r2(ps[0]&&ps[0].valor))<0.02);
    const parcTxt = ps.length===1 ? `1x de ${brlTxt(ps[0].valor)} em ${dataTxt(ps[0].vence)}` : `${ps.length}x de ${brlTxt(ps[0].valor)}${iguais?"":" (última "+brlTxt(ps[ps.length-1].valor)+")"} · 1ª em ${dataTxt(ps[0].vence)} · última em ${dataTxt(ps[ps.length-1].vence)}`;
    const total = r2(d.totalVenda) > 0 ? r2(d.totalVenda) : r2(d.valor);
    const limpa = (x: any) => String(x||"—").replace(/[\r\n\t]+/g," ").replace(/\s{2,}/g," ").trim().slice(0,120) || "—";
    const vars = [d.vendedora||reg.solicitante_nome, loja ? (loja.nomePublico||loja.nomeFantasia||loja.nome) : reg.loja_id, (d.viaTipo==="pedido"?"Pedido ":"Venda ")+(d.viaCodigo||"(sem código)"),
      d.cliente + (d.telefone ? " · " + foneTxt(d.telefone) : ""), brlTxt(total), brlTxt(Math.max(0, total - r2(d.valor))), brlTxt(d.valor), parcTxt, d.forma].map(limpa);
    const token = reg.id + "." + await hmacLiberar(reg.id + "|" + aprovador.id);
    const r = await fetch(`https://graph.facebook.com/v21.0/${pid}/messages`, { method:"POST", headers:{ Authorization:`Bearer ${tk}`, "Content-Type":"application/json" }, signal: AbortSignal.timeout(12000),
      body: JSON.stringify({ messaging_product:"whatsapp", to:numero, type:"template", template:{ name:ml.nome_template, language:{ code:"pt_BR" }, components:[
        { type:"body", parameters: vars.map((x)=>({ type:"text", text:x })) },
        { type:"button", sub_type:"url", index:"0", parameters:[{ type:"text", text:token }] },
        { type:"button", sub_type:"url", index:"1", parameters:[{ type:"text", text:token }] }] } }) });
    const j: any = await r.json().catch(()=>({}));
    if (!(r.ok && j && j.messages && j.messages[0])) { const e = j && j.error; return "Meta: " + (e ? String(e.code||"")+" "+String(e.message||"").slice(0,140) : String(r.status)); }
    if (ml.status!=="APPROVED") { try { await admin.from("meta_modelos").update({ status:"APPROVED", atualizado_em:new Date().toISOString() }).eq("chave","fiado_liberacao"); } catch (_) {} }
    try { await admin.from("disparo_envios").insert({ fone8: numero.slice(-8), telefone: numero, loja_id: reg.loja_id||null, vendedora: reg.solicitante_nome||null, tipo:"fiado_liberacao", registro_id: reg.id, origem:"cloud_api", modelo: ml.nome_template, categoria:"UTILITY" }); } catch (_) {}
    return "";
  } catch (e) { return "falha ao enviar: " + String(e).slice(0,120); }
}
/** Confere a autorização antes de gravar a via. Retorna erro (texto) ou a autorização a marcar como usada. */
async function conferirAutFiado(table: string, row: any, antes: any, user: any): Promise<{ erro?: string; aut?: any; aumento: number }> {
  if (table!=="vendas_pdv" && table!=="ordens_servico") return { aumento: 0 };
  const aumento = r2(fiadoAutorizavel(table,row.payload) - fiadoAutorizavel(table,antes));
  if (aumento<=0.009) return { aumento: 0 };
  const autId = row.payload && row.payload.fiadoAutorizacaoId;
  const msg = table==="vendas_pdv" ? "Fiado só com autorização da gerência ou diretoria. Toque em Solicitar autorização." : "Pendurar saldo só com autorização da gerência ou diretoria. Toque em Solicitar autorização.";
  if (!autId) return { erro: msg, aumento };
  const { data: a, error } = await admin.from("autorizacoes_remotas").select("*").eq("id", String(autId)).maybeSingle();
  if (error || !a || a.acao!=="fiado") return { erro: "Autorização de fiado não encontrada. Peça de novo.", aumento };
  if (a.status!=="aprovada") return { erro: a.status==="recusada" ? "O fiado foi recusado pela gerência/diretoria." : "O fiado ainda não foi aprovado.", aumento };
  if (a.usada_em) return { erro: "Esta autorização de fiado já foi usada. Peça de novo.", aumento };
  if (String(a.registro_id||"")!==String(row.id)) return { erro: "A autorização de fiado é de outra via. Peça de novo.", aumento };
  if (a.loja_id && row.payload && row.payload.lojaId && String(a.loja_id)!==String(row.payload.lojaId)) return { erro: "A autorização de fiado é de outra loja.", aumento };
  if (String(a.solicitante_id||"")!==String(user.id||"") && !ehGestao(user)) return { erro: "A autorização de fiado foi pedida por outra pessoa.", aumento };
  if (!a.respondido_em || Date.parse(a.respondido_em) + AUT_FIADO_USO_MIN*60000 < Date.now()) return { erro: "A autorização de fiado venceu (vale 2 horas depois de aprovada). Peça de novo.", aumento };
  if (r2(a.detalhe && a.detalhe.valor) + 0.01 < aumento) return { erro: "O fiado lançado (" + aumento.toFixed(2) + ") é maior que o autorizado (" + r2(a.detalhe && a.detalhe.valor).toFixed(2) + "). Peça de novo.", aumento };
  return { aut: a, aumento };
}
/** Depois de gravar: marca a autorização como usada e abre a pendura (parcelas que a fiado-cobranca vai acompanhar). */
async function registrarPendura(table: string, row: any, aut: any, aumento: number) {
  try {
    const agora = new Date().toISOString();
    const { data: marcada } = await admin.from("autorizacoes_remotas").update({ usada_em: agora, usada_registro: String(row.id) }).eq("id", aut.id).is("usada_em", null).select("id");
    if (!marcada || !marcada.length) return;
    const p = row.payload || {}, d = aut.detalhe || {};
    const orig = Array.isArray(d.parcelas) ? d.parcelas : [];
    const fator = r2(d.valor) > 0 ? Math.min(1, aumento / r2(d.valor)) : 1;
    let resto = r2(aumento);
    const parcelas = orig.map((x: any, i: number)=>{ const v = i===orig.length-1 ? r2(resto) : r2(Number(x.valor)*fator); resto = r2(resto - v); return { n: i+1, valor: v, vence: String(x.vence) }; });
    const { error } = await admin.from("fiado_penduras").insert({
      id: "pd_" + Date.now().toString(36) + Math.random().toString(36).slice(2,8), autorizacao_id: aut.id,
      via_tipo: table==="vendas_pdv" ? "venda" : "pedido", via_id: String(row.id), via_codigo: p.codigoVia || p.via || null,
      loja_id: p.lojaId || aut.loja_id || null, cliente_id: p.clienteId || null, cliente_nome: p.cliente || d.cliente || null,
      telefone: String(p.telefone || d.telefone || "").replace(/\D/g,"") || null, fiado_debito_id: p.fiadoDebitoId || null,
      vendedora: p.vendedora || aut.solicitante_nome || null, vendedora_id: aut.solicitante_id || null,
      liberado_por: aut.respondido_por || null, liberado_por_id: aut.respondido_por_id || null,
      valor: r2(aumento), forma_prevista: String(d.forma||"").slice(0,60), parcelas, status: "ativa",
    });
    if (error) console.error("fiado_penduras", error);
  } catch (e) { console.error("registrarPendura", e); }
}
/** Situação de uma pendura: quanto já foi pago (no Cadastro › Clientes › Fiado) e desde quando há parcela em atraso. */
function situacaoPendura(pd: any, debito: any) {
  const valor = r2(pd.valor);
  const abertoDebito = debito ? Math.max(0, r2((Number(debito.valor)||0) - (Number(debito.valorPago)||0))) : 0;
  const aberto = Math.min(valor, abertoDebito);
  let pago = r2(valor - aberto);
  const hoje = hojeBRT();
  let atrasoDesde: string | null = null, proxima: any = null;
  for (const p of (Array.isArray(pd.parcelas)?pd.parcelas:[])) {
    const v = r2(p.valor);
    if (pago >= v - 0.009) { pago = r2(pago - v); continue; }
    const falta = r2(v - pago); pago = 0;
    if (String(p.vence) < hoje && !atrasoDesde) atrasoDesde = String(p.vence);
    if (!proxima) proxima = { n: p.n, valor: falta, vence: String(p.vence) };
  }
  return { aberto, atrasoDesde, proxima, quitada: aberto <= 0.009 };
}
async function debitoDaPendura(pd: any): Promise<any> {
  if (!pd.fiado_debito_id) return null;
  const { data } = await admin.from("clientes_cadastro").select("payload").contains("payload", { fiadoDebitos: [{ id: pd.fiado_debito_id }] }).limit(1);
  const cli = data && data[0] && data[0].payload;
  return cli ? (cli.fiadoDebitos||[]).find((x: any)=>x && x.id===pd.fiado_debito_id) || null : null;
}
function userPublico(user: any, senha?: string) {
  return { id:user.id, nome:user.nome, nivel:user.nivel, permissoes:user.permissoes||null, funcionarioId:user.funcionarioId||null, lojas:Array.isArray(user.lojas)?user.lojas:[], lojaExtra:lojaExtraDaSessao(user,senha) };
}
function moduloAtivoParaUsuario(user: any, moduloId: string): boolean {
  const perm = user.permissoes;
  if (perm&&perm[moduloId]&&typeof perm[moduloId].ativo==="boolean") return perm[moduloId].ativo;
  if (user.nivel==="diretoria"||user.nivel==="gerente") return true;
  if (user.nivel==="oficina") return ["os","dashboard","dp","ia","gravacoes"].includes(moduloId);
  return moduloId!=="config"||(perm&&perm.config&&perm.config.ativo===true);
}

Deno.serve(async (req: Request) => {
  if (req.method==="OPTIONS") return new Response(null,{headers:CORS_HEADERS});
  if (req.method!=="POST") return json({error:"method not allowed"},405);
  let body: any;
  try { body = await req.json(); } catch { return json({error:"json inválido"},400); }
  const { op, senha, table, params } = body||{};
  if (!op) return json({error:"operação obrigatória"},400);

  try {
    const OPS_ESCRITA_CONFIG = ["primeiroAcesso","login","logout","entrarOutraLoja","voltarMinhaLoja","saveConfig","mergeConfigKey"];
    let config = await getConfigPayload(OPS_ESCRITA_CONFIG.includes(op));

    if (op==="login") {
      const usuario = body.usuario;
      if (!usuario||!senha) return json({ok:false,motivo:"informe usuário e senha"});
      // R-371 (18/12): resposta igual para usuário inexistente, sem senha, bloqueado ou senha errada (não revela quem existe);
      // 6 erros seguidos = PAUSA de 15 min (não bloqueia mais para sempre); 30 erros do mesmo IP em 15 min = pausa do IP.
      const chaveIp = "login:ip:"+(ipDe(req) || "sem-ip");
      if (await rlLoginAtual(chaveIp) >= LOGIN_MAX_IP) return json({ok:false,pausa:true,motivo:"Muitas tentativas erradas deste aparelho. Aguarde 15 minutos e tente de novo."});
      const candidatos = usuariosPorNome(config,usuario);
      const agora = Date.now();
      const emPausa = (u: any)=>Number(u&&u.pausaAte)>agora;
      const testaveis = candidatos.filter((u: any)=>!u.bloqueado&&u.senhaHash&&!emPrimeiroAcesso(u));
      // R-435 (02/01/2027): a pausa da conta (erros vindos de qualquer lugar) não vale para o aparelho que JÁ entrou nela;
      // esse aparelho tem a contagem própria (6 erros = 15 min só para ele). Assim, quem está de fora não trava o login da equipe.
      const apLogin = String(body.aparelhoId||"").slice(0,64);
      const chaveAp = (u: any)=>"login:ap:"+String(u.id)+":"+apLogin;
      const doAparelho = new Set<string>();
      for (const u of testaveis) { if (await aparelhoJaEntrou(String(u.id), apLogin)) doAparelho.add(String(u.id)); }
      const livres: any[] = [];
      for (const u of testaveis) {
        if (doAparelho.has(String(u.id))) { if (await rlLoginAtual(chaveAp(u)) < MAX_TENTATIVAS) livres.push(u); }
        else if (!emPausa(u)) livres.push(u);
      }
      if (testaveis.length>0 && livres.length===0) {
        const ates = testaveis.map((u: any)=>Number(u.pausaAte)).filter((n: number)=>n>agora);
        return json({ok:false,pausa:true,motivo: ates.length ? "Muitas senhas erradas. Tente de novo às "+horaBrasilia(Math.min(...ates))+"." : "Muitas senhas erradas neste aparelho. Aguarde "+LOGIN_PAUSA_MIN+" minutos e tente de novo."});
      }
      let achado: any = null;
      // v64: hash de "primeiro acesso" (aleatório) nunca confere com senha nenhuma — sem senha padrão
      for (const u of livres) { if (bcrypt.compareSync(String(senha),u.senhaHash)){achado=u;break;} }
      if (!achado) {
        await rlLoginFalha(chaveIp);
        for (const u of livres) if (doAparelho.has(String(u.id))) await rlLoginFalha(chaveAp(u));   // R-435: erro no aparelho conhecido conta só para ele
        const deFora = livres.filter((u: any)=>!doAparelho.has(String(u.id)));
        const res: any[] = deFora.length ? ((await rpcConfig("cfg_login_falhou",{ p_user_ids: deFora.map((u: any)=>String(u.id)), p_max: LOGIN_NUNCA_BLOQUEIA })) || []) : [];
        let pausou = false;
        for (const x of res) {
          if (x && Number(x.tentativasFalhas)>=MAX_TENTATIVAS) { pausou = true; await rpcConfig("cfg_usuario_patch",{ p_user_id: String(x.id), p_patch: { tentativasFalhas:0, pausaAte: agora+LOGIN_PAUSA_MIN*60000 } }); }
        }
        await auditar(null,null,{acao:pausou?"login_pausa":"login_falha",modulo:"Acesso",usuario_nome:String(usuario).slice(0,80),resumo:(pausou?"Login em pausa de "+LOGIN_PAUSA_MIN+" min após "+MAX_TENTATIVAS+" senhas erradas":(candidatos.length?"Senha incorreta no login":"Login com usuário inexistente"))+" · "+aparelhoDe(req.headers.get("user-agent")||"")+(ipDe(req)?" · IP "+ipDe(req):""),detalhe:{ ip: ipDe(req), aparelho: aparelhoDe(req.headers.get("user-agent")||""), aparelhoId: String(body.aparelhoId||"").slice(0,64) || null }},req);
        if (pausou) return json({ok:false,pausa:true,motivo:"Muitas senhas erradas. Tente de novo às "+horaBrasilia(agora+LOGIN_PAUSA_MIN*60000)+"."});
        return json({ok:false,motivo:LOGIN_MSG_ERRO});
      }
      const agente = req.headers.get("user-agent");
      const s = { token: gerarTokenSessao(), exp: Date.now()+SESSAO_HORAS*60*60*1000, criadoEm: new Date().toISOString(), agente: agente?String(agente).slice(0,120):null };
      const gravado = await rpcConfig("cfg_sessao_abrir",{ p_user_id: String(achado.id), p_sessao: s, p_max: SESSOES_MAX });
      const final = gravado && typeof gravado==="object" ? gravado : achado;
      // R-257: IP + aparelho em todo login; 1º login deste aparelho neste usuário = "aparelho novo" (linha própria no Log)
      const apId = String(body.aparelhoId||"").slice(0,64); const apNome = aparelhoDe(agente||""); const ip = ipDe(req);
      const conhecido = await aparelhoConhecido(String(final.id), apId);
      await auditar(final,s.token,{acao:"login",modulo:"Acesso",resumo:"Entrou no sistema · "+apNome+(ip?" · IP "+ip:"")+(conhecido?"":" · APARELHO NOVO"),detalhe:{ ip, aparelho: apNome, aparelhoId: apId||null, novo: !conhecido }},req);
      if (!conhecido) await auditar(final,s.token,{acao:"login_aparelho_novo",modulo:"Acesso",resumo:"Primeiro acesso de "+String(final.nome||"")+" neste aparelho: "+apNome+(ip?" · IP "+ip:""),detalhe:{ ip, aparelho: apNome, aparelhoId: apId }},req);
      return json({ok:true,token:s.token,expiraEm:s.exp,user:userPublico(final,s.token),aparelhoNovo:!conhecido});
    }
    if (op==="validarSessao") {
      let user = findUserBySenha(config,senha);
      if (!user) { config = await getConfigPayload(true); user = findUserBySenha(config,senha); }
      if (!user) return json({ok:false});
      const sess = sessoesVivas(user).find((s: any)=>s.token===senha);
      return json({ok:true,token:senha,expiraEm:sess?sess.exp:(user.sessaoExpiraEm||null),user:userPublico(user,senha)});
    }
    if (op==="logout") {
      const user = findUserBySenha(config,senha);
      if (user) {
        await auditar(user,senha,{acao:"logout",modulo:"Acesso",resumo:"Saiu do sistema · "+aparelhoDe(req.headers.get("user-agent")||""),detalhe:{ ip: ipDe(req), aparelho: aparelhoDe(req.headers.get("user-agent")||"") }},req);
        await rpcConfig("cfg_sessao_fechar",{ p_user_id: String(user.id), p_token: String(senha) });
      }
      return json({ok:true});
    }
    if (op==="primeiroAcesso") {
      // v64: não existe mais senha padrão — a diretoria cria a senha inicial no DP
      return json({ok:false,erro:"O primeiro acesso com senha padrão foi desligado. Peça à diretoria a sua senha inicial."});
    }

    let userBase = findUserBySenha(config,senha);
    if (!userBase && !OPS_ESCRITA_CONFIG.includes(op)) { config = await getConfigPayload(true); userBase = findUserBySenha(config,senha); }   // v64: sessão recém-aberta noutra instância
    if (!userBase) return json({error:"não autorizado"},401);
    const user = comLojaExtra(userBase,senha);   // v51: lojas próprias + a loja extra autorizada nesta sessão

    if (op==="entrarOutraLoja") {
      const lojaId = String((params&&params.lojaId)||body.lojaId||"");
      const senhaG = String(body.senhaGerencial||"");
      const loja = (Array.isArray(config.lojas)?config.lojas:[]).find((l: any)=>l&&l.id===lojaId);
      if (!loja||loja.interna) return json({error:"loja inválida"},400);
      const proprias: string[] = Array.isArray(userBase.lojas)?userBase.lojas:[];
      if (proprias.includes(lojaId)) return json({error:"esta já é uma das suas lojas"},400);
      if (!senhaG) return json({error:"informe a sua senha"},400);
      const base = { usuario_id:userBase.id, usuario_nome:userBase.nome, loja_origem:proprias[0]||null, loja_destino:lojaId };
      // v53: a senha pedida é a PRÓPRIA senha da pessoa (ela abre exatamente as funções que já tem na loja dela)
      const aprovador = userBase.senhaHash&&bcrypt.compareSync(senhaG,userBase.senhaHash) ? userBase : null;
      if (!aprovador) {
        userBase.tentativasOutraLoja = (Number(userBase.tentativasOutraLoja)||0)+1;
        const restantes = Math.max(0,MAX_TENTATIVAS_OUTRA_LOJA-userBase.tentativasOutraLoja);
        const bloqueou = restantes===0;
        if (bloqueou) { userBase.bloqueado=true; userBase.bloqueadoEm=new Date().toISOString(); derrubarTodasSessoes(userBase); userBase.tentativasOutraLoja=0; }
        await rpcConfig("cfg_usuario_patch",{ p_user_id: String(userBase.id), p_patch: bloqueou
          ? { bloqueado:true, bloqueadoEm:userBase.bloqueadoEm, sessoes:[], senha:null, sessaoExpiraEm:null, tentativasOutraLoja:0 }
          : { tentativasOutraLoja: userBase.tentativasOutraLoja } });
        await logLoja({ ...base, tipo:bloqueou?"bloqueado":"senha_errada" });
        await auditar(userBase,senha,{acao:bloqueou?"outra_loja_bloqueado":"outra_loja_senha_errada",modulo:"Outra loja",resumo:`Senha errada ao tentar entrar na loja ${lojaId}`,detalhe:{lojaDestino:lojaId}},req);
        return json({ok:false,erro:bloqueou?"Usuário bloqueado por senhas erradas. Peça à diretoria para desbloquear no DP.":"Senha incorreta.",bloqueado:bloqueou,tentativasRestantes:restantes});
      }
      userBase.tentativasOutraLoja = 0;
      const lista: any[] = Array.isArray(userBase.sessoes)?userBase.sessoes:[];
      const sessAtual = lista.find((s: any)=>s&&s.token===senha);
      const expSess = sessAtual ? Number(sessAtual.exp) : (Number(userBase.sessaoExpiraEm)||Date.now()+SESSAO_HORAS*3600000);
      const ate = Math.min(Date.now()+LOJA_EXTRA_HORAS*3600000, expSess||Infinity);
      const lojaExtra = { id:lojaId, ate, aprovadoPor:aprovador.nome||"", em:new Date().toISOString() };
      await rpcConfig("cfg_sessao_loja_extra",{ p_user_id: String(userBase.id), p_token: String(senha), p_loja: lojaExtra, p_exp_padrao: Number(userBase.sessaoExpiraEm)||Date.now()+SESSAO_HORAS*3600000 });
      await auditar(userBase,senha,{acao:"outra_loja_entrou",modulo:"Outra loja",resumo:`Entrou na loja ${lojaId} (a dele é ${proprias[0]||"—"})`,detalhe:{lojaDestino:lojaId,lojaOrigem:proprias[0]||null,ate:new Date(ate).toISOString()}},req);
      await logLoja({ ...base, tipo:"entrou", aprovado_por:aprovador.nome||"", detalhe:{ ate:new Date(ate).toISOString() } });
      return json({ok:true,lojaId,expiraEm:ate});
    }
    if (op==="voltarMinhaLoja") {
      const sess = (Array.isArray(userBase.sessoes)?userBase.sessoes:[]).find((s: any)=>s&&s.token===senha);
      const antes = sess&&sess.lojaExtra;
      if (antes) {
        await rpcConfig("cfg_sessao_loja_extra",{ p_user_id: String(userBase.id), p_token: String(senha), p_loja: null, p_exp_padrao: 0 });
        await auditar(userBase,senha,{acao:"outra_loja_saiu",modulo:"Outra loja",resumo:`Voltou da loja ${antes.id}`,detalhe:{lojaDestino:antes.id}},req);
        await logLoja({ usuario_id:userBase.id, usuario_nome:userBase.nome, loja_origem:(Array.isArray(userBase.lojas)?userBase.lojas[0]:null)||null, loja_destino:antes.id, tipo:"voltou", aprovado_por:antes.aprovadoPor||"" });
      }
      return json({ok:true});
    }

    if (op==="getConfig") {
      const out = JSON.parse(JSON.stringify(config));
      if (Array.isArray(out.users)) out.users=out.users.map((u: any)=>{const{senha:_s,senhaHash:_h,sessaoExpiraEm:_e,sessoes:_ss,hashPadrao:_hp,tokenConvite:_tc,tokenCadastro:_tk,...resto}=u;return resto;});
      if (Array.isArray(out.funcionarios)) out.funcionarios=out.funcionarios.map((f: any)=>{const{senha:_s,senhaHash:_h,...resto}=f;return resto;});
      return json({data:out});
    }
    if (op==="acessosResumo") {   // R-257: resumo para o Log > Acessos (só diretoria)
      if (userBase.nivel!=="diretoria") return json({error:"só a Diretoria consulta o log"},403);
      const dias = Math.min(Math.max(Number((params||{}).dias)||7,1),90); const desde = new Date(Date.now()-dias*86400e3).toISOString();
      const { data: novos } = await admin.from("auditoria_log").select("id,em,usuario_nome,resumo,detalhe").eq("acao","login_aparelho_novo").gte("em",desde).order("id",{ascending:false}).limit(100);
      const { data: falhas } = await admin.from("auditoria_log").select("id,em,usuario_nome,resumo,detalhe").in("acao",["login_falha","login_bloqueado","login_pausa"]).gte("em",desde).order("id",{ascending:false}).limit(200);
      const porIp: Record<string,number> = {}; for (const f of falhas||[]) { const ip = (f.detalhe&&f.detalhe.ip)||"?"; porIp[ip]=(porIp[ip]||0)+1; }
      return json({ok:true,dias,aparelhosNovos:novos||[],falhas:(falhas||[]).length,falhasPorIp:Object.entries(porIp).sort((a,b)=>b[1]-a[1]).slice(0,10)});
    }
    if (op==="auditoriaLista") {
      if (userBase.nivel!=="diretoria") return json({error:"só a Diretoria consulta o log"},403);
      const p = params||{};
      const lim = Math.min(Math.max(Number(p.limite)||200,1),500);
      let q = admin.from("auditoria_log").select("*").order("id",{ascending:false}).limit(lim);
      if (p.de) q = q.gte("em", String(p.de));
      if (p.ate) q = q.lte("em", String(p.ate));
      if (p.usuario) q = q.ilike("usuario_nome", `%${String(p.usuario).replace(/[%,]/g," ").slice(0,60)}%`);
      if (p.acao) q = q.eq("acao", String(p.acao));
      if (p.modulo) q = q.eq("modulo", String(p.modulo));
      if (p.loja) q = q.eq("loja_sessao", String(p.loja));
      if (p.soOutraLoja) q = q.eq("em_outra_loja", true);
      if (p.busca) { const b = String(p.busca).replace(/[%,()]/g," ").slice(0,60); q = q.or(`resumo.ilike.%${b}%,registro_id.ilike.%${b}%,usuario_nome.ilike.%${b}%`); }
      if (p.antesDe) q = q.lt("id", Number(p.antesDe));
      const { data, error } = await q;
      if (error) throw error;
      return json({ok:true,data:data||[],fim:(data||[]).length<lim});
    }
    if (op==="saveConfig") {
      const permConfig=user.permissoes&&user.permissoes.config;
      const ehDiretoria=user.nivel==="diretoria";
      const podeSalvar=ehDiretoria||(permConfig&&permConfig.ativo===true);
      if (!podeSalvar) return json({error:"sem permissão para alterar configurações"},403);
      const payload=params&&params.payload;
      if (!payload||typeof payload!=="object") return json({error:"payload inválido"},400);
      const atualUsers=Array.isArray(config.users)?config.users:[];
      const novoUsers=Array.isArray(payload.users)?payload.users:[];
      const atualLojas=Array.isArray(config.lojas)?config.lojas:[];
      const novoLojas=Array.isArray(payload.lojas)?payload.lojas:[];
      if (atualUsers.length>0&&novoUsers.length===0) return json({error:"salvamento bloqueado: a configuração enviada apagaria os usuários. Recarregue a página e tente de novo."},409);
      if (atualLojas.length>0&&novoLojas.length===0) return json({error:"salvamento bloqueado: a configuração enviada apagaria as lojas. Recarregue a página e tente de novo."},409);
      if (novoUsers.length>0) payload.users=novoUsers.map((u: any)=>{if(!u)return u;const atual=atualUsers.find((a: any)=>a.id===u.id);const saida: any={...u};for(const campo of CAMPOS_PROTEGIDOS_USER){if(atual&&campo in atual)saida[campo]=atual[campo];else delete saida[campo];}if(!ehDiretoria){for(const campo of CAMPOS_ACESSO_USER){if(atual&&campo in atual)saida[campo]=atual[campo];else delete saida[campo];}if(!atual)saida.nivel="vendedora";if(atual){if("funcionarioId" in atual)saida.funcionarioId=atual.funcionarioId;else delete saida.funcionarioId;}else if(saida.funcionarioId&&atualUsers.some((x: any)=>x&&x.funcionarioId===saida.funcionarioId))delete saida.funcionarioId;}if(!atual){const ini=String(u.senhaInicial||"");if(ini.length>=SENHA_MIN){saida.senhaHash=bcrypt.hashSync(ini,10);saida.status="ativo";}else{saida.senhaHash=null;}}delete saida.senhaInicial;return saida;});
      if (!ehDiretoria) payload.funcoesAcesso=config.funcoesAcesso;
      if (Array.isArray(payload.funcionarios)) payload.funcionarios=payload.funcionarios.map((f: any)=>{if(!f)return f;const{senha:_s,senhaHash:_h,...resto}=f;return resto;});
      for (const k of ["atendimentoInstancias"]) if (config[k]!==undefined&&payload[k]===undefined) payload[k]=config[k];
      // v64: grava repondo senha/sessões do que está no banco na hora (linha travada) — login feito agora não se perde
      await rpcConfig("cfg_salvar",{ p_payload: payload, p_protegidos: CAMPOS_PROTEGIDOS_USER });
      { const d = difConfig(config, payload); const chaves = Object.keys(d);
        if (chaves.length) await auditar(userBase,senha,{acao:"config",modulo:"Configurações",resumo:`Alterou: ${chaves.slice(0,12).join(", ")}${chaves.length>12?"…":""}`,detalhe:d},req); }
      return json({ok:true});
    }
    if (op==="mergeConfigKey") {
      const CHAVES_PERMITIDAS: Record<string,string>={gastosConfig:"gastos",metasMensais:"dashboard"};
      const key=params&&params.key;const value=params&&params.value;
      if (!key||!(key in CHAVES_PERMITIDAS)) return json({error:"chave não permitida"},400);
      if (!moduloAtivoParaUsuario(user,CHAVES_PERMITIDAS[key])) return json({error:"sem permissão"},403);
      if (key==="metasMensais" && user.nivel!=="diretoria") return json({error:"sem permissão: metas só a diretoria altera"},403);   // R-425
      await rpcConfig("cfg_set_chave",{ p_chave: String(key), p_valor: value===undefined?null:value });   // v64: só a chave
      await auditar(userBase,senha,{acao:"config",modulo:"Configurações",resumo:`Alterou: ${key}`,detalhe:{[key]:{de:cortarValor(config[key],2000),para:cortarValor(value,2000)}}},req);
      return json({ok:true});
    }
    if (op==="bumpCodigoViaSequence") {
      const tipo=params&&params.tipo;
      const lojaAbrev=String((params&&params.lojaAbrev)||"")
        .trim().toUpperCase();
      const LETRA: Record<string,string>={venda:"V",pedido:"P",orcamento:"O"};
      if (!tipo||!(tipo in LETRA)) return json({error:"tipo inválido"},400);
      if (!lojaAbrev) return json({error:"loja obrigatória"},400);
      const moduloNecessario=tipo==="venda"?"vendas":tipo==="pedido"?"os":"orcamentos";
      if (!moduloAtivoParaUsuario(user,moduloNecessario)) return json({error:"sem permissão"},403);
      const{data,error}=await admin.rpc("incrementar_via_sequence",{p_chave:`codigo_${lojaAbrev}_${tipo}`});
      if (error) throw error;
      return json({ok:true,proximo:data,codigo:`${lojaAbrev}${data}${LETRA[tipo]}`});
    }
    if (op==="liberarCodigoViaSequence") {
      const tipo=params&&params.tipo;
      const lojaAbrev=String((params&&params.lojaAbrev)||"")
        .trim().toUpperCase();
      const numero=Number(params&&params.numero);
      if (!tipo||!["venda","pedido","orcamento"].includes(tipo)) return json({error:"tipo inválido"},400);
      if (!lojaAbrev) return json({error:"loja obrigatória"},400);
      if (!Number.isFinite(numero)||numero<=0) return json({error:"número inválido"},400);
      const moduloNecessario=tipo==="venda"?"vendas":tipo==="pedido"?"os":"orcamentos";
      if (!moduloAtivoParaUsuario(user,moduloNecessario)) return json({error:"sem permissão"},403);
      const{data,error}=await admin.rpc("liberar_via_sequence",{p_chave:`codigo_${lojaAbrev}_${tipo}`,p_valor:numero});
      if (error) throw error;
      return json({ok:true,liberado:!!data});
    }
    if (op==="bumpViaSequence") {
      if (!moduloAtivoParaUsuario(user,"os")&&!moduloAtivoParaUsuario(user,"gravacoes")) return json({error:"sem permissão"},403);
      const loja=params&&params.loja;
      if (!loja) return json({error:"loja obrigatória"},400);
      const{data,error}=await admin.rpc("incrementar_via_sequence",{p_chave:loja});
      if (error) throw error;
      return json({ok:true,proximo:data});
    }
    if (op==="registrarMovimentoEstoque") {
      if (!moduloAtivoParaUsuario(user,"vendas")&&!moduloAtivoParaUsuario(user,"transferencias")&&!moduloAtivoParaUsuario(user,"config")) return json({error:"sem permissão"},403);
      const{produtoId,lojaId,tipoMovimento,quantidade,referenciaId,observacao}=params||{};
      if (!produtoId||!lojaId) return json({error:"produtoId e lojaId são obrigatórios"},400);
      if (!TIPOS_MOVIMENTO_VALIDOS.includes(tipoMovimento)) return json({error:"tipoMovimento inválido"},400);
      const qtd=Number(quantidade);
      if (!Number.isFinite(qtd)||qtd===0) return json({error:"quantidade precisa ser um número diferente de zero"},400);
      if (!(await movimentoEmOutraLojaPermitido(user,lojaId,tipoMovimento,qtd,referenciaId))) return json({error:"sem permissão: estoque de outra loja sem venda/transferência que envolva você"},403);
      const{data,error}=await admin.rpc("registrar_movimento_estoque",{p_produto_id:produtoId,p_loja_id:lojaId,p_tipo_movimento:tipoMovimento,p_quantidade:qtd,p_usuario:user.nome||"",p_referencia_id:referenciaId||null,p_observacao:observacao||null});
      if (error) throw error;
      let nomeProd = ""; try { const { data: pr } = await admin.from("produtos_estoque").select("payload").eq("id",produtoId).maybeSingle(); nomeProd = nomeDoRegistro(pr&&pr.payload,produtoId); } catch {}
      await auditar(userBase,senha,{acao:"estoque",modulo:"Estoque",tabela:"estoque_movimentos",registro_id:produtoId,resumo:`${tipoMovimento} ${qtd>0?"+":""}${qtd} · ${nomeProd||produtoId} · loja ${lojaId} · saldo ${data}`,detalhe:{produtoId,produto:nomeProd,lojaId,tipoMovimento,quantidade:qtd,saldoNovo:data,referenciaId:referenciaId||null,observacao:observacao||null}},req);
      return json({ok:true,saldoNovo:data});
    }
    if (op==="searchClients") {
      if (!moduloAtivoParaUsuario(user,"os")&&!moduloAtivoParaUsuario(user,"vendas")&&!moduloAtivoParaUsuario(user,"orcamentos")&&!moduloAtivoParaUsuario(user,"marketing")) return json({error:"sem permissão"},403);
      const termoBruto=String((params&&params.termo)||"")
        .trim();
      if (termoBruto.length<2) return json({data:[]});
      const termo=termoBruto.replace(/[,()"\\:]/g," ").slice(0,60);   // R-370: nada que mude o filtro do PostgREST
      const{data,error}=await admin.from("clientes_cadastro").select("id, payload").or(`payload->>nome.ilike.%${termo}%,payload->>telefone.ilike.%${termo}%,payload->>cpf.ilike.%${termo}%`).limit(10);
      if (error) throw error;
      return json({data:(data||[]).map((r: any)=>r.payload)});
    }

    if (op==="aniversariantes") {
      if (!moduloAtivoParaUsuario(user,"marketing")) return json({error:"sem permissão"},403);
      const mes=Number(params&&params.mes);
      const dia=params&&params.dia!==undefined&&params.dia!==null&&params.dia!=="" ? Number(params.dia) : null;
      if (!Number.isFinite(mes)||mes<1||mes>12) return json({error:"mês inválido"},400);
      if (dia!==null&&(!Number.isFinite(dia)||dia<1||dia>31)) return json({error:"dia inválido"},400);
      const mm=String(mes).padStart(2,"0");
      // Busca no servidor pelo trecho MM-DD da data de nascimento — evita baixar
      // o cadastro inteiro de clientes só para achar os aniversariantes do dia.
      const alvo = dia!==null ? `${mm}-${String(dia).padStart(2,"0")}` : mm;
      const{data,error}=await admin.from("clientes_cadastro").select("id,payload")
        .like("payload->>dataNascimento", dia!==null?`%-${alvo}`:`%-${alvo}-%`).limit(500);
      if (error) throw error;
      const lista=(data||[]).map((r: any)=>r.payload).filter(Boolean);
      return json({data:lista});
    }

    if (op==="buscaGeral") {
      // v64: uma busca só — vias (venda, pedido, orçamento), clientes e produtos — respeitando módulos e lojas do usuário
      const termo=String((params&&params.termo)||"").replace(/[,()%*\\"]/g," ").replace(/\s+/g," ").trim().slice(0,60);
      const out: any={ok:true,vias:[],clientes:[],produtos:[]};
      if (termo.length<2) return json(out);
      const like=`%${termo}%`;
      const dig=termo.replace(/\D/g,"");
      const telLike=dig.length>=8 ? `%${dig.slice(-8,-4)}%${dig.slice(-4)}%` : null;
      const tarefas: Promise<void>[]=[];
      const vias=(tabela: string, tipo: string, modulo: string)=>{
        if (!moduloAtivoParaUsuario(user,modulo)) return;
        tarefas.push((async()=>{
          const conds=[`payload->>codigoVia.ilike.${like}`,`payload->>cliente.ilike.${like}`];
          if (tabela==="ordens_servico") conds.push(`payload->>via.ilike.${like}`);
          if (telLike) conds.push(`payload->>telefone.ilike.${telLike}`);
          const{data,error}=await admin.from(tabela).select("id,payload").or(conds.join(",")).order("created_at",{ascending:false}).limit(25);
          if (error) { console.error("buscaGeral",tabela,error); return; }
          const regs=(tabela==="ordens_servico"&&user.nivel==="oficina")?(data||[]):filtrarPorLojaDoUsuario(data||[],tabela,user);
          for (const r of regs.slice(0,8)) { const p=r.payload||{}; out.vias.push({tipo,id:r.id,codigoVia:p.codigoVia||p.via||"",cliente:p.cliente||"",telefone:p.telefone||"",data:p.data||"",status:p.status||"",lojaId:p.lojaId||"",valorTotal:p.valorTotal??null,registro:p}); }
        })());
      };
      vias("ordens_servico","pedido","os");
      vias("vendas_pdv","venda","vendas");
      vias("orcamentos","orcamento","orcamentos");
      if (["os","vendas","orcamentos","marketing"].some((m)=>moduloAtivoParaUsuario(user,m))) {
        tarefas.push((async()=>{
          const conds=[`payload->>nome.ilike.${like}`,`payload->>cpf.ilike.${like}`,`payload->>telefone.ilike.${like}`];
          if (telLike) conds.push(`payload->>telefone.ilike.${telLike}`);
          const{data,error}=await admin.from("clientes_cadastro").select("id,payload").or(conds.join(",")).limit(8);
          if (error) { console.error("buscaGeral clientes",error); return; }
          for (const r of data||[]) { const p=r.payload||{}; out.clientes.push({id:r.id,nome:p.nome||"",telefone:p.telefone||"",cpf:p.cpf||""}); }
        })());
      }
      if (["vendas","config","transferencias"].some((m)=>moduloAtivoParaUsuario(user,m))) {
        tarefas.push((async()=>{
          const{data,error}=await admin.from("produtos_estoque").select("id,payload").ilike("payload->>nome",like).limit(8);
          if (error) { console.error("buscaGeral produtos",error); return; }
          for (const r of data||[]) { const p=r.payload||{}; out.produtos.push({id:r.id,nome:p.nome||"",precoVenda:p.precoVenda??null}); }
        })());
      }
      await Promise.all(tarefas);
      const ordem: Record<string,number>={pedido:0,venda:1,orcamento:2};
      out.vias.sort((a: any,b: any)=>(String(b.data||"").localeCompare(String(a.data||"")))||(ordem[a.tipo]-ordem[b.tipo]));
      return json(out);
    }

    if (op==="buscarPorCodigoVia") {
      const codigo=String((params&&params.codigo)||"")
        .trim().toUpperCase().replace(/[^A-Z0-9_-]/g,"");
      if (!codigo) return json({error:"código obrigatório"},400);
      // Vendas
      if (moduloAtivoParaUsuario(user,"vendas")) {
        const{data,error}=await admin.from("vendas_pdv").select("id,payload").eq("payload->>codigoVia",codigo).limit(1);
        if (!error&&data&&data.length>0) {
          const reg=filtrarPorLojaDoUsuario(data,"vendas_pdv",user)[0]?.payload||null;
          if (reg) return json({data:{tipo:"venda",registro:reg}});
        }
      }
      // O.S.
      if (moduloAtivoParaUsuario(user,"os")) {
        const{data,error}=await admin.from("ordens_servico").select("id,payload").or(`payload->>codigoVia.eq.${codigo},payload->>via.eq.${codigo}`).limit(1);
        if (!error&&data&&data.length>0) {
          // v64: a Oficina trabalha as vias de TODAS as lojas (antes só achava as da loja dela — JV/MC "não liam")
          const reg=(user.nivel==="oficina"?data:filtrarPorLojaDoUsuario(data,"ordens_servico",user))[0]?.payload||null;
          if (reg) return json({data:{tipo:"pedido",registro:reg}});
        }
      }
      // Orçamentos
      if (moduloAtivoParaUsuario(user,"orcamentos")) {
        const{data,error}=await admin.from("orcamentos").select("id,payload").eq("payload->>codigoVia",codigo).limit(1);
        if (!error&&data&&data.length>0&&data[0].payload) return json({data:{tipo:"orcamento",registro:data[0].payload}});
      }
      // Transferências / Reposição / Diretoria
      if (moduloAtivoParaUsuario(user,"transferencias")) {
        for (const tbl of ["transferencias_controle","reposicao_controle","envio_diretoria_controle"]) {
          const{data,error}=await admin.from(tbl).select("id,payload").eq("payload->>numero",codigo).limit(1);
          if (!error&&data&&data.length>0&&data[0].payload) return json({data:{tipo:"transferencia",registro:data[0].payload}});
        }
      }
      return json({data:null});
    }

    /* ── R-384: fiado/pendura com autorização à distância ── */
    if (op==="fiadoAutPedir") {
      if (!moduloAtivoParaUsuario(user,"vendas")&&!moduloAtivoParaUsuario(user,"os")) return json({error:"sem permissão"},403);
      const p = params||{};
      const registroId = String(p.registroId||"").trim(), lojaId = String(p.lojaId||"").trim();
      if (!registroId || registroId.length>80) return json({error:"via inválida"},400);
      if (!podeEscreverRegistro({ lojaId }, "vendas_pdv", user)) return json({error:"sem permissão: loja de outra pessoa"},403);
      const det = { valor: r2(p.valor), forma: String(p.forma||"").trim().slice(0,60), parcelas: (Array.isArray(p.parcelas)?p.parcelas:[]).slice(0,13).map((x: any)=>({ valor: r2(x&&x.valor), vence: String((x&&x.vence)||"").slice(0,10) })),
        cliente: String(p.cliente||"").trim().slice(0,120), telefone: String(p.telefone||"").replace(/\D/g,"").slice(0,15), viaTipo: p.viaTipo==="pedido"?"pedido":"venda", viaCodigo: String(p.viaCodigo||"").slice(0,40), vendedora: String(p.vendedora||user.nome||"").slice(0,80) };
      const inval = planoFiadoValido(det);
      if (inval) return json({error:inval},400);
      if (!det.cliente) return json({error:"informe o cliente"},400);
      const auto = gestaoDaLoja(user, lojaId);
      let aprovador: any = null;
      if (!auto) {   // R-385: a vendedora escolhe quem libera; só essa pessoa recebe (app e WhatsApp)
        const lista = await aprovadoresDaLoja(config, lojaId);
        aprovador = lista.find((a: any)=>a.id===String(p.aprovadorId||""));
        if (!aprovador) return json({error: lista.length ? "escolha quem vai liberar o fiado" : "nenhum aprovador com WhatsApp cadastrado para esta loja"},400);
      }
      (det as any).totalVenda = r2(p.totalVenda) > 0 ? r2(p.totalVenda) : null;
      await admin.from("autorizacoes_remotas").update({ status:"substituida" }).eq("acao","fiado").eq("registro_id",registroId).eq("solicitante_id",String(user.id||user.nome)).eq("status","pendente");
      const agora = new Date();
      const reg: any = { id: "aut_" + Date.now().toString(36) + Math.random().toString(36).slice(2,8), acao: "fiado", loja_id: lojaId||null, registro_id: registroId,
        solicitante_id: String(user.id||user.nome), solicitante_nome: user.nome||null,
        resumo: `Fiado de R$ ${det.valor.toFixed(2).replace(".",",")} — ${det.cliente} (${det.viaTipo==="pedido"?"Pedido":"Venda"}${det.viaCodigo?" "+det.viaCodigo:""}) em ${det.parcelas.length}x, ${det.forma}`,
        detalhe: det, status: auto?"aprovada":"pendente", expira_em: new Date(agora.getTime()+AUT_FIADO_MIN*60000).toISOString() };
      if (auto) { reg.respondido_por = user.nome||null; reg.respondido_por_id = String(user.id||user.nome); reg.respondido_em = agora.toISOString(); }
      if (aprovador) { reg.aprovador_id = aprovador.id; reg.aprovador_nome = aprovador.nome; }
      const { error } = await admin.from("autorizacoes_remotas").insert(reg);
      if (error) throw error;
      let waErro = "";
      if (aprovador) { waErro = await avisarAprovadorWhatsapp(reg, aprovador, config); await admin.from("autorizacoes_remotas").update(waErro ? { wa_erro: waErro } : { wa_enviado_em: new Date().toISOString() }).eq("id", reg.id); }
      await auditar(userBase,senha,{acao:auto?"fiado_autorizado":"fiado_pedido",modulo:"Autorização",tabela:det.viaTipo==="pedido"?"ordens_servico":"vendas_pdv",registro_id:registroId,resumo:(auto?"Fiado liberado pela própria gestão: ":"Pediu autorização de fiado: ")+reg.resumo,detalhe:det},req);
      return json({ok:true,id:reg.id,status:reg.status,expiraEm:reg.expira_em,respondidoPor:reg.respondido_por||null,aprovador:aprovador?aprovador.nome:null,whatsapp:!!aprovador&&!waErro,whatsappErro:waErro||null});
    }
    if (op==="fiadoAprovadores") {
      const lojaId = String((params&&params.lojaId)||"");
      if (gestaoDaLoja(user, lojaId)) return json({ok:true,auto:true,data:[]});
      return json({ok:true,auto:false,data:(await aprovadoresDaLoja(config, lojaId)).map((a: any)=>({ id:a.id, nome:a.nome, nivel:a.nivel }))});
    }
    if (op==="fiadoAutStatus") {
      const id = String((params&&params.id)||"");
      const { data: a, error } = await admin.from("autorizacoes_remotas").select("id,status,expira_em,respondido_por,solicitante_id,loja_id").eq("id",id).maybeSingle();
      if (error) throw error;
      if (!a) return json({error:"não encontrada"},404);
      if (String(a.solicitante_id)!==String(user.id||user.nome) && !gestaoDaLoja(user,a.loja_id||"")) return json({error:"sem permissão"},403);
      let status = a.status;
      if (status==="pendente" && Date.parse(a.expira_em) < Date.now()) { await admin.from("autorizacoes_remotas").update({status:"vencida"}).eq("id",id).eq("status","pendente"); status = "vencida"; }
      return json({ok:true,status,respondidoPor:a.respondido_por||null});
    }
    if (op==="fiadoAutPendentes") {
      if (!ehGestao(user)) return json({ok:true,data:[]});
      const { data, error } = await admin.from("autorizacoes_remotas").select("id,acao,loja_id,registro_id,solicitante_nome,resumo,detalhe,criado_em,expira_em,aprovador_id").eq("status","pendente").gt("expira_em",new Date().toISOString()).order("criado_em",{ascending:true}).limit(20);
      if (error) throw error;
      return json({ok:true,data:(data||[]).filter((a: any)=>gestaoDaLoja(user,a.loja_id||"") && (!a.aprovador_id || String(a.aprovador_id)===String(user.id)))});
    }
    if (op==="fiadoAutResponder") {
      if (!ehGestao(user)) return json({error:"só a gerência ou a diretoria libera fiado"},403);
      const id = String((params&&params.id)||""), sim = (params&&params.sim)===true;
      const { data: a } = await admin.from("autorizacoes_remotas").select("id,loja_id,resumo,registro_id,detalhe,aprovador_id,aprovador_nome").eq("id",id).maybeSingle();
      if (!a) return json({error:"pedido não encontrado"},404);
      if (!gestaoDaLoja(user,a.loja_id||"")) return json({error:"sem permissão: loja de outra gerência"},403);
      if (a.aprovador_id && String(a.aprovador_id)!==String(user.id)) return json({error:"este pedido foi enviado para "+(a.aprovador_nome||"outra pessoa")+" liberar"},403);
      const { data: upd, error } = await admin.from("autorizacoes_remotas").update({ status: sim?"aprovada":"recusada", respondido_por: user.nome||null, respondido_por_id: String(user.id||user.nome), respondido_em: new Date().toISOString() })
        .eq("id",id).eq("status","pendente").gt("expira_em",new Date().toISOString()).select("id");
      if (error) throw error;
      if (!upd || !upd.length) return json({ok:false,erro:"Este pedido já foi respondido ou venceu."});
      await auditar(userBase,senha,{acao:sim?"fiado_autorizado":"fiado_recusado",modulo:"Autorização",tabela:(a.detalhe&&a.detalhe.viaTipo)==="pedido"?"ordens_servico":"vendas_pdv",registro_id:a.registro_id,resumo:(sim?"Liberou fiado: ":"Recusou fiado: ")+(a.resumo||""),detalhe:{autorizacaoId:id}},req);
      return json({ok:true});
    }
    if (op==="fiadoAvisos") {
      const quem = String(user.id||user.nome);
      const { data, error } = await admin.from("fiado_penduras").select("*").eq("status","ativa").or(`vendedora_id.eq.${quem.replace(/[^A-Za-z0-9_.@-]/g,"")},liberado_por_id.eq.${quem.replace(/[^A-Za-z0-9_.@-]/g,"")}`).limit(40);
      if (error) throw error;
      const lim = new Date(Date.now()-3*3600000-2*86400000).toISOString().slice(0,10);
      const out: any[] = [];
      for (const pd of (data||[])) {
        const s = situacaoPendura(pd, await debitoDaPendura(pd));
        if (!s.quitada && s.atrasoDesde && s.atrasoDesde <= lim) out.push({ id: pd.id, cliente: pd.cliente_nome, via: pd.via_codigo, viaTipo: pd.via_tipo, aberto: s.aberto, atrasoDesde: s.atrasoDesde, vendedora: pd.vendedora, liberadoPor: pd.liberado_por });
      }
      return json({ok:true,data:out});
    }

    if (op==="agendaOcupacao") {
      // R-431: ocupação da agenda da Fábrica em TODAS as lojas — só data, tipo e vagas das vias que ocupam vaga (sem cliente, telefone ou valor).
      const out: any[] = [];
      for (let de=0; de<5000; de+=1000) {
        const{data,error}=await admin.from("ordens_servico").select("id,data:payload->>data,status:payload->>status,serviceTypeId:payload->>serviceTypeId,vagas:payload->vagas,vagasTipo:payload->vagasTipo")
          .in("payload->>status",["aguardando","enviado_fabrica","em_producao","pendencia"]).order("id").range(de,de+999);
        if (error) throw error;
        for (const r of data||[]) out.push(r);
        if (!data||data.length<1000) break;
      }
      return json({data:out});
    }
    if (!table||!(table in TABELAS_PERMITIDAS)) return json({error:"tabela inválida"},400);
    const modulosPermitidos=TABELAS_PERMITIDAS[table];
    const listaModulos=Array.isArray(modulosPermitidos)?modulosPermitidos:[modulosPermitidos];
    if (!listaModulos.some((m)=>moduloAtivoParaUsuario(user,m))) return json({error:"sem permissão para este módulo"},403);

    if (op==="kvGet") {
      const chave=params&&params.key;
      if (!chave) return json({error:"chave obrigatória"},400);
      const{data,error}=await admin.from(table).select("value").eq("key",chave).maybeSingle();
      if (error) throw error;
      return json({value:data?data.value:null});
    }
    if (op==="kvSet" && kvBarrada(table, params&&params.key)) return json({error:"sem permissão: esta chave só é gravada pelo servidor"},403);   // R-425
    if (op==="kvSet") {
      const chave=params&&params.key;
      if (!chave) return json({error:"chave obrigatória"},400);
      // R-372: reabrir caixa FECHADO fora da gestão só com a senha da gerência conferida no servidor (autorizar-gestor, uso único)
      if (table==="painel_ordens_kv" && /^caixa_fech:/.test(String(chave)) && !ehGestao(user)) {
        // R-380: fora da gestão, só fecha/grava o caixa das próprias lojas (chave caixa_fech:<loja>:<data>)
        const lojaDaChave = String(chave).split(":")[1]||"";
        if (!(Array.isArray(user.lojas)?user.lojas:[]).includes(lojaDaChave)) return json({error:"sem permissão: caixa de outra loja"},403);
        const { data: atualKv } = await admin.from(table).select("value").eq("key",chave).maybeSingle();
        const estavaFechado = !!(atualKv && atualKv.value && atualKv.value.fechado===true);
        const novo = params && params.value;
        if (estavaFechado && novo && novo.fechado===true) return json({ok:true,jaFechado:true});
        if (estavaFechado && !(novo && novo.fechado===true)) {
          const aut = await consumirAutorizacao(user, "reabrir_caixa", String(chave).slice("caixa_fech:".length));
          if (!aut) return json({error:"Reabrir o caixa precisa da senha de um gerente ou da diretoria."},403);
        }
      }
      const{error}=await admin.from(table).upsert({key:chave,value:params&&params.value,updated_at:new Date().toISOString()});
      if (error) throw error;
      return json({ok:true});
    }
    if (op==="selectOne") {
      const{column,value}=params||{};
      if (!column) return json({error:"coluna obrigatória"},400);
      const{data,error}=await admin.from(table).select("*").eq(column,value).maybeSingle();
      if (error) throw error;
      if (data&&CAMPO_LOJA_POR_TABELA[table]&&!ehGestao(user)) {
        if (filtrarPorLojaDoUsuario([data],table,user).length===0) return json({data:null});
      }
      // v72 (seg. 17/12): ficha/registro de RH de outra pessoa não sai (igual selectAll/selectPage)
      if (data&&TABELAS_DP.includes(table)&&!ehGestao(user)&&!dpDoProprio(data.payload,user)) return json({data:null});
      return json({data});
    }
    if (op==="versaoTabela") {
      // R-339: versão leve da tabela (nº de linhas + última alteração) — o app compara com a cópia guardada no aparelho
      if (table!=="produtos_estoque"&&table!=="clientes_cadastro") return json({error:"tabela sem versão"},400);
      const{count,error:e1}=await admin.from(table).select("id",{count:"exact",head:true});
      if (e1) throw e1;
      const{data:ult,error:e2}=await admin.from(table).select("updated_at").order("updated_at",{ascending:false}).limit(1);
      if (e2) throw e2;
      return json({n:count,mx:ult&&ult[0]?ult[0].updated_at:null});
    }
    if (op==="mudancas") {
      // R-351: só as linhas alteradas depois de `desde` — a tela de Pedidos se atualiza sozinha sem baixar tudo de novo.
      // `updated_at` é carimbado pelo banco (gatilho trg_os_updated_at); volta 5 s para não perder gravação que terminou fora de ordem.
      if (table!=="ordens_servico") return json({error:"tabela sem mudanças"},400);
      const t0=Date.parse(String((params&&params.desde)||""));
      if (!Number.isFinite(t0)) return json({error:"data inválida"},400);
      const LIM=300;
      const{data,error}=await admin.from(table).select("*").gt("updated_at",new Date(t0-5000).toISOString()).order("updated_at",{ascending:true}).order("id",{ascending:true}).limit(LIM);
      if (error) throw error;
      const brutas=data||[];
      return json({data:filtrarPorLojaDoUsuario(brutas,table,user),mx:brutas.length?brutas[brutas.length-1].updated_at:null,mais:brutas.length>=LIM});
    }
    if (op==="selectAll") {
      const TAM_PAGINA=1000;
      const pagina1=async(from:number)=>{
        const{data:pg,error}=await admin.from(table).select("*")
          .order("created_at",{ascending:true}).order("id",{ascending:true})
          .range(from,from+TAM_PAGINA-1);
        if (error) throw error;
        return pg||[];
      };
      // v62: pega a 1ª página e, se veio cheia, descobre o total e busca o resto em paralelo (lotes de 8)
      let data: any[]=await pagina1(0);
      if (data.length>=TAM_PAGINA) {
        const{count,error:errC}=await admin.from(table).select("id",{count:"exact",head:true});
        if (errC||count==null) {
          for (let from=TAM_PAGINA; from<200000; from+=TAM_PAGINA) { const pg=await pagina1(from); data=data.concat(pg); if (pg.length<TAM_PAGINA) break; }
        } else {
          const inicios: number[]=[]; for (let f=TAM_PAGINA; f<count+TAM_PAGINA && f<200000; f+=TAM_PAGINA) inicios.push(f);
          for (let i=0;i<inicios.length;i+=8) {
            const lote=await Promise.all(inicios.slice(i,i+8).map(pagina1));
            for (const pg of lote) data=data.concat(pg);
          }
          // linhas gravadas durante a leitura: confere se ainda há uma página depois do total contado
          let ultima=data.length;
          while (ultima>0 && ultima%TAM_PAGINA===0 && ultima<200000) { const pg=await pagina1(ultima); if (!pg.length) break; data=data.concat(pg); ultima=data.length; if (pg.length<TAM_PAGINA) break; }
        }
      }
      if (params&&params.leve===true&&table==="produtos_estoque") data=data.map((r:any)=>{ if(r&&r.payload&&r.payload.site){ const{site:_s,...resto}=r.payload; return {...r,payload:resto}; } return r; });
      if ((table==="dp_funcionarios"||table==="dp_registros")&&!ehGestao(user)) {
        const meu=user.funcionarioId||null;
        if (!meu) return json({data:[]});
        return json({data:(data||[]).filter((row: any)=>row.payload&&row.payload.funcionarioId===meu)});
      }
      return json({data:filtrarPorLojaDoUsuario(data||[],table,user)});
    }
    if (op==="selectPage") {
      const from=Number((params&&params.from)||0);
      const tamanho=Math.min(Math.max(Number((params&&params.tamanho)||1000),1),PAGINA_MAX);
      if (!Number.isFinite(from)||from<0) return json({error:"posição inválida"},400);
      const query=admin.from(table).select("*");
      if (table==="estoque_movimentos"&&params&&params.produtoId) query.eq("produto_id",params.produtoId);
      const{data,error}=await query.order("created_at",{ascending:true}).order("id",{ascending:true}).range(from,from+tamanho-1);
      if (error) throw error;
      const brutas=data||[];
      let linhas: any[]=brutas;
      if ((table==="dp_funcionarios"||table==="dp_registros")&&!ehGestao(user)) {
        const meu=user.funcionarioId||null;
        linhas=meu?brutas.filter((row: any)=>row.payload&&row.payload.funcionarioId===meu):[];
      } else linhas=filtrarPorLojaDoUsuario(brutas,table,user);
      return json({data:linhas,fim:brutas.length<tamanho});
    }
    if (op==="upsert") {
      const row=params&&params.row;
      if (!row||typeof row!=="object") return json({error:"registro inválido"},400);
      { const barra = escritaBarrada(table, user, "upsert"); if (barra) return json({error:barra},403); }   // R-425
      // v47: o registro enviado precisa ser de uma loja do usuário...
      if (!podeEscreverRegistro(row.payload, table, user)) {
        return json({error:"sem permissão: este registro é de outra loja"},403);
      }
      // v72 (seg. 17/12): no RH, quem não é gestão só grava o próprio registro (o enviado e o que já está no banco)
      if (TABELAS_DP.includes(table)&&!ehGestao(user)) {
        if (!dpDoProprio(row.payload,user)) return json({error:"sem permissão: registro de RH de outra pessoa"},403);
        let exDp: any = null;
        if (row.id!==undefined&&row.id!==null) { const{data:ex}=await admin.from(table).select("payload").eq("id",row.id).maybeSingle(); exDp = ex; if (ex&&!dpDoProprio(ex.payload,user)) return json({error:"sem permissão: registro de RH de outra pessoa"},403); }
        // R-425: a própria pessoa só muda os dados pessoais; salário, cargo, situação e datas de contrato ficam como estão no banco
        if (table==="dp_funcionarios") {
          if (!exDp||!exDp.payload) return json({error:"sem permissão: ficha nova só pela gerência ou diretoria"},403);
          for (const c of DP_CAMPOS_SO_GESTAO) { if (exDp.payload[c]===undefined) delete row.payload[c]; else row.payload[c]=exDp.payload[c]; }
        }
      }
      // R-427: edição de CADASTRO do cliente (tela aberta há tempo) não devolve crédito, fiado e cashback ao valor antigo
      if (table==="clientes_cadastro" && params.manterSaldos===true && !Array.isArray(row) && row.id!==undefined && row.id!==null && row.payload && typeof row.payload==="object") {
        const{data:exC,error:eC}=await admin.from(table).select("payload").eq("id",row.id).maybeSingle();
        if (eC) throw eC;
        if (exC&&exC.payload) for (const c of CLIENTE_SALDOS) { if (exC.payload[c]===undefined) delete row.payload[c]; else row.payload[c]=exC.payload[c]; }
      }
      // ...e, se já existir no banco, o que está lá também precisa ser
      if (!(await registroExistentePermitido(table, row.id, user))) {
        return json({error:"sem permissão: este registro é de outra loja"},403);
      }
      let antesRow: any = null;
      if (AUDITAR_TABELAS.includes(table) && row.id !== undefined && row.id !== null) { try { const { data: a } = await admin.from(table).select("payload").eq("id",row.id).maybeSingle(); antesRow = a; } catch {} }
      if (table==="ordens_servico") carimbarAvisoFiado(row, antesRow ? antesRow.payload : null, user);   // R-423
      // R-384: fiado (Venda) e saldo pendurado (Pedido) que aumentaram só passam com autorização aprovada da gestão
      const autF = await conferirAutFiado(table, row, antesRow ? antesRow.payload : null, user);
      if (autF.erro) return json({error:autF.erro,fiadoAutorizacao:true},403);
      const{error}=await admin.from(table).upsert(row);
      if (error) throw error;
      if (autF.aut) await registrarPendura(table, row, autF.aut, autF.aumento);
      // R-435: via nova ou cancelamento com o caixa de hoje FECHADO fica no Log (a tela já pede confirmação; aqui vale mesmo sem a tela)
      if ((table==="vendas_pdv"||table==="ordens_servico") && row.payload && typeof row.payload==="object" && row.id!==undefined && row.id!==null) {
        const paC = antesRow ? antesRow.payload : null;
        const novaVia = !antesRow, cancelou = !!paC && !viaCancelada(paC) && viaCancelada(row.payload);
        if (novaVia || cancelou) {
          const por = await caixaHojeFechadoPor(String(row.payload.lojaId||(paC&&paC.lojaId)||""));
          if (por!==null) await auditar(userBase,senha,{acao:"caixa_fechado_movimento",modulo:"Caixa",tabela:table,registro_id:row.id,resumo:(novaVia?"Via lançada":"Via cancelada")+" com o caixa de hoje FECHADO (fechado por "+por+"): "+nomeDoRegistro(row.payload,row.id),detalhe:{ lojaId: row.payload.lojaId||null, tipo: novaVia?"nova":"cancelamento", fechadoPor: por }},req);
        }
      }
      if ((table==="vendas_pdv"||table==="ordens_servico") && row.payload && row.payload.fiadoAutorizacaoId) {
        try {
          if (viaCancelada(row.payload)) await admin.from("fiado_penduras").update({ status:"cancelada", atualizado_em:new Date().toISOString() }).eq("via_id",String(row.id)).eq("status","ativa");
          else if (row.payload.fiadoDebitoId) await admin.from("fiado_penduras").update({ fiado_debito_id:row.payload.fiadoDebitoId }).eq("via_id",String(row.id)).eq("status","ativa");   // a edição da venda recria o débito com outro id
        } catch (e) { console.error("pendura (via)", e); }
      }
      if (AUDITAR_TABELAS.includes(table)) {
        const pa = antesRow ? antesRow.payload : null, pd = row.payload || null;
        const dif = pa && pd ? difObj(pa, pd) : null;
        if (!pa || (dif && Object.keys(dif).length)) {
          let acao = pa ? "editar" : "criar"; let extra = "";
          const sA = pa && pa.status, sD = pd && pd.status;
          if (pa && sA !== sD && sD !== undefined) { acao = /cancel/i.test(String(sD)) ? "cancelar" : "status"; extra = ` · status: ${sA||"—"} → ${sD}`; }
          else if (pa && pd && !pa.cancelada && pd.cancelada) acao = "cancelar";
          const campos = dif ? Object.keys(dif) : [];
          await auditar(userBase,senha,{acao,modulo:ROTULO_TABELA[table]||table,tabela:table,registro_id:row.id,resumo:`${nomeDoRegistro(pd||pa,row.id)}${extra}${campos.length&&!extra?" · campos: "+campos.slice(0,8).join(", "):""}`,detalhe:pa ? {alterados:dif} : {novo:cortarValor(pd,4000)}},req);
        }
      }
      return json({ok:true});
    }
    if (op==="delete") {
      const{column,value}=params||{};
      if (!column) return json({error:"coluna obrigatória"},400);
      // v72 (seg. 17/12): exclusão SEMPRE por id e de um registro só (antes, fora das tabelas com loja, dava para apagar em massa por qualquer coluna)
      if (column!=="id") return json({error:"exclusão permitida apenas por id"},400);
      if (value===undefined||value===null||typeof value==="object"||String(value).trim()==="") return json({error:"id inválido"},400);
      { const barra = escritaBarrada(table, user, "delete"); if (barra) return json({error:barra},403); }   // R-425
      if (TABELAS_DP.includes(table)&&!ehGestao(user)) { const{data:ex}=await admin.from(table).select("payload").eq("id",value).maybeSingle(); if (ex&&!dpDoProprio(ex.payload,user)) return json({error:"sem permissão: registro de RH de outra pessoa"},403); }
      // v47: só apaga registro da própria loja
      if (!ehGestao(user) && CAMPO_LOJA_POR_TABELA[table]) {
        if (column !== "id") return json({error:"exclusão permitida apenas por id"},400);
        if (!(await registroExistentePermitido(table, value, user))) {
          return json({error:"sem permissão: este registro é de outra loja"},403);
        }
      }
      let apagados: any[] = [];
      if (AUDITAR_TABELAS.includes(table)) { try { const { data: a } = await admin.from(table).select("id,payload").eq(column,value).limit(20); apagados = a||[]; } catch {} }
      const{error}=await admin.from(table).delete().eq(column,value);
      if (error) throw error;
      for (const a of apagados) await auditar(userBase,senha,{acao:"excluir",modulo:ROTULO_TABELA[table]||table,tabela:table,registro_id:a.id,resumo:`Excluiu ${nomeDoRegistro(a.payload,a.id)}`,detalhe:{registroExcluido:cortarValor(a.payload,6000)}},req);
      return json({ok:true});
    }
    if (op==="deleteMany") {
      const ids=params&&params.ids;
      if (!Array.isArray(ids)||ids.length===0) return json({error:"lista de ids obrigatória"},400);
      if (ids.length>500) return json({error:"no máximo 500 por vez"},400);
      { const barra = escritaBarrada(table, user, "delete"); if (barra) return json({error:barra},403); }   // R-425
      // R-380: RH fora da gestão — no lote vale a mesma regra do delete (só o que é da própria pessoa)
      if (TABELAS_DP.includes(table)&&!ehGestao(user)) {
        const{data:exs,error:eDp}=await admin.from(table).select("payload").in("id",ids);
        if (eDp) throw eDp;
        if ((exs||[]).some((ex:any)=>!dpDoProprio(ex.payload,user))) return json({error:"sem permissão: registro de RH de outra pessoa"},403);
      }
      // v47: confere cada id antes de apagar em lote
      if (!ehGestao(user) && CAMPO_LOJA_POR_TABELA[table]) {
        for (const id of ids) {
          if (!(await registroExistentePermitido(table, id, user))) {
            return json({error:"sem permissão: a lista inclui registro de outra loja"},403);
          }
        }
      }
      let apagados: any[] = [];
      if (AUDITAR_TABELAS.includes(table)) { try { const { data: a } = await admin.from(table).select("id,payload").in("id",ids); apagados = a||[]; } catch {} }
      const{error}=await admin.from(table).delete().in("id",ids);
      if (error) throw error;
      for (const a of apagados) await auditar(userBase,senha,{acao:"excluir",modulo:ROTULO_TABELA[table]||table,tabela:table,registro_id:a.id,resumo:`Excluiu ${nomeDoRegistro(a.payload,a.id)}`,detalhe:{registroExcluido:cortarValor(a.payload,6000)}},req);
      return json({ok:true,excluidos:ids.length});
    }
    return json({error:"operação desconhecida"},400);
  } catch(e) { console.error(e); return json({error:String(e)},500); }
});
