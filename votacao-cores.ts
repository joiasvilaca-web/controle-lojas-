// votacao-cores (votar.html): votação pública das cores do vilaca.app/cliente. Cada pessoa (vid do aparelho) vota em até 3 opções.
// R-383 (18/12/2026): voto repetido limitado. Cada rede (IP, guardado só como hash) vota com no máximo MAX_POR_REDE aparelhos;
// trocar o vid (limpar o navegador) não cria votos sem fim. A pessoa ainda pode mudar o próprio voto à vontade.
import { createClient } from 'npm:@supabase/supabase-js@2';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const J = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, 'content-type': 'application/json' } });
const MAX_POR_REDE = 5;
async function resultado(db: any) {
  const { data } = await db.from('votacao_cores').select('voto,vid');
  const c: Record<number, number> = {};
  const pessoas = new Set<string>();
  for (const r of data || []) { c[r.voto] = (c[r.voto] || 0) + 1; pessoas.add(r.vid); }
  return { total: pessoas.size, contagem: c };
}
async function hashRede(req: Request): Promise<string> {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'sem-ip';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('votacao-cores|' + Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ip)));
  return Array.from(sig).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  let b: any = {};
  try { b = await req.json(); } catch { /* vazio */ }
  if (b.op === 'resultado') return J(await resultado(db));
  if (b.op === 'votar') {
    const vid = String(b.vid || '');
    const lista = Array.isArray(b.votos) ? b.votos : (b.voto != null ? [b.voto] : []);
    const votos = [...new Set(lista.map((x: unknown) => Number(x)))];
    if (vid.length < 8 || vid.length > 64 || votos.length > 3 || votos.some((v) => !Number.isInteger(v) || v < 1 || v > 20)) return J({ erro: 'dados invalidos' }, 400);
    const rede = await hashRede(req);
    if (votos.length) {
      const { data: daRede } = await db.from('votacao_cores').select('vid').eq('ip_hash', rede).neq('vid', vid).limit(500);
      if (new Set((daRede || []).map((r: any) => r.vid)).size >= MAX_POR_REDE) return J({ erro: 'limite de votos desta rede' }, 429);
    }
    const del = await db.from('votacao_cores').delete().eq('vid', vid);
    if (del.error) return J({ erro: 'falha ao salvar' }, 500);
    if (votos.length) {
      const ins = await db.from('votacao_cores').insert(votos.map((voto) => ({ vid, voto, ip_hash: rede })));
      if (ins.error) return J({ erro: 'falha ao salvar' }, 500);
    }
    return J({ ok: true, ...(await resultado(db)) });
  }
  return J({ erro: 'op invalida' }, 400);
});
