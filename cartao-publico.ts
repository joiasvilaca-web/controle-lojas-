// cartao-publico — API PÚBLICA da página de links (/links), do cartão da vendedora (/c/nome) e do
// "Acompanhar meu pedido" por busca. Chamada pelo navegador com a chave anônima (verify_jwt ligado).
//
// REGRA: só devolve campo PÚBLICO. Nunca devolve id de funcionário, e-mail, nível de acesso, CPF, valores,
// observações internas, custo, nem lista de vendedoras (o cartão só abre pelo "nome" exato).
//
// Ops: links · cartao { slug } · acompanhar { via, telefone } ou { nome, telefone } · clique { chave }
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
const STATUS_FORA = ["desligado", "inativo"];

const semAcento = (s: string) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
const slugDe = (s: string) => semAcento(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const MINUSCULAS = new Set(["de", "da", "do", "das", "dos", "e"]);
const bonito = (s: string) => String(s || "").toLowerCase().split(/\s+/).filter(Boolean)
  .map((p, i) => (i > 0 && MINUSCULAS.has(p)) ? p : p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
const soDigitos = (s: unknown) => String(s || "").replace(/\D/g, "");
const txt = (v: unknown, max = 200) => String(v ?? "").slice(0, max);

const normNome = (s: unknown) => semAcento(String(s || "")).toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
function dataEntrega(p: any): string {
  let ms = NaN;
  const r = p.retirada;
  if (r && r.em) ms = Date.parse(r.em);
  if (isNaN(ms) && Number(p.statusEm)) ms = Number(p.statusEm);
  if (isNaN(ms)) return "";
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(ms)).replace(", ", " às ");
}

// Telefone para comparar: DDD + últimos 8 dígitos (ignora o 55 e o 9 extra).
function chaveTel(s: unknown): string {
  let d = soDigitos(s);
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : "";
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
  for (const p of lista) p.slug = cont[p.base] > 1 && p.abrev ? `${p.base}-${p.abrev}` : p.base;
  return lista;
}

// ───── limite de tentativas do "acompanhar" (por instância; some ao reiniciar — é uma barreira extra, a trava
//       principal é exigir via + telefone juntos e nunca dizer qual dos dois errou) ─────
const ETAPAS: Record<string, { titulo: string; texto: string }> = {
  aguardando: { titulo: "Aprovado", texto: "Recebemos a sua autorização. O pedido será enviado à nossa fábrica em breve." },
  enviado_fabrica: { titulo: "Enviado para a fábrica", texto: "Seu pedido está a caminho da nossa fábrica, onde será produzido." },
  em_producao: { titulo: "Em produção", texto: "Sua peça está sendo produzida com todo o cuidado pela nossa equipe." },
  pendencia: { titulo: "Pendência", texto: "Surgiu um detalhe a resolver. Se precisarmos de algo, a loja entra em contato com você." },
  oficina_pronto: { titulo: "Liberado pela fábrica", texto: "Sua peça foi produzida e está a caminho da loja para a conferência final." },
  pronto: { titulo: "Disponível para retirada", texto: "Sua peça está pronta! Para retirar, apresente o código de retirada que enviamos por WhatsApp ao número cadastrado." },
  abandonada: { titulo: "Prazo de retirada encerrado", texto: "O prazo para retirar esta peça terminou. Fale com a loja." },
};

const tent = new Map<string, number[]>();
function estourou(chave: string, max: number, janelaMs: number): boolean {
  const agora = Date.now();
  const arr = (tent.get(chave) || []).filter((t) => agora - t < janelaMs);
  tent.set(chave, arr);
  return arr.length >= max;
}
function marcar(chave: string) { const a = tent.get(chave) || []; a.push(Date.now()); tent.set(chave, a); }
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
      // Dois jeitos: (1) número da via + telefone → mostra só aquela via; (2) nome completo + telefone → lista as vias em aberto.
      // Via entregue: só informa "entregue" com data e hora (nunca abre o acompanhamento).
      const FALHA = { error: "Não encontramos nenhuma via com esses dados. Confira o número da via (ou o nome completo) e o telefone cadastrado." };
      const via = txt(params.via, 30).toUpperCase().replace(/[^A-Z0-9]/g, "");
      const nome = normNome(txt(params.nome, 120));
      const tel = chaveTel(params.telefone);
      if (estourou("ip:" + ip, 20, 10 * 60_000) || estourou("geral", 300, 60 * 60_000)) {
        return json({ error: "Muitas tentativas. Tente de novo mais tarde ou fale com a loja." }, 429);
      }
      marcar("ip:" + ip); marcar("geral");
      let achadas: any[] = [];
      if (via) {
        if (via.length < 3 || !tel) { await espera(300); return json(FALHA, 404); }
        const m = via.match(/^([A-Z]+)(\d+)$/);
        const [r1, r2] = await Promise.all([
          sb.from("ordens_servico").select("id,payload").eq("payload->>codigoVia", via).limit(5),
          m ? sb.from("ordens_servico").select("id,payload").eq("payload->>via", `${m[1]}-${m[2]}`).limit(5) : Promise.resolve({ data: [], error: null } as any),
        ]);
        if (r1.error) throw r1.error;
        if (r2.error) throw r2.error;
        achadas = [...(r1.data || []), ...(r2.data || [])].filter((r: any) => r.payload && chaveTel(r.payload.telefone) === tel);
      } else {
        if (nome.split(" ").length < 2 || !tel) { await espera(300); return json(FALHA, 404); }
        // vogais e c viram curinga para casar com acento ("jose" acha "JOSÉ")
        const padrao = nome.split(" ")[0].replace(/[aeiouc]/g, "_") + "%";
        const { data, error } = await sb.from("ordens_servico").select("id,payload").ilike("payload->>cliente", padrao).limit(400);
        if (error) throw error;
        achadas = (data || []).filter((r: any) => normNome(r.payload && r.payload.cliente) === nome && chaveTel(r.payload.telefone) === tel);
      }
      achadas = achadas.filter((r: any) => r.payload && !["rascunho", "cancelado"].includes(String(r.payload.status)));
      if (!achadas.length) { marcar("ip:" + ip); await espera(300); return json(FALHA, 404); }
      // SEGURANÇA: nunca devolve o link do acompanhamento completo (ele mostra o código de retirada). Só um resumo:
      // etapa, previsão e loja. O link completo, com o código, só vai pelo WhatsApp que a loja envia ao número cadastrado.
      const lojasCfg: any[] = Array.isArray(c.cfg.lojas) ? c.cfg.lojas : [];
      const itens = achadas.map((r: any) => {
        const p = r.payload;
        const numero = String(p.via || p.codigoVia || "");
        if (p.status === "entregue") return { via: numero, entregue: true, entregueEm: dataEntrega(p) };
        const e = ETAPAS[String(p.status)] || ETAPAS.aguardando;
        const l = lojasCfg.find((x: any) => x && x.id === p.lojaId);
        const prev = /^\d{4}-\d{2}-\d{2}/.test(String(p.data || "")) ? String(p.data).slice(0, 10).split("-").reverse().join("/") : "";
        return { via: numero, entregue: false, etapa: e.titulo, texto: e.texto, loja: l ? bonito(txt(l.nomePublico || l.nome, 80)) : "", previsao: p.status === "pronto" ? "" : prev };
      });
      const abertas = itens.filter((i) => !i.entregue);
      // Nome: só as em aberto; se só houver entregues, mostra a(s) entregue(s). Número da via: mostra a via pedida.
      const lista = via ? itens : (abertas.length ? abertas : itens);
      return json({ ok: true, vias: lista.slice(0, 20) });
    }

    if (op === "clique") {
      // Contagem simples de cliques por botão (só chaves que existem na configuração; nunca guarda dado de quem clicou).
      const chave = slugDe(txt(params.chave, 60));
      const L = c.links;
      const validas = new Set<string>([
        ...(L.contatos || []).map((b: any) => slugDe(b.titulo)), ...(L.grupos || []).map((b: any) => slugDe(b.titulo)),
        ...(L.botoes || []).map((b: any) => slugDe(b.titulo)),
        ...lojasDaConfig(c).flatMap((l: any) => [`${l.id}-maps`, `${l.id}-avaliar`]),
      ]);
      if (!chave || !validas.has(chave)) return json({ ok: true });
      const { data: row } = await sb.from("site_config").select("payload").eq("id", "links_cliques").maybeSingle();
      const pl = (row && row.payload) || { total: {}, dias: {} };
      const dia = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
      pl.total[chave] = (Number(pl.total[chave]) || 0) + 1;
      pl.dias[dia] = pl.dias[dia] || {};
      pl.dias[dia][chave] = (Number(pl.dias[dia][chave]) || 0) + 1;
      await sb.from("site_config").upsert({ id: "links_cliques", payload: pl, updated_at: new Date().toISOString() });
      return json({ ok: true });
    }

    return json({ error: "Operação inválida." }, 400);
  } catch (e) {
    console.error("cartao-publico", e);
    return json({ error: "Erro interno." }, 500);
  }
});
