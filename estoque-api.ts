// estoque-api v7 (24/11/2026 — varredura): op NOVA 'devolver'. A baixa do Pedido ENTREGUE nunca tinha
// funcionado: a trava do banco (estoque_movimentos_tipo_movimento_check) não aceitava VENDA_PEDIDO nem
// CANCELAMENTO_PEDIDO, então toda baixa caía em "falhas" e a reserva voltava para ativa. A trava foi
// ampliada (migration estoque_mov_tipos_pedido) e a devolução ao estoque de pedido já baixado passou a
// ser feita AQUI (antes ia pelo db-gateway, que também recusa CANCELAMENTO_PEDIDO).
//   op:'devolver'    { origemTipo:'os', origemId, produtoId, lojaId, quantidade, reservaId? }
//                    → devolve a peça de um pedido JÁ BAIXADO (cancelou o pedido ou devolveu um item).
//                    Com reservaId, a reserva baixada vira 'liberada' antes (não devolve duas vezes).
//                    → { ok, saldoNovo }
// estoque-api v1 — reservas de estoque do CUPOM (Pedido/O.S. e Transferências).
// Reserva = a peça continua no saldo da loja, mas não aparece como disponível.
// POST { senha, op, ... }  (senha = token de sessão sess_…)
//   op:'reservadas'  { lojaId?, produtoIds?, excluirOrigem?:{tipo,id} }
//                    → { data:[{produto_id, loja_id, quantidade}] } soma das reservas ativas
//   op:'daOrigem'    { origemTipo, origemId } → { data:[reservas da origem, todas as situações] }
//   op:'reservar'    { origemTipo:'os'|'transf', origemId, lojaId, itens:[{produtoId, quantidade}] }
//                    → substitui as reservas ativas daquela origem pelas novas (idempotente)
//   op:'liberar'     { origemTipo, origemId, motivo? } → solta as reservas ativas (cancelou, excluiu)
//   op:'baixar'      { origemTipo, origemId, tipoMovimento? } → dá baixa no Kardex de cada reserva
//                    ativa (registrar_movimento_estoque, quantidade negativa) e marca como baixada
//                    → { ok, saldos:{ produtoId:{ lojaId:saldoNovo } } }
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const TIPOS = ["os", "transf"];

function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
async function usuarioValido(senha: string): Promise<any | null> {
  const { data } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
  const users = (data?.payload && data.payload.users) || [];
  return users.find((u: any) => sessaoValida(u, senha)) || null;
}
const agoraIso = () => new Date().toISOString();

