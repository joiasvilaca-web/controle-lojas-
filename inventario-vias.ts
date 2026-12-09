// inventario-vias v5 (09/12/2026, R-209) — NOVO INVENTÁRIO DE VIAS: sem rodada aberta pela diretoria; quem inicia a contagem de uma loja cria o inventário na hora.
// Cada bip MUDA o status/local da via NA HORA (forçado, mesmo com peso faltando, pendência, rascunho, entregue ou cancelada); o que for estranho vira PROBLEMA no relatório.
// "Finalizar loja" mostra na hora as vias em aberto dessa loja que não foram bipadas; no fim a diretoria vê o resultado por loja e fecha. Nunca mexe em vendas.
// POST { senha, op, ... }  (senha = token de sessão sess_…). Tabelas: inventario_vias_rodadas / _lojas / _contagens / _leituras (RLS, sem grant: só esta função).
//   op:'init'           {} → { usuario, locais, statusPorLocal, statusNomes, rodada (aberta ou null), lojas, contagens, rodadas }
//   op:'iniciar'        { localId, status? } → { rodada, loja, contagem? }   (cria o inventário se não houver aberto; status = situação das vias que vai bipar)
//   op:'abrir'          { id } → { contagem, leituras, rotulo }
//   op:'poll'           { id } → { sig }
//   op:'ler'            { id, leituras:[{ cid, codigo, como? }] } → { resultados:[{ leitura }] }   (aplica na hora)
//   op:'desfazer'       { id, seq }    (volta a via para o estado de antes do bip)
//   op:'finalizarLoja'  { rodadaId, localId } → { naoBipadas }
//   op:'reabrirLoja'    { rodadaId, localId }
//   op:'naoBipadas'     { rodadaId, localId } → { naoBipadas }   (ao vivo)
//   op:'resultado'      { rodadaId } → { resultado }   (gestão: por loja, não bipadas, problemas, decisões de crédito)
//   op:'decidirCredito' { rodadaId, seq, acao:'tirar'|'manter' }   (só diretoria; via cancelada que foi reaberta)
//   op:'resolverProblema' { rodadaId, seq, acao?:'reabrir', nota? }   (gestão: dá baixa num problema do resultado)
//   op:'fecharRodada'   { id }   (só diretoria; sem loja em andamento)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const LOJA_FABRICA = "loja_of";
const STATUS_EM_ABERTO = ["aguardando", "enviado_fabrica", "em_producao", "pendencia", "oficina_pronto", "pronto"];
const STATUS_NOME: Record<string, string> = { aguardando: "APROVADO", enviado_fabrica: "ENVIADO P/ FÁBRICA", em_producao: "EM PRODUÇÃO", pendencia: "PENDÊNCIA", oficina_pronto: "LIBERADO PELA FÁBRICA", pronto: "PRONTO", entregue: "ENTREGUE", cancelado: "CANCELADO", abandonada: "ABANDONADA", rascunho: "RASCUNHO" };
const STATUS_FABRICA = ["enviado_fabrica", "em_producao", "pendencia", "oficina_pronto"];   // o que se conta na Fábrica (R-209: pendência também; via em pendência bipada na Fábrica fica em pendência)
const STATUS_LOJA = ["aguardando", "pronto"];                                   // o que se conta numa loja
const STATUS_NA_FABRICA_SISTEMA = ["enviado_fabrica", "em_producao", "pendencia", "oficina_pronto"];   // onde o sistema acha que a via está na Fábrica
// espelho de LOCAL_POR_STATUS (painel-ordens.html) — o local que o app deduz de cada status
const LOCAL_POR_STATUS: Record<string, string> = { rascunho: "loja", aguardando: "loja", enviado_fabrica: "fabrica", em_producao: "fabrica", pendencia: "fabrica", oficina_pronto: "fabrica", pronto: "loja", entregue: "cliente", cancelado: "cancelado" };
const CAMPOS_CANCEL = ["motivoCancelamento", "canceladoPor", "canceladoEm", "caixaSaidaCancelamento", "cancelamentoDestino"];
const CAMPOS_RESTAURAR = ["status", "statusEm", "localAtual", "localFisico", ...CAMPOS_CANCEL];

function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
function lojasDaSessao(u: any, token: string): string[] {
  const base: string[] = Array.isArray(u?.lojas) ? u.lojas.map(String) : [];
  const s = (Array.isArray(u?.sessoes) ? u.sessoes : []).find((x: any) => x && x.token === token);
  const e = s && s.lojaExtra;
  return e && e.id && Number(e.ate) > Date.now() && !base.includes(String(e.id)) ? [...base, String(e.id)] : base;
}
const ehGestao = (u: any) => u && (u.nivel === "diretoria" || u.nivel === "gerente");
function moduloAtivo(u: any, mod: string): boolean {
  const perm = u.permissoes;
  if (perm && perm[mod] && typeof perm[mod].ativo === "boolean") return perm[mod].ativo;
  if (ehGestao(u)) return true;
  return mod !== "config";
}
async function carregarConfig(): Promise<any> {
  const { data } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
  return (data && data.payload) || {};
}
const uid = (p: string) => p + "_" + crypto.randomUUID().replace(/-/g, "").slice(0, 14);
const num = (v: any) => { const n = Number(String(v ?? "").replace(",", ".")); return isFinite(n) ? n : 0; };
const pesoTem = (v: any) => v !== "" && v != null && Number(v) > 0;
const r2 = (v: number) => Math.round(v * 100) / 100;
const moeda = (v: number) => "R$ " + r2(v).toFixed(2).replace(".", ",");

