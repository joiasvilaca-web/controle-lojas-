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

async function onlineLigado(): Promise<boolean> { const { data } = await admin.from("site_config").select("payload").eq("id", "online").maybeSingle(); return !!(data && data.payload && data.payload.ligada === true); }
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

// ---------- ops ----------
async function opConfig() { return { ok: true, whatsapp: !!(await modeloWhats()) }; }

async function opCodigo(b: any, ip: string) {
  const c = contatoDe(b.contato); if (!c) return { error: "Informe um e-mail ou celular com DDD válido." };
  const agora = Date.now(); const chave = c.tipo + ":" + c.v;
  const [{ count: porContato }, { count: porIp }] = await Promise.all([
    admin.from("clientes_codigos").select("id", { count: "exact", head: true }).eq("contato", chave).gte("created_at", new Date(agora - 15 * 60e3).toISOString()),
    ip ? admin.from("clientes_codigos").select("id", { count: "exact", head: true }).eq("ip", ip).gte("created_at", new Date(agora - 3600e3).toISOString()) : Promise.resolve({ count: 0 }),
  ]);
  if ((porContato || 0) >= 3 || (porIp || 0) >= 10) return { error: "Muitos pedidos de código. Aguarde alguns minutos e tente de novo." };
  const conta = await achaConta(c); const msg = { ok: true, texto: "Se existir uma conta com esse contato, enviamos um código. Ele vale " + VALE_CODIGO_MIN + " minutos." };
  if (!conta) { await admin.from("clientes_codigos").insert({ contato: chave, canal: "nenhum", codigo_hash: "-", expira_em: new Date(agora).toISOString(), usado: true, ip: ip || null }); return msg; }
  const wm = await modeloWhats();
  let canal = b.canal === "whatsapp" && wm ? "whatsapp" : "email";
  if (canal === "email" && !conta.email) canal = wm ? "whatsapp" : "email";
  const codigo = codigo6(); const hash = await sha256((await pepper()) + "|" + chave + "|" + codigo);
  await admin.from("clientes_codigos").update({ usado: true }).eq("contato", chave).eq("usado", false);
  await admin.from("clientes_codigos").insert({ contato: chave, canal, codigo_hash: hash, expira_em: new Date(agora + VALE_CODIGO_MIN * 60e3).toISOString(), ip: ip || null });
  try { if (canal === "whatsapp" && wm) await enviarWhatsCodigo(conta.telefone, codigo, wm); else if (conta.email) await enviarEmailCodigo(conta.email, codigo); }
  catch (e) { console.error("envio do código", String((e as any)?.message || e).slice(0, 80)); }   // nunca devolve o motivo (não revela se a conta existe)
  return msg;
}

