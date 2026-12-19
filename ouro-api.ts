// v3 (18/12/2026, R-380): código trazido para o repositório; entrada e estorno só nas lojas da pessoa (fora da gestão)
// e o gasto automático nunca sobrescreve um gasto que não seja de compra de ouro.
// ouro-api v2 (27/11/2026): compra de ouro no balcao, estoque em gramas no cadastro do produto,
// gasto automatico da compra e compor/descompor os insumos de metal (ADM e diretoria).
//
// Produtos 6 = materia-prima pura (6 OURO 24K, 6 PRATA 1000, 6 COBRE), sem composicao, fora do PDV.
// Produtos 7 = ligas prontas (7 OURO 18K, 7 PRATA 925), compostas pelos 6, fora do PDV.
// Pecas compradas no balcao viram produto proprio ("18 K ANEL PEDRA NATURAL F1,0"), criado na
// primeira vez que for usado; o fator e o peso (F1,0 = 1 g) e o saldo do produto e em gramas.
//
// Ops: catalogo | produto {teor,tipo,pedra,fator} | entrada {lojaId,via,viaId,itens[],venda} |
//      estorno {via} | descompor {produtoId,lojaId,gramas} | compor {produtoId,lojaId,gramas} | saldos
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const P24 = "prodest_ouro24k", P1000 = "prodest_prata1000", PCU = "prodest_cobre";
const CAT_BALCAO = "cat_ouro_balcao";

/** Teores que a loja compra no balcao. `mil` e o teor em milesimos; `comp` e quanto de cada
 *  materia-prima tem em 1 g da peca (ouro 24k, prata 1000, cobre) — soma sempre 1.
 *  18k e a regra do Felipe (75/15/10); nos outros a liga e 60% prata e 40% cobre. */
const TEORES: Record<string, { mil: number; comp: [string, number][] }> = {
  "24": { mil: 1000, comp: [[P24, 1]] },
  "18": { mil: 750, comp: [[P24, 0.75], [P1000, 0.15], [PCU, 0.1]] },
  "16": { mil: 666, comp: [[P24, 0.666667], [P1000, 0.2], [PCU, 0.133333]] },
  "14": { mil: 585, comp: [[P24, 0.583333], [P1000, 0.25], [PCU, 0.166667]] },
  "10": { mil: 417, comp: [[P24, 0.416667], [P1000, 0.35], [PCU, 0.233333]] },
};
const TIPOS = ["ANEL", "BRINCO", "PINGENTE", "CORDAO", "PULSEIRA", "ALIANCA", "OUTRO"];
const TIPOS_EXIBE: Record<string, string> = { CORDAO: "CORDÃO", ALIANCA: "ALIANÇA" };
const PEDRAS = ["", "PEDRA NATURAL", "PEDRA SINTETICA", "PEDRA TRATADA", "PEDRA RECONSTITUIDA"];
const PEDRAS_EXIBE: Record<string, string> = { "PEDRA SINTETICA": "PEDRA SINTÉTICA", "PEDRA RECONSTITUIDA": "PEDRA RECONSTITUÍDA" };

function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
/** Mesma regra do db-gateway: permissao explicita manda; senao, nivel. */
function moduloAtivo(user: any, moduloId: string): boolean {
  const perm = user.permissoes;
  if (perm && perm[moduloId] && typeof perm[moduloId].ativo === "boolean") return perm[moduloId].ativo;
  if (user.nivel === "diretoria" || user.nivel === "gerente") return true;
  if (user.nivel === "oficina") return ["os", "dashboard", "dp", "ia", "gravacoes"].includes(moduloId);
  return moduloId !== "config" || (perm && perm.config && perm.config.ativo === true);
}
const r3 = (n: number) => Math.round(Number(n) * 1000) / 1000;
const r2 = (n: number) => Math.round(Number(n) * 100) / 100;
const num = (v: unknown) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };

