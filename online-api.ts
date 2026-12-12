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

// ---------- R-271 Live: cadastro da live e das peças (campanha tipo "live" guarda as peças) ----------
function ytId(v: string): string | null {
  const m = String(v || "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|live\/|embed\/|shorts\/))([A-Za-z0-9_-]{6,20})/) || String(v || "").match(/^([A-Za-z0-9_-]{11})$/);
  return m ? m[1] : null;
}
async function liveCompleta(id: string) {
  const { data: lv } = await sb.from("lives").select("*").eq("id", id).maybeSingle(); if (!lv) return null;
  const { data: its } = lv.campanha_id ? await sb.from("campanha_itens").select("*").eq("campanha_id", lv.campanha_id).order("ordem") : { data: [] };
  const ids = (its || []).map((i: any) => i.id);
  const { data: fila } = ids.length ? await sb.from("fila_compra").select("item_id,status").in("item_id", ids).in("status", ["aguardando", "processando", "na_vez"]) : { data: [] };
  const { data: peds } = lv.campanha_id ? await sb.from("site_pedidos").select("itens,status").eq("origem", "online").eq("campanha_id", lv.campanha_id).in("status", ["reservado", "aguardando_pagamento"]) : { data: [] };
  return { ...lv, itens: (its || []).map((i: any) => ({ ...i, restam: Math.max(0, num(i.quantidade) - num(i.vendidos)),
    fila: (fila || []).filter((f: any) => f.item_id === i.id && f.status !== "na_vez").length,
    pagando: (peds || []).filter((pp: any) => (pp.itens || []).some((x: any) => x.campanhaItemId === i.id)).length })) };
}
// reserva o estoque de UMA peça numa campanha que já está no ar (peça criada/liberada durante a live)
async function reservarItemAtivo(it: any, nomeCamp: string, quem: string) {
  if (!it.produto_id) return { ok: true };
  const { livre, prod } = await livreNaLoja(it.produto_id, it.loja_id);
  if (!prod) return { error: "produto não encontrado" };
  if (it.quantidade > livre) return { error: `Só há ${Math.max(0, livre)} livre(s) na loja para "${it.nome}" (pediu ${it.quantidade}).` };
  const { data: r, error } = await sb.from("estoque_reservas").insert({ produto_id: it.produto_id, loja_id: it.loja_id, quantidade: it.quantidade, origem_tipo: "campanha", origem_id: it.id, status: "ativa", usuario: quem, observacao: "Campanha " + nomeCamp }).select("id").single();
  if (error || !r) return { error: "não consegui reservar o estoque: " + (error?.message || "") };
  const { livre: depois } = await livreNaLoja(it.produto_id, it.loja_id);
  if (depois < 0) { await sb.from("estoque_reservas").update({ status: "liberada", updated_at: new Date().toISOString() }).eq("id", r.id); return { error: `A peça "${it.nome}" acabou na disputa; tente de novo.` }; }
  await sb.from("campanha_itens").update({ reserva_id: r.id }).eq("id", it.id);
  return { ok: true };
}
async function opLive(op: string, body: any, quem: string, config: any): Promise<Response> {
  if (op === "lives_listar") {
    const { data: lvs } = await sb.from("lives").select("id").order("created_at", { ascending: false }).limit(30);
    const out = []; for (const l of lvs || []) { const c = await liveCompleta(l.id); if (c) out.push(c); }
    return json({ ok: true, lives: out });
  }
  if (op === "live_salvar") {
    const titulo = String(body.titulo || "").trim().slice(0, 120); if (!titulo) return json({ error: "digite o título da live" }, 400);
    const plataforma = ["youtube", "instagram", "tiktok"].includes(body.plataforma) ? body.plataforma : "youtube";
    const url = String(body.url || "").trim(); if (url && !/^https:\/\//.test(url)) return json({ error: "o link precisa começar com https://" }, 400);
    const youtube_id = plataforma === "youtube" ? ytId(url) : null;
    if (plataforma === "youtube" && url && !youtube_id) return json({ error: "não reconheci o link do YouTube" }, 400);
    if (body.id) { const { error } = await sb.from("lives").update({ titulo, plataforma, url: url || null, youtube_id, updated_at: new Date().toISOString() }).eq("id", body.id); if (error) throw error; return json({ ok: true, id: body.id }); }
    const id = rid("live"); const { error } = await sb.from("lives").insert({ id, titulo, plataforma, url: url || null, youtube_id, criado_por: quem }); if (error) throw error; return json({ ok: true, id });
  }
  const { data: lv } = await sb.from("lives").select("*").eq("id", String(body.live_id || body.id || "")).maybeSingle();
  if (op === "live_status") {
    if (!lv) return json({ error: "live não encontrada" }, 404);
    const novo = body.status;
    if (novo === "ao_vivo") {
      if (lv.status === "encerrada") return json({ error: "essa live já terminou; crie outra" }, 409);
      const { data: outra } = await sb.from("lives").select("id").eq("status", "ao_vivo").neq("id", lv.id).limit(1); if (outra && outra.length) return json({ error: "já existe outra live no ar; encerre-a primeiro" }, 409);
      if (lv.campanha_id) { const { data: c } = await sb.from("campanhas").select("ativa").eq("id", lv.campanha_id).maybeSingle(); if (c && !c.ativa) { const r: any = await ativarCampanha(lv.campanha_id, quem); if (r.error) return json(r, 409); } }
      await sb.from("lives").update({ status: "ao_vivo", inicio: lv.inicio || new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", lv.id);
      return json({ ok: true });
    }
    if (novo === "encerrada") {
      if (lv.campanha_id) await encerrarCampanha(lv.campanha_id, "live encerrada por " + quem);
      await sb.from("lives").update({ status: "encerrada", fim: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", lv.id);
      // peças criadas só para a live saem da loja (o estoque que sobrou continua no cadastro)
      const { data: its } = lv.campanha_id ? await sb.from("campanha_itens").select("produto_id").eq("campanha_id", lv.campanha_id) : { data: [] };
      for (const i of its || []) { if (!i.produto_id) continue; const { data: pr } = await sb.from("produtos_estoque").select("payload").eq("id", i.produto_id).maybeSingle(); if (pr && pr.payload && pr.payload.live === true) await sb.from("produtos_estoque").update({ payload: { ...pr.payload, site: { ...(pr.payload.site || {}), publicado: false } }, updated_at: new Date().toISOString() }).eq("id", i.produto_id); }
      return json({ ok: true });
    }
    return json({ error: "status inválido" }, 400);
  }
  if (op === "live_item") {
    if (!lv) return json({ error: "live não encontrada" }, 404);
    if (lv.status === "encerrada") return json({ error: "essa live já terminou" }, 409);
    const lojas = (config.lojas || []).map((l: any) => l.id); if (!lojas.includes(body.loja_id)) return json({ error: "loja de origem inválida" }, 400);
    const preco = Math.round(num(body.preco_venda) * 100) / 100, qtd = Math.floor(num(body.quantidade));
    if (!(preco > 0)) return json({ error: "digite o preço" }, 400); if (!(qtd >= 1)) return json({ error: "digite a quantidade (mínimo 1)" }, 400);
    let produtoId = String(body.produto_id || ""), nome = String(body.nome || "").trim().slice(0, 120), cheio: number | null = null;
    if (produtoId) { const { data: pr } = await sb.from("produtos_estoque").select("id,payload").eq("id", produtoId).maybeSingle(); if (!pr) return json({ error: "produto não encontrado" }, 404); nome = nome || (pr.payload?.site?.nome || pr.payload?.nome || "Peça"); cheio = num(pr.payload?.precoVenda) || null; }
    else {
      // cadastro rápido: vira produto no estoque da loja, marcado "live" (fica fora da vitrine; só aparece na live)
      if (!nome) return json({ error: "digite o nome da peça" }, 400);
      produtoId = rid("prodest_live");
      const payload = { id: produtoId, nome, tipo: "Peça", unidade: "un", vendavel: true, precoVenda: preco, estoquePorLoja: { [body.loja_id]: qtd }, codigoInterno: "LIVE" + Date.now().toString().slice(-6), fornecedor: "VILAÇA", regimeItem: "novo", live: true, temporario: true, fotos: [], site: { publicado: false, nome } };
      const { error: ep } = await sb.from("produtos_estoque").insert({ id: produtoId, payload }); if (ep) throw ep;
    }
    let campId = lv.campanha_id;
    if (!campId) { campId = rid("camp"); const { error: ec } = await sb.from("campanhas").insert({ id: campId, tipo: "live", nome: "Live: " + lv.titulo.slice(0, 100), live_id: lv.id, duracao_min: null, reserva_min: 5, fila: true, criado_por: quem }); if (ec) throw ec; await sb.from("lives").update({ campanha_id: campId }).eq("id", lv.id); }
    const { data: ex } = await sb.from("campanha_itens").select("codigo_curto").eq("campanha_id", campId);
    const codigo = String(Math.max(0, ...(ex || []).map((x: any) => parseInt(x.codigo_curto) || 0)) + 1);
    const itemId = rid("ci"); const liberado = body.liberado !== false;
    // foto tirada na hora (JPEG enviado pelo painel)
    let midias: string[] = []; const m = String(body.foto_data || "").match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (m && m[2].length < 4_000_000) { try { const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)); const path = `live/${itemId}.${m[1] === "jpeg" ? "jpg" : m[1]}`; const { error: eu } = await sb.storage.from("site-produtos").upload(path, bytes, { contentType: `image/${m[1]}`, upsert: true }); if (!eu) midias = [sb.storage.from("site-produtos").getPublicUrl(path).data.publicUrl]; } catch (_e) { /* sem foto: a peça continua */ } }
    const { error: ei } = await sb.from("campanha_itens").insert({ id: itemId, campanha_id: campId, produto_id: produtoId, codigo_curto: codigo, nome, preco_cheio: cheio, preco_venda: preco, quantidade: qtd, loja_id: body.loja_id, limite_cpf: Math.max(0, Math.floor(num(body.limite_cpf))), liberado, liberado_em: liberado ? new Date().toISOString() : null, midias, ordem: parseInt(codigo) });
    if (ei) throw ei;
    if (lv.status === "ao_vivo") {
      const { data: c } = await sb.from("campanhas").select("ativa,nome").eq("id", campId).maybeSingle();
      let r: any = { ok: true };
      if (c && c.ativa) { const { data: it } = await sb.from("campanha_itens").select("*").eq("id", itemId).maybeSingle(); r = await reservarItemAtivo(it, c.nome, quem); }
      else r = await ativarCampanha(campId, quem);
      if (r.error) { await sb.from("campanha_itens").delete().eq("id", itemId); return json(r, 409); }
    }
    return json({ ok: true, id: itemId, codigo });
  }
  if (op === "live_liberar") {
    const { data: it } = await sb.from("campanha_itens").select("id").eq("id", String(body.item_id || "")).maybeSingle(); if (!it) return json({ error: "peça não encontrada" }, 404);
    const lib = body.liberado !== false; await sb.from("campanha_itens").update({ liberado: lib, liberado_em: lib ? new Date().toISOString() : null }).eq("id", it.id); return json({ ok: true });
  }
  if (op === "live_item_remover") {
    const { data: it } = await sb.from("campanha_itens").select("*").eq("id", String(body.item_id || "")).maybeSingle(); if (!it) return json({ error: "peça não encontrada" }, 404);
    if (num(it.vendidos) > 0) return json({ error: "essa peça já tem venda ou gente pagando; não dá para tirar" }, 409);
    const { count } = await sb.from("fila_compra").select("id", { count: "exact", head: true }).eq("item_id", it.id).in("status", ["aguardando", "processando", "na_vez"]); if (count) return json({ error: "tem gente na fila dessa peça" }, 409);
    if (it.reserva_id) await sb.from("estoque_reservas").update({ status: "liberada", updated_at: new Date().toISOString(), observacao: "Peça tirada da live" }).eq("id", it.reserva_id).eq("status", "ativa");
    await sb.from("fila_compra").delete().eq("item_id", it.id); await sb.from("campanha_itens").delete().eq("id", it.id); return json({ ok: true });
  }
  return json({ error: "op desconhecida" }, 400);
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
    if (op === "lives_listar" || (typeof op === "string" && op.startsWith("live_"))) return await opLive(op, body, quem, config);
    return json({ error: "op desconhecida" }, 400);
  } catch (e) {
    return json({ error: String((e as any)?.message || e) }, 500);
  }
});
