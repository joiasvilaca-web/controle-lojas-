// producao-api v1 (01/12) — ORDEM DE PRODUÇÃO (fábrica): reposição de joias para as lojas. Não tem valor e não entra em caixa, gráficos, descontos nem rankings.
// Tabela ordens_producao (id, payload). Código OP-001… (sequência). Itens = só descrição (+ fotos/arquivos) e quantidade por loja; peso de saída por item.
// O peso de saída BAIXA o insumo (metal) em poder da Oficina de cada loja (peso do item ÷ peças × peças da loja): lançamento PECA_SAIDA (os_id = id da OP), igual ao peso das vias.
// Status: aprovado → enviado_fabrica → em_producao ⇄ pendencia → liberado_fabrica → distribuido. Distribuído exige a conferência de cada loja.
// Sessão (sess_…) validada contra gestao_config, igual ao insumos-api. Quem vê: diretoria, gerente, oficina (ou módulo "producao" ligado no acesso).
// Ops: init, listar, obter, buscar, salvar, status, conferir, obs, excluir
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

const STATUS = ["aprovado", "enviado_fabrica", "em_producao", "pendencia", "liberado_fabrica", "distribuido"];
const STATUS_ROTULO: Record<string, string> = { aprovado: "Aprovado", enviado_fabrica: "Enviado para fábrica", em_producao: "Em produção", pendencia: "Pendência", liberado_fabrica: "Liberado fábrica", distribuido: "Distribuído" };
/** Do envio para a fábrica em diante o peso de saída já saiu do estoque de insumo. */
const STATUS_COM_PESO = ["enviado_fabrica", "em_producao", "pendencia", "liberado_fabrica", "distribuido"];
/** A Oficina só mexe nestes (ela não cria nem aprova). */
const STATUS_OFICINA = ["em_producao", "pendencia", "liberado_fabrica"];
const TIPO_ORDEM = "REPOSIÇÃO LOJAS";

