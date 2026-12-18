import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const FROM_EMAIL = Deno.env.get("GMAIL_FROM_EMAIL") || "vilacajoias3@gmail.com";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

/**
 * Quem pode chamar esta função:
 * 1) Outra Edge Function nossa, usando a SERVICE_ROLE_KEY no header Authorization
 *    (é assim que funcionario-acesso.ts manda os e-mails de convite/cadastro hoje).
 * 2) Um usuário logado no app, mandando a própria "senha" no corpo da requisição
 *    (mesmo padrão de autenticação usado no resto do sistema).
 * Sem um dos dois, a função recusa — antes disso, QUALQUER UM que soubesse a URL
 * conseguia mandar e-mail pela caixa da loja, de graça, sem estar logado (um "relé
 * de e-mail aberto").
 */
// seg. 17/12: mesma validação de sessão das outras funções (prefixo sess_, validade, bloqueio, várias sessões)
function sessoesVivas(u: any): any[] { const agora = Date.now(); return (Array.isArray(u.sessoes) ? u.sessoes : []).filter((s: any) => s && s.token && (!s.exp || Number(s.exp) > agora)); }
function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_")) return false;
  if (u.bloqueado) return false;
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > Date.now())) return true;
  return sessoesVivas(u).some((s: any) => s.token === senha);
}
// R-380: devolve QUEM chamou (para registrar na auditoria e limitar envios), não só sim/não
async function chamadaAutorizada(req: Request, senhaDoCorpo: string | undefined): Promise<any> {
  const authHeader = req.headers.get("Authorization") || "";
  if (authHeader === `Bearer ${SERVICE_ROLE_KEY}`) return { sistema: true, nome: "SISTEMA", nivel: "sistema" };
  if (!senhaDoCorpo) return null;
  const { data, error } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
  if (error || !data) return null;
  const users = (data.payload && data.payload.users) || [];
  return users.find((u: any) => sessaoValida(u, senhaDoCorpo)) || null;
}
// R-380: limite por pessoa e por hora — campanha do Marketing manda em lote, então é folgado (a própria conta Gmail limita ~2000/dia)
const limiteEmailsHora = (u: any) => (u && (u.nivel === "diretoria" || u.nivel === "gerente")) ? 1500 : 300;

async function getAccessToken(): Promise<string> {
  const clientId = Deno.env.get("GOOGLE_OAUTH_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET");
  const refreshToken = Deno.env.get("GMAIL_REFRESH_TOKEN");
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Credenciais do Gmail nao configuradas (GOOGLE_OAUTH_CLIENT_ID/SECRET/GMAIL_REFRESH_TOKEN)");
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const tokenData = await tokenRes.json();
  if (!tokenData.access_token) {
    throw new Error("Falha ao renovar access token do Gmail: " + JSON.stringify(tokenData));
  }
  return tokenData.access_token as string;
}

function base64EncodeUtf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64UrlEncodeUtf8(str: string): string {
  return base64EncodeUtf8(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function buildRawMessage(from: string, to: string, subject: string, body: string): string {
  const encodedSubject = `=?UTF-8?B?${base64EncodeUtf8(subject)}?=`;
  const message = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${encodedSubject}`,
    `MIME-Version: 1.0`,
    `Content-Type: text/plain; charset="UTF-8"`,
    `Content-Transfer-Encoding: 8bit`,
    ``,
    body,
  ].join("\r\n");
  return base64UrlEncodeUtf8(message);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { to, subject, body, senha } = await req.json();
    const quem = await chamadaAutorizada(req, senha);
    if (!quem) {
      return new Response(JSON.stringify({ error: "não autorizado" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!to || !subject || !body) {
      return new Response(JSON.stringify({ error: "to, subject e body sao obrigatorios" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // seg. 17/12 (R-369): destinatário só e-mail(s) válido(s), sem quebra de linha (antes dava para injetar cabeçalhos)
    const toStr = String(to);
    const lista = toStr.split(",").map((x) => x.trim()).filter(Boolean);
    if (/[\r\n]/.test(toStr) || /[\r\n]/.test(String(subject)) || !lista.length || lista.length > 10 || lista.some((x) => !/^[^@\s<>"',;]+@[^@\s<>"',;]+\.[^@\s<>"',;]+$/.test(x))) {
      return new Response(JSON.stringify({ error: "destinatário inválido" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    // R-380: limite por pessoa e registro na auditoria de todo e-mail enviado pela conta da loja
    if (!quem.sistema) {
      const { count } = await admin.from("auditoria_log").select("id", { count: "exact", head: true }).eq("acao", "email_enviado").eq("usuario_id", String(quem.id || "")).gte("em", new Date(Date.now() - 3600e3).toISOString());
      if ((count || 0) >= limiteEmailsHora(quem)) return new Response(JSON.stringify({ error: "Limite de e-mails por hora atingido. Tente de novo mais tarde." }), { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const accessToken = await getAccessToken();
    const raw = buildRawMessage(FROM_EMAIL, lista.join(", "), String(subject), String(body));

    const sendRes = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ raw }),
      },
    );
    const sendData = await sendRes.json();
    if (!sendRes.ok || !sendData.id) {
      throw new Error("Falha ao enviar e-mail: " + JSON.stringify(sendData));
    }

    try { await admin.from("auditoria_log").insert({ usuario_id: quem.sistema ? null : String(quem.id || ""), usuario_nome: quem.nome || "", nivel: quem.nivel || "", acao: "email_enviado", modulo: "E-mail", tabela: "", registro_id: String(sendData.id), resumo: `Enviou e-mail para ${lista.length} destinatário(s): ${String(subject).slice(0, 120)}`, detalhe: { para: lista, assunto: String(subject).slice(0, 200) } }); } catch (_) { /* auditoria não trava o envio */ }
    return new Response(JSON.stringify({ success: true, messageId: sendData.id }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
