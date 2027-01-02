// lancamentos-api — módulo temporário "Lançamentos". Diretoria: tudo, inclusive folha. Gerente: tudo (sem salvar folha). Vendedora: só VÊ os próprios dados (v28). Oficina e demais: sem acesso.
// AUTOMÁTICO (a partir de AUTO_DESDE): as vendas por vendedora × loja vêm sozinhas do Caixa (PDV + Pedido/O.S., regime de caixa,
// mesma regra do DP → Vendas e Comissões). Um lançamento salvo à mão (tipo 'vendedora') sempre vence o automático; excluí-lo volta ao automático.
// v18 (01/11): lista de vendedoras montada pelos logins do app (vendedora/gerente/diretoria, chave = 1º nome) + a lista antiga;
//   quem for desligado no DP sai da lista de lançamento (inativos). A lista vai para a tela em `vendedoras`.
//   Cashback usado (__cashback) não conta como recebido.
// v26 (12/11): crédito de sobra de ouro conta na comissão só quando é usado (pagamento __credito com creditoOuro).
// v25 (12/11): o FECHAMENTO DA LOJA (tipo 'loja') também é automático: bruto, devolução e valor por categoria vêm da MESMA conta das vendedoras
//   (só entram movimentos atribuídos a uma vendedora, por isso a soma das vendedoras = a loja). Fechamento salvo à mão vence o automático.
//   Categoria: Pedido/O.S. pelo tipo do pedido (ALIANÇA, FABRICAÇÃO, RELÓGIO; o resto = SERVIÇO); Venda pelo produto de cada item
//   (categoria Aliança/Relógio/Serviço, senão tipo de venda: Representante Ouro/Prata; joia Vilaça = FABRICAÇÃO; sem produto = SERVIÇO),
//   rateado pelo peso de cada item; a devolução abate das categorias na mesma proporção.
// v28 (23/11): VENDEDORA só vê os próprios lançamentos (nada de outras vendedoras, lojas, histórico alheio) e não grava; gerente/diretoria veem tudo; oficina e outros níveis: 403.
// v29 (30/11, Felipe — REGRAS.md R-049): CRÉDITO DO CLIENTE conta como venda quando é USADO (qualquer crédito, não só o de ouro);
//   cancelamento e devolução/troca que viram crédito DESCONTAM no dia (pelo valor recebido); recarga de crédito não conta (conta no uso).
// v30 (30/11): vendas e pedidos lidos em páginas de 1000 (passou de 1000 vendas e as do dia sumiam dos lançamentos).
// v31 (02/12, Felipe — R-151): a folha passa a gravar TIRZA, MEIRIELI, WLADISLAN (mesma conta do SILVANO) e CAROLINA (fixo, como a AMANDA); antes eram descartadas ao salvar.
// v32 (28/12, Felipe — R-399): op "historicoLojas" (só diretoria/gerente, só leitura): total de cada loja nos meses ANTES do automático (dados do sistema anterior), para o Dashboard somar no Mês e no Ano.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const LOJAS = ["MARECHAL", "JOAO BERALDO", "JARDIM NORTE", "REFORMA"];
const VENDEDORAS_FIXAS = ["PATRICIA", "GISLAYNE", "CRISTINA", "MARIANA", "PAMELA", "TANIA", "FLAVIA", "EDILENE", "MEIRIELI", "AMANDA", "CAMILA", "LARISSA", "VICTORIA", "TIRZA", "FELIPE", "PHABRINNE"];
const NIVEIS_LISTA = ["vendedora", "gerente", "diretoria"];
let VENDEDORAS: string[] = [...VENDEDORAS_FIXAS];
const FATOR_LOJAS = ["MARECHAL", "JOAO BERALDO", "JARDIM NORTE"];
const CATEGORIAS = ["ALIANCA", "FABRICACAO", "SERVICO", "REPRES_OURO", "REPRES_PRATA", "RELOGIO"];
const FOLHA_NOMES = ["PATRICIA", "GISLAYNE", "CRISTINA", "MARIANA", "PAMELA", "TIRZA", "CAMILA", "EDILENE", "FLAVIA", "TANIA", "MEIRIELI", "LARISSA", "SILVANO", "WLADISLAN", "AMANDA", "CAROLINA", "SAYMON", "KAUA"];
const FOLHA_GERENTES = ["CAMILA", "LARISSA"];
const FOLHA_FIXOS = ["AMANDA", "CAROLINA", "SAYMON", "KAUA"];
const FOLHA_CATEG = ["SILVANO", "WLADISLAN"];
const CATS_FOLHA = ["ALIANCA", "FABRICACAO", "SERVICO"];
const FOLHA_MAN = ["salario", "vr", "diaEx", "comissao", "dsr", "assid", "hextra", "premio", "vt", "dental", "inss", "irrf", "descVT"];
const FOLHA_PARAMS = ["minimo", "salario", "vr", "diaExtraJN", "pctComissao", "pctAssid", "pctHextra", "passagem", "passagensDia", "dental", "valeAdiant", "pctDescVT", "depIR"];

