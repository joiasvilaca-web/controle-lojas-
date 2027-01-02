// online-conta v2 (15/12/2026, R-344): login com Google (ponte PKCE de uso único), cadastro manual por código, vínculos com código, provas de contato, desvincular, envio simulado SÓ no TESTE. Nada muda nas ops antigas além de gravar a prova do contato.
// online-conta v1 (12/12/2026, R-270) — Vilaça On Line, bloco 5: CONTA DA CLIENTE (/conta). Público (sem login do app).
// Entrada por CÓDIGO de 6 dígitos (e-mail ou WhatsApp), sem senha guardada. Atrás da chave site_config 'online'.ligada.
// Segurança: o código vai SEMPRE para o contato cadastrado na conta (nunca para o que foi digitado); resposta igual exista a conta ou não;
// código guardado só como hash, vale 10 min, 5 tentativas, uso único; pedidos de código limitados por contato e por IP; sessão = token aleatório
// guardado só como hash (30 dias, no máximo 5 aparelhos). O WhatsApp do código é o item 8 da regra fixa do disparo (só o código, sem texto de venda).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const num = (v: any) => { const n = Number(v); return isFinite(n) ? n : 0; };
const so = (v: any) => String(v ?? "").replace(/\D/g, "");
const txt = (v: any, n = 200) => String(v ?? "").trim().slice(0, n);
const PAGOS = ["pago", "conferido", "separado", "enviado", "entregue"];
const VALE_CODIGO_MIN = 10, MAX_TENTATIVAS = 5, SESSAO_DIAS = 30, MAX_SESSOES = 5;

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const aleatorio = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)).buffer);
const codigo6 = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
const iguais = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

async function onlinePayload(): Promise<any> { const { data } = await admin.from("site_config").select("payload").eq("id", "online").maybeSingle(); return (data && data.payload) || {}; }
async function pepper(): Promise<string> {
  const { data } = await admin.from("site_segredos").select("valor").eq("chave", "conta_pepper").maybeSingle();
  if (data && data.valor) return data.valor;
  const v = aleatorio(32); await admin.from("site_segredos").upsert({ chave: "conta_pepper", valor: v, updated_at: new Date().toISOString() }); return v;
}
// contato digitado → { tipo, v } (e-mail em minúsculas ou celular só com dígitos, sem 55)
function contatoDe(c: any): { tipo: "email" | "tel"; v: string } | null {
  const s = txt(c, 120).toLowerCase();
  if (s.includes("@")) return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s) ? { tipo: "email", v: s } : null;
  const d = so(s).replace(/^55(\d{10,11})$/, "$1"); return d.length === 10 || d.length === 11 ? { tipo: "tel", v: d } : null;
}
async function achaConta(c: { tipo: string; v: string }): Promise<any> {
  const q = admin.from("clientes_contas").select("*");
  const { data } = c.tipo === "email" ? await q.ilike("email", c.v.replace(/[%_]/g, "")).order("created_at", { ascending: false }).limit(1) : await q.eq("telefone", c.v).order("created_at", { ascending: false }).limit(1);
  return (data && data[0]) || null;
}