/** Item de metal (ouro/prata) — mesma regra do servidor de insumos (insumos-api metalDoItem). */
function metalDoItem(it: any): string {
  const m = String((it && it.pesoMetal) || "").toLowerCase();
  if (m === "ouro" || m === "prata") return m;
  if (it && it.semMetal) return ""; // R-192: cadastro "Não controla metal"
  const n = String((it && (it.produto || it.descricao)) || "").toUpperCase();
  if (/(^|[^A-ZÀ-Ú])OURO([^A-ZÀ-Ú]|$)/.test(n)) return "ouro";
  if (/(^|[^A-ZÀ-Ú])PRATA([^A-ZÀ-Ú]|$)/.test(n)) return "prata";
  return "";
}
const nomeItem = (it: any, i: number) => String((it && it.produto) || "").trim() || "item " + (i + 1);
function pesosFaltandoNomes(pl: any, status: string): string[] {
  const campo = status === "oficina_pronto" ? "pesoSaida" : status === "pronto" ? "pesoLoja" : null;
  if (!campo || !pl.pesoObrigatorio) return [];
  return (Array.isArray(pl.itens) ? pl.itens : []).map((it: any, i: number) => ({ it, i })).filter((x: any) => x.it && !x.it.devolvido && metalDoItem(x.it) && !pesoTem(x.it[campo])).map((x: any) => nomeItem(x.it, x.i));
}
function normalizarCodigo(c: unknown): string { return String(c ?? "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, ""); }
async function acharVia(cod: string): Promise<{ id: string; payload: any } | null> {
  const tentativas = Array.from(new Set([cod, cod.replace(/-/g, "")])).filter(Boolean);
  for (const t of tentativas) {
    const { data, error } = await admin.from("ordens_servico").select("id,payload").eq("payload->>codigoVia", t).limit(5);
    if (error) throw error;
    if (data && data.length) {
      const viva = data.find((r: any) => !["cancelado", "abandonada", "entregue"].includes(String(r.payload?.status))) || data[0];
      return viva;
    }
  }
  return null;
}
/** Ordem de Produção (tabela ordens_producao, código OP-001…). A troca passa pela producao-api (op status), que cuida de peso/estoque. */
const INV_PARA_OP: Record<string, string> = { enviado_fabrica: "enviado_fabrica", em_producao: "em_producao", pendencia: "pendencia", oficina_pronto: "liberado_fabrica" };
const STATUS_OP_PARA_INV: Record<string, string> = { aprovado: "aguardando", enviado_fabrica: "enviado_fabrica", em_producao: "em_producao", pendencia: "pendencia", liberado_fabrica: "oficina_pronto" };
const STATUS_OP_NOME: Record<string, string> = { aguardando_lojas: "AGUARDANDO LOJAS", aguardando_diretoria: "AGUARDANDO DIRETORIA", aprovado: "APROVADA", enviado_fabrica: "ENVIADA P/ FÁBRICA", em_producao: "EM PRODUÇÃO", pendencia: "PENDÊNCIA", liberado_fabrica: "LIBERADA PELA FÁBRICA", distribuido: "DISTRIBUÍDA", recusado: "RECUSADA" };
async function acharOP(cod: string): Promise<{ id: string; payload: any } | null> {
  const m = /^OP-?(\d{1,6})$/.exec(cod); if (!m) return null;
  const tentativas = Array.from(new Set([`OP-${m[1]}`, `OP-${m[1].padStart(3, "0")}`]));
  for (const t of tentativas) {
    const { data, error } = await admin.from("ordens_producao").select("id,payload").eq("payload->>codigo", t).limit(1);
    if (error) throw error;
    if (data && data.length) return data[0];
  }
  return null;
}
async function trocarStatusOP(id: string, status: string, senha: string): Promise<{ ok: boolean; erro?: string; nada?: boolean }> {
  try {
    const resp = await fetch(SUPABASE_URL + "/functions/v1/producao-api", { method: "POST", headers: { "Content-Type": "application/json", apikey: Deno.env.get("SUPABASE_ANON_KEY") || "", Authorization: "Bearer " + (Deno.env.get("SUPABASE_ANON_KEY") || "") }, body: JSON.stringify({ op: "status", params: { id, status, obs: "" }, senha }) });
    const out = await resp.json().catch(() => ({}));
    if (!resp.ok || out.error) return { ok: false, erro: String(out.error || resp.status) };
    return { ok: true, nada: !!out.nada };
  } catch (e) { return { ok: false, erro: String((e as any)?.message || e) }; }
}
function snapshotAntes(pl: any) {
  const campos: Record<string, any> = {}; const ausentes: string[] = [];
  for (const k of CAMPOS_RESTAURAR) { if (pl[k] === undefined) ausentes.push(k); else campos[k] = pl[k]; }
  return { tipo: "via", status: pl.status || "", cliente: String(pl.cliente || ""), lojaId: pl.lojaId || "", servico: pl.serviceTypeName || "", campos, ausentes };
}

type Ctx = { user: any; senha: string; config: any; lojasUser: string[]; gestao: boolean; diretoria: boolean };
const rotuloLocal = (config: any, id: string) => {
  if (id === LOJA_FABRICA) return "Fábrica";
  const l = (config.lojas || []).find((x: any) => x.id === id);
  return l ? `${l.abreviacao || ""} — ${String(l.nome || "").replace(/\b(LTDA|EIRELI|EPP|ME)\b/gi, "").replace(/\s+/g, " ").trim()}` : id;
};
function podeLocal(c: Ctx, localId: string): boolean {
  if (c.gestao) return true;
  if (c.user.nivel === "oficina") return localId === LOJA_FABRICA;
  if (localId === LOJA_FABRICA) return false;
  return !c.lojasUser.length || c.lojasUser.includes(localId);
}
const dataBR = (ms: number) => new Date(ms - 3 * 3600 * 1000).toISOString().slice(0, 10).split("-").reverse().join("/");

/** Vias/ordens em aberto (sistema) — uma consulta só. */
async function listarAbertas(): Promise<any[]> {
  const lista: any[] = [];
  for (let from = 0; from < 100000; from += 1000) {
    const { data, error } = await admin.from("ordens_servico").select("id,codigo:payload->>codigoVia,status:payload->>status,cliente:payload->>cliente,lojaId:payload->>lojaId,data:payload->>data,criado:payload->>criadoEm").in("payload->>status", STATUS_EM_ABERTO).order("id", { ascending: true }).range(from, from + 999);
    if (error) throw error;
    for (const r of data || []) lista.push({ id: r.id, codigo: r.codigo || "", status: r.status, cliente: r.cliente || "", lojaId: r.lojaId || "", data: r.data || "", criado: Number(r.criado) || 0, op: false });
    if (!data || data.length < 1000) break;
  }
  const { data: ops, error: eop } = await admin.from("ordens_producao").select("id,codigo:payload->>codigo,status:payload->>status,titulo:payload->>titulo,data:payload->>dataPrevista,criado:payload->>criadoEm").in("payload->>status", Object.keys(STATUS_OP_PARA_INV)).limit(5000);
  if (eop) throw eop;
  for (const o of ops || []) lista.push({ id: o.id, codigo: o.codigo || "", status: STATUS_OP_PARA_INV[o.status] || o.status, cliente: "ORDEM DE PRODUÇÃO · " + (o.titulo || ""), lojaId: LOJA_FABRICA, data: o.data || "", criado: Number(o.criado) || 0, op: true });
  return lista;
}
/** via_id → local onde foi bipada (leituras válidas da rodada). */
async function mapaVistas(rodadaId: string): Promise<Map<string, string>> {
  const { data: ls } = await admin.from("inventario_vias_leituras").select("via_id,local_id,contagem_id,situacao,desfeita").eq("rodada_id", rodadaId).limit(60000);
  const { data: cts } = await admin.from("inventario_vias_contagens").select("id,local_id").eq("rodada_id", rodadaId);
  const loc: Record<string, string> = {}; for (const c of cts || []) loc[c.id] = c.local_id;
  const m = new Map<string, string>();
  for (const l of ls || []) if (!l.desfeita && l.via_id && (l.situacao === "ok" || l.situacao === "problema")) m.set(l.via_id, l.local_id || loc[l.contagem_id] || "");
  return m;
}
/** Vias em aberto de UMA loja que ninguém bipou. Loja: lojaId da via e status aguardando/pronto; Fábrica: status de Fábrica/pendência + ordens de produção. Vias lançadas depois do começo da contagem da loja não entram. */
function filtrarNaoBipadas(abertas: any[], vistas: Map<string, string>, localId: string, iniciadaMs: number) {
  return abertas.filter((v) => {
    if (vistas.has(v.id)) return false;
    if (v.criado && iniciadaMs && v.criado > iniciadaMs) return false;
    if (localId === LOJA_FABRICA) return v.op || STATUS_NA_FABRICA_SISTEMA.includes(v.status);
    return !v.op && v.lojaId === localId && STATUS_LOJA.includes(v.status);
  }).map((v) => ({ id: v.id, codigo: v.codigo, cliente: v.cliente, status: v.status, lojaId: v.lojaId, data: v.data })).sort((a, b) => (a.status + a.codigo).localeCompare(b.status + b.codigo));
}

/** Problemas que o app já sabe antes de forçar a troca. */
function problemasDaVia(pl: any, novoStatus: string): any[] {
  const st = String(pl.status || ""); const out: any[] = [];
  const nome = STATUS_NOME[novoStatus] || novoStatus;
  if (st === "cancelado") {
    out.push({ tipo: "cancelada", texto: `Estava CANCELADA e foi reaberta como ${nome}. Estoque, cashback e ouro estornados no cancelamento NÃO voltam sozinhos — confira.` });
    const d = pl.cancelamentoDestino;
    if (d && d.tipo === "credito" && num(d.valor) > 0.004) out.push({ tipo: "credito", valor: r2(num(d.valor)), texto: `O cancelamento gerou ${moeda(num(d.valor))} de CRÉDITO para o cliente. Decida: tirar o crédito ou manter.` });
    else if (d && d.tipo === "devolver") out.push({ tipo: "caixa", texto: `O cancelamento foi como DEVOLUÇÃO de ${moeda(num(d.valor))} (saiu do caixa). Confira o caixa.` });
  } else if (st === "entregue") {
    out.push({ tipo: "caixa", texto: `Estava ENTREGUE e foi reaberta como ${nome}. O recebimento/baixa da entrega pode já estar no caixa — confira.` });
  } else if (st === "abandonada") out.push({ tipo: "abandonada", texto: `Estava ABANDONADA e foi reaberta como ${nome}.` });
  else if (st === "rascunho") out.push({ tipo: "rascunho", texto: `Era RASCUNHO (nunca foi lançada) e passou para ${nome}.` });
  else if (st === "pendencia" && novoStatus !== "pendencia") out.push({ tipo: "pendencia", texto: `Estava em PENDÊNCIA da Fábrica e passou para ${nome}. Confira se a pendência foi resolvida.` });
  const falta = pesosFaltandoNomes(pl, novoStatus);
  if (falta.length) out.push({ tipo: "peso", texto: `Falta o peso ${novoStatus === "oficina_pronto" ? "de SAÍDA" : "CONFERIDO na loja"} de: ${falta.join(", ")}.` });
  return out;
}

function aplicarForcada(pl: any, ct: any, por: string, config: any) {
  const agora = Date.now(); const antes = String(pl.status || ""); const novo = String(ct.status);
  const mudou = antes !== novo;
  if (antes === "cancelado") {
    pl.canceladoAnterior = { motivo: pl.motivoCancelamento || "", por: pl.canceladoPor || "", em: pl.canceladoEm || null, destino: pl.cancelamentoDestino || null, caixaSaida: pl.caixaSaidaCancelamento ?? null, reabertoEm: agora, reabertoPor: por };
    for (const k of CAMPOS_CANCEL) delete pl[k];
  }
  pl.status = novo; if (mudou) pl.statusEm = agora;
  const alvo = LOCAL_POR_STATUS[novo] || "loja";
  if ((pl.localAtual || "loja") !== alvo) { pl.localAtual = alvo; pl.historicoLocal = Array.isArray(pl.historicoLocal) ? pl.historicoLocal : []; pl.historicoLocal.push({ local: alvo, em: agora, por }); }
  pl.localFisico = { lojaId: ct.local_id, em: agora, por, rodadaId: ct.rodada_id };
  pl.historico = Array.isArray(pl.historico) ? pl.historico : [];
  pl.historico.push({ em: new Date().toISOString(), por, acao: mudou ? `Inventário de vias: ${STATUS_NOME[antes] || antes} → ${STATUS_NOME[novo] || novo} · ${rotuloLocal(config, ct.local_id)}` : `Inventário de vias: conferida em ${rotuloLocal(config, ct.local_id)} · ${STATUS_NOME[novo] || novo}` });
  return mudou;
}
async function espelharReforma(c: Ctx, pl: any, viaId: string) {
  if (pl.origem === "reforma" && pl.reformaId) {
    try { await fetch(SUPABASE_URL + "/functions/v1/reforma-vinculo", { method: "POST", headers: { "Content-Type": "application/json", apikey: Deno.env.get("SUPABASE_ANON_KEY") || "", Authorization: "Bearer " + (Deno.env.get("SUPABASE_ANON_KEY") || "") }, body: JSON.stringify({ op: "sincronizarVia", params: { viaId }, senha: c.senha }) }); } catch (_) { /* melhor esforço */ }
  }
}

async function resumoContagens(rodadaId: string) {
  const { data: cts } = await admin.from("inventario_vias_contagens").select("*").eq("rodada_id", rodadaId).order("iniciada_em", { ascending: true });
  const { data: ls } = await admin.from("inventario_vias_leituras").select("contagem_id,situacao,desfeita").eq("rodada_id", rodadaId).limit(60000);
  const cont: Record<string, any> = {};
  for (const l of ls || []) { if (l.desfeita) continue; const c = (cont[l.contagem_id] = cont[l.contagem_id] || { ok: 0, problemas: 0 }); if (l.situacao === "ok") c.ok++; else if (l.situacao === "problema" || l.situacao === "inexistente") c.problemas++; }
  return (cts || []).map((c: any) => ({ ...c, lidas: (cont[c.id]?.ok || 0) + (cont[c.id]?.problemas || 0), problemas: cont[c.id]?.problemas || 0 }));
}

async function lerUma(c: Ctx, ct0: any, l: any) {
  let ct = ct0;
  const cid = String(l.cid || "").slice(0, 80); if (!cid) return { erro: "Leitura sem identificador." };
  const { data: ja } = await admin.from("inventario_vias_leituras").select("*").eq("contagem_id", ct.id).eq("cid", cid).maybeSingle();
  if (ja) return { leitura: ja, repetida: true };
  const lido = String(l.codigo ?? "").trim(); const cod = normalizarCodigo(lido);
  const base: any = { contagem_id: ct.id, rodada_id: ct.rodada_id, local_id: ct.local_id, cid, codigo_lido: lido.slice(0, 80), como: ["leitor", "camera", "digitado"].includes(l.como) ? l.como : "digitado", lido_por: c.user.nome };
  const gravar = async (extra: any) => { const { data, error } = await admin.from("inventario_vias_leituras").insert({ ...base, ...extra }).select("*").single(); if (error) throw error; return { leitura: data }; };
  if (!cod) return { erro: "Código vazio." };
  // já bipada nesta rodada? (a última leitura vale)
  const vistaAnterior = async (viaId: string) => { const { data } = await admin.from("inventario_vias_leituras").select("seq,contagem_id,situacao,local_id,lido_por,lido_em").eq("rodada_id", ct.rodada_id).eq("via_id", viaId).eq("desfeita", false).in("situacao", ["ok", "problema"]).order("seq", { ascending: false }).limit(1); return data && data[0] ? data[0] : null; };
  const marcarSubstituida = async (ant: any) => { await admin.from("inventario_vias_leituras").update({ situacao: "substituida" }).eq("seq", ant.seq); };

  // ---------- ordem de produção ----------
  const op = await acharOP(cod);
  if (op) {
    const po = op.payload || {}; const so = String(po.status || "");
    const ident = { via_id: op.id, codigo_via: String(po.codigo || cod) };
    const antesOp = { tipo: "producao", status: so, cliente: "ORDEM DE PRODUÇÃO · " + String(po.titulo || ""), lojaId: LOJA_FABRICA };
    if (ct.local_id !== LOJA_FABRICA) {
      const texto = "Ordem de produção só se conta na Fábrica. Nada foi alterado.";
      return gravar({ ...ident, situacao: "problema", antes: antesOp, aviso: texto, problemas: [{ tipo: "op_loja", texto }] });
    }
    const ant = await vistaAnterior(op.id);
    if (ant && ant.contagem_id === ct.id) return gravar({ ...ident, situacao: "repetida", antes: antesOp, aviso: "Esta ordem já foi bipada nesta contagem." });
    const alvo = so === "pendencia" ? "pendencia" : INV_PARA_OP[ct.status];   // R-209: ordem em pendência bipada na Fábrica continua em pendência
    const problemas: any[] = []; let aviso = ""; let mudou = false;
    if (so !== alvo) {
      const t = await trocarStatusOP(op.id, alvo, c.senha);
      if (t.ok) { mudou = !t.nada; aviso = `ORDEM DE PRODUÇÃO: ${STATUS_OP_NOME[so] || so} → ${STATUS_OP_NOME[alvo]}.`; }
      else { const texto = `A Produção recusou a troca de ${STATUS_OP_NOME[so] || so} para ${STATUS_OP_NOME[alvo]}: ${t.erro}`; problemas.push({ tipo: "producao_recusou", texto }); aviso = texto; }
    } else aviso = "ORDEM DE PRODUÇÃO: status já conferia.";
    if (!problemas.length || mudou) {
      const { data: o2 } = await admin.from("ordens_producao").select("id,payload").eq("id", op.id).maybeSingle(); const p2 = (o2 && o2.payload) || po;
      p2.localFisico = { lojaId: ct.local_id, em: Date.now(), por: c.user.nome, rodadaId: ct.rodada_id };
      p2.historico = Array.isArray(p2.historico) ? p2.historico : [];
      p2.historico.push({ em: Date.now(), por: c.user.nome, acao: `Inventário de vias: ordem ${mudou ? "reposicionada para " + STATUS_OP_NOME[alvo] : "conferida"} em ${rotuloLocal(c.config, ct.local_id)}` });
      await admin.from("ordens_producao").update({ payload: p2, updated_at: new Date().toISOString() }).eq("id", op.id);
    }
    if (ant) await marcarSubstituida(ant);
    return gravar({ ...ident, situacao: problemas.length ? "problema" : "ok", aplicada: !problemas.length, antes: { ...antesOp, mudou, substituiu: ant ? { seq: ant.seq } : null }, aviso, problemas: problemas.length ? problemas : null });
  }

  // ---------- via de pedido ----------
  const via = await acharVia(cod);
  if (!via) { const texto = "Via não encontrada no sistema. Confira o código."; return gravar({ situacao: "inexistente", aviso: texto, problemas: [{ tipo: "inexistente", texto }] }); }
  const pl = via.payload || {}; const st = String(pl.status || "");
  const ident = { via_id: via.id, codigo_via: String(pl.codigoVia || cod) };
  const ant = await vistaAnterior(via.id);
  if (ant && ant.contagem_id === ct.id) return gravar({ ...ident, situacao: "repetida", antes: { tipo: "via", status: st, cliente: String(pl.cliente || "") }, aviso: "Esta via já foi bipada nesta contagem." });
  if (ct.local_id === LOJA_FABRICA && st === "pendencia" && ct.status !== "pendencia") ct = { ...ct, status: "pendencia" };   // R-209: na Fábrica, via em pendência continua em pendência (o que importa é onde ela está)
  const antes: any = snapshotAntes(pl);
  if (ant) antes.substituiu = { seq: ant.seq };
  const problemas = problemasDaVia(pl, ct.status);
  const avisos: string[] = [];
  if (st !== ct.status) avisos.push(`${STATUS_NOME[st] || st} → ${STATUS_NOME[ct.status] || ct.status}.`); else avisos.push("Status já conferia.");
  if (ant) { const { data: cta } = await admin.from("inventario_vias_contagens").select("local_id,status").eq("id", ant.contagem_id).maybeSingle(); avisos.push(`Já tinha sido bipada antes (${cta ? rotuloLocal(c.config, cta.local_id) + " · " + (STATUS_NOME[cta.status] || cta.status) : "outra contagem"}); vale esta última.`); }
  if (pl.lojaId && ct.local_id !== LOJA_FABRICA && pl.lojaId !== ct.local_id) avisos.push(`Via da loja ${rotuloLocal(c.config, pl.lojaId)} está em ${rotuloLocal(c.config, ct.local_id)}.`);
  const mudou = aplicarForcada(pl, ct, c.user.nome, c.config);
  const { error } = await admin.from("ordens_servico").update({ payload: pl, updated_at: new Date().toISOString() }).eq("id", via.id);
  if (error) throw error;
  if (ant) await marcarSubstituida(ant);
  antes.mudou = mudou;
  const r = await gravar({ ...ident, situacao: problemas.length ? "problema" : "ok", aplicada: true, antes, aviso: avisos.join(" "), problemas: problemas.length ? problemas : null });
  await espelharReforma(c, pl, via.id);
  return r;
}

async function desfazerLeitura(c: Ctx, ct: any, seq: number): Promise<{ erro?: string }> {
  const { data: l } = await admin.from("inventario_vias_leituras").select("*").eq("contagem_id", ct.id).eq("seq", seq).maybeSingle();
  if (!l) return { erro: "Leitura não encontrada." };
  if (l.desfeita) return {};
  if (l.decisao) return { erro: "Já foi tomada uma decisão sobre o crédito desta via; não dá para desfazer a leitura." };
  const a = l.antes || {};
  if (l.aplicada && l.via_id) {
    if (String(l.via_id).startsWith("op_")) {
      if (a.mudou && a.status) { const t = await trocarStatusOP(l.via_id, String(a.status), c.senha); if (!t.ok) return { erro: "A Produção não deixou voltar a ordem: " + t.erro }; }
    } else {
      const { data: row } = await admin.from("ordens_servico").select("id,payload").eq("id", l.via_id).maybeSingle();
      if (row) {
        const pl = row.payload || {};
        for (const k of CAMPOS_RESTAURAR) { if (a.campos && k in a.campos) pl[k] = a.campos[k]; else delete pl[k]; }
        if (a.status && !a.campos) pl.status = a.status;
        pl.historico = Array.isArray(pl.historico) ? pl.historico : [];
        pl.historico.push({ em: new Date().toISOString(), por: c.user.nome, acao: `Inventário de vias: leitura desfeita — voltou para ${STATUS_NOME[a.status] || a.status}` });
        const { error } = await admin.from("ordens_servico").update({ payload: pl, updated_at: new Date().toISOString() }).eq("id", row.id);
        if (error) return { erro: "Erro ao voltar a via: " + error.message };
        await espelharReforma(c, pl, row.id);
      }
    }
  }
  if (a.substituiu && a.substituiu.seq) await admin.from("inventario_vias_leituras").update({ situacao: "ok" }).eq("seq", a.substituiu.seq).eq("situacao", "substituida");
  await admin.from("inventario_vias_leituras").update({ desfeita: true }).eq("seq", seq);
  return {};
}

async function montarResultado(rodada: any, config: any) {
  const { data: lojas } = await admin.from("inventario_vias_lojas").select("*").eq("rodada_id", rodada.id).order("iniciada_em", { ascending: true });
  const { data: cts } = await admin.from("inventario_vias_contagens").select("id,local_id,status").eq("rodada_id", rodada.id);
  const ctMap: Record<string, any> = {}; for (const x of cts || []) ctMap[x.id] = x;
  const { data: ls } = await admin.from("inventario_vias_leituras").select("*").eq("rodada_id", rodada.id).eq("desfeita", false).order("seq", { ascending: true }).limit(60000);
  const vistas = new Map<string, string>(); for (const l of ls || []) if (l.via_id && (l.situacao === "ok" || l.situacao === "problema")) vistas.set(l.via_id, l.local_id || ctMap[l.contagem_id]?.local_id || "");
  const abertas = await listarAbertas();
  const porLoja: any[] = []; const problemas: any[] = [];
  for (const lj of lojas || []) {
    const minhas = (ls || []).filter((l: any) => (l.local_id || ctMap[l.contagem_id]?.local_id) === lj.local_id);
    const validas = minhas.filter((l: any) => l.situacao === "ok" || l.situacao === "problema");
    const mudaram = validas.filter((l: any) => l.antes && l.antes.mudou).length;
    const iniMs = new Date(lj.iniciada_em).getTime();
    const naoBip = filtrarNaoBipadas(abertas, vistas, lj.local_id, iniMs);
    const snap: any[] = Array.isArray(lj.nao_bipadas) ? lj.nao_bipadas : [];
    const achadas = snap.filter((s: any) => vistas.has(s.id) && vistas.get(s.id) !== lj.local_id).map((s: any) => ({ ...s, achadaEm: rotuloLocal(config, vistas.get(s.id) || "") }));
    porLoja.push({ local_id: lj.local_id, rotulo: rotuloLocal(config, lj.local_id), estado: lj.estado, iniciada_por: lj.iniciada_por, iniciada_em: lj.iniciada_em, finalizada_por: lj.finalizada_por, finalizada_em: lj.finalizada_em, bipadas: validas.length, mudaram, problemas: minhas.filter((l: any) => Array.isArray(l.problemas) && l.problemas.length).length, naoBipadas: lj.estado === "finalizada" ? naoBip : null, achadasOutra: achadas });
  }
  for (const l of ls || []) {
    if (!(Array.isArray(l.problemas) && l.problemas.length)) continue;
    const ct = ctMap[l.contagem_id] || {}; const a = l.antes || {};
    const cred = l.problemas.find((p: any) => p.tipo === "credito");
    problemas.push({ seq: l.seq, local_id: l.local_id || ct.local_id, local: rotuloLocal(config, l.local_id || ct.local_id), codigo: l.codigo_via || l.codigo_lido, cliente: a.cliente || "", antes: STATUS_NOME[a.status] || a.status || "", depois: STATUS_NOME[ct.status] || ct.status || "", textos: l.problemas.filter((p: any) => p.tipo !== "credito").map((p: any) => p.texto), credito: cred ? { valor: cred.valor, texto: cred.texto, decisao: l.decisao || null } : null, por: l.lido_por, em: l.lido_em, resolvido: l.resolvido || null });
  }
  const todasFinalizadas = (lojas || []).length > 0 && (lojas || []).every((x: any) => x.estado === "finalizada");
  return { geradoEm: new Date().toISOString(), rodada: { id: rodada.id, nome: rodada.nome, estado: rodada.estado }, lojas: porLoja, problemas, todasFinalizadas, creditosPendentes: problemas.filter((p) => p.credito && !p.credito.decisao).length, problemasAbertos: problemas.filter((p) => !p.resolvido).length };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const op = String(body.op || ""); const senha = body.senha;
    const config = await carregarConfig();
    const user = (Array.isArray(config.users) ? config.users : []).find((u: any) => sessaoValida(u, senha)) || null;
    if (!user) return json({ error: "Sessão inválida ou expirada." }, 401);
    const c: Ctx = { user, senha, config, lojasUser: lojasDaSessao(user, senha), gestao: !!ehGestao(user), diretoria: user.nivel === "diretoria" };
    if (!(c.gestao || user.nivel === "oficina" || moduloAtivo(user, "transferencias"))) return json({ error: "Sem permissão para o Inventário." }, 403);
    const carregarContagem = async (id: string) => { const { data } = await admin.from("inventario_vias_contagens").select("*").eq("id", String(id || "")).maybeSingle(); return data; };
    const checarContagem = async (id: string) => {
      const ct = await carregarContagem(id); if (!ct) return { erro: json({ error: "Contagem não encontrada." }, 404) };
      if (!podeLocal(c, ct.local_id)) return { erro: json({ error: "Contagem de outro local." }, 403) };
      return { ct };
    };
    const rodadaAberta = async () => { const { data } = await admin.from("inventario_vias_rodadas").select("*").eq("estado", "aberta").order("aberta_em", { ascending: false }).limit(1); return data && data[0] ? data[0] : null; };

    if (op === "init") {
      const lojasCfg: any[] = (config.lojas || []).filter((l: any) => l && l.id);
      const locais = lojasCfg.filter((l: any) => podeLocal(c, l.id)).map((l: any) => ({ id: l.id, label: rotuloLocal(config, l.id), fabrica: l.id === LOJA_FABRICA }));
      const { data: rodadas } = await admin.from("inventario_vias_rodadas").select("id,nome,estado,aberta_por,aberta_em,fechada_por,fechada_em").order("aberta_em", { ascending: false }).limit(15);
      const atual = (rodadas || []).find((r: any) => r.estado === "aberta") || null;
      let lojas: any[] = [], contagens: any[] = [];
      if (atual) {
        const { data: lj } = await admin.from("inventario_vias_lojas").select("*").eq("rodada_id", atual.id).order("iniciada_em", { ascending: true });
        lojas = (lj || []).map((x: any) => ({ ...x, rotulo: rotuloLocal(config, x.local_id), meu: podeLocal(c, x.local_id) }));
        contagens = await resumoContagens(atual.id);
      }
      return json({ ok: true, usuario: { nome: user.nome, nivel: user.nivel, diretoria: c.diretoria, gestao: c.gestao }, locais, statusPorLocal: { fabrica: STATUS_FABRICA, loja: STATUS_LOJA }, statusNomes: STATUS_NOME, rodada: atual, lojas, contagens, rodadas: (rodadas || []).filter((r: any) => r.estado === "fechada") });
    }
    if (op === "iniciar") {
      const localId = String(body.localId || ""); const status = body.status ? String(body.status) : "";
      if (!(config.lojas || []).some((l: any) => l.id === localId)) return json({ error: "Local inválido." }, 400);
      if (!podeLocal(c, localId)) return json({ error: "Você não pode contar neste local." }, 403);
      if (status) { const permitidos = localId === LOJA_FABRICA ? STATUS_FABRICA : STATUS_LOJA; if (!permitidos.includes(status)) return json({ error: `Em ${rotuloLocal(config, localId)} só se conta: ${permitidos.map((s) => STATUS_NOME[s]).join(", ")}.` }, 400); }
      let r = await rodadaAberta();
      if (!r) {
        const { data, error } = await admin.from("inventario_vias_rodadas").insert({ id: uid("rvia"), nome: `Inventário de ${dataBR(Date.now())}`, aberta_por: user.nome }).select("*").single(); if (error) throw error; r = data;
      }
      let { data: lj } = await admin.from("inventario_vias_lojas").select("*").eq("rodada_id", r.id).eq("local_id", localId).maybeSingle();
      if (lj && lj.estado === "finalizada") return json({ error: `${rotuloLocal(config, localId)} já foi finalizada neste inventário. Use "Reabrir loja" se precisar bipar mais.` }, 400);
      if (!lj) { const { data, error } = await admin.from("inventario_vias_lojas").insert({ id: uid("lvia"), rodada_id: r.id, local_id: localId, iniciada_por: user.nome }).select("*").single(); if (error) throw error; lj = data; }
      let contagem = null;
      if (status) {
        const { data: ja } = await admin.from("inventario_vias_contagens").select("*").eq("rodada_id", r.id).eq("local_id", localId).eq("status", status).eq("estado", "andamento").limit(1);
        if (ja && ja.length) contagem = ja[0];
        else { const { data, error } = await admin.from("inventario_vias_contagens").insert({ id: uid("cvia"), rodada_id: r.id, local_id: localId, status, iniciada_por: user.nome }).select("*").single(); if (error) throw error; contagem = data; }
      }
      return json({ ok: true, rodada: r, loja: lj, contagem });
    }
    if (op === "abrir") {
      const k = await checarContagem(body.id); if (k.erro) return k.erro;
      const { data: ls } = await admin.from("inventario_vias_leituras").select("*").eq("contagem_id", k.ct.id).order("seq", { ascending: false }).limit(5000);
      return json({ ok: true, contagem: k.ct, leituras: ls || [], rotulo: rotuloLocal(config, k.ct.local_id) });
    }
    if (op === "poll") {
      const { data: ct } = await admin.from("inventario_vias_contagens").select("estado").eq("id", String(body.id || "")).maybeSingle();
      const { data: ls } = await admin.from("inventario_vias_leituras").select("seq,desfeita").eq("contagem_id", String(body.id || "")).order("seq", { ascending: false }).limit(5000);
      const n = (ls || []).filter((x: any) => !x.desfeita).length;
      return json({ ok: true, sig: `${ct?.estado || "?"}:${n}:${(ls || [])[0]?.seq || 0}` });
    }
    if (op === "ler") {
      const k = await checarContagem(body.id); if (k.erro) return k.erro;
      if (k.ct.estado !== "andamento") return json({ error: "Esta contagem já foi encerrada (a loja foi finalizada)." }, 400);
      const entradas = (Array.isArray(body.leituras) ? body.leituras : []).slice(0, 50);
      const resultados: any[] = [];
      for (const l of entradas) resultados.push(await lerUma(c, k.ct, l));
      return json({ ok: true, resultados });
    }
    if (op === "desfazer") {
      const k = await checarContagem(body.id); if (k.erro) return k.erro;
      if (k.ct.estado !== "andamento") return json({ error: "Contagem já encerrada." }, 400);
      const d = await desfazerLeitura(c, k.ct, Number(body.seq)); if (d.erro) return json({ error: d.erro }, 400);
      return json({ ok: true });
    }
    if (op === "finalizarLoja" || op === "naoBipadas" || op === "reabrirLoja") {
      const rodadaId = String(body.rodadaId || ""); const localId = String(body.localId || "");
      if (!podeLocal(c, localId)) return json({ error: "Você não pode mexer neste local." }, 403);
      const { data: r } = await admin.from("inventario_vias_rodadas").select("*").eq("id", rodadaId).maybeSingle(); if (!r) return json({ error: "Inventário não encontrado." }, 404);
      const { data: lj } = await admin.from("inventario_vias_lojas").select("*").eq("rodada_id", rodadaId).eq("local_id", localId).maybeSingle(); if (!lj) return json({ error: "Esta loja ainda não foi iniciada neste inventário." }, 404);
      if (op === "reabrirLoja") {
        if (r.estado !== "aberta") return json({ error: "Inventário já fechado." }, 400);
        await admin.from("inventario_vias_lojas").update({ estado: "andamento", finalizada_por: null, finalizada_em: null }).eq("id", lj.id);
        return json({ ok: true });
      }
      const abertas = await listarAbertas(); const vistas = await mapaVistas(rodadaId);
      const naoBipadas = filtrarNaoBipadas(abertas, vistas, localId, new Date(lj.iniciada_em).getTime());
      if (op === "naoBipadas") return json({ ok: true, naoBipadas, finalizada: lj.estado === "finalizada", rotulo: rotuloLocal(config, localId) });
      if (r.estado !== "aberta") return json({ error: "Inventário já fechado." }, 400);
      await admin.from("inventario_vias_contagens").update({ estado: "finalizada", sincronizada_por: user.nome, sincronizada_em: new Date().toISOString() }).eq("rodada_id", rodadaId).eq("local_id", localId).eq("estado", "andamento");
      await admin.from("inventario_vias_lojas").update({ estado: "finalizada", finalizada_por: user.nome, finalizada_em: new Date().toISOString(), nao_bipadas: naoBipadas }).eq("id", lj.id);
      return json({ ok: true, naoBipadas, rotulo: rotuloLocal(config, localId) });
    }
    if (op === "resultado") {
      if (!c.gestao) return json({ error: "Só a gestão vê o resultado do inventário." }, 403);
      const { data: r } = await admin.from("inventario_vias_rodadas").select("*").eq("id", String(body.rodadaId || "")).maybeSingle(); if (!r) return json({ error: "Inventário não encontrado." }, 404);
      const vivo = await montarResultado(r, config);
      if (r.estado === "fechada" && r.resumo && r.resumo.lojas) return json({ ok: true, fechada: true, resultado: { ...r.resumo, problemas: vivo.problemas, creditosPendentes: vivo.creditosPendentes } });   // foto do fechamento; só as decisões de crédito seguem vivas
      return json({ ok: true, fechada: r.estado === "fechada", resultado: vivo });
    }
    if (op === "decidirCredito") {
      if (!c.diretoria) return json({ error: "Só a diretoria decide sobre o crédito do cliente." }, 403);
      const acao = String(body.acao || ""); if (!["tirar", "manter"].includes(acao)) return json({ error: "Ação inválida." }, 400);
      const { data: l } = await admin.from("inventario_vias_leituras").select("*").eq("rodada_id", String(body.rodadaId || "")).eq("seq", Number(body.seq)).maybeSingle(); if (!l || l.desfeita) return json({ error: "Leitura não encontrada." }, 404);
      const cred = (Array.isArray(l.problemas) ? l.problemas : []).find((p: any) => p.tipo === "credito"); if (!cred) return json({ error: "Esta leitura não tem crédito para decidir." }, 400);
      if (l.decisao) return json({ error: "Esta decisão já foi tomada." }, 400);
      let decisao: any = { acao, valor: 0, em: new Date().toISOString(), por: user.nome };
      if (acao === "tirar") {
        const { data: clis, error: ec } = await admin.from("clientes_cadastro").select("id,payload").contains("payload", { creditoMovimentos: [{ viaId: l.via_id, tipo: "cancelamento" }] }).limit(2);
        if (ec) throw ec;
        if (!clis || clis.length !== 1) return json({ error: "Não consegui identificar com segurança o cliente que recebeu esse crédito. Ajuste o crédito à mão no cadastro do cliente e escolha “Manter” aqui." }, 400);
        const cli = clis[0]; const pc = cli.payload || {}; const atual = num(pc.credito);
        const tirar = Math.max(0, Math.min(num(cred.valor), atual));
        if (tirar > 0.004) {
          pc.credito = r2(atual - tirar);
          pc.creditoMovimentos = Array.isArray(pc.creditoMovimentos) ? pc.creditoMovimentos : [];
          pc.creditoMovimentos.push({ data: new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10), valor: -tirar, tipo: "ajuste", obs: `Inventário de vias: via ${l.codigo_via} reaberta — crédito do cancelamento retirado`, viaId: l.via_id, por: user.nome });
          const { error: ew } = await admin.from("clientes_cadastro").update({ payload: pc }).eq("id", cli.id); if (ew) throw ew;
        }
        decisao = { ...decisao, valor: tirar, pedido: num(cred.valor), clienteId: cli.id, parcial: tirar + 0.004 < num(cred.valor) };
      }
      await admin.from("inventario_vias_leituras").update({ decisao }).eq("seq", l.seq);
      const { data: row } = await admin.from("ordens_servico").select("id,payload").eq("id", l.via_id).maybeSingle();
      if (row) { const pl = row.payload || {}; pl.historico = Array.isArray(pl.historico) ? pl.historico : []; pl.historico.push({ em: new Date().toISOString(), por: user.nome, acao: acao === "tirar" ? `Inventário de vias: crédito do cancelamento retirado do cliente (${moeda(decisao.valor)})` : "Inventário de vias: crédito do cancelamento mantido para o cliente" }); await admin.from("ordens_servico").update({ payload: pl, updated_at: new Date().toISOString() }).eq("id", row.id); }
      return json({ ok: true, decisao });
    }
    if (op === "resolverProblema") {
      if (!c.gestao) return json({ error: "Só a gestão dá baixa nos problemas do inventário." }, 403);
      const { data: l } = await admin.from("inventario_vias_leituras").select("seq,desfeita,problemas,via_id,codigo_via").eq("rodada_id", String(body.rodadaId || "")).eq("seq", Number(body.seq)).maybeSingle();
      if (!l || l.desfeita) return json({ error: "Leitura não encontrada." }, 404);
      if (!Array.isArray(l.problemas) || !l.problemas.length) return json({ error: "Esta leitura não tem problema." }, 400);
      const resolvido = body.acao === "reabrir" ? null : { por: user.nome, em: new Date().toISOString(), nota: String(body.nota || "").trim().slice(0, 300) };
      const { error } = await admin.from("inventario_vias_leituras").update({ resolvido }).eq("seq", l.seq); if (error) throw error;
      if (l.via_id && !String(l.via_id).startsWith("op_")) {
        const { data: row } = await admin.from("ordens_servico").select("id,payload").eq("id", l.via_id).maybeSingle();
        if (row) { const pl = row.payload || {}; pl.historico = Array.isArray(pl.historico) ? pl.historico : []; const nota = resolvido && resolvido.nota ? ` — ${resolvido.nota}` : ""; pl.historico.push({ em: new Date().toISOString(), por: user.nome, acao: resolvido ? `Inventário de vias: problema dado como resolvido${nota}` : "Inventário de vias: baixa do problema reaberta" }); await admin.from("ordens_servico").update({ payload: pl, updated_at: new Date().toISOString() }).eq("id", row.id); }
      }
      return json({ ok: true, resolvido });
    }
    if (op === "fecharRodada") {
      if (!c.diretoria) return json({ error: "Só a diretoria fecha o inventário." }, 403);
      const { data: r } = await admin.from("inventario_vias_rodadas").select("*").eq("id", String(body.id || "")).maybeSingle(); if (!r) return json({ error: "Inventário não encontrado." }, 404);
      if (r.estado !== "aberta") return json({ error: "Inventário já está fechado." }, 400);
      const { data: and } = await admin.from("inventario_vias_lojas").select("local_id").eq("rodada_id", r.id).eq("estado", "andamento");
      if (and && and.length) return json({ error: `Ainda há loja(s) em andamento: ${and.map((x: any) => rotuloLocal(config, x.local_id)).join(", ")}. Finalize antes de fechar.` }, 400);
      const resultado = await montarResultado(r, config);
      const { error } = await admin.from("inventario_vias_rodadas").update({ estado: "fechada", fechada_por: user.nome, fechada_em: new Date().toISOString(), resumo: resultado }).eq("id", r.id); if (error) throw error;
      return json({ ok: true, resultado });
    }
    return json({ error: "op desconhecida: " + op }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as any)?.message || e) }, 500);
  }
});
