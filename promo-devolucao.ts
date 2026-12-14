// promo-devolucao v1 (10/12/2026, R-225) — DEVOLUÇÃO em até 7 dias da entrega, pedido da Promoção (vilaca.app/promo?pedido=…).
// Público (token do pedido): ver, solicitar → gera o código de postagem reversa (pré-postagem Correios: remetente = cliente, destino = loja).
// Gestão (sess_ diretoria/gerente): admReceber (peça chegou na loja), admConferir (ok ou pendência), admReembolsar (estorna na adquirente via promo-api admCancelar,
// cancela a venda e devolve a peça ao estoque; NÃO gera crédito). O valor só volta depois da conferência. Pendência/disputa/insumo = R-226 (próxima etapa).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const so = (v: any) => String(v ?? "").replace(/\D/g, "");
const txt = (v: any, n = 300) => String(v ?? "").trim().slice(0, n);
const agoraISO = () => new Date().toISOString();
const PRAZO_DIAS = 7;
const MOTIVOS = ["Não gostei da peça", "Tamanho não serviu", "Comprei por engano", "Peça diferente do esperado", "Cheguei a desistir da compra", "Outro motivo"];

async function gestaoConfig(): Promise<any> { const { data } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); return (data && data.payload) || {}; }
async function promoConfig(): Promise<any> { const { data } = await admin.from("site_config").select("payload").eq("id", "promocao").maybeSingle(); return (data && data.payload) || {}; }
function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
const CORREIOS_REFORMA: Record<string, string> = { correios_usuario: "correiosUsuario", correios_codigo_acesso: "correiosCodigoAcesso", correios_cartao_postagem: "correiosCartao" };
async function segredo(chave: string): Promise<string> {
  const { data } = await admin.from("site_segredos").select("valor").eq("chave", chave).maybeSingle();
  if (data && data.valor) return data.valor;
  if (CORREIOS_REFORMA[chave]) { const { data: r } = await admin.from("reforma_config").select("payload").eq("id", "segredos").maybeSingle(); return (r && r.payload && r.payload[CORREIOS_REFORMA[chave]]) || ""; }
  return "";
}
let tokenCorreios: { token: string; exp: number } | null = null;
async function correiosToken(): Promise<string> {
  if (tokenCorreios && tokenCorreios.exp > Date.now() + 60e3) return tokenCorreios.token;
  const usuario = await segredo("correios_usuario"), codigo = await segredo("correios_codigo_acesso"), cartao = await segredo("correios_cartao_postagem");
  if (!usuario || !codigo || !cartao) throw new Error("Envio pelos Correios ainda não configurado.");
  const r = await fetch("https://api.correios.com.br/token/v1/autentica/cartaopostagem", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Basic " + btoa(usuario + ":" + codigo) }, body: JSON.stringify({ numero: cartao }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.token) throw new Error("Correios recusou o acesso: " + (j.msgs || j.message || r.status));
  tokenCorreios = { token: j.token, exp: j.expiraEm ? new Date(j.expiraEm).getTime() : Date.now() + 3600e3 };
  return j.token;
}
async function correiosGet(path: string) {
  const t = await correiosToken();
  const r = await fetch("https://api.correios.com.br" + path, { headers: { Authorization: "Bearer " + t, Accept: "application/json", "Accept-Language": "pt-BR" } });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error("Correios: " + JSON.stringify(j.msgs || j).slice(0, 200)); return j;
}

// data em que o pedido foi entregue (mesma regra do card do cliente)
function entregueEm(p: any): string | null {
  const env = p.envio || {}, hist: any[] = p.historico || [];
  const evs: any[] = [...(env.eventos || [])].sort((a, c) => String(a.em || "").localeCompare(String(c.em || "")));
  const ent = evs.find((e) => /entregue ao destinat/i.test(e.descricao || ""));
  if (ent) return ent.em;
  if (p.status !== "entregue") return null;
  const h = hist.find((x) => /^Status: entregue/.test(String(x.acao || "")));
  return (h && h.em) || p.updated_at;
}
function prazoAte(p: any): string | null { const e = entregueEm(p); if (!e) return null; const d = new Date(e); if (isNaN(d.getTime())) return null; return new Date(d.getTime() + PRAZO_DIAS * 864e5).toISOString(); }
function elegivel(p: any): { ok: boolean; motivo?: string } {
  if ((p.envio || {}).tipo !== "correios") return { ok: false, motivo: "Pedido com retirada na loja: a devolução é feita direto na loja." };
  if (p.devolucao) return { ok: false, motivo: "Devolução já solicitada." };
  if (p.status !== "entregue") return { ok: false, motivo: "A devolução fica disponível depois que o pedido for entregue." };
  const lim = prazoAte(p); if (!lim || new Date(lim).getTime() < Date.now()) return { ok: false, motivo: "O prazo de " + PRAZO_DIAS + " dias após o recebimento terminou." };
  return { ok: true };
}
const pedidoPorToken = async (token: string) => { if (String(token || "").length < 16) return null; const { data } = await admin.from("site_pedidos").select("*").eq("token", String(token)).eq("origem", "promo").maybeSingle(); return data; };
const visao = (d: any) => d ? { status: d.status, solicitadaEm: d.solicitadaEm, motivo: d.motivo, codigoReverso: d.codigoReverso, eventos: d.eventos || [], recebidaEm: d.recebidaEm || null, conferencia: d.conferencia ? { em: d.conferencia.em, ok: !!d.conferencia.ok, relato: d.conferencia.relato || "", pendencias: d.conferencia.pendencias || [] } : null, reembolsoEm: d.reembolsoEm || null } : null;

async function atualizarRastreio(p: any) {
  const d = p.devolucao; if (!d || !d.codigoReverso || ["recebida", "conferida", "pendencia", "reembolsada"].includes(d.status)) return p;
  if (d.rastreadoEm && Date.now() - new Date(d.rastreadoEm).getTime() < 5 * 60e3) return p;
  try {
    const j = await correiosGet("/srorastro/v1/objetos/" + d.codigoReverso + "?resultado=T");
    const ev = (((j.objetos || [])[0] || {}).eventos || []).map((e: any) => ({ em: e.dtHrCriado, descricao: e.descricao, local: e.unidade && e.unidade.endereco ? (e.unidade.endereco.cidade + "/" + e.unidade.endereco.uf) : "" }));
    const evReais = ev.filter((e: any) => !/etiqueta emitida|pr[ée]-?postagem|aguardando postagem/i.test(e.descricao || ""));
    const chegou = ev.some((e: any) => /entregue ao destinat/i.test(e.descricao || ""));
    const nova = { ...d, eventos: ev, rastreadoEm: agoraISO(), status: chegou ? "recebida" : (evReais.length ? "postada" : d.status), ...(chegou ? { recebidaEm: agoraISO() } : {}) };
    await admin.from("site_pedidos").update({ devolucao: nova }).eq("id", p.id);
    return { ...p, devolucao: nova };
  } catch (_e) { return p; }
}

async function solicitar(b: any) {
  let p = await pedidoPorToken(b.token); if (!p) return { error: "Pedido não encontrado." };
  const el = elegivel(p); if (!el.ok) return { error: el.motivo };
  if (b.aceitou !== true) return { error: "Leia e aceite o aviso para continuar." };
  const motivo = txt(b.motivo, 80); if (!MOTIVOS.includes(motivo)) return { error: "Escolha o motivo da devolução." };
  const obs = txt(b.obs, 400);
  const cfg = await gestaoConfig(); const l = (cfg.lojas || []).find((x: any) => x.id === p.loja_id) || {}; const pc = await promoConfig(); const pk = pc.pacote || {};
  const env = p.envio || {}, e = env.endereco || {}, cli = p.cliente || {}; const tel = so(l.telefone), telC = so(cli.telefone);
  const corpo = { idCorreios: await segredo("correios_usuario"),
    remetente: { nome: cli.nome, cpfCnpj: cli.cpf, dddCelular: telC.slice(-11, -9), celular: telC.slice(-9), email: cli.email, endereco: { cep: e.cep, logradouro: e.logradouro, numero: e.numero, complemento: e.complemento || "", bairro: e.bairro, cidade: e.cidade, uf: e.uf } },
    destinatario: { nome: l.razaoSocial || l.nome, cpfCnpj: so(l.cnpj), dddTelefone: tel.slice(0, 2), telefone: tel.slice(2), endereco: { cep: so(l.cep), logradouro: l.endereco, numero: l.numero, complemento: l.complemento || "", bairro: l.bairro, cidade: l.cidade, uf: l.estado } },
    codigoServico: env.codigoServico, pesoInformado: String(pk.pesoG || 300), codigoFormatoObjetoInformado: "2", alturaInformada: String(pk.altura || 5), larguraInformada: String(pk.largura || 11), comprimentoInformado: String(pk.comprimento || 16),
    cienteObjetoNaoProibido: "1", numeroCartaoPostagem: await segredo("correios_cartao_postagem"),
    itensDeclaracaoConteudo: [{ conteudo: ((p.itens || [])[0] || {}).nome || "JOIA", quantidade: String(Math.max(1, Math.floor(Number(((p.itens || [])[0] || {}).quantidade)) || 1)), valor: String((Number(p.subtotal) || 0) / Math.max(1, Math.floor(Number(((p.itens || [])[0] || {}).quantidade)) || 1)) }] };
  const t = await correiosToken();
  const r = await fetch("https://api.correios.com.br/prepostagem/v1/prepostagens", { method: "POST", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.codigoObjeto) return { error: "Não consegui gerar o código de postagem agora. Fale com a gente pelo WhatsApp que resolvemos. (" + JSON.stringify(j.msgs || j).slice(0, 160) + ")" };
  const d = { status: "solicitada", solicitadaEm: agoraISO(), motivo, obs, aceiteEm: agoraISO(), codigoReverso: j.codigoObjeto, idPrePostagem: j.id, eventos: [], historico: [{ em: agoraISO(), acao: "Devolução solicitada pelo cliente: " + motivo }] };
  await admin.from("site_pedidos").update({ devolucao: d, historico: [...(p.historico || []), { em: agoraISO(), acao: "Devolução solicitada (código " + j.codigoObjeto + ")" }], updated_at: agoraISO() }).eq("id", p.id);
  return { ok: true, devolucao: visao(d) };
}

async function admin_(op: string, b: any, user: any, senha: string) {
  const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).eq("origem", "promo").maybeSingle(); if (!p) return { error: "Pedido não encontrado." };
  const d = p.devolucao; if (!d) return { error: "Este pedido não tem devolução." };
  const salvar = async (nova: any, acao: string) => { await admin.from("site_pedidos").update({ devolucao: { ...nova, historico: [...(nova.historico || []), { em: agoraISO(), por: user.nome, acao }] }, historico: [...(p.historico || []), { em: agoraISO(), por: user.nome, acao: "Devolução: " + acao }], updated_at: agoraISO() }).eq("id", p.id); };
  if (op === "admReceber") {
    if (!["solicitada", "postada"].includes(d.status)) return { error: "A peça já consta como recebida." };
    await salvar({ ...d, status: "recebida", recebidaEm: agoraISO() }, "peça recebida na loja"); return { ok: true };
  }
  if (op === "admConferir") {
    if (!["recebida", "pendencia"].includes(d.status)) return { error: "Marque primeiro que a peça chegou na loja." };
    const ok = b.ok === true; const pend = Array.isArray(b.pendencias) ? b.pendencias.map((x: any) => txt(x, 160)).filter(Boolean).slice(0, 12) : []; const relato = txt(b.relato, 600);
    if (!ok && !pend.length && !relato) return { error: "Descreva a pendência encontrada." };
    await salvar({ ...d, status: ok ? "conferida" : "pendencia", conferencia: { em: agoraISO(), por: user.nome, ok, relato, pendencias: pend } }, ok ? "conferência OK" : "conferência com pendência: " + (pend.join("; ") || relato)); return { ok: true };
  }
  if (op === "admReembolsar") {
    if (d.status !== "conferida") return { error: "Só devolve o dinheiro depois da conferência OK." };
    const r = await fetch((Deno.env.get("SUPABASE_URL") || "") + "/functions/v1/promo-api", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "") }, body: JSON.stringify({ op: "admCancelar", params: { id: p.id, motivo: "Devolução do cliente (7 dias) — conferida" + (b.estornadoManual === true ? "" : ""), estornadoManual: b.estornadoManual === true }, senha }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) return { error: j.error || "Não consegui estornar.", precisaManual: j.precisaManual };
    const { data: p2 } = await admin.from("site_pedidos").select("devolucao,historico").eq("id", p.id).maybeSingle();
    await admin.from("site_pedidos").update({ devolucao: { ...((p2 && p2.devolucao) || d), status: "reembolsada", reembolsoEm: agoraISO(), historico: [...(d.historico || []), { em: agoraISO(), por: user.nome, acao: "dinheiro devolvido pela adquirente; venda cancelada; peça voltou ao estoque" }] } }).eq("id", p.id);
    return { ok: true };
  }
  return { error: "op desconhecida" };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  const op = String(b.op || ""), params = b.params || {};
  try {
    if (op === "ver") {
      let p = await pedidoPorToken(params.token); if (!p) return json({ error: "Pedido não encontrado." }, 404);
      p = await atualizarRastreio(p); const el = elegivel(p);
      return json({ ok: true, elegivel: el.ok, aviso: el.ok ? null : el.motivo, prazoAte: prazoAte(p), motivos: MOTIVOS, devolucao: visao(p.devolucao) });
    }
    if (op === "solicitar") { const r: any = await solicitar(params); return json(r, r.error ? 400 : 200); }
    if (op.startsWith("adm")) {
      const cfg = await gestaoConfig(); const user = (cfg.users || []).find((u: any) => sessaoValida(u, b.senha));
      if (!user) return json({ error: "Sessão inválida ou expirada." }, 401);
      if (!(user.nivel === "diretoria" || user.nivel === "gerente")) return json({ error: "Só a gestão mexe na devolução." }, 403);
      const r: any = await admin_(op, params, user, b.senha); return json(r, r && r.error ? 400 : 200);
    }
    return json({ error: "op desconhecida" }, 400);
  } catch (e) { console.error(e); return json({ error: String((e as any)?.message || e) }, 500); }
});
