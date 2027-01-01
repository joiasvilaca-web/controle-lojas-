import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

/**
 * reforma-api — v7 (06/12/2026): código do pedido e da via = APP + número sequencial + F/S; sem aceite de LGPD no link do cliente.
 * reforma-api — v6 (06/12/2026, R-183): SERVIÇO ON LINE unificado — cada pedido tem `tipo` (servico | fabricacao);
 *   fabricação pelo link e pelo app (sem custódia de peça); lojas só da Vilaça (Reforma Joias fora); envio pelos Correios = loja Ecommerce;
 *   CIENTE (gerarOS) = a vendedora assume, a via nasce no nome dela (comissão) e libera imprimir; peça que o cliente envia fica pendente
 *   de código reverso + rastreio (registrarEnvioCliente); WhatsApp do pedido sai pelo número oficial (32) 98830-7617 (fila da API da Meta); op resumo (avisos).
 * reforma-api — v5 (v5: estimativas salvas — salvarEstimativa, listarEstimativas, obterEstimativa, registrarPesoReal, excluirEstimativa; tabela reforma_estimativas)
 * v4: buscarClientes, cadastrarCliente, enviarEstimativa — envio da estimativa com foto por WhatsApp/e-mail
 * v3: op preCalcular — Calculadora de peso com IA Gemini
 * reforma-api — v2
 * v2: vários itens por pedido (foto + observação cada), orçamento e aprovação POR ITEM,
 *     frete (tabela própria ou API dos Correios) com frete grátis acima de X / manual,
 *     entrega e devolução (loja ou Correios), custódia auditada com foto obrigatória por item
 *     (entrada e saída), postagem com rastreio, envio de WhatsApp pela Evolution API
 *     (mesmos segredos do módulo Atendimento). Pedidos da v1 são convertidos ao abrir.
 *
 * Ops PÚBLICAS (reforma.html): publicInit, publicCriar, publicConsultar, publicAceitar, publicMensagem (R-376), publicEscolher (R-377), publicFreteOrc, publicPagar (R-378)
 * Ops INTERNAS (reforma-admin.html, `senha` = token de sessão): init, listar, obter, criarBalcao, salvarSugestao, excluirSugestao, enviarSugestoes (R-375), responder, marcarLido (R-376), buscarProdutoOrc, liberarPagamento, cancelarPagamento (R-378),
 *   orcar, calcularFrete, aceitePresencial, anotar, sugerirData, gerarOS, checkin, checkout,
 *   postar, entregar, cancelar, enviarWhatsApp, listarInstancias, preCalcular, buscarClientes, cadastrarCliente,
 *   enviarEstimativa, salvarEstimativa, listarEstimativas, obterEstimativa, registrarPesoReal, excluirEstimativa,
 *   salvarConfig, salvarSegredos
 *
 * Tabelas: reforma_pedidos, reforma_estimativas, reforma_config (id=config e id=segredos). Bucket privado reforma-fotos.
 * Escreve em ordens_servico (só a O.S. que ela mesma cria), clientes_cadastro (só insere cliente
 * novo) e atendimento_conversas/atendimento_mensagens (registra o WhatsApp enviado).
 */

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const BUCKET = "reforma-fotos";
const MAX_ITENS = 10;
const MAX_FOTOS_ITEM = 6;
const MAX_SUGESTOES = 20;                      // R-375: modelos que a loja sugere num pedido
const MAX_MSG_CHARS = 1000;                     // R-376: conversa no card
const LIMITE_MSG_CLIENTE_24H = 30;

/** R-377: modelo enviado vale 10 dias (como o orçamento, CDC art. 40), contados do envio. */
function validadeSugestao(s: any): string | null { return s && s.enviadaEm ? addDias(new Date(Number(s.enviadaEm) - 3 * 3600 * 1000).toISOString().slice(0, 10), VALIDADE_ORCAMENTO_DIAS) : null; }
/** R-377: pedido que a cliente aprovou só escolhendo modelo (sem aceite de peça) não pede Ciente: segue para a cobrança (etapa 4). */
function soModelo(p: any) { return !!(p && p.escolha && !p.aceite); }
const MAX_FOTO_BYTES = 3 * 1024 * 1024;
const LIMITE_PEDIDOS_TEL_24H = 5;
const LIMITE_PEDIDOS_IP_24H = 25;
const VALIDADE_ORCAMENTO_DIAS = 10;            // CDC art. 40
const SIGNED_CURTO = 60 * 60;
const SIGNED_LONGO = 60 * 60 * 24 * 365 * 10;
const CORREIOS_API = "https://api.correios.com.br";
const LOJA_ENVIO = "loja_ec";                       // v6: pedido que vai/volta pelos Correios é do Ecommerce
const LOJAS_FORA = ["loja_rj", "loja_of"];          // v6: Reforma Joias e Fábrica não participam do Serviço On Line
const WHATS_OFICIAL = "5532988307617";              // v6: número oficial (API da Meta)
const METAIS_FAB = ["Ouro amarelo 18k", "Ouro branco 18k", "Ouro rosé 18k", "Prata 925", "Ainda não sei"];
function ehFab(p: any) { return !!p && p.tipo === "fabricacao"; }
/** v6: peça de serviço que o cliente manda pelos Correios — depois do ciente falta o código reverso e o rastreio. */
function faltaEnvioCliente(p: any) {
  return !ehFab(p) && p.entrega?.modo === "correios" && !!p.os && !p.custodia?.entrada && !["cancelado", "entregue"].includes(p.status) && !(p.envioCliente?.reverso && p.envioCliente?.rastreio);
}

const STATUS = {
  NOVO: "novo", ORCADO: "orcado", APROVADO: "aprovado", RECUSADO: "recusado",
  EM_CUSTODIA: "em_custodia", OS_GERADA: "os_gerada", PRONTO: "pronto", ENVIADO: "enviado",
  ENTREGUE: "entregue", CANCELADO: "cancelado",
};
const SERVICOS_PADRAO = [
  { id: "ajuste", nome: "Ajuste de tamanho" }, { id: "solda", nome: "Solda / conserto" },
  { id: "pedra", nome: "Troca ou cravação de pedra" }, { id: "polimento", nome: "Polimento / banho" },
  { id: "transformar", nome: "Transformar em outra peça" }, { id: "outro", nome: "Outro" },
];
const FRETE_TABELA_PADRAO: any = {
  SEDEX: { mesmaUf: { valor: 30, prazo: 2 }, sudeste: { valor: 40, prazo: 3 }, brasil: { valor: 60, prazo: 5 } },
  PAC:   { mesmaUf: { valor: 22, prazo: 5 }, sudeste: { valor: 28, prazo: 7 }, brasil: { valor: 38, prazo: 10 } },
};
const FRETE_PADRAO: any = {
  provider: "tabela", gratisAcima: null, servicoPadrao: "SEDEX", pesoEmbalagemG: 150, pesoMinimoG: 300,
  comprimento: 16, largura: 11, altura: 5, codSedex: "03220", codPac: "03298", valorDeclarado: false,
  tabela: FRETE_TABELA_PADRAO,
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function onlyDigits(s: unknown) { return String(s || "").replace(/\D/g, ""); }
function maiusc(s: unknown) { return s == null ? "" : String(s).trim().toUpperCase(); }
function num(v: unknown) { let s = String(v ?? "").trim(); if (s.includes(",")) s = s.replace(/\./g, "").replace(",", "."); const n = Number(s); return isNaN(n) ? NaN : n; }
function round2(v: number) { return Math.round(v * 100) / 100; }
function uid(p: string) { return p + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }
function gerarToken() {
  const alf = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(24); crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => alf[b % alf.length]).join("");
}
function hojeBR() { return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); }
function addDias(iso: string, n: number) { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function fmtTel(d: string) {
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}
function fmtMoney(v: number) { return "R$ " + (Number(v) || 0).toFixed(2).replace(".", ","); }
/** v7 (06/12, R-183): código do pedido E da via = APP + número sequencial + F (fabricação) ou S (serviço). Ex.: APP12S. */
function codigoDe(numero: number, p?: any) { return "APP" + String(numero) + (p && p.tipo === "fabricacao" ? "F" : "S"); }
function ufDoCep(cep: string): string {
  const n = parseInt(onlyDigits(cep).slice(0, 5), 10); if (isNaN(n)) return "";
  const faixas: [number, number, string][] = [[1000, 19999, "SP"], [20000, 28999, "RJ"], [29000, 29999, "ES"], [30000, 39999, "MG"], [40000, 48999, "BA"], [49000, 49999, "SE"], [50000, 56999, "PE"], [57000, 57999, "AL"], [58000, 58999, "PB"], [59000, 59999, "RN"], [60000, 63999, "CE"], [64000, 64999, "PI"], [65000, 65999, "MA"], [66000, 68899, "PA"], [68900, 68999, "AP"], [69000, 69299, "AM"], [69300, 69399, "RR"], [69400, 69899, "AM"], [69900, 69999, "AC"], [70000, 72799, "DF"], [72800, 72999, "GO"], [73000, 73699, "DF"], [73700, 76799, "GO"], [76800, 76999, "RO"], [77000, 77999, "TO"], [78000, 78899, "MT"], [79000, 79999, "MS"], [80000, 87999, "PR"], [88000, 89999, "SC"], [90000, 99999, "RS"]];
  const f = faixas.find(([a, b]) => n >= a && n <= b); return f ? f[2] : "";
}

// ---------- sessão (mesma regra do db-gateway) ----------
function sessoesVivas(u: any): any[] { const agora = Date.now(); return (Array.isArray(u.sessoes) ? u.sessoes : []).filter((s: any) => s && s.token && (!s.exp || Number(s.exp) > agora)); }
function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_")) return false;
  if (u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return sessoesVivas(u).some((s: any) => s.token === senha);
}
function moduloAtivo(user: any): boolean {
  const perm = user.permissoes;
  if (perm && perm.reforma && typeof perm.reforma.ativo === "boolean") return perm.reforma.ativo;
  if (user.nivel === "diretoria" || user.nivel === "gerente") return true;
  if (user.nivel === "oficina") return false;
  return true;
}
// db-gateway v51: a sessão pode ter uma loja extra autorizada pela gerência (users[].sessoes[].lojaExtra)
function lojasDaSessao(u: any, token: string): string[] {
  const base: string[] = Array.isArray(u?.lojas) ? u.lojas.map(String) : [];
  const s = (Array.isArray(u?.sessoes) ? u.sessoes : []).find((x: any) => x && x.token === token);
  const e = s && s.lojaExtra;
  return e && e.id && Number(e.ate) > Date.now() && !base.includes(String(e.id)) ? [...base, String(e.id)] : base;
}
function usuarioPublico(u: any) { return { id: u.id, nome: u.nome, nivel: u.nivel, lojas: Array.isArray(u.lojas) ? u.lojas : [] }; }
function gestaoTotal(u: any) { return u.nivel === "diretoria" || u.nivel === "gerente"; }

async function loadConfig() { const { data, error } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); if (error) throw error; return (data && data.payload) || {}; }
async function loadReformaRow(id: string) { const { data, error } = await admin.from("reforma_config").select("payload").eq("id", id).maybeSingle(); if (error) throw error; return (data && data.payload) || {}; }
function lojaDe(config: any, id: string) { return (config.lojas || []).find((l: any) => l.id === id) || null; }
function freteCfg(rcfg: any) { const f = { ...FRETE_PADRAO, ...(rcfg.frete || {}) }; f.tabela = { SEDEX: { ...FRETE_TABELA_PADRAO.SEDEX, ...((rcfg.frete || {}).tabela || {}).SEDEX }, PAC: { ...FRETE_TABELA_PADRAO.PAC, ...((rcfg.frete || {}).tabela || {}).PAC } }; return f; }
function servicosCfg(rcfg: any) { return Array.isArray(rcfg.servicos) && rcfg.servicos.length ? rcfg.servicos : SERVICOS_PADRAO; }

/** Lojas que aparecem para o cliente (config do módulo; padrão MC/JV/JN/RJ). */
function lojasPublicas(config: any, rcfg: any) {
  const padrao = ["loja_mc", "loja_jb", "loja_jn"];
  const ids: string[] = (Array.isArray(rcfg.lojasPublicas) && rcfg.lojasPublicas.length ? rcfg.lojasPublicas : padrao).filter((id: string) => !LOJAS_FORA.includes(id) && id !== LOJA_ENVIO);
  const extras = rcfg.lojasInfo || {};
  return ids.map((id) => {
    const l = lojaDe(config, id); if (!l) return null;
    const ex = extras[id] || {};
    const end = [l.endereco, l.numero, l.complemento].filter(Boolean).join(", ") + (l.bairro ? " — " + l.bairro : "");
    return { id, nome: ex.apelido || l.nomePublico || l.nome, razaoSocial: l.razaoSocial || l.nome || "", cnpj: l.cnpj || "", abreviacao: l.abreviacao || "", endereco: ex.endereco || end || "", horario: ex.horario || "", telefone: ex.telefone || l.telefone || "", cep: onlyDigits(ex.cep || l.cep || "") };
  }).filter(Boolean);
}
function cepDaLoja(config: any, rcfg: any, lojaId: string): string {
  const ex = (rcfg.lojasInfo || {})[lojaId] || {}; const l = lojaDe(config, lojaId) || {};
  const cep = onlyDigits(ex.cep || l.cep || "");
  if (cep.length === 8) return cep;
  const p = lojasPublicas(config, rcfg).find((x: any) => x.cep && x.cep.length === 8);
  return (p && p.cep) || onlyDigits(freteCfg(rcfg).cepOrigemPadrao || "") || "36010904";
}

// ---------- storage ----------
async function uploadDataUrl(path: string, dataUrl: string) {
  const m = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i.exec(dataUrl || "");
  if (!m) throw new Error("foto inválida (formato)");
  if (m[2].length > MAX_FOTO_BYTES * 1.4) throw new Error("foto grande demais");
  const bin = atob(m[2]); const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const { error } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: m[1].replace("jpg", "jpeg"), upsert: false });
  if (error) throw error;
  return path;
}
async function subirFotos(pedidoId: string, tipo: string, fotos: any[], por: string, max = MAX_FOTOS_ITEM) {
  const out: any[] = [];
  for (const f of (Array.isArray(fotos) ? fotos : []).slice(0, max)) {
    const dataUrl = typeof f === "string" ? f : (f && f.dataUrl);
    if (!dataUrl) continue;
    const id = uid("ft"); const ext = /^data:image\/png/i.test(dataUrl) ? "png" : "jpg";
    const path = `pedidos/${pedidoId}/${tipo}_${id}.${ext}`;
    await uploadDataUrl(path, dataUrl);
    out.push({ id, path, tipo, nome: (f && f.nome) || `${tipo}_${id}.${ext}`, criadoEm: Date.now(), por });
  }
  return out;
}
async function assinarFotos(fotos: any[], exp = SIGNED_CURTO) {
  const paths = (fotos || []).map((f: any) => f.path).filter(Boolean);
  if (!paths.length) return fotos || [];
  const { data, error } = await admin.storage.from(BUCKET).createSignedUrls(paths, exp);
  if (error) throw error;
  const mapa: Record<string, string> = {};
  (data || []).forEach((d: any) => { if (d && d.path && d.signedUrl) mapa[d.path] = d.signedUrl; });
  return (fotos || []).map((f: any) => ({ ...f, url: mapa[f.path] || null }));
}
async function assinarItens(itens: any[]) {
  const out: any[] = [];
  for (const it of itens || []) {
    const c = it.custodia || {};
    out.push({ ...it, fotos: await assinarFotos(it.fotos || []),
      custodia: { entrada: c.entrada ? { ...c.entrada, fotos: await assinarFotos(c.entrada.fotos || []) } : null, saida: c.saida ? { ...c.saida, fotos: await assinarFotos(c.saida.fotos || []) } : null } });
  }
  return out;
}

/** R-375: modelos sugeridos pela loja, com as fotos assinadas. */
async function assinarSugestoes(sugs: any[]) {
  const out: any[] = [];
  for (const s of Array.isArray(sugs) ? sugs : []) out.push({ ...s, fotos: await assinarFotos(s.fotos || []) });
  return out;
}

/** R-376: conversa do card como a cliente vê (só o 1º nome de quem respondeu pela loja). */
function conversaPublica(p: any) {
  return (Array.isArray(p.conversa) ? p.conversa : []).map((m: any) => ({ id: m.id, de: m.de === "loja" ? "loja" : "cliente", nome: m.de === "loja" ? String(m.por || "").trim().split(/\s+/)[0] : "", texto: m.texto || "", em: m.em }));
}
function podeEscolherModelo(p: any) {
  if (!p || p.cobranca || ![STATUS.NOVO, STATUS.ORCADO, STATUS.RECUSADO, STATUS.APROVADO].includes(p.status)) return false;
  if (p.status === STATUS.APROVADO && !soModelo(p)) return false;   // já aprovou peça: segue o fluxo de sempre
  return (p.sugestoes || []).some((s: any) => s.enviadaEm && (validadeSugestao(s) || "") >= hojeBR());
}
function novaMensagem(p: any, de: "cliente" | "loja", por: string, textoIn: unknown) {
  const texto = String(textoIn || "").replace(/\r/g, "").trim().slice(0, MAX_MSG_CHARS);
  if (!texto) return null;
  p.conversa = Array.isArray(p.conversa) ? p.conversa : [];
  const m = { id: uid("msg"), de, por, texto, em: Date.now() };
  p.conversa.push(m);
  if (de === "cliente") p.msgNaoLidaLoja = true; else { p.msgNaoLidaLoja = false; p.lidoLojaEm = m.em; }
  return m;
}