async function liberar(tipo: string, id: string, usuario: string, motivo: string) {
  const { data, error } = await admin.from("estoque_reservas")
    .update({ status: "liberada", updated_at: agoraIso(), observacao: motivo || null, usuario })
    .eq("origem_tipo", tipo).eq("origem_id", id).eq("status", "ativa").select("id");
  if (error) throw error;
  return (data || []).length;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  try {
    const user = await usuarioValido(b.senha);
    if (!user) return json({ error: "não autorizado" }, 401);
    const nome = String(user.nome || "");

    if (b.op === "reservadas") {
      let q = admin.from("estoque_reservas").select("produto_id, loja_id, quantidade, origem_tipo, origem_id").eq("status", "ativa").limit(20000);
      if (b.lojaId) q = q.eq("loja_id", String(b.lojaId));
      if (Array.isArray(b.produtoIds) && b.produtoIds.length) q = q.in("produto_id", b.produtoIds.map(String).slice(0, 1000));
      const { data, error } = await q;
      if (error) throw error;
      const ex = b.excluirOrigem || null;
      const soma: Record<string, any> = {};
      for (const r of data || []) {
        if (ex && r.origem_tipo === ex.tipo && r.origem_id === String(ex.id)) continue;
        const k = r.produto_id + "|" + r.loja_id;
        if (!soma[k]) soma[k] = { produto_id: r.produto_id, loja_id: r.loja_id, quantidade: 0 };
        soma[k].quantidade += Number(r.quantidade) || 0;
      }
      return json({ ok: true, data: Object.values(soma) });
    }

    const tipo = String(b.origemTipo || "");
    const origemId = String(b.origemId || "");
    if (!TIPOS.includes(tipo) || !origemId) return json({ error: "origem inválida" }, 400);

    if (b.op === "daOrigem") {
      const { data, error } = await admin.from("estoque_reservas").select("*").eq("origem_tipo", tipo).eq("origem_id", origemId).order("id");
      if (error) throw error;
      return json({ ok: true, data: data || [] });
    }

    if (b.op === "reservar") {
      const lojaId = String(b.lojaId || "");
      if (!lojaId) return json({ error: "loja obrigatória" }, 400);
      const agg: Record<string, number> = {};   // R-331: chave produto + variação ("pid@@variação")
      for (const it of (Array.isArray(b.itens) ? b.itens : []).slice(0, 300)) {
        const pid = String((it && it.produtoId) || "");
        const q = Number(it && it.quantidade);
        const vr = String((it && it.variacao) || "").replace(/@@/g, "").slice(0, 80);
        if (!pid || !isFinite(q) || q <= 0) continue;
        const k = vr ? pid + "@@" + vr : pid;
        agg[k] = (agg[k] || 0) + q;
      }
      const ids = [...new Set(Object.keys(agg).map((k) => k.split("@@")[0]))];
      if (ids.length) {
        const { data: prods, error: ep } = await admin.from("produtos_estoque").select("id").in("id", ids);
        if (ep) throw ep;
        const existe = new Set((prods || []).map((p: any) => p.id));
        for (const k of Object.keys(agg)) if (!existe.has(k.split("@@")[0])) delete agg[k];
      }
      await liberar(tipo, origemId, nome, "substituída");
      const rows = Object.entries(agg).map(([k, quantidade]) => { const [produto_id, vr] = k.split("@@"); return { produto_id, loja_id: lojaId, quantidade, origem_tipo: tipo, origem_id: origemId, usuario: nome, variacao: vr || null }; });
      if (rows.length) {
        const { error } = await admin.from("estoque_reservas").insert(rows);
        if (error) throw error;
      }
      return json({ ok: true, reservados: rows.length });
    }

    if (b.op === "liberar") {
      const n = await liberar(tipo, origemId, nome, String(b.motivo || "").slice(0, 200));
      return json({ ok: true, liberadas: n });
    }

    if (b.op === "baixar") {
      const tipoMov = String(b.tipoMovimento || (tipo === "os" ? "VENDA_PEDIDO" : "TRANSF_SAIDA")).slice(0, 40);
      const { data, error } = await admin.from("estoque_reservas").select("*").eq("origem_tipo", tipo).eq("origem_id", origemId).eq("status", "ativa");
      if (error) throw error;
      const saldos: Record<string, Record<string, number>> = {};
      const falhas: string[] = [];
      for (const r of data || []) {
        // marca primeiro (só se ainda ativa) para duas baixas simultâneas não descontarem em dobro
        const { data: trava, error: et } = await admin.from("estoque_reservas").update({ status: "baixada", updated_at: agoraIso(), usuario: nome })
          .eq("id", r.id).eq("status", "ativa").select("id");
        if (et) throw et;
        if (!trava || !trava.length) continue;
        const movimentar = () => admin.rpc("registrar_movimento_estoque", {
          p_produto_id: r.produto_id, p_loja_id: r.loja_id, p_tipo_movimento: tipoMov,
          p_quantidade: -Number(r.quantidade), p_usuario: nome, p_referencia_id: origemId, p_observacao: (r.variacao ? "@@VAR:" + r.variacao + "@@" : "") + "baixa de reserva " + tipo,   // R-331
        });
        let { data: saldo, error: em } = await movimentar();
        // R-436 (02/01/2027): a linha que falha não fica mais presa para sempre.
        // Produto que não existe mais: não há o que descontar — a reserva é solta. Outro erro: tenta mais uma vez antes de devolver a reserva para "ativa".
        if (em) {
          const { data: existeP, error: eEx } = await admin.from("produtos_estoque").select("id").eq("id", r.produto_id).maybeSingle();
          if (!eEx && !existeP) {
            await admin.from("estoque_reservas").update({ status: "liberada", updated_at: agoraIso(), observacao: "produto não existe mais (baixa não feita)", usuario: nome }).eq("id", r.id);
            falhas.push(r.produto_id + ": produto não existe mais no estoque — reserva solta, nada foi descontado");
            continue;
          }
          const de_novo = await movimentar(); saldo = de_novo.data; em = de_novo.error;
        }
        if (em) {
          await admin.from("estoque_reservas").update({ status: "ativa", updated_at: agoraIso() }).eq("id", r.id);
          falhas.push(r.produto_id + ": " + em.message);
          continue;
        }
        (saldos[r.produto_id] ||= {})[r.loja_id] = Number(saldo);
      }
      return json({ ok: falhas.length === 0, saldos, falhas });
    }

    if (b.op === "devolver") {
      if (tipo !== "os") return json({ error: "devolver só vale para pedido" }, 400);
      const produtoId = String(b.produtoId || ""), lojaId = String(b.lojaId || "");
      const qtd = Number(b.quantidade);
      if (!produtoId || !lojaId || !isFinite(qtd) || qtd <= 0 || qtd > 100000) return json({ error: "produto, loja e quantidade são obrigatórios" }, 400);
      // só devolve o que foi baixado por ESTE pedido
      const { data: baixadas, error: eb } = await admin.from("estoque_reservas").select("id, produto_id, loja_id, quantidade, variacao")
        .eq("origem_tipo", tipo).eq("origem_id", origemId).eq("status", "baixada");
      if (eb) throw eb;
      if (!baixadas || !baixadas.length) return json({ ok: false, error: "este pedido não tem peça baixada do estoque" }, 409);
      // R-425: só devolve ESTA peça, NESTA loja, e no máximo o que o pedido baixou e ainda não voltou
      const doItem = (baixadas as any[]).filter((x) => String(x.produto_id) === produtoId && String(x.loja_id) === lojaId);
      const somaQ = (l: any[]) => l.reduce((t, x) => t + Math.abs(Number(x.quantidade) || 0), 0);
      const { data: movs, error: emv } = await admin.from("estoque_movimentos").select("quantidade").eq("tipo_movimento", "CANCELAMENTO_PEDIDO").eq("referencia_id", origemId).eq("produto_id", produtoId).eq("loja_id", lojaId);
      if (emv) throw emv;
      const { data: estornadas, error: ees } = await admin.from("estoque_reservas").select("quantidade").eq("origem_tipo", tipo).eq("origem_id", origemId).eq("produto_id", produtoId).eq("loja_id", lojaId).eq("status", "liberada").like("observacao", "estornada%");
      if (ees) throw ees;
      const semReserva = Math.max(0, somaQ(movs || []) - somaQ(estornadas || []));   // devoluções de item feitas sem apontar a reserva
      if (!doItem.length || qtd > somaQ(doItem) - semReserva + 1e-9) return json({ ok: false, error: "esta peça já foi devolvida (ou não saiu do estoque por este pedido nesta loja)" }, 409);
      if (b.reservaId !== undefined && b.reservaId !== null) {
        const rv0 = doItem.find((x) => Number(x.id) === Number(b.reservaId));
        if (!rv0 || qtd > Math.abs(Number(rv0.quantidade) || 0) + 1e-9) return json({ ok: false, error: "a quantidade não confere com o que foi baixado" }, 409);
      }
      if (b.reservaId !== undefined && b.reservaId !== null) {
        const { data: trava, error: et } = await admin.from("estoque_reservas")
          .update({ status: "liberada", updated_at: agoraIso(), observacao: "estornada (pedido cancelado)", usuario: nome })
          .eq("id", Number(b.reservaId)).eq("origem_tipo", tipo).eq("origem_id", origemId).eq("status", "baixada").select("id");
        if (et) throw et;
        if (!trava || !trava.length) return json({ ok: false, error: "esta peça já foi devolvida" }, 409);
      }
      let vrDev = String(b.variacao || "").replace(/@@/g, "").slice(0, 80);   // R-331: devolve na mesma variação que saiu
      if (!vrDev && b.reservaId !== undefined && b.reservaId !== null) { const rv = (baixadas || []).find((x: any) => Number(x.id) === Number(b.reservaId)) as any; if (rv && rv.variacao) vrDev = rv.variacao; }
      const { data: saldo, error: em } = await admin.rpc("registrar_movimento_estoque", {
        p_produto_id: produtoId, p_loja_id: lojaId, p_tipo_movimento: "CANCELAMENTO_PEDIDO",
        p_quantidade: qtd, p_usuario: nome, p_referencia_id: origemId, p_observacao: (vrDev ? "@@VAR:" + vrDev + "@@" : "") + "devolução de pedido baixado",
      });
      if (em) {
        if (b.reservaId !== undefined && b.reservaId !== null) await admin.from("estoque_reservas").update({ status: "baixada", updated_at: agoraIso() }).eq("id", Number(b.reservaId));
        return json({ ok: false, error: em.message }, 500);
      }
      return json({ ok: true, saldoNovo: Number(saldo) });
    }

    // R-413: peça fabricada (tela única) cancelada/devolvida já pronta entra no estoque da loja; uma vez por item da via
    if (b.op === "entradaFabricada") {
      if (tipo !== "os") return json({ error: "entrada só vale para pedido" }, 400);
      const produtoId = String(b.produtoId || ""), lojaId = String(b.lojaId || ""), itemId = String(b.itemId || "").slice(0, 60);
      const qtd = Number(b.quantidade);
      if (!produtoId || !lojaId || !itemId || !isFinite(qtd) || qtd <= 0 || qtd > 100) return json({ error: "produto, loja, item e quantidade são obrigatórios" }, 400);
      const { data: os, error: eo } = await admin.from("ordens_servico").select("payload").eq("id", origemId).maybeSingle();
      if (eo) throw eo;
      const p: any = os && (os as any).payload;
      const it = p && p.telaUnica && Array.isArray(p.itens) ? p.itens.find((x: any) => x && String(x.id) === itemId) : null;
      // R-423: só entra peça de via cancelada (ou item devolvido), na loja da via e que seja do usuário
      if (!Number.isInteger(qtd)) return json({ error: "quantidade inteira" }, 400);
      if (p && lojaId !== String(p.lojaSaidaId || p.lojaId || "")) return json({ ok: false, error: "a loja não é a da via" }, 409);
      const minhas: string[] = Array.isArray((user as any).lojas) ? (user as any).lojas : [];
      if ((user as any).nivel !== "diretoria" && minhas.length && !minhas.includes(String(p && p.lojaId || ""))) return json({ ok: false, error: "via de outra loja" }, 403);
      if (it && !(it.devolvido || /^cancel/i.test(String(p.status || "")))) return json({ ok: false, error: "a via não está cancelada nem o item devolvido" }, 409);
      if (!it || it.destino !== "fabricar" || String(it.produtoEstoqueId) !== produtoId || qtd > (Number(it.quantidade) || 1)) return json({ ok: false, error: "item da via não confere" }, 409);
      const marca = "peça fabricada " + itemId;
      const { data: ja, error: ej } = await admin.from("estoque_movimentos").select("id").eq("referencia_id", origemId).like("observacao", "%" + marca + "%").limit(1);
      if (ej) throw ej;
      if (ja && ja.length) return json({ ok: false, error: "esta peça já entrou no estoque" }, 409);
      const vr = String(b.variacao || "").replace(/@@/g, "").slice(0, 80);
      const { data: saldo, error: em } = await admin.rpc("registrar_movimento_estoque", {
        p_produto_id: produtoId, p_loja_id: lojaId, p_tipo_movimento: "CANCELAMENTO_PEDIDO",
        p_quantidade: qtd, p_usuario: nome, p_referencia_id: origemId, p_observacao: (vr ? "@@VAR:" + vr + "@@" : "") + marca,
      });
      if (em) return json({ ok: false, error: em.message }, 500);
      return json({ ok: true, saldoNovo: Number(saldo) });
    }

    return json({ error: "op inválida" }, 400);
  } catch (e) { console.error(e); return json({ error: String((e as any)?.message || e) }, 500); }
});