async function opEntrar(b: any, ip: string) {
  const c = contatoDe(b.contato); const cod = so(b.codigo); if (!c || cod.length !== 6) return { error: "Código inválido ou vencido." };
  const chave = c.tipo + ":" + c.v;
  const { data: rows } = await admin.from("clientes_codigos").select("*").eq("contato", chave).eq("usado", false).gte("expira_em", new Date().toISOString()).order("created_at", { ascending: false }).limit(1);
  const row = rows && rows[0]; if (!row) return { error: "Código inválido ou vencido." };
  const t0 = num(row.tentativas);
  if (t0 >= MAX_TENTATIVAS) { await admin.from("clientes_codigos").update({ usado: true }).eq("id", row.id); return { error: "Muitas tentativas. Peça um código novo." }; }
  // a tentativa é CONTADA ANTES de conferir, de forma atômica (cada tentativa gasta um número diferente): palpites em paralelo não passam de 5
  const { data: cas } = await admin.from("clientes_codigos").update({ tentativas: t0 + 1 }).eq("id", row.id).eq("tentativas", t0).eq("usado", false).select("id");
  if (!cas || !cas.length) return { error: "Código inválido ou vencido." };
  const hash = await sha256((await pepper()) + "|" + chave + "|" + cod);
  if (!iguais(hash, row.codigo_hash)) {
    if (t0 + 1 >= MAX_TENTATIVAS) { await admin.from("clientes_codigos").update({ usado: true }).eq("id", row.id); return { error: "Muitas tentativas. Peça um código novo." }; }
    return { error: "Código inválido ou vencido." };
  }
  const { data: gasto } = await admin.from("clientes_codigos").update({ usado: true }).eq("id", row.id).eq("usado", false).select("id");
  if (!gasto || !gasto.length) return { error: "Código inválido ou vencido." };   // outra aba gastou primeiro
  const conta = await achaConta(c); if (!conta) return { error: "Código inválido ou vencido." };
  const token = aleatorio(32); const agora = new Date();
  await admin.from("clientes_sessoes").insert({ token_hash: await sha256(token), conta_id: conta.id, expira_em: new Date(agora.getTime() + SESSAO_DIAS * 86400e3).toISOString(), aparelho: txt(b.aparelho, 80) || null, ip: ip || null });
  const { data: todas } = await admin.from("clientes_sessoes").select("token_hash,created_at").eq("conta_id", conta.id).order("created_at", { ascending: false });
  const velhas = (todas || []).slice(MAX_SESSOES).map((x: any) => x.token_hash); if (velhas.length) await admin.from("clientes_sessoes").delete().in("token_hash", velhas);
  await admin.from("clientes_contas").update({ ultimo_acesso: agora.toISOString() }).eq("id", conta.id);
  return { ok: true, sessao: token };
}

async function contaDaSessao(sessao: any): Promise<any> {
  const t = txt(sessao, 100); if (t.length < 32) return null;
  const { data: s } = await admin.from("clientes_sessoes").select("conta_id,expira_em").eq("token_hash", await sha256(t)).maybeSingle();
  if (!s || new Date(s.expira_em).getTime() < Date.now()) return null;
  const { data: conta } = await admin.from("clientes_contas").select("*").eq("id", s.conta_id).maybeSingle(); return conta || null;
}
const humano = (s: string) => { const t = String(s || "").replace(/_/g, " ").trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1) : ""; };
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
    const tel = so(conta.telefone); const { data: rs } = await admin.from("reforma_pedidos").select("numero,token,status,created_at").in("telefone_digits", [tel, "55" + tel]).order("created_at", { ascending: false }).limit(20);
    servicos = (rs || []).map((r: any) => ({ numero: r.numero, status: humano(r.status), criadoEm: r.created_at, link: "/reforma.html?t=" + encodeURIComponent(r.token) }));
  } catch (_e) { /* tabela fora do ar: a conta continua funcionando */ }
  await admin.from("clientes_contas").update({ ultimo_acesso: new Date().toISOString() }).eq("id", conta.id);
  return { ok: true, conta: { nome: conta.nome || "", email: conta.email || "", telefone: conta.telefone }, pedidos, servicos };
}
async function opSair(b: any) { const t = txt(b.sessao, 100); if (t.length >= 32) await admin.from("clientes_sessoes").delete().eq("token_hash", await sha256(t)); return { ok: true }; }

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const b = await req.json().catch(() => ({})); const op = String(b.op || "");
    if (!(await onlineLigado())) return json({ ligada: false, error: "A conta ainda não está aberta." }, 403);
    const ip = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
    if (op === "config") return json(await opConfig());
    if (op === "codigo") { const r: any = await opCodigo(b, ip); return json(r, r.error && /Muitos/.test(r.error) ? 429 : 200); }
    if (op === "entrar") return json(await opEntrar(b, ip));
    if (op === "eu") return json(await opEu(b));
    if (op === "sair") return json(await opSair(b));
    return json({ error: "op desconhecida" }, 400);
  } catch (e) {
    console.error("online-conta", e); return json({ error: "Não foi possível agora. Tente de novo em instantes." }, 500);
  }
});
