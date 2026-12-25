// pendencias-api v4 (16/12/2026, Felipe — REGRAS.md R-171/R-172/R-185/R-197/R-362). Pendências obrigatórias de quem lançou a via. v4: op notaNumero.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.119.0";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const KEY = "pendencias_correcao_r171", KEY_URG = "pendencias_urgencias";
const TABELAS = ["ordens_servico", "vendas_pdv"];

function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
const hojeBR = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
async function kv(key: string) { const { data } = await admin.from("painel_ordens_kv").select("value").eq("key", key).maybeSingle(); return data ? data.value : null; }
async function kvSet(key: string, value: unknown) { const { error } = await admin.from("painel_ordens_kv").upsert({ key, value, updated_at: new Date().toISOString() }); if (error) throw error; }
async function payloads(tabela: string, ids: string[]) {
  if (!ids.length) return {} as Record<string, any>;
  const { data, error } = await admin.from(tabela).select("id,payload").in("id", ids);
  if (error) throw error;
  const m: Record<string, any> = {}; (data || []).forEach((r: any) => { m[r.id] = r.payload; }); return m;
}
function obOficinaAberta(p: any) {
  const ob = (p.observacoes || []).filter((x: any) => x && x.origem === "oficina").sort((a: any, b: any) => (b.criadoEm || 0) - (a.criadoEm || 0))[0];
  if (!ob) return null;
  return ob.ciente === true ? null : ob;   // 07/12 (R-185): só o Ciente destrava (recado ao cliente não)
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  try {
    const { data: cf } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
    const config: any = (cf && cf.payload) || {};
    const user = (config.users || []).find((u: any) => sessaoValida(u, String(b?.senha || "")));
    if (!user) return json({ error: "não autorizado" }, 401);
    const nivel = String(user.nivel || ""), fid = String(user.funcionarioId || ""), uid = String(user.id);
    const nome = String(user.apelido || user.nome || "").toUpperCase();
    const minha = (vid: string) => !!vid && (vid === fid || vid === uid);
    const gestao = nivel === "diretoria" || nivel === "gerente";
    const op = String(b.op || "");

    /* 22/12 (R-389): cada pendência (via) só pode ser pulada UMA vez — a 2ª tentativa com a mesma via ainda aberta é negada até corrigir.
       Só contam as liberações novas (as antigas não têm `chaves`). Tentativas negadas ficam no log (negada:true) e não gastam a cota do dia. */
    const chaveDe = (s: any) => ((String(s || "").match(/^[A-Za-z0-9]+/) || [""])[0]).toUpperCase();
    const urgHoje = async () => {
      const log: any[] = (await kv(KEY_URG)) || [];
      const meus = log.filter((x) => x && x.userId === uid && !x.negada);
      const hoje = meus.filter((x) => x.dia === hojeBR());
      const puladas = Array.from(new Set(meus.flatMap((x) => (Array.isArray(x.chaves) ? x.chaves : []))));
      return { log, hoje, usadas: hoje.length, restantes: Math.max(0, 2 - hoje.length), ativa: hoje.some((x) => !x.consumidaEm), puladas };
    };

    if (op === "minhas") {
      if (nivel === "diretoria" || nivel === "oficina") return json({ ok: true, vias: [], pendOficina: [], pendEncaixe: [], pendNota: [], urg: { usadas: 0, restantes: 2, ativa: false } });
      const reg: any = (await kv(KEY)) || { vias: [] };
      const minhas = (reg.vias || []).filter((e: any) => minha(e.vendedoraId));
      const vias: any[] = [];
      for (const t of TABELAS) {
        const lista = minhas.filter((e: any) => (e.tabela || "ordens_servico") === t);
        const m = await payloads(t, lista.map((e: any) => e.id));
        lista.forEach((e: any) => vias.push({ e, p: m[e.id] || null }));
      }
      const pendOficina: any[] = [];
      if (fid) {
        const { data, error } = await admin.from("ordens_servico").select("id,payload").eq("payload->>status", "pendencia").eq("payload->>vendedoraId", fid).limit(200);
        if (error) throw error;
        (data || []).forEach((r: any) => { if (obOficinaAberta(r.payload)) pendOficina.push({ id: r.id, p: r.payload }); });
      }
      /* 07/12 (R-185): encaixe pedido e SEM resposta da Fábrica depois da abertura do caixa seguinte trava a vendedora responsável pela via */
      const pendEncaixe: any[] = [];
      if (fid) {
        const { data, error } = await admin.from("ordens_servico").select("id,payload").eq("payload->autorizacao->>status", "pendente").eq("payload->>vendedoraId", fid).limit(200);
        if (error) throw error;
        const sols: any[] = (await kv("autorizacoes")) || [];
        const hoje = hojeBR();
        (data || []).forEach((r: any) => {
          const p = r.payload || {};
          if (["cancelado", "abandonada", "rascunho", "entregue"].includes(String(p.status))) return;
          const sol = sols.find((x: any) => x && x.id === p.autorizacao?.solicitacaoId);
          if (!sol || sol.status !== "pendente") return;   // já respondida (a via se acerta sozinha) ou cancelada
          const ms = Number(sol.criadoEm || p.autorizacao?.em || 0);
          if (!ms) return;
          const dia = new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
          if (dia < hoje) pendEncaixe.push({ id: r.id, p, desde: ms });
        });
      }
      /* 08/12 (R-197): nota fiscal "Sim" com pagamento e SEM número, de dia anterior, trava a vendedora da via (pedido ou venda) */
      const pendNota: any[] = [];
      if (fid) {
        const hojeN = hojeBR(), RJ_CORTE = 1796170904003;
        const jaNaLista = new Set((reg.vias || []).map((e: any) => e.id));
        for (const t of TABELAS) {
          const { data, error } = await admin.from(t).select("id,payload").eq("payload->>emissaoNota", "sim").eq("payload->>vendedoraId", fid).limit(300);
          if (error) throw error;
          (data || []).forEach((r: any) => {
            const p = r.payload || {};
            if (jaNaLista.has(r.id) || String(p.numeroNota || "").trim()) return;
            if (["cancelada", "cancelado", "abandonada", "rascunho"].includes(String(p.status))) return;
            if (p.tipo === "recargaCredito" || p.tipo === "recebimentoFiado") return;
            if (p.lojaId === "loja_rj" && !(Number(p.criadoEm) > RJ_CORTE)) return;
            if (!(p.pagamentos || []).some((x: any) => Number(x && x.valor) > 0)) return;
            if (!(String(p.data || "").slice(0, 10) < hojeN)) return;   // dia da venda: dá tempo de emitir a nota
            pendNota.push({ id: r.id, tabela: t, p });
          });
        }
      }
      const u = await urgHoje();
      return json({ ok: true, vias, pendOficina, pendEncaixe, pendNota, urg: { usadas: u.usadas, restantes: u.restantes, ativa: u.ativa, puladas: u.puladas } });
    }

    if (op === "urgencia") {
      const u = await urgHoje();
      if (u.ativa) return json({ ok: true, restantes: u.restantes, jaAtiva: true });
      const chaves = (Array.isArray(b.vias) ? b.vias.slice(0, 60) : []).map(chaveDe).filter(Boolean);
      const repetidas = chaves.filter((c) => u.puladas.includes(c));
      if (repetidas.length) {
        u.log.push({ userId: uid, nome, dia: hojeBR(), em: Date.now(), negada: true, chaves: repetidas, pendentes: Number(b.pendentes) || 0, vias: Array.isArray(b.vias) ? b.vias.slice(0, 60) : [] });
        await kvSet(KEY_URG, u.log.slice(-500));
        return json({ ok: false, bloqueada: true, repetidas, error: "A pendência " + repetidas.join(", ") + " já foi pulada uma vez. Corrija para voltar a lançar." });
      }
      if (u.restantes <= 0) return json({ ok: false, error: "Você já usou as 2 liberações de urgência de hoje." });
      u.log.push({ userId: uid, nome, dia: hojeBR(), em: Date.now(), pendentes: Number(b.pendentes) || 0, vias: Array.isArray(b.vias) ? b.vias.slice(0, 60) : [], chaves });
      await kvSet(KEY_URG, u.log.slice(-500));
      return json({ ok: true, restantes: u.restantes - 1 });
    }
    if (op === "consumir") {
      const u = await urgHoje();
      const x = u.hoje.find((y) => !y.consumidaEm && !y.negada);
      if (!x) return json({ ok: false });
      x.consumidaEm = Date.now(); x.onde = String(b.onde || "").slice(0, 40);
      await kvSet(KEY_URG, u.log);
      return json({ ok: true });
    }

    if (op === "ciente" || op === "recado") {
      const { data: row } = await admin.from("ordens_servico").select("id,payload").eq("id", String(b.id || "")).maybeSingle();
      if (!row) return json({ ok: false, error: "via não encontrada" });
      const p: any = row.payload;
      if (!minha(p.vendedoraId) && !gestao) return json({ ok: false, error: "via de outra pessoa" }, 403);
      const ob = (p.observacoes || []).find((x: any) => x && x.id === b.obId);
      if (!ob) return json({ ok: false, error: "observação não encontrada" });
      if (op === "ciente") { if (!ob.ciente) { ob.ciente = true; ob.cienteNome = nome; ob.cienteEm = Date.now(); } }
      else { if (b.recado) ob.recado = b.recado; }
      const { error } = await admin.from("ordens_servico").upsert({ id: row.id, payload: p, updated_at: new Date().toISOString() });
      if (error) throw error;
      return json({ ok: true });
    }

    if (op === "notaNumero") {   // R-362: popup da pendência grava só o nº da nota
      const t = TABELAS.includes(b.tabela) ? b.tabela : "ordens_servico";
      const numero = String(b.numero || "").replace(/\D/g, "").slice(0, 20);
      if (!numero) return json({ ok: false, error: "Informe só números." });
      const { data: row } = await admin.from(t).select("id,payload").eq("id", String(b.id || "")).maybeSingle();
      if (!row) return json({ ok: false, error: "via não encontrada" });
      const p: any = row.payload;
      if (!minha(p.vendedoraId) && !gestao) return json({ ok: false, error: "via de outra pessoa" }, 403);
      if (p.emissaoNota !== "sim") return json({ ok: false, error: "A via não está marcada com nota fiscal." });
      p.numeroNota = numero;
      p.historico = Array.isArray(p.historico) ? p.historico : [];
      p.historico.push({ em: new Date().toISOString(), por: nome, acao: "Nº da nota informado: " + numero + " (pendência)" });
      const { error } = await admin.from(t).upsert({ id: row.id, payload: p, updated_at: new Date().toISOString() });
      if (error) throw error;
      return json({ ok: true });
    }

    if (op === "explicar") {
      const t = TABELAS.includes(b.tabela) ? b.tabela : "ordens_servico";
      const texto = String(b.texto || "").trim();
      if (texto.length < 20) return json({ ok: false, error: "explicação curta" });
      const { data: row } = await admin.from(t).select("id,payload").eq("id", String(b.id || "")).maybeSingle();
      if (!row) return json({ ok: false, error: "via não encontrada" });
      const p: any = row.payload;
      const reg: any = (await kv(KEY)) || { vias: [] };
      const e = (reg.vias || []).find((x: any) => x.id === row.id);
      if (!e || (!minha(e.vendedoraId) && !gestao)) return json({ ok: false, error: "via de outra pessoa" }, 403);
      p.correcaoR171 = { justificativa: texto.slice(0, 2000), em: Date.now(), por: nome, porId: uid,
        acoes: Array.isArray(b.acoes) ? b.acoes.slice(0, 20) : [], alertas: Array.isArray(b.alertas) ? b.alertas.slice(0, 20) : [],
        antes: { itens: e.itens || [], valorTotal: e.valorTotal || 0, status: e.status, entregue: !!e.entregue, tipo: e.tipo } };
      const { error } = await admin.from(t).upsert({ id: row.id, payload: p, updated_at: new Date().toISOString() });
      if (error) throw error;
      return json({ ok: true });
    }

    if (op === "diretoria") {
      if (nivel !== "diretoria") return json({ error: "só a diretoria" }, 403);
      const reg: any = (await kv(KEY)) || { vias: [] };
      const vias: any[] = [];
      for (const t of TABELAS) {
        const lista = (reg.vias || []).filter((e: any) => (e.tabela || "ordens_servico") === t);
        const m = await payloads(t, lista.map((e: any) => e.id));
        lista.forEach((e: any) => vias.push({ e, p: m[e.id] || null }));
      }
      const log: any[] = (await kv(KEY_URG)) || [];
      return json({ ok: true, vias, urgencias: log.slice(-200) });
    }
    return json({ error: "operação desconhecida" }, 400);
  } catch (e) {
    console.error("pendencias-api", e);
    return json({ ok: false, error: "Não consegui agora." }, 500);
  }
});
