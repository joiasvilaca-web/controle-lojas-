// promo-rotulo v1 (10/12/2026, R-221) — ETIQUETA DOS CORREIOS PRONTA PARA IMPRIMIR (PDF no formato oficial) do pedido da Promoção.
// Usa o código de objeto já gerado (pré-postagem). Fluxo oficial dos Correios (assíncrono): pede o rótulo → recebe um recibo → baixa o PDF.
// Sessão sess_… de gerente/diretoria. Mesmas credenciais dos Correios da Promoção/Serviço On Line. Não altera o pedido.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { PDFDocument } from "npm:pdf-lib@1.17.1";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const txt = (v: any, n = 200) => String(v ?? "").trim().slice(0, n);
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
const CORREIOS_REFORMA: Record<string, string> = { correios_usuario: "correiosUsuario", correios_codigo_acesso: "correiosCodigoAcesso", correios_cartao_postagem: "correiosCartao" };
async function segredo(chave: string): Promise<string> {
  const { data } = await admin.from("site_segredos").select("valor").eq("chave", chave).maybeSingle();
  if (data && data.valor) return data.valor;
  if (CORREIOS_REFORMA[chave]) { const { data: r } = await admin.from("reforma_config").select("payload").eq("id", "segredos").maybeSingle(); return (r && r.payload && r.payload[CORREIOS_REFORMA[chave]]) || ""; }
  return "";
}
async function correiosToken(): Promise<string> {
  const usuario = await segredo("correios_usuario"), codigo = await segredo("correios_codigo_acesso"), cartao = await segredo("correios_cartao_postagem");
  if (!usuario || !codigo || !cartao) throw new Error("Envio pelos Correios ainda não configurado.");
  const r = await fetch("https://api.correios.com.br/token/v1/autentica/cartaopostagem", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Basic " + btoa(usuario + ":" + codigo) }, body: JSON.stringify({ numero: cartao }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.token) throw new Error("Correios recusou o acesso: " + (j.msgs || j.message || r.status));
  return j.token;
}

// R-292: um PDF só com as etiquetas de vários objetos (lotes de 30, juntados com pdf-lib)
async function rotuloPdf(token: string, usuario: string, cartao: string, codigos: string[], layout: string): Promise<string> {
  const H = { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json" };
  const r1 = await fetch("https://api.correios.com.br/prepostagem/v1/prepostagens/rotulo/assincrono/pdf", { method: "POST", headers: H,
    body: JSON.stringify({ idCorreios: usuario, numeroCartaoPostagem: cartao, codigosObjeto: codigos, tipoRotulo: "P", formatoRotulo: "ET", layoutImpressao: layout }) });
  const j1 = await r1.json().catch(() => ({})); const recibo = j1 && (j1.idRecibo || j1.recibo);
  if (!r1.ok || !recibo) throw new Error("Correios não gerou o lote: " + JSON.stringify(j1.msgs || j1).slice(0, 300));
  let ultimo: any = null;
  for (let i = 0; i < 12; i++) {
    await espera(i === 0 ? 1500 : 2000);
    const r2 = await fetch("https://api.correios.com.br/prepostagem/v1/prepostagens/rotulo/download/assincrono/" + encodeURIComponent(String(recibo)), { headers: { Authorization: "Bearer " + token, Accept: "application/json" } });
    const j2 = await r2.json().catch(() => ({}));
    if (r2.ok && j2 && j2.dados) return j2.dados;
    ultimo = j2;
  }
  throw new Error("Os Correios ainda preparam o PDF do lote. Tente de novo. " + JSON.stringify((ultimo && (ultimo.msgs || ultimo)) || "").slice(0, 160));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  try {
    const b = await req.json().catch(() => ({}));
    const { data: cf } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
    const user = ((cf && cf.payload && cf.payload.users) || []).find((u: any) => sessaoValida(u, String(b.senha || "")));
    if (!user) return json({ error: "Sessão inválida ou expirada." }, 401);
    if (!(user.nivel === "diretoria" || user.nivel === "gerente")) return json({ error: "Só a gestão imprime etiqueta." }, 403);
    if (b.lote) {   // R-292: todas as etiquetas dos pedidos da Promoção já com rastreio, ainda não postados, num PDF só
      const layoutL = ["PADRAO", "LINEAR_100_80", "LINEAR_100_150"].includes(String(b.layout)) ? String(b.layout) : "LINEAR_100_150";
      const { data: ps } = await admin.from("site_pedidos").select("numero,envio,status").eq("origem", "promo").in("status", ["pago", "conferido", "separado"]).order("numero");
      const lista = (ps || []).filter((x: any) => (x.envio || {}).tipo === "correios" && (x.envio || {}).codigoRastreio);
      if (!lista.length) return json({ error: "Nenhum pedido da Promoção com etiqueta para imprimir." }, 400);
      const token = await correiosToken(), cartao = await segredo("correios_cartao_postagem"), usuario = await segredo("correios_usuario");
      const out = await PDFDocument.create();
      for (let i = 0; i < lista.length; i += 30) {
        const bin = atob(await rotuloPdf(token, usuario, cartao, lista.slice(i, i + 30).map((x: any) => x.envio.codigoRastreio), layoutL));
        const u8 = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
        const src = await PDFDocument.load(u8); const pgs = await out.copyPages(src, src.getPageIndices()); pgs.forEach((pg) => out.addPage(pg));
      }
      const bytes = await out.save(); let s = ""; for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
      return json({ ok: true, nome: "etiquetas-promocao.pdf", base64: btoa(s), total: lista.length, paginas: out.getPageCount(), numeros: lista.map((x: any) => x.numero), layout: layoutL });
    }
    const { data: p } = await admin.from("site_pedidos").select("id,numero,envio,devolucao").eq("id", txt(b.id, 60)).eq("origem", "promo").maybeSingle();
    if (!p) return json({ error: "Pedido não encontrado." }, 404);
    const codigo = txt(b.alvo === "devolucao" ? (((p as any).devolucao || {}).envioDevolucao || {}).codigoRastreio : (p.envio || {}).codigoRastreio, 30);   // R-226: alvo "devolucao" = etiqueta da peça voltando ao cliente
    if (!codigo) return json({ error: "Este pedido ainda não tem código de rastreio. Gere a etiqueta primeiro." }, 400);
    const layout = ["PADRAO", "LINEAR_100_80", "LINEAR_100_150"].includes(String(b.layout)) ? String(b.layout) : "PADRAO";
    const token = await correiosToken(), cartao = await segredo("correios_cartao_postagem"), usuario = await segredo("correios_usuario");
    const H = { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json" };
    // 1) pede o rótulo (assíncrono) → recibo
    const r1 = await fetch("https://api.correios.com.br/prepostagem/v1/prepostagens/rotulo/assincrono/pdf", { method: "POST", headers: H,
      body: JSON.stringify({ idCorreios: usuario, numeroCartaoPostagem: cartao, codigosObjeto: [codigo], tipoRotulo: "P", formatoRotulo: "ET", layoutImpressao: layout }) });
    const j1 = await r1.json().catch(() => ({}));
    const recibo = j1 && (j1.idRecibo || j1.recibo);
    if (!r1.ok || !recibo) return json({ error: "Correios não gerou a etiqueta em PDF: " + JSON.stringify(j1.msgs || j1).slice(0, 300) }, 400);
    // 2) baixa o PDF (o recibo leva alguns segundos)
    let ultimo: any = null;
    for (let i = 0; i < 8; i++) {
      await espera(i === 0 ? 1200 : 1800);
      const r2 = await fetch("https://api.correios.com.br/prepostagem/v1/prepostagens/rotulo/download/assincrono/" + encodeURIComponent(String(recibo)), { headers: { Authorization: "Bearer " + token, Accept: "application/json" } });
      const j2 = await r2.json().catch(() => ({}));
      if (r2.ok && j2 && j2.dados) return json({ ok: true, nome: j2.nome || ("etiqueta-" + codigo + ".pdf"), base64: j2.dados, codigo, layout });
      ultimo = j2;
    }
    return json({ error: "Os Correios ainda estão preparando o PDF. Tente de novo em alguns segundos. " + JSON.stringify((ultimo && (ultimo.msgs || ultimo)) || "").slice(0, 200) }, 202);
  } catch (e) { console.error(e); return json({ error: String((e as any)?.message || e) }, 500); }
});
