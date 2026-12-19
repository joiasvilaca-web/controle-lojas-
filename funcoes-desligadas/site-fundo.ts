// CÓPIA do site-fundo v9 como estava no ar até 18/12/2026 (R-383: desligado; no ar ficou site-fundo.ts da raiz, que responde 410).
// Para religar: publicar ESTE arquivo de novo como a função site-fundo (verify_jwt false). Não tem senha no código (o token fica em site_segredos).
// site-fundo — ferramenta temporária: deixa o fundo das fotos dos produtos branco (sem alterar a peça).
// Protegida por token guardado em site_segredos (FUNDO_TOKEN). Original sempre preservado.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { Image, decode } from "https://deno.land/x/imagescript@1.3.0/mod.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

const dist = (r: number, g: number, b: number, R: number, G: number, B: number) => Math.max(Math.abs(r - R), Math.abs(g - G), Math.abs(b - B));

function analisar(img: Image) {
  const W = img.width, H = img.height, d = img.bitmap; // RGBA
  const px = (x: number, y: number) => { const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const amostras: number[][] = [];
  for (let k = 0; k < 40; k++) {
    const t = Math.floor((k / 40) * W), u = Math.floor((k / 40) * H);
    amostras.push(px(t, 0), px(t, H - 1), px(0, u), px(W - 1, u));
  }
  const med = [0, 1, 2].map((c) => Math.round(amostras.reduce((a, p) => a + p[c], 0) / amostras.length));
  const desvio = Math.round(amostras.reduce((a, p) => a + dist(p[0], p[1], p[2], med[0], med[1], med[2]), 0) / amostras.length);
  return { W, H, fundo: med, desvio };
}

// Remove o fundo ligado às bordas (flood fill) e pinta de branco, com borda suavizada.
function branquear(img: Image, tol: number) {
  const { W, H, fundo } = analisar(img); const d = img.bitmap;
  const [R, G, B] = fundo;
  const marca = new Uint8Array(W * H); // 1 = fundo
  const pilha: number[] = [];
  const ehFundo = (i: number) => dist(d[i * 4], d[i * 4 + 1], d[i * 4 + 2], R, G, B) <= tol;
  const empurra = (x: number, y: number) => { const i = y * W + x; if (!marca[i] && ehFundo(i)) { marca[i] = 1; pilha.push(i); } };
  for (let x = 0; x < W; x++) { empurra(x, 0); empurra(x, H - 1); }
  for (let y = 0; y < H; y++) { empurra(0, y); empurra(W - 1, y); }
  while (pilha.length) {
    const i = pilha.pop()!; const x = i % W, y = (i / W) | 0;
    if (x > 0) empurra(x - 1, y); if (x < W - 1) empurra(x + 1, y);
    if (y > 0) empurra(x, y - 1); if (y < H - 1) empurra(x, y + 1);
  }
  // pixels de transição (vizinhos do fundo): mistura proporcional ao quão perto da cor do fundo estão
  let n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, o = i * 4;
    if (marca[i]) { d[o] = 255; d[o + 1] = 255; d[o + 2] = 255; n++; continue; }
    const viz = (x > 0 && marca[i - 1]) || (x < W - 1 && marca[i + 1]) || (y > 0 && marca[i - W]) || (y < H - 1 && marca[i + W]);
    if (viz) {
      const dd = dist(d[o], d[o + 1], d[o + 2], R, G, B);
      const a = Math.min(1, Math.max(0, (dd - tol) / (tol * 2 + 1))); // 0 = fundo, 1 = peça
      for (let c = 0; c < 3; c++) d[o + c] = Math.round(255 * (1 - a) + d[o + c] * a);
    }
  }
  return { fracaoFundo: n / (W * H), fundo, W, H };
}

