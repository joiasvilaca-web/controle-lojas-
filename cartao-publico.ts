// cartao-publico — API PÚBLICA da página de links (/links), do cartão da vendedora (/c/nome) e do
// "Acompanhar meu pedido" por busca. Chamada pelo navegador com a chave anônima (verify_jwt ligado).
//
// REGRA: links/cartão só devolvem campo PÚBLICO (nunca id de funcionário, e-mail, nível, CPF, custo, lista de vendedoras).
// "acompanhar" (06/12): devolve o mesmo card que o cliente recebe no WhatsApp (dados DELE, com nome + telefone), nunca o código de retirada.
//
// Ops: links · cartao { slug } · acompanhar { via ou nome (parecido), telefone } · clique { chave } · visita { pagina }
// 06/12 (R-184) ESTATÍSTICA DOS LINKS: cada visita e cada clique vira uma linha em links_eventos (dia, hora, página, botão,
//   origem, aparelho e um código ANÔNIMO do aparelho — nunca IP, nome ou telefone). A op interna "estatisticas"
//   (só Diretoria/Gerente, com a sessão do app) devolve os totais; o cliente nunca vê nada disso.
// Config editável: tabela site_config, id = "links" (payload). Lojas e vendedoras vêm de gestao_config (só leitura).
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const LOJAS_PUBLICAS_PADRAO = ["loja_mc", "loja_jb", "loja_jn"];
const NIVEIS_CARTAO = ["vendedora", "gerente"];
// R-275: endereços do sistema que um cartão não pode ocupar
const APELIDOS_RESERVADOS = ["gestao", "loja", "live", "conta", "cliente", "links", "promo", "promocao", "provador"];
const STATUS_FORA = ["desligado", "inativo"];