function permissoes(user: any) {
  const nivel = user.nivel || "vendedora";
  const padrao = nivel === "diretoria" || nivel === "gerente" || nivel === "oficina";
  const m = user.permissoes && user.permissoes.producao;
  const ativo = m && typeof m.ativo === "boolean" ? m.ativo : padrao;
  const gestao = ativo && (nivel === "diretoria" || nivel === "gerente");
  return { ativo, criar: gestao, editar: gestao, excluir: ativo && nivel === "diretoria", oficina: ativo && nivel === "oficina", conferirTodas: ativo && nivel === "diretoria" };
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
      const { data: ex } = await admin.from("insumos").select("id").in("id", [...new Set(Object.keys(quer).map((k) => k.split("|")[0]))].concat(["-"]));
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
      return { lancados: rows.length, semInsumo };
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

    if (op === "init") {
      const { data: ins } = await admin.from("insumos").select("id,payload,ativo").neq("id", "_config");
      const metais = (ins || []).filter((i: any) => i.payload && i.payload.categoria === "metal" && i.ativo !== false && i.payload.ativo !== false)
        .map((i: any) => ({ id: i.id, nome: i.payload.nome, unidade: i.payload.unidade || "g" }));
      return json({ ok: true, perm, quem, lojas, metais, minhasLojas, status: STATUS.map((s) => ({ id: s, nome: STATUS_ROTULO[s] })), tipoOrdem: TIPO_ORDEM });
    }

    if (op === "listar") {
      let q = admin.from("ordens_producao").select("id,payload,updated_at").order("updated_at", { ascending: false }).limit(500);
      if (Array.isArray(p.status) && p.status.length) q = q.in("payload->>status", p.status.filter((s: string) => STATUS.includes(s)));
      const { data, error } = await q;
      if (error) throw error;
      let lista = (data || []).map(resumo);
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
      if (!row) return json({ error: "Ordem de produção não encontrada." }, 404);
      return json({ ok: true, ordem: resumo(row) });
    }

    // busca curta (código ou descrição) para o BUSCAR do Pedido
    if (op === "buscar") {
      const busca = texto(p.busca, 60).toUpperCase();
      const { data, error } = await admin.from("ordens_producao").select("id,payload,updated_at").order("updated_at", { ascending: false }).limit(300);
      if (error) throw error;
      let lista = (data || []).map(resumo);
      if (busca) lista = lista.filter((x: any) => [x.codigo, x.titulo, x.statusRotulo, ...(x.itens || []).map((i: any) => i.descricao)].join(" ").toUpperCase().includes(busca));
      return json({ ok: true, ordens: lista.slice(0, 60) });
    }

    if (op === "salvar") {
      const d = p.dados || {};
      const itens = (Array.isArray(d.itens) ? d.itens : []).slice(0, 60).map((it: any) => {
        const descricao = texto(it && it.descricao, 600).toUpperCase();
        if (!descricao) return null;
        const peso = num(it && it.pesoSaida), prev = num(it && it.pesoPrevisto), rec = num(it && it.pesoRecebido);
        if ((it && it.pesoSaida !== "" && it.pesoSaida != null && !(peso >= 0)) || (it && it.pesoPrevisto !== "" && it.pesoPrevisto != null && !(prev >= 0))) throw nega("Peso inválido. Use só números, em gramas (ex.: 3,25).", 400);
        return { id: texto(it.id, 40) || uid("i"), descricao, qtdPorLoja: qtdLimpa(it.qtdPorLoja), fotos: anexosLimpos(it.fotos, 20),
          insumoId: texto(it.insumoId, 60), pesoPrevisto: prev > 0 ? r4(prev) : "", pesoSaida: peso > 0 ? r4(peso) : "", pesoRecebido: rec > 0 ? r4(rec) : "",
          recebidoPorLoja: it.recebidoPorLoja && typeof it.recebidoPorLoja === "object" ? qtdLimpa(it.recebidoPorLoja) : {}, obs: texto(it.obs, 600).toUpperCase() };
      }).filter(Boolean);
      if (!itens.length) throw nega("Informe ao menos um item com descrição.", 400);
      if (itens.some((i: any) => !Object.keys(i.qtdPorLoja).length)) throw nega("Cada item precisa de quantidade em pelo menos uma loja.", 400);
      if (itens.some((i: any) => i.pesoSaida && !i.insumoId)) throw nega("Escolha o metal (insumo) dos itens com peso de saída — é dele que o peso é baixado.", 400);
      const lojaOrigemId = "";
      const dataPrevista = /^\d{4}-\d{2}-\d{2}$/.test(String(d.dataPrevista || "")) ? String(d.dataPrevista) : "";
      const agora = Date.now();
      let row: any;
      if (p.id) {
        if (!perm.editar && !perm.oficina) throw nega("Seu acesso não permite editar a ordem de produção.");
        row = await carregar(texto(p.id, 80));
        const o = row.payload;
        if (perm.oficina) {
          // Oficina: só pesos (previsto, saída, recebido) e observação do item — nada de itens, lojas ou quantidades
          for (const it of (o.itens || [])) { const n = itens.find((x: any) => x.id === it.id); if (!n) continue;
            it.pesoSaida = n.pesoSaida; it.pesoRecebido = n.pesoRecebido; it.pesoPrevisto = n.pesoPrevisto; if (n.insumoId) it.insumoId = n.insumoId; }
        } else {
          // itens que já tinham conferência mantêm o que foi conferido
          for (const n of itens) { const antigo = (o.itens || []).find((x: any) => x.id === n.id); if (antigo) n.recebidoPorLoja = antigo.recebidoPorLoja || {}; }
          o.itens = itens; o.titulo = texto(d.titulo, 120).toUpperCase(); o.observacao = texto(d.observacao, 1500).toUpperCase();
          o.anexos = anexosLimpos(d.anexos, 40); o.lojaOrigemId = lojaOrigemId; o.dataPrevista = dataPrevista;
        }
        o.historico = (Array.isArray(o.historico) ? o.historico : []).concat([{ em: agora, por: quem.nome, acao: "editou" }]).slice(-80);
        await gravar(row);
      } else {
        if (!perm.criar) throw nega("Seu acesso não permite criar ordem de produção.");
        let codigo = "";
        for (let t = 0; t < 5 && !codigo; t++) {
          const { data: seq, error: es } = await admin.rpc("proximo_codigo_op");
          if (es) throw es;
          codigo = "OP-" + String(seq).padStart(3, "0");
        }
        const o = { codigo, tipoOrdem: TIPO_ORDEM, status: "aprovado", titulo: texto(d.titulo, 120).toUpperCase(), observacao: texto(d.observacao, 1500).toUpperCase(),
          lojaOrigemId, dataPrevista, itens, anexos: anexosLimpos(d.anexos, 40), conferencia: {}, observacoes: [], criadoEm: agora, criadoPor: quem.nome,
          historico: [{ em: agora, por: quem.nome, acao: "criou", para: "aprovado" }] };
        const id = uid("op");
        const { error } = await admin.from("ordens_producao").insert({ id, payload: o });
        if (error) throw error;
        row = { id, payload: o, updated_at: new Date().toISOString() };
      }
      const peso = await reconciliarPeso(row);
      return json({ ok: true, ordem: resumo(row), peso });
    }

    if (op === "status") {
      const row = await carregar(texto(p.id, 80));
      const o = row.payload;
      const novo = String(p.status || "");
      if (!STATUS.includes(novo)) throw nega("Status inválido.", 400);
      if (novo === o.status) return json({ ok: true, ordem: resumo(row), nada: true });
      if (perm.oficina) { if (!STATUS_OFICINA.includes(novo) || !["enviado_fabrica", "em_producao", "pendencia", "liberado_fabrica"].includes(o.status)) throw nega("Pela Oficina, a ordem só muda entre EM PRODUÇÃO, PENDÊNCIA e LIBERADO FÁBRICA (a partir de ENVIADO PARA FÁBRICA)."); }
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
      const txt = texto(p.obs, 600).toUpperCase();
      if (txt) (o.observacoes ||= []).push({ id: uid("obs"), nome: quem.nome, descricao: txt, criadoEm: agora, origem: perm.oficina ? "oficina" : "gestao" });
      await gravar(row);
      const peso = await reconciliarPeso(row);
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
      await gravar(row);
      return json({ ok: true, ordem: resumo(row) });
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
