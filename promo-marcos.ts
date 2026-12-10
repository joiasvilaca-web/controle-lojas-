// promo-marcos v1 (10/12/2026, R-224) — datas da linha do tempo do card do cliente (vilaca.app/promo?pedido=…).
// Público: recebe { token } do pedido e devolve só datas (nada de nome de funcionário). Somente leitura.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const notaDe = (pg: any) => String((pg && (pg.numeroNota || pg.notaFiscal)) || "");
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  const token = String((b.params && b.params.token) || b.token || "");
  if (token.length < 16) return json({ error: "Pedido não encontrado." }, 404);
  const { data: p } = await admin.from("site_pedidos").select("created_at,updated_at,status,pagamento,envio,historico").eq("token", token).eq("origem", "promo").maybeSingle();
  if (!p) return json({ error: "Pedido não encontrado." }, 404);
  const pg = p.pagamento || {}, env = p.envio || {}, hist: any[] = p.historico || [];
  const achou = (re: RegExp) => { const h = hist.find((x) => re.test(String(x.acao || ""))); return h ? h.em : null; };
  const evs: any[] = [...(env.eventos || [])].sort((a, c) => String(a.em || "").localeCompare(String(c.em || "")));
  const ent = evs.find((e) => /entregue ao destinat/i.test(e.descricao || ""));
  return json({ ok: true, marcos: { criado: p.created_at, pago: pg.pagoEm || null, nota: notaDe(pg) ? (pg.conferidoEm || null) : null, etiqueta: achou(/^Etiqueta gerada/), postado: evs.length ? evs[0].em : null, entregue: ent ? ent.em : (p.status === "entregue" ? (achou(/^Status: entregue/) || p.updated_at) : null) } });
});
