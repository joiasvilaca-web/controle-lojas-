// provador-api v4 — v4: detectar devolve usada (joia na pessoa x solta) e config devolve videos de orientação (R-201)
// provador-api v3 — v3: limite 5 por pessoa/dia, teto 50/dia, config devolve as provas restantes da pessoa
// provador-api v2 — v2: link do Instagram (embed + agente do Facebook), op detectar (acha as joias da foto; a pessoa escolhe uma)
// provador-api v1 — API PÚBLICA do Provador de joias (vilaca.app/provador). Sem login; chamada com a chave anônima (verify_jwt ligado).
// Substitui o app antigo do AI Studio (run.app). A chave do Gemini fica só aqui no servidor (GEMINI_API_KEY).
//
// REGRA (R-182): a foto da pessoa só é usada para gerar a prova e NUNCA é gravada (nem no banco, nem no Drive, nem em log).
// Custo: cada prova gera 1 imagem paga no Gemini. Por isso: chave liga/desliga + limite por aparelho/IP + teto diário geral.
//
// Ops: config · detectar { foto } · buscarLink { url } · provar { joia:{base64,mime}, pessoa:{base64,mime}, tipo }
// Config editável: site_config id "provador" (payload). Contagem do dia: site_config id "provador_usos".
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

// ───── configuração ─────
const PADRAO = {
  ligado: false,            // começa DESLIGADO: só liga quando o Felipe mandar ("liga o provador")
  limitePorIp: 5,           // provas por aparelho/IP por dia
  tetoDia: 50,              // provas no total por dia (trava de custo)
  whatsapp: "",             // número do botão "Quero essa joia" (só dígitos, com 55)
  hostsSite: ["vilacajoias.com.br", "www.vilacajoias.com.br", "vilaca.app"],
};
const TIPOS: Record<string, string> = {
  colar: "a necklace/pendant chain. Place it around the neck, resting naturally on the collarbone/chest, following the neckline",
  brinco: "earrings. Place them on the earlobes (both ears if visible), correct scale for a real ear",
  anel: "a ring. Place it on a finger (ring finger if the hand is visible), wrapping around the finger with correct perspective",
  pulseira: "a bracelet. Place it around the wrist, wrapping naturally",
  piercing: "a piercing. Place it on the most suitable visible spot (ear cartilage, nose or lip) at real size",
  relogio: "a wristwatch. Place it on the wrist with the dial facing the camera",
};
let cacheCfg: { t: number; cfg: typeof PADRAO } | null = null;
async function config() {
  if (cacheCfg && Date.now() - cacheCfg.t < 60_000) return cacheCfg.cfg;
  const { data } = await sb.from("site_config").select("payload").eq("id", "provador").maybeSingle();
  const cfg = { ...PADRAO, ...((data && data.payload) || {}) };
  cacheCfg = { t: Date.now(), cfg };
  return cfg;
}

// ───── limites (custo) ─────
const hoje = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10); // dia de Brasília
async function hashIp(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sem-ip";
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + "|provador|" + hoje()));
  return Array.from(new Uint8Array(d)).slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function lerUsos() {
  const { data } = await sb.from("site_config").select("payload").eq("id", "provador_usos").maybeSingle();
  const p = (data && data.payload) || {};
  return p.dia === hoje() ? p : { dia: hoje(), total: 0, falhas: 0, porIp: {} };
}
async function gravarUsos(p: any) {
  await sb.from("site_config").upsert({ id: "provador_usos", payload: p, updated_at: new Date().toISOString() });
}