/** "1,0" / "3,8" / "2,84" — sempre com pelo menos uma casa, no maximo tres. */
function fatorTexto(f: number): string {
  let s = f.toFixed(3).replace(/0+$/, "");
  if (s.endsWith(".")) s += "0";
  return s.replace(".", ",");
}
function nomeBalcao(teor: string, tipo: string, pedra: string, fator: number): string {
  const t = TIPOS_EXIBE[tipo] || tipo;
  const p = pedra ? " " + (PEDRAS_EXIBE[pedra] || pedra) : "";
  return `${teor} K ${t}${p} F${fatorTexto(fator)}`;
}
async function proximoCodigoBalcao(): Promise<string> {
  const { data } = await admin.from("painel_ordens_kv").select("value").eq("key", "ouro_balcao_seq").maybeSingle();
  const n = Number((data && (data as any).value && (data as any).value.n) || 0) + 1;
  await admin.from("painel_ordens_kv").upsert({ key: "ouro_balcao_seq", value: { n } });
  return "OB" + String(n).padStart(6, "0");
}
/** Grava o movimento no Kardex e devolve o saldo novo (a RPC trava a linha do produto). */
async function mover(produtoId: string, lojaId: string, tipo: string, qtd: number, usuario: string, ref: string | null, obs: string) {
  const { data, error } = await admin.rpc("registrar_movimento_estoque", {
    p_produto_id: produtoId, p_loja_id: lojaId, p_tipo_movimento: tipo,
    p_quantidade: qtd, p_usuario: usuario, p_referencia_id: ref, p_observacao: obs,
  });
  if (error) throw error;
  return Number(data);
}
/** Gasto "Compra de ouro", ja pago, na data e na loja da via: ao mesmo tempo que a loja vende,
 *  ela compra o metal. O caixa recebe e paga o mesmo valor, entao fecha zerado, e o faturamento
 *  e a comissao da via nao mudam. Fica aqui (e nao no app) porque a vendedora nao tem o modulo
 *  de Gastos — so a service_role pode gravar. */
async function lancarGasto(venda: any, lojaId: string, valor: number, itens: any[], quem: string) {
  if (!(valor > 0)) return null;
  const dia = String(venda.data || "").slice(0, 10) || new Date().toISOString().slice(0, 10);
  const id = "go_" + String(venda.id || "").slice(-16);
  const gasto = {
    id, nome: "Compra de ouro · via " + (venda.codigoVia || String(venda.id || "").slice(-8)) + (venda.cliente ? " · " + venda.cliente : ""),
    categoria: "Compra de ouro", valor: r2(valor), pago: true, status: "pago", lojaId,
    criadoEm: dia, vencimento: dia, dataPagamento: dia,
    formaPagamento: "Ouro", responsavel: quem,
    obs: "Lançado sozinho pela via: o ouro recebido do cliente é compra de material. " + itens.map((i: any) => `${i.nome || ""} ${i.gramas} g`).join(" · "),
    origemOuro: true, vendaId: venda.id || "", viaCodigo: venda.codigoVia || "",
  };
  // R-380: se já existe um gasto com esse id que NÃO é de compra de ouro, não mexe (antes sobrescrevia)
  const { data: jaTem } = await admin.from("gastos").select("payload").eq("id", id).maybeSingle();
  if (jaTem && (jaTem as any).payload && (jaTem as any).payload.origemOuro !== true) { console.error("gasto ouro: id ocupado por outro gasto", id); return null; }
  const { error } = await admin.from("gastos").upsert({ id, payload: gasto, updated_at: new Date().toISOString() });
  if (error) { console.error("gasto ouro", error); return null; }
  return id;
}
async function cancelarGasto(vendaId: string) {
  const id = "go_" + String(vendaId || "").slice(-16);
  const { data } = await admin.from("gastos").select("payload").eq("id", id).maybeSingle();
  const g = data && (data as any).payload; if (!g) return;
  const novo = { ...g, pago: false, status: "cancelado", dataPagamento: null, obs: String(g.obs || "") + " · Cancelado junto com a via." };
  await admin.from("gastos").update({ payload: novo, updated_at: new Date().toISOString() }).eq("id", id);
}
const saldoTotal = (p: any) => Object.values(p?.estoquePorLoja || {}).reduce((a: number, v: any) => a + (Number(v) || 0), 0);
const saldoLoja = (p: any, loja: string) => Number((p?.estoquePorLoja || {})[loja]) || 0;

