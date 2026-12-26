// mercado-ouro v3 (25/11/2026) — Farol do Ouro: PASSADO, PRESENTE e FUTURO + decisão de compra + MACRO (DXY e juros 10a EUA).
// v1 usava só o Stooq, que passou a bloquear o download -> ficava sem histórico e sem tendência.
// v2: histórico por Yahoo Finance (XAUUSD=X ou GC=F, e BRL=X), Stooq como reserva e, por último, o próprio
// histórico diário que esta função grava em mercado_ouro_hist. Cache de 3 horas. A IA recebe os números reais.
// v3: acrescenta o índice do dólar (DXY) e o juro do T-Note 10 anos (^TNX) como dados numéricos para a IA e para o painel.
// v5 (26/12/2026): op "tendencia" (botão Tendência ao lado do farol, REGRAS.md R-103). A op "farol" não mudou.
// Acesso: só diretoria/gerente (sessão).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.119.0";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const GRAMA_OZ = 31.1034768;
const CACHE_MS = 3 * 3600 * 1000;

function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const a = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > a)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > a));
}
function hojeBR(ms = Date.now()): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
const lerJson = (t: string) => { try { const m = String(t).match(/\{[\s\S]*\}/); return JSON.parse(m ? m[0] : t); } catch { return null; } };
const pct = (novo: number, velho: number) => (velho > 0 ? ((novo - velho) / velho) * 100 : 0);
const sma = (arr: number[], n: number) => arr.length >= n ? arr.slice(-n).reduce((s, x) => s + x, 0) / n : null;
const r2 = (v: number) => Math.round(v * 100) / 100;
const brl = (v: number | null) => v == null ? "indisponível" : "R$ " + r2(v).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
const sgn = (p: number) => (p > 0 ? "+" : "") + p.toFixed(1).replace(".", ",") + "%";