const semAcento = (s: string) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
const slugDe = (s: string) => semAcento(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const MINUSCULAS = new Set(["de", "da", "do", "das", "dos", "e"]);
const bonito = (s: string) => String(s || "").toLowerCase().split(/\s+/).filter(Boolean)
  .map((p, i) => (i > 0 && MINUSCULAS.has(p)) ? p : p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
const soDigitos = (s: unknown) => String(s || "").replace(/\D/g, "");
const txt = (v: unknown, max = 200) => String(v ?? "").slice(0, max);

const normNome = (s: unknown) => semAcento(String(s || "")).toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
// Telefone para comparar: DDD + últimos 8 dígitos (ignora o 55 e o 9 extra).
function chaveTel(s: unknown): string {
  let d = soDigitos(s);
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : "";
}

// ───── estatística dos links (R-184) ─────
/** Código anônimo do aparelho: resumo (hash) de IP + navegador com um segredo do servidor. Não dá para voltar ao IP. */
async function codigoAparelho(ip: string, ua: string) {
  const sal = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "x").slice(-24);
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${ip}|${ua}|links|${sal}`));
  return Array.from(new Uint8Array(d)).slice(0, 9).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const ehRobo = (ua: string) => /bot|crawl|spider|preview|facebookexternalhit|headless|lighthouse|monitor|curl|python|scrapy/i.test(ua) || !ua;
const aparelhoDe = (ua: string) => /ipad|tablet/i.test(ua) ? "tablet" : (/mobi|android|iphone/i.test(ua) ? "celular" : "computador");
/** De onde a pessoa veio: app do Instagram/Facebook (pelo navegador interno), ?utm_source, ou o site anterior. */
function origemDe(ua: string, ref: string, utm: string) {
  const u = String(utm || "").toLowerCase(), r = String(ref || "").toLowerCase();
  const tem = (re: RegExp) => re.test(u) || re.test(r);
  if (/instagram/i.test(ua) || tem(/instagram|(^|\.)ig\b/)) return "instagram";
  if (/fban|fbav|fb_iab/i.test(ua) || tem(/facebook|fb\.com|(^|[^a-z])fb($|[^a-z])/)) return "facebook";
  if (tem(/whatsapp|wa\.me/)) return "whatsapp";
  if (tem(/google/)) return "google";
  if (tem(/tiktok/)) return "tiktok";
  if (tem(/vilaca\.app|vilacajoias/)) return "site ou app da vilaça";
  if (u) return u.replace(/[^a-z0-9_-]/g, "").slice(0, 24) || "outro";
  return r ? "outro site" : "direto (link digitado, QR ou app sem origem)";
}
async function registrarEvento(req: Request, ip: string, tipo: "visita" | "clique", pagina: string, chave: string | null, params: any) {
  const ua = req.headers.get("user-agent") || "";
  if (ehRobo(ua)) return;
  const agora = new Date(Date.now() - 3 * 3600_000);   // horário de Brasília
  await sb.from("links_eventos").insert({ dia: agora.toISOString().slice(0, 10), hora: agora.getUTCHours(), tipo, pagina, chave,
    disp: await codigoAparelho(ip, ua), origem: origemDe(ua, txt(params.ref, 300), txt(params.utm, 60)), aparelho: aparelhoDe(ua) });
}
const CHAVES_FIXAS = ["acompanhar-meu-pedido", "acompanhar-busca", "abrir-reforma-joias", "reforma-joias", "promocao", "loja-on-line", "minha-conta", "live", "live-agenda"];
const NOMES_FIXOS: Record<string, string> = { "acompanhar-meu-pedido": "Acompanhar meu pedido (abrir)", "acompanhar-busca": "Acompanhar meu pedido (buscou)", "abrir-reforma-joias": "Reforma Joias (abrir o card)", "reforma-joias": "Reforma Joias (Instagram)", "promocao": "Promoção relâmpago (card em /cliente)", "loja-on-line": "Loja On Line (botão)", "minha-conta": "Minha conta (botão)", "live": "Live (ao vivo agora)", "live-agenda": "Live (adicionar à agenda)" };
function sessaoOk(u: any, s: string): boolean {
  if (!u || !s || typeof s !== "string" || !s.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === s && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((x: any) => x && x.token === s && (!x.exp || Number(x.exp) > agora));
}

// ───── cache de leitura (config muda pouco) ─────
let cache: { t: number; cfg: any; links: any } | null = null;
async function carregar() {
  if (cache && Date.now() - cache.t < 60_000) return cache;
  const [{ data: g, error: e1 }, { data: l, error: e2 }] = await Promise.all([
    sb.from("gestao_config").select("lojas:payload->lojas,users:payload->users,funcionarios:payload->funcionarios").eq("id", "config").single(),
    sb.from("site_config").select("payload").eq("id", "links").maybeSingle(),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  cache = { t: Date.now(), cfg: g || {}, links: (l && l.payload) || {} };
  return cache;
}

function lojaPublica(l: any, extra: any) {
  const ex = extra || {};
  const rua = [bonito(l.endereco || ""), l.numero ? String(l.numero) : ""].filter(Boolean).join(", ");
  const comp = l.complemento ? bonito(l.complemento) : "";
  return {
    id: String(l.id),
    nome: bonito(txt(l.nomePublico || l.nome, 80)),
    endereco: [rua, comp].filter(Boolean).join(" - "),
    bairro: bonito(l.bairro || ""),
    cidade: [bonito(l.cidade || "Juiz de Fora"), l.estado || "MG"].join(" - "),
    horario: txt(ex.horario, 200),
    maps: txt(ex.maps || l.mapsUrl, 400),
    avaliar: txt(l.googleReviewUrl || ex.avaliar, 400),
    notaGoogle: ex.notaGoogle || null,
  };
}

function lojasDaConfig(c: any) {
  const ids: string[] = Array.isArray(c.links.lojasPublicas) && c.links.lojasPublicas.length ? c.links.lojasPublicas : LOJAS_PUBLICAS_PADRAO;
  const extras = c.links.lojas || {};
  const todas: any[] = Array.isArray(c.cfg.lojas) ? c.cfg.lojas : [];
  return ids.map((id) => todas.find((l) => l && l.id === id)).filter(Boolean).map((l) => lojaPublica(l, extras[l.id]));
}

// Pessoas que têm cartão: vendedora/gerente ativa. Slug = apelido; se repetir, acrescenta a sigla da loja.
function pessoasComCartao(c: any) {
  const users: any[] = Array.isArray(c.cfg.users) ? c.cfg.users : [];
  const funcs: any[] = Array.isArray(c.cfg.funcionarios) ? c.cfg.funcionarios : [];
  const lojas: any[] = Array.isArray(c.cfg.lojas) ? c.cfg.lojas : [];
  const lista: any[] = [];
  for (const u of users) {
    if (!u || !NIVEIS_CARTAO.includes(String(u.nivel)) || STATUS_FORA.includes(String(u.status)) || u.bloqueado) continue;
    const f = funcs.find((x) => x && x.id === u.funcionarioId);
    // Funcionário desligado no DP (status=desligado) → o cartão deixa de existir.
    if (f && (STATUS_FORA.includes(String(f.status)) || f.dataDesligamento)) continue;
    const nome = bonito((f && f.apelido) || (f && f.nome ? String(f.nome).split(" ")[0] : "") || "");
    if (!nome) continue;
    const abrevs = (Array.isArray(u.lojas) ? u.lojas : []).map((id: string) => (lojas.find((l) => l && l.id === id) || {}).abreviacao).filter(Boolean);
    lista.push({ nome, lojaIds: Array.isArray(u.lojas) ? u.lojas : [], base: slugDe(nome), abrev: slugDe(abrevs[0] || "") });
  }
  const cont: Record<string, number> = {};
  for (const p of lista) cont[p.base] = (cont[p.base] || 0) + 1;
  for (const p of lista) p.slug = (cont[p.base] > 1 || APELIDOS_RESERVADOS.includes(p.base)) && p.abrev ? `${p.base}-${p.abrev}` : p.base;   // R-275: apelido igual a endereço do sistema ganha a sigla da loja
  return lista;
}

// ───── limite de tentativas do "acompanhar" (por instância; some ao reiniciar — é uma barreira extra, a trava
//       principal é exigir via + telefone juntos e nunca dizer qual dos dois errou) ─────
// Distância de edição (para aceitar nome com erro de digitação).
function dist(a: string, b: string): number {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let ant = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    ant = cur;
  }
  return ant[n];
}
const palavraParecida = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && dist(a, b) <= (Math.max(a.length, b.length) >= 7 ? 2 : 1));
// Nome parecido: o primeiro nome tem de bater (tolerando erro de digitação); se digitou sobrenome e o cadastro tem
// sobrenome, pelo menos um sobrenome tem de bater também. O telefone exato continua sendo a trava principal.
function nomeParecido(digitado: string, cadastro: string): boolean {
  const LIG = new Set(["de", "da", "do", "das", "dos", "e"]);
  const d = digitado.split(" ").filter((x) => x && !LIG.has(x)), k = cadastro.split(" ").filter((x) => x && !LIG.has(x));
  if (!d.length || !k.length || !palavraParecida(d[0], k[0])) return false;
  if (d.length === 1 || k.length === 1) return true;
  return d.slice(1).some((x) => k.slice(1).some((y) => palavraParecida(x, y)));
}

// Prazo de retirada do pedido pronto — MESMA regra do get-order-status v5 (o card mostra igual ao do WhatsApp).
const ABANDONO_DESDE = Date.parse("2026-11-22T15:00:00Z");
const diaBR = (ms: number) => new Date(ms - 3 * 3600000).toISOString().slice(0, 10);
function prazoRetirada(o: any) {
  if (o.status === "abandonada") { const a = o.abandono || {}; return { abandonada: true, credito: Number(a.credito) || 0, pago: Number(a.pago) || 0 }; }
  if (o.status !== "pronto") return null;
  const pago = (Array.isArray(o.pagamentos) ? o.pagamentos : []).filter((p: any) => p && p._modo !== "editar").reduce((a: number, p: any) => {
    if (p.formaId === "__fiado" || p.formaId === "__cashback") return a;
    if (p.formaId === "__credito") return a + Math.max(0, (Number(p.valor) || 0) - (Number(p.creditoOuro) || 0));
    return a + (Number(p.valor) || 0);
  }, 0);
  const comPag = pago > 0.009, limite = comPag ? 60 : 30;
  const base = diaBR(Math.max(Number(o.statusEm || 0), ABANDONO_DESDE));
  const lim = new Date(Date.parse(base + "T12:00:00Z") + limite * 86400000).toISOString().slice(0, 10);
  return { desde: base, limite: lim, dias: limite, comPagamento: comPag, vencido: diaBR(Date.now()) > lim, credito: Math.round(pago * 0.8 * 100) / 100 };
}

const tent = new Map<string, number[]>();
function estourou(chave: string, max: number, janelaMs: number): boolean {
  const agora = Date.now();
  const arr = (tent.get(chave) || []).filter((t) => agora - t < janelaMs);
  tent.set(chave, arr);
  return arr.length >= max;
}
function marcar(chave: string) { const a = tent.get(chave) || []; a.push(Date.now()); tent.set(chave, a); }
async function pushInscrever(sub: any) {
  const ep = String(sub?.endpoint || ""), k = sub?.keys || {};
  if (!/^https:\/\//.test(ep) || ep.length > 600 || !k.p256dh || !k.auth || String(k.p256dh).length > 200 || String(k.auth).length > 100) return { error: "inscrição inválida" };
  const { count } = await sb.from("site_config").select("id", { count: "exact", head: true }).like("id", "push_%");
  if ((count || 0) >= 5000) return { error: "limite de inscritos" };
  const id = "push_" + Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ep)))).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
  const { error } = await sb.from("site_config").upsert({ id, payload: { endpoint: ep, keys: { p256dh: String(k.p256dh), auth: String(k.auth) }, em: new Date().toISOString() }, updated_at: new Date().toISOString() });
  return error ? { error: "não foi possível salvar" } : { ok: true };
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const op = String(body.op || "");
    const params = body.params || {};
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "?";
    const c = await carregar();

    if (op === "links") {
      const L = c.links;
      return json({
        ok: true,
        titulo: txt(L.titulo || "Vilaça Joias", 80),
        subtitulo: txt(L.subtitulo || "Joalheria e Ourivesaria · Juiz de Fora - MG", 160),
        contatos: Array.isArray(L.contatos) ? L.contatos.slice(0, 12).map((b: any) => ({ tipo: txt(b.tipo, 20), titulo: txt(b.titulo, 60), url: txt(b.url, 600) })) : [],
        grupos: Array.isArray(L.grupos) ? L.grupos.slice(0, 12).map((b: any) => ({ titulo: txt(b.titulo, 60), url: txt(b.url, 600) })) : [],
        botoes: Array.isArray(L.botoes) ? L.botoes.slice(0, 20).map((b: any) => ({ titulo: txt(b.titulo, 60), subtitulo: txt(b.subtitulo, 100), url: txt(b.url, 600) })) : [],
        lojas: lojasDaConfig(c),
      });
    }

    if (op === "cartao") {
      const slug = slugDe(txt(params.slug, 60));
      const p = pessoasComCartao(c).find((x) => x.slug === slug);
      if (!slug || !p) return json({ error: "Cartão não encontrado." }, 404);
      const todas = lojasDaConfig(c);
      const minhas = todas.filter((l: any) => p.lojaIds.includes(l.id));
      return json({
        ok: true,
        nome: p.nome,
        lojas: minhas.length ? minhas : todas.slice(0, 1),
        contatos: Array.isArray(c.links.contatos) ? c.links.contatos.slice(0, 12).map((b: any) => ({ tipo: txt(b.tipo, 20), titulo: txt(b.titulo, 60), url: txt(b.url, 600) })) : [],
        titulo: txt(c.links.titulo || "Vilaça Joias", 80),
      });
    }

    if (op === "acompanhar") {
      // Busca: (número da via OU nome, podendo ser parecido) + telefone cadastrado (sempre obrigatório e exato).
      // Só vias de serviço EM ABERTO (a entregar): nunca entregues, canceladas nem compras. Devolve o MESMO card do WhatsApp
      // (acompanhar.html), SEM o código de retirada (esse só aparece no link enviado no dia).
      const FALHA = { error: "Não encontramos nenhuma via em aberto com esses dados. Confira o número da via (ou o nome) e o telefone cadastrado." };
      const via = txt(params.via, 30).toUpperCase().replace(/[^A-Z0-9]/g, "");
      const nome = normNome(txt(params.nome, 120));
      const tel = chaveTel(params.telefone);
      if (estourou("ip:" + ip, 20, 10 * 60_000) || estourou("geral", 300, 60 * 60_000)) {
        return json({ error: "Muitas tentativas. Tente de novo mais tarde ou fale com a loja." }, 429);
      }
      marcar("ip:" + ip); marcar("geral");
      if (!tel || (!via && nome.length < 3) || (via && via.length < 3)) { await espera(300); return json(FALHA, 404); }
      const normVia = (v: unknown) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      const doTel = (r: any) => r.payload && chaveTel(r.payload.telefone) === tel;
      // Candidatas: todas as vias desse telefone (os 4 últimos dígitos ficam juntos em qualquer formato gravado).
      const { data, error } = await sb.from("ordens_servico").select("id,payload").ilike("payload->>telefone", "%" + tel.slice(-4)).limit(300);
      if (error) throw error;
      const FORA = ["rascunho", "cancelado", "entregue", "abandonada"];
      let achadas = (data || []).filter((r: any) => doTel(r) && !FORA.includes(String(r.payload.status)));
      if (via) achadas = achadas.filter((r: any) => normVia(r.payload.codigoVia) === via || normVia(r.payload.via) === via);
      else achadas = achadas.filter((r: any) => nomeParecido(nome, normNome(r.payload.cliente)));
      if (!achadas.length) { await espera(300); return json(FALHA, 404); }
      const lojasCfg: any[] = Array.isArray(c.cfg.lojas) ? c.cfg.lojas : [];
      const nomeLoja = (id: string) => { const l = lojasCfg.find((x: any) => x && x.id === id); return l ? txt(l.nomePublico || l.nome, 80) : null; };
      const itensOs = achadas.map((r: any) => {
        const p = r.payload;
        return {
          tipo: "os", via: String(p.via || p.codigoVia || ""),
          card: {
            cliente: p.cliente, via: p.via || null, loja: nomeLoja(p.lojaId) || p.loja || null, servico: p.serviceTypeName, data: p.data, status: p.status,
            encaixe: !!p.encaixe,
            dataPendente: (p.autorizacao && p.autorizacao.status === "pendente" && p.autorizacao.dataSolicitada && p.autorizacao.dataSolicitada !== p.data) ? p.autorizacao.dataSolicitada : null,
            numeroNota: p.numeroNota || null, descricao: p.descricao || null,
            prazoRetirada: prazoRetirada(p),
          },
        };
      });
      const lista = itensOs;
      return json({ ok: true, envio: "(32) 98830-7617", vias: lista.slice(0, 20) });
    }

    if (op === "push_inscrever") return json(await pushInscrever(params.sub || body.sub));   // R-298: só quem tocou em "Ativar notificações"

    if (op === "clique") {
      // Contagem simples de cliques por botão (só chaves que existem na configuração; nunca guarda dado de quem clicou).
      const chave = slugDe(txt(params.chave, 60));
      const L = c.links;
      const validas = new Set<string>([
        ...(L.contatos || []).map((b: any) => slugDe(b.titulo)), ...(L.grupos || []).map((b: any) => slugDe(b.titulo)),
        ...(L.botoes || []).map((b: any) => slugDe(b.titulo)),
        ...lojasDaConfig(c).flatMap((l: any) => [`${l.id}-maps`, `${l.id}-avaliar`]),
      ]);
      for (const k of CHAVES_FIXAS) validas.add(k);
      if (!chave || !(validas.has(chave) || /^home-[a-z0-9-]{1,50}$/.test(chave))) return json({ ok: true });   // R-293: botões da tela nova (home-*)
      try { await registrarEvento(req, ip, "clique", "cliente", chave, params); } catch (e) { console.error("links_eventos", e); }   // R-184
      const { data: row } = await sb.from("site_config").select("payload").eq("id", "links_cliques").maybeSingle();
      const pl = (row && row.payload) || { total: {}, dias: {} };
      const dia = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
      pl.total[chave] = (Number(pl.total[chave]) || 0) + 1;
      pl.dias[dia] = pl.dias[dia] || {};
      pl.dias[dia][chave] = (Number(pl.dias[dia][chave]) || 0) + 1;
      await sb.from("site_config").upsert({ id: "links_cliques", payload: pl, updated_at: new Date().toISOString() });
      return json({ ok: true });
    }

    if (op === "visita") {   // R-184: a pessoa abriu a página de links ou o cartão de uma vendedora
      const pg = String(params.pagina) === "cartao" ? "cartao:" + (slugDe(txt(params.slug, 60)) || "?") : String(params.pagina) === "promocao" ? "promocao" : "cliente";   // 10/12 (R-236): a página /promocao também conta
      try { await registrarEvento(req, ip, "visita", pg, null, params); } catch (e) { console.error("links_eventos", e); }
      return json({ ok: true });
    }

    if (op === "estatisticas") {   // R-184: INTERNO — só Diretoria/Gerente, com a sessão do app
      const { data: g } = await sb.from("gestao_config").select("users:payload->users").eq("id", "config").single();
      const quem = (Array.isArray(g?.users) ? g!.users : []).find((u: any) => sessaoOk(u, body.senha));
      if (!quem) return json({ error: "Sessão inválida ou expirada." }, 401);
      if (!["diretoria", "gerente"].includes(String(quem.nivel))) return json({ error: "Só Diretoria e Gerente veem a estatística dos links." }, 403);
      const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
      const okData = (x: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || ""));
      const ate = okData(params.ate) ? String(params.ate) : hoje;
      const de = okData(params.de) ? String(params.de) : new Date(Date.parse(ate + "T12:00:00Z") - 29 * 86400_000).toISOString().slice(0, 10);
      // leitura paginada (R-904): o banco devolve no máximo 1000 linhas por consulta
      const ev: any[] = [];
      for (let ini = 0; ini < 200_000; ini += 1000) {
        const { data, error } = await sb.from("links_eventos").select("dia,hora,tipo,pagina,chave,disp,origem,aparelho").gte("dia", de).lte("dia", ate).order("id", { ascending: true }).range(ini, ini + 999);
        if (error) throw error;
        ev.push(...(data || [])); if (!data || data.length < 1000) break;
      }
      const L = c.links; const nomes: Record<string, string> = { ...NOMES_FIXOS }; const grupoDe: Record<string, string> = {};
      for (const b of (L.contatos || [])) { nomes[slugDe(b.titulo)] = txt(b.titulo, 60); grupoDe[slugDe(b.titulo)] = "Contato"; }
      for (const b of (L.botoes || [])) { nomes[slugDe(b.titulo)] = txt(b.titulo, 60); grupoDe[slugDe(b.titulo)] = "Serviços"; }
      for (const b of (L.grupos || [])) { nomes[slugDe(b.titulo)] = txt(b.titulo, 60); grupoDe[slugDe(b.titulo)] = "Grupos de ofertas"; }
      for (const l of lojasDaConfig(c)) { nomes[`${l.id}-maps`] = `${l.nome}: Como chegar`; nomes[`${l.id}-avaliar`] = `${l.nome}: Avaliar`; grupoDe[`${l.id}-maps`] = "Lojas"; grupoDe[`${l.id}-avaliar`] = "Lojas"; }
      const HOME_NOMES: Record<string, string> = { "home-conta": "Área do cliente", "home-promo": "Promoção em destaque", "home-live": "YouTube Live", "home-orcamento": "Orçamento On Line", "home-grupos": "Grupos de ofertas", "home-lojas": "Nossas lojas", "home-reforma": "Reforma Joias", "home-live-aovivo": "Live: foi direto para a live", "home-live-canal": "Live: ir ao canal", "home-live-notificar": "Live: ativou notificações", "home-medida": "Saiba sua medida (vídeo)" };
      const nomeHome = (k: string) => HOME_NOMES[k] || (k.startsWith("home-cat-") ? "Compre On Line: " + k.slice(9) : k.startsWith("home-rede-") ? "Rede: " + k.slice(10) : k.startsWith("home-loja-") ? "Loja: " + k.slice(10) : k.startsWith("home-grupo-") ? "Grupo: " + k.slice(11) : k.replace(/^home-/, "Tela inicial: "));
      for (const e0 of ev) if (typeof e0.chave === "string" && e0.chave.startsWith("home-") && !nomes[e0.chave]) { nomes[e0.chave] = nomeHome(e0.chave); grupoDe[e0.chave] = "Tela inicial"; }
      for (const k of CHAVES_FIXAS) grupoDe[k] = k.includes("reforma") ? "Reforma Joias" : k === "promocao" ? "Promoção" : ["loja-on-line", "minha-conta", "live", "live-agenda"].includes(k) ? "On Line" : "Acompanhar pedido";
      type G = { n: number; d: Set<string> }; const novo = (): G => ({ n: 0, d: new Set() });
      const soma = (m: Map<string, G>, k: string, disp: string) => { let x = m.get(k); if (!x) { x = novo(); m.set(k, x); } x.n++; if (disp) x.d.add(disp); };
      const vis = novo(), cli = novo(), promoV = novo(); const botao = new Map<string, G>(), aba = new Map<string, G>(), cart = new Map<string, G>();
      const diaV = new Map<string, G>(), diaC = new Map<string, G>(), oriV = new Map<string, G>(), oriC = new Map<string, G>(), apV = new Map<string, G>(), apC = new Map<string, G>();
      const horaV = Array(24).fill(0), horaC = Array(24).fill(0), semV = Array(7).fill(0), semC = Array(7).fill(0); const diasDoDisp = new Map<string, Set<string>>();
      for (const e of ev) {
        const dsp = String(e.disp || ""); const h = Math.min(23, Math.max(0, Number(e.hora) || 0)); const ds = new Date(e.dia + "T12:00:00Z").getUTCDay();
        if (e.tipo === "visita") {
          if (String(e.pagina).startsWith("cartao:")) { soma(cart, String(e.pagina).slice(7), dsp); continue; }
          if (String(e.pagina) === "promocao") { promoV.n++; promoV.d.add(dsp); continue; }   // R-236: visitas da página da Promoção (fora das visitas de /cliente)
          vis.n++; vis.d.add(dsp); soma(diaV, e.dia, dsp); soma(oriV, e.origem || "?", dsp); soma(apV, e.aparelho || "?", dsp); horaV[h]++; semV[ds]++;
          let s = diasDoDisp.get(dsp); if (!s) { s = new Set(); diasDoDisp.set(dsp, s); } s.add(e.dia);
        } else if (e.tipo === "clique") {
          cli.n++; cli.d.add(dsp); soma(botao, String(e.chave || "?"), dsp); soma(aba, grupoDe[String(e.chave)] || "Outros", dsp);
          soma(diaC, e.dia, dsp); soma(oriC, e.origem || "?", dsp); soma(apC, e.aparelho || "?", dsp); horaC[h]++; semC[ds]++;
        }
      }
      const pct = (a: number, b: number) => b > 0 ? Math.round((a / b) * 1000) / 10 : 0;
      const lista = (m: Map<string, G>, rot?: (k: string) => string) => Array.from(m.entries()).map(([k, x]) => ({ chave: k, nome: rot ? rot(k) : k, total: x.n, unicos: x.d.size, pct: pct(x.n, cli.n) })).sort((a, b) => b.total - a.total);
      const juntar = (v: Map<string, G>, k: Map<string, G>) => Array.from(new Set([...v.keys(), ...k.keys()])).map((x) => ({ nome: x, visitas: v.get(x)?.n || 0, visitantes: v.get(x)?.d.size || 0, cliques: k.get(x)?.n || 0, clicaram: k.get(x)?.d.size || 0, taxa: pct(k.get(x)?.d.size || 0, v.get(x)?.d.size || 0) })).sort((a, b) => (b.visitas + b.cliques) - (a.visitas + a.cliques));
      const voltaram = Array.from(diasDoDisp.values()).filter((s) => s.size > 1).length;
      const clicaramQueVisitaram = Array.from(cli.d).filter((d) => vis.d.has(d)).length;
      const { data: antigo } = await sb.from("site_config").select("payload").eq("id", "links_cliques").maybeSingle();
      const { count: orcs } = await sb.from("reforma_pedidos").select("id", { count: "exact", head: true }).eq("payload->>origem", "cliente").gte("created_at", de + "T00:00:00-03:00").lte("created_at", ate + "T23:59:59-03:00");
      const { data: pedPromo } = await sb.from("site_pedidos").select("status,itens").eq("origem", "promo").gte("created_at", de + "T00:00:00-03:00").lte("created_at", ate + "T23:59:59-03:00");
      const pagosPromo = (pedPromo || []).filter((p: any) => ["pago", "conferido", "separado", "enviado", "entregue"].includes(String(p.status))).length;
      // R-239: "quem indicou o link" (só métrica): pedidos/pagos por loja ou Instagram
      const NOMES_IND: Record<string, string> = { loja_mc: "Marechal Center", loja_jb: "João Beraldo", loja_jn: "Jardim Norte", instagram: "Vi no Instagram" };
      const indic: Record<string, { pedidos: number; pagos: number; pecas: number }> = {};
      for (const p of pedPromo || []) { const it = ((p as any).itens || [])[0] || {}; const k = String(it.indicacao || "sem"); const o = (indic[k] = indic[k] || { pedidos: 0, pagos: 0, pecas: 0 }); const q = Math.max(1, Math.floor(Number(it.quantidade)) || 1); if (!["expirado", "cancelado"].includes(String((p as any).status))) o.pedidos++; if (["pago", "conferido", "separado", "enviado", "entregue"].includes(String((p as any).status))) { o.pagos++; o.pecas += q; } }
      const indicacoes = Object.keys(indic).map((k) => ({ id: k, nome: NOMES_IND[k] || (k === "sem" ? "Sem resposta (pedido antigo)" : k), ...indic[k] })).sort((a, b) => b.pedidos - a.pedidos);
      const out = {
        ok: true, de, ate,
        promocao: { visitas: promoV.n, visitantes: promoV.d.size, cliquesCard: botao.get("promocao")?.n || 0, pedidos: (pedPromo || []).length, pagos: pagosPromo, indicacoes },
        resumo: { visitas: vis.n, visitantes: vis.d.size, cliques: cli.n, clicaram: cli.d.size, taxaClique: pct(clicaramQueVisitaram || cli.d.size, vis.d.size), cliquesPorVisitante: vis.d.size ? Math.round((cli.n / vis.d.size) * 100) / 100 : 0,
          semClique: Math.max(0, vis.d.size - clicaramQueVisitaram), voltaram, visitasPorVisitante: vis.d.size ? Math.round((vis.n / vis.d.size) * 100) / 100 : 0, orcamentosPedidos: orcs || 0 },
        porBotao: lista(botao, (k) => nomes[k] || k).map((x) => ({ ...x, aba: grupoDe[x.chave] || "Outros" })),
        porAba: lista(aba),
        porDia: Array.from(new Set([...diaV.keys(), ...diaC.keys()])).sort().map((d) => ({ dia: d, visitas: diaV.get(d)?.n || 0, visitantes: diaV.get(d)?.d.size || 0, cliques: diaC.get(d)?.n || 0, clicaram: diaC.get(d)?.d.size || 0 })),
        porOrigem: juntar(oriV, oriC), porAparelho: juntar(apV, apC),
        porHora: horaV.map((v, h) => ({ hora: h, visitas: v, cliques: horaC[h] })), porDiaSemana: semV.map((v, i) => ({ dia: i, visitas: v, cliques: semC[i] })),
        cartoes: Array.from(cart.entries()).map(([k, x]) => ({ cartao: k, visitas: x.n, visitantes: x.d.size })).sort((a, b) => b.visitas - a.visitas),
        contagemAntiga: (antigo && antigo.payload && antigo.payload.total) || {},
      };
      return json(out);
    }

    return json({ error: "Operação inválida." }, 400);
  } catch (e) {
    console.error("cartao-publico", e);
    return json({ error: "Erro interno." }, 500);
  }
});
