// producao-oficina v1 (01/12, R-144) — a ORDEM DE PRODUÇÃO vista pela Oficina como uma via (tipo REPOSIÇÃO LOJAS).
// A tela da Oficina (insumos.html) chama esta função quando a via é uma ordem de produção (id op_… ou código OP-001):
//   vias (lista/busca), via (por id ou código), atualizar (status / peso de saída / observação — passa pela producao-api, que acerta o peso no saldo de insumo),
//   baixa (material usado: CONSUMO na Oficina da loja que recebe as peças, igual à baixa de uma via).
// Sessão (sess_…) validada contra gestao_config; permissão = a do módulo Oficina (insumos: vias / baixaVia), como no insumos-api.
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
const texto = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const num = (v: unknown) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : NaN; };
const r4 = (n: number) => Math.round(n * 10000) / 10000;
const pesoNum = (v: unknown) => { const n = num(v); return Number.isFinite(n) && n > 0 ? r4(n) : 0; };

/** Mesmo critério do insumos-api: o que foi salvo no acesso vale; sem nada salvo, padrão por nível. */
function permissoes(user: any) {
  const nivel = user.nivel || "vendedora";
  const m = user.permissoes && user.permissoes.insumos;
  const ativo = m && typeof m.ativo === "boolean" ? m.ativo : true;
  const padrao = (a: string) => nivel === "oficina" ? (a === "vias" || a === "baixaVia") : (nivel === "diretoria" || nivel === "gerente" || nivel === "vendedora");
  const aba = (a: string) => ativo && (m && m.abas && typeof m.abas[a] === "boolean" ? m.abas[a] : padrao(a));
  return { ativo, vias: aba("vias"), baixaVia: aba("baixaVia") };
}