// ---- automático ----
const AUTO_DESDE = "2026-11"; // outubro/2026 continua manual
const LOJA_ID_PARA_MODULO: Record<string, string> = { loja_mc: "MARECHAL", loja_jb: "JOAO BERALDO", loja_jn: "JARDIM NORTE", loja_rj: "REFORMA" };
const NAO_RECEBIDAS = ["__fiado", "__sem_custo", "__cashback"];   // v29: crédito do cliente conta quando é usado
const ALIAS_NOME: Record<string, string> = { LARYSSA: "LARISSA", EDYLENE: "EDILENE", MEIRE: "MEIRIELI", PATY: "PATRICIA", PHA: "PHABRINNE" };

function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
// devolve { user, users } — a lista de logins também monta a lista de vendedoras
async function usuarioValido(senha: string): Promise<{ user: any | null; users: any[] }> {
  const { data } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
  const users = (data?.payload && data.payload.users) || [];
  return { user: users.find((u: any) => sessaoValida(u, senha)) || null, users };
}
const semAcento = (t: string) => String(t || "").normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().trim();
const primeiroNome = (t: string) => semAcento(t).split(/\s+/)[0] || "";
/** Lista de lançamento = lista antiga + 1º nome de todo login vendedora/gerente/diretoria (vendedora nova entra sozinha). */
function montarVendedoras(users: any[]): string[] {
  const set = new Set<string>(VENDEDORAS_FIXAS);
  for (const u of users || []) {
    if (!u || !NIVEIS_LISTA.includes(u.nivel) || !u.nome) continue;
    const k = primeiroNome(u.nome);
    if (k && /^[A-Z]+$/.test(k)) set.add(k);
  }
  return [...set];
}
// funcionários desligados no DP (status 'desligado'), ligados ao usuário por funcionarioId → chave da lista de lançamento
async function inativosLista(): Promise<string[]> {
  const [cfg, dp] = await Promise.all([
    admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle(),
    admin.from("dp_funcionarios").select("payload"),
  ]);
  const users = (cfg.data?.payload && cfg.data.payload.users) || [];
  const desligados = new Set((dp.data || []).filter((r: any) => r.payload && r.payload.status === "desligado" && r.payload.funcionarioId).map((r: any) => r.payload.funcionarioId));
  const out = new Set<string>();
  for (const u of users) {
    if (!u.funcionarioId || !desligados.has(u.funcionarioId)) continue;
    const k = primeiroNome(u.nome);
    if (VENDEDORAS.includes(k)) out.add(k);
  }
  return [...out];
}
const num = (v: any) => { const n = Number(v); return isFinite(n) ? Math.round(n * 100) / 100 : 0; };
const r2 = (v: any) => Math.round((Number(v) || 0) * 100) / 100;
const nb = (v: any) => { let s = String(v == null ? "" : v).trim(); if (s.includes(",")) s = s.replace(/\./g, "").replace(",", "."); const n = Number(s); return isNaN(n) ? 0 : n; };
// data local (Brasil, UTC-3) AAAA-MM-DD
function dataLocal(v: any): string {
  if (v == null || v === "") return "";
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const n = typeof v === "number" ? v : (/^\d+$/.test(String(v)) ? Number(v) : Date.parse(String(v)));
  if (!isFinite(n)) return "";
  return new Date(n - 3 * 3600 * 1000).toISOString().slice(0, 10);
}
const mesAtualBR = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 7);
function mesesAuto(): string[] {
  const out: string[] = []; const fim = mesAtualBR();
  let [a, m] = AUTO_DESDE.split("-").map(Number);
  while (`${a}-${String(m).padStart(2, "0")}` <= fim && out.length < 120) { out.push(`${a}-${String(m).padStart(2, "0")}`); m++; if (m > 12) { m = 1; a++; } }
  return out;
}

/** v30 (30/11): lê a tabela INTEIRA em páginas de 1000 (o servidor devolve no máximo 1000 linhas por consulta;
 *  com 1046 vendas, as mais novas ficavam de fora e as vendas do dia não entravam nos lançamentos). */
