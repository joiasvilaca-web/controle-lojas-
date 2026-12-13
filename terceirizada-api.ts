// terceirizada-api v1 (13/12, Felipe — REGRAS.md R-312): card ADM "O.S. TERCEIRIZADA" — cadastro de terceirizados, LOTES de vias enviadas a eles,
//   envio (foto + texto obrigatórios → a via vira PENDÊNCIA sozinha, com observação), editar/retirar item enquanto o lote está ABERTO, DESPACHAR (trava) e RECEBER
//   (a via volta para EM PRODUÇÃO). Aceita via (ordens_servico) e Ordem de Produção (ordens_producao, pela função producao-api).
// Sessão (sess_…) validada contra gestao_config, igual ao insumos-api. Enviar/receber: qualquer usuário logado.
//   Cadastrar terceirizado e ver valores: diretoria e oficina. Pagar (parte 3): só diretoria.
// A pendência de terceirização NÃO trava a vendedora e NÃO pede Ciente (observação sem notificarPara).
// Ops: init, terceirizadoSalvar, buscarVia, lotes, loteAberto, loteAbrir, loteAdd, loteItemEditar, loteItemRemover, loteDespachar, receber
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const erro = (m: string, s = 400) => json({ error: m }, s);

function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
const texto = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const digitos = (v: unknown, max: number) => String(v ?? "").replace(/\D/g, "").slice(0, max);
const rid = (p: string) => p + "_" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);
const OP_PARA_VIA: Record<string, string> = { aprovado: "aguardando", enviado_fabrica: "enviado_fabrica", em_producao: "em_producao", pendencia: "pendencia", liberado_fabrica: "oficina_pronto", distribuido: "pronto" };
const VIA_PARA_OP: Record<string, string> = { aguardando: "aprovado", enviado_fabrica: "enviado_fabrica", em_producao: "em_producao", pendencia: "pendencia", oficina_pronto: "liberado_fabrica", pronto: "distribuido" };
/** status em que a via pode sair para o terceirizado */
const PODE_ENVIAR = ["aguardando", "enviado_fabrica", "em_producao", "pendencia"];
const NOME_STATUS: Record<string, string> = { aguardando: "APROVADO", enviado_fabrica: "ENVIADO P/ FÁBRICA", em_producao: "EM PRODUÇÃO", pendencia: "PENDÊNCIA", oficina_pronto: "LIBERADO FÁBRICA", pronto: "DISPONÍVEL PARA RETIRADA", entregue: "ENTREGUE", cancelado: "CANCELADO", rascunho: "RASCUNHO" };

/** só https (Drive/Storage) ou data:image; no máximo 8 fotos */
const fotosOk = (arr: any) => (Array.isArray(arr) ? arr : []).map((f: any) => {
  const url = String((f && (f.driveUrl || f.url)) || (typeof f === "string" ? f : ""));
  if (!/^(https:\/\/|data:image\/)/.test(url) || url.length > 2_000_000) return null;
  return { id: texto(f && f.id, 60) || rid("foto"), nome: texto(f && f.nome, 120), criadoEm: Date.now(), driveUrl: url, driveFileId: texto(f && (f.driveFileId || f.fileId), 120) };
}).filter(Boolean).slice(0, 8) as any[];

