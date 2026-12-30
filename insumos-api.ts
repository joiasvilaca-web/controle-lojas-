// insumos-api v27 (29/12, Felipe — REGRAS.md R-406): CONTROLE DE OURO SIMPLES. Sai a perda de acabamento de 4% para "A recuperar".
//   Entrada e saída da peça seguem como débito e crédito normais (PECA_ENTRADA / PECA_SAIDA). Ao ter o peso de saída, lança a QUEBRA
//   (perda definitiva, sai da bancada): serviço = peso de entrada × quebraServicoPct; pedido (8) = (saída − acessório/pedra) × quebraPedidoPct.
//   Só vale depois do saldo inicial (_config.controleOuroDesde). Ops novas: resumoOuro (devo ter na bancada = Fábrica − peças em processo)
//   e inventário (contar/acertarContagem com modelo 2: devo ter × tenho, corrige o saldo e guarda a sugestão de percentual).
// insumos-api v26 (13/12, R-312): resumoVia devolve `terceirizado` (tag na Oficina).
// insumos-api v21 (13/12, Felipe — REGRAS.md R-311): link da via para FÁBRICA TERCEIRIZADA. op `viaLink` (com sessão, quem vê as vias) cria/reaproveita
//   um link de 30 dias (tabela via_links); `viaLinkRevogar` desativa; `viaPublica` (SEM sessão, só com o token) devolve o cartão da via para quem é de fora:
//   código, tipo, entrega (1 dia antes), descrição, informação interna, itens, observações e fotos — NUNCA valores, pagamento, cliente, telefone, CPF ou vendedora.
// insumos-api v28 (29/12, Felipe — REGRAS.md R-406 etapa 2): a FÁBRICA NÃO LANÇA PESO. Quem lança é a loja (entrada no pedido, saída ao receber).
//   viaAtualizar: ao receber a via a Fábrica confere o peso de entrada (conferencia: { concordo:true } ou { pesos:[{id,entrada}] }); se corrigir,
//   vale o peso dela e a vendedora, a gerência da loja e a diretoria são avisadas. Saiu a trava do peso de saída para liberar a via.
//   op recuperado: ouro/prata recuperado na purificação entra na bancada (só diretoria) e abate a quebra real do período.
// insumos-api v20 (06/12, Felipe — REGRAS.md R-175): FÁBRICA (ex-Fábrica) — via nova (pesoObrigatorio) só sai da fábrica (LIBERADO PELA FÁBRICA)
//   com o peso de saída de todo item de metal. SERVIÇO: perda de acabamento = entrada × perdaAcabamentoPct (_config, padrão 4%) sai do saldo
//   da fábrica para o local "purificacao" (recupera no fim do ano: PERDA_ACABAMENTO, par); ajuste = saída − (entrada − perda): positivo =
//   metal colocado pela fábrica (já sai do saldo da loja pelo peso); negativo = quebra acima do esperado → observação para a fábrica e a diretoria.
// insumos-api v15 (22/11): op `editar` — corrige quantidade/observação de um lançamento (qualquer status da via), com MOTIVO obrigatório.
//   Nada é apagado: estorna o original (ESTORNO, obs "Edição: motivo") e lança o corrigido (payload.editadoDe, motivoEdicao). Envio/Retorno corrigem o par.
//   Pode: a FÁBRICA (qualquer tipo) e quem tem Movimentos (CONSUMO: baixa da via). Não pode: ESTORNO e peso de peça (PECA_*). perm.editarMov vai no init.
// insumos-api v14 (18/11): PESO DAS PEÇAS. Cada item do Pedido pode ter peso de entrada e de saída (g). Com a via na Fábrica
//   (enviado p/ fábrica em diante), a entrada SOMA ao saldo de metal em poder da Fábrica (tipo PECA_ENTRADA) e a saída ABATE (PECA_SAIDA),
//   na loja da via. O metal vem do tipo do produto (ouro → OURO 18K, prata → PRATA 925; muda em insumos._config.pesoMetal).
//   op pesoVia {osId} acerta os lançamentos pelo que está gravado na via (pode chamar quantas vezes quiser: só lança a diferença);
//   viaAtualizar aceita pesos:[{id|idx, saida}] (a Fábrica informa a saída na baixa) e acerta sozinho. Pesos não são obrigatórios.
// insumos-api v12 (09/11: Envio Felipe com escolha das lojas, inclui Reforma Joias; 06/11: Envio Felipe) — card FÁBRICA: vias (O.S.) de todas as lojas + insumos (ouro, prata, cobre, pedras…).
// v13 (10/11): a Fábrica só muda o status de via ENVIADA P/ FÁBRICA / EM PRODUÇÃO / PENDÊNCIA (aguardando saiu); grava statusEm.
// v2: ops vias / via / viaAtualizar. A Fábrica atende todas as lojas, então vê as vias de todas,
// v3: status da Fábrica = oficina_pronto ou pendencia; serviço × fabricação vem do tipo da via.
// v5: quebra padrão (insumos._config.quebraPadraoPct, padrão 5%) e contagem real da Fábrica (insumos_contagens):
//     saldo bruto × saldo com quebra × real contado → quebra real; "acertar" distribui a diferença entre as lojas (PERDA/AJUSTE proporcional).
// v4: status enviado_fabrica (via na Fábrica, em processo) — é o que a Fábrica enxerga por padrão.
// A Fábrica só pode mexer em: status (aguardando/pendencia/oficina_pronto), local da peça (loja/fabrica) e
// observações internas (que a loja vê no Pedido; "avisar a loja" notifica quem é da loja da via).
// A Fábrica não tem CNPJ: cada insumo PERTENCE a uma loja (quem comprou, dona fiscal) e fica
// em um de dois lugares: na própria loja (local "loja") ou em poder da Fábrica (local "oficina").
// Saldo = soma das quantidades por (insumo, loja, local). Tudo é lançamento (Kardex): nada é
// apagado; corrigir = estornar (lança o movimento contrário).
//   COMPRA  +q  na loja dona (local escolhido; normalmente já "oficina")   [dados da nota]
//   ENVIO   −q loja/loja  +q loja/oficina                                  [par]
//   RETORNO −q loja/oficina +q loja/loja                                   [par]
//   CONSUMO −q loja-da-via/oficina — baixa de material numa via (O.S.), serviço ou fabricação
//   PERDA   −q ; AJUSTE ±q ; ESTORNO = contrário de um lançamento
// Sessão (sess_…) validada contra gestao_config, igual ao db-gateway.
// Permissão: módulo "insumos" com abas saldos / movimentos / cadastro / baixaVia.
// Ops: editar, pesoVia, init, salvarInsumo, salvarConfig, saldos, contar, contagens, acertarContagem, movimentos, lancar, consumoVia, estornar, vias, via, viaAtualizar
import { createClient } from "npm:@supabase/supabase-js@2.119.0";   // fixado: npm 2.119.1 com storage-js quebrado

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
const texto = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const num = (v: unknown) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : NaN; };
const ABAS = ["vias", "saldos", "movimentos", "cadastro", "baixaVia"];
/** Via de SERVIÇO (conserto, relógio, gravação) baixa como serviço; o resto (aliança, fabricação, joias) como fabricação. */
const finalidadeDoTipo = (nome: string) => /SERVI|RELOG|GRAVA|CONSERT/i.test(String(nome || "")) ? "servico" : "fabricacao";

/* ---------- R-311: via para fábrica terceirizada (link público, sem valores e sem dados do cliente) ---------- */
const fotosDe = (arr: any) => (Array.isArray(arr) ? arr : []).map((f: any) => f && (f.driveUrl || f.url || f.thumb) || null).filter((u: any) => typeof u === "string" && /^(https:\/\/|data:image\/)/.test(u)).slice(0, 8);
const diaAntes = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "")); if (!m) return ""; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]) - 86400e3); return d.toISOString().slice(0, 10); };
async function viaPublica(b: any): Promise<Response> {
  const token = texto(b.token || (b.params && b.params.token), 80);
  if (!/^[a-f0-9]{40}$/.test(token)) return json({ error: "Link inválido." }, 404);
  const { data: lk } = await admin.from("via_links").select("os_id,expira_em,revogado").eq("token", token).maybeSingle();
  if (!lk || lk.revogado || Date.parse(lk.expira_em) < Date.now()) return json({ error: "Este link não está mais ativo. Peça um novo à Vilaça Joias." }, 404);
  const { data: row } = await admin.from("ordens_servico").select("id,payload").eq("id", lk.os_id).maybeSingle();
  if (!row) return json({ error: "Via não encontrada." }, 404);
  const o: any = row.payload || {};
  const itens = (Array.isArray(o.itens) ? o.itens : []).filter(itemDaFabrica).map((i: any) => ({ descricao: String(i.produto || i.descricao || i.produtoNome || i.nome || ""), qtd: i.quantidade || i.qtd || 1, metal: String(i.metal || ""),
    obs: String(i.observacaoItem || ""), pesoEntrada: pesoNum(i.pesoEntrada) || null, fotos: fotosDe(i.fotos),
    gravacao: i.gravacao && typeof i.gravacao === "object" && (i.gravacao.nome || i.gravacao.observacoes) ? { texto: String(i.gravacao.nome || ""), tipo: String(i.gravacao.tipo || ""), orientacao: String(i.gravacao.orientacao || ""), obs: String(i.gravacao.observacoes || "") } : null }));
  // 13/12 (Felipe): TODAS as observações da via, inclusive as internas (da loja, da fábrica e do sistema), com quem escreveu e as fotos de cada uma
  const obs = (Array.isArray(o.observacoes) ? o.observacoes : []).map((x: any) => ({ descricao: String(x.descricao || x.recado || ""), nome: String(x.nome || ""), origem: String(x.origem || ""), criadoEm: x.criadoEm || null, fotos: fotosDe(x.fotos) }))
    .filter((x: any) => x.descricao || x.fotos.length).slice(-200);
  const tipo = String(o.serviceTypeName || "");
  const cravacao = /CRAVA/i.test([tipo, o.descricao, ...itens.map((i: any) => i.descricao + " " + i.obs)].join(" "));
  // só o que a fábrica precisa para fazer a peça — nada de valores, pagamento, cliente, telefone, CPF ou vendedora
  return json({ ok: true, via: { codigoVia: String(o.codigoVia || o.via || ""), tipo, entregaAte: diaAntes(o.data || ""), status: String(o.status || ""), encaixe: !!o.encaixe, cravacao,
    descricao: String(o.descricao || ""), infoInterna: String(o.infoInterna || ""), itens, fotos: fotosDe(o.fotos), observacoes: obs, validoAte: lk.expira_em } });
}

