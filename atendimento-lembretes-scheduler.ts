// v8 (18/12/2026, R-380): código trazido para o repositório; token do cron lido do banco.
// atendimento-lembretes-scheduler — roda a cada minuto (pg_cron) e dispara por
// WhatsApp (instância "assistente_pessoal") todo lembrete vencido de quem já
// cadastrou telefone. Recorrente: reagenda pro próximo ciclo. Avulso: marca enviado.
// Protegido por token no header (não é chamada pelo front).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
// R-380: o token fica em atendimento_segredos (LEMBRETES_CRON_TOKEN), não no código (repositório público)
const INSTANCIA = "assistente_pessoal";
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

async function segredos() {
  const out: Record<string, string> = {};
  const { data } = await admin.from("atendimento_segredos").select("chave, valor");
  for (const r of data || []) out[r.chave] = r.valor;
  if (out.EVOLUTION_URL) out.EVOLUTION_URL = out.EVOLUTION_URL.replace(/\/+$/, "");
  return out;
}

async function enviarWhatsApp(telefone: string, texto: string): Promise<boolean> {
  const s = await segredos();
  if (!s.EVOLUTION_URL || !s.EVOLUTION_API_KEY) return false;
  try {
    const res = await fetch(`${s.EVOLUTION_URL}/message/sendText/${encodeURIComponent(INSTANCIA)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: s.EVOLUTION_API_KEY },
      body: JSON.stringify({ number: telefone, text: texto }),
    });
    if (!res.ok) { console.error("sendText", res.status, await res.text().catch(() => "")); return false; }
    return true;
  } catch (e) { console.error("enviarWhatsApp", e); return false; }
}

function proximaData(atual: string, recorrencia: string): string {
  const d = new Date(atual);
  if (recorrencia === "diaria") d.setDate(d.getDate() + 1);
  else if (recorrencia === "semanal") d.setDate(d.getDate() + 7);
  else if (recorrencia === "mensal") d.setMonth(d.getMonth() + 1);
  return d.toISOString();
}

Deno.serve(async (req: Request) => {
  { const { data: tk } = await admin.from("atendimento_segredos").select("valor").eq("chave", "LEMBRETES_CRON_TOKEN").maybeSingle();
    const esperado = (tk && (tk as any).valor) || "";
    if (!esperado || req.headers.get("x-cron-token") !== esperado) return json({ error: "não autorizado" }, 401); }
  try {
    const agora = new Date().toISOString();
    const { data: devidos, error } = await admin
      .from("atendimento_lembretes")
      .select("id, numero_formatado, descricao, recorrencia, disparar_em, usuario_id, atendimento_pessoal_usuarios(telefone, nome)")
      .eq("status", "pendente")
      .lte("disparar_em", agora)
      .limit(200);
    if (error) throw error;

    let enviados = 0, semTelefone = 0, falhas = 0;
    for (const l of devidos || []) {
      const u: any = (l as any).atendimento_pessoal_usuarios;
      if (!u || !u.telefone) { semTelefone++; continue; }
      const texto = `⏰ Lembrete ${l.numero_formatado}: ${l.descricao}`;
      const ok = await enviarWhatsApp(u.telefone, texto);
      if (!ok) { falhas++; continue; }
      enviados++;
      if (l.recorrencia && l.recorrencia !== "nenhuma") {
        await admin.from("atendimento_lembretes").update({ disparar_em: proximaData(l.disparar_em, l.recorrencia), updated_at: new Date().toISOString() }).eq("id", l.id);
      } else {
        await admin.from("atendimento_lembretes").update({ status: "enviado", updated_at: new Date().toISOString() }).eq("id", l.id);
      }
    }
    return json({ ok: true, verificados: (devidos || []).length, enviados, semTelefone, falhas });
  } catch (e) { console.error(e); return json({ error: String(e) }, 500); }
});
