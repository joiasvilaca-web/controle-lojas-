// inventario-vias v3 (09/12/2026, R-189 + R-208: ORDENS DE PRODUÇÃO também se bipam na Fábrica — o status contado vale como definitivo, trocado pela própria producao-api) — v1 (07/12/2026, R-189) — Inventário de O.S. (vias de pedido): rodada aberta pela diretoria, contagens por LOCAL + STATUS, bip, peso na hora, Sincronizar vias, rescaldo no fim da rodada.
// POST { senha, op, ... }  (senha = token de sessão sess_…). Só mexe em ordens_servico (pedidos); nunca em vendas. Tabelas: inventario_vias_rodadas / _contagens / _leituras (RLS, sem grant: só esta função).
//   op:'init'             {} → { usuario, locais, statusPorLocal, statusNomes, rodada (aberta ou última), contagens, rodadas }
//   op:'abrirRodada'      { nome? }                 (só diretoria)
//   op:'fecharRodada'     { id }                    (só diretoria; sem contagem em andamento) → { rescaldo }
//   op:'rescaldo'         { rodadaId }              → { rescaldo }   (vias em aberto que ninguém bipou nesta rodada; ao vivo, ou a foto do fechamento)
//   op:'iniciar'          { rodadaId, localId, status } → { contagem }
//   op:'abrir'            { id } → { contagem, leituras }
//   op:'poll'             { id } → { sig }
//   op:'ler'              { id, leituras:[{ cid, codigo, como?, pesos? }] } → { resultados:[…], sig }  (cid = leitura idempotente; pede peso quando preciso)
//   op:'desfazer'         { id, seq }
//   op:'sincronizar'      { id } → { resumo }       (aplica status + local informados nas vias lidas; guarda o "antes" em cada leitura)
//   op:'cancelar'         { id }
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const LOJA_FABRICA = "loja_of";
const STATUS_EM_ABERTO = ["aguardando", "enviado_fabrica", "em_producao", "pendencia", "oficina_pronto", "pronto"];
const STATUS_NOME: Record<string, string> = { aguardando: "APROVADO", enviado_fabrica: "ENVIADO P/ FÁBRICA", em_producao: "EM PRODUÇÃO", pendencia: "PENDÊNCIA", oficina_pronto: "LIBERADO PELA FÁBRICA", pronto: "PRONTO", entregue: "ENTREGUE", cancelado: "CANCELADO", abandonada: "ABANDONADA", rascunho: "RASCUNHO" };
const STATUS_FABRICA = ["enviado_fabrica", "em_producao", "oficina_pronto"];   // o que se conta na Fábrica
const STATUS_LOJA = ["aguardando", "pronto"];                                   // o que se conta numa loja
// espelho de LOCAL_POR_STATUS (painel-ordens.html) — o local que o app deduz de cada status
const LOCAL_POR_STATUS: Record<string, string> = { rascunho: "loja", aguardando: "loja", enviado_fabrica: "fabrica", em_producao: "fabrica", pendencia: "fabrica", oficina_pronto: "fabrica", pronto: "loja", entregue: "cliente", cancelado: "cancelado" };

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
const r4 = (v: number) => Math.round(v * 10000) / 10000;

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
const chaveItem = (it: any, i: number) => String((it && it.id) || "i" + i);
const nomeItem = (it: any, i: number) => String((it && it.produto) || "").trim() || "item " + (i + 1);
function itensDeMetal(pl: any): { it: any; i: number }[] {
  return (Array.isArray(pl.itens) ? pl.itens : []).map((it: any, i: number) => ({ it, i })).filter((x: any) => x.it && !x.it.devolvido && metalDoItem(x.it));
}
/** Peso que falta pedir NA HORA do bip: só via nova (pesoObrigatorio) e só para o status que o exige. */
function campoPesoDoStatus(status: string): "pesoSaida" | "pesoLoja" | null { return status === "oficina_pronto" ? "pesoSaida" : status === "pronto" ? "pesoLoja" : null; }
function pesosFaltando(pl: any, status: string) {
  const campo = campoPesoDoStatus(status);
  if (!campo || !pl.pesoObrigatorio) return [];
  return itensDeMetal(pl).filter((x) => !pesoTem(x.it[campo])).map((x) => ({ chave: chaveItem(x.it, x.i), nome: nomeItem(x.it, x.i), metal: metalDoItem(x.it), pesoEntrada: pesoTem(x.it.pesoEntrada) ? Number(x.it.pesoEntrada) : null, pesoSaida: pesoTem(x.it.pesoSaida) ? Number(x.it.pesoSaida) : null, campo }));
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
/** R-208: Ordem de Produção (tabela ordens_producao, código OP-001…). Bipou na Fábrica = o status da contagem vale como definitivo; a troca passa pela producao-api (op status), que cuida de peso/estoque. */
const INV_PARA_OP: Record<string, string> = { enviado_fabrica: "enviado_fabrica", em_producao: "em_producao", oficina_pronto: "liberado_fabrica" };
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
function snapshotAntes(pl: any) {
  return {
    status: pl.status || "", statusEm: pl.statusEm || null, localAtual: pl.localAtual || null, localFisico: pl.localFisico || null,
    cliente: String(pl.cliente || ""), lojaId: pl.lojaId || "", servico: pl.serviceTypeName || "", pesoObrigatorio: !!pl.pesoObrigatorio,
    itens: (Array.isArray(pl.itens) ? pl.itens : []).map((it: any, i: number) => ({ k: chaveItem(it, i), pesoEntrada: it.pesoEntrada ?? null, pesoSaida: it.pesoSaida ?? null, pesoLoja: it.pesoLoja ?? null })),
  };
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

async function resumoContagens(rodadaId: string) {
  const { data: cts } = await admin.from("inventario_vias_contagens").select("*").eq("rodada_id", rodadaId).order("iniciada_em", { ascending: true });
  const { data: ls } = await admin.from("inventario_vias_leituras").select("contagem_id,situacao,desfeita").eq("rodada_id", rodadaId).limit(20000);
  const cont: Record<string, any> = {};
  for (const l of ls || []) { if (l.desfeita) continue; const c = (cont[l.contagem_id] = cont[l.contagem_id] || { ok: 0, avisos: 0 }); if (l.situacao === "ok") c.ok++; else c.avisos++; }
  return (cts || []).map((c: any) => ({ ...c, lidas: cont[c.id]?.ok || 0, avisos: cont[c.id]?.avisos || 0 }));
}

/** Vias em aberto que ninguém bipou nesta rodada (por loja da via e status). Não muda nada. */
async function calcularRescaldo(rodadaId: string, config: any) {
  const { data: ls } = await admin.from("inventario_vias_leituras").select("via_id,situacao,desfeita").eq("rodada_id", rodadaId).limit(50000);
  const vistas = new Set<string>(); for (const l of ls || []) if (!l.desfeita && l.via_id && (l.situacao === "ok" || l.situacao === "pendencia")) vistas.add(l.via_id);
  const lista: any[] = [];
  for (let from = 0; from < 100000; from += 1000) {
    const { data, error } = await admin.from("ordens_servico").select("id,codigo:payload->>codigoVia,status:payload->>status,cliente:payload->>cliente,lojaId:payload->>lojaId,local:payload->>localAtual,data:payload->>data").in("payload->>status", STATUS_EM_ABERTO).order("id", { ascending: true }).range(from, from + 999);
    if (error) throw error;
    for (const r of data || []) if (!vistas.has(r.id)) lista.push({ id: r.id, codigo: r.codigo || "", status: r.status, cliente: r.cliente || "", lojaId: r.lojaId || "", local: r.local || "", data: r.data || "" });
    if (!data || data.length < 1000) break;
  }
  // R-208: ordens de produção em aberto que ninguém bipou (entram como Fábrica)
  {
    const { data: ops, error: eop } = await admin.from("ordens_producao").select("id,codigo:payload->>codigo,status:payload->>status,titulo:payload->>titulo,data:payload->>dataPrevista").in("payload->>status", Object.keys(STATUS_OP_PARA_INV)).limit(5000);
    if (eop) throw eop;
    for (const o of ops || []) if (!vistas.has(o.id)) lista.push({ id: o.id, codigo: o.codigo || "", status: STATUS_OP_PARA_INV[o.status] || o.status, cliente: "ORDEM DE PRODUÇÃO · " + (o.titulo || ""), lojaId: LOJA_FABRICA, local: "fabrica", data: o.data || "" });
  }
  const porLoja: Record<string, Record<string, number>> = {};
  for (const v of lista) { const lj = v.lojaId || "?"; (porLoja[lj] = porLoja[lj] || {}); porLoja[lj][v.status] = (porLoja[lj][v.status] || 0) + 1; }
  lista.sort((a, b) => (a.lojaId + a.status + a.codigo).localeCompare(b.lojaId + b.status + b.codigo));
  return { geradoEm: new Date().toISOString(), total: lista.length, bipadas: vistas.size, porLoja, lista, lojas: Object.fromEntries((config.lojas || []).map((l: any) => [l.id, rotuloLocal(config, l.id)])) };
}

async function lerUma(c: Ctx, ct: any, l: any) {
  const cid = String(l.cid || "").slice(0, 80); if (!cid) return { erro: "Leitura sem identificador." };
  const { data: ja } = await admin.from("inventario_vias_leituras").select("*").eq("contagem_id", ct.id).eq("cid", cid).maybeSingle();
  if (ja) return { leitura: ja, repetida: true };
  const lido = String(l.codigo ?? "").trim(); const cod = normalizarCodigo(lido);
  const base: any = { contagem_id: ct.id, rodada_id: ct.rodada_id, cid, codigo_lido: lido.slice(0, 80), como: ["leitor", "camera", "digitado"].includes(l.como) ? l.como : "digitado", lido_por: c.user.nome };
  const gravar = async (extra: any) => { const { data, error } = await admin.from("inventario_vias_leituras").insert({ ...base, ...extra }).select("*").single(); if (error) throw error; return { leitura: data }; };
  if (!cod) return { erro: "Código vazio." };
  const op = await acharOP(cod);
  if (op) {
    const po = op.payload || {}; const so = String(po.status || "");
    const identOp = { via_id: op.id, codigo_via: String(po.codigo || cod), antes: { tipo: "producao", status: so, cliente: String(po.titulo || ""), lojaId: LOJA_FABRICA } };
    if (["distribuido", "recusado"].includes(so)) return gravar({ ...identOp, situacao: "cancelada", aviso: `Esta ordem de produção consta como ${STATUS_OP_NOME[so] || so}. Nada será alterado.` });
    if (["aguardando_lojas", "aguardando_diretoria"].includes(so)) return gravar({ ...identOp, situacao: "cancelada", aviso: `Esta ordem ainda está ${STATUS_OP_NOME[so]} (sem liberação). Nada será alterado.` });
    if (!INV_PARA_OP[ct.status]) return gravar({ ...identOp, situacao: "cancelada", aviso: "Ordem de produção só se conta na Fábrica (ENVIADO P/ FÁBRICA, EM PRODUÇÃO ou LIBERADO PELA FÁBRICA). Nada será alterado." });
    const { data: dupOp } = await admin.from("inventario_vias_leituras").select("seq,contagem_id").eq("rodada_id", ct.rodada_id).eq("via_id", op.id).eq("desfeita", false).in("situacao", ["ok", "pendencia"]).limit(1);
    if (dupOp && dupOp.length) {
      const { data: ctd } = await admin.from("inventario_vias_contagens").select("local_id,status").eq("id", dupOp[0].contagem_id).maybeSingle();
      const onde = ctd ? `${rotuloLocal(c.config, ctd.local_id)} · ${STATUS_NOME[ctd.status] || ctd.status}` : "outra contagem";
      return gravar({ ...identOp, situacao: "duplicada", aviso: `Esta ordem de produção já foi bipada nesta rodada (${onde}).` });
    }
    const alvoOp = INV_PARA_OP[ct.status];
    const avOp = [alvoOp !== so ? `ORDEM DE PRODUÇÃO: no sistema está ${STATUS_OP_NOME[so] || so}; ao sincronizar passa para ${STATUS_OP_NOME[alvoOp]}.` : "ORDEM DE PRODUÇÃO: status já confere."];
    return gravar({ ...identOp, situacao: "ok", aviso: avOp.join(" ") });
  }
  const via = await acharVia(cod);
  if (!via) return gravar({ situacao: "inexistente", aviso: "Via não encontrada no sistema. Confira o código." });
  const pl = via.payload || {}; const st = String(pl.status || "");
  const antes = snapshotAntes(pl);
  const ident = { via_id: via.id, codigo_via: String(pl.codigoVia || cod), antes };
  if (st === "entregue") return gravar({ ...ident, situacao: "entregue", aviso: "Esta via já consta como ENTREGUE. Nada será alterado — confira se o cliente realmente levou." });
  if (["cancelado", "abandonada"].includes(st)) return gravar({ ...ident, situacao: "cancelada", aviso: `Esta via consta como ${STATUS_NOME[st] || st}. Nada será alterado.` });
  if (st === "rascunho") return gravar({ ...ident, situacao: "cancelada", aviso: "Esta via ainda é RASCUNHO (não foi lançada). Nada será alterado." });
  // duplicada nesta rodada?
  const { data: dup } = await admin.from("inventario_vias_leituras").select("seq,contagem_id,lido_em").eq("rodada_id", ct.rodada_id).eq("via_id", via.id).eq("desfeita", false).in("situacao", ["ok", "pendencia"]).limit(1);
  if (dup && dup.length) {
    const { data: ctd } = await admin.from("inventario_vias_contagens").select("local_id,status").eq("id", dup[0].contagem_id).maybeSingle();
    const onde = ctd ? `${rotuloLocal(c.config, ctd.local_id)} · ${STATUS_NOME[ctd.status] || ctd.status}` : "outra contagem";
    return gravar({ ...ident, situacao: "duplicada", aviso: `Esta via já foi bipada nesta rodada (${onde}).` });
  }
  if (st === "pendencia") return gravar({ ...ident, situacao: "pendencia", aviso: "Esta via está nos PENDENTES (pendência da Fábrica). Status não será alterado." });
  // peso na hora
  const falta = pesosFaltando(pl, ct.status);
  let pesos: Record<string, number> | null = null;
  if (falta.length) {
    const dados = l.pesos && typeof l.pesos === "object" ? l.pesos : {};
    const ok = falta.every((f) => num(dados[f.chave]) > 0);
    if (!ok) return { pedePeso: true, via: { id: via.id, codigo: String(pl.codigoVia || cod), cliente: String(pl.cliente || "") }, itens: falta, campo: falta[0].campo };
    pesos = {}; for (const f of falta) pesos[f.chave] = r4(num(dados[f.chave]));
  }
  const avisos: string[] = [];
  if (st !== ct.status) avisos.push(`No sistema está ${STATUS_NOME[st] || st}; ao sincronizar passa para ${STATUS_NOME[ct.status] || ct.status}.`);
  if (pl.lojaId && ct.local_id !== LOJA_FABRICA && pl.lojaId !== ct.local_id) avisos.push(`Via da loja ${rotuloLocal(c.config, pl.lojaId)} está em ${rotuloLocal(c.config, ct.local_id)}.`);
  return gravar({ ...ident, situacao: "ok", aviso: avisos.join(" ") || null, pesos });
}

function aplicarNaVia(pl: any, ct: any, l: any, por: string, config: any) {
  const agora = Date.now(); const antes = String(pl.status || ""); const novo = String(ct.status);
  const mudou = antes !== novo;
  pl.status = novo; if (mudou) pl.statusEm = agora;
  const alvo = LOCAL_POR_STATUS[novo] || "loja";
  if ((pl.localAtual || "loja") !== alvo) { pl.localAtual = alvo; pl.historicoLocal = Array.isArray(pl.historicoLocal) ? pl.historicoLocal : []; pl.historicoLocal.push({ local: alvo, em: agora, por }); }
  pl.localFisico = { lojaId: ct.local_id, em: agora, por, rodadaId: ct.rodada_id };
  const campo = campoPesoDoStatus(novo); const difs: string[] = [];
  if (l.pesos && campo) {
    (Array.isArray(pl.itens) ? pl.itens : []).forEach((it: any, i: number) => {
      const v = l.pesos[chaveItem(it, i)]; if (!(num(v) > 0)) return;
      it[campo] = r4(num(v)); if (it.pesoMetal === undefined || it.pesoMetal === "") it.pesoMetal = metalDoItem(it) || "";
      if (campo === "pesoLoja" && pesoTem(it.pesoSaida) && Math.abs(Number(it.pesoLoja) - Number(it.pesoSaida)) > 0.0001) difs.push(`${nomeItem(it, i)}: saiu da Fábrica com ${Number(it.pesoSaida)} g e chegou com ${Number(it.pesoLoja)} g`);
    });
  }
  if (difs.length) {
    const fabrica = (config.users || []).filter((u: any) => u && u.nivel === "oficina" && !u.bloqueado).map((u: any) => u.id);
    pl.observacoes = Array.isArray(pl.observacoes) ? pl.observacoes : [];
    pl.observacoes.push({ id: uid("obs"), nome: por.toUpperCase(), descricao: "CONFERÊNCIA DE PESO NA LOJA (INVENTÁRIO DE VIAS) — " + difs.join(" · ").toUpperCase() + ". CONFIRA E CORRIJA SE PRECISAR (VALE O PESO DA FÁBRICA).", notificarPara: fabrica, criadoEm: agora, ciente: false, cienteNome: null, cienteEm: null, fotos: [], origem: "loja" });
  }
  pl.historico = Array.isArray(pl.historico) ? pl.historico : [];
  pl.historico.push({ em: new Date().toISOString(), por, acao: mudou ? `Inventário de vias: ${STATUS_NOME[antes] || antes} → ${STATUS_NOME[novo] || novo} · ${rotuloLocal(config, ct.local_id)}` : `Inventário de vias: conferida em ${rotuloLocal(config, ct.local_id)} · ${STATUS_NOME[novo] || novo}` });
  return mudou;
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

    if (op === "init") {
      const lojas: any[] = (config.lojas || []).filter((l: any) => l && l.id);
      const locais = lojas.filter((l: any) => podeLocal(c, l.id)).map((l: any) => ({ id: l.id, label: rotuloLocal(config, l.id), fabrica: l.id === LOJA_FABRICA }));
      const { data: rodadas } = await admin.from("inventario_vias_rodadas").select("id,nome,estado,aberta_por,aberta_em,fechada_por,fechada_em").order("aberta_em", { ascending: false }).limit(15);
      const atual = (rodadas || []).find((r: any) => r.estado === "aberta") || (rodadas || [])[0] || null;
      const contagens = atual ? await resumoContagens(atual.id) : [];
      return json({ ok: true, usuario: { nome: user.nome, nivel: user.nivel, diretoria: c.diretoria }, locais: locais.map((l) => ({ ...l, label: l.label })), statusPorLocal: { fabrica: STATUS_FABRICA, loja: STATUS_LOJA }, statusNomes: STATUS_NOME, rodada: atual, contagens, rodadas: rodadas || [] });
    }
    if (op === "abrirRodada") {
      if (!c.diretoria) return json({ error: "Só a diretoria abre a rodada de inventário de vias." }, 403);
      const { data: aberta } = await admin.from("inventario_vias_rodadas").select("id").eq("estado", "aberta").limit(1);
      if (aberta && aberta.length) return json({ error: "Já existe uma rodada aberta. Feche-a antes de abrir outra." }, 400);
      const id = uid("rvia"); const hoje = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10).split("-").reverse().join("/");
      const nome = String(body.nome || "").trim().slice(0, 80) || `Rodada de ${hoje}`;
      const { data, error } = await admin.from("inventario_vias_rodadas").insert({ id, nome, aberta_por: user.nome }).select("*").single(); if (error) throw error;
      return json({ ok: true, rodada: data });
    }
    if (op === "rescaldo") {
      const { data: r } = await admin.from("inventario_vias_rodadas").select("*").eq("id", String(body.rodadaId || "")).maybeSingle(); if (!r) return json({ error: "Rodada não encontrada." }, 404);
      if (r.estado === "fechada" && r.resumo) return json({ ok: true, fechada: true, rescaldo: r.resumo });
      return json({ ok: true, fechada: false, rescaldo: await calcularRescaldo(r.id, config) });
    }
    if (op === "fecharRodada") {
      if (!c.diretoria) return json({ error: "Só a diretoria fecha a rodada." }, 403);
      const { data: r } = await admin.from("inventario_vias_rodadas").select("*").eq("id", String(body.id || "")).maybeSingle(); if (!r) return json({ error: "Rodada não encontrada." }, 404);
      if (r.estado !== "aberta") return json({ error: "Rodada já está fechada." }, 400);
      const { data: and } = await admin.from("inventario_vias_contagens").select("id,local_id,status").eq("rodada_id", r.id).eq("estado", "andamento");
      if (and && and.length) return json({ error: `Há ${and.length} contagem(ns) em andamento. Sincronize ou cancele antes de fechar.` }, 400);
      const rescaldo = await calcularRescaldo(r.id, config);
      const { error } = await admin.from("inventario_vias_rodadas").update({ estado: "fechada", fechada_por: user.nome, fechada_em: new Date().toISOString(), resumo: rescaldo }).eq("id", r.id); if (error) throw error;
      return json({ ok: true, rescaldo });
    }
    if (op === "iniciar") {
      const { data: r } = await admin.from("inventario_vias_rodadas").select("*").eq("id", String(body.rodadaId || "")).maybeSingle(); if (!r || r.estado !== "aberta") return json({ error: "Não há rodada aberta. A diretoria precisa abrir a rodada." }, 400);
      const localId = String(body.localId || ""); const status = String(body.status || "");
      if (!(config.lojas || []).some((l: any) => l.id === localId)) return json({ error: "Local inválido." }, 400);
      if (!podeLocal(c, localId)) return json({ error: "Você não pode contar neste local." }, 403);
      const permitidos = localId === LOJA_FABRICA ? STATUS_FABRICA : STATUS_LOJA;
      if (!permitidos.includes(status)) return json({ error: `Em ${rotuloLocal(config, localId)} só se conta: ${permitidos.map((s) => STATUS_NOME[s]).join(", ")}.` }, 400);
      const { data: ja } = await admin.from("inventario_vias_contagens").select("*").eq("rodada_id", r.id).eq("local_id", localId).eq("status", status).eq("estado", "andamento").limit(1);
      if (ja && ja.length) return json({ ok: true, contagem: ja[0], retomada: true });
      const { data, error } = await admin.from("inventario_vias_contagens").insert({ id: uid("cvia"), rodada_id: r.id, local_id: localId, status, iniciada_por: user.nome }).select("*").single(); if (error) throw error;
      return json({ ok: true, contagem: data });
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
      if (k.ct.estado !== "andamento") return json({ error: "Esta contagem já foi encerrada." }, 400);
      const entradas = (Array.isArray(body.leituras) ? body.leituras : []).slice(0, 50);
      const resultados: any[] = [];
      for (const l of entradas) resultados.push(await lerUma(c, k.ct, l));
      return json({ ok: true, resultados });
    }
    if (op === "desfazer") {
      const k = await checarContagem(body.id); if (k.erro) return k.erro;
      if (k.ct.estado !== "andamento") return json({ error: "Contagem já encerrada." }, 400);
      const { error } = await admin.from("inventario_vias_leituras").update({ desfeita: true }).eq("contagem_id", k.ct.id).eq("seq", Number(body.seq)).eq("aplicada", false); if (error) throw error;
      return json({ ok: true });
    }
    if (op === "cancelar") {
      const k = await checarContagem(body.id); if (k.erro) return k.erro;
      if (k.ct.estado !== "andamento") return json({ error: "Só se cancela contagem em andamento." }, 400);
      await admin.from("inventario_vias_contagens").update({ estado: "cancelada" }).eq("id", k.ct.id);
      return json({ ok: true });
    }
    if (op === "sincronizar") {
      const k = await checarContagem(body.id); if (k.erro) return k.erro;
      const ct = k.ct; if (ct.estado !== "andamento") return json({ error: "Esta contagem já foi sincronizada ou cancelada." }, 400);
      const { data: ls } = await admin.from("inventario_vias_leituras").select("*").eq("contagem_id", ct.id).eq("situacao", "ok").eq("desfeita", false).eq("aplicada", false).order("seq", { ascending: true }).limit(5000);
      const r = { lidas: (ls || []).length, mudaramStatus: 0, jaEstavam: 0, ignoradas: [] as any[], espelhos: 0 };
      const espelhar: string[] = [];
      for (const l of ls || []) {
        if (String(l.via_id).startsWith("op_")) {
          const { data: orow } = await admin.from("ordens_producao").select("id,payload").eq("id", l.via_id).maybeSingle();
          if (!orow) { r.ignoradas.push({ codigo: l.codigo_via, motivo: "ordem de produção não encontrada" }); continue; }
          const po = orow.payload || {};
          if (["distribuido", "recusado", "aguardando_lojas", "aguardando_diretoria"].includes(String(po.status))) { r.ignoradas.push({ codigo: l.codigo_via, motivo: `mudou para ${STATUS_OP_NOME[po.status] || po.status} depois do bip` }); continue; }
          const alvoOp = INV_PARA_OP[ct.status];
          let mudouOp = false;
          if (alvoOp && po.status !== alvoOp) {
            // a troca passa pela própria Produção (mesmas obrigações: peso e estoque)
            try {
              const resp = await fetch(SUPABASE_URL + "/functions/v1/producao-api", { method: "POST", headers: { "Content-Type": "application/json", apikey: Deno.env.get("SUPABASE_ANON_KEY") || "", Authorization: "Bearer " + (Deno.env.get("SUPABASE_ANON_KEY") || "") }, body: JSON.stringify({ op: "status", params: { id: orow.id, status: alvoOp, obs: "" }, senha }) });
              const out = await resp.json().catch(() => ({}));
              if (!resp.ok || out.error) { r.ignoradas.push({ codigo: l.codigo_via, motivo: "Produção recusou a troca para " + STATUS_OP_NOME[alvoOp] + ": " + String(out.error || resp.status) }); continue; }
              mudouOp = !out.nada;
            } catch (e) { r.ignoradas.push({ codigo: l.codigo_via, motivo: "erro ao trocar o status da ordem: " + String((e as any)?.message || e) }); continue; }
          }
          const { data: orow2 } = await admin.from("ordens_producao").select("id,payload").eq("id", orow.id).maybeSingle();
          const po2 = (orow2 && orow2.payload) || po;
          po2.localFisico = { lojaId: ct.local_id, em: Date.now(), por: user.nome, rodadaId: ct.rodada_id };
          po2.historico = Array.isArray(po2.historico) ? po2.historico : [];
          po2.historico.push({ em: Date.now(), por: user.nome, acao: `Inventário de vias: ordem ${mudouOp ? "reposicionada para " + STATUS_OP_NOME[alvoOp] : "conferida"} em ${rotuloLocal(config, ct.local_id)}` });
          const { error: eo } = await admin.from("ordens_producao").update({ payload: po2, updated_at: new Date().toISOString() }).eq("id", orow.id);
          if (eo) { r.ignoradas.push({ codigo: l.codigo_via, motivo: "erro ao gravar: " + eo.message }); continue; }
          await admin.from("inventario_vias_leituras").update({ aplicada: true }).eq("seq", l.seq);
          if (mudouOp) r.mudaramStatus++; else r.jaEstavam++;
          continue;
        }
        const { data: row } = await admin.from("ordens_servico").select("id,payload").eq("id", l.via_id).maybeSingle();
        if (!row) { r.ignoradas.push({ codigo: l.codigo_via, motivo: "via não encontrada" }); continue; }
        const pl = row.payload || {}; const st = String(pl.status || "");
        if (["entregue", "cancelado", "abandonada", "rascunho"].includes(st)) { r.ignoradas.push({ codigo: l.codigo_via, motivo: `mudou para ${STATUS_NOME[st] || st} depois do bip` }); continue; }
        if (st === "pendencia") { r.ignoradas.push({ codigo: l.codigo_via, motivo: "entrou em PENDÊNCIA depois do bip" }); continue; }
        const falta = pesosFaltando(pl, ct.status).filter((f) => !(l.pesos && num(l.pesos[f.chave]) > 0));
        if (falta.length) { r.ignoradas.push({ codigo: l.codigo_via, motivo: "falta peso: " + falta.map((f) => f.nome).join(", ") }); continue; }
        // guarda o "antes" REAL de agora (a via pode ter mudado desde o bip) — é o backup da sincronização
        const antesReal = snapshotAntes(pl);
        const mudou = aplicarNaVia(pl, ct, l, user.nome, config);
        const { error } = await admin.from("ordens_servico").update({ payload: pl, updated_at: new Date().toISOString() }).eq("id", row.id);
        if (error) { r.ignoradas.push({ codigo: l.codigo_via, motivo: "erro ao gravar: " + error.message }); continue; }
        await admin.from("inventario_vias_leituras").update({ aplicada: true, antes: antesReal }).eq("seq", l.seq);
        if (mudou) r.mudaramStatus++; else r.jaEstavam++;
        if (pl.origem === "reforma" && pl.reformaId) espelhar.push(row.id);
      }
      await admin.from("inventario_vias_contagens").update({ estado: "sincronizada", sincronizada_por: user.nome, sincronizada_em: new Date().toISOString(), resumo: r }).eq("id", ct.id);
      // vias que vieram do Serviço On Line: completa a linha do tempo do orçamento on line (melhor esforço)
      for (const viaId of espelhar) {
        try { await fetch(SUPABASE_URL + "/functions/v1/reforma-vinculo", { method: "POST", headers: { "Content-Type": "application/json", apikey: Deno.env.get("SUPABASE_ANON_KEY") || "", Authorization: "Bearer " + (Deno.env.get("SUPABASE_ANON_KEY") || "") }, body: JSON.stringify({ op: "sincronizarVia", params: { viaId }, senha }) }); r.espelhos++; } catch (_) { /* segue */ }
      }
      return json({ ok: true, resumo: r });
    }
    return json({ error: "op desconhecida: " + op }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as any)?.message || e) }, 500);
  }
});