/** Custo medio por grama do insumo, misturando o que ja existia com o que esta entrando. */
async function atualizarCustoMedio(produtoId: string, gramas: number, valorPorGrama: number) {
  if (!(gramas > 0) || !(valorPorGrama > 0)) return;
  const { data: row } = await admin.from("produtos_estoque").select("payload").eq("id", produtoId).maybeSingle();
  const p = row && (row as any).payload; if (!p) return;
  const im = p.insumoMetal || {};
  const saldoAntes = Math.max(0, saldoTotal(p) - gramas);   // o movimento ja entrou
  const medioAntes = Number(im.custoMedio) || 0;
  const novo = (saldoAntes + gramas) > 0 ? (saldoAntes * medioAntes + gramas * valorPorGrama) / (saldoAntes + gramas) : valorPorGrama;
  p.insumoMetal = { ...im, custoMedio: r2(novo), custoMedioEm: new Date().toISOString() };
  await admin.from("produtos_estoque").update({ payload: p, updated_at: new Date().toISOString() }).eq("id", produtoId);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  try {
    const { data: cfgRow } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
    const config = (cfgRow && (cfgRow as any).payload) || {};
    const user = (config.users || []).find((u: any) => sessaoValida(u, b.senha));
    if (!user) return json({ error: "não autorizado" }, 401);
    const quem = user.nome || user.id || "";
    const ehDiretoria = user.nivel === "diretoria";
    const podeComporDescompor = ehDiretoria || moduloAtivo(user, "caixa");   // ADM (modulo caixa) e diretoria
    // R-380: fora da gestão, só mexe no estoque/gasto das próprias lojas (+ loja extra da sessão)
    const gestao = ehDiretoria || user.nivel === "gerente";
    const minhas: string[] = Array.isArray(user.lojas) ? user.lojas.map(String) : [];
    { const se = (Array.isArray(user.sessoes) ? user.sessoes : []).find((x: any) => x && x.token === b.senha); const e = se && se.lojaExtra; if (e && e.id && Number(e.ate) > Date.now()) minhas.push(String(e.id)); }
    const lojaLiberada = (l: string) => gestao || minhas.includes(String(l));

    if (b.op === "catalogo") {
      const { data: ins } = await admin.from("produtos_estoque").select("id,payload").eq("payload->>categoriaId", "cat_insumo_metal");
      return json({
        ok: true,
        teores: Object.keys(TEORES).map((k) => ({ k, mil: TEORES[k].mil })),
        tipos: TIPOS.map((t) => ({ id: t, nome: TIPOS_EXIBE[t] || t })),
        pedras: PEDRAS.map((p) => ({ id: p, nome: p ? (PEDRAS_EXIBE[p] || p) : "SEM PEDRA" })),
        podeComporDescompor,
        insumos: (ins || []).map((r: any) => ({ id: r.id, nome: r.payload.nome, saldo: r3(saldoTotal(r.payload)), porLoja: r.payload.estoquePorLoja || {}, custoMedio: (r.payload.insumoMetal || {}).custoMedio || 0 })),
      });
    }

    // Acha (ou cria) o produto da peca comprada no balcao. Mesmo teor+tipo+pedra+fator = mesmo produto.
    if (b.op === "produto") {
      const teor = String(b.teor || "");
      const tipo = String(b.tipo || "").toUpperCase();
      const pedra = String(b.pedra || "").toUpperCase();
      const fator = r3(num(b.fator));
      if (!TEORES[teor]) return json({ error: "teor inválido" }, 400);
      if (!TIPOS.includes(tipo)) return json({ error: "tipo inválido" }, 400);
      if (!PEDRAS.includes(pedra)) return json({ error: "pedra inválida" }, 400);
      if (!(fator > 0) || fator > 10000) return json({ error: "peso inválido" }, 400);
      const chave = `${teor}|${tipo}|${pedra}|${fatorTexto(fator)}`;
      const { data: achado } = await admin.from("produtos_estoque").select("id,payload").eq("payload->>balcaoChave", chave).maybeSingle();
      if (achado) return json({ ok: true, id: (achado as any).id, nome: (achado as any).payload.nome, criado: false });
      const nome = nomeBalcao(teor, tipo, pedra, fator);
      const { data: porNome } = await admin.from("produtos_estoque").select("id,payload").eq("payload->>nome", nome).maybeSingle();
      if (porNome) return json({ ok: true, id: (porNome as any).id, nome, criado: false });
      const id = "prodest_ob_" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
      const payload = {
        id, nome, unidade: "g", codigoInterno: await proximoCodigoBalcao(),
        categoriaId: CAT_BALCAO, subcategoriaId: "", vendavel: false,
        composicao: TEORES[teor].comp.map(([insumoId, quantidade]) => ({ insumoId, quantidade })),
        estoquePorLoja: {}, precoVenda: 0, fator: String(fator), custoCompra: null,
        referenciaCompra: "", tipoVenda: "",
        observacao: "Peça de ouro comprada do cliente no balcão. Saldo em gramas; não vendável. Use Descompor para mandar o metal para os insumos.",
        balcaoChave: chave,
        insumoMetal: { papel: "balcao", metal: "ouro", teorMil: TEORES[teor].mil, tipo, pedra, fator },
        fotos: [], pedras: [], variacoes: [], numerosAro: [],
        ncm: "71131100", cfop: "1.101", cfopSaida: "5.101", origem: "0", cstCsosn: "102", regimeItem: "novo",
      };
      const { error } = await admin.from("produtos_estoque").insert({ id, payload, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
      if (error) throw error;
      return json({ ok: true, id, nome, criado: true });
    }

    // Entrada do ouro recebido numa via: soma o peso em gramas no produto, na loja da via.
    if (b.op === "entrada") {
      const lojaId = String(b.lojaId || ""); if (!lojaId) return json({ error: "loja obrigatória" }, 400);
      if (!lojaLiberada(lojaId)) return json({ error: "sem permissão: loja de outra pessoa" }, 403);
      const via = String(b.via || "").slice(0, 40);
      const itens = (Array.isArray(b.itens) ? b.itens : []).slice(0, 60);
      if (!itens.length) return json({ error: "nenhum item" }, 400);
      const feitos: any[] = [];
      for (const it of itens) {
        const pid = String(it.produtoId || ""); const g = r3(num(it.gramas)); const valor = r2(num(it.valor));
        if (!pid || !(g > 0)) continue;
        const saldo = await mover(pid, lojaId, "ENTRADA_OURO_COMPRA", g, quem, String(b.viaId || via || "") || null, `Compra de ouro do cliente · via ${via} · ${valor ? "R$ " + valor.toFixed(2) : "sem valor"}`);
        if (valor > 0) await atualizarCustoMedio(pid, g, valor / g);
        feitos.push({ produtoId: pid, gramas: g, saldo: r3(saldo) });
      }
      let gastoId: string | null = null;
      if (b.venda && b.venda.id) {
        const total = itens.reduce((a: number, i: any) => a + num(i.valor), 0);
        gastoId = await lancarGasto(b.venda, lojaId, total, itens, quem);
      }
      return json({ ok: true, itens: feitos, gastoId });
    }

    // Desfaz a entrada de uma via (cancelamento ou edicao): tira do estoque o que aquela via tinha colocado.
    if (b.op === "estorno") {
      const via = String(b.via || b.viaId || ""); if (!via) return json({ error: "via obrigatória" }, 400);
      const { data: movs } = await admin.from("estoque_movimentos").select("produto_id,loja_id,quantidade,tipo_movimento")
        .eq("referencia_id", via).eq("tipo_movimento", "ENTRADA_OURO_COMPRA").limit(200);
      const { data: jaEst } = await admin.from("estoque_movimentos").select("id").eq("referencia_id", via).eq("tipo_movimento", "ESTORNO_OURO_COMPRA").limit(1);
      if (jaEst && jaEst.length) return json({ ok: true, jaEstornado: true });
      if ((movs || []).some((m: any) => !lojaLiberada(m.loja_id))) return json({ error: "sem permissão: via de outra loja" }, 403);
      const feitos: any[] = [];
      for (const m of movs || []) {
        const g = Number((m as any).quantidade) || 0; if (!(g > 0)) continue;
        const saldo = await mover((m as any).produto_id, (m as any).loja_id, "ESTORNO_OURO_COMPRA", -g, quem, via, `Estorno da compra de ouro · via ${via}`);
        feitos.push({ produtoId: (m as any).produto_id, gramas: -g, saldo: r3(saldo) });
      }
      await cancelarGasto(via);
      return json({ ok: true, itens: feitos });
    }

    if (b.op === "descompor" || b.op === "compor") {
      if (!podeComporDescompor) return json({ error: "só a ADM e a diretoria podem compor e descompor" }, 403);
      const lojaId = String(b.lojaId || ""); if (!lojaId) return json({ error: "loja obrigatória" }, 400);
      const pid = String(b.produtoId || "");
      const { data: row } = await admin.from("produtos_estoque").select("id,payload").eq("id", pid).maybeSingle();
      if (!row) return json({ error: "produto não encontrado" }, 404);
      const p = (row as any).payload;
      const comp = (p.composicao || []).filter((c: any) => c.insumoId && Number(c.quantidade) > 0);
      if (!comp.length) return json({ error: "este produto não tem composição — é matéria-prima" }, 400);
      const g = r3(num(b.gramas));
      if (!(g > 0)) return json({ error: "informe quantas gramas" }, 400);

      // Confere os saldos ANTES de mexer em qualquer um, pra nunca deixar estoque negativo pela metade.
      const partes = comp.map((c: any) => ({ id: c.insumoId, q: r3(Number(c.quantidade) * g) }));
      const { data: alvos } = await admin.from("produtos_estoque").select("id,payload").in("id", partes.map((x: any) => x.id));
      const porId: Record<string, any> = {}; for (const a of alvos || []) porId[(a as any).id] = (a as any).payload;
      for (const parte of partes) if (!porId[parte.id]) return json({ error: "insumo da composição não existe mais: " + parte.id }, 400);

      if (b.op === "descompor") {
        if (saldoLoja(p, lojaId) + 1e-9 < g) return json({ error: `saldo insuficiente: tem ${r3(saldoLoja(p, lojaId))} g nessa loja` }, 400);
      } else {
        const faltando = partes.filter((x: any) => saldoLoja(porId[x.id], lojaId) + 1e-9 < x.q)
          .map((x: any) => `${porId[x.id].nome}: precisa de ${x.q} g e tem ${r3(saldoLoja(porId[x.id], lojaId))} g`);
        if (faltando.length) return json({ error: "saldo insuficiente — " + faltando.join("; ") }, 400);
      }

      const ref = "dec_" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);
      const sinal = b.op === "descompor" ? -1 : 1;
      const rotulo = b.op === "descompor" ? "Descomposição" : "Composição";
      const custoG = Number((p.insumoMetal || {}).custoMedio) || 0;
      const saldoPrinc = await mover(pid, lojaId, b.op === "descompor" ? "DESCOMPOSICAO" : "COMPOSICAO", sinal * g, quem, ref, `${rotulo} de ${g} g · ${p.nome}`);
      const detalhe: any[] = [];
      for (const parte of partes) {
        const s = await mover(parte.id, lojaId, b.op === "descompor" ? "DESCOMPOSICAO" : "COMPOSICAO", -sinal * parte.q, quem, ref, `${rotulo} · ${p.nome} (${g} g)`);
        if (b.op === "descompor" && custoG > 0) await atualizarCustoMedio(parte.id, parte.q, custoG);
        detalhe.push({ id: parte.id, nome: porId[parte.id].nome, gramas: r3(-sinal * parte.q), saldo: r3(s) });
      }
      return json({ ok: true, ref, produto: { id: pid, nome: p.nome, gramas: r3(sinal * g), saldo: r3(saldoPrinc) }, partes: detalhe });
    }

    if (b.op === "saldos") {
      const { data: rows } = await admin.from("produtos_estoque").select("id,payload")
        .in("payload->>categoriaId", ["cat_insumo_metal", CAT_BALCAO]).limit(2000);
      const lista = (rows || []).map((r: any) => ({
        id: r.id, nome: r.payload.nome, categoria: r.payload.categoriaId,
        saldo: r3(saldoTotal(r.payload)), porLoja: r.payload.estoquePorLoja || {},
        custoMedio: (r.payload.insumoMetal || {}).custoMedio || 0,
        temComposicao: (r.payload.composicao || []).length > 0,
      })).filter((x: any) => x.saldo !== 0 || x.categoria === "cat_insumo_metal")
        .sort((a: any, b2: any) => String(a.nome).localeCompare(String(b2.nome), "pt-BR"));
      return json({ ok: true, lista, podeComporDescompor });
    }

    return json({ error: "op desconhecida" }, 400);
  } catch (e) {
    console.error("ouro-api", e);
    return json({ error: String((e as any)?.message || e) }, 500);
  }
});
