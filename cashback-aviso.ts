// cashback-aviso v1 (26/11/2026): aviso automático de cashback a vencer (15 dias antes) pela API oficial da Meta + dados do cartão público.
// Ops: cartao {t} (público, token do cliente) | enviar {} (cron, x-cron-token) | testar {telefone, cliente_id?} (cron token) | criar_modelo {} (cron token) | status {} (cron token).
// Token do cartão = <clienteId>.<HMAC-SHA256(id, service_role) 16 hex>. O cartão mostra só o primeiro nome, valores, vias e datas.
// R-383 (18/12/2026): o link passa a VENCER. Token novo = <clienteId>.<AAAAMMDD validade>.<HMAC(id|validade)>, vale LINK_DIAS dias a partir do envio.
// Os links antigos (sem validade, já mandados no WhatsApp) valem até LEGADO_ATE e depois param.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.119.0";
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-token", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const G = "https://graph.facebook.com/v21.0";
const CHAVE = "cashback_aviso";
const NOME_MODELO = "cashback_vencimento_v1";
const DIAS_AVISO = 15;
const LINK_DIAS = 45;              // R-383: validade do link novo (o aviso sai 15 dias antes do vencimento; sobra folga)
const LEGADO_ATE = "2027-01-31";   // R-383: links antigos, sem validade, param de abrir depois desta data
const BASE_CARTAO = "https://vilaca.app/cashback.html?t=";
const CORPO = "Olá, {{1}}.\n\nInformamos que {{2}} do seu cashback na Vilaça Joias vence em {{3}}, daqui a 15 dias.\n\nSaldo total de cashback disponível: {{4}}.\n\nO cashback pode ser usado como forma de pagamento em compras ou serviços, em qualquer loja, até o limite de 50% do valor. Venha escolher sua joia.\n\nMais detalhes e uma simulação de compra estão no botão abaixo.";
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const brl = (n: number) => "R$ " + r2(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtData = (iso: string) => String(iso || "").split("-").reverse().join("/");
const fone8 = (t: string) => String(t || "").replace(/[^0-9]/g, "").slice(-8);
const fmtBR = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
const hoje = () => fmtBR.format(new Date());
function somaDias(iso: string, n: number) { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }
function difDias(a: string, b: string) { const f = (s: string) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((f(b) - f(a)) / 86400000); }
function primeiroNome(n: string) { const p = String(n || "").trim().split(/\s+/)[0] || ""; return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : ""; }
function normalizaTelefone(t: string): string | null {
  let d = String(t || "").replace(/[^0-9]/g, "");
  if (d.length === 13 && d.startsWith("55")) d = d.slice(2);
  if (d.length !== 11) return null;
  if (Number(d.slice(0, 2)) < 11 || d[2] !== "9") return null;
  return "55" + d;
}
async function hmac(id: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("cashback-cartao|" + Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(id)));
  return Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}