// ---------- R-344: helpers ----------
const cpfOk = (c0: string) => { const c = so(c0); if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false; for (const n of [9, 10]) { let t = 0; for (let i = 0; i < n; i++) t += Number(c[i]) * (n + 1 - i); if (((t * 10) % 11) % 10 !== Number(c[n])) return false; } return true; };
const celOk = (t: any) => { const d = so(t).replace(/^55(\d{11})$/, "$1"); return /^\d{2}9\d{8}$/.test(d) ? d : ""; };
const emailOk = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
// envio simulado: só com a chave E o projeto de TESTE (duas travas); o código continua aleatório
// (a chave pode ser o segredo da função OU a linha CONTA_ENVIO_SIMULADO=1 em site_segredos; sempre junto com a conferência do projeto de TESTE)
async function simulando(): Promise<boolean> {
  if (!(Deno.env.get("SUPABASE_URL") || "").includes("mpgkvstzigeaimuynpxc")) return false;
  if (Deno.env.get("CONTA_ENVIO_SIMULADO") === "1") return true;
  const { data } = await admin.from("site_segredos").select("valor").eq("chave", "CONTA_ENVIO_SIMULADO").maybeSingle(); return !!(data && String(data.valor).trim() === "1");
}
const escLike = (s: string) => s.replace(/[\\%_]/g, (m) => "\\" + m);
async function contasPorEmail(e: string): Promise<any[]> { const { data } = await admin.from("clientes_contas").select("*").ilike("email", escLike(e)).limit(5); return data || []; }
const contatoDaChave = (k: string) => { const i = k.indexOf(":"); return { tipo: k.slice(0, i) as "email" | "tel", v: k.slice(i + 1) }; };
// contato da conta para receber código: e-mail (ou o canal pedido); WhatsApp só com modelo aprovado
async function contatoDaConta(conta: any, canal?: string): Promise<{ tipo: "email" | "tel"; v: string } | null> {
  // R-344 (15/12): código de acesso só por e-mail; nunca WhatsApp/celular
  if (conta.email) return { tipo: "email", v: String(conta.email).toLowerCase() };
  return null;
}
// R-430: teto de códigos por e-mail em 24 h (protege a cota do Gmail, que também manda os avisos de pedido)
const EMAIL_DIA = 200;
async function emailsNoTeto(): Promise<boolean> { try { const { count } = await admin.from("clientes_codigos").select("id", { count: "exact", head: true }).eq("canal", "email").gte("created_at", new Date(Date.now() - 86400e3).toISOString()); return (count || 0) >= EMAIL_DIA; } catch (_e) { return false; } }
async function emitir(c: { tipo: "email" | "tel"; v: string }, ip: string): Promise<{ ok: boolean; chave: string; limite?: boolean }> {
  const chave = c.tipo + ":" + c.v; const agora = Date.now();
  const [{ count: porContato }, { count: porIp }] = await Promise.all([
    admin.from("clientes_codigos").select("id", { count: "exact", head: true }).eq("contato", chave).gte("created_at", new Date(agora - 15 * 60e3).toISOString()),
    ip ? admin.from("clientes_codigos").select("id", { count: "exact", head: true }).eq("ip", ip).gte("created_at", new Date(agora - 3600e3).toISOString()) : Promise.resolve({ count: 0 }),
  ]);
  if ((porContato || 0) >= 3 || (porIp || 0) >= 10) return { ok: false, chave, limite: true };
  if (c.tipo === "email" && await emailsNoTeto()) return { ok: false, chave, limite: true };
  const codigo = codigo6(); const hash = await sha256((await pepper()) + "|" + chave + "|" + codigo);
  await admin.from("clientes_codigos").update({ usado: true }).eq("contato", chave).eq("usado", false);
  await admin.from("clientes_codigos").insert({ contato: chave, canal: c.tipo === "tel" ? "whatsapp" : "email", codigo_hash: hash, expira_em: new Date(agora + VALE_CODIGO_MIN * 60e3).toISOString(), ip: ip || null });
  await enviarCodigo(chave, codigo);
  return { ok: true, chave };
}
// envia (ou, só no TESTE, simula) o código para o contato da chave
async function enviarCodigo(chave: string, codigo: string) {
  if (await simulando()) { const { error } = await admin.from("teste_codigos").insert({ contato: chave, codigo }); if (error) throw new Error("teste_codigos indisponível"); return; }
  try {
    const c = contatoDaChave(chave);
    if (c.tipo === "tel") return;   // sem WhatsApp: código só por e-mail
    await enviarEmailCodigo(c.v, codigo);
  } catch (e) { console.error("envio do código", String((e as any)?.message || e).slice(0, 80)); }   // nunca devolve o motivo
}
// confere o código de um contato (mesma lógica atômica de sempre: tentativa contada antes, uso único)
async function conferirCodigo(chave: string, cod: string): Promise<{ ok: boolean; erro?: string }> {
  const ruim = { ok: false, erro: "Código inválido ou vencido." };
  if (so(cod).length !== 6) return ruim;
  const { data: rows } = await admin.from("clientes_codigos").select("*").eq("contato", chave).eq("usado", false).gte("expira_em", new Date().toISOString()).order("created_at", { ascending: false }).limit(1);
  const row = rows && rows[0]; if (!row) return ruim;
  const t0 = num(row.tentativas);
  if (t0 >= MAX_TENTATIVAS) { await admin.from("clientes_codigos").update({ usado: true }).eq("id", row.id); return { ok: false, erro: "Muitas tentativas. Peça um código novo." }; }
  const { data: cas } = await admin.from("clientes_codigos").update({ tentativas: t0 + 1 }).eq("id", row.id).eq("tentativas", t0).eq("usado", false).select("id");
  if (!cas || !cas.length) return ruim;
  const hash = await sha256((await pepper()) + "|" + chave + "|" + so(cod));
  if (!iguais(hash, row.codigo_hash)) {
    if (t0 + 1 >= MAX_TENTATIVAS) { await admin.from("clientes_codigos").update({ usado: true }).eq("id", row.id); return { ok: false, erro: "Muitas tentativas. Peça um código novo." }; }
    return ruim;
  }
  const { data: gasto } = await admin.from("clientes_codigos").update({ usado: true }).eq("id", row.id).eq("usado", false).select("id");
  return gasto && gasto.length ? { ok: true } : ruim;
}
async function criarSessao(conta: any, aparelho: any, ip: string): Promise<string> {
  const token = aleatorio(32); const agora = new Date();
  await admin.from("clientes_sessoes").insert({ token_hash: await sha256(token), conta_id: conta.id, expira_em: new Date(agora.getTime() + SESSAO_DIAS * 86400e3).toISOString(), aparelho: txt(aparelho, 80) || null, ip: ip || null });
  const { data: todas } = await admin.from("clientes_sessoes").select("token_hash,created_at").eq("conta_id", conta.id).order("created_at", { ascending: false });
  const velhas = (todas || []).slice(MAX_SESSOES).map((x: any) => x.token_hash); if (velhas.length) await admin.from("clientes_sessoes").delete().in("token_hash", velhas);
  await admin.from("clientes_contas").update({ ultimo_acesso: agora.toISOString() }).eq("id", conta.id);
  return token;
}
// grava prova de contato / histórico / campos na conta (lê a linha atual, junta e grava)
async function atualizarConta(id: string, patch: any, prova?: { tipo: string; v: string; via: string }, hist?: string) {
  const { data: c } = await admin.from("clientes_contas").select("provas,historico").eq("id", id).maybeSingle(); if (!c) return;
  const provas = Array.isArray(c.provas) ? c.provas.slice() : []; const historico = Array.isArray(c.historico) ? c.historico.slice() : []; const em = new Date().toISOString();
  if (prova && !provas.some((p: any) => p && p.tipo === prova.tipo && p.v === prova.v)) provas.push({ ...prova, em });
  if (hist) historico.push({ em, texto: hist });
  await admin.from("clientes_contas").update({ ...patch, provas, historico: historico.slice(-50) }).eq("id", id);
}
async function derrubarSessoes(contaId: string, manter?: string) {
  let q = admin.from("clientes_sessoes").delete().eq("conta_id", contaId); if (manter) q = q.neq("token_hash", manter); await q;
}
async function criarPend(tipo: string, etapa: string, dados: any, ip: string, contaAlvo: string | null = null): Promise<string> {
  const t = aleatorio(24);
  await admin.from("clientes_pend").insert({ token_hash: await sha256(t), tipo, etapa, dados, conta_alvo: contaAlvo, expira_em: new Date(Date.now() + 15 * 60e3).toISOString(), ip: ip || null });
  return t;
}
async function lerPend(t: any, tipo: string, etapas: string[]): Promise<any> {
  const s = txt(t, 100); if (s.length < 32) return null;
  const { data } = await admin.from("clientes_pend").select("*").eq("token_hash", await sha256(s)).maybeSingle();
  if (!data || data.usado || data.tipo !== tipo || !etapas.includes(data.etapa) || new Date(data.expira_em).getTime() < Date.now()) return null; return data;
}
// uma tentativa por chamada, contada de forma atômica; passou do limite, o pend morre
async function gastarTentativa(p: any, max = 3): Promise<boolean> {
  const n = num(p.tentativas);
  if (n >= max) { await admin.from("clientes_pend").update({ usado: true }).eq("token_hash", p.token_hash); return false; }
  const { data } = await admin.from("clientes_pend").update({ tentativas: n + 1 }).eq("token_hash", p.token_hash).eq("tentativas", n).eq("usado", false).select("token_hash");
  return !!(data && data.length);
}
const fechaPend = async (p: any) => { const { data } = await admin.from("clientes_pend").update({ usado: true }).eq("token_hash", p.token_hash).eq("usado", false).select("token_hash"); return !!(data && data.length); };
const SEM_TENT = { error: "Muitas tentativas. Comece de novo." };
const TXT_CODIGO = "Se os dados conferem, enviamos um código ao contato cadastrado na sua compra. Ele vale " + VALE_CODIGO_MIN + " minutos.";

