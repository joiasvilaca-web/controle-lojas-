// disparo-status v1 (29/12, R-408): RETORNO DE ENTREGA do WhatsApp oficial (Meta Cloud API) para os disparos.
// A Meta chama aqui a cada mudança de uma mensagem (enviada, entregue, lida, falhou). A função só GRAVA o retorno em
// disparo_envios (pelo id da mensagem, wamid) e, quando falha o aviso de uma via, anota no histórico de auditoria.
// NÃO envia mensagem a ninguém, não responde cliente, não grava no chat e ignora mensagens recebidas.
// GET = verificação do webhook (hub.verify_token = segredo META_VERIFY_TOKEN). POST = só com a assinatura
// X-Hub-Signature-256 certa (segredo META_APP_SECRET). Sem os segredos salvos, recusa tudo. verify_jwt: false.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.119.0";
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

/* STATUS-CORE (puro; o teste 325 roda este bloco) */
const ORDEM: Record<string, number> = { aceita: 0, enviada: 1, entregue: 2, lida: 3, falhou: 9 };
const MAPA_STATUS: Record<string, string> = { sent: "enviada", delivered: "entregue", read: "lida", failed: "falhou" };
const MOTIVOS: Record<string, string> = {
  "131026": "O WhatsApp não conseguiu entregar: o número não tem WhatsApp, está com o aplicativo desatualizado ou não aceitou os termos.",
  "131049": "A Meta segurou esta mensagem de marketing para este cliente (limite de mensagens de empresas por pessoa).",
  "131042": "Problema de pagamento na conta do WhatsApp na Meta: nenhuma mensagem é entregue até regularizar.",
  "131047": "Passaram mais de 24 horas da última mensagem do cliente (só modelo aprovado pode ser enviado).",
  "131048": "A Meta limitou os envios da conta por suspeita de spam.",
  "131056": "Muitas mensagens para o mesmo número em pouco tempo.",
  "130472": "O número do cliente está em um teste da Meta e não recebe mensagens de marketing.",
  "131031": "A conta do WhatsApp na Meta está bloqueada.",
  "131051": "Tipo de mensagem não aceito.",
};
function resumoStatus(s: any): { wamid: string; status: string; erro: string; em: string } | null {
  if (!s || !s.id) return null;
  const status = MAPA_STATUS[String(s.status || "")]; if (!status) return null;
  let erro = "";
  if (status === "falhou") {
    const e = (Array.isArray(s.errors) && s.errors[0]) || {};
    const cod = String(e.code || "");
    const detalhe = String((e.error_data && e.error_data.details) || e.message || e.title || "").slice(0, 200);
    erro = ((MOTIVOS[cod] || "A Meta não entregou a mensagem.") + (cod ? " (código " + cod + (detalhe ? ": " + detalhe : "") + ")" : "")).slice(0, 400);
  }
  const t = Number(s.timestamp); const em = new Date(t > 0 ? t * 1000 : Date.now()).toISOString();
  return { wamid: String(s.id), status, erro, em };
}
/** O retorno novo só vale se for "mais adiante" que o já gravado (a Meta pode entregar fora de ordem). */
function deveGravar(atual: string | null | undefined, novo: string): boolean {
  const a = ORDEM[String(atual || "aceita")] ?? 0, n = ORDEM[novo] ?? -1;
  if (n < 0) return false;
  if (String(atual || "") === "falhou") return false;
  if (novo === "falhou") return a < ORDEM.entregue;   // entregue/lida não volta a "falhou"
  return n > a;
}
/* FIM STATUS-CORE */

async function segredo(nome: string): Promise<string> {
  const env = Deno.env.get(nome); if (env) return env;
  const { data } = await admin.from("atendimento_segredos").select("valor").eq("chave", nome).maybeSingle();
  return String((data && data.valor) || "");
}
function igual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function assinaturaOk(secret: string, raw: string, header: string | null): Promise<boolean> {
  if (!secret || !header || !header.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  return igual(Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join(""), header.slice(7));
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const tk = await segredo("META_VERIFY_TOKEN");
    if (tk && url.searchParams.get("hub.mode") === "subscribe" && igual(url.searchParams.get("hub.verify_token") || "", tk)) return new Response(url.searchParams.get("hub.challenge") || "", { status: 200 });
    return json({ ok: true, servico: "disparo-status" });
  }
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const raw = await req.text();
  const secret = await segredo("META_APP_SECRET");
  if (!secret) { console.warn("disparo-status recusado: falta o segredo META_APP_SECRET"); return json({ error: "assinatura não configurada" }, 401); }
  if (!(await assinaturaOk(secret, raw, req.headers.get("x-hub-signature-256")))) { console.warn("disparo-status: assinatura inválida"); return json({ error: "assinatura inválida" }, 401); }
  let body: any; try { body = JSON.parse(raw); } catch { return json({ error: "json inválido" }, 400); }
  try {
    if (!body || body.object !== "whatsapp_business_account") return json({ ok: true });
    let gravados = 0, falhas = 0;
    for (const entry of body.entry || []) for (const ch of entry.changes || []) {
      for (const s of ((ch.value || {}).statuses || [])) {
        const r = resumoStatus(s); if (!r) continue;
        const { data: linhas } = await admin.from("disparo_envios").select("id,status,telefone,tipo,registro_id,loja_id").eq("wamid", r.wamid).limit(1);
        const env = linhas && linhas[0]; if (!env) continue;                       // mensagem que não é de disparo (ou anterior a esta função)
        if (!deveGravar(env.status, r.status)) continue;
        await admin.from("disparo_envios").update({ status: r.status, status_em: r.em, erro: r.status === "falhou" ? r.erro : null }).eq("id", env.id);
        gravados++;
        if (r.status === "falhou") {
          falhas++;
          console.error("disparo falhou", env.tipo, "…" + String(env.telefone || "").slice(-4), r.erro);
          if (env.registro_id) {
            try { await admin.from("auditoria_log").insert({ usuario_nome: "SISTEMA", nivel: "sistema", loja_sessao: env.loja_id || null, acao: "via_whatsapp_falhou", modulo: "Envio da via", tabela: env.tipo || "", registro_id: env.registro_id, resumo: `O WhatsApp NÃO entregou a mensagem para …${String(env.telefone || "").slice(-4)}`, detalhe: { canal: "cloud_api", wamid: r.wamid, motivo: r.erro } }); } catch (_) {}
          }
        }
      }
    }
    return json({ ok: true, gravados, falhas });
  } catch (e) { console.error(e); return json({ error: String(e) }, 500); }
});
