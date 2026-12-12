// online-api — Vilaça On Line, bloco 1: campanha (Promoção / Live) sobre o produto.
// R-266. Mesmo login do módulo Site (token de sessão no campo "senha"). Tudo atrás da chave site_config 'online':
//   painel=false (padrão) → todas as operações, menos "config", recusam. Nada é público neste bloco.
// Regras: preço digitado à mão; quantidade sai do estoque da loja (reserva origem 'campanha'); no fim do tempo a sobra volta (reserva liberada).
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const num = (v: any) => { const n = Number(v); return isFinite(n) ? n : 0; };
const rid = (p: string) => p + "_" + crypto.randomUUID().replace(/-/g, "").slice(0, 10);

function sessoesVivas(u: any) { const a = Date.now(); return (Array.isArray(u.sessoes) ? u.sessoes : []).filter((s: any) => s && s.token && (!s.exp || Number(s.exp) > a)); }
function sessaoValida(u: any, senha: string) {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_")) return false;
  if (u.bloqueado) return false;
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > Date.now())) return true;
  return sessoesVivas(u).some((s: any) => s.token === senha);
}
function podeSite(u: any) {
  const p = u.permissoes;
  if (p && p.site && typeof p.site.ativo === "boolean") return p.site.ativo;
  return u.nivel === "diretoria" || u.nivel === "gerente";
}

async function chave(): Promise<{ ligada: boolean; painel: boolean }> {
  const { data } = await sb.from("site_config").select("payload").eq("id", "online").maybeSingle();
  const p = (data && data.payload) || {};
  return { ligada: p.ligada === true, painel: p.painel === true };
}

// Quanto da loja está livre para uma peça: estoque da loja − reservas ativas (OS, transferência, promoção, campanha).
async function livreNaLoja(produtoId: string, lojaId: string) {
  const { data: pr } = await sb.from("produtos_estoque").select("payload").eq("id", produtoId).maybeSingle();
  if (!pr) return { prod: null, livre: 0, estoque: 0 };
  const estoque = Math.floor(num(((pr.payload || {}).estoquePorLoja || {})[lojaId]));
  const { data: rs } = await sb.from("estoque_reservas").select("quantidade").eq("produto_id", produtoId).eq("loja_id", lojaId).eq("status", "ativa");
  const reservado = (rs || []).reduce((s: number, r: any) => s + num(r.quantidade), 0);
  return { prod: pr.payload, livre: estoque - reservado, estoque };
}

// Devolve a sobra: libera as reservas ainda ativas dos itens da campanha e a desliga.
async function encerrarCampanha(id: string, motivo: string) {
  const agora = new Date().toISOString();
  const { data: its } = await sb.from("campanha_itens").select("id").eq("campanha_id", id);
  const ids = (its || []).map((i: any) => i.id);
  if (ids.length) await sb.from("estoque_reservas").update({ status: "liberada", updated_at: agora, observacao: "Campanha encerrada: " + motivo }).eq("origem_tipo", "campanha").eq("status", "ativa").in("origem_id", ids);
  await sb.from("campanhas").update({ ativa: false, encerrada_em: agora, updated_at: agora }).eq("id", id);
}
// Campanha com tempo vencido (fim + tolerância) encerra sozinha. Roda a cada chamada do painel.
async function varrer() {
  const { data } = await sb.from("campanhas").select("id,fim,tolerancia_min").eq("ativa", true).not("fim", "is", null);
  const agora = Date.now();
  for (const c of data || []) if (new Date(c.fim).getTime() + num(c.tolerancia_min) * 60e3 <= agora) await encerrarCampanha(c.id, "tempo acabou");
}

async function ativarCampanha(id: string, quem: string) {
  const { data: c } = await sb.from("campanhas").select("*").eq("id", id).maybeSingle();
  if (!c) return { error: "campanha não encontrada" };
  if (c.ativa) return { error: "campanha já está ativa" };
  if (c.encerrada_em) return { error: "campanha já foi encerrada; crie outra" };
  const { data: its } = await sb.from("campanha_itens").select("*").eq("campanha_id", id);
  if (!its || !its.length) return { error: "campanha sem peça" };
  // a mesma peça não pode estar em duas campanhas ativas
  const { data: outras } = await sb.from("campanhas").select("id").eq("ativa", true).neq("id", id);
  if (outras && outras.length) {
    const { data: oi } = await sb.from("campanha_itens").select("produto_id").in("campanha_id", outras.map((o: any) => o.id)).in("produto_id", its.map((i: any) => i.produto_id).filter(Boolean));
    if (oi && oi.length) return { error: "essa peça já está em outra campanha ativa" };
  }
  const feitas: { itemId: string; resId: number }[] = [];
  const desfazer = async () => { for (const f of feitas) await sb.from("estoque_reservas").update({ status: "liberada", updated_at: new Date().toISOString() }).eq("id", f.resId); };
  for (const it of its) {
    if (!it.produto_id) continue;
    const { livre, prod } = await livreNaLoja(it.produto_id, it.loja_id);
    if (!prod) { await desfazer(); return { error: "produto não encontrado" }; }
    if (it.quantidade > livre) { await desfazer(); return { error: `Só há ${Math.max(0, livre)} livre(s) na loja para "${it.nome}" (pediu ${it.quantidade}).` }; }
    const { data: r, error } = await sb.from("estoque_reservas").insert({ produto_id: it.produto_id, loja_id: it.loja_id, quantidade: it.quantidade, origem_tipo: "campanha", origem_id: it.id, status: "ativa", usuario: quem, observacao: "Campanha " + c.nome }).select("id").single();
    if (error || !r) { await desfazer(); return { error: "não consegui reservar o estoque: " + (error?.message || "") }; }
    feitas.push({ itemId: it.id, resId: r.id });
    // conferência depois de reservar: se duas ativações disputaram a última peça, volta atrás (nunca vende a mais)
    const { livre: depois } = await livreNaLoja(it.produto_id, it.loja_id);
    if (depois < 0) { await desfazer(); return { error: `A peça "${it.nome}" acabou na disputa; tente de novo.` }; }
    await sb.from("campanha_itens").update({ reserva_id: r.id }).eq("id", it.id);
  }
  const agora = new Date();
  const fim = c.duracao_min ? new Date(agora.getTime() + num(c.duracao_min) * 60e3).toISOString() : null;
  await sb.from("campanhas").update({ ativa: true, inicio: agora.toISOString(), fim, updated_at: agora.toISOString() }).eq("id", id);
  return { ok: true, id, fim };
}