/* ---------- PESO DAS PEÇAS (v14) ---------- */
/** Status em que a peça já foi enviada para a Fábrica (a entrada conta a partir daqui). */
const STATUS_PESO = ["enviado_fabrica", "em_producao", "pendencia", "oficina_pronto", "pronto", "entregue"];
const PESO_METAL_PADRAO: Record<string, string> = { ouro: "ins_ouro750", prata: "ins_prata925" };
const r4 = (n: number) => Math.round(n * 10000) / 10000;
const pesoNum = (v: unknown) => { const n = num(v); return Number.isFinite(n) && n > 0 ? r4(n) : 0; };
/** R-413: peça de vitrine (leva hoje / a própria peça do ajuste) não vai na via da Fábrica; no ajuste quem vai é o item AJUSTE. */
const itemDaFabrica = (i: any) => !(i && (i.destino === "leva" || i.destino === "ajuste"));
/** Metal do item: o que a tela gravou (pesoMetal) ou, sem isso, o nome do produto (… OURO …, … PRATA …). COURO não é ouro. */
function metalDoItem(it: any): string {
  const m = String((it && it.pesoMetal) || "").toLowerCase();
  if (m === "ouro" || m === "prata") return m;
  if (it && it.semMetal) return ""; // R-192: cadastro "Não controla metal"
  const n = String((it && (it.produto || it.descricao)) || "").toUpperCase();
  if (/(^|[^A-ZÀ-Ú])OURO([^A-ZÀ-Ú]|$)/.test(n)) return "ouro";
  if (/(^|[^A-ZÀ-Ú])PRATA([^A-ZÀ-Ú]|$)/.test(n)) return "prata";
  return "";
}
/** alvo[insumoId] = { ent, sai } em gramas, pelo que está gravado na via. Via fora da Fábrica (rascunho, aprovado, cancelado) = tudo zero. */
function alvoPesos(o: any, mapa: Record<string, string>) {
  const conta = STATUS_PESO.includes(String((o && o.status) || ""));
  const alvo: Record<string, { ent: number; sai: number }> = {};
  const semMetal: string[] = [];
  for (const it of (o && Array.isArray(o.itens) ? o.itens : [])) {
    const e = pesoNum(it && it.pesoEntrada), sd = pesoNum(it && it.pesoSaida);
    if (!e && !sd) continue;
    const ins = mapa[metalDoItem(it)];
    if (!ins) { semMetal.push(String((it && it.produto) || "item")); continue; }
    const a = (alvo[ins] ||= { ent: 0, sai: 0 });
    // R-409: pedido — acessório (pedra, fecho) não é metal: não entra no saldo e é descontado do peso de saída; ouro mandado pela loja entra normal.
    const tp = it.tipoItem === "servico" ? "" : String(it.acessorio || "");
    const acess = tp === "sim" ? e : tp === "ambos" ? pesoNum(it.pesoAcessorio) : 0;
    if (conta) { a.ent = r4(a.ent + (tp === "sim" ? 0 : e)); a.sai = r4(a.sai + (sd ? Math.max(0, sd - acess) : 0)); }
  }
  return { alvo, semMetal, conta };
}
/* QUEBRA-CORE:inicio (funções puras; o teste 322 roda este trecho) */
/** R-406: quebra da via. quer["insumo|finalidade"] = { q, base } em gramas. Só item com peso de saída. */
function quebraDaVia(o: any, mapa: any, pctS: any, pctP: any) {
  const quer: any = {};
  if (!STATUS_PESO.includes(String((o && o.status) || ""))) return quer;
  const viaServ = finalidadeDoTipo((o && o.serviceTypeName) || "") === "servico";
  for (const it of (o && Array.isArray(o.itens) ? o.itens : [])) {
    if (!it || it.devolvido) continue;
    const e = pesoNum(it.pesoEntrada), sd = pesoNum(it.pesoSaida);
    if (!sd) continue;
    const ins = mapa[metalDoItem(it)];
    if (!ins) continue;
    const serv = it.tipoItem ? it.tipoItem === "servico" : viaServ;
    // pedido: quebra só sobre (saída − acessório). R-409: "ouro" = a entrada é ouro (não desconta); "ambos" = ouro na entrada + acessório à parte.
    const tp = String(it.acessorio || "");
    const acess = tp === "ouro" ? 0 : tp === "ambos" ? pesoNum(it.pesoAcessorio) : e;
    const base = serv ? e : r4(Math.max(0, sd - acess));
    if (!(base > 0)) continue;
    const k = ins + "|" + (serv ? "servico" : "fabricacao");
    const a = (quer[k] ||= { q: 0, base: 0 });
    a.base = r4(a.base + base); a.q = r4(a.q + base * (serv ? pctS : pctP) / 100);
  }
  return quer;
}
/** R-406: o inventário mostra a quebra real do período e sugere os percentuais. falta = devo ter − tenho (negativo = sobra). */
function sugestaoQuebra(pctS: any, pctP: any, lancS: any, lancP: any, baseS: any, baseP: any, falta: any) {
  const base = baseS + baseP, lanc = lancS + lancP, real = r4(lanc + falta);
  if (!(base > 0)) return null;
  const r2 = (n: any) => Math.min(30, Math.max(0, Math.round(n * 100) / 100));
  let servico = pctS, pedido = pctP;
  if (lanc > 0) { const f = Math.max(0, real / lanc); servico = r2(pctS * f); pedido = r2(pctP * f); }
  else if (real > 0) { const x = r2(real / base * 100); if (baseS > 0) servico = x; if (baseP > 0) pedido = x; }
  return { servico, pedido, realG: real, realPct: Math.round(real / base * 10000) / 100, lancadoG: r4(lanc), baseG: r4(base) };
}
/* QUEBRA-CORE:fim */
const pctCfg = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 30 ? n : 0; };
/** Status em que a peça está em poder da Fábrica (conta como "em processo" enquanto não tem peso de saída). */
const NA_FABRICA = ["enviado_fabrica", "em_producao", "pendencia", "oficina_pronto"];

/** Diferença entre o que a via pede e o que já está lançado → linhas a lançar. atual/quer: chave "insumo|loja|tipo" → gramas (saída negativa). */
function deltaPesos(atual: Record<string, number>, quer: Record<string, number>) {
  const out: { insumo: string; loja: string; tipo: string; q: number }[] = [];
  for (const k of new Set([...Object.keys(atual), ...Object.keys(quer)])) {
    const d = r4((quer[k] || 0) - (atual[k] || 0));
    if (Math.abs(d) < 0.00005) continue;
    const [insumo, loja, tipo] = k.split("|");
    out.push({ insumo, loja, tipo, q: d });
  }
  return out;
}

/** Mesmo critério do app: o que foi salvo no acesso vale; sem nada salvo, padrão por nível. */
function permissoes(user: any) {
  const nivel = user.nivel || "vendedora";
  const padrao: Record<string, boolean> =
    nivel === "diretoria" || nivel === "gerente" || nivel === "vendedora" ? { vias: true, saldos: true, movimentos: true, cadastro: true, baixaVia: true }
    : nivel === "oficina" ? { vias: true, saldos: true, movimentos: false, cadastro: false, baixaVia: true }
    : { vias: false, saldos: false, movimentos: false, cadastro: false, baixaVia: false };
  const ativoPadrao = true;   // 04/11: vendedora = gerente
  const m = user.permissoes && user.permissoes.insumos;
  const ativo = m && typeof m.ativo === "boolean" ? m.ativo : ativoPadrao;
  const out: Record<string, boolean> = { ativo };
  // "Envio Felipe": quem lança movimentos, ou a Fábrica (06/11)
  out.envioFelipe = ativo && (nivel === "oficina" || nivel === "diretoria" || nivel === "gerente" || !!(m && m.abas && m.abas.movimentos === true));
  // aba salva no acesso vale; sem ela, o padrão do nível (com módulo ligado à mão numa vendedora, as abas salvas no DP decidem)
  for (const a of ABAS) out[a] = ativo && (m && m.abas && typeof m.abas[a] === "boolean" ? m.abas[a] : (ativoPadrao ? padrao[a] : !!(m && m.ativo)));
  out.editarMov = ativo && (nivel === "oficina" || out.movimentos || out.baixaVia);   // 22/11: editar lançamento com motivo
  out.oficina = nivel === "oficina";
  return out;
}