// ───── busca da foto da joia por link (Instagram ou site) ─────
const HOSTS_IMAGEM = [/\.cdninstagram\.com$/, /\.fbcdn\.net$/, /(^|\.)tcdn\.com\.br$/, /(^|\.)vilacajoias\.com\.br$/, /(^|\.)vilaca\.app$/, /\.supabase\.co$/, /(^|\.)googleusercontent\.com$/];
const ehInstagram = (h: string) => h === "instagram.com" || h === "www.instagram.com";
function urlSegura(s: string): URL | null {
  try {
    const u = new URL(String(s || "").trim());
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    if (/^[\d.]+$|^\[|localhost/i.test(u.hostname)) return null; // nada de IP direto ou rede interna
    return u;
  } catch { return null; }
}
const UA = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Mobile Safari/537.36";
function meta(html: string, prop: string) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${prop}["']`, "i");
  const m = html.match(re);
  return m ? (m[1] || m[2]).replace(/&amp;/g, "&") : "";
}
const UA_FB = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";
async function pegarHtml(url: string, ua: string) {
  const r = await fetch(url, { headers: { "User-Agent": ua, "Accept-Language": "pt-BR,pt;q=0.9", "Accept": "text/html,*/*" }, redirect: "follow", signal: AbortSignal.timeout(9000) });
  return { status: r.status, url: r.url, html: (await r.text()).slice(0, 900_000) };
}
const decodeHtml = (x: string) => x.replace(/&amp;/g, "&").replace(/&#x2F;/g, "/").replace(/&#39;/g, "'").replace(/\\u0026/g, "&").replace(/\\\//g, "/");
/** Instagram: tenta a página "embed" (abre sem login) e depois a página normal com o agente do Facebook. */
async function imagemDoInstagram(u: URL): Promise<{ img: string; titulo: string } | null> {
  const m = u.pathname.match(/\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
  const tentativas: Array<() => Promise<{ img: string; titulo: string } | null>> = [];
  if (m) {
    const tipo = m[1] === "reels" ? "reel" : m[1];
    tentativas.push(async () => {
      const r = await pegarHtml(`https://www.instagram.com/${tipo}/${m[2]}/embed/captioned/`, UA);
      const a = r.html.match(/class="EmbeddedMediaImage"[^>]*src="([^"]+)"/) || r.html.match(/<img[^>]+src="(https:[^"]*(?:cdninstagram|fbcdn)[^"]*)"[^>]*class="EmbeddedMediaImage"/);
      const v = r.html.match(/"display_url"\s*:\s*"([^"]+)"/) || r.html.match(/"thumbnail_src"\s*:\s*"([^"]+)"/);
      const x = (a && a[1]) || (v && v[1]);
      return x ? { img: decodeHtml(x), titulo: "" } : null;
    });
  }
  tentativas.push(async () => {
    const r = await pegarHtml(u.toString(), UA_FB);
    const og = meta(r.html, "og:image");
    return og ? { img: decodeHtml(og), titulo: meta(r.html, "og:title").slice(0, 120) } : null;
  });
  tentativas.push(async () => {
    const r = await pegarHtml(u.toString(), UA);
    const og = meta(r.html, "og:image");
    return og ? { img: decodeHtml(og), titulo: meta(r.html, "og:title").slice(0, 120) } : null;
  });
  for (const t of tentativas) { try { const x = await t(); if (x) return x; } catch (e) { console.error("instagram:", String(e).slice(0, 120)); } }
  return null;
}

async function baixarImagem(url: URL): Promise<{ base64: string; mime: string }> {
  if (!HOSTS_IMAGEM.some((r) => r.test(url.hostname))) throw new Error("host de imagem não permitido");
  const r = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow" });
  const mime = (r.headers.get("content-type") || "").split(";")[0];
  if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error("não é imagem");
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf.length > 6_000_000) throw new Error("imagem grande demais");
  return { base64: b64(buf), mime };
}
function b64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// ───── Gemini ─────
async function gerarProva(joia: any, pessoa: any, tipo: string, medidaCm = 0) {
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new Error("GEMINI_API_KEY ausente");
  const modelo = Deno.env.get("GEMINI_PROVADOR_MODEL") || Deno.env.get("GEMINI_IMAGE_MODEL") || "gemini-2.5-flash-image";
  const prompt =
    `Virtual jewelry try-on for a jewelry store. Image 1 is the JEWELRY product photo. Image 2 is the CUSTOMER photo.\n` +
    `Edit image 2 so the customer is wearing exactly the jewelry from image 1, which is ${TIPOS[tipo]}.\n` +
    `Rules: keep the customer's face, identity, skin, hair, clothes, pose, background and lighting unchanged. ` +
    (medidaCm > 0 ? `The real jewelry measures about ${medidaCm} cm along the measured dimension: use this real size to scale it correctly on the customer.\n` : "") +
    `Copy the jewelry faithfully (same design, metal color, stones, proportions); do not invent a different piece. ` +
    `Realistic scale, shadows and reflections matching the photo's light. Photorealistic, no text, no watermark, no extra people.`;
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ parts: [
        { text: prompt },
        { inline_data: { mime_type: joia.mime, data: joia.base64 } },
        { inline_data: { mime_type: pessoa.mime, data: pessoa.base64 } },
      ] }],
      generationConfig: { responseModalities: ["IMAGE"] },
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("gemini " + r.status + ": " + JSON.stringify(d).slice(0, 200));
  const parts = d?.candidates?.[0]?.content?.parts || [];
  const img = parts.find((p: any) => p.inlineData || p.inline_data);
  const inl = img && (img.inlineData || img.inline_data);
  if (!inl || !inl.data) throw new Error("sem imagem (" + (d?.candidates?.[0]?.finishReason || "?") + ")");
  return { base64: inl.data as string, mime: (inl.mimeType || inl.mime_type || "image/png") as string };
}