// ---------- R-378: cobrança Pix/cartão do modelo escolhido (a cobrança é feita pelo online-checkout) ----------
const FATOR_CARTAO_ONLINE = 1.2;                    // igual ao FATOR_CARTAO do online-checkout (cartão +20%)
const LOJAS_SEM_RETIRADA = ["loja_ec", "loja_rj"];  // igual ao retiradaOk do online-checkout
const DESCONTO_LIVRE = 0.10;                        // R-378: até 10% abaixo da etiqueta a vendedora libera; acima, senha da gerência/diretoria
const PAGOS_ONLINE = ["pago", "conferido", "separado", "enviado", "entregue"];
async function chamarCheckout(op: string, corpo: any): Promise<any> {
  const { data } = await admin.from("site_segredos").select("valor").eq("chave", "online_cron_token").maybeSingle();
  const tk = data && data.valor; if (!tk) return { error: "Pagamento on line ainda não configurado." };
  try {
    const r = await fetch(SUPABASE_URL + "/functions/v1/online-checkout", { method: "POST", headers: { "Content-Type": "application/json", "x-cron-token": tk, Authorization: "Bearer " + SERVICE_ROLE_KEY, apikey: SERVICE_ROLE_KEY }, body: JSON.stringify({ op, ...corpo }), signal: AbortSignal.timeout(45000) });
    return await r.json().catch(() => ({ error: "Sem resposta do pagamento. Tente de novo." }));
  } catch (_e) { return { error: "Pagamento indisponível agora. Tente de novo em instantes." }; }
}
/** R-372/R-378: autorização da gerência gravada pelo autorizar-gestor (15 min, uso único) — mesma conferência do db-gateway. */
async function consumirAutorizacao(user: any, acao: string, registroId: string): Promise<any> {
  const quem = String(user.id || user.nome); const desde = new Date(Date.now() - 15 * 60000).toISOString();
  const { data: auts } = await admin.from("auditoria_log").select("id,detalhe").eq("acao", "autorizacao_gerencial").eq("usuario_id", quem).eq("registro_id", registroId).gte("em", desde).order("id", { ascending: false }).limit(10);
  const candidatas = (auts || []).filter((a: any) => a && a.detalhe && a.detalhe.acao === acao); if (!candidatas.length) return null;
  const { data: usadas } = await admin.from("auditoria_log").select("detalhe").eq("acao", "autorizacao_usada").eq("registro_id", registroId).gte("em", desde).limit(50);
  const jaUsadas = new Set((usadas || []).map((u: any) => String(u && u.detalhe && u.detalhe.autorizacaoId)));
  const livre = candidatas.find((a: any) => !jaUsadas.has(String(a.id))); if (!livre) return null;
  await admin.from("auditoria_log").insert({ usuario_id: quem, usuario_nome: user.nome || null, nivel: user.nivel || null, acao: "autorizacao_usada", modulo: "Autorização", registro_id: registroId, resumo: "Autorização da gerência usada: " + acao, detalhe: { autorizacaoId: livre.id, acao } });
  return livre;
}
/** R-378: confere no online-checkout se a reserva do pagamento foi paga ou venceu. Devolve true se mudou o pedido. */
async function sincronizarCobranca(p: any): Promise<boolean> {
  const c = p && p.cobranca; if (!c || !c.reserva || c.pagoEm) return false;
  const toks = (c.reserva.pedidos || []).map((x: any) => x.token).filter(Boolean); if (!toks.length) return false;
  const { data } = await admin.from("site_pedidos").select("token,numero,status,pagamento,total").in("token", toks);
  const rows: any[] = data || [];
  if (rows.length === toks.length && rows.every((r) => PAGOS_ONLINE.includes(r.status))) {
    c.pagos = rows.map((r) => { const pg = r.pagamento || {}; return { numero: r.numero, codigoVia: pg.codigoVia || "", metodo: pg.metodo || "", parcelas: pg.parcelas || 1, valor: Number(pg.totalCobrado) || Number(r.total) || 0, em: pg.pagoEm || new Date().toISOString() }; });
    c.pagoEm = Date.now();
    evento(p, "pago", "YAPAY", `Pago — venda ${c.pagos.map((x: any) => x.codigoVia || "#" + x.numero).join(", ")} · ${c.pagos.map((x: any) => x.metodo === "cartao" ? "cartão " + x.parcelas + "x" : "Pix").join(", ")} · ${fmtMoney(c.pagos.reduce((a: number, x: any) => a + x.valor, 0))}`);
    return true;
  }
  if (rows.length && !rows.some((r) => PAGOS_ONLINE.includes(r.status)) && rows.some((r) => ["expirado", "cancelado"].includes(r.status))) {
    c.reservasAnteriores = [...(c.reservasAnteriores || []), { ...c.reserva, fim: rows.map((r) => r.status).join(",") }].slice(-10); c.reserva = null;
    evento(p, "reserva_vencida", "SISTEMA", "O prazo para pagar acabou; a peça voltou ao estoque. A cliente pode pagar de novo pelo link.");
    return true;
  }
  return false;
}
function cobrancaPublica(p: any, config: any) {
  const c = p && p.cobranca; if (!c) return null; const l = lojaDe(config, c.lojaId) || {};
  return { itens: (c.itens || []).map((i: any) => ({ titulo: i.titulo, valor: i.valor })), total: c.total, totalCartao: round2(c.total * FATOR_CARTAO_ONLINE), lojaNome: l.nomePublico || l.nome || "",
    retiradaOk: !LOJAS_SEM_RETIRADA.includes(c.lojaId), parcelasMax: c.parcelasMax || 1,
    reserva: c.reserva ? { tokens: (c.reserva.pedidos || []).map((x: any) => x.token), expiraEm: c.reserva.expiraEm, total: c.reserva.total, totalCartao: c.reserva.totalCartao, retirada: !!c.reserva.retirada, metodo: c.reserva.metodo } : null,
    pagoEm: c.pagoEm || null, pagos: (c.pagos || []).map((x: any) => ({ metodo: x.metodo, parcelas: x.parcelas, valor: x.valor, em: x.em })) };
}

// ---------- modelo ----------
async function getPedido(id: string) { const { data, error } = await admin.from("reforma_pedidos").select("*").eq("id", id).maybeSingle(); if (error) throw error; if (data) normalizar(data.payload); return data; }
async function getPedidoPorToken(token: string) { const { data, error } = await admin.from("reforma_pedidos").select("*").eq("token", token).maybeSingle(); if (error) throw error; if (data) normalizar(data.payload); return data; }
async function salvarPedido(row: any, payload: any) {
  const { error } = await admin.from("reforma_pedidos").update({ payload, status: payload.status, loja_id: payload.lojaId || null, updated_at: new Date().toISOString() }).eq("id", row.id);
  if (error) throw error;
}
function evento(p: any, tipo: string, por: string, detalhe?: string) { p.historico = Array.isArray(p.historico) ? p.historico : []; p.historico.push({ em: Date.now(), tipo, por, detalhe: detalhe || "" }); }
function orcamentoExpirado(p: any) { return p.status === STATUS.ORCADO && p.orcamento && p.orcamento.validadeAte && p.orcamento.validadeAte < hojeBR(); }
/** Converte pedido da v1 (um item só) para o modelo de itens. Roda em memória; persiste na próxima gravação. */
function normalizar(p: any) {
  if (!p || Array.isArray(p.itens)) return p;
  const c = p.custodia || {};
  p.itens = [{
    id: "it_legado", descricao: p.descricao || "", servico: p.servico || "outro", servicoNome: p.servicoNome || "", pesoInformado: p.pesoInformado || null,
    fotos: p.fotos || [], obsCliente: "",
    orcamento: p.orcamento ? { valor: p.orcamento.valor, obsPublica: p.orcamento.observacoesCliente || "", obsInterna: p.orcamento.observacoesInternas || "", inviavel: false } : null,
    aprovado: p.aceite ? true : (p.recusa ? false : null),
    custodia: { entrada: c.entrada ? { peso: c.entrada.peso, teor: c.entrada.teor, teorObs: c.entrada.teorObs, lacre: c.entrada.lacre, fotos: c.entrada.fotos || [] } : null,
      saida: c.saida ? { peso: c.saida.peso, lacre: c.saida.lacre, fotos: c.saida.fotos || [] } : null },
  }];
  p.entrega = p.entrega || { modo: "loja", lojaId: p.lojaId };
  p.devolucao = p.devolucao || { modo: "retirar", lojaId: p.lojaId };
  if (p.orcamento && !p.orcamento.frete) p.orcamento.frete = { ida: null, volta: null, gratis: false, reembolsarIda: false, gratisAcima: null };
  p.versao = 2;
  return p;
}
function itensAprovados(p: any) { return (p.itens || []).filter((it: any) => it.aprovado === true); }
function subtotalItens(itens: any[]) { return round2(itens.reduce((s: number, it: any) => s + (Number(it.orcamento?.valor) || 0), 0)); }
/** Totais do orçamento para um conjunto de itens (usado no aceite, na O.S. e na página do cliente). */
function calcularTotais(p: any, itens: any[]) {
  const o = p.orcamento || {}; const fr = o.frete || {};
  const subtotal = subtotalItens(itens);
  const voltaCorreios = p.devolucao?.modo === "correios" && fr.volta && Number(fr.volta.valor) > 0;
  const gratisRegra = fr.gratisAcima != null && Number(fr.gratisAcima) > 0 && subtotal >= Number(fr.gratisAcima);
  const gratis = !!fr.gratis || gratisRegra;
  const freteVolta = voltaCorreios ? Number(fr.volta.valor) : 0;
  const freteCobrado = voltaCorreios && !gratis ? freteVolta : 0;
  const reembolso = fr.reembolsarIda && p.entrega?.modo === "correios" && fr.ida && Number(fr.ida.valor) > 0 ? Number(fr.ida.valor) : 0;
  const absorvido = round2((voltaCorreios && gratis ? freteVolta : 0) + reembolso);
  return { subtotal, freteVolta: round2(freteVolta), freteCobrado: round2(freteCobrado), gratis, gratisRegra, reembolso: round2(reembolso), absorvido, total: round2(subtotal + freteCobrado - reembolso) };
}

/** Visão pública — nunca observação interna. */
async function visaoCliente(row: any, config: any, rcfg: any) {
  const p = row.payload || {};
  const pubs = lojasPublicas(config, rcfg);
  const lojaPub = (id: string) => pubs.find((l: any) => l.id === id) || (() => { const l = lojaDe(config, id); return l ? { id: l.id, nome: l.nome, endereco: "", horario: "", telefone: "" } : null; })();
  const itens = (await assinarItens(p.itens || [])).map((it: any) => ({
    id: it.id, descricao: it.descricao, servicoNome: it.servicoNome || it.servico, obsCliente: it.obsCliente || "", pesoInformado: it.pesoInformado || null, metal: it.metal || "", medida: it.medida || "",
    fotos: (it.fotos || []).map((f: any) => ({ id: f.id, url: f.url })),
    orcamento: it.orcamento ? { valor: it.orcamento.valor, obsPublica: it.orcamento.obsPublica || "", inviavel: !!it.orcamento.inviavel } : null,
    aprovado: it.aprovado,
    custodia: it.custodia?.entrada ? { entrada: { peso: it.custodia.entrada.peso, teor: it.custodia.entrada.teor, lacre: it.custodia.entrada.lacre, fotos: (it.custodia.entrada.fotos || []).map((f: any) => ({ id: f.id, url: f.url })) },
      saida: it.custodia.saida ? { peso: it.custodia.saida.peso, lacre: it.custodia.saida.lacre || "", fotos: (it.custodia.saida.fotos || []).map((f: any) => ({ id: f.id, url: f.url })) } : null } : null,
  }));
  const status = orcamentoExpirado(p) ? "expirado" : p.status;
  const o = p.orcamento; const c = p.custodia || {};
  return {
    codigo: codigoDe(row.numero, p), status, criadoEm: p.criadoEm, tipo: ehFab(p) ? "fabricacao" : "servico",
    atendente: p.responsavel?.nome ? String(p.responsavel.nome).trim().split(/\s+/)[0] : "",
    envioCliente: p.envioCliente && (p.envioCliente.reverso || p.envioCliente.rastreio) ? { reverso: p.envioCliente.reverso || "", rastreio: p.envioCliente.rastreio || "" } : null,
    cliente: { nome: p.cliente?.nome || "", telefone: p.cliente?.telefone || "" },
    entrega: { modo: p.entrega?.modo || "loja", loja: p.entrega?.modo === "loja" ? lojaPub(p.entrega.lojaId) : null, destino: p.entrega?.modo === "correios" ? lojaPub(p.lojaId) : null },
    devolucao: { modo: p.devolucao?.modo || "retirar", loja: p.devolucao?.modo === "retirar" ? lojaPub(p.devolucao.lojaId) : null, cep: p.endereco?.cep || "" },
    itens,
    sugestoes: (await assinarSugestoes((p.sugestoes || []).filter((s: any) => s && s.enviadaEm))).map((s: any) => ({
      id: s.id, itemId: s.itemId || "", titulo: s.titulo || "", descricao: s.descricao || "", valor: Number(s.valor) || 0, enviadaEm: s.enviadaEm,
      validadeAte: validadeSugestao(s), escolhida: s.escolhida === true,
      fotos: (s.fotos || []).filter((f: any) => f.url).map((f: any) => ({ id: f.id, url: f.url })) })),
    conversa: conversaPublica(p),
    escolha: p.escolha ? { em: p.escolha.em, sugestoes: p.escolha.sugestoes || [], total: p.escolha.total } : null,
    podeEscolher: podeEscolherModelo(p),
    cobranca: cobrancaPublica(p, config),   // R-378
    orcamento: o ? { prazoDias: o.prazoDias, validadeAte: o.validadeAte, cotacaoOuroG: o.cotacaoOuroG || null, obsGeral: o.obsGeral || "", em: o.em,
      frete: { ida: o.frete?.ida || null, volta: o.frete?.volta || null, gratis: !!o.frete?.gratis, gratisAcima: o.frete?.gratisAcima ?? null, reembolsarIda: !!o.frete?.reembolsarIda } } : null,
    totais: o ? calcularTotais(p, p.status === STATUS.ORCADO ? (p.itens || []).filter((it: any) => it.orcamento && !it.orcamento.inviavel) : itensAprovados(p)) : null,
    aceite: p.aceite ? { em: p.aceite.em, modo: p.aceite.modo, totais: p.aceite.totais || null } : null,
    custodia: c.entrada ? { em: c.entrada.em, lojaId: c.entrada.lojaId, saidaEm: c.saida?.em || null, entrega: c.entrega ? { em: c.entrega.em, recebidoPor: c.entrega.recebidoPor || "" } : null } : null,
    postagem: p.postagem ? { rastreio: p.postagem.rastreio, em: p.postagem.em, servico: p.postagem.servico || "" } : null,
    os: p.os ? { codigoVia: p.os.codigoVia, dataPrevista: p.os.data } : null,
    historico: (p.historico || []).filter((h: any) => !["anotacao", "whatsapp"].includes(h.tipo)).map((h: any) => ({ em: h.em, tipo: h.tipo })),
  };
}

function validarNovo(params: any, config: any, rcfg: any) {
  const nome = maiusc(params.nome); const tel = onlyDigits(params.telefone);
  if (nome.length < 3) throw new Error("Informe o nome.");
  if (tel.length !== 10 && tel.length !== 11) throw new Error("Telefone inválido (use DDD + número).");
  const fab = params.tipo === "fabricacao";   // v6
  const atende = (id: string) => !!lojaDe(config, id) && !LOJAS_FORA.includes(id) && id !== LOJA_ENVIO;
  const entrega: any = fab ? { modo: "nenhuma" } : (params.entrega && params.entrega.modo === "correios" ? { modo: "correios" } : { modo: "loja", lojaId: String(params.entrega?.lojaId || params.lojaId || "") });
  const devolucao: any = params.devolucao && params.devolucao.modo === "correios" ? { modo: "correios" } : { modo: "retirar", lojaId: String(params.devolucao?.lojaId || entrega.lojaId || params.lojaId || "") };
  if (entrega.modo === "loja" && !atende(entrega.lojaId)) throw new Error("Escolha a loja onde vai entregar a peça.");
  if (devolucao.modo === "retirar" && !atende(devolucao.lojaId)) throw new Error("Escolha a loja onde vai retirar.");
  // v6 (Felipe, 06/12): a loja escolhida assume; sem loja (tudo pelos Correios) o pedido é do Ecommerce.
  const lojaId = entrega.modo === "loja" ? entrega.lojaId : (devolucao.modo === "retirar" ? devolucao.lojaId : LOJA_ENVIO);
  if (!lojaDe(config, lojaId)) throw new Error("Loja inválida.");
  const usaCorreios = entrega.modo === "correios" || devolucao.modo === "correios";
  const end = params.endereco || {};
  const endereco = { cep: onlyDigits(end.cep), logradouro: maiusc(end.logradouro).slice(0, 120), numero: maiusc(end.numero).slice(0, 20), complemento: maiusc(end.complemento).slice(0, 60), bairro: maiusc(end.bairro).slice(0, 60), cidade: maiusc(end.cidade).slice(0, 60), uf: maiusc(end.uf).slice(0, 2) };
  if (usaCorreios && endereco.cep.length !== 8) throw new Error("Informe o CEP para calcular o frete.");
  if (devolucao.modo === "correios" && (!endereco.logradouro || !endereco.numero || !endereco.cidade || !endereco.uf)) throw new Error("Complete o endereço para receber pelos Correios.");
  const servicos = servicosCfg(rcfg);
  const itensIn = Array.isArray(params.itens) ? params.itens.slice(0, MAX_ITENS) : [];
  if (!itensIn.length) throw new Error("Adicione pelo menos uma peça.");
  const itens = itensIn.map((it: any, i: number) => {
    const desc = String(it.descricao || "").trim().slice(0, 1500);
    if (desc.length < 5) throw new Error(fab ? `Descreva a joia ${i + 1} que você quer fazer.` : `Descreva a peça ${i + 1}.`);
    if (fab) {   // v6: fabricação — foto de referência é opcional; não há peça para receber
      const vs = num(it.valorSugerido);
      return { id: uid("it"), descricao: desc, servico: "fabricacao", servicoNome: "Fabricação", metal: String(it.metal || "").trim().slice(0, 40), medida: String(it.medida || "").trim().slice(0, 40), pesoInformado: null,
        obsCliente: String(it.obs || "").trim().slice(0, 500), valorSugerido: vs > 0 ? round2(vs) : null, estimativa: it.estimativa && typeof it.estimativa === "object" ? JSON.parse(JSON.stringify(it.estimativa).slice(0, 4000)) : null,
        fotosIn: Array.isArray(it.fotos) ? it.fotos : [], fotos: [], orcamento: null, aprovado: null, custodia: { entrada: null, saida: null } };
    }
    const sv = servicos.find((s: any) => s.id === it.servico) || { id: "outro", nome: "Outro" };
    const peso = it.peso != null && it.peso !== "" ? num(it.peso) : NaN;
    if (!Array.isArray(it.fotos) || !it.fotos.length) throw new Error(`Envie pelo menos uma foto da peça ${i + 1}.`);
    return { id: uid("it"), descricao: desc, servico: sv.id, servicoNome: sv.nome, pesoInformado: peso > 0 ? peso : null, obsCliente: String(it.obs || "").trim().slice(0, 500), fotosIn: it.fotos, fotos: [], orcamento: null, aprovado: null, custodia: { entrada: null, saida: null } };
  });
  return { nome, tel, entrega, devolucao, lojaId, endereco: usaCorreios ? endereco : null, itens, tipo: fab ? "fabricacao" : "servico" };
}

