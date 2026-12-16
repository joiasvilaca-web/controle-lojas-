// online-public — Vilaça On Line, bloco 3: API PÚBLICA da loja unificada (/loja). R-268.
// Só devolve campos públicos (nunca custo, fornecedor, fiscal). Tudo atrás da chave site_config 'online'.ligada:
// com ligada=false responde { ligada:false } e nada mais. Só lê; não grava nada.
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const num = (v: any) => { const n = Number(v); return isFinite(n) ? n : 0; };
const LOJA_REFORMA = "loja_rj";
const LOJA_EC = "loja_ec";   // R-322: a quantidade do app é o estoque do Ecommerce
const CAMPOS = ["site", "nome", "categoriaId", "subcategoriaId", "estoquePorLoja", "varLoja", "fotos", "precoVenda", "numerosAro", "codigoInterno", "vendavel", "promocao", "appDisp"];
const SELECT = "id,updated_at," + CAMPOS.map((c) => `${c}:payload->${c}`).join(",");
const slugify = (s: string) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
function nomeBonito(s: string) {
  if (!s || s !== s.toUpperCase()) return s || "";
  const minus = new Set(["de", "da", "do", "das", "dos", "e", "em", "com", "para", "a", "o"]);
  return s.toLowerCase().split(" ").map((w, i) => (i > 0 && minus.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
}

// Produtos publicados (cache de 1 min). Campanhas e reservas NÃO ficam em cache: mudam a todo instante.
let cache: { t: number; produtos: any[]; cats: any[] } | null = null;
async function produtos() {
  if (cache && Date.now() - cache.t < 60_000) return cache;
  const todos: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("produtos_estoque").select(SELECT).or("payload->site->>publicado.eq.true,payload->appDisp->>ativo.eq.true").range(from, from + 999);
    if (error) throw error;
    for (const r of data || []) { const payload: any = {}; for (const c of CAMPOS) if (r[c] !== null && r[c] !== undefined) payload[c] = r[c]; todos.push({ id: r.id, updated_at: r.updated_at, payload }); }
    if (!data || data.length < 1000) break;
  }
  const { data: cfg } = await sb.from("gestao_config").select("categorias:payload->produtosOtica->categorias").eq("id", "config").single();
  cache = { t: Date.now(), produtos: todos, cats: (cfg as any)?.categorias || [] };
  return cache;
}
// R-319: "Disponível no app" (R-316) valendo = ativo, valor > 0 e estoque > 0 (fora da Reforma); acabou o estoque ou desligou → volta à regra antiga
function appValido(p: any) {
  const a = p.appDisp; if (!a || a.ativo !== true || a.noAr || a.arquivado || !(num(a.valor) > 0)) return null;   // R-328: tirado do ar/arquivado sai do app e da loja
  const est = p.estoquePorLoja || {};
  return Math.floor(num(est[LOJA_EC])) > 0 ? a : null;
}
// Vilaça: qualquer peça publicada e vendável que não seja só da Reforma Joias (R-267: Reforma fica fora).
function visivel(p: any) {
  const s = p.site || {};
  if (p.appDisp && (p.appDisp.noAr || p.appDisp.arquivado)) return false;   // R-328: some da loja on line (o PDV não muda)
  if (appValido(p) && p.vendavel !== false) return true;   // R-319: marcada no app aparece mesmo sem estar publicada no site
  if (!(s.publicado === true && p.vendavel !== false)) return false;
  const est = p.estoquePorLoja || {};
  const marcadas: string[] = s.lojasAuto ? Object.keys(est).filter((l) => num(est[l]) > 0) : Array.isArray(s.lojaIds) && s.lojaIds.length ? s.lojaIds : s.lojaId ? [s.lojaId] : [];
  return !marcadas.length ? !s.lojasAuto : marcadas.some((l) => l !== LOJA_REFORMA);
}
const parcela = (preco: number, min: number) => { const total = preco * 1.2; let n = 12; if (min > 0) n = Math.min(12, Math.floor(total / min)); return n >= 2 ? { n, valor: Math.round((total / n) * 100) / 100 } : null; };

async function carregar() {
  const [{ cats, produtos: lista }, { data: res }, { data: camps }, { data: site }, { data: appf }] = await Promise.all([
    produtos().then((c) => ({ cats: c.cats, produtos: c.produtos })),
    sb.from("estoque_reservas").select("produto_id,loja_id,quantidade").eq("status", "ativa"),
    sb.from("campanhas").select("*").eq("ativa", true),
    sb.from("site_config").select("payload").eq("id", "site").maybeSingle(),
    sb.from("app_produtos").select("produto_id,fotos,experimentar"),
  ]);
  const agora = Date.now();
  const vivas = (camps || []).filter((c: any) => !c.fim || new Date(c.fim).getTime() + num(c.tolerancia_min) * 60e3 > agora);
  const { data: its } = vivas.length ? await sb.from("campanha_itens").select("*").in("campanha_id", vivas.map((c: any) => c.id)) : { data: [] };
  return { cats, lista, appf: new Map(((appf as any[]) || []).map((x: any) => [x.produto_id, x])), res: res || [], vivas, its: its || [], parcMin: num((site as any)?.payload?.parcelaMinima) };
}

function montar(row: any, ctx: any, completo = false) {
  const p = row.payload, s = p.site || {};
  const cat = ctx.cats.find((c: any) => c.id === p.categoriaId);
  const est = p.estoquePorLoja || {};
  const apx = appValido(p);   // R-322: marcada no app → só conta o estoque do Ecommerce
  const reservado = (ctx.res as any[]).filter((r) => r.produto_id === row.id && (apx ? r.loja_id === LOJA_EC : r.loja_id !== LOJA_REFORMA)).reduce((a, r) => a + num(r.quantidade), 0);
  const estoque = apx ? Math.floor(num(est[LOJA_EC])) : Object.keys(est).filter((l) => l !== LOJA_REFORMA).reduce((a, l) => a + Math.floor(num(est[l])), 0);
  const livre = estoque - reservado;
  const fotos = (s.fotos && s.fotos.length ? s.fotos : p.fotos || []).filter((f: any) => typeof f === "string" || (f.tipo !== "video" && !f.ocultarSite)).map((f: any) => (typeof f === "string" ? f : f.siteUrl || f.driveUrl || f.url)).filter(Boolean);
  const ap = appValido(p);   // R-319
  let base = ap ? num(ap.valor) : num(s.preco ?? p.precoVenda), precoDeB: any = ap ? (ap.modo === "promocao" && num(p.precoVenda) > num(ap.valor) ? num(p.precoVenda) : null) : s.precoDe;   // precoDeB: cópia local (não mexe no cache)
  const pr = p.promocao, t = Date.now();   // mesma conta do site atual (R-213): promoção do produto dentro da janela
  if (!ap && pr && !pr.encerrada && !(Date.parse(pr.inicio) > t) && !(Date.parse(pr.fim) <= t) && base > 0) {
    const pp = pr.modo === "valor" && num(pr.valorVenda) > 0 ? Math.round(num(pr.valorVenda)) : Math.round(base * (1 - Math.min(100, Math.max(0, num(pr.desconto))) / 100));
    if (pp > 0 && pp < base) { precoDeB = base; base = pp; }
  }
  const camp = (ctx.its as any[]).find((i) => i.produto_id === row.id && i.liberado !== false && num(i.quantidade) - num(i.vendidos) > 0 && ctx.vivas.some((c: any) => c.id === i.campanha_id));
  const c = camp ? ctx.vivas.find((x: any) => x.id === camp.campanha_id) : null;
  let selo = "", seloTexto = "", sub = "", preco = base, precoDe: number | null = precoDeB && num(precoDeB) > base ? num(precoDeB) : null, restam: number | null = null, fim: string | null = null, disponivel = true;
  if (camp && c) {
    selo = c.tipo === "live" ? "live" : "promocao"; seloTexto = c.tipo === "live" ? "Ao vivo" : "Promoção";
    preco = num(camp.preco_venda); precoDe = num(camp.preco_cheio) > preco ? num(camp.preco_cheio) : (base > preco ? base : null);
    restam = num(camp.quantidade) - num(camp.vendidos); fim = c.fim || null; sub = `restam ${restam}`;
  } else if (s.entrega === "producao") {
    selo = "producao"; seloTexto = "Feita para você"; sub = `a partir de ${Math.max(10, Math.floor(num(s.prazoMinDias) || 10))} dias`;
  } else if (livre > 0) { if (ap && ap.modo === "promocao") { selo = "promocao"; seloTexto = "Promoção"; } else { selo = "pronta"; seloTexto = "Pronta entrega"; } }
  else { disponivel = false; sub = "Esgotado"; }
  const pc = disponivel ? parcela(preco, ctx.parcMin) : null;
  const af: any = ap ? ctx.appf.get(row.id) : null, fotosApp = af ? [...(af.fotos || [])].sort((a: any, b: any) => Number(!!b.capa) - Number(!!a.capa)).map((f: any) => f && f.url).filter(Boolean) : [];   // R-319: fotos tratadas do app vêm primeiro
  if (fotosApp.length) fotos.splice(0, fotos.length, ...fotosApp);
  const out: any = { id: row.id, slug: s.slug || slugify(p.nome) + "-" + String(row.id).slice(-4), nome: ap && ap.nome ? nomeBonito(String(ap.nome)) : (s.nome || nomeBonito(p.nome)), preco, precoDe, selo, seloTexto, sub, restam, fim, disponivel,
    parcela: pc, foto: fotos[0] || null, categoria: cat ? nomeBonito(cat.nome) : "", categoriaSlug: cat ? slugify(cat.nome) : "", ordem: num(s.ordem), destaque: !!s.destaque, medida: typeof s.mostrarMedida === "boolean" ? s.mostrarMedida : (cat ? ["anel", "alianca"].includes(slugify(cat.nome)) : false) };
  { // R-324: variações da loja que vende (Ecommerce primeiro) — a cliente escolhe uma (obrigatória) e vê o saldo
    const vl: any = p.varLoja || {}; const lj = Array.isArray(vl[LOJA_EC]) && vl[LOJA_EC].length ? LOJA_EC : (apx ? "" : Object.keys(vl).find((l) => l !== LOJA_REFORMA && Array.isArray(vl[l]) && vl[l].length && num(est[l]) > 0) || "");
    if (lj) out.variacoes = vl[lj].filter((v: any) => v && v.nome).map((v: any) => ({ nome: String(v.nome), qtd: Math.max(0, Math.floor(num(v.qtd))) }));
  }
  if (completo) {
    const txt = String(s.descricao || "").replace(/<\/p>|<br\s*\/?>/gi, "\n\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    { const cs = cat ? slugify(cat.nome) : ""; const tp = /anel|alianca/.test(cs) ? "anel" : /brinco/.test(cs) ? "brinco" : /pulseira|bracelete/.test(cs) ? "pulseira" : /relogio/.test(cs) ? "relogio" : /piercing/.test(cs) ? "piercing" : /colar|corrente|cordao|pingente|gargantilha|escapulario/.test(cs) ? "colar" : ""; if (tp) out.tipoProvador = tp; }   // R-320
    if (af && af.experimentar && af.experimentar.url) out.experimentar = { url: af.experimentar.url, regua: af.experimentar.regua || null };   // R-319: foto do Experimentar + régua (cm)
    Object.assign(out, { fotos, descricao: ap ? String(ap.descricao || "").trim() : txt, observacao: ap ? String(ap.observacao || "").trim() : "", numerosAro: (p.numerosAro || []).length ? p.numerosAro : (s.numerosAro || []), personalizavel: !!s.personalizavel, prazoMinDias: s.entrega === "producao" ? Math.max(10, Math.floor(num(s.prazoMinDias) || 10)) : null });
  }
  return out;
}


// ---------- R-293: tela inicial do cliente ----------
const urlOk = (u: any) => { const t = String(u || "").trim(); return /^https:\/\//i.test(t) || /^\/[A-Za-z0-9._\-\/?=&%#]*$/.test(t) ? t : ""; };
async function homePublico() {
  const [{ data: h }, { data: lk }, { data: auto }, { data: lv }] = await Promise.all([
    sb.from("site_config").select("payload").eq("id", "home").maybeSingle(),
    sb.from("site_config").select("payload").eq("id", "links").maybeSingle(),
    sb.from("site_config").select("payload").eq("id", "home_live").maybeSingle(),
    sb.from("lives").select("id,titulo,status,agendada_para,youtube_id,url").in("status", ["ao_vivo", "rascunho"]).order("agendada_para", { ascending: true }).limit(10),
  ]);
  const c: any = (h as any)?.payload || null;
  if (!c) return { ligada: true, vazio: true };
  // R-341: o card da Promoção na tela inicial só aparece com a promoção NO AR (chave geral ligada + promoção ativa dentro da janela), igual à promoAtiva() do promo-api
  const [{ data: pcfg }, { data: pativa }] = await Promise.all([ sb.from("site_config").select("payload").eq("id", "promocao").maybeSingle(), sb.from("promocoes").select("inicio,fim").eq("ativa", true).maybeSingle() ]);
  const tPromo = Date.now(); const promoNoAr = !!pativa && (pcfg as any)?.payload?.ligada !== false && !((pativa as any).inicio && new Date((pativa as any).inicio).getTime() > tPromo) && !((pativa as any).fim && new Date((pativa as any).fim).getTime() < tPromo);
  if (c.ligada === false) return { ligada: false };
  const L: any = (lk as any)?.payload || {};
  const grupos = { texto: String(c.grupos?.texto || ""), lista: (c.grupos?.lista && c.grupos.lista.length ? c.grupos.lista : L.grupos || []).map((g: any) => ({ titulo: String(g.titulo || "").slice(0, 80), url: urlOk(g.url) })).filter((g: any) => g.url) };
  const lojas = (c.lojas || []).map((l: any) => ({ id: String(l.id), nome: String(l.nome || ""), nomePublico: String(l.nomePublico || l.nome || ""), endereco: String(l.endereco || ""), horario: String(l.horario || ""), telefone: String(l.telefone || ""), maps: urlOk(l.maps), googleUrl: urlOk(l.googleUrl), fotos: (l.fotos || []).map(urlOk).filter(Boolean).slice(0, 6), avaliacoes: (l.avaliacoes || []).slice(0, 5).map((a: any) => ({ autor: String(a.autor || "").slice(0, 60), nota: num(a.nota) || null, texto: String(a.texto || "").slice(0, 500) })), nota: num(l.nota) || null, total: num(l.total) || null, ligada: l.ligada !== false }));
  // estado da live: live aberta no painel (R-309) > manual (config) > automático (YouTube)
  const lc: any = c.live || {}, agora = Date.now();
  let live: any = { estado: "nenhuma", canal: urlOk(lc.canal) || "https://www.youtube.com/@vilacajoias" };
  const man = lc.manual || {}, au: any = (auto as any)?.payload || {};
  const ao = (lv || []).find((x: any) => x.status === "ao_vivo");
  // R-309: live aberta no painel (com peças) vem primeiro: o botão leva a /live, onde as peças aparecem abaixo do vídeo
  if (ao) live = { ...live, estado: "ao_vivo", titulo: String(ao.titulo || "") };
  else if (man.aoVivo === true && urlOk(man.link)) live = { ...live, estado: "ao_vivo", titulo: String(man.titulo || ""), linkAoVivo: urlOk(man.link) };
  else if (au.aoVivo && au.aoVivo.videoId) live = { ...live, estado: "ao_vivo", titulo: String(au.aoVivo.titulo || ""), linkAoVivo: "https://www.youtube.com/watch?v=" + encodeURIComponent(au.aoVivo.videoId) };
  else {
    const cand: any[] = [];
    if (man.quando && Date.parse(man.quando) > agora) cand.push({ quando: man.quando, titulo: String(man.titulo || "") });
    if (au.proxima && au.proxima.quando && Date.parse(au.proxima.quando) > agora) cand.push({ quando: au.proxima.quando, titulo: String(au.proxima.titulo || "") });
    for (const x of lv || []) if (x.status === "rascunho" && x.agendada_para && Date.parse(x.agendada_para) > agora) cand.push({ quando: x.agendada_para, titulo: String(x.titulo || "") });
    cand.sort((a, b) => Date.parse(a.quando) - Date.parse(b.quando));
    if (cand.length) live = { ...live, estado: "programada", quando: cand[0].quando, titulo: cand[0].titulo };
  }
  const txt = (v: any, n = 160) => String(v ?? "").slice(0, n);
  return {
    ligada: true,
    promo: { ligada: c.promo?.ligada === true && promoNoAr, selo: txt(c.promo?.selo, 60), titulo: txt(c.promo?.titulo), preco: txt(c.promo?.preco), botao: txt(c.promo?.botao, 30), link: urlOk(c.promo?.link), imagem: urlOk(c.promo?.imagem) },
    redes: (c.redes || []).map((r: any) => ({ nome: txt(r.nome, 30), tipo: ["whats", "insta", "tiktok", "face", "youtube"].includes(r.tipo) ? r.tipo : "whats", link: urlOk(r.link), ligada: r.ligada !== false })),
    categorias: (c.categorias || []).map((x: any) => ({ id: slugify(String(x.id || x.nome)), nome: txt(x.nome, 40), imagem: ["aneis", "brincos", "pingentes", "correntaria"].includes(x.imagem) ? x.imagem : "aneis", slugs: (x.slugs || []).map((s: any) => slugify(String(s))), ligada: x.ligada !== false })),
    botoes: Object.fromEntries(["live", "orcamento", "grupos", "lojas", "reforma"].map((k) => [k, { ligado: c.botoes?.[k]?.ligado !== false, titulo: txt(c.botoes?.[k]?.titulo, 40), descricao: txt(c.botoes?.[k]?.descricao, 80) }])),
    live, grupos, lojas,
    reforma: { texto: txt(c.reforma?.texto, 600), instagram: urlOk(c.reforma?.instagram) },
    rodape: { frase: txt(c.rodape?.frase), atendimento: (c.rodape?.atendimento || []).slice(0, 6).map((a: any) => ({ titulo: txt(a.titulo, 40), url: urlOk(a.url) })) },
    videoMedida: /^[A-Za-z0-9_-]{6,20}$/.test(String(c.videoMedida || "")) ? c.videoMedida : "BcWYIMpu4-s",
  };
}
// inscrição para o aviso de live (Web Push). Uma linha por aparelho; sem DDL. Limite de 5000 inscritos.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  try {
    const { data: ch } = await sb.from("site_config").select("payload").eq("id", "online").maybeSingle();
    // R-275: vilaca.app puro abre a loja? Só com a loja ligada E a chave "raiz" ligada; responde só isso (nada mais)
    if (body.op === "raiz") return json({ raiz: (ch as any)?.payload?.ligada === true && (ch as any)?.payload?.raiz === true });
    // R-293: tela inicial do cliente (site_config 'home'). Só campos públicos; nunca chave. Funciona mesmo com a loja desligada (as categorias mostram "Em breve").
    if (body.op === "home") return json(await homePublico());
    if (body.op === "push_chave") { const { data: k } = await sb.from("site_segredos").select("valor").eq("chave", "VAPID_PUBLIC").maybeSingle(); return json({ chave: (k as any)?.valor || null }); }
    if (!ch || (ch as any).payload?.ligada !== true) return json({ ligada: false });
    // R-274: faixa da página de links (/cliente) — só a live (título e data; nunca peças nem preços antes da hora). Leve, sem carregar a loja.
    if (body.op === "faixa") {
      const { data: ao } = await sb.from("lives").select("titulo").eq("status", "ao_vivo").limit(1);
      if (ao && ao.length) return json({ ligada: true, live: { estado: "ao_vivo", titulo: String(ao[0].titulo || "").slice(0, 120) } });
      const { data: pr } = await sb.from("lives").select("titulo,agendada_para").eq("status", "rascunho").gt("agendada_para", new Date().toISOString()).order("agendada_para", { ascending: true }).limit(1);
      if (pr && pr.length && pr[0].agendada_para) return json({ ligada: true, live: { estado: "programada", titulo: String(pr[0].titulo || "").slice(0, 120), quando: pr[0].agendada_para } });
      return json({ ligada: true, live: { estado: "nenhuma" } });
    }
    const ctx = await carregar();
    const base = ctx.lista.filter((r: any) => visivel(r.payload));

    if (body.op === "vitrine") {
      let l = base.map((r: any) => montar(r, ctx));
      const categorias = [...new Map(l.filter((p: any) => p.categoriaSlug).map((p: any) => [p.categoriaSlug, p.categoria])).entries()].map(([slug, nome]) => ({ slug, nome }));
      if (body.categoria) l = l.filter((p: any) => p.categoriaSlug === String(body.categoria));
      if (Array.isArray(body.categorias) && body.categorias.length) { const cs = new Set(body.categorias.map(String)); l = l.filter((p: any) => cs.has(p.categoriaSlug)); }   // R-293: card da tela inicial = várias categorias
      if (body.soPronta === true) l = l.filter((p: any) => p.selo === "pronta");
      const peso: Record<string, number> = { live: 0, promocao: 1, pronta: 2, producao: 3, "": 4 };
      l.sort((a: any, b: any) => (Number(b.disponivel) - Number(a.disponivel)) || (peso[a.selo] - peso[b.selo]) || (Number(!!b.foto) - Number(!!a.foto)) || (b.ordem - a.ordem) || (Number(b.destaque) - Number(a.destaque)) || (b.preco - a.preco));
      // faixa de destaque: live no ar > promoção valendo > nada
      let destaque: any = null;
      const live = ctx.vivas.find((c: any) => c.tipo === "live");
      const promo = ctx.vivas.find((c: any) => c.tipo === "promocao");
      if (live) destaque = { tipo: "live", nome: live.nome, pecas: ctx.its.filter((i: any) => i.campanha_id === live.id && i.liberado !== false).length, href: "/live" };
      else if (promo) {
        const it = ctx.its.find((i: any) => i.campanha_id === promo.id);
        const card = it && it.produto_id ? base.map((r: any) => ({ r, o: montar(r, ctx) })).find((x: any) => x.r.id === it.produto_id) : null;
        if (it) destaque = { tipo: "promocao", nome: it.nome, preco: num(it.preco_venda), precoDe: num(it.preco_cheio) > num(it.preco_venda) ? num(it.preco_cheio) : null, restam: num(it.quantidade) - num(it.vendidos), fim: promo.fim || null, slug: card ? card.o.slug : null, foto: card ? card.o.foto : null };
      }
      const off = Math.max(0, num(body.offset)), lim = Math.min(60, Math.max(1, num(body.limit) || 24));
      return json({ ligada: true, destaque, categorias, total: l.length, produtos: l.slice(off, off + lim) });
    }
    if (body.op === "peca") {
      const row = base.find((r: any) => montar(r, ctx).slug === String(body.slug) || r.id === body.id);
      if (!row) return json({ error: "Peça não encontrada" }, 404);
      const peca = montar(row, ctx, true);
      const rel = base.filter((r: any) => r.id !== row.id && r.payload.categoriaId === row.payload.categoriaId).map((r: any) => montar(r, ctx)).filter((p: any) => p.disponivel && p.foto).slice(0, 4);
      return json({ ligada: true, peca, relacionados: rel });
    }
    return json({ error: "op desconhecida" }, 400);
  } catch (e) {
    return json({ error: "Loja indisponível no momento." }, 500);
  }
});
