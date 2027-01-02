// fiado-cobranca v1 (18/12/2026, R-384): aviso diário no WhatsApp das parcelas de fiado/pendura liberadas com autorização.
// Regra (Felipe): o cliente recebe mensagem no DIA do vencimento de cada parcela; se não pagar, depois de 2 dias passa a
// receber todo dia a mesma mensagem, até pagar. Pagamento é lançado em Cadastro › Clientes › Fiado (valorPago do débito).
// Só envia com o modelo "fiado_cobranca" APROVADO pela Meta (tela Modelos WhatsApp). Exceção (10) do AGENTS.md.
// Ops: liberacao_ver {t} / liberacao_responder {t, sim} (públicos, R-385: link assinado do aprovador → liberar.html) | cartao {t} (público, link assinado do cliente → fiado.html) | enviar {} (cron, x-cron-token) | criar_modelo {} (cron token: manda o modelo à Meta) | status {} (cron token: o que sairia hoje, sem enviar).
import { createClient } from "jsr:@supabase/supabase-js@2.119.0";
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-token", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const G = "https://graph.facebook.com/v21.0";
const CHAVE = "fiado_cobranca";
const TIPO = "fiado_cobranca";
const LINK_DIAS = 45;   // o link do cartão vale 45 dias; cada aviso manda um novo
const BASE_CARTAO = "https://vilaca.app/fiado.html?t=";
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const brl = (n: number) => "R$ " + r2(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtData = (iso: string) => String(iso || "").split("-").reverse().join("/");
const fone8 = (t: string) => String(t || "").replace(/[^0-9]/g, "").slice(-8);
const fmtBR = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
const hoje = () => fmtBR.format(new Date());
function difDias(a: string, b: string) { const f = (s: string) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((f(b) - f(a)) / 86400000); }
function primeiroNome(n: string) { const p = String(n || "").trim().split(/\s+/)[0] || ""; return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : ""; }
function normalizaTelefone(t: string): string | null {
  let d = String(t || "").replace(/[^0-9]/g, "");
  if (d.length === 13 && d.startsWith("55")) d = d.slice(2);
  if (d.length !== 11) return null;
  if (Number(d.slice(0, 2)) < 11 || d[2] !== "9") return null;
  return "55" + d;
}
function somaDias(iso: string, n: number) { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }
async function hmac(dado: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("fiado-cartao|" + Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(dado)));
  return Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}