async function todas(tabela: string): Promise<{ data: any[] }> {
  const out: any[] = [];
  for (let de = 0; de < 200000; de += 1000) {
    const { data, error } = await admin.from(tabela).select("id, payload").order("id").range(de, de + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return { data: out };
}
async function carregarBaseAuto() {
  const [cfg, dp, vp, os] = await Promise.all([
    admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle(),
    admin.from("dp_funcionarios").select("payload"),
    todas("vendas_pdv"),
    todas("ordens_servico"),
  ]);
  const users = (cfg.data?.payload && cfg.data.payload.users) || [];
  const idParaChave: Record<string, string> = {};
  for (const u of users) { const k = primeiroNome(u.nome); if (u.funcionarioId && VENDEDORAS.includes(k)) idParaChave[u.funcionarioId] = k; }
  const fichas = (dp.data || []).map((r: any) => r.payload).filter(Boolean);
  const nomeParaChave: Record<string, string> = {};
  for (const f of fichas) {
    const k = f.funcionarioId ? idParaChave[f.funcionarioId] : undefined; if (!k) continue;
    if (f.nome) nomeParaChave[semAcento(f.nome)] = k;
    if (f.apelido) nomeParaChave[semAcento(f.apelido)] = k;
  }
  const vendas = (vp.data || []).map((r: any) => r.payload).filter(Boolean);
  const ordens = (os.data || []).map((r: any) => r.payload).filter(Boolean);
  // produtos (tipo de venda e categoria) para classificar o que foi vendido
  const prods: Record<string, { tv: string; cat: string }> = {};
  for (let from = 0; from < 40000; from += 1000) {
    const { data } = await admin.from("produtos_estoque").select("id, tv:payload->>tipoVenda, cat:payload->>categoriaId").order("id").range(from, from + 999);
    for (const r of (data || []) as any[]) prods[r.id] = { tv: r.tv || "", cat: r.cat || "" };
    if (!data || data.length < 1000) break;
  }
  const cats: Record<string, string> = {};
  for (const c of ((cfg.data?.payload?.produtosOtica?.categorias) || [])) if (c && c.id) cats[c.id] = semAcento(c.nome);
  return { idParaChave, nomeParaChave, vendas, ordens, prods, cats };
}
function chaveDoRegistro(reg: any, base: any): string | null {
  if (reg && reg.vendedoraId && base.idParaChave[reg.vendedoraId]) return base.idParaChave[reg.vendedoraId];
  const nome = semAcento(reg && reg.vendedora);
  if (nome && base.nomeParaChave[nome]) return base.nomeParaChave[nome];
  const p = ALIAS_NOME[primeiroNome(nome)] || primeiroNome(nome);
  return VENDEDORAS.includes(p) ? p : null;
}

// ---- categoria do que foi vendido (para o fechamento da loja) ----
function catDoItemVenda(it: any, base: any): string {
  const p = it && it.produtoEstoqueId ? base.prods[it.produtoEstoqueId] : null;
  if (!p) return "SERVICO";
  const c = base.cats[p.cat] || "";
  if (c === "ALIANCA") return "ALIANCA";
  if (c === "RELOGIO") return "RELOGIO";
  if (c === "SERVICO") return "SERVICO";
  if (p.tv === "relogio") return "RELOGIO";
  if (p.tv === "aliancaOuro" || p.tv === "aliancaPrata") return "ALIANCA";
  if (p.tv === "joiaRepresentanteOuro") return "REPRES_OURO";
  if (p.tv === "joiaRepresentantePrata") return "REPRES_PRATA";
  if (p.tv === "joiaVilacaOuro" || p.tv === "joiaVilacaPrata") return "FABRICACAO";
  return "SERVICO";
}
function catDoPedido(o: any): string {
  const t = semAcento(o && o.serviceTypeName);
  if (t.startsWith("ALIANCA")) return "ALIANCA";
  if (t.startsWith("FABRICA")) return "FABRICACAO";
  if (t.startsWith("RELOGIO")) return "RELOGIO";
  return "SERVICO";
}
/** fatias do valor de um registro por categoria (soma = 1) */
function fatias(reg: any, origem: "venda" | "os", base: any): Record<string, number> {
  // R-413: via da tela única conta por ITEM (8 = Fabricação/Aliança, serviço e ajuste = Serviço, 9 = Representante), como na venda
  if (origem === "os" && !reg.telaUnica) {
    // R-412 (29/12, Felipe): produto 9 (joia de representante) dentro de um pedido entra na categoria DELE (Repres. ouro/prata),
    // pelo peso do valor do item; o resto da via (serviço, produto 8) segue na categoria do tipo de ordem. Sem item 9, nada muda.
    const cp = catDoPedido(reg);
    const its = (reg.itens || []).filter((it: any) => it && !it.devolvido).map((it: any) => {
      const pr = it.produtoEstoqueId ? base.prods[it.produtoEstoqueId] : null;
      const rep = pr && it.tipoItem !== "servico" ? (pr.tv === "joiaRepresentanteOuro" ? "REPRES_OURO" : pr.tv === "joiaRepresentantePrata" ? "REPRES_PRATA" : "") : "";
      return { cat: rep || cp, rep: !!rep, peso: Math.max(0, nb(it.quantidade || 1) * nb(it.valorUnitario)) };
    });
    const tot = its.reduce((a: number, i: any) => a + i.peso, 0);
    if (!its.some((i: any) => i.rep) || tot <= 0) return { [cp]: 1 };
    const o: Record<string, number> = {};
    for (const i of its) o[i.cat] = (o[i.cat] || 0) + i.peso / tot;
    return o;
  }
  const itens = (reg.itens || []).filter((it: any) => it && !(reg.telaUnica && it.devolvido)).map((it: any) => ({ cat: catDoItemVenda(it, base), peso: Math.max(0, nb(it.quantidade || 1) * nb(it.valorUnitario)) }));
  const total = itens.reduce((a: number, i: any) => a + i.peso, 0);
  if (!itens.length || total <= 0) return { SERVICO: 1 };
  const out: Record<string, number> = {};
  for (const i of itens) out[i.cat] = (out[i.cat] || 0) + i.peso / total;
  return out;
}

// Mesma lógica de dp.html → comLancamentosDoMes (regime de caixa): entradas e devoluções do mês por vendedora × loja,
// e (v25) o fechamento de cada loja com os MESMOS movimentos (os que têm vendedora identificada).
function calcularAutoCompleto(mes: string, base: any) {
  const res: Record<string, any> = {};
  const lojasAcc: Record<string, { bruto: number; devolucao: number; cat: Record<string, number> }> = {};
  const semVend: Record<string, { venda: number; devolucao: number }> = {};
  const noMes = (d: string) => !!d && d.slice(0, 7) === mes;
  const somar = (reg: any, tipo: "venda" | "devolucao", data: string, valor: number, origem: "venda" | "os", refCat?: any) => {
    if (!(valor > 0.004) || !noMes(data)) return;
    const loja = LOJA_ID_PARA_MODULO[reg.lojaId]; const chave = chaveDoRegistro(reg, base);
    if (!loja) return;
    if (!chave) { const s = semVend[loja] || (semVend[loja] = { venda: 0, devolucao: 0 }); s[tipo] = r2(s[tipo] + valor); return; }
    const o = res[chave] || (res[chave] = { lojas: Object.fromEntries(LOJAS.map(l => [l, { venda: 0, devolucao: 0 }])) });
    o.lojas[loja][tipo] = r2(o.lojas[loja][tipo] + valor);
    const a = lojasAcc[loja] || (lojasAcc[loja] = { bruto: 0, devolucao: 0, cat: {} });
    const fx = fatias(refCat || reg, origem, base);
    const sinal = tipo === "venda" ? 1 : -1;
    if (tipo === "venda") a.bruto += valor; else a.devolucao += valor;
    for (const [c, f] of Object.entries(fx)) a.cat[c] = (a.cat[c] || 0) + sinal * valor * (f as number);
  };
  // v26 (12/11): crédito de SOBRA DE OURO usado (pagamento __credito com creditoOuro) conta como venda no dia do uso; a sobra não conta na entrega (já não contava: só p.valor)
  // v29 (30/11): todo crédito do cliente usado conta como venda no dia do uso (o de sobra de ouro já contava assim desde a v26)
  const valorPg = (p: any) => nb(p && p.valor);
  const conta = (p: any) => !!p && !NAO_RECEBIDAS.includes(p.formaId);
  const recebido = (reg: any) => r2((reg.pagamentos || []).reduce((a: number, p: any) => a + (conta(p) ? valorPg(p) : 0), 0));
  const emDinheiro = (reg: any) => (reg.pagamentos || []).filter((p: any) => conta(p) && valorPg(p) > 0);
  const origemPorDebito: Record<string, any> = {};
  const ehOS = new Set<any>();
  for (const v of base.vendas) if (v.tipo !== "recebimentoFiado" && v.fiadoDebitoId) origemPorDebito[v.fiadoDebitoId] = v;
  for (const o of base.ordens) if (o && o.fiadoDebitoId) { origemPorDebito[o.fiadoDebitoId] = o; ehOS.add(o); }

  // R-402: via que "não valeu", cancelada com o caixa aberto: não é venda nem devolução
  const anulada = (r: any) => /^cancel/.test(String(r.status || "")) && !!(r.cancelamentoDestino && r.cancelamentoDestino.semMovimento);
  for (const v of base.vendas) {
    if (!v || anulada(v)) continue;
    if (v.tipo === "recargaCredito") continue;   // v29: recarga de crédito não é venda — conta quando o crédito for usado
    if (v.tipo === "recebimentoFiado") {
      const ref = v.refFiado && v.refFiado.debitoId ? origemPorDebito[v.refFiado.debitoId] : null;
      if (v.status !== "cancelada") somar(ref || v, "venda", dataLocal(v.data), recebido(v), ref && ehOS.has(ref) ? "os" : "venda");
      continue;
    }
    const dataVenda = dataLocal(v.data);
    for (const p of emDinheiro(v)) somar(v, "venda", dataLocal(p.data) || dataVenda, valorPg(p), "venda");
    if (v.status === "cancelada") {
      const saiu = recebido(v);   // v29: desconta o que foi recebido, mesmo que tenha virado crédito do cliente
      somar(v, "devolucao", dataLocal(v.canceladoEm), saiu, "venda");
    } else {
      for (const t of (v.trocas || [])) {
        const dif = nb(t.diferenca); const dt = dataLocal(t.data);
        if (dif > 0 && !NAO_RECEBIDAS.includes(t.formaDiferenca)) somar(v, "venda", dt, dif, "venda");
        else if (dif < 0) somar(v, "devolucao", dt, Math.abs(dif), "venda");   // v29: devolução para crédito também desconta
      }
    }
  }
  for (const o of base.ordens) {
    if (!o || o.status === "rascunho" || anulada(o)) continue;
    const cancelada = /^cancel|^abandon/.test(String(o.status || ""));   // 22/11: via ABANDONADA sai da venda no mês da baixa
    const naVolta = o.momentoPagamento === "na_volta";
    const dataEntrega = o.status === "entregue" ? dataLocal(o.recebidoEm) : "";
    const dataCriacao = dataLocal(o.criadoEm) || dataLocal(o.data);
    let houveEntrada = false;
    for (const p of emDinheiro(o)) {
      const dt = naVolta ? dataEntrega : (dataLocal(p.data) || dataCriacao);
      if (dt) { somar(o, "venda", dt, valorPg(p), "os"); houveEntrada = true; }
    }
    if (cancelada && houveEntrada) {
      const saiu = recebido(o);   // v29: abandonada ou cancelada (dinheiro ou crédito): desconta o que foi recebido
      somar(o, "devolucao", dataLocal(o.canceladoEm), Math.max(0, r2(saiu - (Number(o.abandono && o.abandono.levado) || 0))), "os");   // R-423: menos o que o cliente levou
    } else if (!cancelada) {
      for (const t of (o.trocas || [])) {   // R-426: devolução de item do pedido desconta, igual à venda e ao DP
        const dif = nb(t.diferenca); const dt = dataLocal(t.data);
        if (dif > 0 && !NAO_RECEBIDAS.includes(t.formaDiferenca)) somar(o, "venda", dt, dif, "os");
        else if (dif < 0) somar(o, "devolucao", dt, Math.abs(dif), "os");
      }
    }
  }
  // fechamento das lojas: arredonda e joga a diferença de centavos na maior categoria (soma das categorias = bruto − devolução)
  const lojas: Record<string, any> = {};
  for (const [loja, a] of Object.entries(lojasAcc)) {
    const bruto = r2(a.bruto), devolucao = r2(a.devolucao);
    const categorias: Record<string, number> = Object.fromEntries(CATEGORIAS.map(c => [c, r2(a.cat[c] || 0)]));
    const dif = r2((bruto - devolucao) - Object.values(categorias).reduce((x, y) => x + y, 0));
    if (dif !== 0) { const maior = CATEGORIAS.reduce((m, c) => Math.abs(categorias[c]) > Math.abs(categorias[m]) ? c : m, CATEGORIAS[0]); categorias[maior] = r2(categorias[maior] + dif); }
    lojas[loja] = { bruto, devolucao, categorias };
  }
  return { vend: res, lojas, semVend };
}
const calcularAuto = (mes: string, base: any) => calcularAutoCompleto(mes, base).vend;
// linhas 'vendedora' automáticas do mês, só para quem não tem lançamento manual
function linhasAuto(mes: string, base: any, manuais: Set<string>, calc?: any) {
  const agora = new Date().toISOString();
  return Object.entries((calc || calcularAutoCompleto(mes, base)).vend)
    .filter(([chave]) => !manuais.has(chave))
    .map(([chave, dados]) => ({ mes, tipo: "vendedora", chave, dados, atualizado_por: "Automático", updated_at: agora, auto: true }));
}
// linhas 'loja' automáticas (fechamento), só para as lojas sem fechamento salvo à mão
function linhasAutoLoja(mes: string, base: any, manuais: Set<string>, calc?: any) {
  const agora = new Date().toISOString();
  return Object.entries((calc || calcularAutoCompleto(mes, base)).lojas)
    .filter(([chave]) => !manuais.has(chave))
    .map(([chave, dados]) => ({ mes, tipo: "loja", chave, dados, atualizado_por: "Automático", updated_at: agora, auto: true }));
}

function limparDados(tipo: string, d: any) {
  d = d || {};
  if (tipo === "folha") {
    const params: any = {};
    for (const k of FOLHA_PARAMS) params[k] = num((d.params || {})[k]);
    const feriados = Array.isArray(d.feriados)
      ? [...new Set(d.feriados.map((x: any) => Math.floor(Number(x))).filter((x: number) => x >= 1 && x <= 31))].sort((a: any, b: any) => a - b).slice(0, 31)
      : null;
    const pessoas: any = {};
    for (const n of FOLHA_NOMES) {
      const x = (d.pessoas || {})[n]; if (!x) continue;
      const p: any = { extra: num(x.extra), outros: num(x.outros), dep: Math.min(20, Math.max(0, Math.floor(Number(x.dep)) || 0)) };
      if (x.vale != null) p.vale = num(x.vale);
      if (x.diasVT != null) p.diasVT = Math.min(31, Math.max(0, Math.floor(Number(x.diasVT)) || 0));
      const man: any = {};
      for (const k of FOLHA_MAN) if (x.man && x.man[k] != null) man[k] = num(x.man[k]);
      if (Object.keys(man).length) p.man = man;
      pessoas[n] = p;
    }
    const gerentes: any = {};
    for (const n of FOLHA_GERENTES) {
      const x = (d.gerentes || {})[n]; if (!x) continue;
      const pct: any = {}; for (const l of LOJAS) pct[l] = Math.min(100, Math.max(0, num((x.pct || {})[l])));
      gerentes[n] = { fixo: num(x.fixo), pct };
    }
    const categ: any = {};
    for (const n of FOLHA_CATEG) {
      const x = (d.categ || {})[n]; if (!x) continue;
      const pct: any = {}; for (const c of CATS_FOLHA) pct[c] = Math.min(100, Math.max(0, num((x.pct || {})[c])));
      categ[n] = { fixo: num(x.fixo), pct };
    }
    const fixos: any = {};
    for (const n of FOLHA_FIXOS) if ((d.fixos || {})[n] != null) fixos[n] = num(d.fixos[n]);
    return { params, feriados, pessoas, gerentes, categ, fixos };
  }
  if (tipo === "fator") {
    const faixas = (Array.isArray(d.faixas) ? d.faixas : []).slice(0, 30)
      .map((f: any) => ({ valor: num(f && f.valor), percentual: Math.min(100, Math.max(0, num(f && f.percentual))) }))
      .filter((f: any) => f.valor > 0 || f.percentual > 0)
      .sort((a: any, b: any) => a.valor - b.valor);
    return { faixas };
  }
  if (tipo === "vendedora") {
    const lojas: any = {};
    for (const l of LOJAS) { const x = (d.lojas || {})[l] || {}; lojas[l] = { venda: num(x.venda), devolucao: num(x.devolucao) }; }
    return { lojas };
  }
  const categorias: any = {};
  for (const c of CATEGORIAS) categorias[c] = num((d.categorias || {})[c]);
  return { bruto: num(d.bruto), devolucao: num(d.devolucao), categorias };
}
function chaveInvalida(tipo: string, chave: string): string | null {
  if (tipo !== "vendedora" && tipo !== "loja" && tipo !== "fator" && tipo !== "folha") return "tipo inválido";
  if (tipo === "fator" && !FATOR_LOJAS.includes(chave)) return "loja sem fator";
  if (tipo === "vendedora" && !VENDEDORAS.includes(chave)) return "vendedora inválida";
  if (tipo === "loja" && !LOJAS.includes(chave)) return "loja inválida";
  if (tipo === "folha" && chave !== "GERAL") return "chave de folha inválida";
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  try {
    const { user, users } = await usuarioValido(b.senha);
    if (!user) return json({ error: "não autorizado" }, 401);
    VENDEDORAS = montarVendedoras(users);
    // v28: diretoria/gerente veem tudo; vendedora só os próprios dados (somente leitura); oficina e demais níveis: sem acesso
    const gestor = user.nivel === "diretoria" || user.nivel === "gerente";
    const soPropria = user.nivel === "vendedora";
    if (!gestor && !soPropria) return json({ error: "sem permissão" }, 403);
    const minha = ALIAS_NOME[primeiroNome(user.nome)] || primeiroNome(user.nome);
    if ((b.op === "salvar" || b.op === "excluir") && soPropria) return json({ error: "sem permissão (somente a gerência lança e edita)" }, 403);
    if ((b.op === "salvar" || b.op === "excluir") && String(b.tipo || "") === "folha" && user.nivel !== "diretoria") return json({ error: "folha de pagamento é só da diretoria" }, 403);
    if (b.op === "meses") {
      const { data, error } = await admin.from("lancamentos_mensais").select("mes, tipo, chave, dados").in("tipo", ["vendedora", "loja"]).order("mes", { ascending: false }).limit(5000);
      if (error) throw error;
      const linhas: any[] = data || [];
      // meses automáticos (a partir de AUTO_DESDE): o card do mês existe sozinho e traz o que o Caixa já movimentou
      const lista = mesesAuto();
      if (lista.length) {
        let base: any = null; try { base = await carregarBaseAuto(); } catch (e) { console.error(e); }
        for (const m of lista) {
          const manuais = new Set(linhas.filter(x => x.mes === m && x.tipo === "vendedora").map(x => x.chave));
          const manuaisL = new Set(linhas.filter(x => x.mes === m && x.tipo === "loja").map(x => x.chave));
          if (base) {
            try {
              const calc = calcularAutoCompleto(m, base);
              linhas.push(...linhasAuto(m, base, manuais, calc).map(({ mes, tipo, chave, dados }) => ({ mes, tipo, chave, dados })));
              linhas.push(...linhasAutoLoja(m, base, manuaisL, calc).map(({ mes, tipo, chave, dados }) => ({ mes, tipo, chave, dados })));
            } catch (e) { console.error("auto mes", m, e); }
          }
          if (!linhas.some(x => x.mes === m)) linhas.push({ mes: m, tipo: "auto", chave: "AUTO", dados: {} });
        }
      }
      const inativos = await inativosLista().catch(() => [] as string[]);
      // v28: vendedora recebe só as próprias linhas (e o marcador do mês, sem valores de lojas)
      const saida = soPropria
        ? (() => {
            const meus = linhas.filter(x => x.tipo === "vendedora" && x.chave === minha);
            const meses = [...new Set(linhas.map(x => x.mes))];
            for (const m of meses) if (!meus.some(x => x.mes === m)) meus.push({ mes: m, tipo: "auto", chave: "AUTO", dados: {} });
            return meus;
          })()
        : linhas;
      return json({ ok: true, data: saida, vendedoras: soPropria ? [minha] : VENDEDORAS, inativos: soPropria ? [] : inativos });
    }
    if (b.op === "historicoLojas") {   // v32
      if (!gestor) return json({ error: "sem permissão" }, 403);
      const { data, error } = await admin.from("lancamentos_mensais").select("mes, chave, dados").eq("tipo", "loja").lt("mes", AUTO_DESDE).order("mes").limit(1000);
      if (error) throw error;
      const idDe = Object.fromEntries(Object.entries(LOJA_ID_PARA_MODULO).map(([id, k]) => [k, id]));
      return json({ ok: true, ate: AUTO_DESDE, data: (data || []).filter((x: any) => idDe[x.chave]).map((x: any) => ({ mes: x.mes, lojaId: idDe[x.chave], bruto: num(x.dados?.bruto), devolucao: num(x.dados?.devolucao) })) });
    }
    const mes = String(b.mes || "");
    if (!/^\d{4}-\d{2}$/.test(mes)) return json({ error: "mês inválido" }, 400);

    if (b.op === "listar") {
      const [atual, hist, fat, inativos] = await Promise.all([
        admin.from("lancamentos_mensais").select("tipo, chave, dados, atualizado_por, updated_at").eq("mes", mes),
        admin.from("lancamentos_historico").select("id, tipo, chave, dados, atualizado_por, created_at").eq("mes", mes).order("created_at", { ascending: false }).limit(500),
        admin.from("lancamentos_mensais").select("mes, chave, dados, atualizado_por, updated_at").eq("tipo", "fator").lte("mes", mes).order("mes", { ascending: false }).limit(500),
        inativosLista().catch(() => [] as string[]),
      ]);
      if (atual.error) throw atual.error;
      if (hist.error) throw hist.error;
      if (fat.error) throw fat.error;
      const veFolha = user.nivel === "diretoria";
      let dados: any[] = (atual.data || []).filter((x: any) => x.tipo !== "fator" && (veFolha || x.tipo !== "folha"));
      const automatico = mes >= AUTO_DESDE && mes <= mesAtualBR();
      let semVendedora: any = {};
      if (automatico) {
        try {
          const base = await carregarBaseAuto();
          const calc = calcularAutoCompleto(mes, base);
          const manuais = new Set(dados.filter(x => x.tipo === "vendedora").map(x => x.chave));
          const manuaisL = new Set(dados.filter(x => x.tipo === "loja").map(x => x.chave));
          dados = dados.concat(linhasAuto(mes, base, manuais, calc).map(({ tipo, chave, dados: d, atualizado_por, updated_at, auto }) => ({ tipo, chave, dados: d, atualizado_por, updated_at, auto })));
          dados = dados.concat(linhasAutoLoja(mes, base, manuaisL, calc).map(({ tipo, chave, dados: d, atualizado_por, updated_at, auto }) => ({ tipo, chave, dados: d, atualizado_por, updated_at, auto })));
          semVendedora = calc.semVend;
        } catch (e) { console.error("auto", e); }
      }
      let historico: any[] = (hist.data || []).filter((x: any) => veFolha || x.tipo !== "folha");
      let fatores: any[] = fat.data || [];
      let inat: string[] = inativos;
      if (soPropria) {   // v28: só o que é dela; sem fechamento de loja, sem histórico alheio, sem sobra "sem vendedora"
        dados = dados.filter(x => x.tipo === "vendedora" && x.chave === minha);
        historico = historico.filter(x => x.tipo === "vendedora" && x.chave === minha);
        semVendedora = {}; inat = [];
      }
      return json({ ok: true, data: dados, historico, fatores, inativos: inat, automatico, vendedoras: soPropria ? [minha] : VENDEDORAS, semVendedora });
    }
    if (b.op === "salvar") {
      const tipo = String(b.tipo || "");
      const chave = String(b.chave || "");
      const inv = chaveInvalida(tipo, chave);
      if (inv) return json({ error: inv }, 400);
      if (b.novo) {
        const { data: ja, error: ej } = await admin.from("lancamentos_mensais").select("chave").eq("mes", mes).eq("tipo", tipo).eq("chave", chave).maybeSingle();
        if (ej) throw ej;
        if (ja) return json({ error: `${chave} já tem lançamento neste mês — use Editar` }, 409);
      }
      const agora = new Date().toISOString();
      const dados = limparDados(tipo, b.dados);
      const row = { mes, tipo, chave, dados, atualizado_por: user.nome || "", updated_at: agora };
      const { error } = await admin.from("lancamentos_mensais").upsert(row, { onConflict: "mes,tipo,chave" });
      if (error) throw error;
      const { data: h, error: eh } = await admin.from("lancamentos_historico").insert({ mes, tipo, chave, dados, atualizado_por: user.nome || "", created_at: agora }).select("id, tipo, chave, dados, atualizado_por, created_at").single();
      if (eh) throw eh;
      return json({ ok: true, data: row, historico: h });
    }
    if (b.op === "excluir") {
      const tipo = String(b.tipo || "");
      const chave = String(b.chave || "");
      const inv = chaveInvalida(tipo, chave);
      if (inv) return json({ error: inv }, 400);
      const { data: apagados, error } = await admin.from("lancamentos_mensais").delete().eq("mes", mes).eq("tipo", tipo).eq("chave", chave).select("dados");
      if (error) throw error;
      if (!apagados || !apagados.length) return json({ error: "lançamento não encontrado" }, 404);
      const { error: eh } = await admin.from("lancamentos_historico").insert({ mes, tipo, chave, dados: { excluido: true, anterior: apagados[0].dados }, atualizado_por: user.nome || "", created_at: new Date().toISOString() });
      if (eh) throw eh;
      return json({ ok: true });
    }
    return json({ error: "op inválida" }, 400);
  } catch (e) { console.error(e); return json({ error: String(e) }, 500); }
});