// --- Preço à vista (R$/g) via goldprice.dev ---
async function spotMetalBRLg(metal: "XAU" | "XAG"): Promise<number | null> {
  try {
    const r = await fetch(`https://api.goldprice.dev/v1/convert?from=${metal}&to=BRL&amount=1&unit=gram`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const d = await r.json(); const v = parseFloat(d.result);
    return (!v || Number.isNaN(v)) ? null : v;
  } catch { return null; }
}
async function dolarBCB(): Promise<number | null> {
  try {
    const r = await fetch("https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados/ultimos/1?formato=json", { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const d = await r.json();
    if (!Array.isArray(d) || !d.length) return null;
    const v = parseFloat(String(d[0].valor).replace(",", "."));
    return (!v || Number.isNaN(v)) ? null : v;
  } catch { return null; }
}
// --- Séries diárias: Yahoo (principal) e Stooq (reserva). Devolvem mapa data->fechamento ---
async function serieYahoo(sym: string, range = "2y"): Promise<Record<string, number>> {
  for (const host of ["query1", "query2"]) {
    try {
      const r = await fetch(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=1d`, { headers: { "User-Agent": "Mozilla/5.0 (compatible; VilacaApp/1.0)", "Accept": "application/json" }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) continue;
      const d = await r.json();
      const res = d?.chart?.result?.[0]; const ts: number[] = res?.timestamp || []; const cl: any[] = res?.indicators?.quote?.[0]?.close || [];
      const out: Record<string, number> = {};
      ts.forEach((t, i) => { const v = Number(cl[i]); if (v > 0) out[new Date(t * 1000).toISOString().slice(0, 10)] = v; });
      if (Object.keys(out).length > (range === "2y" ? 20 : 5)) return out;
    } catch { /* tenta o próximo */ }
  }
  return {};
}
async function serieStooq(sym: string): Promise<Record<string, number>> {
  try {
    const hoje = new Date();
    const d2 = hoje.toISOString().slice(0, 10).replace(/-/g, "");
    const d1 = new Date(hoje.getTime() - 430 * 86400000).toISOString().slice(0, 10).replace(/-/g, "");
    const r = await fetch(`https://stooq.com/q/d/l/?s=${sym}&d1=${d1}&d2=${d2}&i=d`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) return {};
    const txt = await r.text();
    const out: Record<string, number> = {};
    for (const l of txt.trim().split(/\r?\n/).slice(1)) {
      const c = l.split(","); if (c.length < 5) continue;
      const close = parseFloat(c[4]); if (!close || Number.isNaN(close)) continue;
      out[c[0]] = close;
    }
    return out;
  } catch { return {}; }
}
type Pt = { data: string; valor: number };
// Série do ouro em R$/g: XAU/USD x USD/BRL por data (dólar com preenchimento do último valor conhecido)
async function serieOuroBRLg(): Promise<{ serie: Pt[]; fonte: string }> {
  let xau = await serieYahoo("XAUUSD=X"); let fonte = "yahoo";
  if (Object.keys(xau).length < 20) xau = await serieYahoo("GC=F");
  let fx = await serieYahoo("BRL=X");
  if (Object.keys(xau).length < 20 || Object.keys(fx).length < 20) {
    const [x2, f2] = await Promise.all([serieStooq("xauusd"), serieStooq("usdbrl")]);
    if (Object.keys(x2).length >= 20 && Object.keys(f2).length >= 20) { xau = x2; fx = f2; fonte = "stooq"; } else if (Object.keys(xau).length < 20) return { serie: [], fonte: "" };
  }
  const dfx = Object.keys(fx).sort(); let j = -1; let ult = 0; const serie: Pt[] = [];
  for (const d of Object.keys(xau).sort()) {
    while (j + 1 < dfx.length && dfx[j + 1] <= d) { j++; ult = fx[dfx[j]]; }
    if (!ult) continue;
    serie.push({ data: d, valor: (xau[d] * ult) / GRAMA_OZ });
  }
  return { serie, fonte };
}
// Histórico guardado por esta função (reserva quando as fontes externas falham)
async function serieGuardada(): Promise<Pt[]> {
  try {
    const { data } = await admin.from("mercado_ouro_hist").select("dia, ouro_brl_g").order("dia", { ascending: true }).limit(800);
    return (data || []).map((x: any) => ({ data: String(x.dia), valor: Number(x.ouro_brl_g) })).filter((p) => p.valor > 0);
  } catch { return []; }
}

// --- MACRO (v3): índice do dólar (DXY) e juro do T-Note 10 anos. Ouro costuma cair quando os dois sobem. ---
function resumoMacro(mapa: Record<string, number>, ehJuro: boolean) {
  const ds = Object.keys(mapa).sort(); if (ds.length < 3) return null;
  const esc = (v: number) => (ehJuro && v > 20 ? v / 10 : v);
  const val = (i: number) => esc(mapa[ds[Math.max(0, i)]]);
  const n = ds.length - 1; const atual = val(n);
  const ref = (dias: number) => { const alvo = new Date(new Date(ds[n] + "T12:00:00Z").getTime() - dias * 86400000).toISOString().slice(0, 10); let v = val(0); for (const d of ds) { if (d <= alvo) v = esc(mapa[d]); else break; } return v; };
  const ontem = val(n - 1), d7 = ref(7), d30 = ref(30);
  if (ehJuro) return { atual: r2(atual), difDia: r2(atual - ontem), dif7: r2(atual - d7), dif30: r2(atual - d30), data: ds[n] };
  return { atual: r2(atual), varDia: r2(pct(atual, ontem)), var7: r2(pct(atual, d7)), var30: r2(pct(atual, d30)), data: ds[n] };
}
async function macroMercado() {
  const [dx, tn] = await Promise.all([serieYahoo("DX-Y.NYB", "6mo"), serieYahoo("^TNX", "6mo")]);
  const dxy: any = resumoMacro(dx, false), juros10: any = resumoMacro(tn, true);
  if (!dxy && !juros10) return null;
  // leitura para o ouro: dólar forte e juro subindo pressionam; os dois caindo ajudam
  let leitura = "neutra";
  const dolarSobe = dxy ? dxy.var7 > 0.4 : false, dolarCai = dxy ? dxy.var7 < -0.4 : false;
  const juroSobe = juros10 ? juros10.dif7 > 0.08 : false, juroCai = juros10 ? juros10.dif7 < -0.08 : false;
  if (dolarSobe && juroSobe) leitura = "pressiona o ouro (dólar e juros subindo)";
  else if (dolarCai && juroCai) leitura = "ajuda o ouro (dólar e juros caindo)";
  else if (dolarSobe || juroSobe) leitura = "pressiona um pouco o ouro";
  else if (dolarCai || juroCai) leitura = "ajuda um pouco o ouro";
  return { dxy, juros10, leitura };
}

// Último valor da série em ou antes de (hoje - dias)
function valorHa(serie: Pt[], hoje: string, dias: number): number | null {
  const alvo = new Date(new Date(hoje + "T12:00:00Z").getTime() - dias * 86400000).toISOString().slice(0, 10);
  let v: number | null = null;
  for (const p of serie) { if (p.data <= alvo) v = p.valor; else break; }
  return v;
}

function metricas(serieTodas: Pt[], spotAtual: number | null, hoje: string) {
  const hist = serieTodas.filter((p) => p.data < hoje);          // fechamentos anteriores a hoje
  if (!hist.length && !spotAtual) return null;
  const atual = spotAtual && spotAtual > 0 ? spotAtual : hist[hist.length - 1].valor;
  const vals = hist.map((p) => p.valor).concat([atual]);
  const ontem = hist.length ? hist[hist.length - 1].valor : atual;
  const v = (d: number) => valorHa(hist, hoje, d);
  const d7 = v(7), d30 = v(30), d90 = v(90), d365 = v(365) ?? (hist.length ? hist[0].valor : null);
  const ult30 = hist.filter((p) => p.data >= new Date(new Date(hoje + "T12:00:00Z").getTime() - 30 * 86400000).toISOString().slice(0, 10)).map((p) => p.valor).concat([atual]);
  const max52 = Math.max(...vals), min52 = Math.min(...vals), max30 = Math.max(...ult30);
  const sma20 = sma(vals, 20), sma50 = sma(vals, 50), sma200 = sma(vals, 200);
  let tendencia = "LATERAL";
  if (sma50 && sma200) { if (atual > sma50 && sma50 >= sma200) tendencia = "ALTA"; else if (atual < sma50 && sma50 <= sma200) tendencia = "QUEDA"; }
  else if (sma20 && d30) { tendencia = pct(atual, d30) > 3 ? "ALTA" : pct(atual, d30) < -3 ? "QUEDA" : "LATERAL"; }
  const varDia = pct(atual, ontem), var7 = d7 ? pct(atual, d7) : 0, var30 = d30 ? pct(atual, d30) : 0, var90 = d90 ? pct(atual, d90) : 0, var365 = d365 ? pct(atual, d365) : 0;
  const tendenciaCurta = (sma20 ? (atual > sma20 * 1.005 && var7 > 0.5 ? "ALTA" : atual < sma20 * 0.995 && var7 < -0.5 ? "QUEDA" : "LATERAL") : (var7 > 1 ? "ALTA" : var7 < -1 ? "QUEDA" : "LATERAL"));
  const faixa = max52 > min52 ? (atual - min52) / (max52 - min52) : 0.5;
  const quedaDoTopo30 = max30 > 0 ? pct(atual, max30) : 0;
  let farolTecnico = "NEUTRO";
  if (faixa <= 0.35) farolTecnico = "COMPRAR"; else if (faixa >= 0.70) farolTecnico = "ESPERAR";
  // queda forte hoje dentro de tendência de alta = correção: janela de compra
  if (varDia <= -2 && tendencia === "ALTA" && faixa < 0.9) farolTecnico = "COMPRAR";
  return {
    atual, ontem, d7, d30, d90, d365,
    varDia, var7, var30, var90, var365, max52, min52, max30, quedaDoTopo30, sma20, sma50, sma200,
    posicaoFaixa: Math.round(faixa * 100), tendencia, tendenciaCurta, farolTecnico,
    pontos: hist.length, primeiraData: hist.length ? hist[0].data : null, ultimaData: hist.length ? hist[hist.length - 1].data : null,
  };
}

// PASSADO e PRESENTE: calculados dos números (sem IA)
function linhaDoTempo(m: any) {
  if (!m) return null;
  const passadoSinal = m.var90 > 3 ? "ALTA" : m.var90 < -3 ? "QUEDA" : "LATERAL";
  const presenteSinal = (m.varDia <= -1 || m.var7 <= -2) ? "QUEDA" : (m.varDia >= 1 || m.var7 >= 2) ? "ALTA" : "LATERAL";
  const passadoTxt = `Em 12 meses o ouro ${m.var365 >= 0 ? "subiu" : "caiu"} ${sgn(m.var365)}; em 3 meses ${sgn(m.var90)}; em 30 dias ${sgn(m.var30)}. Tendência de fundo: ${m.tendencia.toLowerCase()}. Faixa do ano: de ${brl(m.min52)} a ${brl(m.max52)}.`;
  const forte = m.varDia <= -2 ? " Queda forte hoje." : m.varDia >= 2 ? " Alta forte hoje." : "";
  const presenteTxt = `Hoje ${brl(m.atual)}/g (${sgn(m.varDia)} no dia, ${sgn(m.var7)} na semana).${forte} Está a ${sgn(m.quedaDoTopo30)} do topo dos últimos 30 dias e na posição ${m.posicaoFaixa}% da faixa do ano (0% = fundo, 100% = topo).`;
  return { passado: { sinal: passadoSinal, texto: passadoTxt }, presente: { sinal: presenteSinal, texto: presenteTxt } };
}

async function gemini(prompt: string, grounded: boolean): Promise<string> {
  const apiKey = Deno.env.get("GEMINI_API_KEY"); if (!apiKey) throw new Error("sem GEMINI_API_KEY");
  const modelo = Deno.env.get("GEMINI_TEXT_MODEL") || "gemini-flash-latest";
  const body: any = { contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, maxOutputTokens: 3000, thinkingConfig: { thinkingBudget: 0 } } };
  if (grounded) body.tools = [{ google_search: {} }];
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
    method: "POST", headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(45000),
  });
  if (!r.ok) throw new Error("gemini " + r.status + (grounded ? " (grounded)" : ""));
  const d = await r.json();
  const txt = (d?.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || "").join("").trim();
  if (!txt) throw new Error("gemini vazio");
  return txt;
}

async function analiseIA(m: any, spotOuro: number | null, spotPrata: number | null, dolar: number | null, macro: any) {
  const dados = {
    dataHoje: hojeBR(), ouroReaisPorGrama: brl(spotOuro), dolar,
    tendenciaDeFundo: m?.tendencia, tendenciaCurta: m?.tendenciaCurta,
    posicaoNaFaixaDoAno: m ? m.posicaoFaixa + "% (0=fundo, 100=topo)" : null,
    variacoes: m ? { hoje: sgn(m.varDia), semana: sgn(m.var7), mes: sgn(m.var30), trimestre: sgn(m.var90), ano: sgn(m.var365) } : null,
    distanciaDoTopoDe30Dias: m ? sgn(m.quedaDoTopo30) : null,
    maximaAno: m ? brl(m.max52) : null, minimaAno: m ? brl(m.min52) : null, farolTecnico: m?.farolTecnico,
    macro: macro ? { indiceDolarDXY: macro.dxy, jurosTNote10anosEUA_pctAoAno: macro.juros10, leituraParaOuro: macro.leitura } : null,
  };
  const prompt = `Você é um ANALISTA SÊNIOR do mercado de ouro, assessorando o dono de uma rede de joalherias no Brasil (Vilaça Joias) que compra ouro em gramas para abastecer as lojas. O que importa é o custo em REAIS POR GRAMA (dólar pesa tanto quanto o ouro em dólar).
Pesquise na web o que está movendo o ouro HOJE e nos últimos dias (inclusive o motivo de qualquer queda ou alta forte de hoje): guerras/tensões, Fed e juros, Banco Central do Brasil, força do dólar e USD/BRL, petróleo, inflação, compras de bancos centrais, risco de recessão, eventos recentes.
OS NÚMEROS REAIS DE HOJE (use-os, não invente preços; o bloco macro traz o índice do dólar DXY e o juro de 10 anos dos EUA com suas variações — dólar e juros subindo costumam pressionar o ouro, caindo costumam ajudar): ${JSON.stringify(dados)}
Faça uma leitura em 3 tempos (PASSADO, PRESENTE, FUTURO) e termine com a DECISÃO de compra. Seja objetivo, prático, em português do Brasil, sem prometer certeza: previsão é probabilidade.
Responda ESTRITAMENTE em JSON, sem texto fora do JSON:
{"decisao":"COMPRAR|ESPERAR|NEUTRO","confianca":"alta|média|baixa","resumo":"1 frase direta: devo comprar ou não e por quê","passadoTexto":"o que levou o ouro até aqui (1-2 frases)","presenteTexto":"o que está acontecendo hoje, incluindo o motivo da queda/alta do dia e o papel do dólar e dos juros (1-2 frases)","direcaoCurto":"SOBE|CAI|LATERAL","direcaoMedio":"SOBE|CAI|LATERAL","podeCairMais":"sim|talvez|não","podeSubirMais":"sim|talvez|não","futuroTexto":"vai subir mais ou descer mais? diga a direção provável nas próximas semanas e nos próximos meses, e até onde pode ir em termos percentuais aproximados","cenario":["3 a 5 pontos curtos do que move o ouro agora, cada um com fator e efeito"],"riscos":["2 a 3 riscos que podem mudar o rumo"],"acaoRecomendada":"recomendação prática (ex: comprar parcelado em 3 vezes, segurar, antecipar estoque) com o motivo"}`;
  let txt = "", fonte = "ia_web";
  try { txt = await gemini(prompt, true); } catch (_e) {
    try { txt = await gemini(prompt, false); fonte = "ia_tecnica"; } catch (_e2) { return null; }
  }
  const j = lerJson(txt);
  if (!j || !(j.decisao || j.farol)) return null;
  const up = (x: any, ok: string[], pad: string) => { const s = String(x || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); return ok.includes(s) ? s : pad; };
  const farol = up(j.decisao || j.farol, ["COMPRAR", "ESPERAR", "NEUTRO"], "NEUTRO");
  return {
    farol, decisao: farol, fonte, confianca: j.confianca || null, resumo: j.resumo || "",
    passadoTexto: j.passadoTexto || "", presenteTexto: j.presenteTexto || "", futuroTexto: j.futuroTexto || "",
    direcaoCurto: up(j.direcaoCurto, ["SOBE", "CAI", "LATERAL"], "LATERAL"), direcaoMedio: up(j.direcaoMedio, ["SOBE", "CAI", "LATERAL"], "LATERAL"),
    podeCairMais: String(j.podeCairMais || "talvez").toLowerCase(), podeSubirMais: String(j.podeSubirMais || "talvez").toLowerCase(),
    cenario: Array.isArray(j.cenario) ? j.cenario : [], riscos: Array.isArray(j.riscos) ? j.riscos : [], acaoRecomendada: j.acaoRecomendada || "",
    previsaoCurtoPrazo: j.futuroTexto || "", previsaoMedioPrazo: "",
  };
}

// Sem IA: futuro pela leitura técnica (momento + posição na faixa)
function futuroTecnico(m: any) {
  if (!m) return null;
  const curto = m.tendenciaCurta === "ALTA" ? "SOBE" : m.tendenciaCurta === "QUEDA" ? "CAI" : "LATERAL";
  const medio = m.tendencia === "ALTA" ? "SOBE" : m.tendencia === "QUEDA" ? "CAI" : "LATERAL";
  return { direcaoCurto: curto, direcaoMedio: medio, podeCairMais: curto === "CAI" ? "sim" : "talvez", podeSubirMais: curto === "SOBE" ? "sim" : "talvez" };
}

async function montarFarol() {
  const hoje = hojeBR();
  const [spotOuro, spotPrata, dolar, ext, guardada, macro] = await Promise.all([spotMetalBRLg("XAU"), spotMetalBRLg("XAG"), dolarBCB(), serieOuroBRLg(), serieGuardada(), macroMercado()]);
  // série: fonte externa; se vier curta, completa com o histórico guardado
  const mapa: Record<string, number> = {};
  for (const p of guardada) mapa[p.data] = p.valor;
  for (const p of ext.serie) mapa[p.data] = p.valor;
  const serie: Pt[] = Object.keys(mapa).sort().map((d) => ({ data: d, valor: mapa[d] }));
  const m = metricas(serie, spotOuro, hoje);
  const ia = await analiseIA(m, spotOuro, spotPrata, dolar, macro);
  const linha: any = linhaDoTempo(m);
  const fut = futuroTecnico(m);
  if (linha) {
    linha.futuro = {
      sinal: ia ? ia.direcaoCurto : (fut ? fut.direcaoCurto : "LATERAL"),
      medio: ia ? ia.direcaoMedio : (fut ? fut.direcaoMedio : "LATERAL"),
      podeCairMais: ia ? ia.podeCairMais : (fut ? fut.podeCairMais : "talvez"),
      podeSubirMais: ia ? ia.podeSubirMais : (fut ? fut.podeSubirMais : "talvez"),
      texto: ia && ia.futuroTexto ? ia.futuroTexto : "Sem análise de cenário agora; leitura apenas técnica: momento de curto prazo " + (m ? m.tendenciaCurta.toLowerCase() : "lateral") + " e tendência de fundo " + (m ? m.tendencia.toLowerCase() : "lateral") + ".",
    };
    if (ia) { if (ia.passadoTexto) linha.passado.texto2 = ia.passadoTexto; if (ia.presenteTexto) linha.presente.texto2 = ia.presenteTexto; }
  }
  // grava o fechamento de hoje (alimenta o histórico de reserva)
  if (spotOuro) { try { await admin.from("mercado_ouro_hist").upsert({ dia: hoje, ouro_brl_g: spotOuro, dolar, atualizado_em: new Date().toISOString() }); } catch { /* ignora */ } }
  const passo = Math.max(1, Math.ceil(serie.length / 120));
  const grafico = serie.filter((_, i) => i % passo === 0).map((s) => ({ d: s.data, v: r2(s.valor) }));
  const farolFinal = (ia && ia.farol) || (m && m.farolTecnico) || "NEUTRO";
  return {
    atualizadoEm: new Date().toISOString(), dia: hoje, versao: 3,
    precos: { ouroBRLg: spotOuro, prataBRLg: spotPrata, dolar, ouroOzUSD: (spotOuro && dolar) ? r2(spotOuro * GRAMA_OZ / dolar) : null },
    metricas: m, macro, linha, analise: ia, farol: farolFinal, grafico, fonteHistorico: ext.fonte || (guardada.length ? "guardado" : ""),
    semHistorico: !m || m.pontos < 20, semIA: !ia,
  };
}

// ===================== v5 (26/12/2026) — TENDÊNCIA DO OURO (REGRAS.md R-103) =====================
// Botão ao lado do farol no Dashboard. NÃO altera a op "farol" (mesma regra, mesmo resultado).
// Só consulta: não cria compra, pagamento nem lançamento. É ESTIMATIVA, não garantia.
//
// COMO A CONTA É FEITA
// 1) GATILHOS CALCULADOS (números das fontes, sem IA). Cada um vira uma nota de -1 a +1 para o grama em R$:
//    +1 = empurra para ALTA, -1 = empurra para QUEDA. "7 dias" = 5 pregões; "30 dias" = 21 pregões.
//      onca7      onça em US$, variação em 7 dias ÷ 3%            (alta recente tende a continuar)
//      onca30     onça em US$, variação em 30 dias ÷ 8%
//      dolarReal  dólar/real, variação em 7 dias ÷ 3%             (dólar sobe = grama em R$ sobe)
//      dxy        dólar no mundo (DXY), variação em 7 dias ÷ 1,5% (invertido: dólar forte pressiona o ouro)
//      juros10    juro EUA 10 anos, diferença em 30 dias ÷ 0,30   (invertido: juro sobe = ouro cai)
//      bolsas     S&P 500 em 30 dias ÷ 6% (invertido) e VIX acima de 20 ÷ 15 (medo = ouro sobe); média dos dois
//      petroleo   Brent, variação em 30 dias ÷ 15%                (petróleo sobe = inflação = ouro sobe)
//      medias     grama em R$ frente à média de 50 dias ÷ 5%
//      rompimento onça na máxima de 52 semanas = +1 (a 1% dela = +0,5); na mínima = -1 (a 1% dela = -0,5)
//    Nota calculada = soma(peso × nota) ÷ soma(pesos dos fatores com dado). Pesos em TEND_FATORES (somam 1).
// 2) GATILHOS LIDOS EM NOTÍCIA (IA com busca na web): Fed, inflação, bancos centrais, ETFs, guerras, crises, sanções, Brasil.
//    Cada um volta com efeito (ALTA/QUEDA/NEUTRO), força 0 a 3, data e fonte.
//    Nota das notícias = soma(sinal × força) ÷ 12, limitada a -1..+1 (quatro gatilhos de força máxima saturam).
// 3) NOTA FINAL = 0,7 × calculada + 0,3 × notícias (sem IA: só a calculada).
//    Direção: >= 0,50 ALTA FORTE · >= 0,15 ALTA · <= -0,15 QUEDA · senão LATERAL.
//    ALTA FORTE também quando a IA acha gatilho de alta forte (guerra aberta, Ormuz, crise bancária, QE, crash, congelamento de reservas)
//    com força >= 2 e a nota final é positiva.
// 4) VALOR: variação esperada = nota final × oscilação típica do período (desvio-padrão dos retornos de 7 ou 30 dias do grama).
//    Valor central = preço atual × (1 + variação esperada). Faixa = central ± 1 oscilação típica (cerca de 2 em cada 3 semanas caem nela).
// 5) TESTE NO PASSADO (só da parte calculada; notícia não tem como testar para trás): refaz a conta semana a semana
//    nos últimos 12 meses e compara com o palpite simples "daqui a N dias = preço de hoje". Devolve acerto de direção e erro médio.
const TEND_VERSAO = 1;
const TEND_PESO_CALC = 0.7, TEND_PESO_IA = 0.3;
const TEND_LIM_ALTA = 0.15, TEND_LIM_FORTE = 0.5;
const TEND_FATORES = [
  { id: "onca7", nome: "Onça em dólar (7 dias)", peso: 0.18 },
  { id: "onca30", nome: "Onça em dólar (30 dias)", peso: 0.12 },
  { id: "dolarReal", nome: "Dólar frente ao real (7 dias)", peso: 0.15 },
  { id: "dxy", nome: "Dólar no mundo, DXY (7 dias)", peso: 0.12 },
  { id: "juros10", nome: "Juro dos EUA de 10 anos (30 dias)", peso: 0.13 },
  { id: "bolsas", nome: "Bolsas: S&P 500 e índice do medo (VIX)", peso: 0.08 },
  { id: "petroleo", nome: "Petróleo Brent (30 dias)", peso: 0.06 },
  { id: "medias", nome: "Preço frente à média de 50 dias", peso: 0.08 },
  { id: "rompimento", nome: "Máxima e mínima de 52 semanas da onça", peso: 0.08 },
];
// Gatilhos que a IA procura em notícia. forte=true: gatilho de ALTA FORTE da lista do Felipe.
const TEND_GATILHOS_IA = [
  { id: "fed", nome: "Fed: juros e discursos", forte: false },
  { id: "inflacao_eua", nome: "Inflação dos EUA (CPI/PCE)", forte: false },
  { id: "bancos_centrais", nome: "Compras de ouro por bancos centrais", forte: false },
  { id: "etfs", nome: "Fluxo dos ETFs de ouro", forte: false },
  { id: "ucrania_russia", nome: "Ucrânia e Rússia", forte: false },
  { id: "oriente_medio", nome: "Oriente Médio, Irã e Estreito de Ormuz", forte: true },
  { id: "mar_vermelho", nome: "Mar Vermelho e Houthis", forte: false },
  { id: "china_taiwan", nome: "China e Taiwan", forte: true },
  { id: "crise_financeira", nome: "Crise bancária, de dívida ou crash de bolsas", forte: true },
  { id: "sancoes", nome: "Sanções e congelamento de reservas", forte: true },
  { id: "brasil", nome: "Brasil: Banco Central, contas públicas e dólar", forte: false },
];
const lim1 = (x: number) => Math.max(-1, Math.min(1, x));

type SeriesTend = { datas: string[]; xau: number[]; fx: number[]; g: number[]; dxy: number[] | null; tnx: number[] | null; spx: number[] | null; vix: number[] | null; brent: number[] | null };

// Alinha uma série às datas da onça, repetindo o último valor conhecido (0 = sem dado ainda).
function alinhar(mapa: Record<string, number>, datas: string[], juro = false): number[] | null {
  const ds = Object.keys(mapa).sort(); if (ds.length < 30) return null;
  const out: number[] = []; let j = -1, ult = 0;
  for (const d of datas) {
    while (j + 1 < ds.length && ds[j + 1] <= d) { j++; ult = mapa[ds[j]]; }
    out.push(juro && ult > 20 ? ult / 10 : ult);
  }
  return out;
}
async function seriesTendencia(): Promise<SeriesTend | null> {
  let [xau, fx, dxy, tnx, spx, vix, brent] = await Promise.all([
    serieYahoo("XAUUSD=X"), serieYahoo("BRL=X"), serieYahoo("DX-Y.NYB"), serieYahoo("^TNX"), serieYahoo("^GSPC"), serieYahoo("^VIX"), serieYahoo("BZ=F"),
  ]);
  if (Object.keys(xau).length < 60) xau = await serieYahoo("GC=F");
  if (Object.keys(xau).length < 60 || Object.keys(fx).length < 60) return null;
  const datas = Object.keys(xau).sort();
  const fxA = alinhar(fx, datas); if (!fxA) return null;
  // corta o começo sem dólar
  let ini = 0; while (ini < datas.length && !(fxA[ini] > 0)) ini++;
  const corta = (a: number[] | null) => (a ? a.slice(ini) : null);
  const d2 = datas.slice(ini), x2 = datas.slice(ini).map((d) => xau[d]), f2 = fxA.slice(ini);
  if (d2.length < 60) return null;
  return {
    datas: d2, xau: x2, fx: f2, g: x2.map((v, i) => (v * f2[i]) / GRAMA_OZ),
    dxy: corta(alinhar(dxy, datas)), tnx: corta(alinhar(tnx, datas, true)), spx: corta(alinhar(spx, datas)), vix: corta(alinhar(vix, datas)), brent: corta(alinhar(brent, datas)),
  };
}
// Notas (-1..+1) de cada fator no dia i, usando só dados até i. null = sem dado.
function notasEm(S: SeriesTend, i: number): { notas: Record<string, number | null>; bruto: Record<string, string> } {
  const v = (a: number[] | null, k: number) => (a && i - k >= 0 && a[i] > 0 && a[i - k] > 0 ? pct(a[i], a[i - k]) : null);
  const notas: Record<string, number | null> = {}; const bruto: Record<string, string> = {};
  const o7 = v(S.xau, 5), o30 = v(S.xau, 21), f7 = v(S.fx, 5), dx7 = v(S.dxy, 5), sp30 = v(S.spx, 21), b30 = v(S.brent, 21);
  notas.onca7 = o7 == null ? null : lim1(o7 / 3); if (o7 != null) bruto.onca7 = sgn(o7);
  notas.onca30 = o30 == null ? null : lim1(o30 / 8); if (o30 != null) bruto.onca30 = sgn(o30);
  notas.dolarReal = f7 == null ? null : lim1(f7 / 3); if (f7 != null) bruto.dolarReal = sgn(f7) + " (R$ " + r2(S.fx[i]).toFixed(2).replace(".", ",") + ")";
  notas.dxy = dx7 == null ? null : -lim1(dx7 / 1.5); if (dx7 != null) bruto.dxy = sgn(dx7);
  if (S.tnx && i - 21 >= 0 && S.tnx[i] > 0 && S.tnx[i - 21] > 0) {
    const dif = S.tnx[i] - S.tnx[i - 21]; notas.juros10 = -lim1(dif / 0.30);
    bruto.juros10 = (dif > 0 ? "+" : "") + dif.toFixed(2).replace(".", ",") + " ponto (está em " + S.tnx[i].toFixed(2).replace(".", ",") + "%)";
  } else notas.juros10 = null;
  const vix = S.vix && S.vix[i] > 0 ? S.vix[i] : null;
  if (sp30 == null && vix == null) notas.bolsas = null;
  else {
    const a = sp30 == null ? null : -lim1(sp30 / 6), b = vix == null ? null : lim1((vix - 20) / 15);
    notas.bolsas = a == null ? b : b == null ? a : lim1((a + b) / 2);
    bruto.bolsas = (sp30 != null ? "S&P " + sgn(sp30) : "") + (sp30 != null && vix != null ? ", " : "") + (vix != null ? "VIX " + vix.toFixed(1).replace(".", ",") : "");
  }
  notas.petroleo = b30 == null ? null : lim1(b30 / 15); if (b30 != null) bruto.petroleo = sgn(b30);
  if (i >= 49) { let s = 0; for (let k = i - 49; k <= i; k++) s += S.g[k]; const p = pct(S.g[i], s / 50); notas.medias = lim1(p / 5); bruto.medias = sgn(p) + " da média"; } else notas.medias = null;
  if (i >= 60) {
    let mx = -Infinity, mn = Infinity; for (let k = Math.max(0, i - 252); k < i; k++) { if (S.xau[k] > mx) mx = S.xau[k]; if (S.xau[k] < mn) mn = S.xau[k]; }
    const x = S.xau[i];
    notas.rompimento = x >= mx ? 1 : x <= mn ? -1 : x >= mx * 0.99 ? 0.5 : x <= mn * 1.01 ? -0.5 : 0;
    bruto.rompimento = "onça US$ " + Math.round(x) + " (mín. " + Math.round(mn) + ", máx. " + Math.round(mx) + ")";
  } else notas.rompimento = null;
  return { notas, bruto };
}
function notaCalculada(notas: Record<string, number | null>): number {
  let s = 0, w = 0;
  for (const f of TEND_FATORES) { const n = notas[f.id]; if (n == null) continue; s += f.peso * n; w += f.peso; }
  return w > 0 ? s / w : 0;
}
// Oscilação típica (desvio-padrão, em %) dos retornos de h pregões do grama, olhando `janela` pregões até i.
function oscilacao(g: number[], i: number, h: number, janela: number): number | null {
  const r: number[] = [];
  for (let k = Math.max(h, i - janela); k <= i; k++) if (g[k] > 0 && g[k - h] > 0) r.push(pct(g[k], g[k - h]));
  if (r.length < 20) return null;
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  return Math.sqrt(r.reduce((a, b) => a + (b - m) * (b - m), 0) / r.length);
}
// Teste no passado: últimos 12 meses, de 5 em 5 pregões. h = 5 (7 dias) ou 21 (30 dias).
function testePassado(S: SeriesTend, h: number) {
  const n = S.g.length - 1; const janela = h === 5 ? 126 : 252;
  let semanas = 0, comSinal = 0, acertos = 0, erroModelo = 0, erroSimples = 0;
  for (let i = Math.max(130, n - h - 250); i + h <= n; i += 5) {
    const sig = oscilacao(S.g, i, h, janela); if (sig == null) continue;
    const nota = notaCalculada(notasEm(S, i).notas);
    const previsto = nota * sig, real = pct(S.g[i + h], S.g[i]);
    semanas++; erroModelo += Math.abs(real - previsto); erroSimples += Math.abs(real);
    if (Math.abs(nota) >= TEND_LIM_ALTA) { comSinal++; if ((nota > 0 && real > 0) || (nota < 0 && real < 0)) acertos++; }
  }
  if (semanas < 10) return null;
  const em = erroModelo / semanas, es = erroSimples / semanas;
  return { semanas, comSinal, acertoPct: comSinal ? Math.round((acertos / comSinal) * 100) : null, erroModeloPct: r2(em), erroSimplesPct: r2(es), ganhou: em < es };
}
async function noticiasTendencia(preco: number | null, direcaoCalc: string) {
  const lista = TEND_GATILHOS_IA.map((g) => `"${g.id}" = ${g.nome}`).join("; ");
  const prompt = `Você é analista do mercado de ouro. Hoje é ${hojeBR()}. O dono de uma rede de joalherias no Brasil compra ouro em gramas, em reais (ouro agora: ${brl(preco)}/g; leitura dos números: ${direcaoCalc}).
Pesquise na web as notícias dos ÚLTIMOS 30 DIAS sobre cada gatilho abaixo e diga o efeito de cada um sobre o preço do ouro nas próximas semanas.
Gatilhos: ${lista}.
REGRAS: só relate fato que você encontrou na busca, com a data do fato e o nome da fonte (veículo ou órgão). Não invente número, data nem fonte. Sem notícia recente relevante sobre o gatilho: situacao "sem novidade", efeito "NEUTRO", forca 0. forca: 0 = sem efeito, 1 = fraco, 2 = relevante, 3 = muito forte. Lembre: juros e dólar subindo pressionam o ouro; guerra, crise e compra de bancos centrais ajudam; paz e apetite por risco pressionam.
Responda ESTRITAMENTE em JSON, sem texto fora do JSON:
{"resumo":"2 frases diretas sobre o que mais pesa agora","gatilhos":[{"id":"um dos ids acima","situacao":"1 frase curta com o fato","efeito":"ALTA|QUEDA|NEUTRO","forca":0,"data":"AAAA-MM-DD ou vazio","fonte":"nome da fonte ou vazio"}],"proximosEventos":[{"data":"AAAA-MM-DD","evento":"evento marcado que pode mexer no ouro (reunião do Fed, dado de inflação)"}]}
Traga os ${TEND_GATILHOS_IA.length} gatilhos, um por id, e no máximo 4 próximos eventos (só os que você encontrou com data confirmada).`;
  let txt = "";
  try { txt = await gemini(prompt, true); } catch (_e) { return null; }   // sem busca na web não há notícia: não inventa
  const j = lerJson(txt); if (!j || !Array.isArray(j.gatilhos)) return null;
  const s = (x: any, n: number) => String(x == null ? "" : x).slice(0, n);
  const gat = TEND_GATILHOS_IA.map((g) => {
    const o = j.gatilhos.find((x: any) => x && String(x.id) === g.id) || {};
    const ef = String(o.efeito || "").toUpperCase(); const efeito = ef === "ALTA" || ef === "QUEDA" ? ef : "NEUTRO";
    const forca = efeito === "NEUTRO" ? 0 : Math.max(0, Math.min(3, Math.round(Number(o.forca) || 0)));
    return { id: g.id, nome: g.nome, forte: g.forte, situacao: s(o.situacao, 300) || "sem novidade", efeito: forca ? efeito : "NEUTRO", forca, data: /^\d{4}-\d{2}-\d{2}$/.test(String(o.data || "")) ? String(o.data) : "", fonte: s(o.fonte, 80) };
  });
  const soma = gat.reduce((a, g) => a + (g.efeito === "ALTA" ? g.forca : g.efeito === "QUEDA" ? -g.forca : 0), 0);
  const eventos = (Array.isArray(j.proximosEventos) ? j.proximosEventos : []).filter((e: any) => e && /^\d{4}-\d{2}-\d{2}$/.test(String(e.data || "")) && String(e.data) >= hojeBR()).slice(0, 4).map((e: any) => ({ data: String(e.data), evento: s(e.evento, 160) }));
  return { resumo: s(j.resumo, 500), gatilhos: gat, nota: lim1(soma / 12), alertaForte: gat.some((g) => g.forte && g.efeito === "ALTA" && g.forca >= 2), eventos };
}
function direcaoDaNota(nota: number, alertaForte = false): string {
  if (nota >= TEND_LIM_FORTE || (alertaForte && nota > 0)) return "ALTA FORTE";
  if (nota >= TEND_LIM_ALTA) return "ALTA";
  if (nota <= -TEND_LIM_ALTA) return "QUEDA";
  return "LATERAL";
}
async function montarTendencia() {
  const [S, spot] = await Promise.all([seriesTendencia(), spotMetalBRLg("XAU")]);
  const base = { atualizadoEm: new Date().toISOString(), dia: hojeBR(), versao: TEND_VERSAO };
  if (!S) return { ...base, semHistorico: true };
  const n = S.g.length - 1;
  const preco = spot && spot > 0 ? spot : S.g[n];
  const { notas, bruto } = notasEm(S, n);
  const calc = notaCalculada(notas);
  const ia = await noticiasTendencia(preco, direcaoDaNota(calc));
  const nota = ia ? TEND_PESO_CALC * calc + TEND_PESO_IA * ia.nota : calc;
  const direcao = direcaoDaNota(nota, !!(ia && ia.alertaForte));
  const prazo = (h: number) => {
    const sig = oscilacao(S.g, n, h, h === 5 ? 126 : 252); if (sig == null) return null;
    const esp = nota * sig, central = preco * (1 + esp / 100);
    return { esperadoPct: r2(esp), valor: r2(central), min: r2(central * (1 - sig / 100)), max: r2(central * (1 + sig / 100)), oscilacaoPct: r2(sig) };
  };
  const pesoTotal = TEND_FATORES.reduce((a, f) => a + (notas[f.id] == null ? 0 : f.peso), 0) || 1;
  const fatores = TEND_FATORES.map((f) => {
    const nt = notas[f.id];
    return { id: f.id, nome: f.nome, pesoPct: Math.round(f.peso * 100), semDado: nt == null, nota: nt == null ? null : r2(nt), contribuicao: nt == null ? 0 : r2((f.peso * nt) / pesoTotal), efeito: nt == null ? "SEM DADO" : nt >= 0.1 ? "ALTA" : nt <= -0.1 ? "QUEDA" : "NEUTRO", valor: bruto[f.id] || "" };
  });
  return {
    ...base, semHistorico: false, semIA: !ia, precoAtual: r2(preco), dataDados: S.datas[n],
    fontes: { preco: spot ? "goldprice.dev" : "Yahoo Finance (último fechamento)", historico: "Yahoo Finance", noticias: ia ? "Gemini com busca na web" : null },
    direcao, nota: r2(nota), notaCalculada: r2(calc), notaNoticias: ia ? r2(ia.nota) : null,
    d7: prazo(5), d30: prazo(21), fatores,
    noticias: ia ? { resumo: ia.resumo, gatilhos: ia.gatilhos, eventos: ia.eventos } : null,
    teste: { d7: testePassado(S, 5), d30: testePassado(S, 21) },
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  try {
    const { data: cf } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
    const config: any = (cf && cf.payload) || {};
    const user = (config.users || []).find((u: any) => sessaoValida(u, String(b?.senha || "")));
    if (!user) return json({ error: "não autorizado" }, 401);
    const nivel = String(user.nivel || "");
    if (nivel !== "diretoria" && nivel !== "gerente") return json({ error: "só a gestão" }, 403);

    if (b.op === "farol") {
      if (!b.forcar) {
        const { data: c } = await admin.from("mercado_ouro_analise").select("payload, atualizado_em").eq("id", "atual").maybeSingle();
        const idade = c && c.atualizado_em ? Date.now() - new Date(c.atualizado_em).getTime() : Infinity;
        if (c && c.payload && c.payload.versao === 3 && c.payload.dia === hojeBR() && idade < CACHE_MS && !c.payload.semHistorico) return json({ ok: true, ...c.payload, cache: true });
      }
      const p = await montarFarol();
      await admin.from("mercado_ouro_analise").upsert({ id: "atual", payload: p, atualizado_em: new Date().toISOString() });
      return json({ ok: true, ...p });
    }
    if (b.op === "tendencia") {
      const { data: c } = await admin.from("mercado_ouro_analise").select("payload, atualizado_em").eq("id", "tendencia").maybeSingle();
      const idade = c && c.atualizado_em ? Date.now() - new Date(c.atualizado_em).getTime() : Infinity;
      const vale = !!(c && c.payload && c.payload.versao === TEND_VERSAO && c.payload.dia === hojeBR() && idade < CACHE_MS && !c.payload.semHistorico);
      if (!b.forcar && vale) return json({ ok: true, ...c!.payload, cache: true });
      if (b.soCache) return json({ ok: true, vazio: true });   // só consulta o que já foi calculado: não busca nada fora
      const p = await montarTendencia();
      if (!p.semHistorico) await admin.from("mercado_ouro_analise").upsert({ id: "tendencia", payload: p, atualizado_em: new Date().toISOString() });
      return json({ ok: true, ...p });
    }
    return json({ error: "operação desconhecida" }, 400);
  } catch (e) {
    console.error("mercado-ouro", e);
    return json({ ok: false, error: "Não consegui montar o farol agora. Tente de novo." });
  }
});

