// creditos-guarda — apoio às travas do CRÉDITO DO CLIENTE (02/12, Felipe — REGRAS.md R-156).
//   op "gemeas":    vias (venda e pedido) do mesmo cliente criadas no mesmo dia — para avisar duplicidade ao lançar e ao cancelar.
//   op "auditoria": (diretoria) mudanças de crédito que o banco registrou e ainda não foram conferidas.
//   op "visto":     (diretoria) marca como conferidas.
// Só lê vendas/pedidos; só grava o "conferido" do livro-razão (credito_auditoria). Não mexe em crédito de ninguém.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const TOL_VALOR = 1;
const CREDITO_PARA_CONFERIR = 500;   // crédito gerado a partir deste valor entra na lista da diretoria mesmo sem alerta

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
const num = (v: any) => { const n = Number(v); return isFinite(n) ? n : 0; };
const r2 = (v: any) => Math.round(num(v) * 100) / 100;
const digitos = (s: any) => String(s == null ? "" : s).replace(/\D/g, "");
const norm = (s: any) => String(s == null ? "" : s).normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/\s+/g, " ").trim();
const recebido = (reg: any) => r2(((reg && reg.pagamentos) || []).reduce((a: number, p: any) =>
  a + ((p && ["__fiado", "__credito", "__cashback", "__sem_custo"].includes(p.formaId)) ? 0 : num(p && p.valor)), 0));
const inativa = (reg: any) => /^cancel|^rascunho|^abandon/.test(String((reg && reg.status) || ""));
function diaDe(reg: any): string {
  const ms = num(reg && reg.criadoEm);
  if (ms > 0) return new Date(ms - 3 * 3600 * 1000).toISOString().slice(0, 10);
  return String((reg && reg.data) || "").slice(0, 10);
}
function mesmoCliente(a: any, b: any): boolean {
  const ta = digitos(a.telefone), tb = digitos(b.telefone);
  if (ta.length >= 8 && ta === tb) return true;
  const na = norm(a.cliente), nb = norm(b.cliente);
  return !!na && na === nb;
}
/** vias criadas no dia (hora do Brasil) — criadoEm é milissegundo em texto de 13 dígitos, então a comparação de texto funciona */
async function criadasNoDia(tabela: string, dia: string): Promise<any[]> {
  const ini = Date.parse(dia + "T00:00:00-03:00"); if (!isFinite(ini)) return [];
  const fim = ini + 24 * 3600 * 1000;
  const { data, error } = await admin.from(tabela).select("id, payload").gte("payload->>criadoEm", String(ini)).lt("payload->>criadoEm", String(fim)).limit(2000);
  if (error) throw error;
  return (data || []).map((r: any) => r.payload).filter(Boolean);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  try {
    const user = await usuarioValido(b.senha);
    if (!user) return json({ error: "não autorizado" }, 401);

    if (b.op === "gemeas") {
      const dia = String(b.dia || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return json({ data: [] });
      const alvo = { cliente: b.cliente, telefone: b.telefone };
      if (!norm(alvo.cliente) && digitos(alvo.telefone).length < 8) return json({ data: [] });
      const tot = num(b.valor), rec = num(b.recebido);
      const [vendas, ordens] = await Promise.all([criadasNoDia("vendas_pdv", dia), criadasNoDia("ordens_servico", dia)]);
      const out: any[] = [];
      const ver = (o: any, tipo: string) => {
        if (!o || o.id === b.id || inativa(o) || o.tipo === "recargaCredito" || o.tipo === "recebimentoFiado") return;
        if (diaDe(o) !== dia || !mesmoCliente(alvo, o)) return;
        const igual = (tot > 0 && Math.abs(tot - num(o.valorTotal)) <= TOL_VALOR) || (rec > 0 && Math.abs(rec - recebido(o)) <= TOL_VALOR);
        out.push({ id: o.id, tipo, codigo: o.codigoVia || String(o.id || "").slice(-8), valor: r2(o.valorTotal), recebido: recebido(o), igual });
      };
      vendas.forEach((v) => ver(v, "venda")); ordens.forEach((o) => ver(o, "pedido"));
      return json({ ok: true, data: out });
    }

    if (user.nivel !== "diretoria") return json({ error: "só a diretoria confere a auditoria de crédito" }, 403);

    if (b.op === "auditoria") {
      const { data, error } = await admin.from("credito_auditoria").select("id, em, cliente_id, cliente_nome, saldo_antes, saldo_depois, delta, movimentos_novos, alertas")
        .is("visto_em", null).order("em", { ascending: false }).limit(300);
      if (error) throw error;
      const lista = (data || []).filter((l: any) => (l.alertas || []).length > 0 || num(l.delta) >= CREDITO_PARA_CONFERIR);
      return json({ ok: true, data: lista, limite: CREDITO_PARA_CONFERIR });
    }
    if (b.op === "visto") {
      const ids = (Array.isArray(b.ids) ? b.ids : []).map((x: any) => Number(x)).filter((x: number) => Number.isFinite(x)).slice(0, 500);
      if (!ids.length) return json({ ok: true, n: 0 });
      const { error } = await admin.from("credito_auditoria").update({ visto_em: new Date().toISOString(), visto_por: user.nome || "" }).in("id", ids).is("visto_em", null);
      if (error) throw error;
      return json({ ok: true, n: ids.length });
    }
    return json({ error: "op inválida" }, 400);
  } catch (e) { console.error(e); return json({ error: String(e) }, 500); }
});