const OP_PARA_VIA: Record<string, string> = { aprovado: "aguardando", enviado_fabrica: "enviado_fabrica", em_producao: "em_producao", pendencia: "pendencia", liberado_fabrica: "oficina_pronto", distribuido: "pronto" };
const VIA_PARA_OP: Record<string, string[]> = { aguardando: ["aprovado"], enviado_fabrica: ["enviado_fabrica"], em_producao: ["em_producao"], pendencia: ["pendencia"], oficina_pronto: ["liberado_fabrica"], pronto: ["distribuido"], entregue: ["distribuido"] };
const METAL_DO_INSUMO: Record<string, string> = { ins_ouro750: "ouro", ins_prata925: "prata" };
const METAL_PADRAO: Record<string, string> = { ouro: "ins_ouro750", prata: "ins_prata925" };
const urlsDe = (arr: any) => (Array.isArray(arr) ? arr : []).filter((a: any) => a && a.url && /^image\//.test(a.tipo || "")).map((a: any) => a.url).slice(0, 8);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  try {
    const { data: cfgRow } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
    const config = (cfgRow && cfgRow.payload) || {};
    const user = (config.users || []).find((u: any) => sessaoValida(u, b.senha));
    if (!user) return json({ error: "não autorizado" }, 401);
    const perm = permissoes(user);
    if (!perm.ativo) return json({ error: "Seu acesso não tem o módulo Oficina." }, 403);
    const funcs: any[] = config.funcionarios || [];
    const f = funcs.find((x) => x.id === (user.funcionarioId || user.id));
    const quem = { id: user.funcionarioId || user.id, nome: (f && (String(f.apelido || "").trim() || f.nome)) || user.nome || "" };
    const lojas = (config.lojas || []).map((l: any) => ({ id: l.id, nome: l.nome, abreviacao: l.abreviacao, interna: !!l.interna }));
    const lojaValida = (id: string) => lojas.some((l: any) => l.id === id && !l.interna);
    const op = String(b.op || "");
    const p = b.params || {};
    const precisa = (aba: "vias" | "baixaVia") => { if (!perm[aba]) throw Object.assign(new Error("Seu acesso não permite esta ação em Oficina."), { status: 403 }); };

    const resumoOP = (r: any) => {
      const o = r.payload || {};
      const itensRaw = Array.isArray(o.itens) ? o.itens : [];
      const porLoja: Record<string, number> = {};
      for (const i of itensRaw) for (const [lj, q] of Object.entries(i.qtdPorLoja || {})) porLoja[lj] = (porLoja[lj] || 0) + Number(q);
      const lojasTxt = Object.entries(porLoja).map(([lj, q]) => `${(lojas.find((l: any) => l.id === lj) || { abreviacao: lj }).abreviacao || lj} ${q}`).join(" · ");
      const itens = itensRaw.map((i: any, idx: number) => ({ id: String(i.id || ""), idx, descricao: String(i.descricao || ""), qtd: Object.values(i.qtdPorLoja || {}).reduce((t: number, q: any) => t + Number(q || 0), 0),
        metal: "", obs: String(i.obs || ""), pesoEntrada: null, pesoSaida: pesoNum(i.pesoSaida) || null, pesoMetal: METAL_DO_INSUMO[String(i.insumoId || "")] || "", fotos: urlsDe(i.fotos) }));
      const obs = Array.isArray(o.observacoes) ? o.observacoes : [];
      const v: any = { id: r.id, codigoVia: o.codigo || "", via: o.codigo || "", numero: "", cliente: o.titulo || "REPOSIÇÃO LOJAS", telefone: "", lojaId: Object.keys(porLoja)[0] || "", serviceTypeId: "", serviceTypeName: "REPOSIÇÃO LOJAS",
        data: o.dataPrevista || "", status: OP_PARA_VIA[o.status] || o.status || "", descricao: [o.observacao || "", lojasTxt ? "LOJAS: " + lojasTxt : ""].filter(Boolean).join("\n"), infoInterna: "", localAtual: "fabrica",
        criadoEm: o.criadoEm || null, vendedora: o.criadoPor || "", encaixe: false, finalidade: "fabricacao", itens, fotos: urlsDe(o.anexos), ordemProducao: true,
        observacoes: obs.map((x: any) => ({ id: x.id, nome: x.nome, descricao: x.descricao, criadoEm: x.criadoEm, ciente: true, cienteNome: null, avisaLoja: false, origem: x.origem || "" })),
        historicoOficina: (Array.isArray(o.historico) ? o.historico : []).filter((h: any) => h.para).slice(-20).map((h: any) => ({ em: h.em, por: h.por, de: OP_PARA_VIA[h.de] || h.de, para: OP_PARA_VIA[h.para] || h.para })), historicoLocal: [] };
      v.busca = [v.codigoVia, v.cliente, v.serviceTypeName, v.data, v.status, v.descricao, v.vendedora, lojasTxt, ...itens.map((i: any) => i.descricao + " " + i.obs), ...v.observacoes.map((x: any) => x.descricao + " " + x.nome)].join(" ");
      return v;
    };
    const chamarProducao = async (op2: string, params: any) => {
      const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const r = await fetch(Deno.env.get("SUPABASE_URL")! + "/functions/v1/producao-api", { method: "POST", headers: { "Content-Type": "application/json", apikey: key, Authorization: "Bearer " + key }, body: JSON.stringify({ op: op2, params, senha: b.senha }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || j.error) throw Object.assign(new Error((j && j.error) || "Falha na ordem de produção."), { status: r.status || 500 });
      return j;
    };
    const carregarOP = async (idOuCodigo: { id?: string; codigo?: string }) => {
      if (idOuCodigo.id) { const { data } = await admin.from("ordens_producao").select("id,payload").eq("id", texto(idOuCodigo.id, 80)).maybeSingle(); return data; }
      const dig = String(idOuCodigo.codigo || "").replace(/\D/g, "");
      if (!dig) return null;
      const { data } = await admin.from("ordens_producao").select("id,payload").eq("payload->>codigo", "OP-" + dig.padStart(3, "0")).limit(1);
      return data && data[0];
    };

    if (op === "vias") {
      precisa("vias");
      const status = (Array.isArray(p.status) ? p.status : []).flatMap((x: string) => VIA_PARA_OP[x] || []);
      let q = admin.from("ordens_producao").select("id,payload").order("updated_at", { ascending: false }).limit(200);
      if (status.length) q = q.in("payload->>status", [...new Set(status)]);
      const { data, error } = await q;
      if (error) throw error;
      let lista = (data || []).map(resumoOP);
      if (p.lojaId) lista = lista.filter((v: any) => (data || []).some((r: any) => r.id === v.id && (r.payload.itens || []).some((i: any) => Number((i.qtdPorLoja || {})[texto(p.lojaId, 60)]) > 0)));
      const busca = texto(p.busca, 60).toUpperCase();
      if (busca) lista = lista.filter((v: any) => String(v.busca || "").toUpperCase().includes(busca));
      return json({ ok: true, vias: lista });
    }

    if (op === "via") {
      precisa("vias");
      const row = await carregarOP({ id: p.id, codigo: p.codigo });
      if (!row) return json({ error: "Ordem de produção não encontrada." }, 404);
      return json({ ok: true, via: resumoOP(row) });
    }

    if (op === "atualizar") {
      precisa("vias");
      const id = texto(p.id, 80);
      const mudou: string[] = [];
      let peso: any = null;
      if (p.status !== undefined) {
        const novo = p.status === "oficina_pronto" ? "liberado_fabrica" : String(p.status);
        const r = await chamarProducao("status", { id, status: novo, obs: texto(p.observacao, 600) });
        if (!r.nada) mudou.push("status");
        peso = r.peso;
      }
      if (Array.isArray(p.pesos)) {
        const orow = await carregarOP({ id });
        if (!orow) return json({ error: "Ordem de produção não encontrada." }, 404);
        const itens = (orow.payload.itens || []).map((i: any) => ({ ...i }));
        let alterou = false;
        for (const x of p.pesos.slice(0, 60)) {
          const it = itens.find((y: any) => x && x.id && String(y.id || "") === String(x.id)) || (Number.isInteger(x && x.idx) ? itens[x.idx] : null);
          if (!it || x.saida === undefined) continue;
          const bruto = String(x.saida ?? "").trim();
          const novoPeso = bruto === "" ? 0 : num(bruto);
          if (!(novoPeso >= 0)) return json({ error: "Peso de saída inválido. Use só números, em gramas (ex.: 3,25)." }, 400);
          if (novoPeso > 0 && !it.insumoId) {
            const mt = /(^|[^A-ZÀ-Ú])PRATA([^A-ZÀ-Ú]|$)/.test(String(it.descricao || "").toUpperCase()) ? METAL_PADRAO.prata : /(^|[^A-ZÀ-Ú])OURO([^A-ZÀ-Ú]|$)/.test(String(it.descricao || "").toUpperCase()) ? METAL_PADRAO.ouro : "";
            if (!mt) return json({ error: "Este item não tem o metal definido. Peça à diretoria para escolher o metal (insumo) do item na ordem de produção." }, 400);
            it.insumoId = mt;
          }
          const gravar = novoPeso === 0 ? "" : r4(novoPeso);
          if (String(it.pesoSaida ?? "") !== String(gravar)) { it.pesoSaida = gravar; alterou = true; }
        }
        if (alterou) { const r = await chamarProducao("salvar", { id, dados: { itens } }); peso = r.peso; mudou.push("peso de saída"); }
      }
      if (texto(p.observacao, 1000) && p.status === undefined) { await chamarProducao("obs", { id, texto: texto(p.observacao, 800) }); mudou.push("observação"); }
      const nova = await carregarOP({ id });
      if (!nova) return json({ error: "Ordem de produção não encontrada." }, 404);
      return json({ ok: true, mudou, via: resumoOP(nova), peso, nada: mudou.length ? undefined : true });
    }

    if (op === "baixa") {
      precisa("baixaVia");
      const row = await carregarOP({ id: p.osId });
      if (!row) return json({ error: "Ordem de produção não encontrada." }, 404);
      const o = row.payload || {};
      const lojasOP = new Set<string>();
      for (const i of (o.itens || [])) for (const [lj, qq] of Object.entries(i.qtdPorLoja || {})) if (Number(qq) > 0) lojasOP.add(lj);
      const pedida = texto(p.lojaId, 60);
      const lojaId = lojasOP.has(pedida) ? pedida : [...lojasOP][0] || "";
      if (!lojaValida(lojaId)) return json({ error: "A ordem de produção não tem lojas com quantidade." }, 400);
      const itens = Array.isArray(p.itens) ? p.itens.slice(0, 30) : [];
      if (!itens.length) return json({ error: "Informe ao menos um insumo." }, 400);
      const rows: any[] = [];
      const faltas: string[] = [];
      for (const it of itens) {
        const { data: ins } = await admin.from("insumos").select("id,payload").eq("id", texto(it.insumoId, 60)).maybeSingle();
        if (!ins) return json({ error: "Insumo não encontrado." }, 400);
        const q = r4(num(it.quantidade));
        if (!(q > 0)) return json({ error: `Quantidade inválida para ${ins.payload.nome}.` }, 400);
        // saldo e custo médio na Oficina dessa loja (mesma conta do insumos-api)
        let saldo = 0, qc = 0, vc = 0;
        for (let de = 0; de < 200000; de += 1000) {
          const { data: movs, error } = await admin.from("insumos_movimentos").select("local,tipo,quantidade,valor_unit").eq("insumo_id", ins.id).eq("loja_id", lojaId).order("id", { ascending: true }).range(de, de + 999);
          if (error) throw error;
          for (const m of movs || []) {
            if (m.local === "oficina") saldo = r4(saldo + Number(m.quantidade));
            if (m.tipo === "COMPRA" && m.valor_unit != null && Number(m.quantidade) > 0) { qc += Number(m.quantidade); vc += Number(m.quantidade) * Number(m.valor_unit); }
          }
          if (!movs || movs.length < 1000) break;
        }
        const custoMedio = qc > 0 ? r4(vc / qc) : null;
        if (saldo < q) faltas.push(`${ins.payload.nome}: saldo na Oficina ${saldo} ${ins.payload.unidade || ""}`);
        rows.push({ insumo_id: ins.id, loja_id: lojaId, local: "oficina", tipo: "CONSUMO", quantidade: -q, valor_unit: custoMedio, os_id: row.id, codigo_via: o.codigo || "", finalidade: "fabricacao",
          payload: { por: quem, obs: texto(it.obs, 300), tipoOrdem: "REPOSIÇÃO LOJAS", ordemProducao: true } });
      }
      if (faltas.length && p.forcar !== true) return json({ error: "Saldo insuficiente na Oficina da loja.", faltas }, 409);
      const { data, error } = await admin.from("insumos_movimentos").insert(rows).select("id");
      if (error) throw error;
      return json({ ok: true, ids: (data || []).map((x: any) => x.id) });
    }

    return json({ error: "operação desconhecida" }, 400);
  } catch (e: any) {
    console.error(e);
    return json({ error: String((e && (e.message || e.error_description)) || JSON.stringify(e)), dados: undefined }, (e && e.status) || 500);
  }
});