const tokenDe = async (id: string) => { const exp = somaDias(hoje(), LINK_DIAS).replace(/-/g, ""); return id + "." + exp + "." + (await hmac(id + "|" + exp)); };
async function idDoToken(t: string): Promise<string | null> {
  const partes = String(t || "").split(".");
  let id = "", sig = "", dado = "";
  if (partes.length === 3) {
    const exp = partes[1];
    if (!/^\d{8}$/.test(exp) || exp < hoje().replace(/-/g, "")) return null;   // R-383: link vencido
    id = partes[0]; sig = partes[2]; dado = id + "|" + exp;
  } else if (partes.length === 2) {
    if (hoje() > LEGADO_ATE) return null;   // R-383: link antigo (sem validade)
    id = partes[0]; sig = partes[1]; dado = id;
  } else return null;
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(id)) return null;
  const ok = await hmac(dado);
  if (sig.length !== ok.length) return null;
  let d = 0; for (let k = 0; k < ok.length; k++) d |= sig.charCodeAt(k) ^ ok.charCodeAt(k);
  return d === 0 ? id : null;
}
const lotesDe = (p: any): any[] => (p && p.cashback && Array.isArray(p.cashback.lotes)) ? p.cashback.lotes : [];
const ativo = (l: any, d: string) => !l.estornado && (Number(l.saldo) || 0) > 0.004 && String(l.ativaEm) <= d && d <= String(l.expiraEm);
async function lojas(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  try { const { data: cf } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); for (const l of ((cf && cf.payload && cf.payload.lojas) || [])) if (l && l.id) out[l.id] = String(l.nomePublico || l.nomeFantasia || l.nome || ""); } catch (_) {}
  return out;
}
async function cartao(t: string) {
  const id = await idDoToken(t);
  if (!id) return { ok: false, erro: "link" };
  const { data: c } = await admin.from("clientes_cadastro").select("payload").eq("id", id).maybeSingle();
  if (!c || !c.payload) return { ok: false, erro: "link" };
  const d = hoje();
  const L = lotesDe(c.payload).filter((l) => ativo(l, d)).sort((a, b) => String(a.expiraEm).localeCompare(String(b.expiraEm)));
  const nomes = await lojas();
  const total = r2(L.reduce((a, l) => a + (Number(l.saldo) || 0), 0));
  const prox = L.length ? String(L[0].expiraEm) : "";
  const venc = r2(L.filter((l) => l.expiraEm === prox).reduce((a, l) => a + (Number(l.saldo) || 0), 0));
  return { ok: true, nome: primeiroNome(c.payload.nome), hoje: d, total, venc, vencData: prox, dias: prox ? difDias(d, prox) : null,
    lotes: L.map((l) => ({ via: String(l.via || ""), loja: nomes[l.loja] || "", valor: r2(l.saldo), geradoEm: String(l.geradoEm || ""), expiraEm: String(l.expiraEm) })) };
}
async function metaStatus(): Promise<{ status: string; categoria: string; motivo: string } | null> {
  const tk = Deno.env.get("WHATSAPP_CLOUD_TOKEN"), waba = Deno.env.get("WHATSAPP_WABA_ID");
  if (!tk || !waba) return null;
  try {
    const r = await fetch(`${G}/${waba}/message_templates?name=${NOME_MODELO}&fields=name,status,category,rejected_reason`, { headers: { Authorization: `Bearer ${tk}` }, signal: AbortSignal.timeout(20000) });
    const j: any = await r.json().catch(() => ({}));
    const t = r.ok && Array.isArray(j.data) ? j.data.find((x: any) => x.name === NOME_MODELO) : null;
    return t ? { status: String(t.status), categoria: String(t.category || ""), motivo: String(t.rejected_reason || "") } : { status: "NAO_EXISTE", categoria: "", motivo: "" };
  } catch (_) { return null; }
}
async function sincronizaLinha() {
  const m = await metaStatus();
  if (m && m.status !== "NAO_EXISTE") await admin.from("meta_modelos").update({ status: m.status, ...(m.categoria ? { categoria: m.categoria } : {}), atualizado_em: new Date().toISOString() }).eq("chave", CHAVE);
  return m;
}
async function criarModelo() {
  const tk = Deno.env.get("WHATSAPP_CLOUD_TOKEN"), waba = Deno.env.get("WHATSAPP_WABA_ID");
  if (!tk || !waba) return { ok: false, erro: "Faltam as chaves da Meta no servidor." };
  const exemplos = ["Maria", "R$ 221,00", "10/12/2026", "R$ 351,00"];
  const extras = [{ type: "FOOTER", text: "Vilaça Joias" }, { type: "BUTTONS", buttons: [{ type: "URL", text: "Ver meu cashback", url: BASE_CARTAO + "{{1}}", example: BASE_CARTAO + "cli_exemplo.0123456789abcdef" }] }];
  const components: any[] = [
    { type: "BODY", text: CORPO, example: { body_text: [exemplos] } },
    { type: "FOOTER", text: "Vilaça Joias" },
    { type: "BUTTONS", buttons: [{ type: "URL", text: "Ver meu cashback", url: BASE_CARTAO + "{{1}}", example: [BASE_CARTAO + "cli_exemplo.0123456789abcdef"] }] },
  ];
  const ja = await metaStatus();
  let meta: any = ja;
  if (!ja || ja.status === "NAO_EXISTE") {
    const r = await fetch(`${G}/${waba}/message_templates`, { method: "POST", headers: { Authorization: `Bearer ${tk}`, "Content-Type": "application/json" }, body: JSON.stringify({ name: NOME_MODELO, language: "pt_BR", category: "UTILITY", components }), signal: AbortSignal.timeout(25000) });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok || !j.id) { const e = j && j.error; return { ok: false, erro: "A Meta recusou: " + String((e && (e.error_user_msg || e.error_user_title || e.message)) || r.status).slice(0, 400) }; }
    meta = { status: String(j.status || "PENDING"), categoria: String(j.category || "UTILITY"), motivo: "" };
  }
  const linha = { chave: CHAVE, local_nome: "Cashback a vencer", descricao: "Aviso automático 15 dias antes de o cashback vencer: valor que vence, saldo total e botão com o cartão do cliente.", nome_template: NOME_MODELO, categoria: meta.categoria || "UTILITY", corpo: CORPO, exemplos, variaveis: ["Nome do cliente", "Valor que vence", "Data do vencimento", "Saldo total de cashback"], status: meta.status, ordem: 12, extras, botao_dinamico: true, atualizado_em: new Date().toISOString() };
  const { data: ex } = await admin.from("meta_modelos").select("chave").eq("chave", CHAVE).maybeSingle();
  const { error } = ex ? await admin.from("meta_modelos").update(linha).eq("chave", CHAVE) : await admin.from("meta_modelos").insert(linha);
  return { ok: !error, erro: error ? error.message : "", meta };
}
async function enviaMensagem(numero: string, p: { nome: string; venc: number; data: string; total: number; token: string }) {
  const tk = Deno.env.get("WHATSAPP_CLOUD_TOKEN"), pid = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  if (!tk || !pid) return { ok: false, erro: "API oficial sem token/ID", parar: true };
  try {
    const r = await fetch(`${G}/${pid}/messages`, { method: "POST", headers: { Authorization: `Bearer ${tk}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ messaging_product: "whatsapp", to: numero, type: "template", template: { name: NOME_MODELO, language: { code: "pt_BR" }, components: [
        { type: "body", parameters: [p.nome || "cliente", brl(p.venc), fmtData(p.data), brl(p.total)].map((x) => ({ type: "text", text: x })) },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: p.token }] }] } }) });
    const j: any = await r.json().catch(() => ({}));
    const ok = r.ok && !!(j && j.messages && j.messages[0]);
    const e = j && j.error;
    return { ok, erro: ok ? "" : `Meta: ${e ? (String(e.code || "") + " " + String(e.message || "").slice(0, 160)) : r.status}`, parar: r.status === 401 || (e && e.code === 190), id: ok ? j.messages[0].id : null };
  } catch (_) { return { ok: false, erro: "Falha de conexão com a Meta" }; }
}
async function tagOff(): Promise<string[]> {
  try { const { data: cf } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); const n = (s: string) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, " ").trim().toUpperCase(); return ((cf && cf.payload && cf.payload.tagsClientes) || []).filter((t: any) => n(t.nome) === "MARKETING OFF").map((t: any) => t.id); } catch (_) { return []; }
}
async function enviar() {
  const { data: ml } = await admin.from("meta_modelos").select("status,nome_template").eq("chave", CHAVE).maybeSingle();
  if (!ml) return { ok: false, erro: "Modelo ainda não criado." };
  const m = await sincronizaLinha();
  const status = m ? m.status : String(ml.status || "");
  if (status !== "APPROVED") return { ok: true, enviados: 0, aguardando: "Modelo na Meta: " + status };
  const alvo = somaDias(hoje(), DIAS_AVISO), d = hoje(), off = await tagOff();
  const ini = Date.now(); let enviados = 0, falhas = 0, semFone = 0, ja = 0, parou = "", candidatos = 0;
  const fila: any[] = [];
  for (let from = 0; from < 50000; from += 500) {
    const { data } = await admin.from("clientes_cadastro").select("id,payload").order("id").range(from, from + 499);
    for (const c of data || []) {
      const L = lotesDe(c.payload).filter((l) => ativo(l, d));
      const venc = L.filter((l) => l.expiraEm === alvo);
      if (!venc.length) continue;
      fila.push({ id: c.id, p: c.payload, venc: r2(venc.reduce((a, l) => a + (Number(l.saldo) || 0), 0)), total: r2(L.reduce((a, l) => a + (Number(l.saldo) || 0), 0)) });
    }
    if (!data || data.length < 500) break;
  }
  candidatos = fila.length;
  for (const f of fila) {
    if (Date.now() - ini > 45000) { parou = "tempo"; break; }
    if (f.venc < 0.01) continue;
    if (Array.isArray(f.p.tags) && f.p.tags.some((x: string) => off.includes(x))) continue;
    const reg = `${f.id}:${alvo}`;
    const { data: jaEnv } = await admin.from("disparo_envios").select("id").eq("tipo", "cashback_aviso").eq("registro_id", reg).limit(1);
    if (jaEnv && jaEnv.length) { ja++; continue; }
    const numero = normalizaTelefone(f.p.telefone);
    if (!numero) { semFone++; continue; }
    const r: any = await enviaMensagem(numero, { nome: primeiroNome(f.p.nome), venc: f.venc, data: alvo, total: f.total, token: await tokenDe(f.id) });
    if (r.ok) {
      enviados++;
      try { await admin.from("disparo_envios").insert({ fone8: fone8(numero), telefone: numero, loja_id: null, vendedora: null, tipo: "cashback_aviso", registro_id: reg, origem: "cloud_api", modelo: NOME_MODELO, categoria: m ? m.categoria || "UTILITY" : "UTILITY" }); } catch (_) {}
    } else { falhas++; if (r.parar) { parou = r.erro; break; } if (falhas >= 5) { parou = "5 falhas: " + r.erro; break; } }
    await espera(1100);
  }
  return { ok: true, alvo, candidatos, enviados, falhas, semFone, ja, parou };
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const op = String(body.op || "");
    if (op === "cartao") return json(await cartao(String(body.t || "")));
    const { data: sg } = await admin.from("atendimento_segredos").select("valor").eq("chave", "MARKETING_CRON_TOKEN").maybeSingle();
    if (!sg || !sg.valor || req.headers.get("x-cron-token") !== sg.valor) return json({ error: "não autorizado" }, 401);
    if (op === "enviar") return json(await enviar());
    if (op === "criar_modelo") return json(await criarModelo());
    if (op === "status") return json({ ok: true, meta: await sincronizaLinha() });
    if (op === "testar") {
      const numero = normalizaTelefone(String(body.telefone || ""));
      if (!numero) return json({ ok: false, erro: "Telefone inválido (use DDD + 9 dígitos)." });
      const m = await sincronizaLinha();
      if (!m || m.status !== "APPROVED") return json({ ok: false, erro: "Modelo na Meta: " + (m ? m.status : "sem resposta") });
      let alvoId = String(body.cliente_id || "");
      const d = hoje();
      if (!alvoId) {
        for (let from = 0; from < 50000 && !alvoId; from += 500) {
          const { data } = await admin.from("clientes_cadastro").select("id,payload").order("id").range(from, from + 499);
          for (const c of data || []) { if (lotesDe(c.payload).filter((l) => ativo(l, d)).length >= 2) { alvoId = c.id; break; } }
          if (!data || data.length < 500) break;
        }
      }
      const card = await cartao(await tokenDe(alvoId));
      if (!card.ok || !card.vencData) return json({ ok: false, erro: "Cliente de teste sem cashback ativo." });
      const r: any = await enviaMensagem(numero, { nome: card.nome, venc: card.venc, data: card.vencData, total: card.total, token: await tokenDe(alvoId) });
      return json({ ok: r.ok, erro: r.erro, wamid: r.id, cliente: card.nome, venc: card.venc, total: card.total });
    }
    return json({ error: "operação desconhecida" }, 400);
  } catch (e) { console.error("cashback-aviso", e); return json({ ok: false, erro: String(e) }, 200); }
});