// ---------- envio do código ----------
const b64Utf8 = (str: string) => { const bytes = new TextEncoder().encode(str); let bin = ""; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]); return btoa(bin); };
async function gmailToken(): Promise<string> {
  const clientId = Deno.env.get("GOOGLE_OAUTH_CLIENT_ID"), clientSecret = Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET"), refreshToken = Deno.env.get("GMAIL_REFRESH_TOKEN");
  if (!clientId || !clientSecret || !refreshToken) throw new Error("Gmail não configurado.");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }) });
  const j = await r.json(); if (!j.access_token) throw new Error("Gmail: sem acesso."); return j.access_token;
}
async function enviarEmailCodigo(para: string, codigo: string) {
  const from = Deno.env.get("GMAIL_FROM_EMAIL") || "vilacajoias3@gmail.com"; const b = "alt_" + aleatorio(8);
  const texto = `Seu código para entrar na sua conta Vilaça Joias: ${codigo}\nEle vale ${VALE_CODIGO_MIN} minutos. Se não foi você, ignore este e-mail.`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:420px"><p>Seu código para entrar na sua conta <b>Vilaça Joias</b>:</p><p style="font-size:30px;letter-spacing:6px;font-weight:700;color:#5A1633">${codigo}</p><p style="color:#666">Vale ${VALE_CODIGO_MIN} minutos. Se não foi você, ignore este e-mail.</p></div>`;
  const q = (x: string) => x.replace(/(.{76})/g, "$1\r\n");
  const raw = b64Utf8([`From: Vilaça Joias <${from}>`, `To: ${para}`, `Subject: =?UTF-8?B?${b64Utf8("Seu código de entrada: " + codigo)}?=`, "MIME-Version: 1.0", `Content-Type: multipart/alternative; boundary="${b}"`, "",
    `--${b}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", q(b64Utf8(texto)), `--${b}`, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", q(b64Utf8(html)), `--${b}--`, ""].join("\r\n"))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST", headers: { Authorization: "Bearer " + await gmailToken(), "Content-Type": "application/json" }, body: JSON.stringify({ raw }) });
  if (!r.ok) throw new Error("Gmail " + r.status);
}
// WhatsApp só com o modelo de AUTENTICAÇÃO aprovado (meta_modelos.chave = 'conta_codigo'); sem ele o código sai só por e-mail
async function modeloWhats(): Promise<{ nome: string; botao: boolean } | null> {
  try {
    if (!Deno.env.get("WHATSAPP_CLOUD_TOKEN") || !Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")) return null;
    const { data } = await admin.from("meta_modelos").select("nome_template,botao_dinamico,status").eq("chave", "conta_codigo").maybeSingle();
    return data && String(data.status || "").toUpperCase() === "APPROVED" ? { nome: data.nome_template, botao: !!data.botao_dinamico } : null;
  } catch (_e) { return null; }
}
async function enviarWhatsCodigo(tel: string, codigo: string, m: { nome: string; botao: boolean }) {
  const r = await fetch(`https://graph.facebook.com/v21.0/${Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")}/messages`, { method: "POST", headers: { Authorization: `Bearer ${Deno.env.get("WHATSAPP_CLOUD_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: "55" + so(tel), type: "template", template: { name: m.nome, language: { code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text: codigo }] }, ...(m.botao ? [{ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: codigo }] }] : [])] } }), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error("Meta " + r.status);
}

// ---------- R-416: cadastro obrigatório na compra da Promoção (código no celular ou e-mail) ----------
// O código vai para o contato DIGITADO: quem prova o contato só enxerga o cadastro que já tem aquele contato. Chave própria (compra-*) não serve para entrar em /conta.
const CAD_MIN = 60, WHATS_DIA = 300;
const fmtCpfC = (c: string) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
async function emitirCompra(c: { tipo: "email" | "tel"; v: string }, ip: string): Promise<{ chave?: string; erro?: string }> {
  const chave = "compra-" + c.tipo + ":" + c.v; const agora = Date.now(); const muitos = { erro: "Muitos pedidos de código. Aguarde alguns minutos e tente de novo." };
  const [{ count: porContato }, { count: porIp }] = await Promise.all([
    admin.from("clientes_codigos").select("id", { count: "exact", head: true }).eq("contato", chave).gte("created_at", new Date(agora - 15 * 60e3).toISOString()),
    ip ? admin.from("clientes_codigos").select("id", { count: "exact", head: true }).eq("ip", ip).gte("created_at", new Date(agora - 3600e3).toISOString()) : Promise.resolve({ count: 0 }),
  ]);
  if ((porContato || 0) >= 3 || (porIp || 0) >= 10) return muitos;
  if (c.tipo === "email" && await emailsNoTeto()) return { erro: "O código por e-mail está indisponível agora. Tente de novo mais tarde." };
  const simulado = await simulando(); let modelo: { nome: string; botao: boolean } | null = null;
  if (c.tipo === "tel" && !simulado) {
    modelo = await modeloWhats(); if (!modelo) return { erro: "O código pelo WhatsApp está indisponível. Informe o seu e-mail." };
    const { count } = await admin.from("clientes_codigos").select("id", { count: "exact", head: true }).eq("canal", "whatsapp").gte("created_at", new Date(agora - 86400e3).toISOString());
    if ((count || 0) >= WHATS_DIA) return { erro: "O código pelo WhatsApp está indisponível agora. Informe o seu e-mail." };
  }
  const codigo = codigo6(); const hash = await sha256((await pepper()) + "|" + chave + "|" + codigo);
  await admin.from("clientes_codigos").update({ usado: true }).eq("contato", chave).eq("usado", false);
  await admin.from("clientes_codigos").insert({ contato: chave, canal: c.tipo === "tel" ? "whatsapp" : "email", codigo_hash: hash, expira_em: new Date(agora + VALE_CODIGO_MIN * 60e3).toISOString(), ip: ip || null });
  try {
    if (simulado) { const { error } = await admin.from("teste_codigos").insert({ contato: chave, codigo }); if (error) throw new Error("teste_codigos indisponível"); }
    else if (c.tipo === "tel") await enviarWhatsCodigo(c.v, codigo, modelo!);
    else await enviarEmailCodigo(c.v, codigo);
  } catch (e) { console.error("código da compra", String((e as any)?.message || e).slice(0, 80)); return { erro: "Não consegui enviar o código. Confira o contato ou tente o outro." }; }
  return { chave };
}
async function cadastrosDoContato(c: { tipo: "email" | "tel"; v: string }): Promise<any[]> {
  const q = admin.from("clientes_cadastro").select("id,payload,updated_at");
  if (c.tipo === "email") { const { data } = await q.ilike("payload->>email", escLike(c.v)).limit(20); return data || []; }
  const { data } = await q.ilike("payload->>telefone", "%" + c.v.slice(-4)).limit(1000);
  const sem9 = c.v.slice(0, 2) + c.v.slice(3);
  return (data || []).filter((r: any) => { const d = so(r.payload && r.payload.telefone).replace(/^55(\d{10,11})$/, "$1"); return d === c.v || d === sem9; });
}
async function cadastrosProvados(provados: any[]): Promise<any[]> {
  const mapa = new Map<string, any>();
  for (const c of provados) for (const r of await cadastrosDoContato(c)) mapa.set(r.id, r);
  return [...mapa.values()].sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")));
}
const dadosDoCadastro = (p: any) => ({ nome: p.nome || "", cpf: so(p.cpf), telefone: so(p.telefone), email: String(p.email || ""), cep: so(p.cep), logradouro: p.endereco || "", numero: p.numero || "", complemento: p.complemento || "", bairro: p.bairro || "", cidade: p.cidade || "", uf: p.estado || "" });

async function opCompraCodigo(b: any, ip: string) {
  const c = contatoDe(b.contato); if (!c || (c.tipo === "tel" && !celOk(c.v))) return { error: "Informe um e-mail ou um celular com DDD e o 9." };
  const antigo = b.token ? await lerPend(b.token, "compra", ["codigo", "ok"]) : null;
  const e = await emitirCompra(c, ip); if (e.erro) return { error: e.erro };
  const provados = (antigo && antigo.dados.provados) || [];
  const dados = { chave: e.chave, contato: c, provados, cpf: (antigo && antigo.dados.cpf) || "" };
  let token = antigo ? String(b.token) : "";
  if (antigo) await admin.from("clientes_pend").update({ dados }).eq("token_hash", antigo.token_hash);
  else token = await criarPend("compra", "codigo", dados, ip);
  return { ok: true, token, texto: "Enviamos um código de 6 números para " + (c.tipo === "tel" ? "o seu WhatsApp" : "o seu e-mail") + ". Ele vale " + VALE_CODIGO_MIN + " minutos." };
}
async function opCompraConfirmar(b: any) {
  const p = await lerPend(b.token, "compra", ["codigo", "ok"]); if (!p) return { error: "Essa etapa venceu. Comece de novo.", recomecar: true };
  const d = p.dados; let provados: any[] = d.provados || [];
  if (so(b.codigo)) {
    const v = await conferirCodigo(d.chave, b.codigo); if (!v.ok) return { error: v.erro };
    if (!provados.some((x) => x.tipo === d.contato.tipo && x.v === d.contato.v)) provados = [...provados, d.contato];
    await admin.from("clientes_pend").update({ etapa: "ok", dados: { ...d, provados }, expira_em: new Date(Date.now() + CAD_MIN * 60e3).toISOString() }).eq("token_hash", p.token_hash);
  } else if (p.etapa !== "ok") return { error: "Digite o código de 6 números." };
  const achados = await cadastrosProvados(provados); const cpfs = [...new Set(achados.map((r) => so(r.payload.cpf)))];
  let alvo = achados[0] || null;
  if (cpfs.length > 1) {
    const cpf = so(b.cpf); if (!cpf) return { ok: true, escolher: true };
    alvo = achados.find((r) => so(r.payload.cpf) === cpf) || null;
  }
  return { ok: true, achou: !!alvo, dados: alvo ? dadosDoCadastro(alvo.payload) : null };
}
async function opCompraSalvar(b: any) {
  const p = await lerPend(b.token, "compra", ["ok"]); if (!p) return { error: "Essa etapa venceu. Comece de novo.", recomecar: true };
  const x = b.dados || {}; const cpf = so(x.cpf), tel = celOk(x.telefone), email = txt(x.email, 120).toLowerCase(), nome = txt(x.nome, 120).toUpperCase();
  if (nome.split(/\s+/).length < 2) return { error: "Informe o nome completo." };
  if (!cpfOk(cpf)) return { error: "CPF inválido." }; if (!tel) return { error: "Informe um celular com DDD e o 9." }; if (!emailOk(email)) return { error: "Informe um e-mail válido." };
  const novo: any = { nome, cpf, email, telefone: tel };
  const cep = so(x.cep);
  if (cep.length === 8) Object.assign(novo, { cep: cep.replace(/^(\d{5})(\d{3})$/, "$1-$2"), endereco: txt(x.logradouro, 120).toUpperCase(), numero: txt(x.numero, 20), complemento: txt(x.complemento, 60).toUpperCase(), bairro: txt(x.bairro, 80).toUpperCase(), cidade: txt(x.cidade, 80).toUpperCase(), estado: txt(x.uf, 2).toUpperCase() });
  const provados: any[] = p.dados.provados || []; const achados = await cadastrosProvados(provados);
  const alvo = achados.find((r) => so(r.payload.cpf) === cpf) || achados.find((r) => !so(r.payload.cpf)) || null;
  const em = new Date().toISOString();
  if (alvo) {
    const a = alvo.payload || {};
    // celular ou e-mail que JÁ existia e foi trocado só vale depois do código no contato novo
    for (const [tipo, antes, depois] of [["email", String(a.email || "").toLowerCase(), email], ["tel", so(a.telefone).slice(-8), tel]] as const) {
      const igual = tipo === "tel" ? antes === depois.slice(-8) : antes === depois;
      if (antes && !igual && !provados.some((c) => c.tipo === tipo && c.v === depois)) return { confirmar: { tipo, v: depois } };
    }
    const mudou = Object.keys(novo).filter((k) => String(a[k] ?? "").toUpperCase() !== String(novo[k]).toUpperCase() && !(k === "cpf" && so(a.cpf) === cpf) && !(k === "telefone" && so(a.telefone) === tel));
    if (mudou.length) {
      const antes: any = {}; for (const k of mudou) antes[k] = a[k] ?? "";
      const historicoCadastro = [...(a.historicoCadastro || []), { em, por: "CLIENTE (compra on line)", campos: mudou, antes }].slice(-20);
      const { error } = await admin.from("clientes_cadastro").update({ payload: { ...a, ...novo, historicoCadastro }, updated_at: em }).eq("id", alvo.id); if (error) return { error: "Não consegui salvar o cadastro. Tente de novo." };
    }
  } else {
    const { data: ja } = await admin.from("clientes_cadastro").select("id").or(`payload->>cpf.eq."${cpf}",payload->>cpf.eq."${fmtCpfC(cpf)}"`).limit(1);
    if (!ja || !ja.length) {
      const id = "cli_" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
      const { error } = await admin.from("clientes_cadastro").insert({ id, payload: { id, ...novo, criadoEm: Date.now(), lojasImportadas: ["loja_ec"], origem: "PROMOÇÃO ONLINE" } }); if (error) return { error: "Não consegui salvar o cadastro. Tente de novo." };
    }   // CPF já cadastrado com outro contato: nada é mostrado nem alterado aqui (o pagamento aprovado atualiza, como sempre)
  }
  await admin.from("clientes_pend").update({ dados: { ...p.dados, cpf } }).eq("token_hash", p.token_hash);
  return { ok: true };
}

// ---------- ops ----------
async function opConfig(fl: any) { return { ok: true, whatsapp: false, google: fl.google === true, cadastro: fl.cadastro === true }; }

async function opCodigo(b: any, ip: string) {
  const c = contatoDe(b.contato); if (!c) return { error: "Informe um e-mail ou celular com DDD válido." };
  const agora = Date.now(); const chave = c.tipo + ":" + c.v;
  const [{ count: porContato }, { count: porIp }] = await Promise.all([
    admin.from("clientes_codigos").select("id", { count: "exact", head: true }).eq("contato", chave).gte("created_at", new Date(agora - 15 * 60e3).toISOString()),
    ip ? admin.from("clientes_codigos").select("id", { count: "exact", head: true }).eq("ip", ip).gte("created_at", new Date(agora - 3600e3).toISOString()) : Promise.resolve({ count: 0 }),
  ]);
  if ((porContato || 0) >= 3 || (porIp || 0) >= 10) return { error: "Muitos pedidos de código. Aguarde alguns minutos e tente de novo." };
  const conta = await achaConta(c); const msg = { ok: true, texto: "Se existir uma conta com esse contato, enviamos um código para o e-mail cadastrado. Ele vale " + VALE_CODIGO_MIN + " minutos." };
  if (!conta) { await admin.from("clientes_codigos").insert({ contato: chave, canal: "nenhum", codigo_hash: "-", expira_em: new Date(agora).toISOString(), usado: true, ip: ip || null }); return msg; }
  const canal = "email";   // sempre e-mail cadastrado da conta, mesmo que a cliente tenha digitado o celular
  const codigo = codigo6(); const hash = await sha256((await pepper()) + "|" + chave + "|" + codigo);
  await admin.from("clientes_codigos").update({ usado: true }).eq("contato", chave).eq("usado", false);
  await admin.from("clientes_codigos").insert({ contato: chave, canal, codigo_hash: hash, expira_em: new Date(agora + VALE_CODIGO_MIN * 60e3).toISOString(), ip: ip || null });
  try { if (await simulando()) await enviarCodigo(chave, codigo); else if (conta.email) await enviarEmailCodigo(conta.email, codigo); }
  catch (e) { console.error("envio do código", String((e as any)?.message || e).slice(0, 80)); }   // nunca devolve o motivo (não revela se a conta existe)
  return msg;
}

async function opEntrar(b: any, ip: string) {
  const c = contatoDe(b.contato); const cod = so(b.codigo); if (!c || cod.length !== 6) return { error: "Código inválido ou vencido." };
  const chave = c.tipo + ":" + c.v;
  const v = await conferirCodigo(chave, cod); if (!v.ok) return { error: v.erro };
  const conta = await achaConta(c); if (!conta) return { error: "Código inválido ou vencido." };
  await atualizarConta(conta.id, {}, conta.email ? { tipo: "email", v: String(conta.email).toLowerCase(), via: "codigo" } : { tipo: c.tipo, v: c.v, via: "codigo" });   // R-344: prova = e-mail que recebeu o código
  return { ok: true, sessao: await criarSessao(conta, b.aparelho, ip) };
}

async function contaDaSessao(sessao: any): Promise<any> {
  const t = txt(sessao, 100); if (t.length < 32) return null;
  const { data: s } = await admin.from("clientes_sessoes").select("conta_id,expira_em").eq("token_hash", await sha256(t)).maybeSingle();
  if (!s || new Date(s.expira_em).getTime() < Date.now()) return null;
  const { data: conta } = await admin.from("clientes_contas").select("*").eq("id", s.conta_id).maybeSingle(); return conta || null;
}
const humano = (s: string) => { const t = String(s || "").replace(/_/g, " ").trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1) : ""; };
// R-415: até quando o pedido da Promoção aceita devolução (mesma regra da promo-devolucao: 7 dias da entrega, só Correios). Quem decide de novo é a promo-devolucao.
function devolverAte(p: any): string | null {
  const env = p.envio || {}; if (env.tipo !== "correios" || p.devolucao || p.status !== "entregue") return null;
  const ent: any = [...(env.eventos || [])].sort((a: any, c: any) => String(a.em || "").localeCompare(String(c.em || ""))).find((e: any) => /entregue ao destinat/i.test(e.descricao || ""));
  const h: any = (p.historico || []).find((x: any) => /^Status: entregue/.test(String(x.acao || "")));
  const d = new Date((ent && ent.em) || (h && h.em) || p.updated_at); if (isNaN(d.getTime())) return null;
  const lim = new Date(d.getTime() + 7 * 864e5); return lim.getTime() < Date.now() ? null : lim.toISOString();
}
async function opEu(b: any) {
  const conta = await contaDaSessao(b.sessao); if (!conta) return { error: "sessao", sessaoExpirada: true };
  const { data: peds } = await admin.from("site_pedidos").select("token,numero,status,total,frete,itens,envio,pagamento,created_at,loja_id").eq("origem", "online").eq("conta_id", conta.id).order("created_at", { ascending: false }).limit(30);
  // R-272: linha do tempo do pedido (só datas e passos; nunca nome de funcionário)
  const dmy = (iso: string) => String(iso || "").split("-").reverse().join("/");
  const viaStatus: Record<string, string> = {};
  for (const p of peds || []) { const vid = (p.pagamento || {}).viaId; if (vid) { const { data: v } = await admin.from("ordens_servico").select("payload->>status as st").eq("id", vid).maybeSingle(); viaStatus[p.token] = (v && (v as any).st) || ""; } }
  const linha = (p: any) => {
    if (!PAGOS.includes(p.status)) return [] as any[]; const pg = p.pagamento || {}, env = p.envio || {}, st = viaStatus[p.token] || ""; const passos: any[] = [{ rot: "Pagamento confirmado", ok: true, data: pg.pagoEm ? String(pg.pagoEm).slice(0, 10) : null }];
    if (pg.viaId || pg.aguardaFabrica) { const pronta = ["oficina_pronto", "pronto", "entregue"].includes(st); passos.push({ rot: pronta ? "Peça pronta" : "Peça sendo feita" + (pg.dataFabrica ? " — previsão " + dmy(pg.dataFabrica) : ""), ok: pronta }); }
    if (env.tipo === "retirada") passos.push({ rot: "Retirada na loja", ok: p.status === "entregue" });
    else { passos.push({ rot: "Enviado pelos Correios", ok: ["enviado", "entregue"].includes(p.status) }); passos.push({ rot: "Recebido", ok: p.status === "entregue" }); }
    return passos;
  };
  const pedidos = (peds || []).map((p: any) => ({ linhaTempo: linha(p), token: p.token, numero: p.numero, status: p.status, pago: PAGOS.includes(p.status), aberto: ["reservado", "aguardando_pagamento"].includes(p.status) && !!(p.pagamento || {}).expiraEm && new Date(p.pagamento.expiraEm).getTime() > Date.now(),
    total: num(p.total), criadoEm: p.created_at, itens: (p.itens || []).map((i: any) => ({ nome: i.nome, quantidade: Math.max(1, num(i.quantidade)), entrega: i.entrega })),
    producao: !!(p.envio || {}).producao, tipoEnvio: (p.envio || {}).tipo || null, rastreio: (p.envio || {}).codigoRastreio || null, codigoRetirada: ["pago", "conferido", "separado"].includes(p.status) ? (p.envio || {}).codigoRetirada || null : null }));
  let servicos: any[] = [];
  try {
    // R-424: serviços da Reforma só aparecem com o CELULAR PROVADO na conta (telefone digitado não é prova)
    const telProvados = new Set((Array.isArray(conta.provas) ? conta.provas : []).filter((p: any) => p && p.tipo === "tel").map((p: any) => so(p.v)));
    const tel = so(conta.telefone); if (!tel || !(telProvados.has(tel) || telProvados.has("55" + tel) || telProvados.has(tel.replace(/^55/, "")))) throw new Error("sem prova de telefone");
    const { data: rs } = await admin.from("reforma_pedidos").select("numero,token,status,created_at").in("telefone_digits", [tel, "55" + tel]).order("created_at", { ascending: false }).limit(20);
    servicos = (rs || []).map((r: any) => ({ numero: r.numero, status: humano(r.status), criadoEm: r.created_at, link: "/reforma.html?t=" + encodeURIComponent(r.token) }));
  } catch (_e) { /* tabela fora do ar: a conta continua funcionando */ }
  // R-344: pedidos da promoção só aparecem com contato PROVADO (CPF sozinho nunca é prova)
  let promo: any[] = []; let promoPendente = false;
  try {
    const provas: any[] = Array.isArray(conta.provas) ? conta.provas : [];
    const okEmail = new Set(provas.filter((p) => p.tipo === "email").map((p) => String(p.v).toLowerCase())), okTel = new Set(provas.filter((p) => p.tipo === "tel").map((p) => so(p.v)));
    const { data: pp } = await admin.from("site_pedidos").select("token,numero,status,itens,envio,cliente,created_at,updated_at,historico,devolucao").eq("origem", "promo").eq("cliente->>cpf", conta.cpf).order("created_at", { ascending: false }).limit(20);
    for (const p of pp || []) {
      const em = String((p.cliente || {}).email || "").toLowerCase(), tl = celOk((p.cliente || {}).telefone) || so((p.cliente || {}).telefone);
      if ((em && okEmail.has(em)) || (tl && okTel.has(tl))) promo.push({ numero: p.numero, status: humano(p.status), itens: (p.itens || []).map((i: any) => ({ nome: i.nome, quantidade: Math.max(1, num(i.quantidade)) })), rastreio: (p.envio || {}).codigoRastreio || null, criadoEm: p.created_at, token: p.token, devolucao: (p.devolucao || {}).status || null, devolverAte: devolverAte(p) });
      else promoPendente = true;
    }
  } catch (_e) { /* promoção fora do ar: a conta continua funcionando */ }
  await admin.from("clientes_contas").update({ ultimo_acesso: new Date().toISOString() }).eq("id", conta.id);
  return { ok: true, conta: { nome: conta.nome || "", email: conta.email || "", telefone: conta.telefone }, pedidos, servicos, promo, promoPendente, google: !!conta.google_sub, googleEmail: conta.google_email || "" };
}

// ---------- R-344: login com Google ----------
async function opGoogle(b: any, ip: string) {
  const ruim = { error: "Não foi possível entrar com o Google. Tente de novo." };
  const tok = txt(b.token, 4000); if (tok.length < 20) return ruim;
  if (ip) { const { count } = await admin.from("clientes_google_trocas").select("token_hash", { count: "exact", head: true }).eq("ip", ip).gte("created_at", new Date(Date.now() - 3600e3).toISOString()); if ((count || 0) >= 10) return { error: "Muitas tentativas. Aguarde alguns minutos." }; }
  const ontem = new Date(Date.now() - 86400e3).toISOString();
  await admin.from("clientes_pend").delete().lt("created_at", ontem); await admin.from("clientes_google_trocas").delete().lt("created_at", ontem);
  // uso único: o comprovante é gasto ANTES de qualquer conferência (conflito de chave = já usado)
  const { error: dup } = await admin.from("clientes_google_trocas").insert({ token_hash: await sha256(tok), ip: ip || null }); if (dup) return ruim;
  const { data: ud, error: ue } = await admin.auth.getUser(tok); const u: any = ud && ud.user;
  const idg: any = u && (u.identities || []).find((i: any) => i.provider === "google");
  if (ue || !u || !idg || !u.email_confirmed_at || !u.app_metadata || u.app_metadata.provider !== "google" || !idg.identity_data || idg.identity_data.email_verified !== true) return ruim;
  try { await admin.auth.admin.signOut(tok, "global"); } catch (e) { console.error("signOut google", String((e as any)?.message || e).slice(0, 80)); }
  const sub = String(idg.identity_data.sub || idg.id || ""); const email = String(idg.identity_data.email || u.email || "").toLowerCase(); const nome = txt(idg.identity_data.full_name || idg.identity_data.name, 120);
  if (!sub || !emailOk(email)) return ruim;
  const prova = { tipo: "email", v: email, via: "google" };
  const { data: porSub } = await admin.from("clientes_contas").select("*").eq("google_sub", sub).maybeSingle();
  if (porSub) { await atualizarConta(porSub.id, { google_email: email }, prova); return { ok: true, sessao: await criarSessao(porSub, b.aparelho, ip) }; }
  const contas = await contasPorEmail(email);
  if (contas.length === 1) {
    const c = contas[0];
    if (!c.google_sub) { await atualizarConta(c.id, { google_sub: sub, google_email: email, google_em: new Date().toISOString() }, prova, "Vínculo automático do Google por e-mail igual"); await derrubarSessoes(c.id); return { ok: true, sessao: await criarSessao(c, b.aparelho, ip) }; }
    const alvo = await contatoDaConta(c); const pend = await criarPend("google", "codigo", { sub, email, nome }, ip, c.id);
    if (alvo) { const e = await emitir(alvo, ip); await admin.from("clientes_pend").update({ dados: { sub, email, nome, chave: e.chave } }).eq("token_hash", await sha256(pend)); }
    return { ok: true, pend, etapa: "codigo", texto: TXT_CODIGO };
  }
  if (contas.length > 1) return { ok: true, pend: await criarPend("google", "escolher", { sub, email, nome }, ip), etapa: "escolher" };
  return { ok: true, pend: await criarPend("google", "novo", { sub, email, nome }, ip), etapa: "novo", nome };
}
async function opGoogleEscolher(b: any, ip: string) {
  const p = await lerPend(b.pend, "google", ["escolher"]); if (!p) return { error: "Essa etapa venceu. Entre com o Google de novo." };
  if (!(await gastarTentativa(p))) return SEM_TENT;
  const cpf = so(b.cpf); const contas = await contasPorEmail(p.dados.email); const c = cpfOk(cpf) ? contas.find((x: any) => so(x.cpf) === cpf) : null;
  if (c) {
    const alvo = await contatoDaConta(c);
    if (alvo) { const e = await emitir(alvo, ip); if (e.limite) return { error: "Muitos pedidos de código. Aguarde alguns minutos e tente de novo." }; await admin.from("clientes_pend").update({ etapa: "codigo", conta_alvo: c.id, dados: { ...p.dados, chave: e.chave } }).eq("token_hash", p.token_hash); }
  }
  return { ok: true, etapa: "codigo", texto: TXT_CODIGO };   // resposta igual conferindo ou não
}
async function opGoogleVincular(b: any, ip: string) {
  const p = await lerPend(b.pend, "google", ["novo", "codigo", "escolher"]); if (!p) return { error: "Essa etapa venceu. Entre com o Google de novo." };
  const cod = so(b.codigo);
  if (!cod) {   // pediu o código para o contato da compra (e-mail ou celular informado)
    if (p.etapa !== "novo") return { error: "Digite o código que enviamos." };
    if (!(await gastarTentativa(p))) return SEM_TENT;
    const c = contatoDe(b.contato); const conta = c ? await achaConta(c) : null;
    if (conta) {
      const alvo = await contatoDaConta(conta);
      if (alvo) { const e = await emitir(alvo, ip); if (e.limite) return { error: "Muitos pedidos de código. Aguarde alguns minutos e tente de novo." }; await admin.from("clientes_pend").update({ etapa: "codigo", conta_alvo: conta.id, dados: { ...p.dados, chave: e.chave } }).eq("token_hash", p.token_hash); }
    }
    return { ok: true, etapa: "codigo", texto: TXT_CODIGO };
  }
  if (!p.conta_alvo || !p.dados.chave) return { error: "Código inválido ou vencido." };
  const v = await conferirCodigo(p.dados.chave, cod); if (!v.ok) return { error: v.erro };
  const { data: conta } = await admin.from("clientes_contas").select("*").eq("id", p.conta_alvo).maybeSingle(); if (!conta) return { error: "Código inválido ou vencido." };
  const { data: outro } = await admin.from("clientes_contas").select("id").eq("google_sub", p.dados.sub).neq("id", conta.id).maybeSingle(); if (outro) return { error: "Esse Google já está em outra conta." };
  if (!(await fechaPend(p))) return { error: "Código inválido ou vencido." };
  const ct = contatoDaChave(p.dados.chave);
  await atualizarConta(conta.id, { google_sub: p.dados.sub, google_email: p.dados.email, google_em: new Date().toISOString() }, { tipo: ct.tipo, v: ct.v, via: "codigo" }, "Google vinculado com código (" + ct.tipo + ")");
  await atualizarConta(conta.id, {}, { tipo: "email", v: p.dados.email, via: "google" });
  await derrubarSessoes(conta.id);
  return { ok: true, sessao: await criarSessao(conta, b.aparelho, ip) };
}
async function opGoogleCadastro(b: any, ip: string) {
  const p = await lerPend(b.pend, "google", ["novo"]); if (!p) return { error: "Essa etapa venceu. Entre com o Google de novo." };
  const cpf = so(b.cpf), tel = celOk(b.telefone);
  if (!cpfOk(cpf)) return { error: "CPF inválido. Confira os números." }; if (!tel) return { error: "Informe um celular com DDD." };
  const cpfs: string[] = Array.isArray(p.dados.cpfs) ? p.dados.cpfs : [];
  if (!cpfs.includes(cpf) && cpfs.length >= 3) { await admin.from("clientes_pend").update({ usado: true }).eq("token_hash", p.token_hash); return SEM_TENT; }
  const { data: ex } = await admin.from("clientes_contas").select("*").eq("cpf", cpf).maybeSingle();
  if (ex) {   // o CPF sozinho nunca entra numa conta: exige código do contato dela
    await admin.from("clientes_pend").update({ dados: { ...p.dados, cpfs: [...new Set([...cpfs, cpf])] } }).eq("token_hash", p.token_hash);
    const alvo = await contatoDaConta(ex);
    if (alvo) { const e = await emitir(alvo, ip); if (e.limite) return { error: "Muitos pedidos de código. Aguarde alguns minutos e tente de novo." }; await admin.from("clientes_pend").update({ etapa: "codigo", conta_alvo: ex.id, dados: { ...p.dados, cpfs: [...new Set([...cpfs, cpf])], chave: e.chave } }).eq("token_hash", p.token_hash); }
    return { ok: true, etapa: "codigo", texto: TXT_CODIGO };
  }
  if ((await contasPorEmail(p.dados.email)).length) return { error: "Essa etapa venceu. Entre com o Google de novo." };
  if (!(await fechaPend(p))) return { error: "Essa etapa venceu. Entre com o Google de novo." };
  const em = new Date().toISOString();
  const nova = { id: "ct_" + cpf, cpf, nome: p.dados.nome || null, telefone: tel, email: p.dados.email, origem: "google", google_sub: p.dados.sub, google_email: p.dados.email, google_em: em, provas: [{ tipo: "email", v: p.dados.email, via: "google", em }], historico: [{ em, texto: "Conta criada com o Google" }] };
  const { error } = await admin.from("clientes_contas").insert(nova); if (error) return { error: "Não foi possível criar a conta agora. Tente de novo." };
  return { ok: true, sessao: await criarSessao(nova, b.aparelho, ip) };
}

// ---------- R-344: cadastro manual ----------
async function opCadastro(b: any, ip: string) {
  const nome = txt(b.nome, 120), cpf = so(b.cpf), email = txt(b.email, 120).toLowerCase(), tel = celOk(b.telefone);
  if (nome.length < 3) return { error: "Informe seu nome." }; if (!cpfOk(cpf)) return { error: "CPF inválido. Confira os números." };
  if (!emailOk(email)) return { error: "Informe um e-mail válido." }; if (!tel) return { error: "Informe um celular com DDD." };
  const [{ data: porCpf }, porEmail, { data: porTel }] = await Promise.all([admin.from("clientes_contas").select("*").eq("cpf", cpf).limit(1), contasPorEmail(email), admin.from("clientes_contas").select("*").eq("telefone", tel).limit(1)]);
  const ex = (porCpf && porCpf[0]) || porEmail[0] || (porTel && porTel[0]) || null;
  let alvo: { tipo: "email" | "tel"; v: string } | null;
  if (ex) alvo = await contatoDaConta(ex); else alvo = { tipo: "email", v: email };   // sem conta: só e-mail (nenhum WhatsApp novo)
  const pend = await criarPend("manual", "codigo", { nome, cpf, email, telefone: tel }, ip, ex ? ex.id : null);
  if (alvo) { const e = await emitir(alvo, ip); if (e.limite) return { error: "Muitos pedidos de código. Aguarde alguns minutos e tente de novo." }; await admin.from("clientes_pend").update({ dados: { nome, cpf, email, telefone: tel, chave: e.chave } }).eq("token_hash", await sha256(pend)); }
  return { ok: true, pend, texto: "Se os dados conferem, enviamos um código por e-mail. Ele vale " + VALE_CODIGO_MIN + " minutos." };
}
async function opCadastroConfirmar(b: any, ip: string) {
  const p = await lerPend(b.pend, "manual", ["codigo"]); if (!p || !p.dados.chave) return { error: "Essa etapa venceu. Comece de novo." };
  const v = await conferirCodigo(p.dados.chave, b.codigo); if (!v.ok) return { error: v.erro };
  if (!(await fechaPend(p))) return { error: "Código inválido ou vencido." };
  const ct = contatoDaChave(p.dados.chave); const d = p.dados;
  if (p.conta_alvo) {   // já havia conta: entra nela (não cria outra)
    const { data: conta } = await admin.from("clientes_contas").select("*").eq("id", p.conta_alvo).maybeSingle(); if (!conta) return { error: "Código inválido ou vencido." };
    await atualizarConta(conta.id, {}, { tipo: ct.tipo, v: ct.v, via: "codigo" }); return { ok: true, sessao: await criarSessao(conta, b.aparelho, ip) };
  }
  const em = new Date().toISOString();
  const nova = { id: "ct_" + d.cpf, cpf: d.cpf, nome: d.nome, telefone: d.telefone, email: d.email, origem: "manual", provas: [{ tipo: "email", v: d.email, via: "codigo", em }], historico: [{ em, texto: "Conta criada pelo cadastro manual" }] };
  const { error } = await admin.from("clientes_contas").insert(nova); if (error) return { error: "Não foi possível criar a conta agora. Tente de novo." };
  return { ok: true, sessao: await criarSessao(nova, b.aparelho, ip) };
}

// ---------- R-344: promoção, desvincular ----------
async function contatosPromoSemProva(conta: any): Promise<{ tipo: "email" | "tel"; v: string }[]> {
  const provas: any[] = Array.isArray(conta.provas) ? conta.provas : [];
  const okE = new Set(provas.filter((p) => p.tipo === "email").map((p) => String(p.v).toLowerCase())), okT = new Set(provas.filter((p) => p.tipo === "tel").map((p) => so(p.v)));
  const { data: pp } = await admin.from("site_pedidos").select("cliente").eq("origem", "promo").eq("cliente->>cpf", conta.cpf).limit(20);
  const out: { tipo: "email" | "tel"; v: string }[] = [];
  for (const p of pp || []) {
    const em = String((p.cliente || {}).email || "").toLowerCase(), tl = celOk((p.cliente || {}).telefone);
    if (em && emailOk(em) && !okE.has(em) && !out.some((x) => x.v === em)) out.push({ tipo: "email", v: em });
    else if (!em && tl && !okT.has(tl) && !out.some((x) => x.v === tl)) out.push({ tipo: "tel", v: tl });
  }
  return out.slice(0, 3);
}
async function opPromoProvar(b: any, ip: string) {
  const conta = await contaDaSessao(b.sessao); if (!conta) return { error: "sessao", sessaoExpirada: true };
  const cs = await contatosPromoSemProva(conta);
  for (const c of cs) { if (c.tipo === "tel") continue; const e = await emitir(c, ip); if (e.limite) return { error: "Muitos pedidos de código. Aguarde alguns minutos e tente de novo." }; }
  return { ok: true, texto: "Se existe pedido da promoção com o seu CPF, enviamos um código ao contato daquela compra. Ele vale " + VALE_CODIGO_MIN + " minutos." };
}
async function opPromoProvarConfirmar(b: any) {
  const conta = await contaDaSessao(b.sessao); if (!conta) return { error: "sessao", sessaoExpirada: true };
  for (const c of await contatosPromoSemProva(conta)) {
    const v = await conferirCodigo(c.tipo + ":" + c.v, b.codigo);
    if (v.ok) { await atualizarConta(conta.id, {}, { tipo: c.tipo, v: c.v, via: "codigo" }, "Contato da promoção confirmado (" + c.tipo + ")"); return { ok: true }; }
  }
  return { error: "Código inválido ou vencido." };
}
async function opDesvincularGoogle(b: any, ip: string) {
  const conta = await contaDaSessao(b.sessao); if (!conta) return { error: "sessao", sessaoExpirada: true };
  if (!conta.google_sub) return { ok: true };
  const cs = [await contatoDaConta(conta), conta.telefone ? { tipo: "tel" as const, v: so(conta.telefone) } : null].filter(Boolean) as { tipo: "email" | "tel"; v: string }[];
  const cod = so(b.codigo);
  if (!cod) { const alvo = cs[0]; if (!alvo) return { error: "Sem contato para enviar o código." }; const e = await emitir(alvo, ip); if (e.limite) return { error: "Muitos pedidos de código. Aguarde alguns minutos e tente de novo." }; return { ok: true, etapa: "codigo", texto: "Enviamos um código ao contato da sua conta. Ele vale " + VALE_CODIGO_MIN + " minutos." }; }
  for (const c of cs) {
    const v = await conferirCodigo(c.tipo + ":" + c.v, cod);
    if (v.ok) { await atualizarConta(conta.id, { google_sub: null, google_email: null, google_em: null }, undefined, "Google desvinculado com código"); await derrubarSessoes(conta.id, await sha256(txt(b.sessao, 100))); return { ok: true }; }
  }
  return { error: "Código inválido ou vencido." };
}
async function opSair(b: any) { const t = txt(b.sessao, 100); if (t.length >= 32) await admin.from("clientes_sessoes").delete().eq("token_hash", await sha256(t)); return { ok: true }; }

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const b = await req.json().catch(() => ({})); const op = String(b.op || "");
    if (op.startsWith("compra")) {   // R-416: não depende da chave da conta (/conta)
      const ipC = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
      const r: any = op === "compraCodigo" ? await opCompraCodigo(b, ipC) : op === "compraConfirmar" ? await opCompraConfirmar(b) : op === "compraSalvar" ? await opCompraSalvar(b) : { error: "op desconhecida" };
      return json(r, r.error && /Muitos pedidos|Muitas tentativas/.test(r.error) ? 429 : 200);
    }
    const fl = await onlinePayload(); if (fl.ligada !== true) return json({ ligada: false, error: "A conta ainda não está aberta." }, 403);
    const ip = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
    if (op === "config") return json(await opConfig(fl));
    if (op === "codigo") { const r: any = await opCodigo(b, ip); return json(r, r.error && /Muitos/.test(r.error) ? 429 : 200); }
    if (op === "entrar") return json(await opEntrar(b, ip));
    if (op === "eu") return json(await opEu(b));
    if (op === "sair") return json(await opSair(b));
    const limite = (r: any) => json(r, r.error && /Muitos pedidos|Muitas tentativas/.test(r.error) ? 429 : 200);
    if (op.startsWith("google") && fl.google !== true) return json({ error: "Entrar com o Google ainda não está aberto." }, 403);
    if ((op === "cadastro" || op === "cadastroConfirmar") && fl.cadastro !== true) return json({ error: "O cadastro ainda não está aberto." }, 403);
    if (op === "google") return limite(await opGoogle(b, ip));
    if (op === "googleEscolher") return limite(await opGoogleEscolher(b, ip));
    if (op === "googleVincular") return limite(await opGoogleVincular(b, ip));
    if (op === "googleCadastro") return limite(await opGoogleCadastro(b, ip));
    if (op === "cadastro") return limite(await opCadastro(b, ip));
    if (op === "cadastroConfirmar") return limite(await opCadastroConfirmar(b, ip));
    if (op === "promoProvar") return limite(await opPromoProvar(b, ip));
    if (op === "promoProvarConfirmar") return json(await opPromoProvarConfirmar(b));
    if (op === "desvincularGoogle") return limite(await opDesvincularGoogle(b, ip));
    return json({ error: "op desconhecida" }, 400);
  } catch (e) {
    console.error("online-conta", e); return json({ error: "Não foi possível agora. Tente de novo em instantes." }, 500);
  }
});