async function todosMovimentos(filtro?: (q: any) => any) {
  const linhas: any[] = [];
  for (let de = 0; de < 200000; de += 1000) {
    let q = admin.from("insumos_movimentos").select("id,insumo_id,loja_id,local,tipo,quantidade,valor_unit,os_id").order("id", { ascending: true }).range(de, de + 999);
    if (filtro) q = filtro(q);
    const { data, error } = await q;
    if (error) throw error;
    linhas.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return linhas;
}
/** saldo[insumo][loja] = { loja, oficina, custoMedio } — custo médio pelas compras com valor. */
function montarSaldos(movs: any[]) {
  const s: Record<string, Record<string, any>> = {};
  for (const m of movs) {
    const a = (s[m.insumo_id] ||= {});
    const l = (a[m.loja_id] ||= { loja: 0, oficina: 0, purificacao: 0, _q: 0, _v: 0 });
    l[m.local] = Math.round(((l[m.local] || 0) + Number(m.quantidade)) * 10000) / 10000;
    if (m.tipo === "COMPRA" && m.valor_unit != null && Number(m.quantidade) > 0) { l._q += Number(m.quantidade); l._v += Number(m.quantidade) * Number(m.valor_unit); }
  }
  for (const a of Object.values(s)) for (const l of Object.values(a)) { l.custoMedio = l._q > 0 ? Math.round((l._v / l._q) * 10000) / 10000 : null; delete l._q; delete l._v; }
  return s;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  try {
    if (b && b.op === "viaPublica") return await viaPublica(b);   // R-311: único ponto sem sessão; só lê, só com o token
    const { data: cfgRow } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
    const config = (cfgRow && cfgRow.payload) || {};
    const user = (config.users || []).find((u: any) => sessaoValida(u, b.senha));
    if (!user) return json({ error: "não autorizado" }, 401);
    const perm = permissoes(user);
    if (!perm.ativo) return json({ error: "Seu acesso não tem o módulo Insumos." }, 403);
    const funcs: any[] = config.funcionarios || [];
    const f = funcs.find((x) => x.id === (user.funcionarioId || user.id));
    const quem = { id: user.funcionarioId || user.id, nome: (f && (String(f.apelido || "").trim() || f.nome)) || user.nome || "" };
    const lojas = (config.lojas || []).map((l: any) => ({ id: l.id, nome: l.nome, abreviacao: l.abreviacao, cor: l.cor, interna: !!l.interna }));
    const lojaValida = (id: string) => lojas.some((l: any) => l.id === id && !l.interna);
    const precisa = (aba: string) => { if (!perm[aba]) throw Object.assign(new Error("Seu acesso não permite esta ação em Insumos."), { status: 403 }); };
    const op = String(b.op || "");
    const p = b.params || {};

    const insumoExiste = async (id: string) => {
      const { data } = await admin.from("insumos").select("id,payload,ativo").eq("id", id).maybeSingle();
      return data;
    };
    const saldoDe = async (insumoId: string, lojaId: string, local: string) => {
      const movs = await todosMovimentos((q) => q.eq("insumo_id", insumoId).eq("loja_id", lojaId));
      const s = montarSaldos(movs);
      const l = (s[insumoId] && s[insumoId][lojaId]) || { loja: 0, oficina: 0, custoMedio: null };
      return { saldo: Number(l[local] || 0), custoMedio: l.custoMedio };
    };
    const cfgInsumos = async (): Promise<any> => { const { data } = await admin.from("insumos").select("payload").eq("id", "_config").maybeSingle(); return (data && data.payload) || {}; };
    const perdaAcabamento = async (): Promise<number> => { const v = Number((await cfgInsumos()).perdaAcabamentoPct); return Number.isFinite(v) && v >= 0 ? v : 4; };
    const quebraPadrao = async (): Promise<number> => {
      const { data } = await admin.from("insumos").select("payload").eq("id", "_config").maybeSingle();
      const v = Number(data && data.payload && data.payload.quebraPadraoPct);
      return Number.isFinite(v) && v >= 0 ? v : 5;
    };
    /** total em poder da Fábrica (todas as lojas) de um insumo */
    const totalOficina = async (insumoId: string) => {
      const movs = await todosMovimentos((q) => q.eq("insumo_id", insumoId));
      const s = montarSaldos(movs)[insumoId] || {};
      const porLoja: Record<string, number> = {};
      let total = 0;
      for (const [lj, v] of Object.entries(s) as any) { porLoja[lj] = Number(v.oficina || 0); total += Number(v.oficina || 0); }
      return { total: Math.round(total * 10000) / 10000, porLoja };
    };
    /** R-406: posição de um metal na Fábrica. bancada (devo ter) = total em poder da Fábrica − peças em processo (entraram e ainda não têm peso de saída). */
    const posicaoOuro = async (insumoId: string) => {
      const movs = await todosMovimentos((q) => q.eq("insumo_id", insumoId).eq("local", "oficina"));
      const porLoja: Record<string, number> = {}; const pecas: Record<string, { ent: number; sai: number }> = {};
      let total = 0;
      for (const m of movs) {
        const q = Number(m.quantidade); total += q; porLoja[m.loja_id] = r4((porLoja[m.loja_id] || 0) + q);
        if (m.os_id && (m.tipo === "PECA_ENTRADA" || m.tipo === "PECA_SAIDA")) { const a = (pecas[m.os_id] ||= { ent: 0, sai: 0 }); if (m.tipo === "PECA_ENTRADA") a.ent += q; else a.sai -= q; }
      }
      const abertas = Object.entries(pecas).filter(([, a]) => a.ent > 0.00005 && a.sai < 0.00005).map(([id]) => id);
      let emProcesso = 0, vias = 0;
      for (let i = 0; i < abertas.length; i += 150) {
        const { data } = await admin.from("ordens_servico").select("id,st:payload->>status").in("id", abertas.slice(i, i + 150));
        for (const r of data || []) if (NA_FABRICA.includes(String((r as any).st || ""))) { emProcesso += pecas[(r as any).id].ent; vias++; }
      }
      total = r4(total); emProcesso = r4(emProcesso);
      return { total, porLoja, emProcesso, vias, bancada: r4(total - emProcesso) };
    };
    /** R-406: quebra lançada (e o peso trabalhado) de um metal desde uma data. */
    const quebraPeriodo = async (insumoId: string, desde: string) => {
      const out = { servico: 0, pedido: 0, baseServico: 0, basePedido: 0, recuperado: 0 };
      if (!desde) return out;
      { const { data: rec } = await admin.from("insumos_movimentos").select("quantidade,payload").eq("insumo_id", insumoId).eq("tipo", "AJUSTE").gte("created_at", desde).limit(1000);
        for (const m of rec || []) if (m.payload && m.payload.purificacao && !m.payload.estornado) out.recuperado = r4(out.recuperado + Number(m.quantidade)); }
      for (let de = 0; de < 100000; de += 1000) {
        const { data, error } = await admin.from("insumos_movimentos").select("finalidade,quantidade,payload").eq("insumo_id", insumoId).eq("tipo", "QUEBRA").gte("created_at", desde).order("id").range(de, de + 999);
        if (error) throw error;
        for (const m of data || []) { const s = m.finalidade === "servico"; const b = Number((m.payload && m.payload.base) || 0);
          if (s) { out.servico = r4(out.servico - Number(m.quantidade)); out.baseServico = r4(out.baseServico + b); } else { out.pedido = r4(out.pedido - Number(m.quantidade)); out.basePedido = r4(out.basePedido + b); } }
        if (!data || data.length < 1000) break;
      }
      return out;
    };
    const ultimoInventario = async (insumoId: string) => {
      const { data } = await admin.from("insumos_contagens").select("*").eq("insumo_id", insumoId).eq("acertada", true).order("id", { ascending: false }).limit(20);
      return (data || []).find((c: any) => c.payload && c.payload.modelo === 2) || null;
    };
    const soDiretoria = () => { if ((user.nivel || "") !== "diretoria") throw Object.assign(new Error("Só a diretoria faz o inventário do ouro e muda os percentuais de quebra."), { status: 403 }); };
    const inserir = async (rows: any[]) => {
      const { data, error } = await admin.from("insumos_movimentos").insert(rows).select("id");
      if (error) throw error;
      return data;
    };

    /** v14: acerta os lançamentos de peso (PECA_ENTRADA / PECA_SAIDA) de uma via pelo que está gravado nela. Só lança a diferença. */
    const reconciliarPeso = async (osId: string) => {
      const { data: os } = await admin.from("ordens_servico").select("id,payload").eq("id", osId).maybeSingle();
      if (!osId) return { ok: false, erro: "Via não informada.", lancados: 0, semMetal: [] as string[] };
      // via apagada: não sobra peso nenhum dela no saldo (tudo o que foi lançado é desfeito)
      const osRef = os || { id: osId, payload: {} };
      const o = osRef.payload || {};
      const lojaId = String(o.lojaId || "");
      const { data: cfgI } = await admin.from("insumos").select("payload").eq("id", "_config").maybeSingle();
      const mapa: Record<string, string> = { ...PESO_METAL_PADRAO, ...((cfgI && cfgI.payload && cfgI.payload.pesoMetal) || {}) };
      const { alvo, semMetal } = alvoPesos(o, mapa);
      const { data: existentes } = await admin.from("insumos").select("id").in("id", Object.keys(alvo).length ? Object.keys(alvo) : ["-"]);
      const existe = new Set((existentes || []).map((x: any) => x.id));
      const { data: movs, error } = await admin.from("insumos_movimentos").select("insumo_id,loja_id,tipo,quantidade,created_at").eq("os_id", osRef.id).in("tipo", ["PECA_ENTRADA", "PECA_SAIDA"]);
      const saidaMaisAntiga = (movs || []).filter((m: any) => m.tipo === "PECA_SAIDA").map((m: any) => String(m.created_at || "")).sort()[0] || "";
      if (error) throw error;
      const atual: Record<string, number> = {};
      for (const m of movs || []) { const k = `${m.insumo_id}|${m.loja_id}|${m.tipo}`; atual[k] = r4((atual[k] || 0) + Number(m.quantidade)); }
      const quer: Record<string, number> = {};
      if (lojaValida(lojaId)) for (const [ins, a] of Object.entries(alvo)) {
        if (!existe.has(ins)) { semMetal.push("insumo " + ins + " não cadastrado"); continue; }
        quer[`${ins}|${lojaId}|PECA_ENTRADA`] = a.ent; quer[`${ins}|${lojaId}|PECA_SAIDA`] = -a.sai;
      }
      const codigoVia = o.codigoVia || o.via || "";
      const rows = deltaPesos(atual, quer).map((d) => ({ insumo_id: d.insumo, loja_id: d.loja, local: "oficina", tipo: d.tipo, quantidade: d.q, os_id: osRef.id, codigo_via: codigoVia,
        finalidade: finalidadeDoTipo(o.serviceTypeName || ""), payload: { por: quem, peso: true, tipoOrdem: o.serviceTypeName || "", status: o.status || "",
          obs: d.tipo === "PECA_ENTRADA" ? (d.q > 0 ? "Peso de entrada da peça" : "Acerto do peso de entrada") : (d.q < 0 ? "Peso de saída da peça" : "Acerto do peso de saída") } }));
      if (rows.length) await inserir(rows);
      // v20: perda de acabamento (serviço, via nova) — par oficina(−) / purificacao(+), sempre acertado pela diferença
      let perdaRows: any[] = [];
      const ehServico = finalidadeDoTipo(o.serviceTypeName || "") === "servico" || (Array.isArray(o.itens) && o.itens.some((it: any) => it && it.tipoItem === "servico"));
      const conta = STATUS_PESO.includes(String(o.status || ""));
      const cfgQ = await cfgInsumos();
      const pct = pctCfg(cfgQ.quebraServicoPct);   // R-406: quebra do serviço (antes: perda de acabamento de 4%)
      const querPerda: Record<string, number> = {};
      const alertas: string[] = [];
      const antesQ = JSON.stringify((Array.isArray(o.itens) ? o.itens : []).map((i: any) => (i && i.quebraServico) || null));
      if (o.pesoObrigatorio && ehServico && lojaValida(lojaId)) {
        for (const it of (Array.isArray(o.itens) ? o.itens : [])) {
          if (!it || it.devolvido || it.tipoItem === "produto") continue;
          const e = pesoNum(it.pesoEntrada), sd = pesoNum(it.pesoSaida);
          const ins = mapa[metalDoItem(it)];
          if (!e || !sd || !ins || !existe.has(ins)) continue;
          const perda = r4(e * pct / 100);
          const ajuste = r4(sd - (e - perda));
          it.quebraServico = { pct, perdaEsperada: perda, ajuste, tipo: ajuste > 0.00005 ? "metal_colocado" : ajuste < -0.00005 ? "quebra_extra" : "ok" };
          if (ajuste < -0.00005 && !it.avisoQuebraEm) {
            it.avisoQuebraEm = Date.now();
            alertas.push(`${String(it.produto || "item").replace(/^\d+\s*-?\s*/, "")}: entrou ${e} g, saiu ${sd} g; quebra padrão ${perda} g (${pct}%), quebra acima do padrão ${r4(-ajuste)} g`);
          }
        }
      }
      const { data: movP } = await admin.from("insumos_movimentos").select("insumo_id,local,quantidade").eq("os_id", osRef.id).eq("tipo", "PERDA_ACABAMENTO");
      const jaP: Record<string, number> = {};
      for (const m of movP || []) if (m.local === "purificacao") jaP[m.insumo_id] = r4((jaP[m.insumo_id] || 0) + Number(m.quantidade));
      for (const ins of new Set([...Object.keys(jaP), ...Object.keys(querPerda)])) {
        const d = r4((querPerda[ins] || 0) - (jaP[ins] || 0));
        if (Math.abs(d) < 0.00005) continue;
        const par = crypto.randomUUID(), pl = { por: quem, par, peso: true, obs: d > 0 ? `Perda de acabamento (${pct}%) — recupera na purificação` : "Acerto da perda de acabamento" };
        perdaRows.push({ insumo_id: ins, loja_id: lojaId, local: "oficina", tipo: "PERDA_ACABAMENTO", quantidade: -d, os_id: osRef.id, codigo_via: codigoVia, finalidade: "servico", payload: pl });
        perdaRows.push({ insumo_id: ins, loja_id: lojaId, local: "purificacao", tipo: "PERDA_ACABAMENTO", quantidade: d, os_id: osRef.id, codigo_via: codigoVia, finalidade: "servico", payload: pl });
      }
      if (perdaRows.length) await inserir(perdaRows);
      // R-406: QUEBRA (perda definitiva) — sai da bancada; acertada pela diferença. Só depois do saldo inicial e para via que ganhou o peso de saída depois dele.
      const desdeQ = String(cfgQ.controleOuroDesde || "");
      const { data: movQ } = await admin.from("insumos_movimentos").select("insumo_id,finalidade,quantidade,payload").eq("os_id", osRef.id).eq("tipo", "QUEBRA");
      const jaQ: Record<string, { q: number; base: number }> = {};
      for (const m of movQ || []) { const a = (jaQ[`${m.insumo_id}|${m.finalidade}`] ||= { q: 0, base: 0 }); a.q = r4(a.q - Number(m.quantidade)); a.base = r4(a.base + Number((m.payload && m.payload.base) || 0)); }
      const valeQ = !!desdeQ && lojaValida(lojaId) && (Object.keys(jaQ).length > 0 || !saidaMaisAntiga || saidaMaisAntiga >= desdeQ);
      const querQ: Record<string, { q: number; base: number }> = valeQ ? quebraDaVia(o, Object.fromEntries(Object.entries(mapa).filter(([, ins]) => existe.has(ins))), pct, pctCfg(cfgQ.quebraPedidoPct)) : {};
      const quebraRows: any[] = [];
      for (const k of new Set([...Object.keys(jaQ), ...Object.keys(querQ)])) {
        const d = r4(((querQ[k] && querQ[k].q) || 0) - ((jaQ[k] && jaQ[k].q) || 0)), dBase = r4(((querQ[k] && querQ[k].base) || 0) - ((jaQ[k] && jaQ[k].base) || 0));
        if (Math.abs(d) < 0.00005 && Math.abs(dBase) < 0.00005) continue;
        const [ins, fin] = k.split("|");
        quebraRows.push({ insumo_id: ins, loja_id: lojaId, local: "oficina", tipo: "QUEBRA", quantidade: -d, os_id: osRef.id, codigo_via: codigoVia, finalidade: fin,
          payload: { por: quem, peso: true, quebra: true, base: dBase, pct: fin === "servico" ? pct : pctCfg(cfgQ.quebraPedidoPct), obs: d > 0 ? `Quebra padrão do ${fin === "servico" ? "serviço" : "pedido"} (perda definitiva)` : "Acerto da quebra padrão" } });
      }
      if (quebraRows.length) await inserir(quebraRows);
      const mudouQ = antesQ !== JSON.stringify((Array.isArray(o.itens) ? o.itens : []).map((i: any) => (i && i.quebraServico) || null));
      if (o.pesoObrigatorio && ehServico && os && (mudouQ || alertas.length)) {
        if (alertas.length) {
          const avisar = (config.users || []).filter((u: any) => !u.bloqueado && (u.nivel === "oficina" || u.nivel === "diretoria")).map((u: any) => u.id);
          o.observacoes = Array.isArray(o.observacoes) ? o.observacoes : [];
          o.observacoes.push({ id: "obs_" + crypto.randomUUID().slice(0, 12), nome: "SISTEMA", descricao: "[QUEBRA] QUEBRA ACIMA DO ESPERADO — " + alertas.join(" · ").toUpperCase(),
            notificarPara: avisar, criadoEm: Date.now(), ciente: false, cienteNome: null, cienteEm: null, fotos: [], origem: "sistema" });
        }
        await admin.from("ordens_servico").update({ payload: o }).eq("id", osRef.id);
      }
      return { ok: true, lancados: rows.length + perdaRows.length + quebraRows.length, semMetal, quebraExtra: alertas };
    };

    if (op === "pesoVia") {   // qualquer pessoa com o módulo: os valores vêm da via gravada, não da tela
      const r = await reconciliarPeso(texto(p.osId, 80));
      if (!r.ok) return json({ error: r.erro }, 400);
      return json(r);
    }

    if (op === "init") {
      let q = admin.from("insumos").select("id,payload,ativo").neq("id", "_config").order("id");
      if (!perm.cadastro) q = q.eq("ativo", true);
      const { data, error } = await q;
      if (error) throw error;
      return json({ ok: true, perm, lojas, quebraPadraoPct: await quebraPadrao(), perdaAcabamentoPct: await perdaAcabamento(), ...(await (async () => { const c = await cfgInsumos(); return { quebraServicoPct: pctCfg(c.quebraServicoPct), quebraPedidoPct: pctCfg(c.quebraPedidoPct), controleOuroDesde: c.controleOuroDesde || null, ouroDiretoria: (user.nivel || "") === "diretoria" }; })()), insumos: (data || []).map((r: any) => ({ id: r.id, ativo: r.ativo, ...r.payload })) });
    }

    if (op === "salvarInsumo") {
      precisa("cadastro");
      const nome = texto(p.nome, 80).toUpperCase();
      if (!nome) return json({ error: "Informe o nome do insumo." }, 400);
      const unidade = ["g", "ct", "un"].includes(p.unidade) ? p.unidade : "g";
      const categoria = ["metal", "pedra", "outro"].includes(p.categoria) ? p.categoria : "outro";
      const payload: any = {
        nome, categoria, unidade,
        teor: texto(p.teor, 20), origemPedra: categoria === "pedra" ? (p.origemPedra === "natural" ? "natural" : "sintetica") : "",
        dimensoes: texto(p.dimensoes, 60), peso: isNaN(num(p.peso)) ? null : num(p.peso), quilates: isNaN(num(p.quilates)) ? null : num(p.quilates),
        ncm: texto(p.ncm, 10).replace(/\D/g, ""), custoRef: isNaN(num(p.custoRef)) ? null : num(p.custoRef), obs: texto(p.obs, 300),
      };
      const id = p.id ? texto(p.id, 60) : "ins_" + crypto.randomUUID().slice(0, 8);
      const { error } = await admin.from("insumos").upsert({ id, payload, ativo: p.ativo !== false, updated_at: new Date().toISOString() });
      if (error) throw error;
      return json({ ok: true, id });
    }

    if (op === "salvarConfig") {
      if (!perm.cadastro && !perm.movimentos) throw Object.assign(new Error("Seu acesso não permite alterar a quebra padrão."), { status: 403 });
      const atual = await cfgInsumos();
      const novo: any = { ...atual };
      if (p.quebraPadraoPct !== undefined) { const v = num(p.quebraPadraoPct); if (!(v >= 0 && v <= 100)) return json({ error: "Informe a quebra padrão entre 0 e 100%." }, 400); novo.quebraPadraoPct = v; }
      if (p.perdaAcabamentoPct !== undefined) { const v = num(p.perdaAcabamentoPct); if (!(v >= 0 && v <= 30)) return json({ error: "Informe a perda de acabamento entre 0 e 30%." }, 400); novo.perdaAcabamentoPct = v; }
      for (const k of ["quebraServicoPct", "quebraPedidoPct"]) if (p[k] !== undefined) {   // R-406: só a diretoria
        soDiretoria();
        const v = num(p[k]); if (!(v >= 0 && v <= 30)) return json({ error: "Informe a quebra entre 0 e 30%." }, 400);
        novo[k] = v;
      }
      const { error } = await admin.from("insumos").upsert({ id: "_config", payload: novo, ativo: false, updated_at: new Date().toISOString() });
      if (error) throw error;
      return json({ ok: true, quebraPadraoPct: novo.quebraPadraoPct, perdaAcabamentoPct: novo.perdaAcabamentoPct, quebraServicoPct: pctCfg(novo.quebraServicoPct), quebraPedidoPct: pctCfg(novo.quebraPedidoPct) });
    }

    if (op === "resumoOuro") {   // R-406
      precisa("saldos");
      const cfg = await cfgInsumos();
      const { data: mets } = await admin.from("insumos").select("id,payload,ativo").neq("id", "_config").eq("ativo", true);
      const metais: any[] = [];
      for (const m of (mets || []).filter((x: any) => x.payload && x.payload.categoria === "metal").sort((a: any, b: any) => String(a.payload.nome).localeCompare(String(b.payload.nome)))) {
        const pos = await posicaoOuro(m.id), ult = await ultimoInventario(m.id);
        const desde = String((ult && ult.created_at) || cfg.controleOuroDesde || "");
        if (!pos.total && !pos.emProcesso && !ult) continue;
        metais.push({ id: m.id, nome: m.payload.nome, unidade: m.payload.unidade || "g", total: pos.total, emProcesso: pos.emProcesso, vias: pos.vias, bancada: pos.bancada, desde: desde || null, quebra: await quebraPeriodo(m.id, desde),
          ultimo: ult ? { id: ult.id, em: ult.created_at, devo: Number(ult.saldo_sistema), tenho: Number(ult.quantidade_real), por: (ult.payload.por && ult.payload.por.nome) || "", inicial: !!ult.payload.inicial } : null });
      }
      return json({ ok: true, metais, quebraServicoPct: pctCfg(cfg.quebraServicoPct), quebraPedidoPct: pctCfg(cfg.quebraPedidoPct), controleOuroDesde: cfg.controleOuroDesde || null, diretoria: (user.nivel || "") === "diretoria" });
    }

    if (op === "recuperado") {   // R-406: ouro/prata recuperado na purificação volta para a bancada
      soDiretoria();
      const ins = await insumoExiste(texto(p.insumoId, 60));
      if (!ins || ins.id === "_config" || ins.payload.categoria !== "metal") return json({ error: "Escolha o metal recuperado." }, 400);
      const q = num(p.quantidade);
      if (!(q > 0)) return json({ error: "Informe quantos gramas foram recuperados." }, 400);
      const pos = await posicaoOuro(ins.id);
      const lojasReais = lojas.filter((l: any) => !l.interna).map((l: any) => l.id);
      const alvo = (Object.entries(pos.porLoja).filter(([lj, v]) => v > 0 && lojasReais.includes(lj)).sort((a, b) => b[1] - a[1])[0] || [])[0] || lojasReais[0];
      if (!alvo) return json({ error: "Sem loja para lançar o metal recuperado." }, 400);
      const obs = texto(p.obs, 200);
      await inserir([{ insumo_id: ins.id, loja_id: alvo, local: "oficina", tipo: "AJUSTE", quantidade: r4(q), payload: { por: quem, purificacao: true, obs: "Recuperado na purificação" + (obs ? " — " + obs : "") } }]);
      return json({ ok: true, quantidade: r4(q) });
    }

    if (op === "contar" && Number(p.modelo) === 2) {   // R-406: inventário da bancada (devo ter × tenho)
      soDiretoria();
      const ins = await insumoExiste(texto(p.insumoId, 60));
      if (!ins || ins.id === "_config" || ins.payload.categoria !== "metal") return json({ error: "Escolha o metal do inventário." }, 400);
      const real = num(p.quantidade);
      if (!(real >= 0)) return json({ error: "Informe quanto você pesou na bancada." }, 400);
      const cfg = await cfgInsumos(), pos = await posicaoOuro(ins.id), ult = await ultimoInventario(ins.id);
      const inicial = !cfg.controleOuroDesde;
      const desde = String((ult && ult.created_at) || cfg.controleOuroDesde || "");
      const qb = await quebraPeriodo(ins.id, desde);
      const falta = r4(pos.bancada - r4(real));
      const pS = pctCfg(cfg.quebraServicoPct), pP = pctCfg(cfg.quebraPedidoPct);
      const sugestao = inicial ? null : sugestaoQuebra(pS, pP, qb.servico, qb.pedido, qb.baseServico, qb.basePedido, r4(falta - qb.recuperado));   // o recuperado na purificação abate a quebra real
      const payload = { por: quem, obs: texto(p.obs, 300), modelo: 2, inicial, total: pos.total, emProcesso: pos.emProcesso, vias: pos.vias, desde: desde || null, quebra: qb, pct: { servico: pS, pedido: pP }, sugestao };
      const { data, error } = await admin.from("insumos_contagens").insert({ insumo_id: ins.id, quantidade_real: r4(real), saldo_sistema: pos.bancada, quebra_padrao_pct: 0, payload }).select("id").single();
      if (error) throw error;
      return json({ ok: true, id: data.id, devo: pos.bancada, tenho: r4(real), falta, inicial, sugestao });
    }

    if (op === "contar") {
      precisa("saldos");
      const ins = await insumoExiste(texto(p.insumoId, 60));
      if (!ins || ins.id === "_config") return json({ error: "Insumo não encontrado." }, 400);
      if (ins.payload.categoria !== "metal") return json({ error: "A contagem com quebra vale só para metais." }, 400);
      const real = num(p.quantidade);
      if (!(real >= 0)) return json({ error: "Informe a quantidade real contada na Fábrica." }, 400);
      const { total } = await totalOficina(ins.id);
      const pct = await quebraPadrao();
      const { data, error } = await admin.from("insumos_contagens").insert({ insumo_id: ins.id, quantidade_real: Math.round(real * 10000) / 10000, saldo_sistema: total, quebra_padrao_pct: pct, payload: { por: quem, obs: texto(p.obs, 300) } }).select("id").single();
      if (error) throw error;
      return json({ ok: true, id: data.id });
    }

    if (op === "contagens") {
      precisa("saldos");
      let q = admin.from("insumos_contagens").select("*").order("id", { ascending: false }).limit(Math.min(Number(p.limite) || 100, 500));
      if (p.insumoId) q = q.eq("insumo_id", texto(p.insumoId, 60));
      const { data, error } = await q;
      if (error) throw error;
      return json({ ok: true, contagens: data || [] });
    }

    if (op === "acertarContagem") {
      precisa("movimentos");
      const { data: c } = await admin.from("insumos_contagens").select("*").eq("id", Number(p.id)).maybeSingle();
      if (!c) return json({ error: "Contagem não encontrada." }, 404);
      if (c.acertada) return json({ error: "Esta contagem já foi acertada." }, 409);
      // só vale se for a contagem mais recente do insumo e o saldo do sistema não mudou desde então
      const { data: mais } = await admin.from("insumos_contagens").select("id").eq("insumo_id", c.insumo_id).gt("id", c.id).limit(1);
      if (mais && mais.length) return json({ error: "Há uma contagem mais recente deste insumo. Acerte a mais recente." }, 409);
      if (c.payload && c.payload.modelo === 2) {   // R-406: corrige a bancada para o que foi pesado (falta = PERDA dividida entre as lojas; sobra = AJUSTE)
        soDiretoria();
        const pos = await posicaoOuro(c.insumo_id);
        if (Math.abs(pos.bancada - Number(c.saldo_sistema)) > 0.0001) return json({ error: `O saldo mudou desde o inventário (era ${c.saldo_sistema} g, agora ${pos.bancada} g). Faça um novo inventário.` }, 409);
        const dif2 = r4(Number(c.quantidade_real) - pos.bancada);
        const rot = c.payload.inicial ? "Saldo inicial do controle de ouro" : `Inventário #${c.id}`;
        const rows2: any[] = [];
        const lojasReais = lojas.filter((l: any) => !l.interna).map((l: any) => l.id);
        const comSaldo = Object.entries(pos.porLoja).filter(([lj, v]) => v > 0 && lojasReais.includes(lj)).sort((a, b) => b[1] - a[1]);
        if (dif2 < 0 && comSaldo.length) {
          const soma = comSaldo.reduce((t, [, v]) => t + v, 0); let resto = -dif2;
          comSaldo.forEach(([lj, v], i) => { const parte = i === comSaldo.length - 1 ? resto : r4((-dif2) * (v / soma)); resto = r4(resto - parte);
            if (parte > 0) rows2.push({ insumo_id: c.insumo_id, loja_id: lj, local: "oficina", tipo: "PERDA", quantidade: -parte, payload: { por: quem, obs: `${rot}: falta na bancada`, quebra: true, inventario: true, contagemId: c.id } }); });
        } else if (dif2 !== 0) {
          const alvo2 = (comSaldo[0] && comSaldo[0][0]) || lojasReais[0];
          if (!alvo2) return json({ error: "Sem loja para lançar o ajuste." }, 400);
          rows2.push({ insumo_id: c.insumo_id, loja_id: alvo2, local: "oficina", tipo: "AJUSTE", quantidade: dif2, payload: { por: quem, obs: `${rot}: ${dif2 > 0 ? "sobra" : "falta"} na bancada`, inventario: true, contagemId: c.id } });
        }
        if (rows2.length) await inserir(rows2);
        await admin.from("insumos_contagens").update({ acertada: true }).eq("id", c.id);
        if (c.payload.inicial) { const cfg = await cfgInsumos(); if (!cfg.controleOuroDesde) await admin.from("insumos").upsert({ id: "_config", payload: { ...cfg, controleOuroDesde: new Date().toISOString() }, ativo: false, updated_at: new Date().toISOString() }); }
        return json({ ok: true, lancamentos: rows2.length, ajuste: dif2, inicial: !!c.payload.inicial });
      }
      const { total, porLoja } = await totalOficina(c.insumo_id);
      if (Math.abs(total - Number(c.saldo_sistema)) > 0.0001) return json({ error: `O saldo da Fábrica mudou desde a contagem (era ${c.saldo_sistema}, agora ${total}). Faça uma nova contagem.` }, 409);
      const dif = Math.round((Number(c.quantidade_real) - total) * 10000) / 10000; // negativo = quebra
      if (dif === 0) { await admin.from("insumos_contagens").update({ acertada: true }).eq("id", c.id); return json({ ok: true, nada: true }); }
      const lojasComSaldo = Object.entries(porLoja).filter(([, v]) => v > 0);
      let rows: any[] = [];
      if (dif < 0) {
        if (total <= 0) return json({ error: "Não há saldo na Fábrica para distribuir a quebra." }, 400);
        let resto = -dif;
        lojasComSaldo.forEach(([lj, v], i) => {
          const parte = i === lojasComSaldo.length - 1 ? resto : Math.round((-dif) * (v / total) * 10000) / 10000;
          resto = Math.round((resto - parte) * 10000) / 10000;
          if (parte > 0) rows.push({ insumo_id: c.insumo_id, loja_id: lj, local: "oficina", tipo: "PERDA", quantidade: -parte, payload: { por: quem, obs: `Quebra real da contagem #${c.id}`, quebra: true, contagemId: c.id } });
        });
      } else {
        // sobra: soma à loja com mais saldo na Fábrica (ou à primeira loja com movimento)
        const alvo = (lojasComSaldo.sort((a, b) => b[1] - a[1])[0] || Object.entries(porLoja)[0] || [null])[0];
        if (!alvo) return json({ error: "Sem loja para lançar a sobra." }, 400);
        rows.push({ insumo_id: c.insumo_id, loja_id: alvo, local: "oficina", tipo: "AJUSTE", quantidade: dif, payload: { por: quem, obs: `Sobra real da contagem #${c.id}`, contagemId: c.id } });
      }
      await inserir(rows);
      await admin.from("insumos_contagens").update({ acertada: true }).eq("id", c.id);
      return json({ ok: true, lancamentos: rows.length });
    }

    if (op === "saldos") {
      precisa("saldos");
      return json({ ok: true, saldos: montarSaldos(await todosMovimentos()) });
    }

    if (op === "movimentos") {
      if (!perm.saldos && !perm.movimentos && !perm.baixaVia) precisa("saldos");
      let q = admin.from("insumos_movimentos").select("*").order("id", { ascending: false }).limit(Math.min(Number(p.limite) || 300, 1000));
      if (p.osId) q = q.eq("os_id", texto(p.osId, 80));
      else if (!perm.saldos && !perm.movimentos) return json({ error: "Sem acesso aos movimentos." }, 403);
      if (p.insumoId) q = q.eq("insumo_id", texto(p.insumoId, 60));
      if (p.lojaId) q = q.eq("loja_id", texto(p.lojaId, 60));
      if (p.tipo) q = q.eq("tipo", texto(p.tipo, 20));
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(p.de || ""))) q = q.gte("created_at", p.de + "T00:00:00-03:00");
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(p.ate || ""))) q = q.lte("created_at", p.ate + "T23:59:59-03:00");
      const { data, error } = await q;
      if (error) throw error;
      return json({ ok: true, movimentos: data || [] });
    }

    if (op === "lancar") {
      const tipo = String(p.tipo || "");
      if (tipo === "ENVIO_FELIPE") { if (!perm.envioFelipe && !perm.movimentos) precisa("movimentos"); } else precisa("movimentos");
      if (!["COMPRA", "ENVIO", "RETORNO", "PERDA", "AJUSTE", "ENVIO_FELIPE"].includes(tipo)) return json({ error: "Tipo de lançamento inválido." }, 400);
      const ins = await insumoExiste(texto(p.insumoId, 60));
      if (!ins) return json({ error: "Insumo não encontrado." }, 400);
      if (tipo === "ENVIO_FELIPE") {
        // 06/11: a quantidade entra no crédito de Vilaça (loja_mc), JV (loja_jb) e Jardim Norte (loja_jn), dividida igualmente.
        // 09/11: a Fábrica pode marcar também a Reforma Joias (loja_rj): `p.lojas` = lojas que recebem (padrão: as 3 de sempre)
        let qt = num(p.quantidade);
        if (!(qt > 0)) return json({ error: "Informe uma quantidade maior que zero." }, 400);
        qt = Math.round(qt * 10000) / 10000;
        const PERMITIDAS = ["loja_mc", "loja_jb", "loja_jn", "loja_rj"];
        const pedidas: string[] = Array.isArray(p.lojas) && p.lojas.length ? p.lojas.map((x: unknown) => String(x)).filter((x: string) => PERMITIDAS.includes(x)) : ["loja_mc", "loja_jb", "loja_jn"];
        const destinos = Array.from(new Set(pedidas)).filter(lojaValida);
        if (!destinos.length) return json({ error: "Escolha pelo menos uma loja para receber o envio." }, 400);
        const nDest = destinos.length;
        const cota = Math.floor((qt / nDest) * 10000) / 10000;
        const resto = Math.round((qt - cota * nDest) * 10000) / 10000;   // sobra de arredondamento vai para a 1ª loja
        const par = crypto.randomUUID();
        const localF = p.local === "loja" ? "loja" : "oficina";
        const r = await inserir(destinos.map((lj, i) => ({ insumo_id: ins.id, loja_id: lj, local: localF, tipo, quantidade: i === 0 ? Math.round((cota + resto) * 10000) / 10000 : cota,
          payload: { por: quem, obs: texto(p.obs, 300), par, totalEnviado: qt, divisao: "igual" } })));
        return json({ ok: true, ids: r.map((x: any) => x.id), cota, resto });
      }
      const lojaId = texto(p.lojaId, 60);
      if (!lojaValida(lojaId)) return json({ error: "Escolha a loja dona do insumo (a Fábrica não é dona de estoque)." }, 400);
      let q = num(p.quantidade);
      if (!(q > 0)) return json({ error: "Informe uma quantidade maior que zero." }, 400);
      q = Math.round(q * 10000) / 10000;
      const local = p.local === "loja" ? "loja" : "oficina";
      const base = { insumo_id: ins.id, loja_id: lojaId };
      const pl = { por: quem, obs: texto(p.obs, 300) };
      const conferir = async (lugar: string) => {
        const { saldo } = await saldoDe(ins.id, lojaId, lugar);
        if (saldo < q && p.forcar !== true) throw Object.assign(new Error(`Saldo insuficiente (${saldo} ${ins.payload.unidade || ""} ${lugar === "oficina" ? "na Fábrica" : "na loja"}).`), { status: 409, saldo });
      };
      if (tipo === "COMPRA") {
        const v = num(p.valorUnit);
        const fiscal = { fornecedor: texto(p.fornecedor, 120), cnpjFornecedor: texto(p.cnpjFornecedor, 20), nf: texto(p.nf, 20), chave: texto(p.chave, 44).replace(/\D/g, ""), cfop: texto(p.cfop, 6), dataNota: /^\d{4}-\d{2}-\d{2}$/.test(String(p.dataNota || "")) ? p.dataNota : null };
        const r = await inserir([{ ...base, local, tipo, quantidade: q, valor_unit: isNaN(v) ? null : v, payload: { ...pl, fiscal } }]);
        return json({ ok: true, ids: r.map((x: any) => x.id) });
      }
      if (tipo === "ENVIO" || tipo === "RETORNO") {
        const de = tipo === "ENVIO" ? "loja" : "oficina", para = tipo === "ENVIO" ? "oficina" : "loja";
        await conferir(de);
        const par = crypto.randomUUID();
        const r = await inserir([
          { ...base, local: de, tipo, quantidade: -q, payload: { ...pl, par } },
          { ...base, local: para, tipo, quantidade: q, payload: { ...pl, par } },
        ]);
        return json({ ok: true, ids: r.map((x: any) => x.id) });
      }
      if (tipo === "PERDA") {
        await conferir(local);
        const r = await inserir([{ ...base, local, tipo, quantidade: -q, payload: pl }]);
        return json({ ok: true, ids: r.map((x: any) => x.id) });
      }
      // AJUSTE: sinal escolhido na tela (inventário)
      const sinal = p.sinal === "-" ? -1 : 1;
      if (sinal < 0) await conferir(local);
      const r = await inserir([{ ...base, local, tipo, quantidade: sinal * q, payload: pl }]);
      return json({ ok: true, ids: r.map((x: any) => x.id) });
    }

    if (op === "consumoVia") {
      precisa("baixaVia");
      const osId = texto(p.osId, 80);
      const { data: os } = await admin.from("ordens_servico").select("id,payload").eq("id", osId).maybeSingle();
      if (!os) return json({ error: "Via (O.S.) não encontrada." }, 404);
      const lojaId = os.payload && os.payload.lojaId;
      if (!lojaValida(lojaId)) return json({ error: "A via não tem uma loja válida — o material sai do estoque da loja da via." }, 400);
      const codigoVia = (os.payload && (os.payload.codigoVia || os.payload.via)) || "";
      const itens = Array.isArray(p.itens) ? p.itens.slice(0, 30) : [];
      // serviço × fabricação é fixo pelo tipo da via (não vem da tela)
      const finalidadeVia = finalidadeDoTipo((os.payload && os.payload.serviceTypeName) || "");
      if (!itens.length) return json({ error: "Informe ao menos um insumo." }, 400);
      const rows: any[] = [];
      const faltas: string[] = [];
      for (const it of itens) {
        const ins = await insumoExiste(texto(it.insumoId, 60));
        if (!ins) return json({ error: "Insumo não encontrado." }, 400);
        let q = num(it.quantidade);
        if (!(q > 0)) return json({ error: `Quantidade inválida para ${ins.payload.nome}.` }, 400);
        q = Math.round(q * 10000) / 10000;
        const { saldo, custoMedio } = await saldoDe(ins.id, lojaId, "oficina");
        if (saldo < q) faltas.push(`${ins.payload.nome}: saldo na Fábrica ${saldo} ${ins.payload.unidade || ""}`);
        rows.push({ insumo_id: ins.id, loja_id: lojaId, local: "oficina", tipo: "CONSUMO", quantidade: -q, valor_unit: custoMedio,
          os_id: os.id, codigo_via: codigoVia, finalidade: finalidadeVia,
          payload: { por: quem, obs: texto(it.obs, 300), tipoOrdem: (os.payload && os.payload.serviceTypeName) || "" } });
      }
      if (faltas.length && p.forcar !== true) return json({ error: "Saldo insuficiente na Fábrica para a loja da via.", faltas }, 409);
      const r = await inserir(rows);
      return json({ ok: true, ids: r.map((x: any) => x.id) });
    }

    if (op === "estornar") {
      const id = Number(p.id);
      const { data: m } = await admin.from("insumos_movimentos").select("*").eq("id", id).maybeSingle();
      if (!m) return json({ error: "Lançamento não encontrado." }, 404);
      precisa(m.tipo === "CONSUMO" ? "baixaVia" : "movimentos");
      if (m.tipo === "ESTORNO") return json({ error: "Um estorno não pode ser estornado." }, 400);
      if (m.tipo === "PECA_ENTRADA" || m.tipo === "PECA_SAIDA" || m.tipo === "PERDA_ACABAMENTO" || m.tipo === "QUEBRA") return json({ error: "Peso de peça não se estorna aqui: corrija o peso no item da via (Pedido ou baixa da Fábrica) e o lançamento se acerta sozinho." }, 400);
      // movimentos em par (envio/retorno) são estornados juntos
      let alvo: any[] = [m];
      if (m.payload && m.payload.par) {
        const { data } = await admin.from("insumos_movimentos").select("*").eq("payload->>par", m.payload.par);
        alvo = data || [m];
      }
      if (alvo.some((x) => x.payload && x.payload.estornado)) return json({ error: "Esse lançamento já foi estornado." }, 409);
      const motivo = texto(p.motivo, 200);
      const rows = alvo.map((x) => ({ insumo_id: x.insumo_id, loja_id: x.loja_id, local: x.local, tipo: "ESTORNO", quantidade: -Number(x.quantidade), valor_unit: x.valor_unit,
        os_id: x.os_id, codigo_via: x.codigo_via, finalidade: x.finalidade, ref_id: x.id, payload: { por: quem, obs: motivo, tipoOriginal: x.tipo } }));
      await inserir(rows);
      for (const x of alvo) await admin.from("insumos_movimentos").update({ payload: { ...(x.payload || {}), estornado: true, estornadoPor: quem, estornadoEm: new Date().toISOString() } }).eq("id", x.id);
      return json({ ok: true });
    }

    if (op === "editar") {
      const id = Number(p.id);
      const motivo = texto(p.motivo, 300);
      if (motivo.replace(/\s+/g, "").length < 5) return json({ error: "Escreva o motivo da alteração (pelo menos 5 letras)." }, 400);
      const { data: m } = await admin.from("insumos_movimentos").select("*").eq("id", id).maybeSingle();
      if (!m) return json({ error: "Lançamento não encontrado." }, 404);
      if (m.tipo === "ESTORNO") return json({ error: "Um estorno não pode ser editado." }, 400);
      if (m.tipo === "PECA_ENTRADA" || m.tipo === "PECA_SAIDA" || m.tipo === "PERDA_ACABAMENTO" || m.tipo === "QUEBRA") return json({ error: "Peso de peça se corrige no item da via (Pedido ou baixa da Fábrica)." }, 400);
      if (m.payload && m.payload.estornado) return json({ error: "Esse lançamento já foi estornado ou editado. Edite o lançamento novo." }, 409);
      const pode = perm.oficina || (m.tipo === "CONSUMO" ? perm.baixaVia : m.tipo === "ENVIO_FELIPE" ? (perm.envioFelipe || perm.movimentos) : perm.movimentos);
      if (!perm.ativo || !pode) return json({ error: "Seu acesso não permite editar este lançamento." }, 403);
      let q = num(p.quantidade);
      if (!(q > 0)) return json({ error: "Informe uma quantidade maior que zero." }, 400);
      q = Math.round(q * 10000) / 10000;
      let alvo: any[] = [m];
      if ((m.tipo === "ENVIO" || m.tipo === "RETORNO") && m.payload && m.payload.par) {
        const { data } = await admin.from("insumos_movimentos").select("*").eq("payload->>par", m.payload.par);
        alvo = (data || [m]).filter((x: any) => x.tipo === m.tipo);
        if (alvo.some((x) => x.payload && x.payload.estornado)) return json({ error: "Esse lançamento já foi estornado ou editado." }, 409);
      }
      const obsNova = p.obs !== undefined ? texto(p.obs, 300) : texto(m.payload && m.payload.obs, 300);
      const parNovo = alvo.length > 1 ? crypto.randomUUID() : (m.payload && m.payload.par) || undefined;
      const agora = new Date().toISOString();
      const estornos = alvo.map((x) => ({ insumo_id: x.insumo_id, loja_id: x.loja_id, local: x.local, tipo: "ESTORNO", quantidade: -Number(x.quantidade), valor_unit: x.valor_unit,
        os_id: x.os_id, codigo_via: x.codigo_via, finalidade: x.finalidade, ref_id: x.id, payload: { por: quem, obs: "Edição: " + motivo, tipoOriginal: x.tipo, edicao: true } }));
      const novos = alvo.map((x) => {
        const { estornado, estornadoPor, estornadoEm, ...plBase } = (x.payload || {}) as any;
        const sinal = Number(x.quantidade) < 0 ? -1 : 1;
        return { insumo_id: x.insumo_id, loja_id: x.loja_id, local: x.local, tipo: x.tipo, quantidade: sinal * q, valor_unit: x.valor_unit,
          os_id: x.os_id, codigo_via: x.codigo_via, finalidade: x.finalidade, ref_id: x.id,
          payload: { ...plBase, obs: obsNova, ...(parNovo ? { par: parNovo } : {}), editadoDe: x.id, motivoEdicao: motivo, editadoPor: quem, editadoEm: agora, por: quem } };
      });
      await inserir(estornos);
      const novosIds = await inserir(novos);
      for (const x of alvo) await admin.from("insumos_movimentos").update({ payload: { ...(x.payload || {}), estornado: true, editado: true, estornadoPor: quem, estornadoEm: agora, motivoEdicao: motivo } }).eq("id", x.id);
      return json({ ok: true, ids: (novosIds || []).map((x: any) => x.id) });
    }

    /* ---------- VIAS (O.S.) ---------- */
    const STATUS_VIA = ["rascunho", "aguardando", "enviado_fabrica", "em_producao", "pendencia", "oficina_pronto", "pronto", "entregue", "cancelado"];
    const STATUS_OFICINA = ["enviado_fabrica", "em_producao", "pendencia", "oficina_pronto"];
    const resumoVia = (r: any) => {
      const o = r.payload || {};
      const obs = Array.isArray(o.observacoes) ? o.observacoes : [];
      const itensRaw = Array.isArray(o.itens) ? o.itens : [];
      const itens = itensRaw.map((i: any, idx: number) => [i, idx] as [any, number]).filter(([i]) => itemDaFabrica(i)).map(([i, idx]) => ({ id: String(i.id || ""), idx, descricao: String(i.produto || i.descricao || i.produtoNome || i.nome || ""), qtd: i.quantidade || i.qtd || 1,
        metal: String(i.metal || ""), obs: String(i.observacaoItem || ""), pesoEntrada: pesoNum(i.pesoEntrada) || null, pesoSaida: pesoNum(i.pesoSaida) || null, pesoLoja: pesoNum(i.pesoLoja) || null, tipoItem: String(i.tipoItem || ""), acessorio: String(i.acessorio || ""), pesoAcessorio: pesoNum(i.pesoAcessorio) || null, pesoCorrigido: i.pesoCorrigido || null, quebra: i.quebraServico || null, pesoMetal: metalDoItem(i),
        fotos: (Array.isArray(i.fotos) ? i.fotos : []).map((f: any) => f && (f.driveUrl || f.url || f.thumb) || null).filter(Boolean).slice(0, 8) }));
      const fotos = (Array.isArray(o.fotos) ? o.fotos : []).map((f: any) => f && (f.driveUrl || f.url || f.thumb) || null).filter(Boolean).slice(0, 8);
      const v: any = { id: r.id, codigoVia: o.codigoVia || o.via || "", via: o.via || "", numero: o.numero || "", cliente: o.cliente || "", telefone: o.telefone || "",
        lojaId: o.lojaId || "", serviceTypeId: o.serviceTypeId || "",
        serviceTypeName: o.serviceTypeName || "", data: o.data || "", status: o.status || "", descricao: o.descricao || "", infoInterna: o.infoInterna || "", localAtual: o.localAtual || "loja",
        terceirizado: o.terceirizado ? { nome: String(o.terceirizado.nome || ""), retorno: !!o.terceirizado.retorno, pronto: !!o.terceirizado.pronto } : null,   // R-312
        criadoEm: o.criadoEm || null, pesoObrigatorio: !!o.pesoObrigatorio, pesoConferido: !!o.pesoConferidoFabrica, vendedora: o.vendedora || "", encaixe: !!o.encaixe, finalidade: finalidadeDoTipo(o.serviceTypeName || ""), itens, fotos,
        observacoes: obs.map((x: any) => ({ id: x.id, nome: x.nome, descricao: x.descricao, criadoEm: x.criadoEm, ciente: !!x.ciente, cienteNome: x.cienteNome || null, avisaLoja: (x.notificarPara || []).length > 0, origem: x.origem || "" })),
        historicoOficina: Array.isArray(o.historicoOficina) ? o.historicoOficina.slice(-20) : [],
        historicoLocal: Array.isArray(o.historicoLocal) ? o.historicoLocal.slice(-20) : [] };
      // texto para a busca livre da Fábrica (qualquer dado da via, sem valores/CPF/pagamentos)
      v.busca = [v.codigoVia, v.via, v.numero, v.cliente, v.telefone, v.serviceTypeName, v.data, v.status, v.descricao, v.infoInterna, v.vendedora, v.lojaId,
        ...itens.map((i: any) => i.descricao + " " + i.metal + " " + i.obs), ...v.observacoes.map((x: any) => x.descricao + " " + x.nome)].join(" ");
      return v;
    };
    if (op === "vias") {
      precisa("vias");
      const status = (Array.isArray(p.status) ? p.status : STATUS_OFICINA).filter((x: string) => STATUS_VIA.includes(x));
      let q = admin.from("ordens_servico").select("id,payload").order("updated_at", { ascending: false, nullsFirst: false }).limit(800);
      if (status.length) q = q.in("payload->>status", status);
      if (p.lojaId) q = q.eq("payload->>lojaId", texto(p.lojaId, 60));
      if (p.serviceTypeId) q = q.eq("payload->>serviceTypeId", texto(p.serviceTypeId, 60));
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(p.de || ""))) q = q.gte("payload->>data", p.de);
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(p.ate || ""))) q = q.lte("payload->>data", p.ate);
      const { data, error } = await q;
      if (error) throw error;
      let lista = (data || []).map(resumoVia);
      const busca = texto(p.busca, 60).toUpperCase();
      if (busca) lista = lista.filter((v: any) => String(v.busca || "").toUpperCase().includes(busca));
      lista.sort((a: any, b: any) => String(a.data || "9999").localeCompare(String(b.data || "9999")));
      return json({ ok: true, vias: lista, tipos: (config.tiposServico || []).map((t: any) => ({ id: t.id, nome: t.nome })) });
    }
    /* R-311: link da via para fábrica terceirizada */
    if (op === "viaLink" || op === "viaLinkRevogar") {
      precisa("vias");
      const osId = texto(p.id, 80);
      const { data: os } = await admin.from("ordens_servico").select("id").eq("id", osId).maybeSingle();
      if (!os) return json({ error: "Via não encontrada." }, 404);
      const agoraIso = new Date().toISOString();
      if (op === "viaLinkRevogar") {
        await admin.from("via_links").update({ revogado: true }).eq("os_id", osId).eq("revogado", false);
        return json({ ok: true });
      }
      const { data: ja } = await admin.from("via_links").select("token,expira_em").eq("os_id", osId).eq("revogado", false).gt("expira_em", agoraIso).order("criado_em", { ascending: false }).limit(1);
      if (ja && ja[0]) return json({ ok: true, token: ja[0].token, expiraEm: ja[0].expira_em });
      const token = Array.from(crypto.getRandomValues(new Uint8Array(20))).map((x) => x.toString(16).padStart(2, "0")).join("");
      const expira = new Date(Date.now() + 30 * 86400e3).toISOString();
      const { error: eL } = await admin.from("via_links").insert({ token, os_id: osId, criado_por: quem.nome || quem.id, expira_em: expira });
      if (eL) return json({ error: "Não foi possível criar o link." }, 500);
      return json({ ok: true, token, expiraEm: expira });
    }
    if (op === "via") {
      precisa("vias");
      let row: any = null;
      if (p.id) { const { data } = await admin.from("ordens_servico").select("id,payload").eq("id", texto(p.id, 80)).maybeSingle(); row = data; }
      else if (p.codigo) {
        // leitor: código da via (ex. MC12P) — aceita com ou sem espaços/minúsculas
        const cod = texto(p.codigo, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, "");
        if (!cod) return json({ error: "Código vazio." }, 400);
        const { data } = await admin.from("ordens_servico").select("id,payload").or(`payload->>codigoVia.eq.${cod},payload->>via.eq.${cod},id.eq.${cod}`).limit(1);
        row = data && data[0];
      }
      if (!row) return json({ error: "Via não encontrada." }, 404);
      return json({ ok: true, via: resumoVia(row) });
    }
    if (op === "viaAtualizar") {
      precisa("vias");
      const id = texto(p.id, 80);
      const { data: row } = await admin.from("ordens_servico").select("id,payload").eq("id", id).maybeSingle();
      if (!row) return json({ error: "Via não encontrada." }, 404);
      const o = row.payload || {};
      const agora = Date.now();
      const hist = Array.isArray(o.historicoOficina) ? o.historicoOficina : [];
      const mudou: string[] = [];
      const statusAntes = String(o.status || "");
      if (p.status !== undefined && p.status !== o.status) {
        // a Fábrica só marca Fábrica pronto ou Pendência (em vias ainda abertas); pronto/entregue/cancelado são da loja
        // aguardando também é aceito: a peça chegou na Fábrica sem a loja ter marcado "Enviado p/ fábrica"
        // 10/11 (v13): a Fábrica só mexe em via ENVIADA P/ FÁBRICA, EM PRODUÇÃO ou PENDÊNCIA (PRODUZIDO e os demais status são só leitura para ela)
        if (!["em_producao", "pendencia", "oficina_pronto"].includes(p.status) || !["enviado_fabrica", "em_producao", "pendencia"].includes(o.status))
          return json({ error: "Pela Fábrica, a via só muda de status quando está ENVIADA P/ FÁBRICA, EM PRODUÇÃO ou PENDÊNCIA (e só para EM PRODUÇÃO, PENDÊNCIA ou PRODUZIDO)." }, 400);
        hist.push({ em: agora, por: quem.nome, de: o.status, para: p.status });
        o.status = p.status; o.statusEm = agora; mudou.push("status");
        if ((o.localAtual || "loja") !== "fabrica") {
          o.localAtual = "fabrica"; o.historicoLocal = Array.isArray(o.historicoLocal) ? o.historicoLocal : [];
          o.historicoLocal.push({ local: "fabrica", em: agora, por: quem.nome });
        }
      }
      if (p.localAtual !== undefined && ["loja", "fabrica"].includes(p.localAtual) && p.localAtual !== (o.localAtual || "loja")) {
        o.localAtual = p.localAtual;
        o.historicoLocal = Array.isArray(o.historicoLocal) ? o.historicoLocal : [];
        o.historicoLocal.push({ local: p.localAtual, em: agora, por: quem.nome });
        mudou.push("local");
      }
      /* R-406: a Fábrica não lança peso (quem lança é a loja). Ao receber a via (ENVIADO P/ FÁBRICA → EM PRODUÇÃO) ela confere o peso
         de entrada: CONCORDO, ou NÃO CONCORDO e corrige — passa a valer o peso da Fábrica e a vendedora, a gerência da loja e a diretoria são avisadas. */
      /* R-410 (29/12, Felipe): a conferência NÃO trava mais a via. A Fábrica recebe sem conferir e manda a conferência quando puder
         (com a via em ENVIADO P/ FÁBRICA, EM PRODUÇÃO ou PENDÊNCIA); se liberar (LIBERADO PELA FÁBRICA) sem conferir, vale CONCORDO automático. */
      if (!o.pesoConferidoFabrica && Array.isArray(o.itens)) {
        const comPeso = o.itens.filter((it: any) => it && !it.devolvido && metalDoItem(it) && pesoNum(it.pesoEntrada));
        const c = p.conferencia || {};
        if (comPeso.length && mudou.includes("status") && o.status === "oficina_pronto") {
          o.pesoConferidoFabrica = { em: agora, por: quem.nome, concordou: true, auto: true };
          hist.push({ em: agora, por: quem.nome, de: "peso", para: "concordo (automático ao liberar)" });
        } else if (comPeso.length && (c.concordo === true || Array.isArray(c.pesos)) && ["enviado_fabrica", "em_producao", "pendencia"].includes(String(o.status || ""))) {
          if (!mudou.includes("status")) mudou.push("peso conferido");
          o.pesoConferidoFabrica = { em: agora, por: quem.nome, concordou: c.concordo === true };
          if (c.concordo === true) hist.push({ em: agora, por: quem.nome, de: "peso", para: "concordo" });
          else {
            const difs: string[] = [];
            for (const x of c.pesos.slice(0, 60)) {
              const it = comPeso.find((y: any) => x && x.id && String(y.id || "") === String(x.id)) || (Number.isInteger(x && x.idx) && comPeso.includes(o.itens[x.idx]) ? o.itens[x.idx] : null);
              if (!it) continue;
              const novo = pesoNum(x.entrada), de = pesoNum(it.pesoEntrada);
              if (!novo) return json({ error: "Peso inválido. Use só números, em gramas (ex.: 3,25)." }, 400);
              if (Math.abs(novo - de) < 0.00005) continue;
              if (it.pesoEntradaLoja == null) it.pesoEntradaLoja = de;
              it.pesoEntrada = novo; it.pesoCorrigido = { de, para: novo, por: quem.nome, em: agora };
              if (!it.pesoMetal) { const mt = metalDoItem(it); if (mt) it.pesoMetal = mt; }
              difs.push(`${String(it.produto || "item").replace(/^\d+\s*-?\s*/, "")}: a loja lançou ${de} g e a Fábrica pesou ${novo} g`);
            }
            if (!difs.length) return json({ error: "Os pesos estão iguais aos da loja. Mude o que estiver diferente ou clique em Concordo." }, 400);
            const lojaVia = o.lojaId, vend = String(o.vendedora || "").toUpperCase();
            const avisar = (config.users || []).filter((u: any) => !u.bloqueado && (u.nivel === "diretoria" || (u.nivel === "gerente" && Array.isArray(u.lojas) && u.lojas.includes(lojaVia))
              || (o.vendedoraId ? u.id === o.vendedoraId : (!!vend && String(u.nome || "").toUpperCase() === vend)))).map((u: any) => u.id);
            o.observacoes = Array.isArray(o.observacoes) ? o.observacoes : [];
            o.observacoes.push({ id: "obs_" + crypto.randomUUID().slice(0, 12), nome: quem.nome, descricao: ("PESO CORRIGIDO PELA FÁBRICA — " + difs.join(" · ") + ". PASSA A VALER O PESO DA FÁBRICA.").toUpperCase(),
              notificarPara: avisar, criadoEm: agora, ciente: false, cienteNome: null, cienteEm: null, fotos: [], origem: "oficina" });
            o.pesoSinc = true; mudou.push("peso corrigido (loja avisada)");
          }
        }
      }
      const txt = texto(p.observacao, 1000).toUpperCase();
      if (txt) {
        const lojaVia = o.lojaId;
        const avisar = p.avisarLoja === true
          ? (config.users || []).filter((u: any) => !u.bloqueado && (u.nivel === "vendedora" || u.nivel === "gerente") && Array.isArray(u.lojas) && u.lojas.includes(lojaVia)).map((u: any) => u.id)
          : [];
        o.observacoes = Array.isArray(o.observacoes) ? o.observacoes : [];
        o.observacoes.push({ id: "obs_" + crypto.randomUUID().slice(0, 12), nome: quem.nome, descricao: "[OFICINA] " + txt,
          notificarPara: avisar, criadoEm: agora, ciente: false, cienteNome: null, cienteEm: null, fotos: [], origem: "oficina" });
        mudou.push(avisar.length ? "observação (loja avisada)" : "observação");
      }
      if (!mudou.length) return json({ ok: true, via: resumoVia(row), nada: true });
      o.historicoOficina = hist.slice(-50);
      const { error } = await admin.from("ordens_servico").update({ payload: o, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
      // v14: status ou peso mudou → acerta o saldo de metal da Fábrica (falha aqui não desfaz a via; a tela avisa)
      let peso: any = null;
      if (mudou.includes("status") || o.pesoSinc) { try { peso = await reconciliarPeso(id); } catch (e) { console.error("peso da via", e); peso = { ok: false, erro: "A via foi salva, mas o peso não entrou no saldo da Fábrica. Abra a via e salve de novo." }; } }
      return json({ ok: true, mudou, via: resumoVia({ id, payload: o }), peso });
    }

    return json({ error: "operação desconhecida" }, 400);
  } catch (e: any) {
    console.error(e);
    return json({ error: String((e && (e.message || e.error_description)) || JSON.stringify(e)), saldo: e && e.saldo }, (e && e.status) || 500);
  }
});