// ───── identifica as joias da foto (uma ou várias) ─────
const TIPOS_ENUM = Object.keys(TIPOS);
async function detectarJoias(foto: any) {
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new Error("GEMINI_API_KEY ausente");
  const modelo = Deno.env.get("GEMINI_VISION_MODEL") || Deno.env.get("GEMINI_TEXT_MODEL") || "gemini-flash-latest";
  const prompt = `Esta é a foto (ou capa de vídeo) de um anúncio de joalheria. Liste cada JOIA diferente que aparece (colar/pingente/corrente, brinco, anel, pulseira, piercing, relógio). ` +
    `Para cada uma devolva: "tipo" (um de: ${TIPOS_ENUM.join(", ")}), "nome" (curto, em português, ex.: "Brinco argola dourado"), "box" [ymin,xmin,ymax,xmax] em escala 0-1000 ao redor da joia. ` +
    `Se a joia estiver sendo usada por uma pessoa, a caixa deve cobrir só a joia (com pequena margem). Se um par de brincos aparece, é UM item. Máximo 8 itens. Se não houver joia, devolva lista vazia. Também devolva "usada": true se a joia está sendo usada por uma pessoa (no dedo, na orelha, no pescoço, no pulso) ou false se está solta/sozinha (produto, fundo liso ou fundo de vitrine). Responda só o JSON: [{"tipo":"","nome":"","box":[0,0,0,0],"usada":false}]`;
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
    method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: foto.mime, data: foto.base64 } }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.1 } }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("gemini " + r.status);
  const t = d?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "[]";
  let lista: any[] = [];
  try { lista = JSON.parse(t.replace(/^```json|```$/g, "").trim()); } catch { lista = []; }
  return (Array.isArray(lista) ? lista : []).slice(0, 8).map((x: any) => {
    const b = Array.isArray(x.box) ? x.box.map((n: any) => Math.max(0, Math.min(1000, Number(n) || 0))) : [0, 0, 1000, 1000];
    const tipo = TIPOS[String(x.tipo)] ? String(x.tipo) : "";
    return { tipo, usada: x.usada === true, nome: String(x.nome || "Joia").slice(0, 50), box: b.length === 4 && b[2] > b[0] && b[3] > b[1] ? b : [0, 0, 1000, 1000] };
  });
}