async function criarPedido(params: any, config: any, rcfg: any, origem: "cliente" | "balcao", por: string, ip: string) {
  const v = validarNovo(params, config, rcfg);
  const id = uid("ref_"); const token = gerarToken();
  const payload: any = {
    id, token, origem, versao: 2, tipo: v.tipo, status: STATUS.NOVO, criadoEm: Date.now(),
    cliente: { nome: v.nome, telefone: fmtTel(v.tel), email: String(params.email || "").trim().slice(0, 120) },
    lojaId: v.lojaId, entrega: v.entrega, devolucao: v.devolucao, endereco: v.endereco,
    itens: v.itens.map((it: any) => { const { fotosIn, ...rest } = it; if (origem === "cliente") { delete rest.valorSugerido; delete rest.estimativa; } return rest; }),
    envio: origem === "cliente" ? { em: Date.now(), ip, ua: String(params.ua || "").slice(0, 200) } : null,   // v7: sem aceite de LGPD (Felipe, 06/12); o IP fica só para o limite de pedidos por aparelho
    historico: [],
  };
  evento(payload, "criado", por, `${v.tipo === "fabricacao" ? "Fabricação" : "Serviço"}: ${origem === "cliente" ? "pedido enviado pelo cliente" : "pedido lançado pelo app"} (${v.itens.length} peça(s))`);
  const { data, error } = await admin.from("reforma_pedidos").insert({ id, token, status: STATUS.NOVO, loja_id: v.lojaId, telefone_digits: v.tel, payload }).select("numero").single();
  if (error) throw error;
  try {
    for (let i = 0; i < v.itens.length; i++) payload.itens[i].fotos = await subirFotos(id, "cliente_" + (i + 1), v.itens[i].fotosIn, por);
  } catch (e) { console.error("upload fotos", e); payload.fotosErro = String(e); }
  payload.numero = data.numero; payload.codigo = codigoDe(data.numero, payload);
  await salvarPedido({ id }, payload);
  return { id, token, numero: data.numero, codigo: payload.codigo };
}

