// producao-api v1 (01/12) — ORDEM DE PRODUÇÃO (fábrica): reposição de joias para as lojas. Não tem valor e não entra em caixa, gráficos, descontos nem rankings.
// Tabela ordens_producao (id, payload). Código OP-001… (sequência). Itens = só descrição (+ fotos/arquivos) e quantidade por loja; peso de saída por item.
// O peso de saída BAIXA o insumo (metal) em poder da Oficina de cada loja (peso do item ÷ peças × peças da loja): lançamento PECA_SAIDA (os_id = id da OP), igual ao peso das vias.
// Status: aprovado → enviado_fabrica → em_producao ⇄ pendencia → liberado_fabrica → distribuido. Distribuído exige a conferência de cada loja.
// Sessão (sess_…) validada contra gestao_config, igual ao insumos-api. Quem vê: diretoria, gerente, oficina (ou módulo "producao" ligado no acesso).
// 08/12 (R-193): item = PRODUTO do cadastro (os "8": 8 TIPO Ffator METAL + complemento). Não existe → é criado na hora. Peso de saída ÷ peças vira o peso do cadastro.
//   Conferência da loja dá ENTRADA SOZINHA no estoque (REPOSICAO_ENTRADA). A Fábrica (nível oficina) também cria a ordem (nasce APROVADA).
// 08/12 (R-194): 1 item por ordem; vagas por dia (padrão 1); cliente interessado (tarefa p/ a vendedora ao distribuir); a VENDEDORA solicita e a gerente de cada loja pedida libera
//   (a loja que pede não precisa; loja recusada sai do pedido, sem mexer em estoque); ordem da FÁBRICA ou com data cheia só nasce com a liberação da DIRETORIA. Tarefas na Agenda.
// Ops: init, listar, produtoLista, agendaMes, obter, buscar, produtoBuscar, clientesBuscar, proximaData, salvarConfig, aprovarLoja, aprovarDiretoria, salvar, status, conferir, obs, excluir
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
const uid = (p: string) => p + "_" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);

const STATUS = ["aguardando_lojas", "aguardando_diretoria", "aprovado", "enviado_fabrica", "em_producao", "pendencia", "liberado_fabrica", "distribuido", "recusado"];
/** Status que ocupam a vaga do dia na agenda de produção. */
const STATUS_OCUPA = ["aguardando_lojas", "aguardando_diretoria", "aprovado", "enviado_fabrica", "em_producao", "pendencia"];
const STATUS_ESPERA = ["aguardando_lojas", "aguardando_diretoria", "recusado"];
const STATUS_ROTULO: Record<string, string> = { aguardando_lojas: "Aguardando lojas", aguardando_diretoria: "Aguardando diretoria", recusado: "Recusada", aprovado: "Aprovado", enviado_fabrica: "Enviado para fábrica", em_producao: "Em produção", pendencia: "Pendência", liberado_fabrica: "Liberado fábrica", distribuido: "Distribuído" };
/** Do envio para a fábrica em diante o peso de saída já saiu do estoque de insumo. */
const STATUS_COM_PESO = ["enviado_fabrica", "em_producao", "pendencia", "liberado_fabrica", "distribuido"];
/** A Oficina só mexe nestes (ela não cria nem aprova). */
const STATUS_OFICINA = ["em_producao", "pendencia", "liberado_fabrica"];
const TIPO_ORDEM = "REPOSIÇÃO LOJAS";
/** R-193: joias de reposição ("8 …"): metal → texto do nome, insumo que baixa o peso. */
const METAL_JOIA: Record<string, { rotulo: string; insumo: string }> = { ouro: { rotulo: "OURO 18K", insumo: "ins_ouro750" }, prata: { rotulo: "PRATA 925", insumo: "ins_prata925" } };
const fatorTxt = (n: number) => (Math.round(n * 10) / 10).toFixed(1).replace(".", ",");
const nomeJoia8 = (tipo: string, metal: string, fator: number, compl: string) => `8 ${tipo} F${fatorTxt(fator)} ${METAL_JOIA[metal].rotulo}${compl ? " " + compl : ""}`.toUpperCase();

function permissoes(user: any) {
  const nivel = user.nivel || "vendedora";
  const padrao = nivel === "diretoria" || nivel === "gerente" || nivel === "oficina" || nivel === "vendedora";
  const m = user.permissoes && user.permissoes.producao;
  const ativo = m && typeof m.ativo === "boolean" ? m.ativo : padrao;
  const gestao = ativo && (nivel === "diretoria" || nivel === "gerente");
  return { ativo, solicitar: ativo && nivel === "vendedora", criar: gestao || (ativo && nivel === "oficina"), editar: gestao, excluir: ativo && nivel === "diretoria", oficina: ativo && nivel === "oficina", conferirTodas: ativo && nivel === "diretoria" };
}