Deno.serve(async (req) => {
  let b: any; try { b = await req.json(); } catch { return json({ error: "json" }, 400); }
  const { data: seg } = await sb.from("site_segredos").select("valor").eq("chave", "FUNDO_TOKEN").maybeSingle();
  if (!seg?.valor || b.token !== seg.valor) return json({ error: "não autorizado" }, 401);
  try {
    if (b.op === "probe") {
      const out: any[] = [];
      for (const url of b.urls) {
        const r = await fetch(url); const bytes = new Uint8Array(await r.arrayBuffer());
        const t0 = Date.now(); const img = await decode(bytes) as Image;
        out.push({ url, bytes: bytes.length, ms: Date.now() - t0, ...analisar(img) });
      }
      return json({ ok: true, out });
    }
    if (b.op === "preview") {
      const out: any[] = [];
      for (const url of b.urls) {
        const r = await fetch(url); const bytes = new Uint8Array(await r.arrayBuffer());
        const c = await decode(bytes) as Image;
        const an = analisar(c); const info = branquear(c, b.tol ?? 20);
        const N = 44; const ascii: string[] = [];
        for (let gy = 0; gy < N; gy++) { let ln = ""; for (let gx = 0; gx < N; gx++) {
          const x = Math.floor((gx + 0.5) * c.width / N), y = Math.floor((gy + 0.5) * c.height / N), o = (y * c.width + x) * 4;
          const m = Math.min(c.bitmap[o], c.bitmap[o + 1], c.bitmap[o + 2]); ln += m > 250 ? "." : m > 200 ? "+" : "#"; } ascii.push(ln); }
        out.push({ url, desvio: an.desvio, frac: Math.round(info.fracaoFundo * 100), mapa: ascii.join("\n") });
      }
      return json({ ok: true, out });
    }
    if (b.op === "lote") {
      // processa até b.limite fotos ainda não tratadas, a partir de produtos tray
      const lim = Math.min(b.limite || 3, 6); const tol = b.tol ?? 20; const maxDesvio = b.maxDesvio ?? 14;
      const { data: ids } = await sb.rpc("fundo_pendentes", { p_lim: lim });
      const res: any[] = [];
      for (const row of ids || []) {
        const { data: pr } = await sb.from("produtos_estoque").select("payload").eq("id", row.produto_id).single();
        if (!pr) continue;
        const p = pr.payload; const fotos = Array.isArray(p.fotos) ? p.fotos : [];
        const f = fotos.find((x: any) => x.id === row.foto_id); if (!f) continue;
        try {
          const r = await fetch(f.driveUrl || f.url); const bytes = new Uint8Array(await r.arrayBuffer());
          const img = await decode(bytes) as Image;
          const an = analisar(img);
          const uniforme = an.desvio <= maxDesvio;
          const info = uniforme ? branquear(img, tol) : { fracaoFundo: 0, fundo: an.fundo, W: an.W, H: an.H };
          const ok = uniforme && info.fracaoFundo > 0.12 && info.fracaoFundo < 0.95;
          let url: string | null = null;
          if (ok) {
            const jpg = await img.encodeJPEG(92);
            const path = `tratadas/${row.produto_id}/${f.id}-branco.jpg`;
            const { error } = await sb.storage.from("site-produtos").upload(path, jpg, { contentType: "image/jpeg", upsert: true });
            if (error) throw error;
            url = sb.storage.from("site-produtos").getPublicUrl(path).data.publicUrl;
          }
          const { data: atual } = await sb.from("produtos_estoque").select("payload").eq("id", row.produto_id).single();
          const fs2 = (atual!.payload.fotos || []).map((x: any) => x.id === f.id ? (url ? { ...x, siteUrl: url, tratadoSiteEm: new Date().toISOString(), tratadoSitePor: "fundo-branco automático", fundoBrancoOk: true } : { ...x, fundoBrancoOk: false, fundoBrancoMotivo: uniforme ? `fundo detectado ${(info.fracaoFundo * 100).toFixed(0)}%` : `fundo não uniforme (${an.desvio})` }) : x);
          await sb.from("produtos_estoque").update({ payload: { ...atual!.payload, fotos: fs2 }, updated_at: new Date().toISOString() }).eq("id", row.produto_id);
          res.push({ id: row.produto_id, foto: f.id, ok, fundo: info.fundo, frac: Math.round(info.fracaoFundo * 100) });
        } catch (e) {
          res.push({ id: row.produto_id, foto: row.foto_id, erro: String((e as Error).message || e).slice(0, 120) });
          // marca para não travar a fila
          const { data: atual } = await sb.from("produtos_estoque").select("payload").eq("id", row.produto_id).single();
          if (atual) await sb.from("produtos_estoque").update({ payload: { ...atual.payload, fotos: (atual.payload.fotos || []).map((x: any) => x.id === row.foto_id ? { ...x, fundoBrancoOk: false, fundoBrancoMotivo: "erro" } : x) } }).eq("id", row.produto_id);
        }
      }
      return json({ ok: true, res });
    }
    return json({ error: "op" }, 400);
  } catch (e) { return json({ error: String((e as Error).message || e) }, 500); }
});
