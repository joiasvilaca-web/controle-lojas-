// termo-ouro-ver v1 (27/11/2026, Felipe): ver o termo de ouro de uma via (log de assinatura + PDF + foto do aceite).
// Ops (com sessão do app): ver {viaId} | arquivo {viaId, tipo:'pdf'|'foto'} (devolve o arquivo em base64)
// v2 (18/12/2026, R-380): código trazido para o repositório; fora da gestão, só termos das lojas da pessoa (antes qualquer logado via CPF, foto e endereço de qualquer loja).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
// R-380: lojas que a pessoa pode ver (próprias + loja extra da sessão, igual ao db-gateway)
function lojasDaSessao(u: any, senha: string): string[] {
  const base: string[] = Array.isArray(u.lojas) ? u.lojas.map(String) : [];
  const s = (Array.isArray(u.sessoes) ? u.sessoes : []).find((x: any) => x && x.token === senha);
  const e = s && s.lojaExtra;
  if (e && e.id && Number(e.ate) > Date.now()) base.push(String(e.id));
  return base;
}
const ehGestao = (u: any) => !!u && (u.nivel === "diretoria" || u.nivel === "gerente");
async function tokenDrive(): Promise<string> {
  const { data } = await admin.from("google_contas").select("refresh_token").eq("id", "drive").maybeSingle();
  if (!data || !(data as any).refresh_token) throw new Error("Drive não conectado");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: Deno.env.get("GOOGLE_OAUTH_CLIENT_ID")!, client_secret: Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET")!, refresh_token: (data as any).refresh_token, grant_type: "refresh_token" }) });
  const j = await r.json();
  if (!j.access_token) throw new Error("Drive indisponível");
  return j.access_token as string;
}
function b64(buf: ArrayBuffer): string {
  const u = new Uint8Array(buf); let s = ""; const n = 0x8000;
  for (let i = 0; i < u.length; i += n) s += String.fromCharCode(...u.subarray(i, i + n));
  return btoa(s);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  try {
    const { data: cfg } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
    const senha = String(b?.senha || "");
    const user = ((cfg && (cfg as any).payload && (cfg as any).payload.users) || []).find((u: any) => sessaoValida(u, senha));
    if (!user) return json({ error: "não autorizado" }, 401);
    const viaId = String(b.viaId || "").trim().slice(0, 80);
    if (!viaId) return json({ error: "via obrigatória" }, 400);
    const { data: t } = await admin.from("termos_ouro").select("id,via_id,via_codigo,via_tipo,loja_id,cliente_nome,status,aceite,criado_em,criado_por,pdf_drive_id,pdf_em,foto_drive_id,hash_termo,nota_numero,nota_em,nota_por,dados,tentativas").eq("via_id", viaId).neq("status", "cancelado").order("criado_em", { ascending: false }).limit(1).maybeSingle();
    if (!t) return json({ ok: true, termo: null });
    const x: any = t;
    // R-380: termo de outra loja não aparece fora da gestão (responde como se não existisse)
    if (!ehGestao(user) && x.loja_id && !lojasDaSessao(user, senha).includes(String(x.loja_id))) return json({ ok: true, termo: null });
    if (b.op === "ver") {
      const d = x.dados || {};
      return json({ ok: true, termo: {
        id: x.id, viaCodigo: x.via_codigo, status: x.status, cliente: x.cliente_nome, criadoPor: x.criado_por, criadoEm: x.criado_em,
        envioData: d.envioData || "", envioHora: d.envioHora || "", aceite: x.aceite || null, hash: x.hash_termo || "",
        notaNumero: x.nota_numero || "", notaEm: x.nota_em || null, notaPor: x.nota_por || "", pdfEm: x.pdf_em || null,
        temPdf: !!x.pdf_drive_id, temFoto: !!x.foto_drive_id, pdfLink: x.pdf_drive_id ? "https://drive.google.com/file/d/" + x.pdf_drive_id + "/view" : "", tentativas: x.tentativas || 0,
        itens: Array.isArray(d.itens) ? d.itens : [], total: d.pagamento ? d.pagamento.total : null,
      } });
    }
    if (b.op === "arquivo") {
      const tipo = b.tipo === "foto" ? "foto" : "pdf";
      const id = tipo === "foto" ? x.foto_drive_id : x.pdf_drive_id;
      if (!id) return json({ error: tipo === "foto" ? "não há foto do aceite" : "o PDF ainda não foi gerado" }, 404);
      const tk = await tokenDrive();
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`, { headers: { Authorization: `Bearer ${tk}` } });
      if (!r.ok) return json({ error: "não consegui abrir o arquivo no Drive" }, 502);
      const mime = r.headers.get("content-type") || (tipo === "foto" ? "image/jpeg" : "application/pdf");
      return json({ ok: true, mime, base64: b64(await r.arrayBuffer()) });
    }
    return json({ error: "operação desconhecida" }, 400);
  } catch (e) {
    console.error("termo-ouro-ver", e);
    return json({ error: "Não consegui agora. Tente de novo." }, 500);
  }
});