// R-201: vídeos de orientação (um por tipo + "geral"), colados na config (site_config "provador" → videos). Só https.
const videosSeguros = (c: any) => {
  const o: Record<string, string> = {}, v = (c && c.videos) || {};
  for (const k of ["geral", ...Object.keys(TIPOS)]) { const u = String(v[k] || ""); if (/^https:\/\/[^\s"'<>]+$/i.test(u)) o[k] = u; }
  return o;
};
const fotoValida = (f: any) =>
  f && typeof f.base64 === "string" && /^image\/(jpeg|png|webp)$/.test(String(f.mime)) &&
  f.base64.length > 1000 && f.base64.length < 5_500_000; // ~4 MB (o navegador já reduz para 1280 px)

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);
  let body: any = {};
  try { body = await req.json(); } catch { return json({ error: "Pedido inválido" }, 400); }
  const op = String(body.op || ""), p = body.params || {};
  try {
    const cfg = await config();

    if (op === "config") {
      const u = await lerUsos(); const hh = await hashIp(req); const lim = Number(cfg.limitePorIp);
      return json({ ok: true, ligado: !!cfg.ligado, whatsapp: String(cfg.whatsapp || "").replace(/\D/g, ""), tipos: Object.keys(TIPOS), limite: lim, restantes: Math.max(0, lim - (u.porIp[hh] || 0)), esgotadoHoje: u.total >= Number(cfg.tetoDia), videos: videosSeguros(cfg) });
    }

    if (op === "buscarLink") {
      const u = urlSegura(p.url);
      const erro = "Não conseguimos abrir esse link. Tire um print da joia e envie como foto.";
      if (!u) return json({ error: "Link inválido. Cole o link do post do Instagram ou do produto no site." }, 400);
      const host = u.hostname.toLowerCase();
      if (!ehInstagram(host) && !(cfg.hostsSite || []).includes(host)) {
        return json({ error: "Aceitamos links do Instagram ou do site Vilaça Joias." }, 400);
      }
      try {
        // Imagem direta do site
        if (/\.(jpe?g|png|webp)$/i.test(u.pathname)) return json({ ok: true, foto: await baixarImagem(u), titulo: "" });
        if (ehInstagram(host)) {
          const x = await imagemDoInstagram(u);
          const iu = x && urlSegura(x.img);
          if (!iu) return json({ error: "O Instagram não deixou abrir esse post. Tire um print da joia e envie como foto.", motivo: "instagram-sem-imagem" }, 422);
          return json({ ok: true, foto: await baixarImagem(iu), titulo: x!.titulo });
        }
        const r = await pegarHtml(u.toString(), UA);
        const fim = new URL(r.url);
        if (!(cfg.hostsSite || []).includes(fim.hostname)) return json({ error: erro }, 422);
        const og = meta(r.html, "og:image");
        const img = og && urlSegura(new URL(decodeHtml(og), fim).toString());
        if (!img) return json({ error: erro, motivo: "sem-og-image" }, 422);
        const titulo = meta(r.html, "og:title").slice(0, 120);
        return json({ ok: true, foto: await baixarImagem(img), titulo });
      } catch (e) {
        console.error("buscarLink:", String(e));
        return json({ error: erro, motivo: String(e).slice(0, 80) }, 422);
      }
    }

    if (op === "detectar") {
      if (!cfg.ligado) return json({ error: "O provador está em manutenção." }, 503);
      if (!fotoValida(p.foto)) return json({ error: "Foto inválida." }, 400);
      const usos = await lerUsos(); const h = await hashIp(req);
      usos.detectar = usos.detectar || {};
      if ((usos.detectar[h] || 0) >= 30) return json({ ok: true, joias: [] }); // sem erro: a pessoa escolhe o tipo na mão
      usos.detectar[h] = (usos.detectar[h] || 0) + 1; await gravarUsos(usos);
      try { return json({ ok: true, joias: await detectarJoias(p.foto) }); }
      catch (e) { console.error("detectar:", String(e).slice(0, 120)); return json({ ok: true, joias: [] }); }
    }

    if (op === "provar") {
      if (!cfg.ligado) return json({ error: "O provador está em manutenção. Volte mais tarde." }, 503);
      const tipo = String(p.tipo || "");
      if (!TIPOS[tipo]) return json({ error: "Escolha o tipo da joia." }, 400);
      if (!fotoValida(p.joia) || !fotoValida(p.pessoa)) return json({ error: "Envie a foto da joia e a sua foto (JPG ou PNG)." }, 400);

      const usos = await lerUsos();
      const h = await hashIp(req);
      if (usos.total >= Number(cfg.tetoDia)) return json({ error: "O provador atingiu o limite de hoje. Volte amanhã!" }, 429);
      if ((usos.porIp[h] || 0) >= Number(cfg.limitePorIp)) return json({ error: `Você já fez ${cfg.limitePorIp} provas hoje. Volte amanhã!` }, 429);
      // reserva a vaga antes de chamar a IA (evita estourar o teto com pedidos simultâneos)
      usos.total++; usos.porIp[h] = (usos.porIp[h] || 0) + 1;
      await gravarUsos(usos);

      try {
        const medida = Number(p.medidaCm); const foto = await gerarProva(p.joia, p.pessoa, tipo, isFinite(medida) && medida > 0 && medida < 100 ? Math.round(medida * 10) / 10 : 0);
        return json({ ok: true, foto, restantes: Math.max(0, Number(cfg.limitePorIp) - usos.porIp[h]) });
      } catch (e) {
        console.error("provar:", String(e)); // nunca logar as fotos
        const u2 = await lerUsos(); // devolve a vaga: falha não conta para o cliente
        u2.total = Math.max(0, u2.total - 1); u2.porIp[h] = Math.max(0, (u2.porIp[h] || 1) - 1); u2.falhas = (u2.falhas || 0) + 1;
        await gravarUsos(u2);
        return json({ error: "Não conseguimos gerar a prova agora. Tente outra foto (rosto/mão bem iluminados e de frente)." }, 502);
      }
    }

    return json({ error: "Operação desconhecida" }, 400);
  } catch (e) {
    console.error("provador-api:", String(e));
    return json({ error: "Erro temporário. Tente de novo." }, 500);
  }
});
