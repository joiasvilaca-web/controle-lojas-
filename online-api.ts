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
function podeReforma(u: any) {   // mesma regra do card Serviço On Line (reforma-api)
  const p = u.permissoes;
  if (p && p.reforma && typeof p.reforma.ativo === "boolean") return p.reforma.ativo;
  return u.nivel !== "oficina";
}
// a sessão pode ter uma loja extra autorizada pela gerência (users[].sessoes[].lojaExtra)
function lojasDaSessao(u: any, token: string): string[] {
  const base: string[] = Array.isArray(u?.lojas) ? u.lojas.map(String) : [];
  const s = (Array.isArray(u?.sessoes) ? u.sessoes : []).find((x: any) => x && x.token === token);
  const e = s && s.lojaExtra;
  return e && e.id && Number(e.ate) > Date.now() && !base.includes(String(e.id)) ? [...base, String(e.id)] : base;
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
    // R-274: data e hora programadas (ISO em UTC vindo da tela, já convertido de Brasília). Vazio tira a programação; passado é recusado.
    let agendada: string | null | undefined = undefined;
    if ("agendada_para" in body) {
      const bruto = String(body.agendada_para || "").trim();
      if (!bruto) agendada = null;
      else { const t = Date.parse(bruto); if (!isFinite(t)) return json({ error: "data e hora da live inválidas" }, 400); if (t < Date.now() - 60e3) return json({ error: "a data da live não pode ser no passado" }, 400); agendada = new Date(t).toISOString(); }
    }
    if (body.id) { const upd: any = { titulo, plataforma, url: url || null, youtube_id, updated_at: new Date().toISOString() }; if (agendada !== undefined) upd.agendada_para = agendada; const { error } = await sb.from("lives").update(upd).eq("id", body.id); if (error) throw error; return json({ ok: true, id: body.id }); }
    const id = rid("live"); const ins: any = { id, titulo, plataforma, url: url || null, youtube_id, criado_por: quem }; if (agendada) ins.agendada_para = agendada; const { error } = await sb.from("lives").insert(ins); if (error) throw error; return json({ ok: true, id });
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


// ============================================================================================
// R-272 (bloco 7): pedidos on line pagos → nota, etiqueta dos Correios, postado, recebido. Mesmo contrato dos Correios para todas as lojas.
// Nunca manda mensagem à cliente. Etiqueta só com a NF-e anexada (R-265) e com a adquirente confirmando AO VIVO (R-256).
// ============================================================================================
const PAGOS = ["pago", "conferido", "separado", "enviado", "entregue"];
const so = (v: any) => String(v ?? "").replace(/\D/g, "");
const txt = (v: any, n = 200) => String(v ?? "").trim().slice(0, n);
const r2 = (v: number) => Math.round(v * 100) / 100;
const qtdDe = (it: any) => Math.max(1, Math.floor(num(it && it.quantidade)) || 1);
const notaDe = (pg: any) => String((pg && (pg.numeroNota || pg.notaFiscal)) || "");
// Correios: a mesma conta do Serviço On Line (reforma_config id=segredos) serve à Loja On Line — vale a de site_segredos se houver, senão a do Serviço On Line.
const CORREIOS_REFORMA: Record<string, string> = { correios_usuario: "correiosUsuario", correios_codigo_acesso: "correiosCodigoAcesso", correios_cartao_postagem: "correiosCartao" };
async function segredo(c: string): Promise<string> {
  const { data } = await sb.from("site_segredos").select("valor").eq("chave", c).maybeSingle();
  if (data && data.valor) return data.valor;
  if (CORREIOS_REFORMA[c]) { const { data: r } = await sb.from("reforma_config").select("payload").eq("id", "segredos").maybeSingle(); return (r && r.payload && r.payload[CORREIOS_REFORMA[c]]) || ""; }
  return "";
}
let tokenCorreios: { token: string; exp: number } | null = null;
async function correiosToken(): Promise<string> {
  if (tokenCorreios && tokenCorreios.exp > Date.now() + 60e3) return tokenCorreios.token;
  const usuario = await segredo("correios_usuario"), codigo = await segredo("correios_codigo_acesso"), cartao = await segredo("correios_cartao_postagem");
  if (!usuario || !codigo || !cartao) throw new Error("Envio pelos Correios ainda não configurado.");
  const r = await fetch("https://api.correios.com.br/token/v1/autentica/cartaopostagem", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Basic " + btoa(usuario + ":" + codigo) }, body: JSON.stringify({ numero: cartao }) });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.token) throw new Error("Correios recusou o acesso: " + (j.msgs || j.message || r.status));
  tokenCorreios = { token: j.token, exp: j.expiraEm ? new Date(j.expiraEm).getTime() : Date.now() + 3600e3 }; return j.token;
}
async function correiosGet(path: string) {
  const t = await correiosToken(); const r = await fetch("https://api.correios.com.br" + path, { headers: { Authorization: "Bearer " + t, Accept: "application/json" } });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error("Correios: " + JSON.stringify(j.msgs || j).slice(0, 200)); return j;
}
function chaveNFeInfo(c: string): { ok: boolean; cnpj?: string; numero?: string; erro?: string } {
  const d = so(c); if (d.length !== 44) return { ok: false, erro: "a chave tem " + d.length + " números (são 44)" };
  let soma = 0, peso = 2; for (let i = 42; i >= 0; i--) { soma += Number(d[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const r = soma % 11; const dv = r < 2 ? 0 : 11 - r; if (dv !== Number(d[43])) return { ok: false, erro: "dígito verificador da chave não confere (digitação errada?)" };
  return { ok: true, cnpj: d.slice(6, 20), numero: String(Number(d.slice(25, 34))) };
}
async function viaDoPedido(p: any): Promise<any> {
  const id = p.pagamento && p.pagamento.viaId; if (!id) return null;
  const { data } = await sb.from("ordens_servico").select("id,payload").eq("id", id).maybeSingle(); return data ? { id: data.id, ...(data.payload || {}) } : null;
}
const VIA_NA_FABRICA = ["aguardando", "enviado_fabrica", "em_producao", "pendencia"];
const dmy = (iso: string) => String(iso || "").split("-").reverse().join("/");
// R-379: para o painel — marca o pedido pago que tem outro pedido pago do mesmo CPF com a mesma peça (Loja On Line ou Promoção, até 24 h de diferença)
const prodIdsRep = (itens: any[]) => [...new Set((itens || []).map((i: any) => String((i && i.produtoId) || "")).filter(Boolean))];
async function marcarRepetidas(peds: any[]) {
  try {
    const alvo = peds.filter((p: any) => PAGOS.includes(p.status) && so((p.cliente || {}).cpf).length === 11); if (!alvo.length) return;
    const cpfs = [...new Set(alvo.map((p: any) => so(p.cliente.cpf)))];
    const { data } = await sb.from("site_pedidos").select("id,numero,origem,status,cliente,itens,created_at").in("cliente->>cpf", cpfs).in("origem", ["promo", "online"]).in("status", PAGOS).limit(1000);
    for (const p of alvo) {
      const pr = prodIdsRep(p.itens); const t = new Date(p.created_at).getTime();
      const outros = (data || []).filter((o: any) => String(o.id) !== String(p.id) && so((o.cliente || {}).cpf) === so(p.cliente.cpf) && Math.abs(new Date(o.created_at).getTime() - t) <= 24 * 3600e3 && prodIdsRep(o.itens).some((x) => pr.includes(x)));
      if (outros.length) p.repetida = { com: outros.map((o: any) => ({ numero: o.numero, origem: o.origem })), confirmadaPelaCliente: !!((p.envio || {}).repeticaoConfirmada), ok: (p.pagamento || {}).repeticaoOk || null };
    }
  } catch (e) { console.error("repetidas", String((e as any)?.message || e).slice(0, 80)); }
}
const numsRep = (r: any) => ((r && r.com) || []).map((o: any) => "#" + o.numero + (o.origem === "promo" ? " (Promoção)" : "")).join(", ");
function situacaoPed(p: any, via: any): { cod: string; texto: string } {
  const pg = p.pagamento || {}; const env = p.envio || {};
  if (pg.alertaAdquirente && ["enviado", "entregue"].includes(p.status)) return { cod: "alerta", texto: "CONTESTAÇÃO no cartão — monte o dossiê de defesa" };   // R-417
  if (pg.alertaAdquirente) return { cod: "alerta", texto: "ALERTA da adquirente — diretoria precisa resolver" };
  if (pg.risco && !pg.risco.liberado && ["pago", "conferido", "separado"].includes(p.status)) return { cod: "alerta", texto: "TRAVADO para conferência: " + (pg.risco.motivos || []).join("; ") };   // R-417
  if (pg.estornoPendente) return { cod: "alerta", texto: "Estorno pedido à Yapay — aguardando a confirmação" };   // R-283
  if (p.status === "cancelado") return pg.alertaNota ? { cod: "nota_cancelar", texto: "CANCELADO e estornado — cancele a NF-e nº " + (pg.alertaNota.numero || "") + " no emissor" } : { cod: "cancelado", texto: "Cancelado e estornado" };
  if (p.status === "entregue") return { cod: "recebido", texto: env.tipo === "retirada" ? "Retirado na loja" : "Recebido pela cliente" };
  if (p.status === "enviado") return { cod: "postado", texto: "Postado nos Correios" + (env.codigoRastreio ? " — " + env.codigoRastreio : "") };
  if (p.repetida && !pg.repeticaoOk && !env.repeticaoConfirmada) return { cod: "alerta", texto: "Possível compra repetida: mesmo CPF e mesma peça no " + numsRep(p.repetida) + " — fale com a cliente antes de enviar" };   // R-379
  if (pg.aguardaFabrica) return { cod: "agenda", texto: "Aguardando vaga na agenda da fábrica" };
  if (via && via.status === "cancelado") return { cod: "cancelada", texto: "Via da fábrica cancelada" };
  if (via && VIA_NA_FABRICA.includes(via.status)) return { cod: "fabrica", texto: "Na fábrica — previsão " + dmy(via.data) };
  if (via && !["oficina_pronto", "pronto", "entregue"].includes(via.status)) return { cod: "fabrica", texto: "Via da fábrica em " + via.status };
  if (env.tipo === "retirada") return { cod: "retirada", texto: "Pronto para retirada na loja" };
  if (p.status === "separado") return { cod: "etiqueta", texto: "Etiqueta gerada — falta postar" };
  if (!pg.chaveNFe) return { cod: "nota", texto: "Falta anexar a nota fiscal" };
  return { cod: "etiqueta_falta", texto: "Nota anexada — falta gerar a etiqueta" };
}
async function marcarViaEntregue(p: any, por: string, como: string) {
  const via = await viaDoPedido(p); if (!via || via.status === "entregue" || via.status === "cancelado") return;
  const ag = new Date().toISOString(); const { id, ...resto } = via;
  await sb.from("ordens_servico").update({ payload: { ...resto, status: "entregue", statusEm: Date.now(), recebidoEm: Date.now(), historico: [...(resto.historico || []), { em: ag, por, acao: "Entregue (" + como + ") — Vilaça On Line" }] }, updated_at: ag }).eq("id", id);
}
const b64Utf8 = (str: string) => { const bytes = new TextEncoder().encode(str); let bin = ""; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]); return btoa(bin); };
const escH = (v: any) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" } as any)[c]);
async function gmailToken(): Promise<string> {
  const clientId = Deno.env.get("GOOGLE_OAUTH_CLIENT_ID"), clientSecret = Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET"), refreshToken = Deno.env.get("GMAIL_REFRESH_TOKEN");
  if (!clientId || !clientSecret || !refreshToken) throw new Error("Gmail não configurado.");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }) });
  const j = await r.json(); if (!j.access_token) throw new Error("Gmail: sem acesso."); return j.access_token;
}
// R-281: e-mail "postado" (único disparo; só e-mail). Devolve a data do envio ou null.
async function avisoPostado(p: any): Promise<string | null> {
  const cli = p.cliente || {}; if (!cli.email) return null;
  const primeiro = String(cli.nome || "").trim().split(/\s+/)[0] || ""; const rastreio = String((p.envio || {}).codigoRastreio || ""); const link = "https://vilaca.app/conta?pedido=" + encodeURIComponent(p.numero);
  const texto = `Olá${primeiro ? ", " + primeiro : ""}! Seu pedido nº ${p.numero} foi postado nos Correios.\nCódigo de rastreio: ${rastreio}\nAcompanhe: ${link}\n\nVilaça Joias`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:480px"><p>Olá${primeiro ? ", <b>" + escH(primeiro) + "</b>" : ""}! Seu pedido nº <b>${escH(p.numero)}</b> foi postado nos Correios.</p><p>Código de rastreio: <b>${escH(rastreio)}</b></p><p><a href="${escH(link)}">Acompanhar meu pedido</a></p><p style="color:#666">Vilaça Joias</p></div>`;
  try {
    const from = Deno.env.get("GMAIL_FROM_EMAIL") || "vilacajoias3@gmail.com"; const bd = "alt_" + crypto.randomUUID().replace(/-/g, ""); const q = (x: string) => x.replace(/(.{76})/g, "$1\r\n");
    const raw = b64Utf8([`From: Vilaça Joias <${from}>`, `To: ${cli.email}`, `Subject: =?UTF-8?B?${b64Utf8(`Seu pedido ${p.numero} foi postado · Vilaça Joias`)}?=`, "MIME-Version: 1.0", `Content-Type: multipart/alternative; boundary="${bd}"`, "",
      `--${bd}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", q(b64Utf8(texto)), `--${bd}`, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", q(b64Utf8(html)), `--${bd}--`, ""].join("\r\n")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST", headers: { Authorization: "Bearer " + await gmailToken(), "Content-Type": "application/json" }, body: JSON.stringify({ raw }) });
    if (!r.ok) throw new Error("Gmail " + r.status); return new Date().toISOString();
  } catch (e) { console.error("email postado", e); return null; }
}
async function atualizarRastreioPed(p: any) {
  const j = await correiosGet("/srorastro/v1/objetos/" + p.envio.codigoRastreio + "?resultado=T");
  const ev = (((j.objetos || [])[0] || {}).eventos || []).map((e: any) => ({ em: e.dtHrCriado, descricao: e.descricao, local: e.unidade && e.unidade.endereco ? (e.unidade.endereco.cidade + "/" + e.unidade.endereco.uf) : "" }));
  const entregue = ev.some((e: any) => /entregue ao destinat/i.test(e.descricao || ""));
  const evReais = ev.filter((e: any) => !/etiqueta emitida|pr[ée]-?postagem|aguardando postagem/i.test(e.descricao || ""));   // R-343: "etiqueta emitida" NÃO é postagem
  const novo = entregue ? "entregue" : (evReais.length ? "enviado" : p.status);
  const mudou = novo !== p.status; const ag = new Date().toISOString();
  // R-281: "postado" vem do rastreio dos Correios; no 1º evento sai UM e-mail à cliente (só e-mail, sem WhatsApp)
  const emailPostadoEm = !p.envio.emailPostadoEm && evReais.length > 0 && ["pago", "conferido", "separado"].includes(p.status) ? await avisoPostado(p) : null;
  await sb.from("site_pedidos").update({ envio: { ...p.envio, eventos: ev, ...(emailPostadoEm ? { emailPostadoEm } : {}) }, status: novo, ...(mudou ? { historico: [...(p.historico || []), { em: ag, por: "SISTEMA", acao: novo === "entregue" ? "Entregue pelos Correios" : "Postado nos Correios (objeto em trânsito)" }] } : {}), updated_at: ag }).eq("id", p.id);
  if (novo === "entregue" && mudou) await marcarViaEntregue(p, "SISTEMA", "Correios");
  return { eventos: ev, entregue };
}
async function chamarCheckout(op: string, corpo: any): Promise<any> {
  const tk = await segredo("online_cron_token"); if (!tk) return { ok: false, erro: "token interno não configurado" };
  const r = await fetch(Deno.env.get("SUPABASE_URL")! + "/functions/v1/online-checkout", { method: "POST", headers: { "Content-Type": "application/json", "x-cron-token": tk, Authorization: "Bearer " + Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, apikey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")! }, body: JSON.stringify({ op, ...corpo }) });
  return await r.json().catch(() => ({ ok: false, erro: "sem resposta" }));
}
async function ligarChaveNFePed(p: any, chave: string, por: string): Promise<any> {
  const info = chaveNFeInfo(chave); if (!info.ok) return { error: "Chave da nota inválida: " + info.erro };
  const cfgR = await sb.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); const l = ((cfgR.data?.payload?.lojas || []) as any[]).find((x: any) => x.id === p.loja_id) || {};
  if (so(l.cnpj) && so(l.cnpj) !== info.cnpj) return { error: "Esta nota é de outro CNPJ (" + info.cnpj + "), não da loja do pedido (" + so(l.cnpj) + ")." };
  const { data: dup } = await sb.from("site_pedidos").select("numero").eq("pagamento->>chaveNFe", so(chave)).neq("id", p.id).limit(1);
  if (dup && dup.length) return { error: "Esta nota já está no pedido #" + dup[0].numero + "." };
  const pg = p.pagamento || {}; const ag = new Date().toISOString();
  await sb.from("site_pedidos").update({ pagamento: { ...pg, chaveNFe: so(chave), numeroNota: info.numero, notaFiscal: info.numero }, historico: [...(p.historico || []), { em: ag, por, acao: "Nota fiscal nº " + info.numero + " ligada ao pedido (chave da NF-e)" }], updated_at: ag }).eq("id", p.id);
  return { ok: true, nota: info.numero };
}
async function gerarEtiquetaPed(p: any, por: string): Promise<any> {
  const env = p.envio || {}; const pg = p.pagamento || {};
  if (env.tipo !== "correios") return { error: "Este pedido é de retirada na loja." };
  if (!PAGOS.includes(p.status) || ["enviado", "entregue"].includes(p.status)) return { error: "Pedido " + p.status + ": não gera etiqueta." };
  if (env.codigoRastreio) return { ok: true, codigoRastreio: env.codigoRastreio };
  if (pg.aguardaFabrica) return { error: "A peça de produção ainda não entrou na agenda da fábrica." };
  const via = await viaDoPedido(p); if (via && !["oficina_pronto", "pronto", "entregue"].includes(via.status)) return { error: "A peça ainda está na fábrica (via em " + via.status + "). A etiqueta só sai com a via LIBERADO FÁBRICA ou PRONTO." };
  if (!pg.chaveNFe) return { error: "Sem a nota fiscal anexada a etiqueta não é gerada. Anexe a nota do pedido." };   // R-265
  const ag = await chamarCheckout("confAoVivo", { id: p.id }); if (!ag.ok) return { error: "Não consegui conferir o pagamento: " + (ag.erro || ag.error || "sem resposta") }; if (ag.bloqueio) return { error: ag.bloqueio };   // R-256
  const cfgR = await sb.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); const l = ((cfgR.data?.payload?.lojas || []) as any[]).find((x: any) => x.id === p.loja_id) || {};
  const pcR = await sb.from("site_config").select("payload").eq("id", "promocao").maybeSingle(); const pk = (pcR.data?.payload?.pacote) || {};
  const tel = so(l.telefone), telC = so((p.cliente || {}).telefone), e = env.endereco || {};
  const corpo = { idCorreios: await segredo("correios_usuario"),
    remetente: { nome: l.razaoSocial || l.nome, cpfCnpj: so(l.cnpj), dddTelefone: tel.slice(0, 2), telefone: tel.slice(2), endereco: { cep: so(l.cep), logradouro: l.endereco, numero: l.numero, complemento: l.complemento || "", bairro: l.bairro, cidade: l.cidade, uf: l.estado } },
    destinatario: { nome: (p.cliente || {}).nome, cpfCnpj: (p.cliente || {}).cpf, dddCelular: telC.slice(-11, -9), celular: telC.slice(-9), email: (p.cliente || {}).email, endereco: { cep: e.cep, logradouro: e.logradouro, numero: e.numero, complemento: e.complemento, bairro: e.bairro, cidade: e.cidade, uf: e.uf } },
    codigoServico: env.codigoServico, pesoInformado: String(pk.pesoG || 300), codigoFormatoObjetoInformado: "2", alturaInformada: String(pk.altura || 5), larguraInformada: String(pk.largura || 11), comprimentoInformado: String(pk.comprimento || 16),
    servicosAdicionais: [{ codigoServicoAdicional: "019", valorDeclarado: String(r2(num(p.subtotal) * 0.30)) }],   // R-282: seguro (valor declarado) = 30% do valor das peças
    cienteObjetoNaoProibido: "1", chaveNFe: String(pg.chaveNFe), numeroNotaFiscal: String(notaDe(pg) || ""), numeroCartaoPostagem: await segredo("correios_cartao_postagem"),
    itensDeclaracaoConteudo: (p.itens || []).slice(0, 5).map((i: any) => ({ conteudo: i.nome || "JOIA", quantidade: String(qtdDe(i)), valor: String(r2(num(i.preco))) })) };
  const t = await correiosToken();
  const r = await fetch("https://api.correios.com.br/prepostagem/v1/prepostagens", { method: "POST", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.codigoObjeto) return { error: "Correios não gerou a etiqueta: " + JSON.stringify(j.msgs || j).slice(0, 300) };
  await sb.from("site_pedidos").update({ envio: { ...env, codigoRastreio: j.codigoObjeto, idPrePostagem: j.id }, status: "separado", historico: [...(p.historico || []), { em: new Date().toISOString(), por, acao: "Etiqueta gerada — rastreio " + j.codigoObjeto }], updated_at: new Date().toISOString() }).eq("id", p.id);
  return { ok: true, codigoRastreio: j.codigoObjeto };
}
type Acesso = { lojas: string[] | null; gestao: boolean; site: boolean };   // lojas null = todas (diretoria)
const PEND_COD = ["alerta", "agenda", "nota", "etiqueta_falta", "etiqueta", "retirada", "nota_cancelar"];   // o que espera ação de alguém da loja
const SO_GESTAO = ["ped_nota", "ped_nota_chave", "ped_etiqueta", "ped_postado", "ped_etiqueta_pdf", "ped_etiqueta_impressa", "ped_cancelar", "ped_nota_cancelada", "ped_nota_xml"];
SO_GESTAO.push("ped_risco_liberar", "ped_dossie");   // R-417
async function pedidosVisiveis(ac: Acesso) {
  let q = sb.from("site_pedidos").select("id,numero,status,total,frete,cliente,itens,envio,pagamento,loja_id,origem_link,created_at,updated_at").eq("origem", "online").in("status", PAGOS).order("numero", { ascending: false }).limit(200);
  if (ac.lojas) { if (!ac.lojas.length) return []; q = q.in("loja_id", ac.lojas); }
  const { data } = await q; return data || [];
}
// R-274: quem indicou (só o apelido da vendedora ou "cliente"); vem de site_pedidos.origem_link
const indicacaoDe = (p: any) => { const o = String(p.origem_link || ""); return o === "cliente" ? "Página de links" : o.startsWith("cartao:") ? o.slice(7).slice(0, 40) : ""; };
// R-280: ao anexar a nota (com a chave) a etiqueta dos Correios já é gerada; se não puder (peça na fábrica, pagamento, retirada…), só avisa
async function etiquetaAuto(id: string, quem: string): Promise<any> {
  try { const { data: p } = await sb.from("site_pedidos").select("*").eq("id", id).maybeSingle(); if (!p) return {}; const e = p.envio || {};
    if (e.tipo !== "correios") return {}; const r = await gerarEtiquetaPed(p, quem); return r.ok ? { etiqueta: r.codigoRastreio } : { avisoEtiqueta: String(r.error || "Não gerou a etiqueta.") };
  } catch (e) { return { avisoEtiqueta: String((e as any)?.message || e).slice(0, 200) }; }
}
// R-280: PDF da etiqueta dos Correios (pré-postagem) + dados do DANFE simplificado; a tela junta os dois e imprime
// R-284: dados do XML da NF-e para o DANFE Simplificado – Etiqueta (NT 2020.004): protocolo, IE, UF, data, operação
function dadosXmlNFe(xml: string): { ok: boolean; erro?: string; chave?: string; d?: any } {
  const g = (re: RegExp, t = xml) => { const m = t.match(re); return m ? m[1].trim() : ""; };
  const chave = g(/<chNFe>(\d{44})<\/chNFe>/) || g(/Id="NFe(\d{44})"/); if (!chave) return { ok: false, erro: "Não achei a chave da NF-e neste XML." };
  const nProt = g(/<nProt>(\d+)<\/nProt>/); if (!nProt) return { ok: false, erro: "Este XML não tem o protocolo de autorização (nota não autorizada ou XML sem o protocolo). Use o XML da nota autorizada." };
  const emit = g(/(<emit>[\s\S]*?<\/emit>)/);
  return { ok: true, chave, d: { protocolo: nProt, dhRecbto: g(/<dhRecbto>([^<]+)<\/dhRecbto>/), dhEmi: g(/<dhEmi>([^<]+)<\/dhEmi>/), tpNF: g(/<tpNF>(\d)<\/tpNF>/), razao: g(/<xNome>([^<]+)<\/xNome>/, emit), cnpj: g(/<CNPJ>(\d+)<\/CNPJ>/, emit), ie: g(/<IE>([^<]+)<\/IE>/, emit), uf: g(/<UF>([A-Z]{2})<\/UF>/, emit) } };
}
const dmyIso = (iso: string) => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/); return m ? m[3] + "/" + m[2] + "/" + m[1] + (m[4] ? " " + m[4] + ":" + m[5] : "") : ""; };
async function etiquetaPdf(p: any): Promise<Response> {
  const env = p.envio || {}, pg = p.pagamento || {};
  if (!env.codigoRastreio) return json({ error: "Gere a etiqueta antes." }, 409);
  if (!pg.chaveNFe) return json({ error: "Pedido sem a chave da nota." }, 409);
  const tk = await correiosToken(); const H = { Authorization: "Bearer " + tk, "Content-Type": "application/json", Accept: "application/json" };
  const r1 = await fetch("https://api.correios.com.br/prepostagem/v1/prepostagens/rotulo/assincrono/pdf", { method: "POST", headers: H, body: JSON.stringify({ codigosObjeto: [env.codigoRastreio], idCorreios: await segredo("correios_usuario"), numeroCartaoPostagem: await segredo("correios_cartao_postagem"), tipoRotulo: "P", formatoRotulo: "ET", layoutImpressao: "PADRAO" }) });
  const j1: any = await r1.json().catch(() => ({})); if (!r1.ok || !j1.idRecibo) return json({ error: "Os Correios não aceitaram o pedido da etiqueta: " + JSON.stringify(j1.msgs || j1).slice(0, 200) }, 502);
  let pdf = ""; for (let i = 0; i < 8 && !pdf; i++) { await new Promise((ok) => setTimeout(ok, 1200)); const r2 = await fetch("https://api.correios.com.br/prepostagem/v1/prepostagens/rotulo/download/assincrono/" + j1.idRecibo, { headers: H }); const j2: any = await r2.json().catch(() => ({})); if (r2.ok && j2.dados) pdf = String(j2.dados); }
  if (!pdf) return json({ error: "A etiqueta dos Correios ainda não ficou pronta. Tente de novo em instantes." }, 504);
  const ch = so(pg.chaveNFe); const cfgR = await sb.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); const l = ((cfgR.data?.payload?.lojas || []) as any[]).find((x: any) => x.id === p.loja_id) || {};
  const e = env.endereco || {};
  const nd = pg.notaDados || {};
  return json({ ok: true, pdf, danfe: { chave: ch, numero: String(Number(ch.slice(25, 34))), serie: String(Number(ch.slice(22, 25))), emissao: nd.dhEmi ? dmyIso(nd.dhEmi).slice(0, 10) : "", emitente: String(nd.razao || l.razaoSocial || l.nome || ""), cnpj: so(nd.cnpj) || so(l.cnpj) || ch.slice(6, 20), ie: String(nd.ie || ""), uf: String(nd.uf || l.estado || ""), operacao: nd.tpNF === "0" ? "0 - ENTRADA" : "1 - SAIDA", protocolo: nd.protocolo ? nd.protocolo + (nd.dhRecbto ? " - " + dmyIso(nd.dhRecbto) : "") : "", semXml: !nd.protocolo, destinatario: String(((p.cliente || {}).nome) || ""), destino: [e.cidade, e.uf].filter(Boolean).join("/"), rastreio: env.codigoRastreio } });
}
/* R-290: dados do DANFE simplificado de um pedido (sem precisar da etiqueta dos Correios) — usado no cupom de 80 mm */
async function danfeDe(p: any): Promise<any> {
  const env = p.envio || {}, pg = p.pagamento || {}; const ch = so(pg.chaveNFe);
  const cfgR = await sb.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); const l = ((cfgR.data?.payload?.lojas || []) as any[]).find((x: any) => x.id === p.loja_id) || {};
  const e = env.endereco || {}; const nd = pg.notaDados || {};
  return { chave: ch, numero: String(Number(ch.slice(25, 34))), serie: String(Number(ch.slice(22, 25))), emissao: nd.dhEmi ? dmyIso(nd.dhEmi).slice(0, 10) : "", emitente: String(nd.razao || l.razaoSocial || l.nome || ""), cnpj: so(nd.cnpj) || so(l.cnpj) || ch.slice(6, 20), ie: String(nd.ie || ""), uf: String(nd.uf || l.estado || ""), operacao: nd.tpNF === "0" ? "0 - ENTRADA" : "1 - SAIDA", protocolo: nd.protocolo ? nd.protocolo + (nd.dhRecbto ? " - " + dmyIso(nd.dhRecbto) : "") : "", semXml: !nd.protocolo, destinatario: String(((p.cliente || {}).nome) || ""), destino: [e.cidade, e.uf].filter(Boolean).join("/"), rastreio: env.codigoRastreio };
}
async function opPed(op: string, b: any, quem: string, ac: Acesso): Promise<Response> {
  if (op === "painel_fila") {   // R-273: fila única — só o que espera ação, já filtrado pelas lojas de quem pede
    const cont: Record<string, number> = { alerta: 0, agenda: 0, nota: 0, etiqueta: 0, postar: 0, retirada: 0, fabrica: 0, nota_cancelar: 0 }; const itens: any[] = [];
    const visiveis = await pedidosVisiveis(ac); await marcarRepetidas(visiveis);   // R-379
    for (const p of visiveis) {
      if (p.status === "entregue" || p.status === "enviado" || (p.status === "cancelado" && !(p.pagamento || {}).alertaNota)) continue;
      const via = await viaDoPedido(p); const sit = situacaoPed(p, via);
      const chave = sit.cod === "etiqueta_falta" ? "etiqueta" : sit.cod === "etiqueta" ? "postar" : sit.cod; if (chave in cont) cont[chave]++;
      if (!PEND_COD.includes(sit.cod)) continue;
      itens.push({ id: p.id, numero: p.numero, indicacao: indicacaoDe(p), cliente: String(((p.cliente || {}).nome) || "").trim().split(/\s+/)[0] || "", loja: p.loja_id, cod: chave, texto: sit.texto, desde: (p.pagamento || {}).pagoEm || p.updated_at || p.created_at });
    }
    itens.sort((x, y) => (x.cod === "alerta" ? 0 : 1) - (y.cod === "alerta" ? 0 : 1) || String(x.desde).localeCompare(String(y.desde)));
    let live: any = null;
    if (ac.site) { const { data: lv } = await sb.from("lives").select("id,titulo,campanha_id").eq("status", "ao_vivo").maybeSingle();
      if (lv) { let pagando = 0, fila = 0; if (lv.campanha_id) { const { data: its } = await sb.from("campanha_itens").select("id").eq("campanha_id", lv.campanha_id); const ids = (its || []).map((i: any) => i.id);
          if (ids.length) { const { data: fs } = await sb.from("fila_compra").select("status").in("item_id", ids).in("status", ["aguardando", "processando", "na_vez"]); for (const f of fs || []) { if (f.status === "na_vez") pagando++; else fila++; } } }
        live = { titulo: lv.titulo, pagando, fila }; } }
    return json({ ok: true, contadores: cont, pendentes: itens.length, itens, live, gestao: ac.gestao });
  }
  if (op === "ped_listar") {
    const soPend = b.somentePendentes !== false; const out: any[] = []; const contadores: Record<string, number> = {};
    const visiveis = await pedidosVisiveis(ac); await marcarRepetidas(visiveis);   // R-379
    for (const p of visiveis) { const via = await viaDoPedido(p); const pg = p.pagamento || {}; const env = p.envio || {}; const sit = situacaoPed(p, via);
      contadores[sit.cod] = (contadores[sit.cod] || 0) + 1;   // R-287: painel geral (conta tudo, antes do filtro)
      if (soPend && ["recebido", "postado", "cancelado"].includes(sit.cod)) continue;
      out.push({ id: p.id, numero: p.numero, codigo: pg.codigoVia || null, telefone: ((p.cliente || {}).telefone || ""), cpf: ((p.cliente || {}).cpf || ""), rastreio: env.codigoRastreio || null, adq: pg.yapayId || null, pagoEm: pg.pagoEm || null, metodo: pg.metodo || null, cod: sit.cod, indicacao: indicacaoDe(p), status: p.status, loja: p.loja_id, cliente: ((p.cliente || {}).nome || ""), total: num(p.total), criado: p.created_at,
        itens: (p.itens || []).map((i: any) => ({ nome: i.nome, quantidade: qtdDe(i), entrega: i.entrega })), envio: { tipo: env.tipo, servico: env.servico || null, codigoRastreio: env.codigoRastreio || null },
        nota: { numero: notaDe(pg) || null, arquivo: !!pg.notaPdf, chave: !!pg.chaveNFe, cancelar: !!pg.alertaNota }, estornoPendente: !!pg.estornoPendente, danfeNaEtiqueta: !!env.danfeNaEtiqueta, xml: !!(pg.notaDados && pg.notaDados.protocolo), pagoEmCartao: pg.metodo === "cartao", via: via ? { codigo: via.codigoVia, status: via.status, data: via.data } : null, situacao: sit,
        alerta: pg.alertaAdquirente ? String(pg.alertaAdquirente.texto || "") : null, risco: pg.risco ? { motivos: pg.risco.motivos || [], liberado: pg.risco.liberado || null } : null,
        repetida: p.repetida ? { texto: numsRep(p.repetida), confirmadaPelaCliente: !!env.repeticaoConfirmada, ok: pg.repeticaoOk || null } : null }); }
    return json({ ok: true, pedidos: out, contadores, gestao: ac.gestao });
  }
  // R-281: conferência da entrega nos Correios (fila única Loja On Line + Promoção). O OK só registra; NÃO muda o status e NÃO avisa a cliente.
  if (op === "postagem_buscar" || op === "postagem_ok" || op === "postagem_dia" || op === "postagem_conferencia") {
    if (!ac.gestao) return json({ error: "Só a gerência ou a diretoria fazem isso." }, 403);
    const hoje = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    const resumo = (p: any) => ({ id: p.id, numero: p.numero, origem: p.origem, status: p.status, cliente: String(((p.cliente || {}).nome) || ""), itens: (p.itens || []).map((i: any) => ({ nome: String(i.nome || ""), quantidade: qtdDe(i) })), nota: notaDe(p.pagamento || {}) || null, rastreio: (p.envio || {}).codigoRastreio || "", conferidoEm: ((p.envio || {}).entregueCorreios || {}).em || null });
    if (op === "postagem_dia") {
      const { data } = await sb.from("site_pedidos").select("id,numero,origem,status,cliente,itens,pagamento,envio").in("origem", ["online", "promo"]).in("status", ["pago", "conferido", "separado", "enviado"]).order("numero", { ascending: true }).limit(400);
      const todos = (data || []).filter((p: any) => (p.envio || {}).tipo === "correios" && (p.envio || {}).codigoRastreio).map(resumo);
      const agora = new Date().toISOString();
      return json({ ok: true, conferidosHoje: todos.filter((p: any) => p.conferidoEm && hoje(p.conferidoEm) === hoje(agora)), faltando: todos.filter((p: any) => !p.conferidoEm && p.status !== "enviado") });
    }
    if (op === "postagem_buscar") {
      const rast = (String(b.codigo || "").toUpperCase().match(/[A-Z]{2}\d{9}[A-Z]{2}/) || [])[0];
      if (!rast) return json({ error: "Não achei um código de rastreio nesta leitura. Leia de novo ou digite o código (ex.: AA123456789BR)." }, 400);
      const { data } = await sb.from("site_pedidos").select("id,numero,origem,status,cliente,itens,pagamento,envio").in("origem", ["online", "promo"]).eq("envio->>codigoRastreio", rast).maybeSingle();
      if (!data) return json({ error: "O código " + rast + " não é de nenhum pedido nosso." }, 404);
      const r = resumo(data); const aviso = ["cancelado", "expirado"].includes(data.status) ? "Pedido " + data.status + ": NÃO postar." : !["pago", "conferido", "separado", "enviado"].includes(data.status) ? "Pedido " + data.status + ": não está pago." : r.conferidoEm ? "Este pacote já foi conferido." : "";
      return json({ ok: true, pedido: r, aviso });
    }
    if (op === "postagem_conferencia") {   // R-289: fecha a remessa — confere de uma vez todos os pacotes lidos e devolve o nº da conferência
      const ids = (Array.isArray(b.ids) ? b.ids : []).map((x: any) => txt(x, 60)).filter(Boolean).slice(0, 300);
      if (!ids.length) return json({ error: "Nenhum pacote na conferência." }, 400);
      const { data: lista } = await sb.from("site_pedidos").select("*").in("id", ids).in("origem", ["online", "promo"]);
      const ag = new Date().toISOString(); const dia = new Date(ag).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).replace(/-/g, "");
      const hora = new Date(ag).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).replace(":", "");
      const lote = "CONF-" + dia + "-" + hora; const feitos: any[] = [], recusados: any[] = [];
      for (const pp of lista || []) {
        const env = pp.envio || {};
        if (!env.codigoRastreio) { recusados.push({ numero: pp.numero, motivo: "sem etiqueta" }); continue; }
        if (!["pago", "conferido", "separado", "enviado"].includes(pp.status)) { recusados.push({ numero: pp.numero, motivo: "pedido " + pp.status }); continue; }
        if (env.entregueCorreios) { recusados.push({ numero: pp.numero, motivo: "já conferido antes" }); continue; }
        await sb.from("site_pedidos").update({ envio: { ...env, entregueCorreios: { em: ag, por: quem, lote } }, historico: [...(pp.historico || []), { em: ag, por: quem, acao: "Conferido na entrega aos Correios (conferência " + lote + ", rastreio " + env.codigoRastreio + ")" }], updated_at: ag }).eq("id", pp.id);
        feitos.push(resumo(pp));
      }
      return json({ ok: true, lote, em: ag, por: quem, feitos, recusados });
    }
    const { data: pp } = await sb.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).in("origem", ["online", "promo"]).maybeSingle();
    if (!pp) return json({ error: "Pedido não encontrado." }, 404);
    const env = pp.envio || {}; if (!env.codigoRastreio) return json({ error: "Pedido sem etiqueta." }, 409);
    if (!["pago", "conferido", "separado", "enviado"].includes(pp.status)) return json({ error: "Pedido " + pp.status + ": não confere para postagem." }, 409);
    if (env.entregueCorreios) return json({ ok: true, jaConferido: true });
    const ag = new Date().toISOString();
    await sb.from("site_pedidos").update({ envio: { ...env, entregueCorreios: { em: ag, por: quem } }, historico: [...(pp.historico || []), { em: ag, por: quem, acao: "Conferido na entrega aos Correios (rastreio " + env.codigoRastreio + ")" }], updated_at: ag }).eq("id", pp.id);
    return json({ ok: true });
  }
  if (SO_GESTAO.includes(op) && !ac.gestao) return json({ error: "Só a gerência ou a diretoria fazem isso." }, 403);
  const { data: p } = await sb.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).eq("origem", "online").maybeSingle();
  if (!p) return json({ error: "Pedido não encontrado." }, 404);
  if (ac.lojas && !ac.lojas.includes(String(p.loja_id))) return json({ error: "Este pedido é de outra loja." }, 403);
  if (op === "ped_nota") {   // PDF ou foto da nota; bucket PRIVADO promo-notas, pasta online/
    const mime = txt(b.mime, 40); if (!/^(application\/pdf|image\/(jpeg|png))$/.test(mime)) return json({ error: "Envie o PDF da nota (ou foto JPG/PNG)." }, 400);
    const bin = Uint8Array.from(atob(String(b.base64 || "")), (c) => c.charCodeAt(0)); if (bin.length > 10 * 1024 * 1024) return json({ error: "Arquivo maior que 10 MB." }, 400);
    const chave = so(b.chave || ""); if (chave) { const i = chaveNFeInfo(chave); if (!i.ok) return json({ error: "Chave da nota inválida: " + i.erro }, 400); }
    const path = "online/" + p.numero + "/" + Date.now() + (mime === "application/pdf" ? ".pdf" : mime === "image/png" ? ".png" : ".jpg");
    const up = await sb.storage.from("promo-notas").upload(path, bin, { contentType: mime }); if (up.error) throw up.error;
    const ag = new Date().toISOString(); const pg = p.pagamento || {};
    await sb.from("site_pedidos").update({ pagamento: { ...pg, notaPdf: { path, mime, nome: txt(b.nomeArquivo, 120), em: ag, por: quem, chave: chave || null } }, historico: [...(p.historico || []), { em: ag, por: quem, acao: "Nota fiscal (arquivo) anexada" }], updated_at: ag }).eq("id", p.id);
    if (!chave) return json({ ok: true, semChave: true });
    const { data: p2 } = await sb.from("site_pedidos").select("*").eq("id", p.id).maybeSingle(); const lig = await ligarChaveNFePed(p2 || p, chave, quem); if (lig.error) return json({ ok: true, aviso: lig.error }); return json({ ok: true, ...lig, ...(await etiquetaAuto(p.id, quem)) });
  }
  if (op === "ped_nota_chave") { const r = await ligarChaveNFePed(p, String(b.chave || ""), quem); return r.error ? json(r, 400) : json({ ...r, ...(await etiquetaAuto(p.id, quem)) }); }
  if (op === "ped_etiqueta_pdf") return await etiquetaPdf(p);   // R-280
  if (op === "ped_danfe_cupom") {   // R-290: dados da nota para imprimir no cupom (pedidos antigos sem DANFE na etiqueta)
    if (!ac.gestao) return json({ error: "Só a gerência ou a diretoria fazem isso." }, 403);
    if (!(p.pagamento || {}).chaveNFe) return json({ error: "Pedido sem a chave da nota." }, 409);
    return json({ ok: true, danfe: await danfeDe(p) });
  }
  if (op === "ped_etiqueta_impressa") {   // R-280: etiqueta saiu com o DANFE embutido → a nota some do relatório de notas (R-279)
    const env = p.envio || {}; if (!env.codigoRastreio) return json({ error: "Sem etiqueta." }, 409); const ag = new Date().toISOString();
    await sb.from("site_pedidos").update({ envio: { ...env, danfeNaEtiqueta: true, etiquetaImpressaEm: ag }, historico: [...(p.historico || []), { em: ag, por: quem, acao: "Etiqueta impressa com o DANFE embutido" }], updated_at: ag }).eq("id", p.id); return json({ ok: true });
  }
  if (op === "ped_nota_url") { const np = (p.pagamento || {}).notaPdf; if (!np) return json({ error: "Este pedido não tem nota anexada." }, 404); const u = await sb.storage.from("promo-notas").createSignedUrl(np.path, 600); if (u.error) throw u.error; return json({ ok: true, url: u.data.signedUrl, mime: np.mime }); }
  if (op === "ped_etiqueta") { const r = await gerarEtiquetaPed(p, quem); return r.error ? json(r, 409) : json(r); }
  if (op === "ped_rastrear") { if (!(p.envio || {}).codigoRastreio) return json({ error: "Sem código de rastreio." }, 400); return json({ ok: true, ...(await atualizarRastreioPed(p)) }); }
  if (op === "ped_nota_xml") {   // R-284: XML da nota autorizada completa o mini DANFE (protocolo, IE, data)
    const x = dadosXmlNFe(String(b.xml || "").slice(0, 400000)); if (!x.ok) return json({ error: x.erro }, 400);
    let pg = p.pagamento || {};
    if (pg.chaveNFe && pg.chaveNFe !== x.chave) return json({ error: "A chave deste XML não é a da nota anexada ao pedido." }, 409);
    let extra: any = {};
    if (!pg.chaveNFe) { const l = await ligarChaveNFePed(p, x.chave, quem); if (l.error) return json(l, 400); const { data: p2 } = await sb.from("site_pedidos").select("*").eq("id", p.id).maybeSingle(); if (p2) { pg = p2.pagamento || {}; } extra = await etiquetaAuto(p.id, quem); }
    const ag = new Date().toISOString();
    await sb.from("site_pedidos").update({ pagamento: { ...pg, notaDados: { ...x.d, em: ag, por: quem } }, historico: [...(((await sb.from("site_pedidos").select("historico").eq("id", p.id).maybeSingle()).data || {}).historico || p.historico || []), { em: ag, por: quem, acao: "XML da nota anexado (protocolo " + x.d.protocolo + ")" }], updated_at: ag }).eq("id", p.id);
    return json({ ok: true, ...extra });
  }
  if (op === "ped_cancelar") {   // R-283: só a diretoria; estorna na Yapay, cancela a venda no PDV e devolve a peça
    if (ac.lojas !== null) return json({ error: "Só a diretoria cancela pedido pago." }, 403);
    const r = await chamarCheckout("cancelarPago", { id: p.id, por: quem, motivo: String(b.motivo || "").slice(0, 200), estornadoManual: b.estornadoManual === true, postadoCiente: b.postadoCiente === true });
    return json(r.ok ? r : { error: r.erro || r.error || "Falha ao cancelar.", precisaManual: !!r.precisaManual }, r.ok ? 200 : 409);
  }
  if (op === "ped_risco_liberar") {   // R-417: a gestão conferiu com o cliente e libera a postagem
    const pg = p.pagamento || {}; if (!pg.risco || pg.risco.liberado) return json({ ok: true });
    const obs = txt(b.obs, 300); if (obs.length < 5) return json({ error: "Escreva como o pedido foi conferido." }, 400);
    const ag = new Date().toISOString();
    await sb.from("site_pedidos").update({ pagamento: { ...pg, risco: { ...pg.risco, liberado: { em: ag, por: quem, obs } } }, historico: [...(p.historico || []), { em: ag, por: quem, acao: "Pedido travado LIBERADO após conferência: " + obs }], updated_at: ag }).eq("id", p.id);
    return json({ ok: true });
  }
  if (op === "ped_dossie") return json({ ok: true, pedido: p });   // R-417: dados completos para o dossiê de defesa (só gestão)
  if (op === "ped_repeticao_ok") {   // R-379: a loja falou com a cliente — a compra repetida está certa (ou já foi resolvida); some o alerta
    const ag = new Date().toISOString(); const obs = txt(b.obs, 200);
    await sb.from("site_pedidos").update({ pagamento: { ...(p.pagamento || {}), repeticaoOk: { em: ag, por: quem, obs } }, historico: [...(p.historico || []), { em: ag, por: quem, acao: "Compra repetida conferida com a cliente" + (obs ? ": " + obs : "") }], updated_at: ag }).eq("id", p.id);
    return json({ ok: true });
  }
  if (op === "ped_nota_cancelada") {   // a diretoria/gerência marca que cancelou a NF-e no emissor
    const pg = p.pagamento || {}; if (!pg.alertaNota) return json({ ok: true });
    const { alertaNota, ...resto } = pg; const ag = new Date().toISOString();
    await sb.from("site_pedidos").update({ pagamento: { ...resto, notaCancelada: { ...alertaNota, canceladaEm: ag, por: quem } }, historico: [...(p.historico || []), { em: ag, por: quem, acao: "NF-e nº " + (alertaNota.numero || "") + " cancelada no emissor (marcado)" }], updated_at: ag }).eq("id", p.id);
    return json({ ok: true });
  }
  if (op === "ped_postado") {   // marca postado à mão (quem postou no balcão): exige a etiqueta
    if (!(p.envio || {}).codigoRastreio || p.status !== "separado") return json({ error: "Só marca postado depois da etiqueta gerada." }, 409);
    const ag = new Date().toISOString(); await sb.from("site_pedidos").update({ status: "enviado", historico: [...(p.historico || []), { em: ag, por: quem, acao: "Marcado como postado nos Correios" }], updated_at: ag }).eq("id", p.id); return json({ ok: true });
  }
  if (op === "ped_retirada") {   // a cliente lê o código na loja; a pessoa digita aqui
    const env = p.envio || {}; if (env.tipo !== "retirada") return json({ error: "Este pedido é para envio pelos Correios." }, 409);
    if (!["pago", "conferido", "separado"].includes(p.status)) return json({ error: "Pedido " + p.status + "." }, 409);
    const pg = p.pagamento || {}; if (pg.aguardaFabrica) return json({ error: "A peça ainda está na agenda da fábrica." }, 409);
    const via = await viaDoPedido(p); if (via && !["oficina_pronto", "pronto", "entregue"].includes(via.status)) return json({ error: "A peça ainda está na fábrica (via em " + via.status + ")." }, 409);
    if (so(b.codigo) !== so(env.codigoRetirada)) return json({ error: "Código de retirada não confere." }, 409);
    const ag = new Date().toISOString(); await sb.from("site_pedidos").update({ status: "entregue", historico: [...(p.historico || []), { em: ag, por: quem, acao: "Retirado na loja (código conferido)" }], updated_at: ag }).eq("id", p.id);
    await marcarViaEntregue(p, quem, "retirada na loja"); return json({ ok: true });
  }
  return json({ error: "op desconhecida" }, 400);
}


// ==== R-294 HOME INÍCIO
// ---------- R-293..R-296: tela inicial do cliente — configuração (só diretoria), avaliações do Google, live e aviso por notificação ----------
const HOME_CHAVES = ["GOOGLE_PLACES_KEY", "YOUTUBE_API_KEY"];   // nome → onde o Felipe cola; o valor NUNCA volta para a tela
const HOME_SECOES = ["geral", "promo", "redes", "categorias", "botoes", "live", "grupos", "lojas", "reforma", "rodape", "videoMedida"];
const hTxt = (v: any, n = 200) => String(v ?? "").replace(/[<>]/g, "").trim().slice(0, n);
const hUrl = (v: any) => { const t = String(v ?? "").trim(); return /^https:\/\/[^\s<>"']+$/i.test(t) || /^\/[A-Za-z0-9._\-\/?=&%#]*$/.test(t) ? t.slice(0, 600) : ""; };
function homeLimpar(secao: string, v: any): any {
  if (secao === "geral") return v === true || v === "true";
  if (secao === "promo") return { ligada: v?.ligada === true, selo: hTxt(v?.selo, 60), titulo: hTxt(v?.titulo, 120), preco: hTxt(v?.preco, 100), botao: hTxt(v?.botao, 30), link: hUrl(v?.link), imagem: hUrl(v?.imagem) };
  if (secao === "redes") return (Array.isArray(v) ? v : []).slice(0, 8).map((r: any) => ({ nome: hTxt(r?.nome, 30), tipo: ["whats", "insta", "tiktok", "face", "youtube"].includes(r?.tipo) ? r.tipo : "whats", link: hUrl(r?.link), ligada: r?.ligada !== false }));
  if (secao === "categorias") return (Array.isArray(v) ? v : []).slice(0, 8).map((x: any) => ({ id: hTxt(x?.id || x?.nome, 30).toLowerCase().replace(/[^a-z0-9]+/g, "-"), nome: hTxt(x?.nome, 40), imagem: ["aneis", "brincos", "pingentes", "correntaria"].includes(x?.imagem) ? x.imagem : "aneis", slugs: (Array.isArray(x?.slugs) ? x.slugs : String(x?.slugs || "").split(",")).map((t: any) => hTxt(t, 40).toLowerCase().replace(/[^a-z0-9]+/g, "-")).filter(Boolean), ligada: x?.ligada !== false }));
  if (secao === "botoes") return Object.fromEntries(["live", "orcamento", "grupos", "lojas", "reforma"].map((k) => [k, { ligado: v?.[k]?.ligado !== false, titulo: hTxt(v?.[k]?.titulo, 40), descricao: hTxt(v?.[k]?.descricao, 80) }]));
  if (secao === "live") return { canal: hUrl(v?.canal) || "https://www.youtube.com/@vilacajoias", manual: { aoVivo: v?.manual?.aoVivo === true, link: hUrl(v?.manual?.link), titulo: hTxt(v?.manual?.titulo, 120), quando: v?.manual?.quando && !isNaN(Date.parse(v.manual.quando)) ? new Date(v.manual.quando).toISOString() : "" } };
  if (secao === "grupos") return { texto: hTxt(v?.texto, 400), lista: (Array.isArray(v?.lista) ? v.lista : []).slice(0, 12).map((g: any) => ({ titulo: hTxt(g?.titulo, 80), url: hUrl(g?.url) })).filter((g: any) => g.url) };
  if (secao === "lojas") return (Array.isArray(v) ? v : []).slice(0, 8).map((l: any) => ({ id: hTxt(l?.id, 30), nome: hTxt(l?.nome, 60), nomePublico: hTxt(l?.nomePublico, 80), endereco: hTxt(l?.endereco, 160), horario: hTxt(l?.horario, 100), telefone: hTxt(l?.telefone, 20), maps: hUrl(l?.maps), googleUrl: hUrl(l?.googleUrl), placeId: hTxt(l?.placeId, 120), fotos: (Array.isArray(l?.fotos) ? l.fotos : []).map(hUrl).filter(Boolean).slice(0, 6), avaliacoes: (Array.isArray(l?.avaliacoes) ? l.avaliacoes : []).slice(0, 5).map((a: any) => ({ autor: hTxt(a?.autor, 60), nota: num(a?.nota) || null, texto: hTxt(a?.texto, 500) })).filter((a: any) => a.texto), nota: num(l?.nota) || null, total: Math.floor(num(l?.total)) || null, atualizadoEm: l?.atualizadoEm || null, ligada: l?.ligada !== false }));
  if (secao === "reforma") return { texto: hTxt(v?.texto, 600), instagram: hUrl(v?.instagram) };
  if (secao === "rodape") return { frase: hTxt(v?.frase, 160), atendimento: (Array.isArray(v?.atendimento) ? v.atendimento : []).slice(0, 6).map((a: any) => ({ titulo: hTxt(a?.titulo, 40), url: hUrl(a?.url) })).filter((a: any) => a.titulo) };
  if (secao === "videoMedida") { const t = String(v ?? "").trim().replace(/^.*(?:v=|youtu\.be\/|embed\/)/, "").slice(0, 20); return /^[A-Za-z0-9_-]{6,20}$/.test(t) ? t : ""; }
  return undefined;
}
async function homeLer() { const { data } = await sb.from("site_config").select("payload").eq("id", "home").maybeSingle(); return (data as any)?.payload || {}; }
async function homeChavesStatus() {
  const { data } = await sb.from("site_segredos").select("chave").in("chave", [...HOME_CHAVES, "VAPID_PUBLIC", "VAPID_PRIVATE"]);
  const tem = new Set((data || []).map((r: any) => r.chave));
  const { count } = await sb.from("site_config").select("id", { count: "exact", head: true }).like("id", "push_%");
  return { GOOGLE_PLACES_KEY: tem.has("GOOGLE_PLACES_KEY"), YOUTUBE_API_KEY: tem.has("YOUTUBE_API_KEY"), avisoLive: tem.has("VAPID_PUBLIC") && tem.has("VAPID_PRIVATE"), inscritos: Math.max(0, (count || 0)) };
}
async function opHome(op: string, b: any, quem: string) {
  if (op === "home_ler") return json({ ok: true, config: await homeLer(), chaves: await homeChavesStatus() });
  if (op === "home_salvar") {
    const secao = String(b.secao || ""); if (!HOME_SECOES.includes(secao)) return json({ error: "seção inválida" }, 400);
    const v = homeLimpar(secao, b.valor); if (v === undefined || (secao === "videoMedida" && !v)) return json({ error: "valor inválido" }, 400);
    const atual = await homeLer();
    const { data: bk } = await sb.from("site_config").select("id").eq("id", "bkp_20261212_home").maybeSingle();
    if (!bk) await sb.from("site_config").upsert({ id: "bkp_20261212_home", payload: atual, updated_at: new Date().toISOString() });   // cópia da 1ª versão antes de qualquer edição
    const novo: any = { ...atual, alteradoPor: quem, alteradoEm: new Date().toISOString() };
    if (secao === "geral") novo.ligada = v; else novo[secao] = v;
    const { error } = await sb.from("site_config").upsert({ id: "home", payload: novo, updated_at: new Date().toISOString() });
    if (error) throw error;
    const { data: hi } = await sb.from("site_config").select("payload").eq("id", "home_historico").maybeSingle();
    const lista = [{ em: new Date().toISOString(), quem, secao }, ...(((hi as any)?.payload?.itens) || [])].slice(0, 60);
    await sb.from("site_config").upsert({ id: "home_historico", payload: { itens: lista }, updated_at: new Date().toISOString() });
    return json({ ok: true });
  }
  // R-305: imagem do card da promoção. Gerar NÃO grava nada (só devolve a prévia); "usar" guarda no bucket público site-produtos/home/.
  if (op === "home_imagem_gerar") {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.foto || ""));
    if (!m || m[2].length > 5_500_000) return json({ error: "foto inválida ou grande demais (até 4 MB)" }, 400);
    const key = Deno.env.get("GEMINI_API_KEY"); if (!key) return json({ error: "chave do Gemini não configurada" }, 400);
    const dia = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);   // dia de Brasília
    const { data: us } = await sb.from("site_config").select("payload").eq("id", "home_ia_uso").maybeSingle();
    const n = (us as any)?.payload?.dia === dia ? Number((us as any).payload.n || 0) : 0;
    if (n >= 10) return json({ error: "limite de 10 imagens por dia atingido; tente amanhã ou use a foto original" }, 429);
    await sb.from("site_config").upsert({ id: "home_ia_uso", payload: { dia, n: n + 1 }, updated_at: new Date().toISOString() });   // conta antes (cada tentativa custa)
    const modelo = Deno.env.get("GEMINI_IMAGE_MODEL") || "gemini-2.5-flash-image";
    const prompt = "Premium jewelry e-commerce hero image. The attached photo shows ONE jewelry piece. Recreate exactly that same piece (same design, metal color, stones, chain and proportions; do not invent or change anything). " +
      "Show it large and centered, vertical 3:4 composition with generous empty margin around it, on a smooth deep burgundy wine background (about #4A1230) with a soft vignette, a gentle warm golden glow behind the piece, subtle realistic reflections and a soft shadow. " +
      "Luxury catalog look, sharp focus, photorealistic. No text, no logos, no watermark, no hands, no people, no other objects.";
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: m[1], data: m[2] } }] }], generationConfig: { responseModalities: ["IMAGE"] } }),
    });
    const j: any = await r.json().catch(() => ({}));
    const parte = (j?.candidates?.[0]?.content?.parts || []).find((x: any) => x?.inlineData?.data || x?.inline_data?.data);
    const dado = parte?.inlineData || parte?.inline_data;
    if (!r.ok || !dado?.data) return json({ error: "a IA não conseguiu criar a imagem agora; tente outra foto ou use a original" }, 502);
    return json({ ok: true, imagem: `data:${dado.mimeType || dado.mime_type || "image/png"};base64,${dado.data}`, restantes: 9 - n });
  }
  if (op === "home_imagem_usar") {
    const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.imagem || ""));
    if (!m || m[2].length > 8_000_000) return json({ error: "imagem inválida" }, 400);
    const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
    const path = `home/promo-${Date.now()}.${m[1] === "jpeg" ? "jpg" : m[1]}`;
    const { error: eUp } = await sb.storage.from("site-produtos").upload(path, bytes, { contentType: `image/${m[1]}`, upsert: true });
    if (eUp) return json({ error: "não foi possível guardar a imagem" }, 500);
    return json({ ok: true, url: sb.storage.from("site-produtos").getPublicUrl(path).data.publicUrl });
  }
  if (op === "home_chave") {
    const nome = String(b.nome || ""); if (!HOME_CHAVES.includes(nome)) return json({ error: "chave inválida" }, 400);
    const valor = String(b.valor || "").trim();
    if (!valor) { await sb.from("site_segredos").delete().eq("chave", nome); return json({ ok: true, cadastrada: false }); }
    if (valor.length < 20 || valor.length > 200 || /\s/.test(valor)) return json({ error: "essa chave não parece certa (sem espaços, 20 a 200 letras)" }, 400);
    await sb.from("site_segredos").upsert({ chave: nome, valor, updated_at: new Date().toISOString() });
    return json({ ok: true, cadastrada: true });   // a chave nunca volta na resposta
  }
  if (op === "home_atualizar_agora") return json({ ok: true, ...(await homeCron(true)) });
  if (op === "home_push_gerar") { const r = await garantirVapid(); return json({ ok: true, avisoLive: r }); }
  return json({ error: "op desconhecida" }, 400);
}
async function garantirVapid(): Promise<boolean> {
  const { data } = await sb.from("site_segredos").select("chave").in("chave", ["VAPID_PUBLIC", "VAPID_PRIVATE"]);
  if ((data || []).length === 2) return true;
  const webpush = (await import("npm:web-push@3.6.7")).default;
  const k = webpush.generateVAPIDKeys();
  await sb.from("site_segredos").upsert([{ chave: "VAPID_PUBLIC", valor: k.publicKey, updated_at: new Date().toISOString() }, { chave: "VAPID_PRIVATE", valor: k.privateKey, updated_at: new Date().toISOString() }]);
  return true;
}
// Avaliações do Google (1x/dia por loja, só com chave e placeId) e live automática (só com chave do YouTube). Chamado pelo pg_cron de 30 min (cronRastrear).
async function homeCron(forcar = false) {
  const out: any = { places: 0, youtube: false, avisos: 0 };
  const cfg = await homeLer();
  const kPlaces = await segredo("GOOGLE_PLACES_KEY"), kYt = await segredo("YOUTUBE_API_KEY");
  if (kPlaces && Array.isArray(cfg.lojas)) {
    let mudou = false;
    for (const l of cfg.lojas) {
      if (!l.placeId) continue;
      if (!forcar && l.atualizadoEm && Date.now() - Date.parse(l.atualizadoEm) < 23 * 3600e3) continue;
      try {
        const r = await fetch("https://places.googleapis.com/v1/places/" + encodeURIComponent(l.placeId) + "?languageCode=pt-BR", { headers: { "X-Goog-Api-Key": kPlaces, "X-Goog-FieldMask": "rating,userRatingCount,reviews,googleMapsUri" } });
        if (!r.ok) continue;
        const d = await r.json();
        if (typeof d.rating === "number") l.nota = d.rating;
        if (d.userRatingCount) l.total = d.userRatingCount;
        if (d.googleMapsUri) l.googleUrl = d.googleMapsUri;
        const rv = (d.reviews || []).filter((x: any) => x?.text?.text).slice(0, 5).map((x: any) => ({ autor: hTxt(x.authorAttribution?.displayName, 60), nota: x.rating || null, texto: hTxt(x.text.text, 500) }));
        if (rv.length) l.avaliacoes = rv;
        l.atualizadoEm = new Date().toISOString(); out.places++; mudou = true;
      } catch (e) { console.error("places", e); }
    }
    if (mudou) await sb.from("site_config").upsert({ id: "home", payload: cfg, updated_at: new Date().toISOString() });
  }
  if (kYt) {
    try {
      const { data: st } = await sb.from("site_config").select("payload").eq("id", "home_live").maybeSingle();
      const est: any = (st as any)?.payload || {};
      if (!est.channelId) {
        const handle = String((cfg.live?.canal || "https://www.youtube.com/@vilacajoias").split("@")[1] || "vilacajoias").replace(/[^A-Za-z0-9._-]/g, "");
        const r = await fetch("https://www.googleapis.com/youtube/v3/channels?part=id&forHandle=%40" + handle + "&key=" + encodeURIComponent(kYt));
        const d = await r.json(); est.channelId = d?.items?.[0]?.id || null;
      }
      if (est.channelId) {
        const busca = async (tipo: string) => { const r = await fetch("https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&eventType=" + tipo + "&channelId=" + est.channelId + "&maxResults=3&key=" + encodeURIComponent(kYt)); return r.ok ? await r.json() : null; };
        const ao = await busca("live"); if (ao) { const it = ao.items?.[0]; est.aoVivo = it ? { videoId: it.id.videoId, titulo: hTxt(it.snippet?.title, 120) } : null; }
        if (forcar || !est.proxEm || Date.now() - Date.parse(est.proxEm) > 2 * 3600e3) {
          const up = await busca("upcoming"); est.proxEm = new Date().toISOString();
          if (up) {
            const ids = (up.items || []).map((i: any) => i.id.videoId).join(",");
            let prox: any = null;
            if (ids) { const r = await fetch("https://www.googleapis.com/youtube/v3/videos?part=liveStreamingDetails,snippet&id=" + ids + "&key=" + encodeURIComponent(kYt)); const d = r.ok ? await r.json() : null; const l2 = (d?.items || []).map((v: any) => ({ videoId: v.id, quando: v.liveStreamingDetails?.scheduledStartTime, titulo: hTxt(v.snippet?.title, 120) })).filter((v: any) => v.quando && Date.parse(v.quando) > Date.now()).sort((a: any, b: any) => Date.parse(a.quando) - Date.parse(b.quando)); prox = l2[0] || null; }
            est.proxima = prox;
          }
        }
        est.em = new Date().toISOString(); out.youtube = true;
        await sb.from("site_config").upsert({ id: "home_live", payload: est, updated_at: new Date().toISOString() });
      }
    } catch (e) { console.error("youtube", e); }
  }
  try { out.avisos = await avisarLive(cfg); } catch (e) { console.error("aviso live", e); }
  return out;
}
// R-296: aviso de live por notificação do aparelho — só para quem tocou em "Ativar notificações"; uma para "live marcada" e uma para "entrou no ar", por live. Nunca WhatsApp/e-mail.
async function avisarLive(cfg: any): Promise<number> {
  const { data: ks } = await sb.from("site_segredos").select("chave,valor").in("chave", ["VAPID_PUBLIC", "VAPID_PRIVATE"]);
  const pub = (ks || []).find((k: any) => k.chave === "VAPID_PUBLIC")?.valor, prv = (ks || []).find((k: any) => k.chave === "VAPID_PRIVATE")?.valor;
  if (!pub || !prv) return 0;
  const { data: au } = await sb.from("site_config").select("payload").eq("id", "home_live").maybeSingle();
  const { data: lv } = await sb.from("lives").select("id,titulo,status,agendada_para").in("status", ["ao_vivo", "rascunho"]);
  const a: any = (au as any)?.payload || {}, man = cfg.live?.manual || {};
  const agora = Date.now(); let aoVivo: any = null, prox: any = null;
  if (man.aoVivo === true && man.link) aoVivo = { id: "m:" + man.link, titulo: man.titulo };
  else if (a.aoVivo?.videoId) aoVivo = { id: "y:" + a.aoVivo.videoId, titulo: a.aoVivo.titulo };
  else { const x = (lv || []).find((r: any) => r.status === "ao_vivo"); if (x) aoVivo = { id: "l:" + x.id, titulo: x.titulo }; }
  if (!aoVivo) {
    const c: any[] = [];
    if (man.quando && Date.parse(man.quando) > agora) c.push({ id: "m:" + man.quando, quando: man.quando, titulo: man.titulo });
    if (a.proxima?.quando && Date.parse(a.proxima.quando) > agora) c.push({ id: "y:" + a.proxima.videoId, quando: a.proxima.quando, titulo: a.proxima.titulo });
    for (const x of lv || []) if (x.status === "rascunho" && x.agendada_para && Date.parse(x.agendada_para) > agora) c.push({ id: "l:" + x.id, quando: x.agendada_para, titulo: x.titulo });
    c.sort((p, q) => Date.parse(p.quando) - Date.parse(q.quando)); prox = c[0] || null;
  }
  const { data: es } = await sb.from("site_config").select("payload").eq("id", "home_push_estado").maybeSingle();
  const est: any = (es as any)?.payload || { aoVivo: [], marcada: [] };
  let mensagem: any = null;
  if (aoVivo && !est.aoVivo.includes(aoVivo.id)) { est.aoVivo = [...est.aoVivo, aoVivo.id].slice(-50); mensagem = { titulo: "Estamos ao vivo!", texto: aoVivo.titulo || "A live da Vilaça Joias começou. Toque para assistir.", url: "/#/live" }; }
  else if (prox && !est.marcada.includes(prox.id)) {
    est.marcada = [...est.marcada, prox.id].slice(-50);
    const d = new Date(prox.quando);
    const quando = d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", timeZone: "America/Sao_Paulo" }) + " às " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).replace(":", "h");
    mensagem = { titulo: "Live marcada", texto: (prox.titulo ? prox.titulo + " · " : "") + quando, url: "/#/live" };
  }
  if (!mensagem) return 0;
  await sb.from("site_config").upsert({ id: "home_push_estado", payload: est, updated_at: new Date().toISOString() });   // marca antes de enviar: nunca repete
  const webpush = (await import("npm:web-push@3.6.7")).default;
  webpush.setVapidDetails("mailto:joiasvilaca@gmail.com", pub, prv);
  let enviados = 0;
  for (let de = 0; ; de += 500) {
    const { data: subs } = await sb.from("site_config").select("id,payload").like("id", "push_%").range(de, de + 499);
    for (const s of subs || []) {
      try { await webpush.sendNotification({ endpoint: s.payload.endpoint, keys: s.payload.keys }, JSON.stringify(mensagem), { TTL: 3600 }); enviados++; }
      catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from("site_config").delete().eq("id", s.id); }
    }
    if (!subs || subs.length < 500) break;
  }
  return enviados;
}

// ==== R-294 HOME FIM

// ==== R-344 RESGATE DA CONTA DA CLIENTE (só diretoria e gerente) ====
const cpfValido = (c0: string) => { const c = so(c0); if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false; for (const n of [9, 10]) { let t = 0; for (let i = 0; i < n; i++) t += Number(c[i]) * (n + 1 - i); if (((t * 10) % 11) % 10 !== Number(c[n])) return false; } return true; };
const celularValido = (t: any) => { const d = so(t).replace(/^55(\d{11})$/, "$1"); return /^\d{2}9\d{8}$/.test(d) ? d : ""; };
const mascEmail = (e: string) => { const [a, d] = String(e || "").split("@"); return d ? (a.slice(0, 2) + "***@" + d) : ""; };
const mascTel = (t: string) => { const d = so(t); return d.length >= 10 ? "(" + d.slice(0, 2) + ") *****-" + d.slice(-4) : ""; };
async function opConta(op: string, b: any, quem: string): Promise<Response> {
  if (op === "contaBuscar") {
    const cpf = so(b.cpf); if (!cpfValido(cpf)) return json({ error: "CPF inválido. Confira os números." }, 400);
    const { data: c } = await sb.from("clientes_contas").select("id,nome,email,telefone,google_sub,google_email,origem,created_at,historico").eq("cpf", cpf).maybeSingle();
    if (!c) return json({ error: "Nenhuma conta com esse CPF." }, 404);
    const hist = (Array.isArray(c.historico) ? c.historico : []).slice(-5).reverse().map((h: any) => ({ em: h.em, texto: String(h.texto || "").slice(0, 200) }));
    return json({ ok: true, conta: { id: c.id, nome: c.nome || "", email: mascEmail(c.email), telefone: mascTel(c.telefone), google: !!c.google_sub, googleEmail: mascEmail(c.google_email || ""), origem: c.origem || "compra", criadaEm: c.created_at, historico: hist } });
  }
  // contaResgatar (15/12): sem motivo; o código vai ao E-MAIL NOVO e a loja digita o que a cliente lê
  if (b.documentoConferido !== true) return json({ error: "Confirme que conferiu o documento com foto." }, 400);
  const email = String(b.email || "").trim().toLowerCase().slice(0, 120), tel = celularValido(b.telefone);
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Informe o novo e-mail da cliente (o código vai para ele)." }, 400);
  if (String(b.telefone || "").trim() && !tel) return json({ error: "Celular inválido (use DDD + 9 dígitos)." }, 400);
  const { data: c } = await sb.from("clientes_contas").select("*").eq("id", String(b.contaId || "")).maybeSingle(); if (!c) return json({ error: "Conta não encontrada." }, 404);
  { const { data: o } = await sb.from("clientes_contas").select("id").ilike("email", email.replace(/[\\%_]/g, (m) => "\\" + m)).neq("id", c.id).limit(1); if (o && o.length) return json({ error: "Esse e-mail já pertence a outra conta." }, 409); }
  if (tel) { const { data: o } = await sb.from("clientes_contas").select("id").eq("telefone", tel).neq("id", c.id).limit(1); if (o && o.length) return json({ error: "Esse celular já pertence a outra conta." }, 409); }
  const chave = "email:" + email; const agora = Date.now(); const cod = so(b.codigo);
  const pepper = async () => { const { data } = await sb.from("site_segredos").select("valor").eq("chave", "conta_pepper").maybeSingle(); if (data && data.valor) return String(data.valor); const v = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, ""); await sb.from("site_segredos").upsert({ chave: "conta_pepper", valor: v, updated_at: new Date().toISOString() }); return v; };
  const sha = async (x: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x)))).map((n) => n.toString(16).padStart(2, "0")).join("");
  if (!cod) {   // etapa 1: envia o código ao e-mail novo
    const { count } = await sb.from("clientes_codigos").select("id", { count: "exact", head: true }).eq("contato", chave).gte("created_at", new Date(agora - 15 * 60e3).toISOString());
    if ((count || 0) >= 3) return json({ error: "Muitos pedidos de código. Aguarde alguns minutos." }, 429);
    const codigo = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)); const hash = await sha((await pepper()) + "|" + chave + "|" + codigo);
    await sb.from("clientes_codigos").update({ usado: true }).eq("contato", chave).eq("usado", false);
    await sb.from("clientes_codigos").insert({ contato: chave, canal: "email", codigo_hash: hash, expira_em: new Date(agora + 10 * 60e3).toISOString(), ip: null });
    try {
      const simulado = (Deno.env.get("SUPABASE_URL") || "").includes("mpgkvstzigeaimuynpxc") && (Deno.env.get("CONTA_ENVIO_SIMULADO") === "1" || String(await segredo("CONTA_ENVIO_SIMULADO")).trim() === "1");
      if (simulado) { const { error } = await sb.from("teste_codigos").insert({ contato: chave, codigo }); if (error) throw new Error("teste_codigos indisponível"); }
      else await emailCodigoResgate(email, codigo);
    } catch (e) { console.error("código do resgate", String((e as any)?.message || e).slice(0, 80)); return json({ error: "Não foi possível enviar o e-mail agora. Tente de novo." }, 502); }
    return json({ ok: true, etapa: "codigo", texto: "Enviamos um código de 6 dígitos para " + mascEmail(email) + ". Peça à cliente para ler o e-mail e digite o código aqui." });
  }
  // etapa 2: confere o código (5 tentativas, uso único) e aplica o resgate
  const { data: rows } = await sb.from("clientes_codigos").select("*").eq("contato", chave).eq("usado", false).gte("expira_em", new Date().toISOString()).order("created_at", { ascending: false }).limit(1);
  const row = rows && rows[0]; const ruim = json({ error: "Código inválido ou vencido." }, 400); if (!row || cod.length !== 6) return ruim;
  const t0 = Number(row.tentativas || 0); if (t0 >= 5) { await sb.from("clientes_codigos").update({ usado: true }).eq("id", row.id); return json({ error: "Muitas tentativas. Peça um código novo." }, 400); }
  const { data: cas } = await sb.from("clientes_codigos").update({ tentativas: t0 + 1 }).eq("id", row.id).eq("tentativas", t0).eq("usado", false).select("id"); if (!cas || !cas.length) return ruim;
  if ((await sha((await pepper()) + "|" + chave + "|" + cod)) !== row.codigo_hash) { if (t0 + 1 >= 5) await sb.from("clientes_codigos").update({ usado: true }).eq("id", row.id); return ruim; }
  const { data: gasto } = await sb.from("clientes_codigos").update({ usado: true }).eq("id", row.id).eq("usado", false).select("id"); if (!gasto || !gasto.length) return ruim;
  const em = new Date().toISOString(); const provas: any[] = [{ tipo: "email", v: email, via: "loja", em }];
  const hist = (Array.isArray(c.historico) ? c.historico : []).concat([{ em, texto: "Resgate na loja por " + quem + " (documento conferido; código confirmado no novo e-mail). Contato anterior: " + (mascEmail(c.email) || "-") + " / " + (mascTel(c.telefone) || "-") + (c.google_sub ? ". Google desvinculado." : "") }]).slice(-50);
  const patch: any = { google_sub: null, google_email: null, google_em: null, provas, historico: hist, email }; if (tel) patch.telefone = tel;
  const { error } = await sb.from("clientes_contas").update(patch).eq("id", c.id); if (error) return json({ error: "Não foi possível salvar agora." }, 500);
  await sb.from("clientes_sessoes").delete().eq("conta_id", c.id);
  return json({ ok: true, texto: "Conta resgatada. A cliente já pode entrar com o novo e-mail (código) ou com o Google." });
}
async function emailCodigoResgate(para: string, codigo: string) {
  const from = Deno.env.get("GMAIL_FROM_EMAIL") || "vilacajoias3@gmail.com"; const bd = "alt_" + crypto.randomUUID().replace(/-/g, ""); const q = (x: string) => x.replace(/(.{76})/g, "$1\r\n");
  const texto = `Seu código para recuperar a conta Vilaça Joias: ${codigo}\nEle vale 10 minutos. Se não foi você, ignore este e-mail.`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:420px"><p>Seu código para recuperar a conta <b>Vilaça Joias</b>:</p><p style="font-size:30px;letter-spacing:6px;font-weight:700;color:#5A1633">${codigo}</p><p style="color:#666">Vale 10 minutos. Se não foi você, ignore este e-mail.</p></div>`;
  const raw = b64Utf8([`From: Vilaça Joias <${from}>`, `To: ${para}`, `Subject: =?UTF-8?B?${b64Utf8("Seu código de recuperação: " + codigo)}?=`, "MIME-Version: 1.0", `Content-Type: multipart/alternative; boundary="${bd}"`, "", `--${bd}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", q(b64Utf8(texto)), `--${bd}`, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", q(b64Utf8(html)), `--${bd}--`, ""].join("\r\n")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST", headers: { Authorization: "Bearer " + await gmailToken(), "Content-Type": "application/json" }, body: JSON.stringify({ raw }) });
  if (!r.ok) throw new Error("Gmail " + r.status);
}
// ==== R-344 RESGATE FIM ====

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  const { op, senha } = body || {};
  try {
    if (op === "cronRastrear") {   // R-272: chamado pelo pg_cron a cada 30 min com o token interno
      const tk = await segredo("online_cron_token"); if (!tk || req.headers.get("x-cron-token") !== tk) return json({ error: "não autorizado" }, 401);
      const { data: ps } = await sb.from("site_pedidos").select("*").eq("origem", "online").in("status", ["separado", "enviado"]).not("envio->>codigoRastreio", "is", null).limit(100);
      let n = 0; for (const p of ps || []) { try { await atualizarRastreioPed(p); n++; } catch (e) { console.error("rastreio", e); } }
      let home: any = null; try { home = await homeCron(); } catch (e) { console.error("home", e); }   // R-293: avaliações do Google e live (só com as chaves)
      return json({ ok: true, atualizados: n, checkout: await chamarCheckout("cron", {}), home });
    }
    const { data: cfgRow } = await sb.from("gestao_config").select("payload").eq("id", "config").single();
    const config = cfgRow?.payload || {};
    const user = (Array.isArray(config.users) ? config.users : []).find((u: any) => sessaoValida(u, senha));
    if (!user) return json({ error: "sessão expirada" }, 401);
    // R-273: o painel único (card On Line do PDV) usa só config, painel_fila e ped_*; campanhas e lives continuam exigindo o módulo Site
    if (op === "contaBuscar" || op === "contaResgatar") { if (!(user.nivel === "diretoria" || user.nivel === "gerente")) return json({ error: "só diretoria e gerente" }, 403); return await opConta(op, body, user.apelido || user.nome || "usuário"); }   // R-344: só gestão; não depende da chave do painel nem do módulo Site
    const opPainel = op === "config" || op === "painel_fila" || (typeof op === "string" && (op.startsWith("ped_") || op.startsWith("postagem_")));
    if (!(podeSite(user) || (opPainel && podeReforma(user)))) return json({ error: "sem permissão para o módulo Site" }, 403);
    const quem = user.apelido || user.nome || "usuário";
    if (typeof op === "string" && op.startsWith("home_")) { if (user.nivel !== "diretoria") return json({ error: "só a diretoria configura a tela do cliente" }, 403); return await opHome(op, body, quem); }   // R-294: não depende da chave do painel
    const ch = await chave();
    if (op === "config") return json({ ok: true, ...ch });
    if (!ch.painel) return json({ error: "Vilaça On Line está desligado" }, 403);
    if (opPainel) return await opPed(op, body, quem, { lojas: user.nivel === "diretoria" ? null : lojasDaSessao(user, senha), gestao: user.nivel === "diretoria" || user.nivel === "gerente", site: podeSite(user) });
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