async function listar(filtro: any) {
  let q = sb.from("campanhas").select("*").order("created_at", { ascending: false }).limit(60);
  if (filtro?.tipo) q = q.eq("tipo", filtro.tipo);
  const { data: camps, error } = await q;
  if (error) throw error;
  const ids = (camps || []).map((c: any) => c.id);
  const { data: its } = ids.length ? await sb.from("campanha_itens").select("*").in("campanha_id", ids) : { data: [] };
  return (camps || []).map((c: any) => ({ ...c, itens: (its || []).filter((i: any) => i.campanha_id === c.id) }));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  const { op, senha } = body || {};
  try {
    const { data: cfgRow } = await sb.from("gestao_config").select("payload").eq("id", "config").single();
    const config = cfgRow?.payload || {};
    const user = (Array.isArray(config.users) ? config.users : []).find((u: any) => sessaoValida(u, senha));
    if (!user) return json({ error: "sessão expirada" }, 401);
    if (!podeSite(user)) return json({ error: "sem permissão para o módulo Site" }, 403);
    const quem = user.apelido || user.nome || "usuário";
    const ch = await chave();
    if (op === "config") return json({ ok: true, ...ch });
    if (!ch.painel) return json({ error: "Vilaça On Line está desligado" }, 403);
    await varrer();

    if (op === "listar") return json({ ok: true, campanhas: await listar(body) });

    if (op === "criar") {
      const tipo = body.tipo;
      if (tipo !== "promocao" && tipo !== "live") return json({ error: "tipo deve ser promocao ou live" }, 400);
      const preco = Math.round(num(body.preco_venda) * 100) / 100, qtd = Math.floor(num(body.quantidade));
      if (!(preco > 0)) return json({ error: "digite o preço da campanha" }, 400);
      if (!(qtd >= 1)) return json({ error: "digite a quantidade (mínimo 1)" }, 400);
      const dur = body.duracao_min === null || body.duracao_min === "" || body.duracao_min === undefined ? null : Math.floor(num(body.duracao_min));
      if (tipo === "promocao" && !(dur && dur >= 1)) return json({ error: "promoção precisa de tempo ativo" }, 400);
      if (dur !== null && (dur < 1 || dur > 60 * 24 * 30)) return json({ error: "tempo ativo inválido (1 min a 30 dias)" }, 400);
      const lojas = (config.lojas || []).map((l: any) => l.id);
      if (!lojas.includes(body.loja_id)) return json({ error: "loja de origem inválida" }, 400);
      const { data: pr } = await sb.from("produtos_estoque").select("id,payload").eq("id", body.produto_id).maybeSingle();
      if (!pr) return json({ error: "produto não encontrado" }, 404);
      const nomeProd = (pr.payload?.site?.nome || pr.payload?.nome || "Peça");
      const campId = rid("camp"), itemId = rid("ci");
      const { error: e1 } = await sb.from("campanhas").insert({ id: campId, tipo, nome: String(body.nome || (tipo === "live" ? "Live: " : "Promoção: ") + nomeProd).slice(0, 120), duracao_min: dur, reserva_min: tipo === "live" ? 5 : 15, fila: tipo === "live", criado_por: quem });
      if (e1) throw e1;
      const { error: e2 } = await sb.from("campanha_itens").insert({ id: itemId, campanha_id: campId, produto_id: pr.id, nome: nomeProd, preco_cheio: num(pr.payload?.precoVenda) || null, preco_venda: preco, quantidade: qtd, loja_id: body.loja_id, limite_cpf: Math.max(0, Math.floor(num(body.limite_cpf))) });
      if (e2) { await sb.from("campanhas").delete().eq("id", campId); throw e2; }
      if (body.ativar) { const r = await ativarCampanha(campId, quem); if ((r as any).error) return json({ ...r, id: campId, criada: true }, 409); return json({ ok: true, id: campId, ativa: true, fim: (r as any).fim }); }
      return json({ ok: true, id: campId, ativa: false });
    }
    if (op === "ativar") { const r = await ativarCampanha(String(body.id), quem); return (r as any).error ? json(r, 409) : json(r); }
    if (op === "encerrar") {
      const { data: c } = await sb.from("campanhas").select("id,ativa").eq("id", body.id).maybeSingle();
      if (!c) return json({ error: "campanha não encontrada" }, 404);
      await encerrarCampanha(c.id, "encerrada por " + quem);
      return json({ ok: true });
    }
    return json({ error: "op desconhecida" }, 400);
  } catch (e) {
    return json({ error: String((e as any)?.message || e) }, 500);
  }
});