const resumo = (row: any) => {
  const o = row.payload || {};
  const itens = Array.isArray(o.itens) ? o.itens : [];
  const totalPecas = itens.reduce((t: number, i: any) => t + Object.values(i.qtdPorLoja || {}).reduce((a: number, q: any) => a + (Number(q) || 0), 0), 0);
  const pesoSaida = r4(itens.reduce((t: number, i: any) => t + (Number(i.pesoSaida) || 0), 0));
  return { ...o, id: row.id, totalPecas, pesoSaidaTotal: pesoSaida, statusRotulo: STATUS_ROTULO[o.status] || o.status, atualizadoEm: row.updated_at };
};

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
    if (!perm.ativo) return json({ error: "Seu acesso não tem a Ordem de Produção." }, 403);
    const funcs: any[] = config.funcionarios || [];
    const f = funcs.find((x) => x.id === (user.funcionarioId || user.id));
    const quem = { id: user.funcionarioId || user.id, nome: (f && (String(f.apelido || "").trim() || f.nome)) || user.nome || "" };
    const lojas = (config.lojas || []).filter((l: any) => !l.interna).map((l: any) => ({ id: l.id, nome: l.nome, abreviacao: l.abreviacao, cor: l.cor }));
    const lojaOk = (id: string) => lojas.some((l: any) => l.id === id);
    const minhasLojas: string[] = perm.conferirTodas || user.nivel === "diretoria" ? lojas.map((l: any) => l.id) : (Array.isArray(user.lojas) ? user.lojas : []);
    const op = String(b.op || "");
    const p = b.params || {};
    const nega = (msg: string, st = 403) => Object.assign(new Error(msg), { status: st });

    /** Acerta o saldo de insumo (PECA_SAIDA na Oficina da loja de origem) pelo peso de saída gravado na OP. Só lança a diferença. */
    const reconciliarPeso = async (row: any) => {
      const o = row.payload || {};
      const quer: Record<string, number> = {};
      /* 01/12 (Felipe): o metal sai conforme o item; o peso de saída do item é dividido pela quantidade de peças e cada loja
         baixa de seu próprio estoque (Oficina da loja) a parte das peças que recebeu. A última loja leva a sobra do arredondamento. */
      if (STATUS_COM_PESO.includes(o.status)) {
        for (const it of (o.itens || [])) {
          const ins = String(it.insumoId || ""); const g = r4(Number(it.pesoSaida) || 0);
          if (!ins || !(g > 0)) continue;
          const partes = Object.entries(it.qtdPorLoja || {}).map(([lj, q]) => [lj, Number(q) || 0] as [string, number]).filter(([lj, q]) => q > 0 && lojaOk(lj));
          const totalQ = partes.reduce((t, [, q]) => t + q, 0);
          if (!totalQ) continue;
          let resto = g;
          partes.forEach(([lj, q], n) => {
            const parte = n === partes.length - 1 ? resto : r4((g * q) / totalQ);
            resto = r4(resto - parte);
            const k = `${ins}|${lj}`; quer[k] = r4((quer[k] || 0) - parte);
          });
        }
      }
      const { data: ex } = await admin.from("insumos").select("id,payload").in("id", [...new Set(Object.keys(quer).map((k) => k.split("|")[0]))].concat(["-"]));
      const existe = new Set((ex || []).map((x: any) => x.id));
      const { data: movs, error } = await admin.from("insumos_movimentos").select("insumo_id,loja_id,quantidade").eq("os_id", row.id).eq("tipo", "PECA_SAIDA");
      if (error) throw error;
      const atual: Record<string, number> = {};
      for (const m of movs || []) { const k = `${m.insumo_id}|${m.loja_id}`; atual[k] = r4((atual[k] || 0) + Number(m.quantidade)); }
      const semInsumo: string[] = [];
      const rows: any[] = [];
      for (const k of new Set([...Object.keys(atual), ...Object.keys(quer)])) {
        const [ins, loja] = k.split("|");
        if (quer[k] !== undefined && !existe.has(ins)) { semInsumo.push(ins); continue; }
        const d = r4((quer[k] || 0) - (atual[k] || 0));
        if (Math.abs(d) < 0.00005) continue;
        rows.push({ insumo_id: ins, loja_id: loja, local: "oficina", tipo: "PECA_SAIDA", quantidade: d, os_id: row.id, codigo_via: o.codigo || "", finalidade: "fabricacao",
          payload: { por: quem, peso: true, ordemProducao: true, tipoOrdem: TIPO_ORDEM, status: o.status || "", obs: d < 0 ? "Peso de saída da ordem de produção" : "Acerto do peso de saída da ordem de produção" } });
      }
      if (rows.length) { const { error: e2 } = await admin.from("insumos_movimentos").insert(rows); if (e2) throw e2; }
      /* R-406 (29/12, Felipe): a Ordem de Produção segue a regra do pedido — QUEBRA padrão (perda definitiva) = peso de saída × quebra do pedido (%).
         Só metal, só depois do saldo inicial do controle de ouro, e só para ordem que ganhou o peso de saída depois dele. Acertada pela diferença. */
      const { data: cfgI } = await admin.from("insumos").select("payload").eq("id", "_config").maybeSingle();
      const cq = (cfgI && cfgI.payload) || {}; const pn = Number(cq.quebraPedidoPct); const pctP = Number.isFinite(pn) && pn >= 0 && pn <= 30 ? pn : 0;
      const desdeQ = String(cq.controleOuroDesde || "");
      const metal = new Set((ex || []).filter((x: any) => x.payload && x.payload.categoria === "metal").map((x: any) => x.id));
      const { data: movQ } = await admin.from("insumos_movimentos").select("insumo_id,loja_id,quantidade,payload").eq("os_id", row.id).eq("tipo", "QUEBRA");
      const jaQ: Record<string, { q: number; base: number }> = {};
      for (const m of movQ || []) { const a = (jaQ[`${m.insumo_id}|${m.loja_id}`] ||= { q: 0, base: 0 }); a.q = r4(a.q - Number(m.quantidade)); a.base = r4(a.base + Number((m.payload && m.payload.base) || 0)); }
      const { data: prim } = await admin.from("insumos_movimentos").select("created_at").eq("os_id", row.id).eq("tipo", "PECA_SAIDA").order("created_at", { ascending: true }).limit(1);
      const valeQ = !!desdeQ && (Object.keys(jaQ).length > 0 || !(prim && prim.length) || String(prim[0].created_at) >= desdeQ);
      const quebraRows: any[] = [];
      for (const k of new Set([...Object.keys(jaQ), ...Object.keys(quer)])) {
        const [ins, loja] = k.split("|");
        const base = valeQ && metal.has(ins) ? r4(-(quer[k] || 0)) : 0, q = r4(base * pctP / 100);
        const d = r4(q - ((jaQ[k] && jaQ[k].q) || 0)), dBase = r4(base - ((jaQ[k] && jaQ[k].base) || 0));
        if (Math.abs(d) < 0.00005 && Math.abs(dBase) < 0.00005) continue;
        quebraRows.push({ insumo_id: ins, loja_id: loja, local: "oficina", tipo: "QUEBRA", quantidade: -d, os_id: row.id, codigo_via: o.codigo || "", finalidade: "fabricacao",
          payload: { por: quem, peso: true, quebra: true, ordemProducao: true, base: dBase, pct: pctP, obs: d > 0 ? "Quebra padrão do pedido (perda definitiva) — ordem de produção" : "Acerto da quebra padrão — ordem de produção" } });
      }
      if (quebraRows.length) { const { error: e3 } = await admin.from("insumos_movimentos").insert(quebraRows); if (e3) throw e3; }
      return { lancados: rows.length + quebraRows.length, semInsumo };
    };
    const carregar = async (id: string) => {
      const { data } = await admin.from("ordens_producao").select("id,payload,updated_at").eq("id", id).maybeSingle();
      if (!data) throw nega("Ordem de produção não encontrada.", 404);
      return data;
    };
    const gravar = async (row: any) => {
      const { error } = await admin.from("ordens_producao").update({ payload: row.payload, updated_at: new Date().toISOString() }).eq("id", row.id);
      if (error) throw error;
    };
    const anexosLimpos = (arr: any, max: number) => (Array.isArray(arr) ? arr : []).slice(0, max).map((a: any) => ({
      id: texto(a && a.id, 40) || uid("a"), url: texto(a && a.url, 600), nome: texto(a && a.nome, 120), tipo: texto(a && a.tipo, 80), fileId: texto(a && a.fileId, 120) || null,
    })).filter((a: any) => /^https:\/\//.test(a.url));
    const qtdLimpa = (o: any) => {
      const out: Record<string, number> = {};
      for (const [lj, q] of Object.entries(o && typeof o === "object" ? o : {})) { const n = Math.floor(num(q)); if (lojaOk(lj) && n > 0 && n < 100000) out[lj] = n; }
      return out;
    };

    /* ---- R-193: produto do cadastro ---- */
    const proximoCodigoProduto = async () => {
      const { data } = await admin.from("produtos_estoque").select("c:payload->>codigoInterno").like("payload->>codigoInterno", "PRD%").order("payload->>codigoInterno", { ascending: false }).limit(1);
      const m = data && data[0] && /^PRD(\d+)$/.exec(String(data[0].c)); return "PRD" + String((m ? Number(m[1]) : 0) + 1).padStart(6, "0");
    };
    const pedidoProduto = (x: any) => {
      const tipo = texto(x && x.tipo, 30).toUpperCase(); const metal = String((x && x.metal) || "").toLowerCase();
      const fator = Math.round(num(x && x.fator) * 10) / 10; const compl = texto(x && x.complemento, 60).toUpperCase().replace(/\s+/g, " ");
      if (!tipo || !METAL_JOIA[metal]) throw nega("Escolha o tipo da joia e o metal (ouro ou prata).", 400);
      if (!(fator > 0 && fator < 1000)) throw nega("Informe o fator (ex.: 2,8).", 400);
      return { tipo, metal, fator, compl, nome: nomeJoia8(tipo, metal, fator, compl) };
    };
    const precoDe = (tv: string, fator: number) => { const v = Number(((config.fator || {}).venda || {})[tv]); return v > 0 ? Math.ceil(Math.round(fator * v * 100) / 100 - 0.000001) : null; };
    const acharProduto = async (nome: string) => { const { data } = await admin.from("produtos_estoque").select("id,payload").eq("payload->>nome", nome).limit(1); return (data && data[0]) || null; };
    /** Acha o produto pelo nome; se não existe, cria clonando um "8" do mesmo tipo e metal (categoria, fiscal, tipo de venda). */
    const garantirProduto = async (x: any) => {
      const q = pedidoProduto(x);
      const ja = await acharProduto(q.nome); if (ja) return { id: ja.id, nome: q.nome, metal: q.metal, criado: false };
      const { data: mod } = await admin.from("produtos_estoque").select("payload").like("payload->>nome", `8 ${q.tipo} F%`).ilike("payload->>nome", `% ${METAL_JOIA[q.metal].rotulo}`).limit(1);
      if (!mod || !mod[0]) throw nega(`Não há modelo "8 ${q.tipo}" de ${q.metal} no cadastro para copiar. Cadastre um uma vez.`, 400);
      const base = mod[0].payload; const id = uid("prodest_op"); const zero: Record<string, number> = {}; for (const l of Object.keys(base.estoquePorLoja || {})) zero[l] = 0;
      const novo = { ...base, id, nome: q.nome, codigoInterno: await proximoCodigoProduto(), fator: String(q.fator), precoVenda: precoDe(String(base.tipoVenda || ""), q.fator) ?? base.precoVenda ?? null,
        custoCompra: null, custo: null, peso: null, estoquePorLoja: zero, variacoes: [], fotos: [], vendavel: true, origemOrdemProducao: true };
      const { error } = await admin.from("produtos_estoque").insert({ id, payload: novo }); if (error) throw error;
      return { id, nome: q.nome, metal: q.metal, criado: true };
    };
    const metalDoProduto = (nome: string) => /PRATA/i.test(nome) ? "prata" : /OURO/i.test(nome) ? "ouro" : "";
    /** Peso de saída do item ÷ peças = peso do cadastro do produto (só o peso; o fator não muda). A cada ordem vale o último produzido. */
    const pesoNoCadastro = async (o: any) => {
      if (!STATUS_COM_PESO.includes(o.status)) return 0; let n = 0;
      for (const it of (o.itens || [])) {
        const g = r4(Number(it.pesoSaida) || 0); const pecas = Object.values(it.qtdPorLoja || {}).reduce((t: number, q: any) => t + (Number(q) || 0), 0);
        if (!it.produtoId || !(g > 0) || !pecas) continue; const un = r4(g / pecas);
        const { data: pr } = await admin.from("produtos_estoque").select("payload").eq("id", it.produtoId).maybeSingle(); if (!pr) continue;
        if (Number(pr.payload.peso) === un) continue; pr.payload.peso = un;
        const { error } = await admin.from("produtos_estoque").update({ payload: pr.payload, updated_at: new Date().toISOString() }).eq("id", it.produtoId); if (error) throw error; n++;
      }
      return n;
    };
    /** Conferência da loja = entrada no estoque, sozinha. Só lança a diferença do que já entrou (conferir de novo não duplica). */
    const entradaEstoque = async (o: any, opId: string, lojaId: string) => {
      let n = 0;
      for (const it of (o.itens || [])) {
        if (!it.produtoId) continue; const rec = Number((it.recebidoPorLoja || {})[lojaId]) || 0; const ja = Number((it.estoqueEntrada || {})[lojaId]) || 0; const delta = rec - ja; if (!delta) continue;
        const { data: pr } = await admin.from("produtos_estoque").select("payload").eq("id", it.produtoId).maybeSingle(); if (!pr) continue;
        const est = (pr.payload.estoquePorLoja ||= {}); const ant = Number(est[lojaId]) || 0; est[lojaId] = ant + delta;
        const { error } = await admin.from("produtos_estoque").update({ payload: pr.payload, updated_at: new Date().toISOString() }).eq("id", it.produtoId); if (error) throw error;
        await admin.from("estoque_movimentos").insert({ id: uid("mov"), produto_id: it.produtoId, loja_id: lojaId, tipo_movimento: "REPOSICAO_ENTRADA", quantidade: delta, saldo_anterior: ant, saldo_novo: ant + delta, usuario: quem.nome, referencia_id: opId, observacao: "Ordem de produção " + (o.codigo || "") });
        (it.estoqueEntrada ||= {})[lojaId] = rec; n++;
      }
      return n;
    };

    /* ---- R-194: agenda (vagas por dia), aprovações e tarefas ---- */
    const donoVe = perm.solicitar;   // vendedora só enxerga as ordens que ela mesma pediu
    const meu = (o: any) => !donoVe || o.criadoPorId === quem.id;
    const hojeStr = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
    const lerCfgProd = async () => { const { data } = await admin.from("painel_ordens_kv").select("value").eq("key", "producao_config").maybeSingle(); const v = (data && data.value) || {}; return { vagasPorDia: Math.max(1, Math.floor(Number(v.vagasPorDia) || 1)) }; };
    const diaFechado = (d: string) => { const x = new Date(d + "T12:00:00"); return x.getDay() === 0 || ((config.feriados || []) as string[]).includes(d); };
    const ocupacao = async (dia: string, excetoId: string) => {
      const { data } = await admin.from("ordens_producao").select("id,payload").eq("payload->>dataPrevista", dia).limit(200);
      return (data || []).filter((r: any) => r.id !== excetoId && STATUS_OCUPA.includes(String(r.payload.status))).length;
    };
    const proximaLivre = async (a: string, excetoId: string) => {
      const cfg = await lerCfgProd(); const d = new Date((a || hojeStr()) + "T12:00:00");
      for (let k = 0; k < 120; k++) { const dia = d.toISOString().slice(0, 10); if (!diaFechado(dia) && (await ocupacao(dia, excetoId)) < cfg.vagasPorDia) return dia; d.setDate(d.getDate() + 1); }
      return a;
    };
    const usuariosDe = (f: (u: any) => boolean) => (config.users || []).filter((u: any) => u && !u.bloqueado && f(u)).map((u: any) => String(u.funcionarioId || u.id));
    const gerentesDa = (lojaId: string) => usuariosDe((u) => u.nivel === "gerente" && Array.isArray(u.lojas) && u.lojas.includes(lojaId));
    const diretoriaIds = () => usuariosDe((u) => u.nivel === "diretoria");
    const criarTarefa = async (t: { titulo: string; descricao: string; tipo: "privada" | "loja" | "compartilhada"; criadorId: string; criadorNome: string; lojaId?: string; participantes?: string[]; classificacao?: string }) => {
      try {
        const agoraIso = new Date().toISOString(); const parts = [...new Set(t.participantes || [])].filter((id) => id !== t.criadorId);
        if (t.tipo === "compartilhada" && !parts.length) return;
        const { data: ult } = await admin.from("agenda_tarefas").select("ordem").eq("coluna", "a_fazer").order("ordem", { ascending: false }).limit(1);
        await admin.from("agenda_tarefas").insert({ id: uid("tar"), titulo: t.titulo.slice(0, 200), descricao: t.descricao.slice(0, 4000), tipo: t.tipo, loja_id: t.tipo === "loja" ? t.lojaId || null : null, participantes: parts,
          classificacao: t.classificacao || "importante", coluna: "a_fazer", ordem: ((ult && ult[0] && Number(ult[0].ordem)) || 0) + 1, data: hojeStr(), hora: null, updated_at: agoraIso,
          participantes_em: Object.fromEntries(parts.map((id) => [id, agoraIso])), cientes: {}, baixada_por: {}, criador_id: t.criadorId, criador_nome: t.criadorNome });
      } catch (e) { console.error("tarefa não criada", e); }
    };
    const nomeLoja = (id: string) => (lojas.find((l: any) => l.id === id) || { nome: id }).nome;
    const totalQtd = (o: any) => (o.itens || []).reduce((t: number, i: any) => t + Object.values(i.qtdPorLoja || {}).reduce((a: number, q: any) => a + (Number(q) || 0), 0), 0);
    /** Depois de cada resposta: tira as lojas recusadas, e decide o próximo passo (diretoria / aprovada / recusada). */
    const avancar = async (row: any) => {
      const o = row.payload; const ap = o.aprovacoes || {};
      if (Object.values(ap).some((a: any) => a && a.estado === "pendente")) { o.status = "aguardando_lojas"; return; }
      for (const [lj, a] of Object.entries(ap) as [string, any][]) if (a && a.estado === "recusada") for (const it of (o.itens || [])) delete (it.qtdPorLoja || {})[lj];
      if (!totalQtd(o)) { o.status = "recusado"; o.statusEm = Date.now(); return; }
      if (o.exigeDiretoria && !o.diretoriaOk) {
        if (o.status !== "aguardando_diretoria") {
          o.status = "aguardando_diretoria"; o.statusEm = Date.now();
          await criarTarefa({ titulo: `Liberar ordem de produção ${o.codigo}`, descricao: `${o.criadoPor || ""} pediu ${o.itens[0] ? o.itens[0].descricao : ""}. ${o.motivoDiretoria || "Precisa da liberação da diretoria."} Abra em ADM › Ordem de produção e libere ou recuse.`, tipo: "compartilhada", criadorId: quem.id, criadorNome: quem.nome, participantes: diretoriaIds(), classificacao: "urgente" });
        }
        return;
      }
      o.status = "aprovado"; o.statusEm = Date.now();
    };

    if (op === "clientesBuscar") {
      const t = texto(p.busca, 60).replace(/[%,()]/g, " ").trim(); if (t.length < 2) return json({ ok: true, clientes: [] });
      const { data } = await admin.from("clientes_cadastro").select("id,payload").or(`payload->>nome.ilike.%${t}%,payload->>telefone.ilike.%${t}%`).limit(15);
      return json({ ok: true, clientes: (data || []).map((r: any) => ({ id: r.id, nome: String(r.payload.nome || ""), telefone: String(r.payload.telefone || "") })) });
    }
    /** R-194: ordens que ocupam vaga, para a Agenda da fábrica (painel-ordens) mostrar ao lado das vias. Só o essencial; vale para quem tem o módulo. */
    if (op === "agendaMes") {
      const de = texto(p.de, 10), ate = texto(p.ate, 10); const cfg = await lerCfgProd();
      const { data, error } = await admin.from("ordens_producao").select("id,payload").order("updated_at", { ascending: false }).limit(1000); if (error) throw error;
      const lista = (data || []).filter((r: any) => STATUS_OCUPA.includes(String(r.payload.status)) && r.payload.dataPrevista && (!de || r.payload.dataPrevista >= de) && (!ate || r.payload.dataPrevista <= ate))
        .map((r: any) => ({ id: r.id, codigo: r.payload.codigo, data: r.payload.dataPrevista, status: r.payload.status, statusRotulo: STATUS_ROTULO[r.payload.status] || r.payload.status, descricao: String((r.payload.itens && r.payload.itens[0] && r.payload.itens[0].descricao) || ""), criadoPor: r.payload.criadoPor || "" }));
      return json({ ok: true, ordens: lista, vagasPorDia: cfg.vagasPorDia });
    }
    if (op === "proximaData") { const cfg = await lerCfgProd(); return json({ ok: true, data: await proximaLivre(texto(p.a, 10) || hojeStr(), texto(p.excetoId, 80)), vagasPorDia: cfg.vagasPorDia }); }
    if (op === "salvarConfig") {
      if (user.nivel !== "diretoria") throw nega("Só a diretoria muda as vagas por dia.");
      const v = Math.max(1, Math.min(20, Math.floor(num(p.vagasPorDia) || 1)));
      const { error } = await admin.from("painel_ordens_kv").upsert({ key: "producao_config", value: { vagasPorDia: v }, updated_at: new Date().toISOString() }); if (error) throw error;
      return json({ ok: true, vagasPorDia: v });
    }

    if (op === "init") {
      const cfgProd = await lerCfgProd();
      const { data: nomes8 } = await admin.from("produtos_estoque").select("n:payload->>nome").like("payload->>nome", "8 %").limit(3000);
      const tiposJoia = [...new Set((nomes8 || []).map((r: any) => String(r.n).split(" ")[1]).filter(Boolean))].sort();
      const { data: ins } = await admin.from("insumos").select("id,payload,ativo").neq("id", "_config");
      const metais = (ins || []).filter((i: any) => i.payload && i.payload.categoria === "metal" && i.ativo !== false && i.payload.ativo !== false)
        .map((i: any) => ({ id: i.id, nome: i.payload.nome, unidade: i.payload.unidade || "g" }));
      return json({ ok: true, perm, nivel: user.nivel, quem, lojas, metais, tiposJoia, vagasPorDia: cfgProd.vagasPorDia, minhasLojas, status: STATUS.map((s) => ({ id: s, nome: STATUS_ROTULO[s] })), tipoOrdem: TIPO_ORDEM });
    }

    /** R-196: 1º passo do item — procurar entre os produtos "8" que já existem (nome, código ou parte). */
    if (op === "produtoLista") {
      const t = texto(p.busca, 60).replace(/[%,()]/g, " ").trim().toUpperCase();
      let q = admin.from("produtos_estoque").select("id,payload").ilike("payload->>nome", "8 %").limit(400);
      const { data, error } = await q; if (error) throw error;
      const termos = t.split(/\s+/).filter(Boolean);
      const lista = (data || []).filter((r: any) => { const n = String(r.payload.nome || "").toUpperCase() + " " + String(r.payload.codigoInterno || "").toUpperCase(); return termos.every((x) => n.includes(x)); })
        .sort((a: any, b: any) => String(a.payload.nome).localeCompare(String(b.payload.nome))).slice(0, 25)
        .map((r: any) => ({ id: r.id, nome: String(r.payload.nome || ""), codigo: r.payload.codigoInterno || "", fator: r.payload.fator != null ? r.payload.fator : "", peso: r.payload.peso != null ? r.payload.peso : null,
          estoque: lojas.map((l: any) => ({ lojaId: l.id, nome: l.abreviacao || l.nome, qtd: Number(((r.payload.estoquePorLoja || {})[l.id]) || 0) })) }));
      return json({ ok: true, produtos: lista });
    }
    if (op === "produtoBuscar") {
      const q = pedidoProduto(p); const ja = await acharProduto(q.nome);
      const est = ja ? lojas.map((l: any) => ({ lojaId: l.id, nome: l.abreviacao || l.nome, qtd: Number(((ja.payload.estoquePorLoja || {})[l.id]) || 0) })) : [];
      return json({ ok: true, nome: q.nome, existe: !!ja, produtoId: ja ? ja.id : null, peso: ja && ja.payload.peso != null ? ja.payload.peso : null, estoque: est });
    }

    if (op === "listar") {
      let q = admin.from("ordens_producao").select("id,payload,updated_at").order("updated_at", { ascending: false }).limit(500);
      if (Array.isArray(p.status) && p.status.length) q = q.in("payload->>status", p.status.filter((s: string) => STATUS.includes(s)));
      const { data, error } = await q;
      if (error) throw error;
      let lista = (data || []).map(resumo).filter(meu);
      const busca = texto(p.busca, 60).toUpperCase();
      if (busca) lista = lista.filter((x: any) => [x.codigo, x.titulo, x.observacao, ...(x.itens || []).map((i: any) => i.descricao)].join(" ").toUpperCase().includes(busca));
      return json({ ok: true, ordens: lista });
    }

    if (op === "obter") {
      let row: any = null;
      if (p.id) { const { data } = await admin.from("ordens_producao").select("id,payload,updated_at").eq("id", texto(p.id, 80)).maybeSingle(); row = data; }
      else if (p.codigo) {
        const cod = texto(p.codigo, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, "");
        const { data } = await admin.from("ordens_producao").select("id,payload,updated_at").eq("payload->>codigo", cod).limit(1);
        row = data && data[0];
      }
      if (!row || !meu(row.payload)) return json({ error: "Ordem de produção não encontrada." }, 404);
      return json({ ok: true, ordem: resumo(row) });
    }

    // busca curta (código ou descrição) para o BUSCAR do Pedido
    if (op === "buscar") {
      const busca = texto(p.busca, 60).toUpperCase();
      const { data, error } = await admin.from("ordens_producao").select("id,payload,updated_at").order("updated_at", { ascending: false }).limit(300);
      if (error) throw error;
      let lista = (data || []).map(resumo).filter(meu);
      if (busca) lista = lista.filter((x: any) => [x.codigo, x.titulo, x.statusRotulo, ...(x.itens || []).map((i: any) => i.descricao)].join(" ").toUpperCase().includes(busca));
      return json({ ok: true, ordens: lista.slice(0, 60) });
    }

    if (op === "aprovarLoja") {
      const row = await carregar(texto(p.id, 80)); const o = row.payload; const lj = texto(p.lojaId, 60);
      if (o.status !== "aguardando_lojas" || !o.aprovacoes || !o.aprovacoes[lj] || o.aprovacoes[lj].estado !== "pendente") throw nega("Esta loja não tem liberação pendente nesta ordem.", 409);
      const gerenteDaLoja = user.nivel === "gerente" && Array.isArray(user.lojas) && user.lojas.includes(lj);
      if (!(user.nivel === "diretoria" || gerenteDaLoja)) throw nega("Só a gerente da loja (ou a diretoria) libera o pedido para esta loja.");
      const aprovar = p.aprovar === true || p.aprovar === "true"; const motivo = texto(p.motivo, 400).toUpperCase();
      if (!aprovar && !motivo) throw nega("Explique por que rejeitou.", 400);
      o.aprovacoes[lj] = { estado: aprovar ? "aprovada" : "recusada", por: quem.nome, em: Date.now(), motivo };
      o.historico = (Array.isArray(o.historico) ? o.historico : []).concat([{ em: Date.now(), por: quem.nome, acao: (aprovar ? "liberou" : "rejeitou") + " para " + nomeLoja(lj) + (motivo ? " — " + motivo : "") }]).slice(-80);
      await avancar(row); await gravar(row);
      return json({ ok: true, ordem: resumo(row) });
    }
    if (op === "aprovarDiretoria") {
      if (user.nivel !== "diretoria") throw nega("Só a diretoria libera.");
      const row = await carregar(texto(p.id, 80)); const o = row.payload;
      if (o.status !== "aguardando_diretoria") throw nega("Esta ordem não está esperando a diretoria.", 409);
      const aprovar = p.aprovar === true || p.aprovar === "true"; const motivo = texto(p.motivo, 400).toUpperCase();
      if (!aprovar && !motivo) throw nega("Explique por que recusou.", 400);
      o.historico = (Array.isArray(o.historico) ? o.historico : []).concat([{ em: Date.now(), por: quem.nome, acao: (aprovar ? "diretoria liberou" : "diretoria recusou") + (motivo ? " — " + motivo : "") }]).slice(-80);
      if (aprovar) { o.diretoriaOk = true; o.status = "aprovado"; if (o.motivoDiretoria && /data/i.test(o.motivoDiretoria)) o.dataLiberadaPor = quem.nome; } else { o.status = "recusado"; o.recusadaMotivo = motivo; }
      o.statusEm = Date.now(); await gravar(row);
      return json({ ok: true, ordem: resumo(row) });
    }

    if (op === "salvar") {
      const d = p.dados || {};
      const antigoRow = p.id ? await carregar(texto(p.id, 80)) : null;
      const itens: any[] = [];
      for (const it of (Array.isArray(d.itens) ? d.itens : []).slice(0, 60)) {
        const antigo = antigoRow ? (antigoRow.payload.itens || []).find((x: any) => x.id === (it && it.id)) : null;
        let descricao = texto(it && it.descricao, 600).toUpperCase(); let produtoId = texto(it && it.produtoId, 80); let insumoId = texto(it && it.insumoId, 60);
        let produto: any = it && it.produto && typeof it.produto === "object" ? { tipo: texto(it.produto.tipo, 30).toUpperCase(), metal: texto(it.produto.metal, 10).toLowerCase(), fator: it.produto.fator, complemento: texto(it.produto.complemento, 60).toUpperCase() } : (antigo && antigo.produto) || null;
        if (it && it.produto && typeof it.produto === "object") {   // R-193: produto do cadastro (acha ou cria)
          const g = await garantirProduto(it.produto); produtoId = g.id; descricao = g.nome; insumoId = METAL_JOIA[g.metal].insumo;
        } else if (produtoId) {
          const { data: pr } = await admin.from("produtos_estoque").select("payload").eq("id", produtoId).maybeSingle(); if (!pr) throw nega("Produto do cadastro não encontrado.", 400);
          descricao = String(pr.payload.nome || descricao).toUpperCase(); const mt = metalDoProduto(descricao); if (mt) insumoId = METAL_JOIA[mt].insumo;
        } else if (!(antigo && !antigo.produtoId && descricao)) { if (descricao || (it && it.produto)) throw nega("Escolha o produto: tipo, metal e fator (o item vem do cadastro).", 400); }
        if (!descricao) continue;
        const peso = num(it && it.pesoSaida), prev = num(it && it.pesoPrevisto), rec = num(it && it.pesoRecebido);
        if ((it && it.pesoSaida !== "" && it.pesoSaida != null && !(peso >= 0)) || (it && it.pesoPrevisto !== "" && it.pesoPrevisto != null && !(prev >= 0))) throw nega("Peso inválido. Use só números, em gramas (ex.: 3,25).", 400);
        itens.push({ id: texto(it.id, 40) || uid("i"), descricao, produtoId, produto, qtdPorLoja: qtdLimpa(it.qtdPorLoja), fotos: anexosLimpos(it.fotos, 20),
          insumoId, pesoPrevisto: prev > 0 ? r4(prev) : "", pesoSaida: peso > 0 ? r4(peso) : "", pesoRecebido: rec > 0 ? r4(rec) : "",
          recebidoPorLoja: it.recebidoPorLoja && typeof it.recebidoPorLoja === "object" ? qtdLimpa(it.recebidoPorLoja) : {}, estoqueEntrada: (antigo && antigo.estoqueEntrada) || {}, obs: texto(it.obs, 600).toUpperCase() });
      }
      if (!itens.length) throw nega("Informe ao menos um item com descrição.", 400);
      if (!p.id && itens.length > 1) throw nega("Cada ordem de produção tem 1 item. Faça uma ordem para cada produto.", 400);
      if (itens.some((i: any) => !Object.keys(i.qtdPorLoja).length)) throw nega("Cada item precisa de quantidade em pelo menos uma loja.", 400);
      if (itens.some((i: any) => i.pesoSaida && !i.insumoId)) throw nega("Escolha o metal (insumo) dos itens com peso de saída — é dele que o peso é baixado.", 400);
      const lojaOrigemId = "";
      let dataPrevista = /^\d{4}-\d{2}-\d{2}$/.test(String(d.dataPrevista || "")) ? String(d.dataPrevista) : "";
      const cli = d.cliente && typeof d.cliente === "object" && texto(d.cliente.nome, 120) ? { id: texto(d.cliente.id, 80), nome: texto(d.cliente.nome, 120).toUpperCase(), telefone: texto(d.cliente.telefone, 40) } : null;
      const agora = Date.now();
      let row: any;
      if (p.id) {
        if (!perm.editar && !perm.oficina) throw nega("Seu acesso não permite editar a ordem de produção.");
        row = await carregar(texto(p.id, 80));
        const o = row.payload;
        if (perm.oficina && o.status !== "aprovado") {
          // Fábrica (depois de aprovada/iniciada): só pesos (previsto, saída, recebido) e observação do item — nada de itens, lojas ou quantidades
          for (const it of (o.itens || [])) { const n = itens.find((x: any) => x.id === it.id); if (!n) continue;
            it.pesoSaida = n.pesoSaida; it.pesoRecebido = n.pesoRecebido; it.pesoPrevisto = n.pesoPrevisto; if (n.insumoId) it.insumoId = n.insumoId; }
        } else {
          if (dataPrevista && dataPrevista !== o.dataPrevista && user.nivel !== "diretoria" && (diaFechado(dataPrevista) || (await ocupacao(dataPrevista, row.id)) >= (await lerCfgProd()).vagasPorDia)) throw nega("Esse dia não tem vaga na agenda de produção. Escolha outro dia (a diretoria pode liberar).", 409);
          // itens que já tinham conferência mantêm o que foi conferido
          for (const n of itens) { const antigo = (o.itens || []).find((x: any) => x.id === n.id); if (antigo) n.recebidoPorLoja = antigo.recebidoPorLoja || {}; }
          o.itens = itens; o.titulo = texto(d.titulo, 120).toUpperCase(); o.observacao = texto(d.observacao, 1500).toUpperCase();
          o.anexos = anexosLimpos(d.anexos, 40); o.lojaOrigemId = lojaOrigemId; o.dataPrevista = dataPrevista; o.cliente = cli;
          if (donoVe) throw nega("A vendedora não edita a solicitação depois de enviada.");
        }
        o.historico = (Array.isArray(o.historico) ? o.historico : []).concat([{ em: agora, por: quem.nome, acao: "editou" }]).slice(-80);
        await gravar(row);
      } else {
        if (!perm.criar && !perm.solicitar) throw nega("Seu acesso não permite criar ordem de produção.");
        let codigo = "";
        for (let t = 0; t < 5 && !codigo; t++) {
          const { data: seq, error: es } = await admin.rpc("proximo_codigo_op");
          if (es) throw es;
          codigo = "OP-" + String(seq).padStart(3, "0");
        }
        const cfgP = await lerCfgProd();
        if (!dataPrevista) dataPrevista = await proximaLivre(hojeStr(), "");
        const conflito = diaFechado(dataPrevista) || (await ocupacao(dataPrevista, "")) >= cfgP.vagasPorDia;
        const meusLojas: string[] = Array.isArray(user.lojas) ? user.lojas : [];
        const lojasPedidas = [...new Set(itens.flatMap((i: any) => Object.keys(i.qtdPorLoja)))] as string[];
        const outras = donoVe ? lojasPedidas.filter((lj) => !meusLojas.includes(lj)) : [];
        const exigeDiretoria = perm.oficina || (conflito && user.nivel !== "diretoria");
        const motivoDiretoria = perm.oficina ? "Ordem criada pela Fábrica: a diretoria decide se pode gerar." : conflito ? `A data ${dataPrevista.split("-").reverse().join("/")} ${diaFechado(dataPrevista) ? "não tem produção (domingo/feriado)" : "já está com as vagas cheias"}: a diretoria precisa liberar a data.` : "";
        const aprovacoes: Record<string, any> = {}; for (const lj of outras) aprovacoes[lj] = { estado: "pendente" };
        const o: any = { codigo, tipoOrdem: TIPO_ORDEM, status: "aprovado", titulo: texto(d.titulo, 120).toUpperCase(), observacao: texto(d.observacao, 1500).toUpperCase(),
          lojaOrigemId, dataPrevista, itens, anexos: anexosLimpos(d.anexos, 40), conferencia: {}, observacoes: [], criadoEm: agora, criadoPor: quem.nome, criadoPorId: quem.id, criadoPorNivel: user.nivel, criadoPorLojas: meusLojas,
          cliente: cli, aprovacoes, exigeDiretoria, motivoDiretoria, historico: [{ em: agora, por: quem.nome, acao: "criou" }] };
        const row0 = { id: uid("op"), payload: o, updated_at: new Date().toISOString() };
        if (outras.length) {
          o.status = "aguardando_lojas";
          for (const lj of outras) await criarTarefa({ titulo: `Liberar ordem de produção ${codigo} (${nomeLoja(lj)})`, descricao: `${quem.nome} pediu ${itens[0].descricao} para a loja ${nomeLoja(lj)}. Abra em ADM › Ordem de produção e aprove ou rejeite. Se rejeitar, sua loja sai do pedido e nada muda no seu estoque.`, tipo: "compartilhada", criadorId: quem.id, criadorNome: quem.nome, participantes: gerentesDa(lj).concat(diretoriaIds()), classificacao: "importante" });
        } else await avancar(row0);
        const id = row0.id;
        const { error } = await admin.from("ordens_producao").insert({ id, payload: o });
        if (error) throw error;
        row = row0;
      }
      const peso = await reconciliarPeso(row); await pesoNoCadastro(row.payload);
      return json({ ok: true, ordem: resumo(row), peso });
    }

    if (op === "status") {
      const row = await carregar(texto(p.id, 80));
      const o = row.payload;
      const novo = String(p.status || "");
      if (!STATUS.includes(novo)) throw nega("Status inválido.", 400);
      if (novo === o.status) return json({ ok: true, ordem: resumo(row), nada: true });
      if (STATUS_ESPERA.includes(o.status)) throw nega(o.status === "recusado" ? "Esta ordem foi recusada." : "Esta ordem está esperando a liberação (lojas ou diretoria).", 409);
      if (STATUS_ESPERA.includes(novo)) throw nega("Status inválido.", 400);
      if (perm.oficina) { if (!STATUS_OFICINA.includes(novo) || !["aprovado", "enviado_fabrica", "em_producao", "pendencia", "liberado_fabrica"].includes(o.status)) throw nega("Pela Fábrica, a ordem só muda entre EM PRODUÇÃO, PENDÊNCIA e LIBERADO FÁBRICA (a partir de APROVADO)."); }
      else if (!perm.editar) throw nega("Seu acesso não permite mudar o status.");
      if (novo === "distribuido") {
        const lojasQtd = new Set<string>(); for (const it of (o.itens || [])) for (const lj of Object.keys(it.qtdPorLoja || {})) lojasQtd.add(lj);
        const faltam = [...lojasQtd].filter((lj) => !(o.conferencia && o.conferencia[lj]));
        if (faltam.length) throw nega("Falta conferir a quantidade recebida em: " + faltam.map((lj) => (lojas.find((l: any) => l.id === lj) || { nome: lj }).nome).join(", ") + ".", 409);
      }
      if (novo === "pendencia" && !texto(p.obs, 600)) throw nega("Explique a pendência no campo de observação.", 400);
      const agora = Date.now();
      o.historico = (Array.isArray(o.historico) ? o.historico : []).concat([{ em: agora, por: quem.nome, de: o.status, para: novo, obs: texto(p.obs, 600) }]).slice(-80);
      o.status = novo; o.statusEm = agora;
      if (novo === "distribuido" && o.cliente && !o.tarefaClienteCriada) {   // R-194: avisa a vendedora para chamar o cliente interessado
        o.tarefaClienteCriada = true; const prod = o.itens && o.itens[0] ? o.itens[0].descricao : "o produto";
        const tel = o.cliente.telefone ? ` Telefone: ${o.cliente.telefone}.` : "";
        const dono = o.criadoPorId && ["vendedora", "gerente"].includes(String(o.criadoPorNivel));
        if (dono) await criarTarefa({ titulo: `Chamar ${o.cliente.nome}: já temos o produto`, descricao: `Entrar em contato com a cliente ${o.cliente.nome} e informar que temos o produto (${prod}). Ordem ${o.codigo}.${tel}`, tipo: "privada", criadorId: o.criadoPorId, criadorNome: o.criadoPor || "", classificacao: "urgente" });
        else for (const lj of new Set((o.itens || []).flatMap((i: any) => Object.keys(i.qtdPorLoja || {})))) await criarTarefa({ titulo: `Chamar ${o.cliente.nome}: já temos o produto`, descricao: `Entrar em contato com a cliente ${o.cliente.nome} e informar que temos o produto (${prod}). Ordem ${o.codigo}.${tel}`, tipo: "loja", lojaId: String(lj), criadorId: quem.id, criadorNome: quem.nome, classificacao: "urgente" });
      }
      const txt = texto(p.obs, 600).toUpperCase();
      if (txt) (o.observacoes ||= []).push({ id: uid("obs"), nome: quem.nome, descricao: txt, criadoEm: agora, origem: perm.oficina ? "oficina" : "gestao" });
      await gravar(row);
      const peso = await reconciliarPeso(row); await pesoNoCadastro(o);
      return json({ ok: true, ordem: resumo(row), peso });
    }

    if (op === "conferir") {
      const row = await carregar(texto(p.id, 80));
      const o = row.payload;
      const lojaId = texto(p.lojaId, 60);
      if (!lojaOk(lojaId)) throw nega("Loja inválida.", 400);
      if (perm.oficina || !(perm.editar)) throw nega("Seu acesso não permite conferir o recebimento.");
      if (!minhasLojas.includes(lojaId)) throw nega("Você só confere o recebimento das suas lojas.");
      if (!["liberado_fabrica", "distribuido"].includes(o.status)) throw nega("A conferência é feita depois de LIBERADO FÁBRICA.", 409);
      const rec = p.recebido && typeof p.recebido === "object" ? p.recebido : {};
      const dif: string[] = [];
      for (const it of (o.itens || [])) {
        const prev = Number((it.qtdPorLoja || {})[lojaId]) || 0; if (!prev) continue;
        const n = Math.floor(num(rec[it.id]));
        if (!(n >= 0) || n > 100000) throw nega("Informe a quantidade recebida de cada item (0 se não chegou).", 400);
        (it.recebidoPorLoja ||= {})[lojaId] = n;
        if (n !== prev) dif.push(`${it.descricao.slice(0, 40)}: previsto ${prev}, recebido ${n}`);
      }
      (o.conferencia ||= {})[lojaId] = { em: Date.now(), por: quem.nome, obs: texto(p.obs, 400).toUpperCase(), divergencia: dif };
      o.historico = (Array.isArray(o.historico) ? o.historico : []).concat([{ em: Date.now(), por: quem.nome, acao: "conferiu " + ((lojas.find((l: any) => l.id === lojaId) || {}).nome || lojaId) + (dif.length ? " (com diferença)" : "") }]).slice(-80);
      const entradas = await entradaEstoque(o, row.id, lojaId);
      await gravar(row);
      return json({ ok: true, ordem: resumo(row), entradas });
    }

    if (op === "obs") {
      const row = await carregar(texto(p.id, 80));
      const txt = texto(p.texto, 800).toUpperCase();
      if (!txt) throw nega("Escreva a observação.", 400);
      (row.payload.observacoes ||= []).push({ id: uid("obs"), nome: quem.nome, descricao: txt, criadoEm: Date.now(), origem: perm.oficina ? "oficina" : "gestao" });
      await gravar(row);
      return json({ ok: true, ordem: resumo(row) });
    }

    if (op === "excluir") {
      if (!perm.excluir) throw nega("Só a diretoria exclui uma ordem de produção.");
      const row = await carregar(texto(p.id, 80));
      if ((row.payload.itens || []).some((i: any) => Object.values(i.estoqueEntrada || {}).some((q: any) => Number(q) > 0))) throw nega("Esta ordem já deu entrada no estoque das lojas; não dá para excluir.", 409);
      row.payload.status = "aprovado";   // desfaz o peso baixado antes de apagar
      await reconciliarPeso(row);
      const { error } = await admin.from("ordens_producao").delete().eq("id", row.id);
      if (error) throw error;
      return json({ ok: true });
    }

    return json({ error: "operação desconhecida" }, 400);
  } catch (e: any) {
    console.error(e);
    return json({ error: String((e && (e.message || e.error_description)) || JSON.stringify(e)) }, (e && e.status) || 500);
  }
});