// ---------- frete ----------
let __correiosToken: { token: string; exp: number } | null = null;
async function correiosToken(seg: any) {
  if (__correiosToken && __correiosToken.exp > Date.now() + 60000) return __correiosToken.token;
  if (!seg.correiosUsuario || !seg.correiosCodigoAcesso || !seg.correiosCartao) throw new Error("Credenciais dos Correios não configuradas.");
  const res = await fetch(`${CORREIOS_API}/token/v1/autentica/cartaopostagem`, { method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Basic " + btoa(`${seg.correiosUsuario}:${seg.correiosCodigoAcesso}`) }, body: JSON.stringify({ numero: String(seg.correiosCartao) }) });
  const r = await res.json().catch(() => null);
  if (!res.ok || !r || !r.token) throw new Error("Correios (token) " + res.status + ": " + JSON.stringify(r).slice(0, 300));
  __correiosToken = { token: r.token, exp: r.expiraEm ? new Date(r.expiraEm).getTime() : Date.now() + 20 * 3600 * 1000 };
  return r.token;
}
async function correiosCalcular(seg: any, fc: any, servico: string, cepOrigem: string, cepDestino: string, pesoG: number, valorDeclarado: number | null) {
  const token = await correiosToken(seg);
  const cod = servico === "PAC" ? String(fc.codPac || "03298") : String(fc.codSedex || "03220");
  const q = new URLSearchParams({ cepOrigem, cepDestino, psObjeto: String(Math.max(1, Math.round(pesoG))), tpObjeto: "2", comprimento: String(fc.comprimento || 16), largura: String(fc.largura || 11), altura: String(fc.altura || 5), diametro: "0" });
  if (fc.valorDeclarado && valorDeclarado && valorDeclarado > 0) { q.set("vlDeclarado", valorDeclarado.toFixed(2)); q.set("servicosAdicionais", servico === "PAC" ? "064" : "019"); }
  const h = { "Authorization": "Bearer " + token, "Accept": "application/json" };
  const rp = await fetch(`${CORREIOS_API}/preco/v1/nacional/${cod}?${q.toString()}`, { headers: h });
  const jp = await rp.json().catch(() => null);
  if (!rp.ok) throw new Error("Correios (preço) " + rp.status + ": " + JSON.stringify(jp).slice(0, 300));
  const valor = num(jp && (jp.pcFinal ?? jp.pcBase ?? "")); if (!(valor > 0)) throw new Error("Correios: preço não retornado: " + JSON.stringify(jp).slice(0, 200));
  let prazo: number | null = null;
  try { const rz = await fetch(`${CORREIOS_API}/prazo/v1/nacional/${cod}?cepOrigem=${cepOrigem}&cepDestino=${cepDestino}`, { headers: h }); const jz = await rz.json().catch(() => null); if (rz.ok && jz && jz.prazoEntrega != null) prazo = Number(jz.prazoEntrega); } catch (e) { console.error("prazo", e); }
  return { servico, valor: round2(valor), prazo, origem: "correios" };
}
function tabelaCalcular(fc: any, servico: string, cepOrigem: string, cepDestino: string) {
  const ufO = ufDoCep(cepOrigem), ufD = ufDoCep(cepDestino);
  const faixa = ufO && ufO === ufD ? "mesmaUf" : (["SP", "RJ", "ES", "MG"].includes(ufD) ? "sudeste" : "brasil");
  const t = (fc.tabela[servico === "PAC" ? "PAC" : "SEDEX"] || {})[faixa] || { valor: 0, prazo: null };
  return { servico: servico === "PAC" ? "PAC" : "SEDEX", valor: round2(Number(t.valor) || 0), prazo: t.prazo != null ? Number(t.prazo) : null, origem: "tabela", faixa, uf: ufD };
}
/** Calcula uma perna do frete. Se a API dos Correios falhar, cai na tabela e avisa. */
async function calcularPerna(config: any, rcfg: any, servico: string, cepOrigem: string, cepDestino: string, pesoG: number, valorDeclarado: number | null) {
  const fc = freteCfg(rcfg);
  if (onlyDigits(cepDestino).length !== 8 || onlyDigits(cepOrigem).length !== 8) throw new Error("CEP inválido para cálculo de frete.");
  if (fc.provider === "correios") {
    try { const seg = await loadReformaRow("segredos"); return await correiosCalcular(seg, fc, servico, onlyDigits(cepOrigem), onlyDigits(cepDestino), pesoG, valorDeclarado); }
    catch (e) { const t = tabelaCalcular(fc, servico, cepOrigem, cepDestino); return { ...t, aviso: "API dos Correios falhou, usado valor da tabela: " + String((e as any)?.message || e).slice(0, 200) }; }
  }
  return tabelaCalcular(fc, servico, cepOrigem, cepDestino);
}
function pesoPacoteG(rcfg: any, itens: any[]) {
  const fc = freteCfg(rcfg);
  const soma = (itens || []).reduce((s: number, it: any) => s + (Number(it.pesoInformado) || 0), 0);
  return Math.max(Number(fc.pesoMinimoG) || 300, Math.round(soma + (Number(fc.pesoEmbalagemG) || 150)));
}
/** Frete de ida (cliente → loja) e volta (loja → cliente) do pedido, conforme o que o cliente escolheu. */
async function calcularFretePedido(config: any, rcfg: any, p: any, servicoIda: string, servicoVolta: string, valorDeclarado: number | null) {
  const cepCliente = onlyDigits(p.endereco?.cep || "");
  const cepLoja = cepDaLoja(config, rcfg, p.lojaId);
  const peso = pesoPacoteG(rcfg, p.itens);
  const out: any = { ida: null, volta: null, cepCliente, cepLoja, pesoG: peso };
  if (p.entrega?.modo === "correios") out.ida = await calcularPerna(config, rcfg, servicoIda, cepCliente, cepLoja, peso, valorDeclarado);
  if (p.devolucao?.modo === "correios") out.volta = await calcularPerna(config, rcfg, servicoVolta, cepLoja, cepCliente, peso, valorDeclarado);
  return out;
}

// ---------- WhatsApp (Evolution — mesmos segredos do Atendimento) ----------
async function segredosAtendimento(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const k of ["EVOLUTION_URL"]) { const v = Deno.env.get(k); if (v) out[k] = v; }
  const { data } = await admin.from("atendimento_segredos").select("chave, valor");
  for (const r of data || []) if (!out[r.chave]) out[r.chave] = r.valor;
  if (out.EVOLUTION_URL) out.EVOLUTION_URL = out.EVOLUTION_URL.replace(/\/+$/, "");
  return out;
}
async function evolution(caminho: string, body: any, metodo = "POST") {
  const s = await segredosAtendimento();
  if (!s.EVOLUTION_URL || !s.EVOLUTION_API_KEY) throw new Error("EVOLUTION_URL / EVOLUTION_API_KEY não configurados (módulo Atendimento).");
  const res = await fetch(`${s.EVOLUTION_URL}${caminho}`, { method: metodo, headers: { "Content-Type": "application/json", "apikey": s.EVOLUTION_API_KEY }, body: metodo === "GET" ? undefined : JSON.stringify(body) });
  const r = await res.json().catch(() => null);
  if (!res.ok) throw new Error("Evolution " + res.status + ": " + JSON.stringify(r).slice(0, 300));
  return r;
}
function instanciaPadrao(config: any, rcfg: any) {
  return (rcfg.whatsappInstancia || "").trim() || Object.keys(config.atendimentoInstancias || {}).find((k) => !k.startsWith("ig_")) || "reformajoias";
}
/* R-394: aviso de orçamento novo (feito pelo cliente no link) no grupo da EQUIPE, pelo chip reserva. Nasce desligado; só aceita JID de grupo (@g.us),
 * nunca vai a cliente e não leva telefone nem sobrenome. Falha no aviso não atrapalha o pedido. */
function cfgAvisoGrupo(rcfg: any) {
  const a = (rcfg && rcfg.avisoGrupo) || {};
  return { ligado: a.ligado === true, jid: String(a.jid || "").trim(), instancia: String(a.instancia || "").trim() || "vilaca" };
}
function textoAvisoGrupo(config: any, v: any, r: any) {
  const loja = v.lojaId === LOJA_ENVIO ? "Ecommerce (Correios)" : String((lojaDe(config, v.lojaId) || {}).nome || "");
  const primeiro = String(v.nome || "").trim().split(/\s+/)[0].replace(/[^\p{L}'-]/gu, "").slice(0, 20);
  return `*Novo orçamento ${r.codigo}*\n${v.tipo === "fabricacao" ? "Fabricação" : "Serviço"} · ${loja}${primeiro ? `\nCliente: ${primeiro}` : ""}\n\nAbrir no app:\nhttps://vilaca.app/gestao?orc=${encodeURIComponent(r.id)}`;
}
async function avisarGrupo(config: any, rcfg: any, params: any, r: any) {
  try {
    const a = cfgAvisoGrupo(rcfg);
    if (!a.ligado || !/^[0-9-]+@g\.us$/.test(a.jid)) return;
    const v = validarNovo(params, config, rcfg);
    await Promise.race([
      evolution(`/message/sendText/${encodeURIComponent(a.instancia)}`, { number: a.jid, text: textoAvisoGrupo(config, v, r) }),
      new Promise((_ok, ruim) => setTimeout(() => ruim(new Error("tempo esgotado")), 8000)),
    ]);
  } catch (e) { console.error("aviso no grupo", String(e)); }
}

/** Envia texto pelo WhatsApp e registra na conversa do módulo Atendimento (cria a conversa se não existir). */
async function enviarWhatsApp(config: any, rcfg: any, user: any, telefone: string, texto: string) {
  const d = onlyDigits(telefone); if (d.length < 10) throw new Error("Telefone inválido.");
  const numero = d.startsWith("55") && d.length >= 12 ? d : "55" + d;
  const instancia = instanciaPadrao(config, rcfg);
  const r = await evolution(`/message/sendText/${encodeURIComponent(instancia)}`, { number: numero, text: texto });
  const externoId = r && r.key && r.key.id ? r.key.id : null;
  try {
    const meuId = user.funcionarioId || user.id; const meuNome = user.nome; const agora = new Date().toISOString();
    let { data: conv } = await admin.from("atendimento_conversas").select("id,atendente_id,status").eq("instancia", instancia).eq("contato_id", numero).maybeSingle();
    if (!conv) {
      const { data: nova } = await admin.from("atendimento_conversas").insert({ canal: "whatsapp", instancia, contato_id: numero, contato_nome: null, atendente_id: meuId, atendente_nome: meuNome, status: "em_atendimento" }).select("id,atendente_id,status").single();
      conv = nova;
    }
    if (conv) {
      await admin.from("atendimento_mensagens").upsert({ conversa_id: conv.id, canal: "whatsapp", direcao: "out", tipo: "texto", texto, externo_id: externoId, autor_funcionario_id: meuId, autor_nome: meuNome, status: "enviada", enviada_em: agora }, { onConflict: "conversa_id,externo_id", ignoreDuplicates: false });
      const upd: any = { ultima_mensagem_em: agora, ultima_mensagem_texto: texto, ultima_direcao: "out", nao_lidas: 0, updated_at: agora };
      if (!conv.atendente_id) { upd.atendente_id = meuId; upd.atendente_nome = meuNome; upd.status = "em_atendimento"; }
      await admin.from("atendimento_conversas").update(upd).eq("id", conv.id);
    }
  } catch (e) { console.error("registro atendimento", e); }
  return { externoId, instancia, numero };
}

/** v6: mensagem do pedido pelo NÚMERO OFICIAL (API da Meta). Entra na marketing_fila como 'cloud_fila' e a disparo-cloud envia
 *  no modelo aprovado (nome, atendente, loja e o link do pedido) — o texto livre não vai, os detalhes ficam no link. */
async function enviarOficial(config: any, user: any, row: any, p: any, rotulo: string) {
  const d = onlyDigits(p.cliente?.telefone); const dd = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
  if (dd.length !== 11) throw new Error("O número oficial só envia para celular com DDD (11 dígitos).");
  const cap = (t: string) => String(t || "").trim().toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
  const primeiro = cap(String(p.cliente?.nome || "").split(/\s+/)[0]) || "cliente";
  const vend = cap(String(p.responsavel?.nome || user.apelido || user.nome || "").trim().split(/\s+/).slice(0, 2).join(" ")) || "nossa equipe";
  const loja = lojaDe(config, p.lojaId) || {}; const lojaNome = String(loja.nomePublico || loja.nomeFantasia || "Vilaça Joias").replace(/[.]/g, "");
  const link = `https://vilaca.app/reforma.html?t=${encodeURIComponent(p.token || row.token || "")}`;
  const texto = `Olá, ${primeiro}!\n\nAtendimento: ${vend} · ${lojaNome}.\n\nTodas as informações do seu pedido ${codigoDe(row.numero, p)} estão no link:\n${link}`;
  const linha: any = { tipo: "via", campanha: "SERVIÇO ON LINE (API oficial)", cliente_nome: String(p.cliente?.nome || "").slice(0, 160), telefone: "55" + dd, texto, loja_id: p.lojaId || null,
    criado_por: user.apelido || user.nome || "", dia_criacao: hojeBR(), status: "cloud_fila", registro_tabela: "reforma", registro_id: row.id, rotulo: String(rotulo || "").slice(0, 60), vendedora: vend, marcar: null, atualizado_em: new Date().toISOString() };
  const { data: ins, error } = await admin.from("marketing_fila").insert(linha).select("id"); if (error) throw error;
  const filaId = ins && ins[0] && ins[0].id;
  try {
    const { data: tk } = await admin.from("atendimento_segredos").select("valor").eq("chave", "MARKETING_CRON_TOKEN").maybeSingle();
    if (tk && tk.valor) await fetch(`${SUPABASE_URL}/functions/v1/disparo-cloud`, { method: "POST", headers: { "Content-Type": "application/json", "x-cron-token": tk.valor }, body: "{}", signal: AbortSignal.timeout(20000) });
  } catch (_e) { /* a rotina de 1 minuto envia */ }
  const { data: fin } = await admin.from("marketing_fila").select("status,erro").eq("id", filaId).maybeSingle();
  if (fin && fin.status === "enviado") return { ok: true, situacao: "enviado", instancia: "oficial" };
  if (fin && (fin.status === "falhou" || fin.status === "cancelado")) return { ok: false, situacao: "falhou", erro: "O envio pelo número oficial falhou: " + String(fin.erro || "erro desconhecido") };
  return { ok: true, enfileirado: true, situacao: "na fila", instancia: "oficial" };
}

// ---------- envio de estimativa com foto (v4) ----------
function b64Utf8(str: string): string { const bytes = new TextEncoder().encode(str); let bin = ""; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]); return btoa(bin); }
function b64Url(b64: string) { return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
async function gmailToken(): Promise<string> {
  const clientId = Deno.env.get("GOOGLE_OAUTH_CLIENT_ID"), clientSecret = Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET"), refreshToken = Deno.env.get("GMAIL_REFRESH_TOKEN");
  if (!clientId || !clientSecret || !refreshToken) throw new Error("Credenciais do Gmail não configuradas no Supabase.");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }) });
  const j = await r.json(); if (!j.access_token) throw new Error("Gmail: falha ao renovar acesso: " + JSON.stringify(j).slice(0, 200));
  return j.access_token;
}
/** E-mail HTML com fotos embutidas (cid:foto0, cid:foto1…). */
async function enviarEmailHtml(to: string, subject: string, html: string, texto: string, fotos: { mime: string; b64: string }[]) {
  const from = Deno.env.get("GMAIL_FROM_EMAIL") || "vilacajoias3@gmail.com";
  const bRel = "rel_" + crypto.randomUUID().replace(/-/g, ""), bAlt = "alt_" + crypto.randomUUID().replace(/-/g, "");
  const quebra = (b64: string) => b64.replace(/(.{76})/g, "$1\r\n");
  const partes = [
    `From: Vilaça Joias <${from}>`, `To: ${to}`, `Subject: =?UTF-8?B?${b64Utf8(subject)}?=`, "MIME-Version: 1.0", `Content-Type: multipart/related; boundary="${bRel}"`, "",
    `--${bRel}`, `Content-Type: multipart/alternative; boundary="${bAlt}"`, "",
    `--${bAlt}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", quebra(b64Utf8(texto)),
    `--${bAlt}`, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", quebra(b64Utf8(html)),
    `--${bAlt}--`,
  ];
  fotos.forEach((f, i) => { partes.push(`--${bRel}`, `Content-Type: ${f.mime}; name="foto${i + 1}.jpg"`, "Content-Transfer-Encoding: base64", `Content-ID: <foto${i}>`, `Content-Disposition: inline; filename="foto${i + 1}.jpg"`, "", quebra(f.b64)); });
  partes.push(`--${bRel}--`, "");
  const raw = b64Url(b64Utf8(partes.join("\r\n")));
  const token = await gmailToken();
  const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ raw }) });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.id) throw new Error("Gmail: falha ao enviar: " + JSON.stringify(j).slice(0, 200));
  return j.id;
}
/** Foto pelo WhatsApp (Evolution v2; se recusar, tenta o formato v1). */
async function enviarFotoWhatsApp(instancia: string, numero: string, f: { mime: string; b64: string }, i: number) {
  try { return await evolution(`/message/sendMedia/${encodeURIComponent(instancia)}`, { number: numero, mediatype: "image", mimetype: f.mime, caption: "", media: f.b64, fileName: `foto${i + 1}.jpg` }); }
  catch (_e) { return await evolution(`/message/sendMedia/${encodeURIComponent(instancia)}`, { number: numero, mediaMessage: { mediatype: "image", media: f.b64, caption: "", fileName: `foto${i + 1}.jpg` } }); }
}
function fotosDeDataUrls(lista: any[]) {
  return (Array.isArray(lista) ? lista : []).slice(0, 3).map((d: any) => /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i.exec(String(d || ""))).filter(Boolean)
    .filter((m: any) => m[2].length <= MAX_FOTO_BYTES * 1.4).map((m: any) => ({ mime: m[1].replace("jpg", "jpeg"), b64: m[2] }));
}

async function fotoStorageB64(path: string) {
  const { data, error } = await admin.storage.from(BUCKET).download(path); if (error || !data) return null;
  const bytes = new Uint8Array(await data.arrayBuffer()); let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { mime: data.type || "image/jpeg", b64: btoa(bin) };
}
function codigoEst(numero: number) { return "E" + String(numero).padStart(5, "0"); }
function resumoEstimativa(row: any) {
  const p = row.payload || {}; const r = p.resultado || {};
  return { id: row.id, codigo: codigoEst(row.numero), criadoEm: p.criadoEm, por: p.por || "", lojaId: row.loja_id, cliente: p.cliente ? { nome: p.cliente.nome, telefone: p.cliente.telefone } : null,
    modeloNome: p.modeloNome || p.modelo || "", tipo: p.tipo || "", metal: p.metal?.nome || r.metal || "", min: r.min, max: r.max, central: r.central, valorOrc: p.valorOrc || null,
    envios: (p.envios || []).map((e: any) => e.canal), nFotos: (p.fotos || []).length, pesoReal: p.pesoReal?.valor ?? null };
}

/* R-420 (01/01/2027, Felipe): o Serviço On Line usa as MESMAS vagas da agenda normal (painel-ordens `checkSlot`): tipos de Produto › Tipos de ordem,
 * vagas do grupo, todas as vias que ainda ocupam a Fábrica, serviços que vão junto com uma fabricação (`vagasTipo`), sem domingo nem feriado. */
const OCUPA_VAGA = ["aguardando", "enviado_fabrica", "em_producao", "pendencia"];
function tiposOrdem(config: any): any[] { const t = Array.isArray(config.tiposServico) && config.tiposServico.length ? config.tiposServico : (config.serviceTypes || []); return t.filter((x: any) => !x.soOnline); }
function diaFechado(iso: string, extras: string[]) {
  const dt = new Date(iso + "T12:00:00Z"); const y = dt.getUTCFullYear(); if (dt.getUTCDay() === 0) return true;
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  const pascoa = new Date(Date.UTC(y, mes - 1, dia)).toISOString().slice(0, 10);
  return ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"].map((x) => y + "-" + x).concat([addDias(pascoa, -48), addDias(pascoa, -47), addDias(pascoa, -2)], extras).includes(iso);
}
function vagasNoGrupo(o: any, ids: string[]): number {
  const v = o.vagasTipo; if (v && typeof v === "object" && Object.keys(v).length) return ids.reduce((a, id) => a + (Number(v[id]) || 0), 0);
  return ids.includes(o.serviceTypeId) ? (Number(o.vagas) || 1) : 0;
}
async function vagaNoDia(config: any, st: any, d: string, qtd: number) {
  const todos: any[] = Array.isArray(config.tiposServico) ? config.tiposServico : []; const ids = st.grupoId ? todos.filter((t) => t.grupoId === st.grupoId).map((t) => t.id) : [st.id];
  const vagas = Number(st.maxPorDia) > 0 ? Number(st.maxPorDia) : 0;
  if (diaFechado(d, Array.isArray(config.feriados) ? config.feriados : [])) return { livre: false, ocupadas: 0, vagas };
  if (!vagas) return { livre: true, ocupadas: 0, vagas };
  const { data, error } = await admin.from("ordens_servico").select("serviceTypeId:payload->>serviceTypeId, vagas:payload->>vagas, vagasTipo:payload->vagasTipo").eq("payload->>data", d).in("payload->>status", OCUPA_VAGA);
  if (error) throw error;
  const ocupadas = (data || []).reduce((a: number, o: any) => a + vagasNoGrupo(o, ids), 0);
  return { livre: ocupadas + Math.min(Math.max(1, qtd), vagas) <= vagas, ocupadas, vagas };
}
/** Primeira data com vaga na agenda da Fábrica, respeitando o prazo do tipo e o do orçamento. */
async function sugerirData(config: any, serviceTypeId: string, prazoDias: number, qtd = 1) {
  const st = tiposOrdem(config).find((s: any) => s.id === serviceTypeId);
  let d = addDias(hojeBR(), Math.max(prazoDias || 0, Number(st?.prazoMinimoDias) || 0));
  if (!st) return { data: d, motivo: "prazo" };
  for (let i = 0; i < 120; i++) {
    const v = await vagaNoDia(config, st, d, qtd);
    if (v.livre) return v.vagas ? { data: d, motivo: "vaga", ocupadas: v.ocupadas, vagas: v.vagas } : { data: d, motivo: "prazo" };
    d = addDias(d, 1);
  }
  return { data: d, motivo: "sem vaga em 120 dias" };
}
/* R-285: cancelar o pedido do Serviço On Line também cancela a via (O.S.) no PDV/caixa.
 * Mesma regra do PDV (R-045/R-047): pago vira CRÉDITO do cliente, sem saída no caixa; caixa fechado só a diretoria.
 * Casos que o PDV trata com mais decisões (ouro, cashback, fiado, devolução de item, peça já baixada) NÃO são feitos aqui:
 * devolve { erro } pedindo o cancelamento pelo PDV, e nada é cancelado. */
async function cancelarViaDoServico(p: any, user: any, motivo: string): Promise<{ erro?: string; recebido?: number; destino?: string }> {
  if (!p.os?.id) return {};
  const { data: osRow } = await admin.from("ordens_servico").select("payload").eq("id", p.os.id).maybeSingle();
  const o = osRow?.payload; if (!o) return {};
  if (o.status === "cancelado") return { recebido: 0, destino: "ja" };
  const pags: any[] = Array.isArray(o.pagamentos) ? o.pagamentos : [];
  const recebido = Math.round(pags.reduce((a, x) => a + ((x.formaId === "__fiado" || x.formaId === "__credito" || x.formaId === "__cashback") ? 0 : (Number(x.valor) || 0)), 0) * 100) / 100;
  const pdv = "Cancele esta via pelo PDV › Cancelar pedido (aqui o app não faz esse caso).";
  if ((o.trocas || []).length) return { erro: "A via " + (o.codigoVia || "") + " já teve item devolvido. " + pdv };
  if (pags.some((x) => x.formaId === "__fiado" || x.formaId === "__credito" || x.formaId === "__cashback" || Number(x.creditoOuro) > 0) || o.fiadoDebitoId || o.cashback) return { erro: "A via " + (o.codigoVia || "") + " tem fiado, crédito, ouro ou cashback. " + pdv };
  if (o.estoqueBaixadoEm && !o.estoqueEstornadoEm) return { erro: "A via " + (o.codigoVia || "") + " já baixou peças do estoque. " + pdv };
  if (recebido > 0.004 && user.nivel !== "diretoria") {
    const dias = new Set<string>(); const dia = (v: any) => { const t = typeof v === "number" ? v : Date.parse(String(v)); return isFinite(t) ? new Date(t - 3 * 3600e3).toISOString().slice(0, 10) : ""; };
    const base = /^\d{4}-\d{2}-\d{2}/.test(String(o.data || "")) ? String(o.data).slice(0, 10) : dia(o.criadoEm); if (base) dias.add(base);
    for (const x of pags) { if (Number(x.valor) > 0) { const d = /^\d{4}-\d{2}-\d{2}/.test(String(x.data || "")) ? String(x.data).slice(0, 10) : base; if (d) dias.add(d); } }
    for (const d of dias) { const { data: kv } = await admin.from("painel_ordens_kv").select("value").eq("key", "caixa_fech:" + o.lojaId + ":" + d).maybeSingle(); if (kv?.value?.fechado) return { erro: "O caixa de " + d.split("-").reverse().join("/") + " desta loja já foi fechado. Só a diretoria cancela via paga com caixa fechado." }; }
  }
  let cli: any = null;
  if (recebido > 0.004) {
    const cid = p.os.clienteId || (await garantirCliente(p));
    const { data: cr } = cid ? await admin.from("clientes_cadastro").select("id,payload").eq("id", cid).maybeSingle() : { data: null };
    if (!cr) return { erro: "Cliente não encontrado no cadastro: o valor pago vira crédito dele. Cadastre o cliente e tente de novo." };
    cli = cr;
  }
  if (cli) {
    const pl = cli.payload || {}; pl.credito = Math.round(((Number(pl.credito) || 0) + recebido) * 100) / 100;
    if (!Array.isArray(pl.creditoMovimentos)) pl.creditoMovimentos = [];
    pl.creditoMovimentos.push({ data: new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10), valor: recebido, tipo: "cancelamento", obs: "Cancelamento O.S. " + (o.codigoVia || "") + " (Serviço On Line)", viaId: o.id, por: user.nome });
    const { error: eC } = await admin.from("clientes_cadastro").update({ payload: pl }).eq("id", cli.id); if (eC) return { erro: "Não consegui gravar o crédito do cliente: " + eC.message };
  }
  await admin.from("estoque_reservas").update({ status: "liberada", updated_at: new Date().toISOString(), observacao: "cancelado", usuario: user.nome }).eq("origem_tipo", "os").eq("origem_id", o.id).eq("status", "ativa");
  o.status = "cancelado"; o.motivoCancelamento = motivo; o.canceladoPor = user.nome; o.canceladoEm = Date.now(); o.caixaSaidaCancelamento = 0;
  if (cli) o.cancelamentoDestino = { tipo: "credito", valor: recebido };
  o.historico = [...(o.historico || []), { em: new Date().toISOString(), por: user.nome, acao: "Pedido cancelado pelo Serviço On Line" + (motivo ? ": " + motivo : "") + (cli ? " · " + fmtMoney(recebido) + " viraram crédito do cliente" : "") }];
  const { error: eO } = await admin.from("ordens_servico").update({ payload: o, updated_at: new Date().toISOString() }).eq("id", o.id); if (eO) return { erro: "Não consegui cancelar a via: " + eO.message };
  return { recebido, destino: cli ? "credito" : "nada" };
}
async function garantirCliente(p: any) {
  const digits = onlyDigits(p.cliente?.telefone); if (digits.length < 10) return null;
  const { data } = await admin.from("clientes_cadastro").select("id,payload").ilike("payload->>telefone", `%${digits.slice(-8)}%`).limit(10);
  const achado = (data || []).find((c: any) => onlyDigits(c.payload?.telefone) === digits);
  if (achado) return achado.id;
  const id = uid("cli_"); const e = p.endereco || {};
  const cli = { id, nome: p.cliente.nome, telefone: p.cliente.telefone, email: p.cliente.email || "", cpf: "", cep: e.cep || "", endereco: e.logradouro || "", numero: e.numero || "", complemento: e.complemento || "", bairro: e.bairro || "", cidade: e.cidade || "", estado: e.uf || "", criadoEm: Date.now(), origem: "reforma" };
  const { error } = await admin.from("clientes_cadastro").insert({ id, payload: cli });
  if (error) { console.error("cliente", error); return null; }
  return id;
}
function textoCustodiaItem(it: any) { const e = it.custodia?.entrada; if (!e) return ""; return `PESO ${e.peso} g · TEOR ${e.teor}${e.teorObs ? " (" + e.teorObs + ")" : ""} · LACRE ${e.lacre}`; }
function nomeItem(it: any, i: number) { return `PEÇA ${i + 1} — ${it.servicoNome || it.servico}: ${it.descricao}${it.metal ? " · " + it.metal : ""}${it.medida ? " · medida " + it.medida : ""}`; }

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const body = await req.json().catch(() => ({}));
    const op = String(body.op || ""); const params = body.params || {};
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "0.0.0.0";
    const config = await loadConfig();
    const rcfg = await loadReformaRow("config");
    const fc = freteCfg(rcfg);

    // ==================== PÚBLICO ====================
    if (op === "publicInit") {
      return json({ ok: true, lojas: lojasPublicas(config, rcfg), servicos: servicosCfg(rcfg), maxItens: MAX_ITENS, metais: METAIS_FAB, whatsapp: WHATS_OFICIAL,
        frete: { gratisAcima: fc.gratisAcima != null && Number(fc.gratisAcima) > 0 ? Number(fc.gratisAcima) : null, correiosDisponivel: rcfg.correiosAtivo !== false },
        textos: { titulo: rcfg.tituloPublico || "Orçamento On Line", subtitulo: rcfg.subtituloPublico || "Conserto, reforma ou fabricação: mande as fotos, receba o orçamento no WhatsApp e aprove só o que quiser.",
          termo: "" } });
    }
    if (op === "publicCriar") {
      const tel = onlyDigits(params.telefone); const desde = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { count: cTel } = await admin.from("reforma_pedidos").select("id", { count: "exact", head: true }).eq("telefone_digits", tel).gte("created_at", desde);
      if ((cTel || 0) >= LIMITE_PEDIDOS_TEL_24H) return json({ error: "Limite de pedidos por dia atingido para este telefone." }, 429);
      const { count: cIp } = await admin.from("reforma_pedidos").select("id", { count: "exact", head: true }).eq("payload->envio->>ip", ip).gte("created_at", desde);
      if ((cIp || 0) >= LIMITE_PEDIDOS_IP_24H) return json({ error: "Muitos pedidos deste dispositivo. Tente mais tarde." }, 429);
      const r = await criarPedido(params, config, rcfg, "cliente", "CLIENTE", ip);
      const aviso = avisarGrupo(config, rcfg, params, r);
      const rt = (globalThis as any).EdgeRuntime; if (rt && rt.waitUntil) rt.waitUntil(aviso); else await aviso;
      return json({ ok: true, token: r.token, codigo: r.codigo });
    }
    if (op === "publicConsultar") {
      const row = await getPedidoPorToken(String(params.token || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      if (await sincronizarCobranca(row.payload)) await salvarPedido(row, row.payload);   // R-378
      return json({ ok: true, pedido: await visaoCliente(row, config, rcfg) });
    }
    if (op === "publicMensagem") {   // R-376: a cliente escreve no card (não instantâneo; a loja vê ao abrir)
      const row = await getPedidoPorToken(String(params.token || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload;
      if (p.status === STATUS.CANCELADO) return json({ error: "Este pedido foi cancelado. Fale com a loja pelo WhatsApp." }, 400);
      const desde = Date.now() - 24 * 3600 * 1000;
      if ((p.conversa || []).filter((m: any) => m.de === "cliente" && m.em > desde).length >= LIMITE_MSG_CLIENTE_24H) return json({ error: "Limite de mensagens por hoje. A loja vai responder; se for urgente, chame no WhatsApp." }, 429);
      const m = novaMensagem(p, "cliente", "CLIENTE", params.texto);
      if (!m) return json({ error: "Escreva a mensagem." }, 400);
      p.lidoClienteEm = m.em;
      await salvarPedido(row, p);
      return json({ ok: true, conversa: conversaPublica(p) });
    }
    if (op === "publicEscolher") {   // R-377: a cliente escolhe um ou mais modelos enviados pela loja
      const row = await getPedidoPorToken(String(params.token || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload;
      if (!podeEscolherModelo(p)) return json({ error: "Este pedido não está aguardando a escolha de modelo. Fale com a loja." }, 400);
      const ids = new Set((Array.isArray(params.sugestoes) ? params.sugestoes : []).map(String));
      const validas = (p.sugestoes || []).filter((s: any) => s.enviadaEm && (validadeSugestao(s) || "") >= hojeBR());
      const escolhidas = validas.filter((s: any) => ids.has(s.id));
      if (!escolhidas.length || escolhidas.length !== ids.size) return json({ error: "Escolha pelo menos um modelo da lista (modelos vencidos não valem)." }, 400);
      for (const s of p.sugestoes || []) s.escolhida = s.enviadaEm ? ids.has(s.id) : s.escolhida ?? null;
      const total = round2(escolhidas.reduce((a: number, s: any) => a + (Number(s.valor) || 0), 0));
      p.escolha = { em: Date.now(), ip, ua: String(params.ua || "").slice(0, 200), sugestoes: escolhidas.map((s: any) => ({ id: s.id, titulo: s.titulo, valor: s.valor })), total };
      // Peças orçadas ainda esperando resposta continuam abertas para aprovar; senão o pedido fica aprovado pelo modelo.
      const pecasPendentes = p.status === STATUS.ORCADO && !p.aceite && (p.itens || []).some((it: any) => it.orcamento && !it.orcamento.inviavel);
      if (!pecasPendentes && p.status !== STATUS.APROVADO) { p.status = STATUS.APROVADO; p.recusa = null; }
      evento(p, "modelo_escolhido", "CLIENTE", `${escolhidas.map((s: any) => `${s.titulo} ${fmtMoney(s.valor)}`).join(" · ")} · total ${fmtMoney(total)}`.slice(0, 400));
      await salvarPedido(row, p);
      return json({ ok: true, pedido: await visaoCliente({ ...row, payload: p }, config, rcfg) });
    }
    if (op === "publicFreteOrc" || op === "publicPagar") {   // R-378: a cliente paga o modelo escolhido (Pix ou cartão) pelo link do orçamento
      const row = await getPedidoPorToken(String(params.token || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload; if (await sincronizarCobranca(p)) await salvarPedido(row, p);
      const c = p.cobranca;
      if (!c || p.status === STATUS.CANCELADO) return json({ error: "O pagamento deste pedido ainda não foi liberado pela loja." }, 400);
      if (c.pagoEm) return json({ error: "Este pedido já está pago." }, 400);
      const itens = (c.itens || []).map((i: any) => ({ produtoId: i.produtoId, lojaId: c.lojaId, variacao: i.variacao || "", valor: i.valor }));
      if (op === "publicFreteOrc") {
        const r = await chamarCheckout("orcFrete", { itens, cep: onlyDigits(params.cep) });
        if (r.error || !r.ok) return json({ error: r.error || "Não foi possível calcular o frete agora." }, 400);
        return json({ ok: true, servicos: ((r.grupos || [])[0] || {}).servicos || [] });
      }
      if (c.reserva) {
        if (params.refazer !== true) return json({ ok: true, reserva: cobrancaPublica(p, config)!.reserva });
        const r = await chamarCheckout("orcCancelar", { tokens: (c.reserva.pedidos || []).map((x: any) => x.token) });
        if (r.pago) { await sincronizarCobranca(p); await salvarPedido(row, p); return json({ error: "Este pedido acabou de ser pago." }, 400); }
        if (!r.ok) return json({ error: r.erro || r.error || "Não foi possível trocar a forma de pagamento agora." }, 400);
        c.reservasAnteriores = [...(c.reservasAnteriores || []), { ...c.reserva, fim: "refeito pela cliente" }].slice(-10); c.reserva = null;
      }
      const metodo = params.metodo === "cartao" ? "cartao" : "pix"; const en = params.entrega || {};
      const r = await chamarCheckout("orcReservar", { itens, metodo, cliente: params.cliente || {}, endereco: params.endereco || {}, entregas: { [c.lojaId]: { tipo: en.tipo === "retirada" ? "retirada" : "correios", codigo: String(en.codigo || "") } },
        orc: { id: row.id, codigo: codigoDe(row.numero, p), por: c.por || "" } });
      if (r.error || !r.ok) { if (params.refazer === true) await salvarPedido(row, p); return json({ error: r.error || "Não foi possível reservar agora. Tente de novo." }, 400); }
      c.reserva = { grupo: r.grupo, expiraEm: r.expiraEm, metodo, retirada: en.tipo === "retirada", total: r.total, totalCartao: r.totalCartao, em: Date.now(), pedidos: (r.pedidos || []).map((x: any) => ({ token: x.token, numero: x.numero, lojaId: x.lojaId, total: x.total, totalCartao: x.totalCartao })) };
      evento(p, "pagamento_reservado", "CLIENTE", `Peça reservada por 24 h para pagar (${metodo === "cartao" ? "cartão" : "Pix"}${en.tipo === "retirada" ? ", retirada na loja" : ", Correios"}) · pedido do site #${c.reserva.pedidos.map((x: any) => x.numero).join(", #")} · ${fmtMoney(metodo === "cartao" ? r.totalCartao : r.total)}`);
      await salvarPedido(row, p);
      return json({ ok: true, reserva: cobrancaPublica(p, config)!.reserva });
    }
    if (op === "publicAceitar") {
      const row = await getPedidoPorToken(String(params.token || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload;
      if (p.status !== STATUS.ORCADO) return json({ error: "Este orçamento não está aguardando resposta." }, 400);
      if (orcamentoExpirado(p)) return json({ error: "Orçamento vencido. Peça um novo pela loja." }, 400);
      const ids = new Set(Array.isArray(params.itensAprovados) ? params.itensAprovados.map(String) : []);
      for (const it of p.itens) it.aprovado = ids.has(it.id) && !!it.orcamento && !it.orcamento.inviavel && Number(it.orcamento.valor) > 0;
      const aprov = itensAprovados(p);
      if (!aprov.length && p.escolha) {   // R-377: recusou as peças, mas já escolheu modelo — segue aprovado pelo modelo
        p.status = STATUS.APROVADO; p.aceite = null; p.recusa = null;
        evento(p, "pecas_recusadas", "CLIENTE", "Nenhuma peça aprovada; vale o modelo escolhido");
      } else if (!aprov.length) {
        p.status = STATUS.RECUSADO; p.aceite = null;
        p.recusa = { em: Date.now(), motivo: String(params.motivo || "").slice(0, 300) };
        evento(p, "recusado", "CLIENTE", p.recusa.motivo || "Nenhuma peça aprovada");
      } else {
        const totais = calcularTotais(p, aprov);
        p.status = STATUS.APROVADO; p.recusa = null;
        p.aceite = { em: Date.now(), modo: "online", ip, ua: String(params.ua || "").slice(0, 200), itens: aprov.map((it: any) => ({ id: it.id, valor: it.orcamento.valor })), totais, prazoDias: p.orcamento.prazoDias, texto: String(params.texto || "").slice(0, 500) };
        evento(p, "aprovado", "CLIENTE", `Aceite online: ${aprov.length}/${p.itens.length} peça(s) · total ${fmtMoney(totais.total)}`);
      }
      await salvarPedido(row, p);
      return json({ ok: true, pedido: await visaoCliente({ ...row, payload: p }, config, rcfg) });
    }

    // ==================== INTERNO ====================
    const senha = body.senha;
    const user = (Array.isArray(config.users) ? config.users : []).find((u: any) => sessaoValida(u, senha)) || null;
    if (!user) return json({ error: "Sessão inválida ou expirada." }, 401);
    if (!moduloAtivo(user)) return json({ error: "Sem permissão para o módulo Reforma." }, 403);
    const por = user.nome; const lojasUser: string[] = lojasDaSessao(user, senha);
    // v6: pedido do Ecommerce (envio, sem loja escolhida) aparece para todas as vendedoras — quem der o ciente assume.
    const podeVerLoja = (lojaId: string) => gestaoTotal(user) || !lojasUser.length || lojasUser.includes(lojaId) || lojaId === LOJA_ENVIO;

    if (op === "init") {
      const seg = gestaoTotal(user) ? await loadReformaRow("segredos") : {};
      return json({ ok: true, user: { ...usuarioPublico(user), lojas: lojasUser }, lojas: (config.lojas || []).map((l: any) => ({ id: l.id, nome: l.nome, abreviacao: l.abreviacao, cor: l.cor, cep: onlyDigits(l.cep || "") })),
        serviceTypes: tiposOrdem(config), servicos: servicosCfg(rcfg), config: rcfg, frete: fc, lojasPublicas: lojasPublicas(config, rcfg), gestao: gestaoTotal(user),
        whatsappNumero: WHATS_OFICIAL, metaisFab: METAIS_FAB, lojaEnvio: LOJA_ENVIO, whatsappInstancia: instanciaPadrao(config, rcfg), instanciasConhecidas: Object.keys(config.atendimentoInstancias || {}).filter((k) => !k.startsWith("ig_")),
        segredosStatus: { correios: !!(seg.correiosUsuario && seg.correiosCodigoAcesso && seg.correiosCartao), correiosUsuario: seg.correiosUsuario || "", correiosCartao: seg.correiosCartao || "" } });
    }
    if (op === "listar") {
      let q = admin.from("reforma_pedidos").select("id,numero,status,loja_id,created_at,updated_at,payload").order("created_at", { ascending: false }).limit(500);
      if (Array.isArray(params.status) && params.status.length) q = q.in("status", params.status);
      if (params.lojaId) q = q.eq("loja_id", params.lojaId);
      if (params.de) q = q.gte("created_at", params.de + "T00:00:00-03:00");
      if (params.ate) q = q.lte("created_at", params.ate + "T23:59:59-03:00");
      const { data, error } = await q; if (error) throw error;
      for (const r of (data || []).filter((x: any) => x.payload && x.payload.cobranca && x.payload.cobranca.reserva && !x.payload.cobranca.pagoEm).slice(0, 20)) {   // R-378: pago/vencido aparece no card
        try { if (await sincronizarCobranca(r.payload)) await salvarPedido(r, r.payload); } catch (e) { console.error("sincronizarCobranca", e); }
      }
      const busca = String(params.busca || "").trim().toUpperCase(); const bd = onlyDigits(busca);
      const tipoF = params.tipo === "fabricacao" || params.tipo === "servico" ? String(params.tipo) : "";
      const lista = (data || []).filter((r: any) => podeVerLoja(r.loja_id)).map((r: any) => { normalizar(r.payload); return r; }).filter((r: any) => !tipoF || (ehFab(r.payload) ? "fabricacao" : "servico") === tipoF).filter((r: any) => {
        if (!busca) return true; const p = r.payload || {};
        return codigoDe(r.numero, p).includes(busca) || String(p.cliente?.nome || "").includes(busca) || (bd.length >= 4 && onlyDigits(p.cliente?.telefone).includes(bd)) ||
          String(p.os?.codigoVia || "").toUpperCase().includes(busca) || (p.itens || []).some((it: any) => String(it.custodia?.entrada?.lacre || "").toUpperCase().includes(busca)) || String(p.postagem?.rastreio || "").toUpperCase().includes(busca);
      }).map((r: any) => {
        const p = r.payload || {}; const aprov = itensAprovados(p);
        const valor = p.aceite?.totais?.total ?? (p.orcamento ? calcularTotais(p, (p.itens || []).filter((it: any) => it.orcamento && !it.orcamento.inviavel)).total : null);
        return { id: r.id, codigo: codigoDe(r.numero, p), status: orcamentoExpirado(p) ? "expirado" : r.status, lojaId: r.loja_id, criadoEm: p.criadoEm, cliente: p.cliente,
          tipo: ehFab(p) ? "fabricacao" : "servico", responsavel: p.responsavel?.nome || "", aguardaCiente: r.status === STATUS.APROVADO && !p.os && !soModelo(p), modeloEscolhido: !!p.escolha, faltaEnvio: faltaEnvioCliente(p),
          resumo: (p.itens || []).map((it: any) => it.servicoNome || it.servico).join(", "), nItens: (p.itens || []).length, nAprovados: aprov.length, valor, validadeAte: p.orcamento?.validadeAte || null,
          entrega: p.entrega?.modo, devolucao: p.devolucao?.modo, os: p.os ? { codigoVia: p.os.codigoVia, data: p.os.data } : null, origem: p.origem, rastreio: p.postagem?.rastreio || null, msgNova: !!p.msgNaoLidaLoja,
          cobranca: p.cobranca ? (p.cobranca.pagoEm ? "pago" : p.cobranca.reserva ? "reservado" : "liberado") : null };   // R-378
      });
      return json({ ok: true, pedidos: lista });
    }
    if (op === "resumo") {   // v6: avisos (card do PDV e tela inicial)
      const { data, error } = await admin.from("reforma_pedidos").select("id,status,loja_id,payload").in("status", [STATUS.NOVO, STATUS.APROVADO, STATUS.OS_GERADA]).limit(500); if (error) throw error;
      const out: any = { servico: { novos: 0, ciente: 0, envio: 0 }, fabricacao: { novos: 0, ciente: 0, envio: 0 } };
      for (const r of (data || []).filter((x: any) => podeVerLoja(x.loja_id))) {
        const p = normalizar(r.payload) || {}; const k = ehFab(p) ? "fabricacao" : "servico";
        if (r.status === STATUS.NOVO) out[k].novos++;
        if (r.status === STATUS.APROVADO && !p.os && !soModelo(p)) out[k].ciente++;
        if (faltaEnvioCliente(p)) out[k].envio++;
      }
      out.total = out.servico.novos + out.servico.ciente + out.servico.envio + out.fabricacao.novos + out.fabricacao.ciente + out.fabricacao.envio;
      return json({ ok: true, ...out });
    }
    if (op === "obter") {
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      if (!podeVerLoja(row.loja_id)) return json({ error: "Pedido de outra loja." }, 403);
      const p = row.payload;
      if (await sincronizarCobranca(p)) await salvarPedido(row, p);   // R-378
      const out: any = { ...p, tipo: ehFab(p) ? "fabricacao" : "servico", faltaEnvio: faltaEnvioCliente(p), codigo: codigoDe(row.numero, p), numero: row.numero, statusCalc: orcamentoExpirado(p) ? "expirado" : p.status, itens: await assinarItens(p.itens || []) };
      out.sugestoes = await assinarSugestoes(p.sugestoes || []);
      if (out.custodia?.fotosPacote) out.custodia = { ...out.custodia, fotosPacote: await assinarFotos(out.custodia.fotosPacote) };
      if (out.postagem?.fotos) out.postagem = { ...out.postagem, fotos: await assinarFotos(out.postagem.fotos) };
      out.totaisPrevia = p.orcamento ? calcularTotais(p, p.aceite ? itensAprovados(p) : (p.itens || []).filter((it: any) => it.orcamento && !it.orcamento.inviavel)) : null;
      return json({ ok: true, pedido: out });
    }
    // ---------- R-375: sugestões da loja (modelos com fotos e valor) ----------
    if (op === "salvarSugestao" || op === "excluirSugestao" || op === "enviarSugestoes") {
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      if (!podeVerLoja(row.loja_id)) return json({ error: "Pedido de outra loja." }, 403);
      const p = row.payload;
      if (![STATUS.NOVO, STATUS.ORCADO, STATUS.RECUSADO].includes(p.status)) return json({ error: "Este pedido já passou da fase de orçamento." }, 400);
      p.sugestoes = Array.isArray(p.sugestoes) ? p.sugestoes : [];
      if (op === "salvarSugestao") {
        const inp = params.sugestao || {};
        const titulo = String(inp.titulo || "").trim().slice(0, 120);
        const descricao = String(inp.descricao || "").trim().slice(0, 600);
        const valor = num(inp.valor);
        if (!titulo) return json({ error: "Dê um nome ao modelo." }, 400);
        if (!(valor > 0)) return json({ error: "Informe o valor do modelo." }, 400);
        const itemId = inp.itemId && (p.itens || []).some((it: any) => it.id === String(inp.itemId)) ? String(inp.itemId) : "";
        let s = inp.id ? p.sugestoes.find((x: any) => x.id === String(inp.id)) : null;
        if (inp.id && !s) return json({ error: "Modelo não encontrado." }, 404);
        if (s && s.escolhida === true) return json({ error: "A cliente já escolheu este modelo; não dá para editar." }, 400);
        if (!s && p.sugestoes.length >= MAX_SUGESTOES) return json({ error: `No máximo ${MAX_SUGESTOES} modelos por pedido.` }, 400);
        const manter = new Set(Array.isArray(inp.manterFotos) ? inp.manterFotos.map(String) : []);
        const antigas: any[] = s ? (s.fotos || []) : [];
        const ficam = antigas.filter((f: any) => manter.has(f.id));
        const saem = antigas.filter((f: any) => !manter.has(f.id));
        const novas = Array.isArray(inp.fotos) ? inp.fotos : [];
        if (!ficam.length && !novas.length) return json({ error: "Coloque pelo menos uma foto do modelo." }, 400);
        const subidas = await subirFotos(row.id, "sugestao", novas, por, Math.max(0, MAX_FOTOS_ITEM - ficam.length));
        if (!s) { s = { id: uid("sg"), criadaEm: Date.now(), por, enviadaEm: null, escolhida: null }; p.sugestoes.push(s); }
        Object.assign(s, { titulo, descricao, valor: round2(valor), itemId, fotos: [...ficam, ...subidas], editadaEm: Date.now(), editadaPor: por });
        await salvarPedido(row, p);
        if (saem.length) { try { await admin.storage.from(BUCKET).remove(saem.map((f: any) => f.path).filter(Boolean)); } catch (e) { console.error("fotos sugestão", e); } }
        return json({ ok: true, sugestaoId: s.id });
      }
      if (op === "excluirSugestao") {
        const s = p.sugestoes.find((x: any) => x.id === String(params.sugestaoId || ""));
        if (!s) return json({ error: "Modelo não encontrado." }, 404);
        if (s.enviadaEm) return json({ error: "Este modelo já foi enviado à cliente; não dá para excluir." }, 400);
        p.sugestoes = p.sugestoes.filter((x: any) => x !== s);
        await salvarPedido(row, p);
        if ((s.fotos || []).length) { try { await admin.storage.from(BUCKET).remove(s.fotos.map((f: any) => f.path).filter(Boolean)); } catch (e) { console.error("fotos sugestão", e); } }
        return json({ ok: true });
      }
      // enviarSugestoes: as escolhidas (ou todas as que ainda não foram)
      const ids = Array.isArray(params.sugestaoIds) && params.sugestaoIds.length ? new Set(params.sugestaoIds.map(String)) : null;
      const alvo = p.sugestoes.filter((x: any) => !x.enviadaEm && (!ids || ids.has(x.id)));
      if (!alvo.length) return json({ error: "Nenhum modelo novo para enviar." }, 400);
      const agora = Date.now();
      for (const x of alvo) { x.enviadaEm = agora; x.enviadaPor = por; }
      evento(p, "sugestoes", por, `${alvo.length} modelo(s) enviado(s) à cliente: ${alvo.map((x: any) => `${x.titulo} ${fmtMoney(x.valor)}`).join(" · ").slice(0, 400)}`);
      await salvarPedido(row, p);
      return json({ ok: true, enviadas: alvo.length });
    }
    // ---------- R-376: conversa no card ----------
    // ---------- R-378: cobrança do modelo escolhido ----------
    if (op === "buscarProdutoOrc") {
      const r = await chamarCheckout("orcBuscar", { q: String(params.q || "") });
      if (r.error || !r.ok) return json({ error: r.error || "Não foi possível buscar agora." }, 400);
      return json({ ok: true, produtos: r.produtos || [], lojasPagamento: r.lojasPagamento || [] });
    }
    if (op === "liberarPagamento" || op === "cancelarPagamento") {
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      if (!podeVerLoja(row.loja_id)) return json({ error: "Pedido de outra loja." }, 403);
      const p = row.payload; if (await sincronizarCobranca(p)) await salvarPedido(row, p);
      if (op === "cancelarPagamento") {
        if (!p.cobranca) return json({ error: "Não há pagamento liberado." }, 400);
        if (p.cobranca.pagoEm) return json({ error: "Já foi pago. Para desfazer, cancele a venda pela Loja On Line." }, 400);
        if (p.cobranca.reserva) {
          const r = await chamarCheckout("orcCancelar", { tokens: (p.cobranca.reserva.pedidos || []).map((x: any) => x.token) });
          if (r.pago) { await sincronizarCobranca(p); await salvarPedido(row, p); return json({ error: "A cliente acabou de pagar; não dá para cancelar a liberação." }, 400); }
          if (!r.ok) return json({ error: r.erro || r.error || "Não foi possível cancelar a cobrança agora." }, 400);
        }
        p.cobrancasAnteriores = [...(p.cobrancasAnteriores || []), { ...p.cobranca, canceladaEm: Date.now(), canceladaPor: por }].slice(-10); p.cobranca = null;
        evento(p, "pagamento_cancelado", por, "Liberação do pagamento desfeita (a cliente pode escolher de novo)");
        await salvarPedido(row, p); return json({ ok: true });
      }
      if (!p.escolha) return json({ error: "A cliente ainda não escolheu modelo." }, 400);
      if ([STATUS.CANCELADO, STATUS.ENTREGUE].includes(p.status)) return json({ error: "Pedido encerrado." }, 400);
      if (p.cobranca) return json({ error: p.cobranca.pagoEm ? "Já foi pago." : "O pagamento já está liberado. Para mudar, cancele a liberação antes." }, 400);
      const escolhidas = (p.sugestoes || []).filter((s: any) => s.escolhida === true);
      const inp: any[] = Array.isArray(params.itens) ? params.itens : [];
      if (!escolhidas.length) return json({ error: "Nenhum modelo escolhido." }, 400);
      if (inp.length !== escolhidas.length || escolhidas.some((s: any) => !inp.find((i: any) => String(i.sugestaoId) === s.id))) return json({ error: "Escolha a peça do estoque para cada modelo." }, 400);
      const lojas = [...new Set(inp.map((i: any) => String(i.lojaId || "")))];
      if (lojas.length !== 1 || !lojas[0]) return json({ error: "Todos os modelos precisam sair da mesma loja (um pagamento só). Se precisar, transfira a peça antes." }, 400);
      const ids = [...new Set(inp.map((i: any) => String(i.produtoId || "")))];
      const { data: prods } = await admin.from("produtos_estoque").select("id,nome:payload->>nome,codigo:payload->>codigoInterno,precoVenda:payload->precoVenda").in("id", ids);
      let precisaAut = false; const itens: any[] = [];
      for (const s of escolhidas) {
        const i = inp.find((x: any) => String(x.sugestaoId) === s.id); const pr: any = (prods || []).find((x: any) => x.id === String(i.produtoId));
        if (!pr) return json({ error: `Peça do estoque não encontrada para "${s.titulo}".` }, 400);
        const valor = round2(num(i.valor)); if (!(valor > 0)) return json({ error: `Informe o valor de "${s.titulo}".` }, 400);
        const etiqueta = Number(pr.precoVenda) || 0;
        if (etiqueta > 0 && valor < round2(etiqueta * (1 - DESCONTO_LIVRE)) - 0.001) precisaAut = true;
        itens.push({ sugestaoId: s.id, titulo: s.titulo, produtoId: pr.id, produtoNome: pr.nome || "", codigo: pr.codigo || "", variacao: String(i.variacao || "").slice(0, 80), valor, precoEtiqueta: etiqueta });
      }
      let autorizadoPor: string | null = null;
      if (precisaAut) {
        if (gestaoTotal(user)) autorizadoPor = por;
        else { const a = await consumirAutorizacao(user, "desconto_orcamento", row.id); if (!a) return json({ error: "Desconto acima de 10% da etiqueta: precisa da senha de um gerente ou da diretoria.", precisaAutorizacao: true }, 403); autorizadoPor = (a.detalhe && a.detalhe.autorizadoPor) || "gerência"; }
      }
      const { data: pcRow } = await admin.from("site_config").select("payload").eq("id", "promocao").maybeSingle();
      const parcelasMax = Math.max(1, Math.min(12, Math.floor(Number(((pcRow && pcRow.payload) || {}).parcelasMax)) || 1));
      const total = round2(itens.reduce((a, i) => a + i.valor, 0));
      p.cobranca = { itens, lojaId: lojas[0], total, parcelasMax, liberadaEm: Date.now(), por, porId: user.id || null, autorizadoPor, reserva: null, pagos: [] };
      const lj = lojaDe(config, lojas[0]) || {};
      evento(p, "pagamento_liberado", por, `${itens.map((i) => `${i.titulo} → ${i.codigo || i.produtoNome} ${fmtMoney(i.valor)}${i.precoEtiqueta ? " (etiqueta " + fmtMoney(i.precoEtiqueta) + ")" : ""}`).join(" · ")} · loja ${lj.nome || lojas[0]} · total ${fmtMoney(total)}${autorizadoPor ? " · desconto autorizado por " + autorizadoPor : ""}`.slice(0, 600));
      await salvarPedido(row, p);
      return json({ ok: true });
    }
    if (op === "responder" || op === "marcarLido") {
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      if (!podeVerLoja(row.loja_id)) return json({ error: "Pedido de outra loja." }, 403);
      const p = row.payload;
      if (op === "marcarLido") {
        if (!p.msgNaoLidaLoja) return json({ ok: true });
        p.msgNaoLidaLoja = false; p.lidoLojaEm = Date.now(); p.lidoLojaPor = por;
        await salvarPedido(row, p);
        return json({ ok: true });
      }
      if (p.status === STATUS.CANCELADO) return json({ error: "Pedido cancelado." }, 400);
      const m = novaMensagem(p, "loja", por, params.texto);
      if (!m) return json({ error: "Escreva a resposta." }, 400);
      await salvarPedido(row, p);
      return json({ ok: true, conversa: p.conversa });
    }
    if (op === "criarBalcao") { const r = await criarPedido(params, config, rcfg, "balcao", por, ip); return json({ ok: true, ...r }); }
    if (op === "calcularFrete") {
      if (params.id) {
        const row = await getPedido(String(params.id)); if (!row) return json({ error: "Pedido não encontrado." }, 404);
        const p = row.payload;
        const valorDecl = params.valorDeclarado != null ? num(params.valorDeclarado) : subtotalItens((p.itens || []).filter((it: any) => it.orcamento));
        return json({ ok: true, ...(await calcularFretePedido(config, rcfg, p, String(params.servicoIda || fc.servicoPadrao), String(params.servicoVolta || fc.servicoPadrao), valorDecl > 0 ? valorDecl : null)) });
      }
      // teste livre (Configurações): origem = CEP da loja, destino = CEP informado
      const cepLoja = cepDaLoja(config, rcfg, String(params.lojaId || "loja_mc"));
      const r = await calcularPerna(config, rcfg, String(params.servico || fc.servicoPadrao), cepLoja, String(params.cepDestino || ""), Number(params.pesoG) || pesoPacoteG(rcfg, []), num(params.valorDeclarado) > 0 ? num(params.valorDeclarado) : null);
      return json({ ok: true, cepLoja, resultado: r });
    }
    if (op === "orcar") {
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload;
      if (![STATUS.NOVO, STATUS.ORCADO, STATUS.RECUSADO].includes(p.status)) return json({ error: "Este pedido já passou da fase de orçamento." }, 400);
      const prazoDias = parseInt(params.prazoDias, 10); if (!(prazoDias >= 0)) return json({ error: "Prazo inválido." }, 400);
      const validadeDias = parseInt(params.validadeDias, 10) > 0 ? parseInt(params.validadeDias, 10) : VALIDADE_ORCAMENTO_DIAS;
      const itensIn: any[] = Array.isArray(params.itens) ? params.itens : [];
      let algumViavel = false;
      for (const it of p.itens) {
        const inp = itensIn.find((x: any) => String(x.id) === it.id) || {};
        const inviavel = !!inp.inviavel; const valor = num(inp.valor);
        if (!inviavel && !(valor > 0)) return json({ error: `Informe o valor da peça "${(it.descricao || "").slice(0, 40)}" ou marque como inviável.` }, 400);
        it.orcamento = { valor: inviavel ? 0 : round2(valor), obsPublica: String(inp.obsPublica || "").trim().slice(0, 600), obsInterna: String(inp.obsInterna || "").trim().slice(0, 600), inviavel };
        it.aprovado = null; if (!inviavel) algumViavel = true;
      }
      if (!algumViavel) return json({ error: "Marque pelo menos uma peça com valor." }, 400);
      const fIn = params.frete || {};
      const perna = (x: any) => x && num(x.valor) >= 0 ? { servico: String(x.servico || fc.servicoPadrao).toUpperCase(), valor: round2(num(x.valor) || 0), prazo: x.prazo != null && x.prazo !== "" ? Number(x.prazo) : null, origem: x.origem || "manual" } : null;
      p.orcamento = {
        prazoDias, validadeAte: addDias(hojeBR(), validadeDias), cotacaoOuroG: params.cotacaoOuroG ? num(params.cotacaoOuroG) : null,
        obsGeral: String(params.obsGeral || "").trim().slice(0, 800), obsInterna: String(params.obsInterna || "").trim().slice(0, 800), em: Date.now(), por,
        frete: { ida: p.entrega?.modo === "correios" ? perna(fIn.ida) : null, volta: p.devolucao?.modo === "correios" ? perna(fIn.volta) : null, gratis: !!fIn.gratis, reembolsarIda: !!fIn.reembolsarIda, gratisAcima: fc.gratisAcima != null && Number(fc.gratisAcima) > 0 ? Number(fc.gratisAcima) : null },
      };
      if (p.devolucao?.modo === "correios" && !(p.orcamento.frete.volta && p.orcamento.frete.volta.valor > 0)) return json({ error: "Informe o valor do frete de retorno (Correios) — calcule pelo botão ou digite. Se for grátis, informe o valor e marque 'frete grátis'." }, 400);
      p.status = STATUS.ORCADO; p.aceite = null; p.recusa = null;
      const tot = calcularTotais(p, p.itens.filter((it: any) => it.orcamento && !it.orcamento.inviavel));
      evento(p, "orcado", por, `${p.itens.filter((it: any) => !it.orcamento.inviavel).length} peça(s) · serviços ${fmtMoney(tot.subtotal)} · total ${fmtMoney(tot.total)} · ${prazoDias} dia(s)`);
      await salvarPedido(row, p);
      return json({ ok: true, totais: tot });
    }
    if (op === "aceitePresencial") {
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload;
      if (p.status !== STATUS.ORCADO && p.status !== STATUS.RECUSADO) return json({ error: "Só é possível registrar aceite de orçamento enviado." }, 400);
      const ids = new Set(Array.isArray(params.itensAprovados) ? params.itensAprovados.map(String) : p.itens.filter((it: any) => it.orcamento && !it.orcamento.inviavel).map((it: any) => it.id));
      for (const it of p.itens) it.aprovado = ids.has(it.id) && !!it.orcamento && !it.orcamento.inviavel;
      const aprov = itensAprovados(p); if (!aprov.length) return json({ error: "Selecione pelo menos uma peça aprovada." }, 400);
      const totais = calcularTotais(p, aprov);
      p.status = STATUS.APROVADO; p.recusa = null;
      p.aceite = { em: Date.now(), modo: "presencial", por, itens: aprov.map((it: any) => ({ id: it.id, valor: it.orcamento.valor })), totais, prazoDias: p.orcamento?.prazoDias };
      evento(p, "aprovado", por, `Aceite presencial: ${aprov.length}/${p.itens.length} peça(s) · total ${fmtMoney(totais.total)}`);
      await salvarPedido(row, p);
      return json({ ok: true });
    }
    if (op === "anotar") {
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload; const texto = String(params.texto || "").trim().slice(0, 600); if (!texto) return json({ error: "Anotação vazia." }, 400);
      evento(p, "anotacao", por, texto); await salvarPedido(row, p); return json({ ok: true });
    }
    if (op === "sugerirData") return json({ ok: true, ...(await sugerirData(config, String(params.serviceTypeId || ""), parseInt(params.prazoDias, 10) || 0, parseInt(params.qtd, 10) || 1)) });
    if (op === "checkin") {
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload;
      if (![STATUS.APROVADO, STATUS.OS_GERADA, STATUS.NOVO, STATUS.ORCADO].includes(p.status)) return json({ error: "Status não permite check-in." }, 400);
      if (ehFab(p)) return json({ error: "Fabricação não tem peça para receber." }, 400);
      if (p.custodia?.entrada) return json({ error: "Check-in já registrado." }, 400);
      const alvo = p.aceite ? itensAprovados(p) : p.itens;
      if (!alvo.length) return json({ error: "Nenhuma peça para receber." }, 400);
      const itensIn: any[] = Array.isArray(params.itens) ? params.itens : [];
      // valida tudo antes de subir qualquer foto
      for (let i = 0; i < alvo.length; i++) {
        const it = alvo[i]; const inp = itensIn.find((x: any) => String(x.id) === it.id) || {};
        if (!(num(inp.peso) > 0)) return json({ error: `Peso de entrada obrigatório na peça ${i + 1}.` }, 400);
        if (!String(inp.lacre || "").trim()) return json({ error: `Número do lacre obrigatório na peça ${i + 1}.` }, 400);
        if (!Array.isArray(inp.fotos) || !inp.fotos.length) return json({ error: `Fotografe a peça ${i + 1} na entrada — a foto é obrigatória.` }, 400);
      }
      for (let i = 0; i < alvo.length; i++) {
        const it = alvo[i]; const inp = itensIn.find((x: any) => String(x.id) === it.id);
        it.custodia = it.custodia || { entrada: null, saida: null };
        it.custodia.entrada = { peso: Math.round(num(inp.peso) * 1000) / 1000, teor: maiusc(inp.teor) || "NÃO TESTADO", teorObs: String(inp.teorObs || "").trim().slice(0, 200), lacre: maiusc(inp.lacre), observacoes: String(inp.observacoes || "").trim().slice(0, 400), fotos: await subirFotos(row.id, "entrada_" + (i + 1), inp.fotos, por), em: Date.now(), por };
      }
      p.custodia = { ...(p.custodia || {}), entrada: { em: Date.now(), por, lojaId: params.lojaId || p.lojaId, observacoes: String(params.observacoes || "").trim().slice(0, 600),
        assinatura: typeof params.assinatura === "string" && params.assinatura.startsWith("data:image/png") && params.assinatura.length < 400000 ? params.assinatura : null, recebidoPelosCorreios: p.entrega?.modo === "correios" },
        fotosPacote: Array.isArray(params.fotosPacote) && params.fotosPacote.length ? await subirFotos(row.id, "pacote", params.fotosPacote, por, 4) : [] };
      if (p.status !== STATUS.OS_GERADA) p.status = STATUS.EM_CUSTODIA;
      evento(p, "checkin", por, alvo.map((it: any, i: number) => `peça ${i + 1}: ${it.custodia.entrada.peso} g · lacre ${it.custodia.entrada.lacre}`).join(" | "));
      if (p.os?.id) {
        const { data: os } = await admin.from("ordens_servico").select("payload").eq("id", p.os.id).maybeSingle();
        if (os && os.payload && os.payload.reformaId === row.id) {
          const pl = os.payload; pl.infoInterna = [pl.infoInterna || "", "CUSTÓDIA: " + alvo.map((it: any, i: number) => `PEÇA ${i + 1} ${textoCustodiaItem(it)}`).join(" | ")].filter(Boolean).join("\n");
          await admin.from("ordens_servico").update({ payload: pl, updated_at: new Date().toISOString() }).eq("id", p.os.id);
        }
      }
      await salvarPedido(row, p);
      return json({ ok: true });
    }
    if (op === "gerarOS") {
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload;
      if (p.os?.id) return json({ error: "Este pedido já tem O.S. " + (p.os.codigoVia || "") }, 400);
      if (![STATUS.APROVADO, STATUS.EM_CUSTODIA].includes(p.status) || !p.aceite) return json({ error: "Dê o ciente só depois do aceite do cliente." }, 400);
      if (!podeVerLoja(row.loja_id)) return json({ error: "Pedido de outra loja." }, 403);
      const aprov = itensAprovados(p); if (!aprov.length) return json({ error: "Nenhuma peça aprovada." }, 400);
      const fab = ehFab(p);
      // v6: a loja é a do pedido (a escolhida pelo cliente, ou o Ecommerce no envio); só a gestão troca. Quem dá o ciente é a vendedora da via.
      const lojaId = String((gestaoTotal(user) && params.lojaId) || p.lojaId); const loja = lojaDe(config, lojaId); if (!loja) return json({ error: "Loja inválida." }, 400);
      const st = tiposOrdem(config).find((s: any) => s.id === params.serviceTypeId); if (!st) return json({ error: "Escolha o Tipo de Ordem." }, 400);
      const data = /^\d{4}-\d{2}-\d{2}$/.test(String(params.data || "")) ? String(params.data) : (await sugerirData(config, st.id, p.orcamento.prazoDias, aprov.length)).data;
      if (!gestaoTotal(user) && !(await vagaNoDia(config, st, data, aprov.length)).livre) return json({ error: "Sem vaga na agenda da Fábrica em " + data.split("-").reverse().join("/") + ". Primeira data livre: " + (await sugerirData(config, st.id, p.orcamento.prazoDias, aprov.length)).data.split("-").reverse().join("/") + "." }, 400);
      const codigo = codigoDe(row.numero, p); const codigoVia = codigo;   // v7: a via usa o mesmo código do pedido (APP + número + F/S)
      const totais = calcularTotais(p, aprov);
      const todasFotos = aprov.flatMap((it: any) => [...(it.fotos || []), ...((it.custodia?.entrada?.fotos) || [])]);
      const fotosOS = (await assinarFotos(todasFotos, SIGNED_LONGO)).filter((f: any) => f.url).map((f: any) => ({ id: f.id, nome: f.nome || f.id, criadoEm: f.criadoEm || Date.now(), driveUrl: f.url }));
      const linhas = aprov.map((it: any, i: number) => [nomeItem(it, i), it.orcamento.obsPublica ? "OBS: " + it.orcamento.obsPublica : "", textoCustodiaItem(it)].filter(Boolean).join(" · "));
      const descricao = maiusc([`${fab ? "FABRICAÇÃO" : "SERVIÇO"} ON LINE ${codigo} (${aprov.length} PEÇA(S))`, ...linhas, p.devolucao?.modo === "correios" ? `DEVOLUÇÃO PELOS CORREIOS (${p.orcamento.frete?.volta?.servico || ""}) — CEP ${p.endereco?.cep || ""}` : "", params.descricaoExtra].filter(Boolean).join(" | ")).slice(0, 4000);
      const itensOS: any[] = aprov.map((it: any, i: number) => ({ id: uid("it"), produto: maiusc(fab ? `FABRICAÇÃO - ${String(it.descricao || "").slice(0, 60)}` : `SERVIÇO - ${it.servicoNome || it.servico}`), metal: "", quantidade: 1, valorUnitario: it.orcamento.valor, produtoEstoqueId: "", precoOriginal: "", ajusteTipo: "nenhum", ajusteModo: "percentual", ajusteQtd: "", ajustePerc: "", ajusteValR: "", observacaoItem: maiusc(nomeItem(it, i)).slice(0, 300), trocarPeloPadrao: true, nomeCliente: maiusc(fab ? String(it.descricao || "") : `${it.servicoNome || it.servico}: ${it.descricao || ""}`).slice(0, 200) }));   // R-191: a vendedora troca pelo nome padrão da loja
      if (totais.freteCobrado > 0) itensOS.push({ id: uid("it"), produto: maiusc(`FRETE RETORNO CORREIOS ${p.orcamento.frete?.volta?.servico || ""}`), metal: "", quantidade: 1, valorUnitario: totais.freteCobrado, produtoEstoqueId: "", precoOriginal: "", ajusteTipo: "nenhum", ajusteModo: "percentual", ajusteQtd: "", ajustePerc: "", ajusteValR: "", observacaoItem: `CEP ${p.endereco?.cep || ""}` });
      if (totais.reembolso > 0) itensOS.push({ id: uid("it"), produto: "REEMBOLSO ENVIO DO CLIENTE (CORREIOS)", metal: "", quantidade: 1, valorUnitario: -totais.reembolso, produtoEstoqueId: "", precoOriginal: "", ajusteTipo: "nenhum", ajusteModo: "percentual", ajusteQtd: "", ajustePerc: "", ajusteValR: "", observacaoItem: "DESCONTO — CONFERIR COMPROVANTE DA AGÊNCIA" });
      const e = p.endereco || {};
      const order: any = {
        id: uid("ord"), cliente: maiusc(p.cliente.nome), telefone: p.cliente.telefone || "", email: p.cliente.email || "", cpf: "", dataNascimento: "",
        cep: e.cep || "", endereco: e.logradouro || "", numero: e.numero || "", complemento: e.complemento || "", bairro: e.bairro || "", cidade: e.cidade || "", estado: e.uf || "",
        via: "", numeroNota: "", vendedora: maiusc((gestaoTotal(user) && params.vendedora) || por), descricao, lojaId, serviceTypeId: st.id, serviceTypeName: st.nome || "",
        data, vagas: aprov.length, status: "aguardando", encaixe: false, autorizadoPor: null, valorTotal: totais.total, pagamentos: [], momentoPagamento: "na_volta", emissaoNota: "",
        lojaSaidaId: "", lojaPagamentoId: "", lojaNotaId: "", localAtual: "loja", historicoLocal: [{ local: "loja", em: Date.now(), por }], fotos: fotosOS,
        observacoes: [{ id: uid("obs"), nome: "SERVIÇO ON LINE", descricao: maiusc(`DESCRIÇÃO DO CLIENTE (${codigo}): ` + aprov.map((it: any, i: number) => `PEÇA ${i + 1} — ${fab ? "" : (it.servicoNome || it.servico) + ": "}${it.descricao || ""}${it.metal ? " · " + it.metal : ""}${it.medida ? " · medida " + it.medida : ""}`).join(" | ")).slice(0, 1500), criadoEm: Date.now(), notificarPara: [], fotos: [], travada: true }],   // R-191: texto do cliente, a vendedora não edita (pode escrever outras)
        infoInterna: [`GERADA PELO SERVIÇO ON LINE (${codigo}) — CIENTE DE ${por}`, totais.absorvido > 0 ? `FRETE ABSORVIDO PELA LOJA: ${fmtMoney(totais.absorvido)}${totais.gratis ? " (FRETE GRÁTIS)" : ""}${totais.reembolso ? " · REEMBOLSO ENVIO " + fmtMoney(totais.reembolso) : ""}` : "",
          p.orcamento.obsInterna ? "OBS ORÇAMENTO: " + maiusc(p.orcamento.obsInterna) : "", ...aprov.map((it: any, i: number) => it.orcamento.obsInterna ? `PEÇA ${i + 1} INTERNO: ${maiusc(it.orcamento.obsInterna)}` : "")].filter(Boolean).join("\n"),
        creditoUsado: 0, fiadoDebitoId: null, criadoEm: Date.now(), codigoVia, itens: itensOS, origem: "reforma", reformaId: row.id, reformaCodigo: codigo,
      };
      const { error: eIns } = await admin.from("ordens_servico").insert({ id: order.id, payload: order, updated_at: new Date().toISOString() }); if (eIns) throw eIns;
      const clienteId = await garantirCliente(p);
      p.os = { id: order.id, codigoVia, lojaId, serviceTypeId: st.id, serviceTypeName: st.nome || "", data, em: Date.now(), por, clienteId, totais, vendedora: order.vendedora };
      p.responsavel = { id: user.id, nome: order.vendedora, em: Date.now(), cientePor: por };   // v6: quem deu o ciente assume a venda e o acompanhamento
      if (!fab && p.entrega?.modo === "correios" && !p.custodia?.entrada) p.envioCliente = p.envioCliente || { reverso: "", rastreio: "" };
      p.status = STATUS.OS_GERADA;
      evento(p, "ciente", por, `${order.vendedora} assumiu · via ${codigoVia} · ${aprov.length} peça(s) · ${fmtMoney(totais.total)} · previsão ${data}`);
      await salvarPedido(row, p);
      return json({ ok: true, os: p.os });
    }
    if (op === "checkout") {
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload;
      if (ehFab(p)) { if (!p.os) return json({ error: "Dê o ciente (gere a via) antes." }, 400); p.custodia = p.custodia || {}; }   // v6: fabricação não tem entrada de peça
      else if (!p.custodia?.entrada) return json({ error: "Faça o check-in de entrada antes." }, 400);
      if (p.custodia?.saida) return json({ error: "Check-out já registrado." }, 400);
      const alvo = p.aceite ? itensAprovados(p) : p.itens; const itensIn: any[] = Array.isArray(params.itens) ? params.itens : [];
      for (let i = 0; i < alvo.length; i++) {
        const inp = itensIn.find((x: any) => String(x.id) === alvo[i].id) || {};
        if (!(num(inp.peso) > 0)) return json({ error: `Peso de saída obrigatório na peça ${i + 1}.` }, 400);
        if (!Array.isArray(inp.fotos) || !inp.fotos.length) return json({ error: `Fotografe a peça ${i + 1} pronta — a foto é obrigatória.` }, 400);
      }
      for (let i = 0; i < alvo.length; i++) {
        const it = alvo[i]; const inp = itensIn.find((x: any) => String(x.id) === it.id);
        it.custodia = it.custodia || { entrada: null, saida: null };
        it.custodia.saida = { peso: Math.round(num(inp.peso) * 1000) / 1000, lacre: maiusc(inp.lacre), observacoes: String(inp.observacoes || "").trim().slice(0, 400), fotos: await subirFotos(row.id, "saida_" + (i + 1), inp.fotos, por), em: Date.now(), por };
      }
      p.custodia.saida = { em: Date.now(), por, observacoes: String(params.observacoes || "").trim().slice(0, 600) };
      p.status = STATUS.PRONTO;
      evento(p, "checkout", por, alvo.map((it: any, i: number) => `peça ${i + 1}: ${it.custodia.saida.peso} g`).join(" | "));
      await salvarPedido(row, p);
      return json({ ok: true });
    }
    if (op === "postar") {
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload;
      if (p.status !== STATUS.PRONTO) return json({ error: "Registre o check-out antes de postar." }, 400);
      const rastreio = maiusc(params.rastreio); if (rastreio.length < 8) return json({ error: "Informe o código de rastreio." }, 400);
      if (!Array.isArray(params.fotos) || !params.fotos.length) return json({ error: "Fotografe o comprovante de postagem." }, 400);
      p.postagem = { rastreio, servico: String(params.servico || p.orcamento?.frete?.volta?.servico || "").toUpperCase(), valorPago: num(params.valorPago) > 0 ? round2(num(params.valorPago)) : null, fotos: await subirFotos(row.id, "postagem", params.fotos, por, 4), em: Date.now(), por };
      p.status = STATUS.ENVIADO;
      evento(p, "postado", por, `Correios ${p.postagem.servico} · rastreio ${rastreio}`);
      await salvarPedido(row, p);
      return json({ ok: true });
    }
    if (op === "entregar") {
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload;
      if (p.status !== STATUS.PRONTO && p.status !== STATUS.ENVIADO) return json({ error: "Registre o check-out (peso de saída) antes da entrega." }, 400);
      p.custodia = p.custodia || {};
      p.custodia.entrega = { em: Date.now(), por, modo: p.status === STATUS.ENVIADO ? "correios" : "loja", recebidoPor: maiusc(params.recebidoPor || p.cliente.nome), assinatura: typeof params.assinatura === "string" && params.assinatura.startsWith("data:image/png") && params.assinatura.length < 400000 ? params.assinatura : null };
      p.status = STATUS.ENTREGUE;
      evento(p, "entregue", por, `Recebido por ${p.custodia.entrega.recebidoPor}`);
      await salvarPedido(row, p);
      return json({ ok: true });
    }
    if (op === "cancelar") {
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload;
      if ([STATUS.ENTREGUE, STATUS.CANCELADO].includes(p.status)) return json({ error: "Pedido já encerrado." }, 400);
      const motivo = String(params.motivo || "").trim().slice(0, 300); if (!motivo) return json({ error: "Informe o motivo." }, 400);
      const cv = await cancelarViaDoServico(p, user, motivo); if (cv.erro) return json({ error: cv.erro }, 400);   // R-285: cancela a via no PDV/caixa antes
      p.cancelamento = { motivo, em: Date.now(), por, via: p.os?.codigoVia || null, creditoGerado: cv.destino === "credito" ? cv.recebido : 0 }; p.status = STATUS.CANCELADO;
      evento(p, "cancelado", por, motivo + (cv.destino === "credito" ? ` · via ${p.os?.codigoVia} cancelada, ${fmtMoney(cv.recebido || 0)} viraram crédito do cliente` : (p.os?.id ? ` · via ${p.os?.codigoVia} cancelada` : "")));
      await salvarPedido(row, p); return json({ ok: true, via: p.os?.codigoVia || null, credito: cv.destino === "credito" ? cv.recebido : 0 });
    }
    if (op === "registrarEnvioCliente") {   // v6: código reverso (autorização de postagem) e rastreio da peça que o cliente envia
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload;
      if (ehFab(p) || p.entrega?.modo !== "correios") return json({ error: "Este pedido não tem envio do cliente pelos Correios." }, 400);
      const reverso = maiusc(params.reverso).replace(/\s+/g, "").slice(0, 40), rastreio = maiusc(params.rastreio).replace(/\s+/g, "").slice(0, 30);
      if (!reverso && !rastreio) return json({ error: "Informe o código reverso ou o rastreio." }, 400);
      p.envioCliente = { ...(p.envioCliente || {}), reverso: reverso || p.envioCliente?.reverso || "", rastreio: rastreio || p.envioCliente?.rastreio || "", em: Date.now(), por };
      evento(p, "envio_cliente", por, `código reverso ${p.envioCliente.reverso || "—"} · rastreio ${p.envioCliente.rastreio || "—"}`);
      await salvarPedido(row, p);
      return json({ ok: true, falta: faltaEnvioCliente(p) });
    }
    if (op === "listarGrupos") {   // R-394: só a gestão escolhe o grupo do aviso
      if (!gestaoTotal(user)) return json({ error: "Só Diretoria/Gerente escolhe o grupo." }, 403);
      const inst = String(params.instancia || "").trim() || "vilaca";
      try {
        const lista = await evolution(`/group/fetchAllGroups/${encodeURIComponent(inst)}?getParticipants=false`, null, "GET");
        const grupos = (Array.isArray(lista) ? lista : []).map((g: any) => ({ jid: String(g.id || ""), nome: String(g.subject || "") })).filter((g: any) => g.jid.endsWith("@g.us"));
        return json({ ok: true, grupos });
      } catch (e) { console.error("listarGrupos", String(e)); return json({ error: `Não consegui listar os grupos: o chip "${inst}" pode estar desconectado.` }, 502); }
    }
    if (op === "enviarWhatsApp") {
      const texto = String(params.texto || "").trim().slice(0, 3000);
      if (params.id) {
        const row = await getPedido(String(params.id)); if (!row) return json({ error: "Pedido não encontrado." }, 404);
        const p = row.payload;
        const r = await enviarOficial(config, user, row, p, String(params.tipo || "mensagem"));   // v6: número oficial (32) 98830-7617
        evento(p, "whatsapp", por, `${String(params.tipo || "mensagem")}: link do pedido pelo número oficial — ${r.situacao}`);
        await salvarPedido(row, p);
        if (!r.ok && !r.enfileirado) return json({ error: r.erro || "O envio pelo número oficial falhou." }, 502);
        return json({ ok: true, ...r });
      }
      if (!texto) return json({ error: "Mensagem vazia." }, 400);
      if (!gestaoTotal(user)) return json({ error: "Só gestão envia teste." }, 403);
      const r = await enviarWhatsApp(config, rcfg, user, String(params.telefone || ""), texto);
      return json({ ok: true, ...r });
    }
    if (op === "listarInstancias") {
      if (!gestaoTotal(user)) return json({ error: "Só Diretoria/Gerente." }, 403);
      const lista = await evolution("/instance/fetchInstances", null, "GET");
      const out = (Array.isArray(lista) ? lista : []).map((it: any) => ({ nome: it.name || (it.instance && it.instance.instanceName) || "", estado: it.connectionStatus || (it.instance && it.instance.status) || it.state || "", perfil: it.profileName || null })).filter((x: any) => x.nome);
      return json({ ok: true, instancias: out });
    }
    if (op === "preCalcular") {
      // v3: Calculadora de peso — a IA só IDENTIFICA (tipo, modelo, referência, caixas da peça);
      // as medidas em mm são calculadas no navegador pela geometria da referência.
      const apiKey = Deno.env.get("GEMINI_API_KEY");
      if (!apiKey) return json({ error: "GEMINI_API_KEY não configurada no Supabase." }, 503);
      const modelo = Deno.env.get("GEMINI_VISION_MODEL") || Deno.env.get("GEMINI_TEXT_MODEL") || "gemini-flash-latest";
      const imgs = (Array.isArray(params.imagens) ? params.imagens : []).slice(0, 8);
      if (!imgs.length) return json({ error: "Anexe pelo menos uma foto ou vídeo." }, 400);
      const parts: any[] = [];
      for (let i = 0; i < imgs.length; i++) {
        const m = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i.exec(String(imgs[i] || ""));
        if (!m) return json({ error: `Imagem ${i + 1} inválida.` }, 400);
        if (m[2].length > MAX_FOTO_BYTES * 1.4) return json({ error: `Imagem ${i + 1} grande demais.` }, 400);
        parts.push({ text: `IMAGEM ${i}` });
        parts.push({ inline_data: { mime_type: m[1].replace("jpg", "jpeg"), data: m[2] } });
      }
      const dicas = params.dicas || {};
      const prompt = `Você é um avaliador de joias de uma ourivesaria. Analise as IMAGENS (índices 0 a ${imgs.length - 1}) da MESMA joia.
Dicas já informadas pela vendedora (podem estar vazias): tipo=${dicas.tipo || "?"}, modelo=${dicas.modelo || "?"}.
NÃO tente medir em milímetros. Sua tarefa é IDENTIFICAR e LOCALIZAR. Responda SOMENTE um JSON, sem texto fora dele, neste formato:
{
 "tipo": "2D" ou "3D" (2D = joia plana/chapa de espessura uniforme; 3D = com relevo, volume, aro com cabeça),
 "modelo": "anel" | "brinco" | "pingente" | "cordao" | "pulseira" | "outro",
 "confianca": número de 0 a 1,
 "referencia": { "encontrada": true/false, "tipo": "moeda_1_real" | "moeda_50_centavos" | "moeda_25_centavos" | "moeda_10_centavos" | "moeda_5_centavos" | "moeda_1_centavo" | "cartao" | "regua" | "outro" | null, "imagem": índice ou null, "box": [ymin, xmin, ymax, xmax] normalizado 0-1000 ou null },
 "pecaFrente": { "imagem": índice, "box": [ymin, xmin, ymax, xmax] } ou null (vista de frente, a de maior área visível),
 "pecaLado": { "imagem": índice, "box": [ymin, xmin, ymax, xmax] } ou null (vista lateral/de perfil, mostrando a espessura),
 "atributos": { "oco": true/false/null, "vazado": "nada"|"pouco"|"muito"|null, "pedras": número ou null, "formato": "redondo"|"oval"|"retangular"|"irregular"|null, "temCabeca": true/false/null, "perfilAro": "reto"|"abaulado"|"meiaCana"|null, "malha": "cartier"|"grumet"|"veneziana"|"piastrine"|"baiano"|"corda"|"rabo_de_rato"|"singapura"|"outra"|null, "fecho": "integrado"|"boia"|"lagosta"|"gaveta"|"canhao"|null },
 "solicitar": lista com zero ou mais de: "calibracao" (há referência mas não é moeda/cartão conhecido, ou está distorcida), "foto_referencia" (não há objeto de referência), "foto_lateral" (falta vista de lado para a espessura), "tudo" (imagens inúteis: borradas, peça cortada, sem a joia),
 "mensagem": "orientação curta em português para a vendedora (máx. 2 frases)"
}
As caixas devem envolver justo o objeto (só a joia, sem sombra). Se a referência for uma moeda, a caixa envolve a moeda inteira.`;
      parts.unshift({ text: prompt });
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
        method: "POST", headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts }], generationConfig: { temperature: 0.1, responseMimeType: "application/json" } }),
      });
      if (!res.ok) { const t = await res.text().catch(() => ""); return json({ error: `IA indisponível (${res.status}): ${t.slice(0, 200)}` }, 502); }
      const data = await res.json();
      const texto = (data?.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || "").join("").replace(/```json|```/g, "").trim();
      let analise: any = null;
      try { analise = JSON.parse(texto); } catch { return json({ error: "A IA respondeu fora do formato. Tente de novo.", bruto: texto.slice(0, 300) }, 502); }
      const box = (b: any) => Array.isArray(b) && b.length === 4 && b.every((n: any) => Number.isFinite(Number(n))) ? b.map((n: any) => Math.max(0, Math.min(1000, Number(n)))) : null;
      const idx = (n: any) => Number.isInteger(Number(n)) && Number(n) >= 0 && Number(n) < imgs.length ? Number(n) : null;
      const vista = (v: any) => v && idx(v.imagem) !== null && box(v.box) ? { imagem: idx(v.imagem), box: box(v.box) } : null;
      const r = analise.referencia || {};
      const out = {
        tipo: ["2D", "3D"].includes(analise.tipo) ? analise.tipo : null,
        modelo: ["anel", "brinco", "pingente", "cordao", "pulseira", "outro"].includes(analise.modelo) ? analise.modelo : null,
        confianca: Math.max(0, Math.min(1, Number(analise.confianca) || 0)),
        referencia: { encontrada: !!r.encontrada, tipo: r.tipo || null, imagem: idx(r.imagem), box: box(r.box) },
        pecaFrente: vista(analise.pecaFrente), pecaLado: vista(analise.pecaLado),
        atributos: analise.atributos && typeof analise.atributos === "object" ? analise.atributos : {},
        solicitar: (Array.isArray(analise.solicitar) ? analise.solicitar : []).filter((s: any) => ["calibracao", "foto_referencia", "foto_lateral", "tudo"].includes(s)),
        mensagem: String(analise.mensagem || "").slice(0, 300),
      };
      return json({ ok: true, analise: out, modelo });
    }
    if (op === "buscarClientes") {
      const termo = String(params.termo || "").trim().replace(/[,()"'%]/g, " ").replace(/\s+/g, " ").slice(0, 60); if (termo.length < 2) return json({ ok: true, clientes: [] });
      const dig = onlyDigits(termo);
      const filtro = dig.length >= 4 ? `payload->>telefone.ilike.%${dig.slice(-8, -4)}%${dig.slice(-4)}%,payload->>nome.ilike.%${termo}%` : `payload->>nome.ilike.%${termo}%,payload->>email.ilike.%${termo}%`;
      const { data, error } = await admin.from("clientes_cadastro").select("id,payload").or(filtro).limit(12); if (error) throw error;
      return json({ ok: true, clientes: (data || []).map((r: any) => ({ id: r.id, nome: r.payload?.nome || "", telefone: r.payload?.telefone || "", email: r.payload?.email || "" })) });
    }
    if (op === "cadastrarCliente") {
      const nome = maiusc(params.nome).slice(0, 80); const tel = onlyDigits(params.telefone); const email = String(params.email || "").trim().toLowerCase().slice(0, 120);
      if (nome.length < 3) return json({ error: "Informe o nome do cliente." }, 400);
      if (tel.length !== 10 && tel.length !== 11) return json({ error: "Telefone inválido (DDD + número)." }, 400);
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "E-mail inválido." }, 400);
      const { data: ach } = await admin.from("clientes_cadastro").select("id,payload").ilike("payload->>telefone", `%${tel.slice(-8, -4)}%${tel.slice(-4)}%`).limit(10);
      const existe = (ach || []).find((c: any) => onlyDigits(c.payload?.telefone) === tel);
      if (existe) {
        // já cadastrado: só completa o e-mail se estiver vazio — nunca sobrescreve dado existente
        if (email && !existe.payload?.email) { const pl = { ...existe.payload, email }; await admin.from("clientes_cadastro").update({ payload: pl }).eq("id", existe.id); existe.payload = pl; }
        return json({ ok: true, jaExistia: true, cliente: { id: existe.id, nome: existe.payload?.nome || "", telefone: existe.payload?.telefone || "", email: existe.payload?.email || "" } });
      }
      const id = uid("cli_"); const cli = { id, nome, telefone: fmtTel(tel), email, cpf: "", criadoEm: Date.now(), origem: "reforma" };
      const { error } = await admin.from("clientes_cadastro").insert({ id, payload: cli }); if (error) throw error;
      return json({ ok: true, cliente: { id, nome, telefone: cli.telefone, email } });
    }
    if (op === "enviarEstimativa") {
      const canal = String(params.canal || ""); if (!["whatsapp", "email"].includes(canal)) return json({ error: "Canal inválido." }, 400);
      const { data: cr } = await admin.from("clientes_cadastro").select("id,payload").eq("id", String(params.clienteId || "")).maybeSingle();
      if (!cr) return json({ error: "Escolha ou cadastre o cliente." }, 400);
      const texto = String(params.texto || "").trim().slice(0, 4000); if (!texto) return json({ error: "Estimativa vazia." }, 400);
      let fotos: any[] = fotosDeDataUrls(params.fotos);
      let est: any = null;
      if (params.estimativaId) { const { data: er } = await admin.from("reforma_estimativas").select("*").eq("id", String(params.estimativaId)).maybeSingle(); est = er || null; }
      if (!fotos.length && est && Array.isArray(params.fotosIdx)) {
        for (const i of params.fotosIdx.slice(0, 3)) { const f = (est.payload?.fotos || [])[Number(i)]; if (f && f.path) { const b = await fotoStorageB64(f.path); if (b) fotos.push(b); } }
      }
      const registrarEnvio = async (para: string) => { if (!est) return; const pl = est.payload || {}; pl.envios = [...(pl.envios || []), { canal, em: Date.now(), por, para }]; await admin.from("reforma_estimativas").update({ payload: pl, updated_at: new Date().toISOString() }).eq("id", est.id); };
      if (canal === "email") {
        const to = String(cr.payload?.email || "").trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return json({ error: "Este cliente não tem e-mail cadastrado." }, 400);
        const html = String(params.html || "").slice(0, 60000) || `<pre>${texto.replace(/</g, "&lt;")}</pre>`;
        const id = await enviarEmailHtml(to, String(params.assunto || "Estimativa — Vilaça Joias").slice(0, 150), html, texto, fotos);
        await registrarEnvio(to);
        return json({ ok: true, canal, para: to, id });
      }
      const d = onlyDigits(cr.payload?.telefone); if (d.length < 10) return json({ error: "Este cliente não tem telefone válido." }, 400);
      const numero = d.startsWith("55") && d.length >= 12 ? d : "55" + d; const instancia = instanciaPadrao(config, rcfg);
      for (let i = 0; i < fotos.length; i++) await enviarFotoWhatsApp(instancia, numero, fotos[i], i);
      const r = await enviarWhatsApp(config, rcfg, user, numero, texto);
      await registrarEnvio(cr.payload?.telefone || numero);
      return json({ ok: true, canal, para: cr.payload?.telefone, fotos: fotos.length, instancia: r.instancia });
    }
    if (op === "salvarEstimativa") {
      const dados = params.dados && typeof params.dados === "object" ? params.dados : null;
      if (!dados || !dados.resultado || !(Number(dados.resultado.central) > 0)) return json({ error: "Calcule o peso antes de salvar." }, 400);
      if (JSON.stringify(dados).length > 150000) return json({ error: "Estimativa grande demais para salvar." }, 400);
      const { fotos: _f, envios: _e, pesoReal: _p, id: _i, codigo: _c, criadoEm: _ce, por: _po, ...limpo } = dados;
      const novasFotos = Array.isArray(params.fotos) && params.fotos.length ? params.fotos.slice(0, 6) : null;
      const cli = dados.cliente && dados.cliente.id ? String(dados.cliente.id) : null;
      if (params.id) {
        const { data: row, error } = await admin.from("reforma_estimativas").select("*").eq("id", String(params.id)).maybeSingle(); if (error) throw error;
        if (!row) return json({ error: "Estimativa não encontrada." }, 404);
        const ant = row.payload || {}; let fotos = ant.fotos || [];
        if (novasFotos) { fotos = await subirFotos(row.id, "estimativa", novasFotos, por, 6); if ((ant.fotos || []).length) await admin.storage.from(BUCKET).remove(ant.fotos.map((f: any) => f.path).filter(Boolean)); }
        const payload = { ...limpo, id: row.id, codigo: codigoEst(row.numero), criadoEm: ant.criadoEm, por: ant.por, atualizadoEm: Date.now(), atualizadoPor: por, fotos, envios: ant.envios || [], pesoReal: ant.pesoReal || null };
        const { error: eu } = await admin.from("reforma_estimativas").update({ payload, cliente_id: cli, updated_at: new Date().toISOString() }).eq("id", row.id); if (eu) throw eu;
        return json({ ok: true, id: row.id, codigo: payload.codigo, atualizada: true });
      }
      const id = uid("est_"); const lojaId = params.lojaId ? String(params.lojaId) : null;
      const { data: ins, error: ei } = await admin.from("reforma_estimativas").insert({ id, cliente_id: cli, loja_id: lojaId, payload: {} }).select("numero").single(); if (ei) throw ei;
      let fotos: any[] = []; try { if (novasFotos) fotos = await subirFotos(id, "estimativa", novasFotos, por, 6); } catch (e) { console.error("fotos estimativa", e); }
      const payload = { ...limpo, id, codigo: codigoEst(ins.numero), criadoEm: Date.now(), por, fotos, envios: [], pesoReal: null };
      const { error: eu } = await admin.from("reforma_estimativas").update({ payload, updated_at: new Date().toISOString() }).eq("id", id); if (eu) throw eu;
      return json({ ok: true, id, codigo: payload.codigo });
    }
    if (op === "listarEstimativas") {
      let q = admin.from("reforma_estimativas").select("id,numero,cliente_id,loja_id,created_at,payload").order("created_at", { ascending: false }).limit(300);
      if (params.de) q = q.gte("created_at", params.de + "T00:00:00-03:00");
      if (params.ate) q = q.lte("created_at", params.ate + "T23:59:59-03:00");
      if (params.clienteId) q = q.eq("cliente_id", String(params.clienteId));
      const { data, error } = await q; if (error) throw error;
      const busca = String(params.busca || "").trim().toUpperCase(); const bd = onlyDigits(busca);
      const lista = (data || []).filter((r: any) => podeVerLoja(r.loja_id) || !r.loja_id).map(resumoEstimativa).filter((e: any) => !busca || e.codigo.includes(busca) ||
        String(e.cliente?.nome || "").toUpperCase().includes(busca) || (bd.length >= 4 && onlyDigits(e.cliente?.telefone).includes(bd)) || String(e.modeloNome).toUpperCase().includes(busca));
      return json({ ok: true, estimativas: lista });
    }
    if (op === "obterEstimativa") {
      const { data: row, error } = await admin.from("reforma_estimativas").select("*").eq("id", String(params.id || "")).maybeSingle(); if (error) throw error;
      if (!row) return json({ error: "Estimativa não encontrada." }, 404);
      const p = row.payload || {};
      return json({ ok: true, estimativa: { ...p, codigo: codigoEst(row.numero), fotos: await assinarFotos(p.fotos || []) } });
    }
    if (op === "registrarPesoReal") {
      const { data: row, error } = await admin.from("reforma_estimativas").select("*").eq("id", String(params.id || "")).maybeSingle(); if (error) throw error;
      if (!row) return json({ error: "Estimativa não encontrada." }, 404);
      const v = num(params.peso); const p = row.payload || {};
      p.pesoReal = v > 0 ? { valor: Math.round(v * 1000) / 1000, em: Date.now(), por } : null;
      const { error: eu } = await admin.from("reforma_estimativas").update({ payload: p, updated_at: new Date().toISOString() }).eq("id", row.id); if (eu) throw eu;
      return json({ ok: true, pesoReal: p.pesoReal });
    }
    if (op === "excluirEstimativa") {
      if (!gestaoTotal(user)) return json({ error: "Só Diretoria/Gerente exclui estimativas." }, 403);
      const { data: row } = await admin.from("reforma_estimativas").select("payload").eq("id", String(params.id || "")).maybeSingle();
      if (!row) return json({ error: "Estimativa não encontrada." }, 404);
      const paths = (row.payload?.fotos || []).map((f: any) => f.path).filter(Boolean); if (paths.length) await admin.storage.from(BUCKET).remove(paths);
      const { error } = await admin.from("reforma_estimativas").delete().eq("id", String(params.id)); if (error) throw error;
      return json({ ok: true });
    }
    if (op === "salvarConfig") {
      if (!gestaoTotal(user)) return json({ error: "Só Diretoria/Gerente altera a configuração." }, 403);
      const novo = params.config && typeof params.config === "object" ? params.config : null; if (!novo) return json({ error: "Config inválida." }, 400);
      const { error } = await admin.from("reforma_config").upsert({ id: "config", payload: novo, updated_at: new Date().toISOString() }); if (error) throw error;
      return json({ ok: true });
    }
    if (op === "salvarSegredos") {
      if (!gestaoTotal(user)) return json({ error: "Só Diretoria/Gerente." }, 403);
      const atual = await loadReformaRow("segredos");
      const novo = { ...atual };
      for (const k of ["correiosUsuario", "correiosCodigoAcesso", "correiosCartao"]) if (params[k] !== undefined && String(params[k]).trim() !== "") novo[k] = String(params[k]).trim();
      if (params.limparCorreios) { delete novo.correiosUsuario; delete novo.correiosCodigoAcesso; delete novo.correiosCartao; }
      __correiosToken = null;
      const { error } = await admin.from("reforma_config").upsert({ id: "segredos", payload: novo, updated_at: new Date().toISOString() }); if (error) throw error;
      return json({ ok: true, correios: !!(novo.correiosUsuario && novo.correiosCodigoAcesso && novo.correiosCartao) });
    }
    return json({ error: "op desconhecida: " + op }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as any)?.message || e) }, 500);
  }
});