const tokenDe = async (id: string) => { const exp = somaDias(hoje(), LINK_DIAS).replace(/-/g, ""); return id + "." + exp + "." + (await hmac(id + "|" + exp)); };
async function idDoToken(t: string): Promise<string | null> {
  const [id, exp, sig] = String(t || "").split(".");
  if (!id || !/^pd_[A-Za-z0-9]{4,40}$/.test(id) || !/^\d{8}$/.test(exp || "") || exp < hoje().replace(/-/g, "")) return null;
  const ok = await hmac(id + "|" + exp);
  if (!sig || sig.length !== ok.length) return null;
  let d = 0; for (let k = 0; k < ok.length; k++) d |= sig.charCodeAt(k) ^ ok.charCodeAt(k);
  return d === 0 ? id : null;
}
/** Cartão do cliente (fiado.html): compra, total, parcelas pagas e que faltam. Público, só com o link assinado. */
async function cartao(t: string) {
  const id = await idDoToken(t);
  if (!id) return { ok: false };
  const { data: pd } = await admin.from("fiado_penduras").select("*").eq("id", id).maybeSingle();
  if (!pd || pd.status === "cancelada") return { ok: false };
  const dd = await debitoDe(pd);
  const dia = hoje();
  const valor = r2(pd.valor);
  const aberto = pd.status === "quitada" ? 0 : Math.min(valor, dd && dd.debito ? Math.max(0, r2((Number(dd.debito.valor) || 0) - (Number(dd.debito.valorPago) || 0))) : 0);
  let resto = r2(valor - aberto);
  const parcelas = (Array.isArray(pd.parcelas) ? pd.parcelas : []).map((p: any) => {
    const v = r2(p.valor), ve = String(p.vence), pago = Math.min(v, resto); resto = r2(resto - pago);
    const situacao = pago >= v - 0.009 ? "paga" : pago > 0.009 ? "parcial" : ve < dia ? "atraso" : ve === dia ? "hoje" : "aberta";
    return { n: p.n, valor: v, vence: ve, pago: r2(pago), situacao, atrasada: ve < dia, hoje: ve === dia };
  });
  const t2 = pd.via_tipo === "pedido" ? "ordens_servico" : "vendas_pdv";
  const { data: via } = await admin.from(t2).select("payload").eq("id", pd.via_id).maybeSingle();
  const vp = (via && via.payload) || {};
  let loja = "";
  try { const { data: cf } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); const l = ((cf && cf.payload && cf.payload.lojas) || []).find((x: any) => x && x.id === pd.loja_id); loja = l ? String(l.nomePublico || l.nomeFantasia || l.nome || "") : ""; } catch (_) {}
  return { ok: true, nome: primeiroNome(pd.cliente_nome || ""), via: pd.via_codigo || "", loja, dataCompra: String(vp.data || pd.criado_em || "").slice(0, 10),
    totalVenda: r2(vp.valorTotal || valor), valor, pago: r2(valor - aberto), falta: r2(aberto), quitada: aberto <= 0.009, forma: pd.forma_prevista || "", parcelas };
}
/** Mesma conta do db-gateway (situacaoPendura): o pago do débito quita as parcelas em ordem. */
function situacao(pd: any, debito: any, dia: string) {
  const valor = r2(pd.valor);
  const aberto = Math.min(valor, debito ? Math.max(0, r2((Number(debito.valor) || 0) - (Number(debito.valorPago) || 0))) : 0);
  let pago = r2(valor - aberto);
  let atrasoDesde: string | null = null, venceHoje: any = null, primeiraAberta: any = null;
  for (const p of (Array.isArray(pd.parcelas) ? pd.parcelas : [])) {
    const v = r2(p.valor);
    if (pago >= v - 0.009) { pago = r2(pago - v); continue; }
    const falta = r2(v - pago); pago = 0;
    const ve = String(p.vence);
    if (!primeiraAberta) primeiraAberta = { valor: falta, vence: ve };
    if (ve < dia && !atrasoDesde) atrasoDesde = ve;
    if (ve === dia && !venceHoje) venceHoje = { valor: falta, vence: ve };
  }
  return { aberto, atrasoDesde, venceHoje, primeiraAberta, quitada: aberto <= 0.009 };
}
async function debitoDe(pd: any): Promise<{ cli: any; debito: any } | null> {
  if (!pd.fiado_debito_id) return null;
  const { data, error } = await admin.from("clientes_cadastro").select("id,payload").contains("payload", { fiadoDebitos: [{ id: pd.fiado_debito_id }] }).limit(1);
  if (error) throw error;   // R-428: falha de leitura não é "débito não existe"
  const c = data && data[0];
  if (!c) return null;
  return { cli: c, debito: (c.payload.fiadoDebitos || []).find((x: any) => x && x.id === pd.fiado_debito_id) || null };
}
async function viaCancelada(pd: any): Promise<boolean> {
  const t = pd.via_tipo === "pedido" ? "ordens_servico" : "vendas_pdv";
  const { data, error } = await admin.from(t).select("payload").eq("id", pd.via_id).maybeSingle();
  if (error) throw error;   // R-428
  if (!data) return true;
  const p = data.payload || {};
  return p.cancelada === true || /cancel/i.test(String(p.status || ""));
}
async function enviaMensagem(modelo: string, numero: string, vars: string[], token?: string) {
  const tk = Deno.env.get("WHATSAPP_CLOUD_TOKEN"), pid = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  if (!tk || !pid) return { ok: false, erro: "API oficial sem token/ID", parar: true };
  try {
    const r = await fetch(`${G}/${pid}/messages`, { method: "POST", headers: { Authorization: `Bearer ${tk}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ messaging_product: "whatsapp", to: numero, type: "template", template: { name: modelo, language: { code: "pt_BR" }, components: [
        { type: "body", parameters: vars.map((x) => ({ type: "text", text: x })) },
        ...(token ? [{ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: token }] }] : [])] } }) });
    const j: any = await r.json().catch(() => ({}));
    const ok = r.ok && !!(j && j.messages && j.messages[0]);
    const e = j && j.error;
    return { ok, erro: ok ? "" : `Meta: ${e ? (String(e.code || "") + " " + String(e.message || "").slice(0, 160)) : r.status}`, parar: r.status === 401 || (e && e.code === 190) };
  } catch (_) { return { ok: false, erro: "Falha de conexão com a Meta" }; }
}
/** Status do modelo na Meta (pelo nome ativo em meta_modelos) e acerto da linha. */
async function metaStatus(nome: string): Promise<{ status: string; categoria: string; motivo: string } | null> {
  const tk = Deno.env.get("WHATSAPP_CLOUD_TOKEN"), waba = Deno.env.get("WHATSAPP_WABA_ID");
  if (!tk || !waba) return null;
  try {
    const r = await fetch(`${G}/${waba}/message_templates?name=${nome}&fields=name,status,category,rejected_reason`, { headers: { Authorization: `Bearer ${tk}` }, signal: AbortSignal.timeout(20000) });
    const j: any = await r.json().catch(() => ({}));
    const t = r.ok && Array.isArray(j.data) ? j.data.find((x: any) => x.name === nome) : null;
    return t ? { status: String(t.status), categoria: String(t.category || ""), motivo: String(t.rejected_reason || "") } : { status: "NAO_EXISTE", categoria: "", motivo: "" };
  } catch (_) { return null; }
}
async function sincronizaLinha() {
  const { data: ml } = await admin.from("meta_modelos").select("nome_template,status").eq("chave", CHAVE).maybeSingle();
  if (!ml) return null;
  const m = await metaStatus(ml.nome_template);
  if (m && m.status !== "NAO_EXISTE" && m.status !== ml.status) await admin.from("meta_modelos").update({ status: m.status, ...(m.categoria ? { categoria: m.categoria } : {}), atualizado_em: new Date().toISOString() }).eq("chave", CHAVE);
  return m;
}
/** R-384: envia o modelo (texto da tela Modelos WhatsApp) para a Meta aprovar, uma vez. */
/* R-385: pedido de liberação de fiado — o aprovador escolhido recebe o modelo fiado_liberacao no WhatsApp; os botões abrem
   liberar.html?r=s|n&t=<autId>.<hmac20("fiado-liberar|"+SRK, autId|aprovadorId)>, que mostra o cartão e grava a resposta aqui. */
async function hmacLib(dado: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("fiado-liberar|" + Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(dado)));
  return Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 20);
}
async function autDoToken(t: string): Promise<any> {
  const m = /^(aut_[a-z0-9]{6,30})\.([0-9a-f]{20})$/.exec(String(t || ""));
  if (!m) return null;
  const { data: a } = await admin.from("autorizacoes_remotas").select("*").eq("id", m[1]).eq("acao", "fiado").maybeSingle();
  if (!a || !a.aprovador_id) return null;
  if (await hmacLib(a.id + "|" + a.aprovador_id) !== m[2]) return null;
  return a;
}
function foneFmt(t: string) { const d = String(t || "").replace(/[^0-9]/g, "").replace(/^55(?=[0-9]{10,11}$)/, ""); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d; }
async function liberacaoVer(t: string) {
  let a = await autDoToken(t);
  if (!a) return { ok: false, erro: "Link inválido." };
  if (a.status === "pendente" && new Date(a.expira_em).getTime() < Date.now()) { await admin.from("autorizacoes_remotas").update({ status: "vencida" }).eq("id", a.id).eq("status", "pendente"); a = { ...a, status: "vencida" }; }
  const d = a.detalhe || {};
  let loja = "";
  try { const { data: cf } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); const l = ((cf && cf.payload && cf.payload.lojas) || []).find((x: any) => x && x.id === a.loja_id); loja = l ? String(l.nomePublico || l.nomeFantasia || l.nome || "") : ""; } catch (_) {}
  const total = r2(d.totalVenda) > 0 ? r2(d.totalVenda) : r2(d.valor);
  return { ok: true, status: a.status, aprovador: a.aprovador_nome || "", respondidoPor: a.respondido_por || null, respondidoEm: a.respondido_em || null, expiraEm: a.expira_em, criadoEm: a.criado_em,
    vendedora: d.vendedora || a.solicitante_nome || "", loja, viaTipo: d.viaTipo === "pedido" ? "Pedido" : "Venda", via: d.viaCodigo || "", cliente: d.cliente || "", telefone: foneFmt(d.telefone || ""),
    total, pago: r2(Math.max(0, total - r2(d.valor))), valor: r2(d.valor), forma: d.forma || "", parcelas: Array.isArray(d.parcelas) ? d.parcelas : [] };
}
async function liberacaoResponder(t: string, sim: boolean, req: Request) {
  const a = await autDoToken(t);
  if (!a) return { ok: false, erro: "Link inválido." };
  const { data: up } = await admin.from("autorizacoes_remotas").update({ status: sim ? "aprovada" : "recusada", respondido_por: a.aprovador_nome || null, respondido_por_id: String(a.aprovador_id), respondido_em: new Date().toISOString() })
    .eq("id", a.id).eq("status", "pendente").gt("expira_em", new Date().toISOString()).select("id");
  if (!up || !up.length) { const v = await liberacaoVer(t); return { ...v, ok: false, erro: "Este pedido já não está mais aberto." }; }
  try { await admin.from("auditoria_log").insert({ usuario_id: String(a.aprovador_id), usuario_nome: a.aprovador_nome || null, acao: sim ? "fiado_autorizado" : "fiado_recusado", modulo: "Autorização", tabela: (a.detalhe && a.detalhe.viaTipo) === "pedido" ? "ordens_servico" : "vendas_pdv", registro_id: a.registro_id, resumo: (sim ? "Liberou fiado pelo WhatsApp: " : "Recusou fiado pelo WhatsApp: ") + (a.resumo || ""), detalhe: { autorizacaoId: a.id, via: "whatsapp" }, agente: String(req.headers.get("user-agent") || "").slice(0, 160) }); } catch (_) {}
  return { ...(await liberacaoVer(t)), ok: true };
}
const MODELOS_PERMITIDOS = [CHAVE, "fiado_liberacao"];
async function criarModelo(chave: string = CHAVE) {
  if (!MODELOS_PERMITIDOS.includes(chave)) return { ok: false, erro: "Modelo não permitido." };
  const tk = Deno.env.get("WHATSAPP_CLOUD_TOKEN"), waba = Deno.env.get("WHATSAPP_WABA_ID");
  if (!tk || !waba) return { ok: false, erro: "Faltam as chaves da Meta no servidor." };
  const { data: m } = await admin.from("meta_modelos").select("*").eq("chave", chave).maybeSingle();
  if (!m) return { ok: false, erro: "Modelo não encontrado." };
  const ja = await metaStatus(m.nome_template);
  if (ja && ja.status !== "NAO_EXISTE") { if (chave === CHAVE) await sincronizaLinha(); else await admin.from("meta_modelos").update({ status: ja.status, atualizado_em: new Date().toISOString() }).eq("chave", chave); return { ok: true, jaExistia: true, meta: ja }; }
  const components: any[] = [{ type: "BODY", text: m.corpo, example: { body_text: [m.exemplos] } }];
  for (const c of Array.isArray(m.extras) ? m.extras : []) {
    if (c && c.type === "FOOTER") components.push({ type: "FOOTER", text: c.text });
    if (c && c.type === "BUTTONS") components.push({ type: "BUTTONS", buttons: (c.buttons || []).map((b: any) => ({ type: b.type, text: b.text, url: b.url, example: [String(b.example || b.url).replace(/\{\{\s*1\s*\}\}/, "exemplo")] })) });
  }
  const r = await fetch(`${G}/${waba}/message_templates`, { method: "POST", headers: { Authorization: `Bearer ${tk}`, "Content-Type": "application/json" }, body: JSON.stringify({ name: m.nome_template, language: "pt_BR", category: "UTILITY", components }), signal: AbortSignal.timeout(25000) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || !j.id) { const e = j && j.error; return { ok: false, erro: "A Meta recusou: " + String((e && (e.error_user_msg || e.error_user_title || e.message)) || r.status).slice(0, 400) }; }
  await admin.from("meta_modelos").update({ status: String(j.status || "PENDING"), categoria: String(j.category || "UTILITY"), atualizado_em: new Date().toISOString() }).eq("chave", chave);
  return { ok: true, meta: { status: j.status || "PENDING", categoria: j.category || "UTILITY" } };
}
/** Monta a fila do dia: quem recebe e com qual texto. Também fecha penduras quitadas ou canceladas. */
async function fila(dia: string, gravar: boolean) {
  const out: any[] = [];
  let quitadas = 0, canceladas = 0, adiadas = 0;
  const { data } = await admin.from("fiado_penduras").select("*").eq("status", "ativa").order("criado_em").limit(2000);
  for (const pd of data || []) {
    // R-428: se a leitura do cliente ou da via falhar (queda passageira), a cobrança NÃO é encerrada: fica para a próxima rodada
    let dd: any = null, semVia = false;
    try { dd = await debitoDe(pd); semVia = !dd || !dd.debito || await viaCancelada(pd); } catch (e) { console.error("fiado-cobranca leitura", pd.id, e); adiadas++; continue; }
    if (semVia) {
      if (gravar) await admin.from("fiado_penduras").update({ status: "cancelada", atualizado_em: new Date().toISOString() }).eq("id", pd.id).eq("status", "ativa");
      canceladas++; continue;
    }
    const s = situacao(pd, dd.debito, dia);
    if (s.quitada) {
      if (gravar) await admin.from("fiado_penduras").update({ status: "quitada", atualizado_em: new Date().toISOString() }).eq("id", pd.id).eq("status", "ativa");
      quitadas++; continue;
    }
    let texto = "", parcela: any = null;
    if (s.atrasoDesde && difDias(s.atrasoDesde, dia) >= 2) { parcela = s.primeiraAberta; texto = `Ela está em atraso desde ${fmtData(s.atrasoDesde)}.`; }
    else if (s.venceHoje) { parcela = s.venceHoje; texto = "Ela vence hoje."; }
    if (!parcela) continue;
    out.push({ pd, cli: dd.cli, valor: parcela.valor, vence: parcela.vence, texto });
  }
  return { lista: out, quitadas, canceladas };
}
async function enviar() {
  await sincronizaLinha();   // aprovação da Meta chega aqui sozinha
  const { data: ml } = await admin.from("meta_modelos").select("status,nome_template,categoria,botao_dinamico").eq("chave", CHAVE).maybeSingle();
  const dia = hoje();
  if (!ml || ml.status !== "APPROVED") {
    const f = await fila(dia, true);   // mesmo sem modelo aprovado, fecha as quitadas/canceladas
    return { ok: true, enviados: 0, aguardando: "Modelo na Meta: " + (ml ? ml.status : "não criado"), naFila: f.lista.length, quitadas: f.quitadas, canceladas: f.canceladas };
  }
  const f = await fila(dia, true);
  const ini = Date.now(); let enviados = 0, falhas = 0, semFone = 0, ja = 0, parou = "";
  for (const x of f.lista) {
    if (Date.now() - ini > 45000) { parou = "tempo"; break; }
    const reg = `${x.pd.id}:${dia}`;
    const { data: jaEnv } = await admin.from("disparo_envios").select("id").eq("tipo", TIPO).eq("registro_id", reg).limit(1);
    if (jaEnv && jaEnv.length) { ja++; continue; }
    const numero = normalizaTelefone(x.pd.telefone || (x.cli.payload && x.cli.payload.telefone));
    if (!numero) { semFone++; continue; }
    const r: any = await enviaMensagem(ml.nome_template, numero, [primeiroNome(x.pd.cliente_nome || x.cli.payload.nome) || "cliente", brl(x.valor), fmtData(x.vence), x.texto], ml.botao_dinamico ? await tokenDe(x.pd.id) : undefined);
    if (r.ok) {
      enviados++;
      try { await admin.from("disparo_envios").insert({ fone8: fone8(numero), telefone: numero, loja_id: x.pd.loja_id || null, vendedora: x.pd.vendedora || null, tipo: TIPO, registro_id: reg, origem: "cloud_api", modelo: ml.nome_template, categoria: ml.categoria || "UTILITY" }); } catch (_) {}
      await admin.from("fiado_penduras").update({ ultimo_envio: dia, atualizado_em: new Date().toISOString() }).eq("id", x.pd.id);
    } else { falhas++; if (r.parar) { parou = r.erro; break; } if (falhas >= 5) { parou = "5 falhas: " + r.erro; break; } }
    await espera(1100);
  }
  return { ok: true, dia, naFila: f.lista.length, enviados, falhas, semFone, ja, quitadas: f.quitadas, canceladas: f.canceladas, parou };
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const op = String(body.op || "");
    if (op === "cartao") return json(await cartao(String(body.t || "")));
    if (op === "liberacao_ver") return json(await liberacaoVer(String(body.t || "")));
    if (op === "liberacao_responder") return json(await liberacaoResponder(String(body.t || ""), body.sim === true, req));
    const { data: sg } = await admin.from("atendimento_segredos").select("valor").eq("chave", "MARKETING_CRON_TOKEN").maybeSingle();
    if (!sg || !sg.valor || req.headers.get("x-cron-token") !== sg.valor) return json({ error: "não autorizado" }, 401);
    if (op === "enviar") return json(await enviar());
    if (op === "criar_modelo") return json(await criarModelo(String(body.chave || CHAVE)));
    if (op === "status") {
      const { data: ml } = await admin.from("meta_modelos").select("status,nome_template").eq("chave", CHAVE).maybeSingle();
      const f = await fila(hoje(), false);
      return json({ ok: true, modelo: ml, naFila: f.lista.length, quitadas: f.quitadas, canceladas: f.canceladas });
    }
    return json({ error: "operação desconhecida" }, 400);
  } catch (e) { console.error("fiado-cobranca", e); return json({ ok: false, erro: String(e) }, 200); }
});
