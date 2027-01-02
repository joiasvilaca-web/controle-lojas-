// presente-lembrete v4 (R-387, 20/12/2026): lembrete automático de presente, 14 dias antes da data, pela API oficial da Meta. Texto neutro de aviso (sem nome de presenteado, sem aro, sem oferta, sem convite) e botão fixo para vilaca.app. A categoria real (Utilidade/Marketing) vem da Meta e é gravada em meta_modelos e em disparo_envios. A página presente.html e a op cartao continuam existindo (links antigos), mas o lembrete não leva mais a ela.
// Só vai a quem a vendedora marcou "Quer ser lembrado? Sim" (ficha do cliente › presenteados[].datas[].lembrar). Exceção nova à regra fixa do WhatsApp (AGENTS.md, item 13).
// Ops: cartao {t} (público, token com validade) | enviar {} (cron, x-cron-token) | criar_modelo {} (cron token) | status {data?} (cron token: SIMULA o que sairia, sem enviar; telefone só os 4 últimos dígitos).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.119.0";
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-token", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const G = "https://graph.facebook.com/v21.0";
const CHAVE = "presente_lembrete", TIPO = "presente_lembrete", NOME_MODELO = "presente_lembrete_v4";
const ANTECEDENCIA = 14, LINK_DIAS = 30;
const URL_BOTAO = "https://vilaca.app", TEXTO_BOTAO = "Conhecer a Vilaça";
const CORPO = "Olá, {{1}}, tudo bem? Aqui é da Vilaça Joias.\n\nUm lembrete: no ano passado, nesta mesma época, você fez uma compra conosco.";
const OCASIAO: Record<string, string> = { aniversario: "aniversário", natal: "Natal", maes: "o Dia das Mães", namorados: "o Dia dos Namorados", pais: "o Dia dos Pais", casamento: "aniversário de casamento", bodas: "as bodas", outra: "a data especial" };
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmtBR = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
const hoje = () => fmtBR.format(new Date());
const utc = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const somaDias = (i: string, n: number) => iso(utc(i) + n * 86400000);
const fmtData = (i: string) => i.split("-").reverse().slice(0, 2).join("/");
const fone8 = (t: string) => String(t || "").replace(/[^0-9]/g, "").slice(-8);
const primeiroNome = (n: string) => { const p = String(n || "").trim().split(/\s+/)[0] || ""; return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : ""; };
function normalizaTelefone(t: string): string | null { let d = String(t || "").replace(/[^0-9]/g, ""); if (d.length === 13 && d.startsWith("55")) d = d.slice(2); if (d.length !== 11 || Number(d.slice(0, 2)) < 11 || d[2] !== "9") return null; return "55" + d; }
function segundoDomingo(ano: number, mes: number) { const p = new Date(Date.UTC(ano, mes - 1, 1)).getUTCDay(); return iso(Date.UTC(ano, mes - 1, 1 + ((7 - p) % 7) + 7)); }
// próxima ocorrência (>= base) da data da ocasião
export function proximaData(oc: string, dataSalva: string, base: string): string {
  const ano = Number(base.slice(0, 4));
  const em = (a: number): string => oc === "natal" ? `${a}-12-25` : oc === "namorados" ? `${a}-06-12` : oc === "maes" ? segundoDomingo(a, 5) : oc === "pais" ? segundoDomingo(a, 8) : (/^\d{4}-\d{2}-\d{2}$/.test(dataSalva || "") ? `${a}-${dataSalva.slice(5)}` : "");
  for (const a of [ano, ano + 1]) { const d = em(a); if (d && d >= base) return d; }
  return "";
}
async function hmac(dado: string) { const k = await crypto.subtle.importKey("raw", new TextEncoder().encode("presente-cartao|" + Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(dado)))).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16); }
const tokenDe = async (cid: string, pid: string, oc: string, data: string) => { const exp = somaDias(hoje(), LINK_DIAS).replace(/-/g, ""); const corpo = [cid, pid, oc, data.replace(/-/g, ""), exp].join("."); return corpo + "." + (await hmac(corpo)); };
async function lerToken(t: string) {
  const p = String(t || "").split("."); if (p.length !== 6) return null; const [cid, pid, oc, data, exp, sig] = p;
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(cid) || !/^[A-Za-z0-9_-]{1,60}$/.test(pid) || !/^[a-z]{3,12}$/.test(oc) || !/^\d{8}$/.test(data) || !/^\d{8}$/.test(exp) || exp < hoje().replace(/-/g, "")) return null;
  const ok = await hmac([cid, pid, oc, data, exp].join(".")); if (sig.length !== ok.length) return null; let d = 0; for (let k = 0; k < ok.length; k++) d |= sig.charCodeAt(k) ^ ok.charCodeAt(k);
  return d === 0 ? { cid, pid, oc, data: `${data.slice(0, 4)}-${data.slice(4, 6)}-${data.slice(6)}` } : null;
}
async function cartao(t: string) {
  const k = await lerToken(t); if (!k) return { ok: false, erro: "link" };
  const { data: c } = await admin.from("clientes_cadastro").select("payload").eq("id", k.cid).maybeSingle();
  const pr = c && c.payload && Array.isArray(c.payload.presenteados) ? c.payload.presenteados.find((x: any) => x.id === k.pid) : null;
  if (!pr) return { ok: false, erro: "link" };
  return { ok: true, comprador: primeiroNome(c!.payload.nome), paraQuem: String(pr.paraQuem || ""), nome: primeiroNome(pr.nome), ocasiao: OCASIAO[k.oc] || "data especial", ocasiaoChave: k.oc, data: k.data, dias: Math.round((utc(k.data) - utc(hoje())) / 86400000), aro: pr.aro ? String(pr.aro) : "" };
}
// quem sai em `base` (hoje): lembrar=Sim e data da ocasião = base + 14
async function candidatos(base: string) {
  const alvo = somaDias(base, ANTECEDENCIA), out: any[] = [];
  for (let from = 0; from < 60000; from += 500) {
    const { data } = await admin.from("clientes_cadastro").select("id,payload").order("id").range(from, from + 499);
    for (const c of data || []) {
      const lista = c.payload && Array.isArray(c.payload.presenteados) ? c.payload.presenteados : []; if (!lista.length) continue;
      for (const pr of lista) for (const d of (pr.datas || [])) {
        if (d.lembrar !== true) continue;
        const prox = proximaData(String(d.ocasiao || ""), String(d.data || ""), base); if (!prox || prox !== alvo) continue;
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(d.registradoEm || "")) && prox < somaDias(String(d.registradoEm), 200)) continue;   // a própria compra não lembra no mesmo ano: só no ano seguinte
        out.push({ cid: c.id, p: c.payload, pr, oc: String(d.ocasiao), data: prox });
      }
    }
    if (!data || data.length < 500) break;
  }
  return out;
}
async function tagOff(): Promise<string[]> { try { const { data: cf } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); const n = (s: string) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, " ").trim().toUpperCase(); return ((cf && cf.payload && cf.payload.tagsClientes) || []).filter((t: any) => n(t.nome) === "MARKETING OFF").map((t: any) => t.id); } catch (_) { return []; } }
const frase = (aro: string) => aro ? `Aro registrado: ${aro}.` : "Aro: ainda não registrado.";
async function metaStatus() {
  const tk = Deno.env.get("WHATSAPP_CLOUD_TOKEN"), waba = Deno.env.get("WHATSAPP_WABA_ID"); if (!tk || !waba) return null;
  try { const r = await fetch(`${G}/${waba}/message_templates?name=${NOME_MODELO}&fields=name,status,category`, { headers: { Authorization: `Bearer ${tk}` }, signal: AbortSignal.timeout(20000) }); const j: any = await r.json().catch(() => ({})); const t = r.ok && Array.isArray(j.data) ? j.data.find((x: any) => x.name === NOME_MODELO) : null; return t ? { status: String(t.status), categoria: String(t.category || "") } : { status: "NAO_EXISTE", categoria: "" }; } catch (_) { return null; }
}
async function criarModelo() {
  const tk = Deno.env.get("WHATSAPP_CLOUD_TOKEN"), waba = Deno.env.get("WHATSAPP_WABA_ID"); if (!tk || !waba) return { ok: false, erro: "Faltam as chaves da Meta no servidor." };
  const exemplos = ["Maria"];
  const extras = [{ type: "FOOTER", text: "Vilaça Joias" }, { type: "BUTTONS", buttons: [{ type: "URL", text: TEXTO_BOTAO, url: URL_BOTAO }] }];
  const components: any[] = [{ type: "BODY", text: CORPO, example: { body_text: [exemplos] } }, { type: "FOOTER", text: "Vilaça Joias" }, { type: "BUTTONS", buttons: [{ type: "URL", text: TEXTO_BOTAO, url: URL_BOTAO }] }];
  let meta: any = await metaStatus();
  if (!meta || meta.status === "NAO_EXISTE") {
    const r = await fetch(`${G}/${waba}/message_templates`, { method: "POST", headers: { Authorization: `Bearer ${tk}`, "Content-Type": "application/json" }, body: JSON.stringify({ name: NOME_MODELO, language: "pt_BR", category: "UTILITY", components }), signal: AbortSignal.timeout(25000) });
    const j: any = await r.json().catch(() => ({})); if (!r.ok || !j.id) { const e = j && j.error; return { ok: false, erro: "A Meta recusou: " + String((e && (e.error_user_msg || e.message)) || r.status).slice(0, 400) }; }
    meta = { status: String(j.status || "PENDING"), categoria: String(j.category || "UTILITY") };
  }
  const linha = { chave: CHAVE, local_nome: "Lembrete de presente", descricao: "Aviso automático 14 dias antes da data do presente (só quem a vendedora marcou para lembrar): lembrete neutro, sem oferta, sem convite e sem dados do presente, para a Meta aprovar como Utilidade, a mais barata. O botão abre o vilaca.app.", nome_template: NOME_MODELO, categoria: meta.categoria || "UTILITY", corpo: CORPO, exemplos, variaveis: ["Nome de quem comprou"], status: meta.status, ordem: 13, extras, botao_dinamico: false, atualizado_em: new Date().toISOString() };
  const { data: ex } = await admin.from("meta_modelos").select("chave").eq("chave", CHAVE).maybeSingle();
  const { error } = ex ? await admin.from("meta_modelos").update(linha).eq("chave", CHAVE) : await admin.from("meta_modelos").insert(linha);
  return { ok: !error, erro: error ? error.message : "", meta };
}
async function envia(numero: string, v: string[]) {
  const tk = Deno.env.get("WHATSAPP_CLOUD_TOKEN"), pid = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID"); if (!tk || !pid) return { ok: false, erro: "API oficial sem token/ID", parar: true };
  try {
    const r = await fetch(`${G}/${pid}/messages`, { method: "POST", headers: { Authorization: `Bearer ${tk}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(15000), body: JSON.stringify({ messaging_product: "whatsapp", to: numero, type: "template", template: { name: NOME_MODELO, language: { code: "pt_BR" }, components: [{ type: "body", parameters: v.map((x) => ({ type: "text", text: x })) }] } }) });
    const j: any = await r.json().catch(() => ({})); const ok = r.ok && !!(j && j.messages && j.messages[0]); const e = j && j.error;
    return { ok, erro: ok ? "" : `Meta: ${e ? (String(e.code || "") + " " + String(e.message || "").slice(0, 160)) : r.status}`, parar: r.status === 401 || (e && e.code === 190) };
  } catch (_) { return { ok: false, erro: "Falha de conexão com a Meta" }; }
}
const valores = (f: any) => [primeiroNome(f.p.nome) || "cliente"];
async function simular(base: string) {
  const off = await tagOff(); const fila = await candidatos(base); const lista = [];
  for (const f of fila) { const num = normalizaTelefone(f.p.telefone); const tag = Array.isArray(f.p.tags) && f.p.tags.some((x: string) => off.includes(x)); lista.push({ cliente: primeiroNome(f.p.nome), fim: num ? num.slice(-4) : null, ocasiao: f.oc, data: f.data, paraQuem: f.pr.paraQuem, comAro: !!f.pr.aro, motivoNaoEnvia: !num ? "sem celular" : tag ? "MARKETING OFF" : "" }); }
  return { ok: true, simulacao: true, base, alvo: somaDias(base, ANTECEDENCIA), total: lista.length, lista: lista.slice(0, 50) };
}
async function enviar() {
  const { data: ml } = await admin.from("meta_modelos").select("status").eq("chave", CHAVE).maybeSingle(); if (!ml) return { ok: false, erro: "Modelo ainda não criado." };
  const m = await metaStatus(); const status = m ? m.status : String(ml.status || ""); if (status !== "APPROVED") return { ok: true, enviados: 0, aguardando: "Modelo na Meta: " + status };
  if (m && m.status !== "NAO_EXISTE") await admin.from("meta_modelos").update({ status: m.status, categoria: m.categoria || "UTILITY", atualizado_em: new Date().toISOString() }).eq("chave", CHAVE);
  const categoriaReal = (m && m.categoria) || "UTILITY";
  const base = hoje(), off = await tagOff(), fila = await candidatos(base), ini = Date.now(); let enviados = 0, falhas = 0, semFone = 0, ja = 0, parou = "";
  for (const f of fila) {
    if (Date.now() - ini > 45000) { parou = "tempo"; break; }
    if (Array.isArray(f.p.tags) && f.p.tags.some((x: string) => off.includes(x))) continue;
    const reg = `${f.cid}:${f.pr.id}:${f.oc}:${f.data}`;
    // R-428: a mensagem é a mesma para qualquer presenteado; o mesmo cliente não recebe duas pela mesma data (nem pelo mesmo lembrete de novo)
    const { data: jaEnv } = await admin.from("disparo_envios").select("id").eq("tipo", TIPO).eq("registro_id", reg).limit(1); if (jaEnv && jaEnv.length) { ja++; continue; }
    { const { data: jaCli } = await admin.from("disparo_envios").select("id").eq("tipo", TIPO).like("registro_id", `${f.cid}:%:${f.data}`).limit(1); if (jaCli && jaCli.length) { ja++; continue; } }
    const numero = normalizaTelefone(f.p.telefone); if (!numero) { semFone++; continue; }
    const r: any = await envia(numero, valores(f));
    if (r.ok) { enviados++; try { await admin.from("disparo_envios").insert({ fone8: fone8(numero), telefone: numero, loja_id: null, vendedora: null, tipo: TIPO, registro_id: reg, origem: "cloud_api", modelo: NOME_MODELO, categoria: categoriaReal }); } catch (_) {} }
    else { falhas++; if (r.parar) { parou = r.erro; break; } if (falhas >= 5) { parou = "5 falhas: " + r.erro; break; } }
    await espera(1100);
  }
  return { ok: true, alvo: somaDias(base, ANTECEDENCIA), candidatos: fila.length, enviados, falhas, semFone, ja, parou };
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS }); if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  try {
    const body = await req.json().catch(() => ({})); const op = String(body.op || "");
    if (op === "cartao") return json(await cartao(String(body.t || "")));
    const { data: sg } = await admin.from("atendimento_segredos").select("valor").eq("chave", "MARKETING_CRON_TOKEN").maybeSingle();
    if (!sg || !sg.valor || req.headers.get("x-cron-token") !== sg.valor) return json({ error: "não autorizado" }, 401);
    if (op === "enviar") return json(await enviar());
    if (op === "criar_modelo") return json(await criarModelo());
    if (op === "status") { const b = /^\d{4}-\d{2}-\d{2}$/.test(String(body.data || "")) ? String(body.data) : hoje(); const ms = await metaStatus(); if (ms && ms.status !== "NAO_EXISTE") await admin.from("meta_modelos").update({ status: ms.status, categoria: ms.categoria || "UTILITY", atualizado_em: new Date().toISOString() }).eq("chave", CHAVE); return json({ ok: true, meta: ms, ...(await simular(b)) }); }
    return json({ error: "operação desconhecida" }, 400);
  } catch (e) { console.error("presente-lembrete", e); return json({ ok: false, erro: String(e) }, 200); }
});