let SENHA = "";   // sessão de quem chamou (a ordem de produção confere o acesso)
async function chamarProducao(op: string, params: any) {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const r = await fetch(Deno.env.get("SUPABASE_URL")! + "/functions/v1/producao-api", { method: "POST", headers: { "Content-Type": "application/json", apikey: key, Authorization: "Bearer " + key }, body: JSON.stringify({ op, params, senha: SENHA }) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.error) throw Object.assign(new Error((j && j.error) || "Falha na ordem de produção."), { status: r.status || 500 });
  return j;
}

/** acha via por código/id (ex. MC12P) ou ordem de produção (OP-001, op_…) */
async function acharVia(termo: string) {
  const cod = texto(termo, 60).toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!cod) return null;
  const opId = /^OP_/i.test(String(termo).trim());
  if (/^OP-?\d+$/.test(cod) || opId) {
    let row: any = null;
    if (opId) { const { data } = await admin.from("ordens_producao").select("id,payload").eq("id", String(termo).trim()).maybeSingle(); row = data; }
    else { const { data } = await admin.from("ordens_producao").select("id,payload").eq("payload->>codigo", "OP-" + cod.replace(/\D/g, "").padStart(3, "0")).limit(1); row = data && data[0]; }
    if (!row) return null;
    const o = row.payload || {};
    return { tipoVia: "op", id: row.id, codigo: o.codigo || "", tipo: "ORDEM DE PRODUÇÃO", status: OP_PARA_VIA[o.status] || String(o.status || ""), data: o.dataPrevista || "", descricao: String(o.observacao || "") };
  }
  const { data } = await admin.from("ordens_servico").select("id,payload").or(`payload->>codigoVia.eq.${cod},payload->>via.eq.${cod},id.eq.${cod}`).limit(1);
  const row = data && data[0];
  if (!row) return null;
  const o = row.payload || {};
  return { tipoVia: "via", id: row.id, codigo: o.codigoVia || o.via || "", tipo: String(o.serviceTypeName || ""), status: String(o.status || ""), data: String(o.data || ""), descricao: String(o.descricao || ""), terceirizado: o.terceirizado || null };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return erro("method not allowed", 405);
  let b: any; try { b = await req.json(); } catch { return erro("json inválido"); }
  try {
    const { data: cfgRow } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
    const config = (cfgRow && cfgRow.payload) || {};
    const user = (config.users || []).find((u: any) => sessaoValida(u, b.senha));
    if (!user) return erro("não autorizado", 401);
    SENHA = String(b.senha);
    const nivel = String(user.nivel || "vendedora");
    const podeValores = nivel === "diretoria" || nivel === "oficina";
    const podePagar = nivel === "diretoria";
    const funcs: any[] = config.funcionarios || [];
    const f = funcs.find((x) => x.id === (user.funcionarioId || user.id));
    const quem = (f && (String(f.apelido || "").trim() || f.nome)) || user.nome || "";
    const op = String(b.op || "");
    const p = b.params || {};

    const nomeTerc = async (id: string) => { const { data } = await admin.from("terceirizados").select("nome").eq("id", id).maybeSingle(); return (data && data.nome) || ""; };
    const carregarLote = async (id: string) => {
      const { data: l } = await admin.from("terc_lotes").select("*").eq("id", id).maybeSingle();
      if (!l) return null;
      const { data: its } = await admin.from("terc_itens").select("*").eq("lote_id", id).order("criado_em", { ascending: true });
      const itens = (its || []).map((i: any) => { const x: any = { ...i }; if (!podeValores) delete x.valor; return x; });
      return { ...l, terceirizado: await nomeTerc(l.terceirizado_id), itens };
    };
    const proximoCodigo = async () => { const { count } = await admin.from("terc_lotes").select("id", { count: "exact", head: true }); return "LT-" + String((count || 0) + 1).padStart(4, "0"); };

    if (op === "init") {
      const { data: ts } = await admin.from("terceirizados").select("*").order("nome", { ascending: true });
      const terceirizados = (ts || []).map((t: any) => podeValores ? t : { id: t.id, nome: t.nome, ativo: t.ativo });
      return json({ ok: true, nivel, podeValores, podePagar, quem, terceirizados });
    }

    if (op === "terceirizadoSalvar") {
      if (!podeValores) return erro("Só a diretoria e a oficina cadastram terceirizados.", 403);
      const nome = texto(p.nome, 120).toUpperCase();
      if (nome.length < 2) return erro("Informe o nome do terceirizado.");
      const tel = digitos(p.telefone, 11);
      if (tel.length < 10) return erro("Informe o telefone completo, com DDD.");
      const cep = digitos(p.cep, 8);
      if (cep.length !== 8) return erro("Informe o CEP completo (8 números).");
      const rua = texto(p.rua, 160).toUpperCase(), numero = texto(p.numero, 20).toUpperCase(), bairro = texto(p.bairro, 80).toUpperCase(), cidade = texto(p.cidade, 80).toUpperCase(), uf = texto(p.uf, 2).toUpperCase();
      if (!rua || !numero || !bairro || !cidade || uf.length !== 2) return erro("Informe o endereço completo: rua, número, bairro, cidade e UF.");
      const linha: any = { nome, telefone: tel, cep, rua, numero, complemento: texto(p.complemento, 80).toUpperCase(), bairro, cidade, uf, pix: texto(p.pix, 140), ativo: p.ativo === false ? false : true };
      const id = texto(p.id, 80);
      if (id) { const { error } = await admin.from("terceirizados").update(linha).eq("id", id); if (error) throw error; return json({ ok: true, id }); }
      const novo = rid("terc");
      const { error } = await admin.from("terceirizados").insert({ id: novo, criado_por: quem, ...linha });
      if (error) throw error;
      return json({ ok: true, id: novo });
    }

    if (op === "buscarVia") {
      const v = await acharVia(p.termo);
      if (!v) return erro("Via não encontrada.", 404);
      const { data: it } = await admin.from("terc_itens").select("id,lote_id,status,retorno").eq("os_id", v.id).in("status", ["enviado", "pronto"]).limit(1);
      let com: any = null;
      if (it && it[0]) { const l = await carregarLote(it[0].lote_id); com = { itemId: it[0].id, loteId: it[0].lote_id, loteCodigo: l && l.codigo, loteStatus: l && l.status, terceirizado: l && l.terceirizado, statusItem: it[0].status }; }
      return json({ ok: true, via: { ...v, statusNome: NOME_STATUS[v.status] || v.status }, com });
    }

    if (op === "lotes") {
      let q = admin.from("terc_lotes").select("id").order("criado_em", { ascending: false }).limit(60);
      if (p.terceirizadoId) q = q.eq("terceirizado_id", texto(p.terceirizadoId, 80));
      if (p.status === "abertos") q = q.in("status", ["aberto", "despachado"]);
      const { data } = await q;
      const lotes = [];
      for (const r of data || []) { const l = await carregarLote(r.id); if (l) lotes.push(l); }
      return json({ ok: true, lotes });
    }

    if (op === "loteAberto") {
      const { data } = await admin.from("terc_lotes").select("id").eq("terceirizado_id", texto(p.terceirizadoId, 80)).eq("status", "aberto").order("criado_em", { ascending: false }).limit(1);
      return json({ ok: true, lote: data && data[0] ? await carregarLote(data[0].id) : null });
    }

    if (op === "loteAbrir") {
      const tid = texto(p.terceirizadoId, 80);
      const { data: t } = await admin.from("terceirizados").select("id,ativo").eq("id", tid).maybeSingle();
      if (!t || !t.ativo) return erro("Escolha um terceirizado ativo.");
      const { data: aberto } = await admin.from("terc_lotes").select("id").eq("terceirizado_id", tid).eq("status", "aberto").limit(1);
      if (aberto && aberto[0]) return json({ ok: true, existia: true, lote: await carregarLote(aberto[0].id) });
      const id = rid("lote");
      const { error } = await admin.from("terc_lotes").insert({ id, codigo: await proximoCodigo(), terceirizado_id: tid, criado_por: quem });
      if (error) throw error;
      return json({ ok: true, existia: false, lote: await carregarLote(id) });
    }

    if (op === "loteAdd") {
      const lote = await carregarLote(texto(p.loteId, 80));
      if (!lote) return erro("Lote não encontrado.", 404);
      if (lote.status !== "aberto") return erro("Este lote já foi despachado e não aceita mais itens.", 409);
      const v = await acharVia(p.codigo || p.osId);
      if (!v) return erro("Via não encontrada.", 404);
      const txt = texto(p.texto, 1000).toUpperCase();
      if (txt.length < 3) return erro("Escreva o que o terceirizado deve fazer (informação interna obrigatória).");
      const fotos = fotosOk(p.fotos);
      if (!fotos.length) return erro("A foto é obrigatória: tire uma foto da peça.");
      if (!PODE_ENVIAR.includes(v.status)) return erro("A via está " + (NOME_STATUS[v.status] || v.status) + " e não pode ir para terceirizado.", 409);
      const { data: ja } = await admin.from("terc_itens").select("id").eq("os_id", v.id).in("status", ["enviado", "pronto"]).limit(1);
      if (ja && ja[0]) return erro("Esta via já está com um terceirizado (lote em andamento).", 409);
      const itemId = rid("titem"), obsId = rid("obs");
      const agora = Date.now();
      const retorno = p.retorno === true;
      const desc = "[TERCEIRIZADO — " + lote.terceirizado + (retorno ? " — RETORNO" : "") + "] " + txt;
      if (v.tipoVia === "via") {
        const { data: row } = await admin.from("ordens_servico").select("id,payload").eq("id", v.id).maybeSingle();
        if (!row) return erro("Via não encontrada.", 404);
        const o = row.payload || {};
        const hist = Array.isArray(o.historicoOficina) ? o.historicoOficina : [];
        if (o.status !== "pendencia") hist.push({ em: agora, por: quem, de: o.status, para: "pendencia", terceirizado: lote.terceirizado });
        o.status = "pendencia"; o.statusEm = agora; o.historicoOficina = hist.slice(-50);
        o.terceirizado = { itemId, loteId: lote.id, terceirizadoId: lote.terceirizado_id, nome: lote.terceirizado, retorno, desde: agora };
        o.observacoes = Array.isArray(o.observacoes) ? o.observacoes : [];
        o.observacoes.push({ id: obsId, nome: quem, descricao: desc, notificarPara: [], criadoEm: agora, ciente: false, cienteNome: null, cienteEm: null, fotos, origem: "terceirizada" });
        const { error } = await admin.from("ordens_servico").update({ payload: o, updated_at: new Date().toISOString() }).eq("id", v.id);
        if (error) throw error;
      } else {
        await chamarProducao("status", { id: v.id, status: "pendencia", obs: desc });
      }
      const { error: eI } = await admin.from("terc_itens").insert({ id: itemId, lote_id: lote.id, os_id: v.id, codigo: v.codigo, tipo_via: v.tipoVia, retorno, texto: txt, fotos, obs_id: v.tipoVia === "via" ? obsId : null, status_antes: v.status, criado_por: quem });
      if (eI) throw eI;
      return json({ ok: true, lote: await carregarLote(lote.id) });
    }

    if (op === "loteItemEditar" || op === "loteItemRemover") {
      const { data: it } = await admin.from("terc_itens").select("*").eq("id", texto(p.itemId, 80)).maybeSingle();
      if (!it) return erro("Item não encontrado.", 404);
      const lote = await carregarLote(it.lote_id);
      if (!lote || lote.status !== "aberto") return erro("Este lote já foi despachado: não dá mais para editar.", 409);
      let row: any = null;
      if (it.tipo_via === "via") { const { data } = await admin.from("ordens_servico").select("id,payload").eq("id", it.os_id).maybeSingle(); row = data; }
      const o = row && row.payload;
      if (op === "loteItemEditar") {
        const txt = p.texto !== undefined ? texto(p.texto, 1000).toUpperCase() : it.texto;
        if (txt.length < 3) return erro("Escreva o que o terceirizado deve fazer.");
        const fotos = p.fotos !== undefined ? fotosOk(p.fotos) : it.fotos;
        if (!fotos.length) return erro("A foto é obrigatória.");
        const retorno = p.retorno !== undefined ? p.retorno === true : it.retorno;
        await admin.from("terc_itens").update({ texto: txt, fotos, retorno }).eq("id", it.id);
        if (o) {
          const ob = (o.observacoes || []).find((x: any) => x.id === it.obs_id);
          if (ob) { ob.descricao = "[TERCEIRIZADO — " + lote.terceirizado + (retorno ? " — RETORNO" : "") + "] " + txt; ob.fotos = fotos; }
          if (o.terceirizado && o.terceirizado.itemId === it.id) o.terceirizado.retorno = retorno;
          await admin.from("ordens_servico").update({ payload: o, updated_at: new Date().toISOString() }).eq("id", it.os_id);
        }
      } else {
        if (o) {
          if (o.terceirizado && o.terceirizado.itemId === it.id) { delete o.terceirizado; if (o.status === "pendencia") { o.status = it.status_antes || "em_producao"; o.statusEm = Date.now(); } }
          o.observacoes = (o.observacoes || []).filter((x: any) => x.id !== it.obs_id);
          await admin.from("ordens_servico").update({ payload: o, updated_at: new Date().toISOString() }).eq("id", it.os_id);
        } else if (it.tipo_via === "op") {
          try { await chamarProducao("status", { id: it.os_id, status: VIA_PARA_OP[it.status_antes] || "em_producao", obs: "Retirada do lote do terceirizado" }); } catch (_) { /* a OP continua como está; o item sai do lote */ }
        }
        await admin.from("terc_itens").delete().eq("id", it.id);
      }
      return json({ ok: true, lote: await carregarLote(lote.id) });
    }

    if (op === "loteDespachar") {
      const lote = await carregarLote(texto(p.loteId, 80));
      if (!lote) return erro("Lote não encontrado.", 404);
      if (lote.status !== "aberto") return erro("Este lote já foi despachado.", 409);
      if (!lote.itens.length) return erro("O lote está vazio: lance pelo menos uma via antes de despachar.");
      const { error } = await admin.from("terc_lotes").update({ status: "despachado", despachado_em: new Date().toISOString(), despachado_por: quem }).eq("id", lote.id);
      if (error) throw error;
      return json({ ok: true, lote: await carregarLote(lote.id) });
    }

    if (op === "receber") {
      const v = await acharVia(p.termo || p.codigo);
      if (!v) return erro("Via não encontrada.", 404);
      const { data: its } = await admin.from("terc_itens").select("*").eq("os_id", v.id).in("status", ["enviado", "pronto"]).limit(1);
      const it = its && its[0];
      if (!it) return erro("Esta via não está com nenhum terceirizado.", 404);
      const lote = await carregarLote(it.lote_id);
      if (!lote || lote.status === "aberto") return erro("O lote desta via ainda não foi despachado. Despache o lote antes de receber.", 409);
      const agora = Date.now();
      if (v.tipoVia === "via") {
        const { data: row } = await admin.from("ordens_servico").select("id,payload").eq("id", v.id).maybeSingle();
        const o = (row && row.payload) || {};
        const hist = Array.isArray(o.historicoOficina) ? o.historicoOficina : [];
        hist.push({ em: agora, por: quem, de: o.status, para: "em_producao", terceirizado: lote.terceirizado });
        o.status = "em_producao"; o.statusEm = agora; o.historicoOficina = hist.slice(-50);
        delete o.terceirizado;
        o.observacoes = Array.isArray(o.observacoes) ? o.observacoes : [];
        o.observacoes.push({ id: rid("obs"), nome: quem, descricao: "[TERCEIRIZADO — " + lote.terceirizado + "] RECEBIDA DE VOLTA NA FÁBRICA", notificarPara: [], criadoEm: agora, ciente: false, cienteNome: null, cienteEm: null, fotos: [], origem: "terceirizada" });
        const { error } = await admin.from("ordens_servico").update({ payload: o, updated_at: new Date().toISOString() }).eq("id", v.id);
        if (error) throw error;
      } else {
        await chamarProducao("status", { id: v.id, status: "em_producao", obs: "Recebida do terceirizado " + lote.terceirizado });
      }
      await admin.from("terc_itens").update({ status: "recebido", recebido_em: new Date().toISOString(), recebido_por: quem }).eq("id", it.id);
      const { data: resta } = await admin.from("terc_itens").select("id").eq("lote_id", lote.id).in("status", ["enviado", "pronto"]).limit(1);
      if (!resta || !resta[0]) await admin.from("terc_lotes").update({ status: "recebido" }).eq("id", lote.id);
      return json({ ok: true, via: { codigo: v.codigo }, lote: await carregarLote(lote.id) });
    }

    return erro("operação desconhecida");
  } catch (e: any) {
    console.error(e);
    return json({ error: String((e && (e.message || e.error_description)) || JSON.stringify(e)) }, (e && e.status) || 500);
  }
});
