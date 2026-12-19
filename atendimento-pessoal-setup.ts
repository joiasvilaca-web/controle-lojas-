// v12 (18/12/2026, R-380): código trazido para o repositório; token lido do banco, nome da instância validado e escapado, debug sem corpo cru da Evolution.
// atendimento-pessoal-setup — cria/conecta a instância Evolution dedicada ao assistente
// pessoal (Minha Agenda dentro do Atendimento) e devolve o QR code pra escanear.
// GET /atendimento-pessoal-setup?t=TOKEN&instancia=assistente_pessoal
// GET .../?t=TOKEN&instancia=...&debug=1 → devolve JSON cru das respostas da Evolution,
// pra diagnosticar quando o QR não aparece.
// GET .../?t=TOKEN&instancia=...&status=1 → verifica o estado atual da conexão.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
// R-380: o token fica em atendimento_segredos (PESSOAL_SETUP_TOKEN), não no código (repositório público)

async function segredos() {
  const out: Record<string, string> = {};
  const { data } = await admin.from("atendimento_segredos").select("chave, valor");
  for (const r of data || []) out[r.chave] = r.valor;
  if (out.EVOLUTION_URL) out.EVOLUTION_URL = out.EVOLUTION_URL.replace(/\/+$/, "");
  return out;
}

function html(body: string) {
  return new Response(
    `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="20"><title>Conectar assistente pessoal</title></head><body style="font-family:sans-serif;text-align:center;padding:40px">${body}</body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}
function json(body: unknown) {
  return new Response(JSON.stringify(body, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8" } });
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  { const { data: tk } = await admin.from("atendimento_segredos").select("valor").eq("chave", "PESSOAL_SETUP_TOKEN").maybeSingle();
    const esperado = (tk && (tk as any).valor) || "";
    if (!esperado || url.searchParams.get("t") !== esperado) return new Response("não autorizado", { status: 401 }); }
  const instancia = url.searchParams.get("instancia") || "assistente_pessoal";
  // R-380: nome de instância só letras minúsculas, números e _ (vai no HTML e na URL da Evolution)
  if (!/^[a-z0-9_]{3,40}$/.test(instancia)) return new Response("instância inválida", { status: 400 });
  const debug = url.searchParams.get("debug") === "1";
  const s = await segredos();
  if (!s.EVOLUTION_URL || !s.EVOLUTION_API_KEY) {
    return debug ? json({ erro: "EVOLUTION_URL/EVOLUTION_API_KEY não configurados" }) : html("<p>EVOLUTION_URL/EVOLUTION_API_KEY não configurados em atendimento_segredos.</p>");
  }
  if (url.searchParams.get("status") === "1") {
    try {
      const r = await fetch(`${s.EVOLUTION_URL}/instance/connectionState/${encodeURIComponent(instancia)}`, { headers: { apikey: s.EVOLUTION_API_KEY } });
      const body = await r.json().catch(() => null);
      const out = { status: r.status, ok: r.ok, body };
      try { await admin.from("atendimento_setup_log").insert({ instancia, diag: { statusCheck: out } }); } catch (_e) { /* ignora */ }
      return json(out);
    } catch (e) { return json({ erro: String(e) }); }
  }
  try {
    let qrcode: string | null = null;
    let status = "";
    const diag: any = { instancia, evolutionUrl: s.EVOLUTION_URL };

    const criar = await fetch(`${s.EVOLUTION_URL}/instance/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: s.EVOLUTION_API_KEY },
      body: JSON.stringify({ instanceName: instancia, qrcode: true, integration: "WHATSAPP-BAILEYS" }),
    });
    const rCriar = await criar.json().catch(() => null);
    diag.create = { status: criar.status, ok: criar.ok, temQr: !!(rCriar && rCriar.qrcode) };   // R-380: sem o corpo cru
    if (criar.ok && rCriar) {
      qrcode = rCriar?.qrcode?.base64 || rCriar?.qrcode?.code || null;
      status = rCriar?.instance?.status || "criada";
    }

    if (!qrcode) {
      const conectar = await fetch(`${s.EVOLUTION_URL}/instance/connect/${encodeURIComponent(instancia)}`, {
        method: "GET",
        headers: { apikey: s.EVOLUTION_API_KEY },
      });
      const rConectar = await conectar.json().catch(() => null);
      diag.connect = { status: conectar.status, ok: conectar.ok, temQr: !!(rConectar && (rConectar.base64 || rConectar.qrcode)) };   // R-380: sem o corpo cru
      if (conectar.ok && rConectar) {
        qrcode = rConectar?.base64 || rConectar?.qrcode?.base64 || null;
        status = rConectar?.instance?.state || status || "aguardando conexão";
      } else {
        try { await admin.from("atendimento_setup_log").insert({ instancia, diag }); } catch (_e) { /* ignora */ }
        return debug ? json(diag) : html(`<p>Não consegui gerar o QR agora (status ${conectar.status}). A instância pode já estar conectada — verifique no painel da Evolution.</p>`);   // R-380: sem o corpo cru da Evolution na página
      }
    }

    diag.qrcodeEncontrado = !!qrcode; diag.status = status;
    try { await admin.from("atendimento_setup_log").insert({ instancia, diag }); } catch (_e) { /* ignora */ }

    if (debug) return json(diag);
    if (!qrcode) return html(`<p>Instância "${instancia}" processada (status: ${status}), mas sem QR — provavelmente já está conectada a um número.</p>`);

    const base64Puro = qrcode.startsWith("data:") ? qrcode.split(",")[1] : qrcode;
    if (url.searchParams.get("img") === "1") {
      const bin = Uint8Array.from(atob(base64Puro), (c) => c.charCodeAt(0));
      return new Response(bin, { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
    }
    const src = `data:image/png;base64,${base64Puro}`;
    return html(`<h2>Escaneie com o WhatsApp do número dedicado</h2><p>Instância: <b>${instancia}</b></p><img src="${src}" style="width:280px;height:280px" /><p style="color:#666">Esta página atualiza a cada 20s até conectar.</p>`);
  } catch (e) {
    try { await admin.from("atendimento_setup_log").insert({ instancia, diag: { erro: String(e) } }); } catch (_e2) { /* ignora */ }
    return debug ? json({ erro: String(e) }) : html(`<p>Erro: ${String(e)}</p>`);
  }
});
