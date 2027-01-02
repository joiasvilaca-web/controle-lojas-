// R-378 (18/12/2026): Orçamento On Line — ops internas orcBuscar/orcFrete/orcReservar/orcCancelar (token interno) e pública pagarOrc; venda ECOR<nº>V.
// online-checkout v1 (12/12/2026, R-269) — Vilaça On Line, bloco 4: SACOLA e PAGAMENTO com várias peças. Público (sem login).
// Atrás da chave site_config 'online'.ligada (desligada = recusa tudo, menos status e aviso da adquirente).
// "Cada loja cobra a sua": a sacola vira UM pedido por loja (site_pedidos origem 'online', mesmo `grupo`), cada um com cobrança, frete e nota próprios.
// Só Yapay (a Vindi tem um aviso só por conta e já aponta para a promo-api). Mesmas travas da promo-api: R-254/255/256/260 (um número de pedido novo a cada tentativa,
// cartão recusado não cancela o pedido, nunca duas cobranças vivas, trava de 90 s, confere na adquirente antes de cobrar de novo).
// Retirada na loja só com Pix; cartão sempre pelos Correios. Preço, estoque e frete SEMPRE calculados aqui (o navegador só pede).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { regraCartao, dadosProva, comTentativa, registrarTentativa, motivosRisco, textoTrava } from "./antifraude.ts";   // R-417

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const r2 = (v: number) => Math.round(v * 100) / 100;
const num = (v: any) => { const n = Number(String(v ?? "").replace(",", ".")); return isFinite(n) ? n : 0; };

// R-383: estorno pela adquirente sai do Caixa como um cancelamento normal (devolve o que entrou: cartão/Pix online), no dia do estorno.
const saidaCaixaEstorno = (vp: any) => Math.round((vp.pagamentos || []).filter((x: any) => x && !["__fiado", "__credito", "__cashback", "__sem_custo"].includes(x.formaId)).reduce((a: number, x: any) => a + num(x.valor), 0) * 100) / 100;
const so = (v: any) => String(v ?? "").replace(/\D/g, "");
const txt = (v: any, n = 200) => String(v ?? "").trim().slice(0, n);
const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const LOJA_EC = "loja_ec", LOJA_RJ = "loja_rj";
// R-330: peça "Disponível no app" (ligada, no ar, com estoque no Ecommerce) — valor e nome do app valem na compra, e só sai do Ecommerce
function appValidoCk(p: any) { const a = p && p.appDisp; if (!a || a.ativo !== true || a.noAr || a.arquivado || !(Number(a.valor) > 0)) return null; return Math.floor(Number((p.estoquePorLoja || {})[LOJA_EC]) || 0) > 0 ? a : null; }
const FATOR_CARTAO = 1.2;
const cartaoDe = (v: number) => r2(num(v) * FATOR_CARTAO);
const MAX_LINHAS = 10, MAX_QTD = 5;
const qtdDe = (it: any) => Math.max(1, Math.floor(num(it && it.quantidade)) || 1);
const totalCartaoPed = (p: any) => r2((p.itens || []).reduce((a: number, it: any) => a + cartaoDe(it.preco) * qtdDe(it), 0) + num(p.frete));
const PAGOS = ["pago", "conferido", "separado", "enviado", "entregue"];
let ipReq = "";
let navReq = "";   // R-417: navegador do cliente (prova para a defesa)

// ---------- configuração ----------
async function gestaoConfig(): Promise<any> { const { data } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); return (data && data.payload) || {}; }
async function promoConfig(): Promise<any> { const { data } = await admin.from("site_config").select("payload").eq("id", "promocao").maybeSingle(); return (data && data.payload) || {}; }
async function onlineLigado(): Promise<boolean> { const { data } = await admin.from("site_config").select("payload").eq("id", "online").maybeSingle(); return !!(data && data.payload && data.payload.ligada === true); }
const CORREIOS_REFORMA: Record<string, string> = { correios_usuario: "correiosUsuario", correios_codigo_acesso: "correiosCodigoAcesso", correios_cartao_postagem: "correiosCartao" };
async function segredo(chave: string): Promise<string> {
  const { data } = await admin.from("site_segredos").select("valor").eq("chave", chave).maybeSingle();
  if (data && data.valor) return data.valor;
  if (CORREIOS_REFORMA[chave]) { const { data: r } = await admin.from("reforma_config").select("payload").eq("id", "segredos").maybeSingle(); return (r && r.payload && r.payload[CORREIOS_REFORMA[chave]]) || ""; }
  return "";
}
// loja só vende on line se tiver Yapay configurada E testada (R-211)
async function lojasHabilitadas(pc: any): Promise<string[]> {
  const out: string[] = [];
  for (const [id, l] of Object.entries<any>(pc.lojas || {})) { if (l && l.vende && l.gateway === "yapay" && l.yapayTestadoEm && await segredo("yapay_token_" + id)) out.push(id); }
  return out.sort((a, b) => (a === LOJA_EC ? -1 : b === LOJA_EC ? 1 : 0));
}
const lojaNome = (cfg: any, id: string) => { const l = (cfg.lojas || []).find((x: any) => x.id === id) || {}; return String(l.nomePublico || l.nomeFantasia || l.nome || "Vilaça Joias"); };

// ---------- Correios ----------
let tokenCorreios: { token: string; exp: number } | null = null;
async function correiosToken(): Promise<string> {
  if (tokenCorreios && tokenCorreios.exp > Date.now() + 60e3) return tokenCorreios.token;
  const usuario = await segredo("correios_usuario"), codigo = await segredo("correios_codigo_acesso"), cartao = await segredo("correios_cartao_postagem");
  if (!usuario || !codigo || !cartao) throw new Error("Envio pelos Correios ainda não configurado.");
  const r = await fetch("https://api.correios.com.br/token/v1/autentica/cartaopostagem", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Basic " + btoa(usuario + ":" + codigo) }, body: JSON.stringify({ numero: cartao }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.token) throw new Error("Correios recusou o acesso.");
  tokenCorreios = { token: j.token, exp: j.expiraEm ? new Date(j.expiraEm).getTime() : Date.now() + 3600e3 };
  return j.token;
}
async function correiosGet(path: string) {
  const t = await correiosToken();
  const r = await fetch("https://api.correios.com.br" + path, { headers: { Authorization: "Bearer " + t, Accept: "application/json" } });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error("Correios: " + JSON.stringify(j.msgs || j).slice(0, 160)); return j;
}
async function cotarFrete(pc: any, cepOrigem: string, cepDestino: string, valorDeclarado: number) {
  const pk = pc.pacote || {}; const out: any[] = [];
  for (const s of (pc.correios && pc.correios.servicos) || []) {
    const q = `cepOrigem=${so(cepOrigem)}&cepDestino=${so(cepDestino)}`;
    const preco = await correiosGet(`/preco/v1/nacional/${s.codigo}?${q}&psObjeto=${pk.pesoG || 300}&tpObjeto=2&comprimento=${pk.comprimento || 16}&largura=${pk.largura || 11}&altura=${pk.altura || 5}${pc.valorDeclarado ? `&servicosAdicionais=019&vlDeclarado=${r2(valorDeclarado)}` : ""}`);
    const prazo = await correiosGet(`/prazo/v1/nacional/${s.codigo}?${q}`).catch(() => ({}));
    let valor = num(preco.pcFinal);
    if (pc.freteGratisAcima && valorDeclarado >= num(pc.freteGratisAcima)) valor = 0;
    out.push({ servico: s.nome, codigo: s.codigo, valor: r2(valor), prazoDias: num(prazo.prazoEntrega) || null });
  }
  return out;
}
async function cepDaLoja(lojaId: string) { const cfg = await gestaoConfig(); const l = (cfg.lojas || []).find((x: any) => x.id === lojaId) || {}; return so(l.cep); }

// ---------- Yapay (mesmo comportamento da promo-api) ----------
async function tokenWebhookYapay(): Promise<string> { let t = await segredo("yapay_webhook_token"); if (!t) { t = crypto.randomUUID().replace(/-/g, ""); await admin.from("site_segredos").upsert({ chave: "yapay_webhook_token", valor: t, updated_at: new Date().toISOString() }); } return t; }
const yapayBase = (pc: any) => pc.yapayAmbiente === "sandbox" ? "https://api.intermediador.sandbox.yapay.com.br" : "https://api.intermediador.yapay.com.br";
async function yapayToken(lojaId: string): Promise<string> { const t = await segredo("yapay_token_" + lojaId); if (!t) throw new Error("Pagamento desta loja ainda não configurado."); return t; }
function yapayErro(j: any): string {
  const er = (j && j.error_response) || {}; const l = [...(er.validation_errors || []), ...(er.general_errors || [])];
  return l.map((e: any) => e.message_complete || e.message).filter(Boolean).join("; ") || "recusado";
}
const yapayTx = (j: any) => (j && j.data_response && (j.data_response.transaction || j.data_response)) || (j && j.transaction) || j || {};
async function yapayConsultar(pc: any, lojaId: string, tokenTransacao: string) {
  const q = "token_account=" + encodeURIComponent(await yapayToken(lojaId)) + "&token_transaction=" + encodeURIComponent(tokenTransacao);
  const r = await fetch(yapayBase(pc) + "/api/v3/transactions/get_by_token?" + q, { headers: { Accept: "application/json" } });
  const j = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, j };
}
async function yapayCobrar(pc: any, p: any, metodo: string, parcelas: number, cartao: any, fingerprint: string) {
  const cli = p.cliente || {}; const env = p.envio || {}; const e = env.endereco || {}; const tok = await tokenWebhookYapay();
  const corpo: any = { token_account: await yapayToken(p.loja_id), finger_print: fingerprint || undefined,
    customer: { name: cli.nome, email: cli.email, cpf: cli.cpf, contacts: [{ type_contact: "M", number_contact: cli.telefone }],
      addresses: e.cep ? [{ type_address: "D", postal_code: so(e.cep), street: e.logradouro, number: e.numero, completion: e.complemento || "", neighborhood: e.bairro, city: e.cidade, state: e.uf }] : undefined },
    transaction: { order_number: "online_" + p.numero + "_" + Date.now().toString(36), customer_ip: ipReq || undefined, shipping_price: String(r2(num(p.frete))), shipping_type: env.servico || (env.tipo === "retirada" ? "Retirada" : "Frete"), max_split_transaction: String(num(pc.parcelasMax) || 1),
      url_notification: (Deno.env.get("SUPABASE_URL") || "") + "/functions/v1/online-checkout?yapay=" + tok },
    transaction_product: (p.itens || []).map((it: any) => ({ description: String(it.nome || "Peça").slice(0, 120), quantity: String(qtdDe(it)), price_unit: String(metodo === "cartao" ? cartaoDe(it.preco) : r2(num(it.preco))) })),
    payment: metodo === "pix" ? { payment_method_id: "27" } : { payment_method_id: String(cartao.metodoId || "3"), split: String(parcelas), card_name: cartao.nome, card_number: so(cartao.numero), card_expdate_month: cartao.mes, card_expdate_year: cartao.ano, card_cvv: cartao.cvv } };
  const r = await fetch(yapayBase(pc) + "/api/v3/transactions/payment", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { erro: yapayErro(j) };
  const t = yapayTx(j); return { t, pay: t.payment || {} };
}
const YAPAY_APROVADA = 6; const YAPAY_NEGADA = [7, 88, 89]; const YAPAY_CONTESTADA = 24;
const YAPAY_CANCELA_API = false;   // igual à promo-api: cancelar/estornar é no painel da adquirente
const nomeStatusYapay = (s: number) => ({ 4: "Aguardando pagamento", 5: "Em processamento", 6: "Aprovada", 7: "Cancelada", 24: "Contestada", 87: "Em monitoramento", 88: "Reprovada", 89: "Em recuperação" } as Record<number, string>)[s] || ("código " + s);
const METODO_CARTAO: Record<string, string> = { visa: "3", mastercard: "4", american_express: "5", elo: "16", discover: "15", jcb: "19", aura: "18", hipercard: "20", hiper: "25" };
async function consultarGateway(pc: any, p: any) {
  const pg = p.pagamento || {};
  try {
    if (pg.gateway === "yapay" && pg.yapayToken) {
      const rr = await yapayConsultar(pc, p.loja_id, pg.yapayToken); if (!rr.ok) return { ok: false, aprovado: false, negado: false, contestado: false, texto: "Yapay não respondeu (" + rr.status + ")" };
      const t = yapayTx(rr.j); const sid = num(t.status_id);
      return { ok: true, aprovado: sid === YAPAY_APROVADA, negado: YAPAY_NEGADA.includes(sid), contestado: sid === YAPAY_CONTESTADA, texto: "Yapay: " + nomeStatusYapay(sid), sid };
    }
    return { ok: false, aprovado: false, negado: false, contestado: false, texto: "sem cobrança na adquirente" };
  } catch (e) { return { ok: false, aprovado: false, negado: false, contestado: false, texto: "falha ao consultar: " + String((e as any)?.message || e).slice(0, 80) }; }
}
async function yapayCancelarTx(pc: any, lojaId: string, txId: any): Promise<{ ok: boolean; erro?: string }> {
  if (!YAPAY_CANCELA_API) return { ok: false, erro: "cancelamento automático indisponível — cancelar/estornar no painel da adquirente" };
  try {
    const tk = await yapayToken(lojaId);
    const r = await fetch(yapayBase(pc) + "/api/v3/transactions/cancel", { method: "PATCH", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ access_token: tk, token_account: tk, transaction_id: Number(txId) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || (j.error_response && Object.keys(j.error_response).length)) return { ok: false, erro: yapayErro(j) };
    return { ok: true };
  } catch (e) { return { ok: false, erro: String((e as any)?.message || e).slice(0, 120) }; }
}
// cancela a cobrança ATUAL só se AINDA NÃO foi paga (se já aprovou, devolve aprovado:true)
async function cancelarCobrancaPendente(pc: any, p: any): Promise<{ ok: boolean; aprovado?: boolean; erro?: string }> {
  const pg = p.pagamento || {};
  if (pg.gateway === "yapay" && pg.yapayId) {
    if (pg.yapayToken) {
      const rr = await yapayConsultar(pc, p.loja_id, pg.yapayToken); const sid = num(yapayTx(rr.j).status_id);
      if (rr.ok && sid === YAPAY_APROVADA) return { ok: false, aprovado: true };
      if (rr.ok && (sid === 7 || YAPAY_NEGADA.includes(sid))) return { ok: true };
    }
    return await yapayCancelarTx(pc, p.loja_id, pg.yapayId);
  }
  return { ok: true };
}

// ---------- peças da sacola: preço, loja e estoque (sempre do servidor) ----------
const CAMPOS = ["site", "nome", "estoquePorLoja", "varLoja", "fotos", "precoVenda", "vendavel", "promocao", "appDisp"];
async function montarLinhas(itens: any[], pc: any, habil: string[], daFila = false) {
  const erros: string[] = []; const linhas: any[] = []; const problemas: { id: string; erro: string }[] = [];
  const falha = (id: string, msg: string) => { erros.push(msg); problemas.push({ id, erro: msg }); };
  if (!Array.isArray(itens) || !itens.length) return { linhas, erros: ["A sacola está vazia."] };
  if (itens.length > MAX_LINHAS) return { linhas, erros: ["A sacola aceita até " + MAX_LINHAS + " peças diferentes."] };
  const ids = [...new Set(itens.map((i: any) => txt(i.id, 80)))];
  const { data: prods } = await admin.from("produtos_estoque").select("id," + CAMPOS.map((c) => `${c}:payload->${c}`).join(",")).in("id", ids);
  const { data: appf } = await admin.from("app_produtos").select("produto_id,fotos").in("produto_id", ids);   // 16/12: a sacola mostra a mesma foto da vitrine do app (R-319)
  const fotoApp = (id: string) => { const a: any = (appf || []).find((x: any) => x.produto_id === id); return a ? [...(a.fotos || [])].sort((x: any, y: any) => Number(!!y.capa) - Number(!!x.capa)).map((f: any) => f && f.url).filter((u: any) => typeof u === "string" && u.startsWith("https://"))[0] || null : null; };
  const { data: res } = await admin.from("estoque_reservas").select("produto_id,loja_id,quantidade").eq("status", "ativa").in("produto_id", ids);
  const { data: camps } = await admin.from("campanhas").select("*").eq("ativa", true);
  const vivas = (camps || []).filter((c: any) => !c.fim || new Date(c.fim).getTime() + num(c.tolerancia_min) * 60e3 > Date.now());
  const { data: cits } = vivas.length ? await admin.from("campanha_itens").select("*").in("campanha_id", vivas.map((c: any) => c.id)).in("produto_id", ids) : { data: [] };
  const usados: Record<string, number> = {};   // peças já alocadas nesta sacola por produto+loja
  // R-271 live: quem já está na fila, e quantas pessoas estão pagando cada peça agora
  const { data: filaRows } = vivas.length ? await admin.from("fila_compra").select("item_id").in("status", ["aguardando", "processando"]) : { data: [] };
  const emFila = new Set((filaRows || []).map((x: any) => x.item_id));
  const { data: pagando } = vivas.length ? await admin.from("site_pedidos").select("campanha_id,itens").eq("origem", "online").in("status", ["reservado", "aguardando_pagamento"]).in("campanha_id", vivas.map((c: any) => c.id)) : { data: [] };
  const pendDe = (itemId: string) => (pagando || []).filter((pp: any) => (pp.itens || []).some((x: any) => x.campanhaItemId === itemId)).length;
  const campDe = (x: any) => vivas.find((c: any) => c.id === x.campanha_id);
  for (const i of itens) {
    const id = txt(i.id, 80); const q = Math.floor(num(i.qtd));
    if (q < 1 || q > MAX_QTD) { falha(id, "Quantidade inválida (de 1 a " + MAX_QTD + ")."); continue; }
    const r: any = (prods || []).find((x: any) => x.id === id); const s = (r && r.site) || {};
    const ciLive = (cits || []).find((x: any) => x.produto_id === id && x.liberado !== false && (campDe(x) || {}).tipo === "live");
    if (r && r.appDisp && (r.appDisp.noAr || r.appDisp.arquivado)) { falha(id, "Uma das peças não está mais à venda."); continue; }   // R-328
    const apk = appValidoCk(r);   // R-330
    if (!r || r.vendavel === false || !(s.publicado === true || ciLive || apk)) { falha(id, "Uma das peças não está mais à venda."); continue; }
    const nome = String((apk && apk.nome) || s.nome || r.nome || "Peça"); const est = r.estoquePorLoja || {};
    let base = apk ? num(apk.valor) : num(s.preco ?? r.precoVenda); let cheio = apk ? (apk.modo === "promocao" && num(r.precoVenda) > base ? num(r.precoVenda) : 0) : (num(s.precoDe) > base ? num(s.precoDe) : 0);
    const pr = r.promocao, t = Date.now();
    if (!apk && pr && !pr.encerrada && !(Date.parse(pr.inicio) > t) && !(Date.parse(pr.fim) <= t) && base > 0) {
      const pp = pr.modo === "valor" && num(pr.valorVenda) > 0 ? Math.round(num(pr.valorVenda)) : Math.round(base * (1 - Math.min(100, Math.max(0, num(pr.desconto))) / 100));
      if (pp > 0 && pp < base) { cheio = base; base = pp; }
    }
    const foto = fotoApp(id) || ((s.fotos && s.fotos.length ? s.fotos : r.fotos) || []).map((f: any) => (typeof f === "string" ? f : (f && f.tipo !== "video" && !f.ocultarSite ? (f.siteUrl || f.driveUrl || f.url) : ""))).filter(Boolean)[0] || null;
    const ci = (cits || []).find((x: any) => x.produto_id === id && x.liberado !== false && num(x.quantidade) - num(x.vendidos) > 0 && !(!daFila && emFila.has(x.id) && (campDe(x) || {}).fila));
    // live: peça esgotada só porque tem gente pagando (ou já há fila) → a cliente entra na fila, parada no Finalizar
    const ciFila = ci || daFila ? null : (cits || []).find((x: any) => { const c = campDe(x); return x.produto_id === id && x.liberado !== false && c && c.tipo === "live" && c.fila && (emFila.has(x.id) || pendDe(x.id) > 0); });
    let linha: any = null;
    if (ciFila) {
      if (q !== 1) { falha(id, "Na fila da live é 1 peça por vez."); continue; }
      if (!habil.includes(ciFila.loja_id)) { falha(id, "\"" + nome + "\" ainda não pode ser comprada pela loja on line."); continue; }
      linha = { produtoId: id, nome, foto, preco: num(ciFila.preco_venda), precoCheio: num(ciFila.preco_cheio) || cheio || 0, quantidade: 1, lojaId: ciFila.loja_id, entrega: "estoque", campanhaItemId: ciFila.id, fila: true };
    } else if (ci) {
      const restam = num(ci.quantidade) - num(ci.vendidos);
      if (q > restam) { falha(id, "Restam só " + restam + " peça(s) na campanha de \"" + nome + "\"."); continue; }
      if (!habil.includes(ci.loja_id)) { falha(id, "\"" + nome + "\" ainda não pode ser comprada pela loja on line."); continue; }
      linha = { produtoId: id, nome, foto, preco: num(ci.preco_venda), precoCheio: num(ci.preco_cheio) || cheio || 0, quantidade: q, lojaId: ci.loja_id, entrega: "estoque", campanhaItemId: ci.id };
    } else if (!apk && s.entrega === "producao") {
      const loja = habil.includes(LOJA_EC) ? LOJA_EC : habil[0];
      if (!loja) { falha(id, "\"" + nome + "\" ainda não pode ser comprada pela loja on line."); continue; }
      linha = { produtoId: id, nome, foto, preco: base, precoCheio: cheio, quantidade: q, lojaId: loja, entrega: "producao", prazoMinDias: Math.max(10, Math.floor(num(s.prazoMinDias) || 10)) };
    } else {
      let loja = "";
      for (const l of (apk ? habil.filter((x: string) => x === LOJA_EC) : habil)) {   // R-330: peça do app só sai do Ecommerce
        const reservado = (res || []).filter((x: any) => x.produto_id === id && x.loja_id === l).reduce((a: number, x: any) => a + num(x.quantidade), 0);
        const livre = Math.floor(num(est[l])) - reservado - (usados[id + "|" + l] || 0);
        if (livre >= q) { loja = l; break; }
      }
      if (!loja) { falha(id, "\"" + nome + "\" esgotou."); continue; }
      // R-324: produto com variações na loja → a escolha é obrigatória e precisa ter saldo
      const vs: any[] = Array.isArray((r.varLoja || {})[loja]) ? r.varLoja[loja].filter((v: any) => v && v.nome) : [];
      let variacao = "";
      if (vs.length) {
        variacao = txt(i.variacao, 80);
        const v = vs.find((x: any) => x.nome === variacao);
        if (!variacao || !v) { falha(id, "Escolha a variação de \"" + nome + "\"."); continue; }
        const jaVar = usados[id + "|" + loja + "|" + variacao] || 0;
        if (Math.floor(num(v.qtd)) - jaVar < q) { falha(id, "\"" + nome + "\" (" + variacao + ") esgotou."); continue; }
        usados[id + "|" + loja + "|" + variacao] = jaVar + q;
      }
      usados[id + "|" + loja] = (usados[id + "|" + loja] || 0) + q;
      linha = { produtoId: id, nome, foto, preco: base, precoCheio: cheio, quantidade: q, lojaId: loja, entrega: "estoque", ...(variacao ? { variacao } : {}) };
    }
    if (!(linha.preco > 0)) { falha(id, "\"" + nome + "\" está sem preço."); continue; }
    linhas.push(linha);
  }
  return { linhas, erros, problemas };
}
// R-378: Orçamento On Line — peça do ESTOQUE escolhida pela loja para o modelo que a cliente aprovou; vale o PREÇO COMBINADO no orçamento (não o da vitrine).
async function linhasOrcamento(itens: any[], habil: string[]) {
  const erros: string[] = []; const linhas: any[] = [];
  if (!Array.isArray(itens) || !itens.length || itens.length > MAX_LINHAS) return { linhas, erros: ["Pagamento do orçamento sem peças. Fale com a loja."] };
  const ids = [...new Set(itens.map((i: any) => txt(i.produtoId, 80)))];
  const { data: prods } = await admin.from("produtos_estoque").select("id,nome:payload->nome,estoquePorLoja:payload->estoquePorLoja,varLoja:payload->varLoja,precoVenda:payload->precoVenda,vendavel:payload->vendavel").in("id", ids);
  const { data: res } = await admin.from("estoque_reservas").select("produto_id,loja_id,quantidade").eq("status", "ativa").in("produto_id", ids);
  const usados: Record<string, number> = {};
  for (const i of itens) {
    const id = txt(i.produtoId, 80); const loja = txt(i.lojaId, 40); const valor = r2(num(i.valor));
    const r: any = (prods || []).find((x: any) => x.id === id); const nome = String((r && r.nome) || "Peça");
    if (!r || r.vendavel === false) { erros.push("Uma das peças não está mais disponível. Fale com a loja."); continue; }
    if (!habil.includes(loja)) { erros.push("O pagamento on line desta loja ainda não está configurado. Fale com a loja."); continue; }
    if (!(valor > 0)) { erros.push("\"" + nome + "\" está sem valor. Fale com a loja."); continue; }
    const reservado = (res || []).filter((x: any) => x.produto_id === id && x.loja_id === loja).reduce((a: number, x: any) => a + num(x.quantidade), 0);
    if (Math.floor(num((r.estoquePorLoja || {})[loja])) - reservado - (usados[id + "|" + loja] || 0) < 1) { erros.push("\"" + nome + "\" não tem mais saldo na loja. Fale com a loja."); continue; }
    const vs: any[] = Array.isArray((r.varLoja || {})[loja]) ? r.varLoja[loja].filter((v: any) => v && v.nome) : [];
    let variacao = "";
    if (vs.length) {
      variacao = txt(i.variacao, 80); const v = vs.find((x: any) => x.nome === variacao);
      const jaVar = usados[id + "|" + loja + "|" + variacao] || 0;
      if (!v || Math.floor(num(v.qtd)) - jaVar < 1) { erros.push("\"" + nome + "\"" + (variacao ? " (" + variacao + ")" : "") + " não tem mais saldo na loja. Fale com a loja."); continue; }
      usados[id + "|" + loja + "|" + variacao] = jaVar + 1;
    }
    usados[id + "|" + loja] = (usados[id + "|" + loja] || 0) + 1;
    linhas.push({ produtoId: id, nome, foto: null, preco: valor, precoCheio: num(r.precoVenda) > valor ? num(r.precoVenda) : 0, quantidade: 1, lojaId: loja, entrega: "estoque", ...(variacao ? { variacao } : {}) });
  }
  return { linhas, erros };
}
// R-378: busca de peça do estoque para o orçamento (só lojas que cobram on line; saldo livre = estoque − reservas)
async function opOrcBuscar(b: any) {
  const q = String(b.q || "").replace(/[,()*%"\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60); if (q.length < 2) return { ok: true, produtos: [] };
  const pc = await promoConfig(); const habil = await lojasHabilitadas(pc); const cfg = await gestaoConfig();
  const sel = "id,nome:payload->>nome,codigo:payload->>codigoInterno,estoquePorLoja:payload->estoquePorLoja,varLoja:payload->varLoja,precoVenda:payload->precoVenda,vendavel:payload->vendavel,inativo:payload->inativo";
  const { data: prods } = await admin.from("produtos_estoque").select(sel).or(`id.eq."${q}",payload->>codigoInterno.ilike."*${q}*",payload->>nome.ilike."*${q}*"`).limit(30);
  const ids = (prods || []).map((x: any) => x.id);
  const { data: res } = ids.length ? await admin.from("estoque_reservas").select("produto_id,loja_id,quantidade").eq("status", "ativa").in("produto_id", ids) : { data: [] };
  const out = (prods || []).filter((r: any) => r.vendavel !== false && !r.inativo).map((r: any) => ({ id: r.id, nome: r.nome || "", codigo: r.codigo || "", precoEtiqueta: num(r.precoVenda),
    lojas: habil.map((l) => { const reservado = (res || []).filter((x: any) => x.produto_id === r.id && x.loja_id === l).reduce((a: number, x: any) => a + num(x.quantidade), 0);
      const vs: any[] = Array.isArray((r.varLoja || {})[l]) ? r.varLoja[l].filter((v: any) => v && v.nome && Math.floor(num(v.qtd)) > 0).map((v: any) => ({ nome: v.nome, qtd: Math.floor(num(v.qtd)) })) : [];
      return { lojaId: l, lojaNome: lojaNome(cfg, l), livre: Math.floor(num((r.estoquePorLoja || {})[l])) - reservado, variacoes: vs }; }).filter((x: any) => x.livre > 0) }));
  return { ok: true, produtos: out.slice(0, 20), lojasPagamento: habil.map((l) => ({ lojaId: l, lojaNome: lojaNome(cfg, l) })) };
}
// R-378: a loja desfaz um pagamento de orçamento ainda não pago (cancela o Pix/cartão pendente na adquirente e solta a peça)
async function opOrcCancelar(b: any) {
  const tokens: string[] = (Array.isArray(b.tokens) ? b.tokens : []).map((t: any) => txt(t, 64)).filter(Boolean).slice(0, 10); const pc = await promoConfig(); const out: any[] = [];
  for (const tk of tokens) {
    const p = await pedidoPorToken(tk); if (!p || !(p.envio || {}).orcamento) { out.push({ token: tk, erro: "Pedido não encontrado." }); continue; }
    if (PAGOS.includes(p.status)) { out.push({ token: tk, pago: true }); continue; }
    if (!["reservado", "aguardando_pagamento"].includes(p.status)) { out.push({ token: tk, ok: true }); continue; }
    if ((p.pagamento || {}).yapayId) {
      let c: any = { ok: false }; try { c = await cancelarCobrancaPendente(pc, p); } catch (_e) { /* abaixo */ }
      if (c.aprovado) { await confirmarPago(p.id, "pagamento achado ao cancelar o orçamento"); out.push({ token: tk, pago: true }); continue; }
      if (!c.ok) { out.push({ token: tk, erro: "Não consegui confirmar na adquirente que a cobrança foi cancelada. Tente de novo em instantes." }); continue; }
    }
    await admin.rpc("online_liberar", { p_pedido: p.id, p_status: "cancelado" }); out.push({ token: tk, ok: true });
  }
  return { ok: out.every((x) => x.ok || x.pago), pago: out.some((x) => x.pago), resultados: out, erro: (out.find((x) => x.erro) || {}).erro || null };
}
// um pedido por loja; peça de produção vai em pedido à parte (2 fretes) a não ser que a cliente peça para juntar
function agrupar(linhas: any[], misto: string) {
  const m = new Map<string, any>();
  for (const l of linhas) {
    const chave = l.lojaId + (misto !== "juntar" && l.entrega === "producao" ? "|p" : "");
    if (!m.has(chave)) m.set(chave, { chave, lojaId: l.lojaId, linhas: [] });
    m.get(chave).linhas.push(l);
  }
  return [...m.values()].map((g) => ({ ...g, subtotal: r2(g.linhas.reduce((a: number, l: any) => a + l.preco * l.quantidade, 0)), producao: g.linhas.some((l: any) => l.entrega === "producao"),
    retiradaOk: g.lojaId !== LOJA_EC && g.lojaId !== LOJA_RJ && g.linhas.every((l: any) => l.entrega === "estoque") }));
}
function cpfOk(c: string) {
  c = so(c); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  for (const n of [9, 10]) { let s = 0; for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i); const d = ((s * 10) % 11) % 10; if (d !== Number(c[n])) return false; }
  return true;
}

// ---------- ops públicas ----------
async function opSacola(b: any) {
  const pc = await promoConfig(); const habil = await lojasHabilitadas(pc); const cfg = await gestaoConfig();
  const { linhas, erros, problemas } = await montarLinhas(b.itens, pc, habil);
  const grupos = agrupar(linhas, String(b.misto || "separar")).map((g) => ({ chave: g.chave, lojaId: g.lojaId, lojaNome: lojaNome(cfg, g.lojaId), subtotal: g.subtotal, subtotalCartao: r2(g.linhas.reduce((a: number, l: any) => a + cartaoDe(l.preco) * l.quantidade, 0)), producao: g.producao, retiradaOk: g.retiradaOk, linhas: g.linhas.map((l: any) => ({ produtoId: l.produtoId, nome: l.nome, foto: l.foto, preco: l.preco, precoCheio: l.precoCheio, quantidade: l.quantidade, entrega: l.entrega, prazoMinDias: l.prazoMinDias || null, fila: !!l.fila, variacao: l.variacao || "" })) }));
  const subtotal = r2(grupos.reduce((a, g) => a + g.subtotal, 0));
  const filaMsg = erroFila(linhas); if (filaMsg) { erros.push(filaMsg); problemas.push({ id: (linhas.find((l: any) => l.fila) || {}).produtoId || "", erro: filaMsg }); }
  return { ok: erros.length === 0, fila: linhas.some((l: any) => l.fila), erros, problemas, grupos, subtotal, parcelasMax: Math.max(1, Math.min(12, Math.floor(num(pc.parcelasMax)) || 12)), misto: grupos.some((g) => g.producao) && grupos.some((g) => !g.producao && g.lojaId === (grupos.find((x) => x.producao) || {} as any).lojaId) };
}
async function opFrete(b: any, orc = false) {
  const cep = so(b.cep); if (cep.length !== 8) return { error: "CEP inválido." };
  const pc = await promoConfig(); const habil = await lojasHabilitadas(pc); const cfg = await gestaoConfig();
  const { linhas, erros } = orc ? await linhasOrcamento(b.itens, habil) : await montarLinhas(b.itens, pc, habil);   // R-378 if (erros.length) return { error: erros[0], erros };
  const out: any[] = [];
  for (const g of agrupar(linhas, String(b.misto || "separar"))) {
    const origem = await cepDaLoja(g.lojaId); if (!origem) return { error: "Loja sem CEP cadastrado." };
    try { out.push({ chave: g.chave, lojaId: g.lojaId, lojaNome: lojaNome(cfg, g.lojaId), servicos: await cotarFrete(pc, origem, cep, g.subtotal) }); }
    catch (e) { return { error: "Não foi possível calcular o frete agora: " + String((e as any)?.message || e).slice(0, 120) }; }
  }
  return { ok: true, grupos: out };
}
// peça da fila da live é comprada sozinha e só no Pix
function erroFila(linhas: any[]): string { return linhas.some((l: any) => l.fila) && linhas.length > 1 ? "A peça da fila da live precisa ser comprada sozinha. Tire as outras peças da sacola." : ""; }
// R-274: quem indicou a compra. Só vale "cliente" ou "cartao:<apelido>" de vendedora/gerente ATIVA (mesma regra do cartão); qualquer outra coisa vira vazio — nunca erro, nunca bloqueia a compra.
async function indicacaoValida(bruta: any, cfg: any): Promise<string> {
  const v = String(bruta || "").trim().toLowerCase().slice(0, 60);
  if (v === "cliente") return "cliente";
  const m = /^cartao:([a-z0-9-]{1,40})$/.exec(v); if (!m) return "";
  try {
    const slugDe = (t: string) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    const users: any[] = Array.isArray(cfg.users) ? cfg.users : []; const funcs: any[] = Array.isArray(cfg.funcionarios) ? cfg.funcionarios : []; const lojas: any[] = Array.isArray(cfg.lojas) ? cfg.lojas : [];
    const fora = ["inativo", "desligado", "bloqueado"]; const lista: any[] = [];
    for (const u of users) {
      if (!u || !["vendedora", "gerente"].includes(String(u.nivel)) || fora.includes(String(u.status)) || u.bloqueado) continue;
      const f = funcs.find((x) => x && x.id === u.funcionarioId); if (f && (fora.includes(String(f.status)) || f.dataDesligamento)) continue;
      const nome = (f && f.apelido) || (f && f.nome ? String(f.nome).split(" ")[0] : "") || ""; if (!nome) continue;
      const abrev = (Array.isArray(u.lojas) ? u.lojas : []).map((id: string) => (lojas.find((l) => l && l.id === id) || {}).abreviacao).filter(Boolean)[0] || "";
      lista.push({ base: slugDe(nome), abrev: slugDe(abrev) });
    }
    const cont: Record<string, number> = {}; for (const p of lista) cont[p.base] = (cont[p.base] || 0) + 1;
    const RES = ["gestao", "loja", "live", "conta", "cliente", "links", "promo", "promocao", "provador"];
    return lista.some((p) => ((cont[p.base] > 1 || RES.includes(p.base)) && p.abrev ? `${p.base}-${p.abrev}` : p.base) === m[1]) ? "cartao:" + m[1] : "";
  } catch (_e) { return ""; }
}
// R-379: COMPRA REPETIDA — outro pedido do mesmo CPF com a mesma peça (Loja On Line ou Promoção) nas últimas 24 h.
const prodIdsRep = (itens: any[]) => [...new Set((itens || []).map((i: any) => String((i && i.produtoId) || "")).filter(Boolean))];
const contatoRep = (a: any, b: any) => { const ea = String((a && a.email) || "").toLowerCase().trim(), eb = String((b && b.email) || "").toLowerCase().trim(); const ta = so(a && a.telefone).slice(-9), tb = so(b && b.telefone).slice(-9); return (!!ea && ea === eb) || (ta.length === 9 && ta === tb); };
// R-430: teto de pedidos novos por aparelho (IP) em 1 hora — reserva falsa em série segurava o estoque. Se o contador falhar, nunca barra a venda.
async function muitosDoAparelho(nome: string, max: number): Promise<boolean> { if (!ipReq) return false; try { const { data } = await admin.rpc("rl_gerencial_falha", { p_chave: nome + ":" + ipReq, p_janela_seg: 3600 }); return Number(data) > max; } catch (_e) { return false; } }
async function comprasRepetidas(cli: any, produtos: string[], semId: any = null) {
  const out = { pagos: [] as any[], abertos: [] as any[] }; const cpf = so(cli && cli.cpf);
  if (cpf.length !== 11 || !produtos.length) return out;
  const { data } = await admin.from("site_pedidos").select("id,numero,token,grupo,origem,status,cliente,itens,pagamento,envio,created_at").eq("cliente->>cpf", cpf).in("origem", ["promo", "online"]).gte("created_at", new Date(Date.now() - 24 * 3600e3).toISOString()).not("status", "in", "(expirado,cancelado)").order("created_at", { ascending: false }).limit(20);
  for (const p of data || []) {
    if (semId && String(p.id) === String(semId)) continue;
    if ((p.envio || {}).orcamento) continue;   // pedido do Orçamento On Line tem fluxo próprio (R-378)
    if (!prodIdsRep(p.itens).some((x) => produtos.includes(x))) continue;
    const pg = p.pagamento || {}; const meu = contatoRep(cli, p.cliente);   // o link do outro pedido só volta se o e-mail ou o celular também batem
    const base = { id: p.id, numero: p.numero, origem: p.origem, grupo: p.grupo, token: meu ? p.token : null, meu };
    if (PAGOS.includes(p.status)) out.pagos.push({ ...base, pagoEm: pg.pagoEm || p.created_at });
    else if (["reservado", "aguardando_pagamento"].includes(p.status)) {
      const analise = pg.metodo === "cartao" && !pg.cartaoRecusado && pg.yapayId;
      if (!(pg.expiraEm && new Date(pg.expiraEm).getTime() < Date.now() && !analise)) out.abertos.push({ ...base, expiraEm: pg.expiraEm || null });
    }
  }
  return out;
}
// R-379: "fazer um pedido novo" — o pedido em aberto da Loja On Line é fechado ANTES (nunca duas cobranças vivas). Se já tinha sido pago, confirma.
async function encerrarAbertoOnline(pc: any, id: any): Promise<{ ok: boolean; pago?: boolean; erro?: string }> {
  const { data: p } = await admin.from("site_pedidos").select("*").eq("id", id).eq("origem", "online").maybeSingle();
  if (!p || !["reservado", "aguardando_pagamento"].includes(p.status)) return { ok: true, pago: !!p && PAGOS.includes(p.status) };
  if ((p.pagamento || {}).yapayId) {
    let c: any = { ok: false }; try { c = await cancelarCobrancaPendente(pc, p); } catch (_e) { /* abaixo */ }
    if (c.aprovado) { await confirmarPago(p.id, "pagamento achado ao abrir pedido novo"); return { ok: false, pago: true }; }
    if (!c.ok) return { ok: false, erro: "O pagamento do pedido #" + p.numero + " ainda está sendo confirmado pelo banco. Espere a resposta antes de fazer outro pedido." };
  }
  await admin.rpc("online_liberar", { p_pedido: p.id, p_status: "cancelado" });
  const { data: d } = await admin.from("site_pedidos").select("historico").eq("id", p.id).maybeSingle();
  await admin.from("site_pedidos").update({ historico: [...((d && d.historico) || []), { em: new Date().toISOString(), por: "SISTEMA", acao: "Cancelado: a cliente preferiu fazer um pedido novo (R-379)" }] }).eq("id", p.id);
  return { ok: true };
}
async function opReservar(b: any, daFila = false, orc: any = null) {   // R-378: orc = { id, codigo, por } quando vem do Orçamento On Line
  const pc = await promoConfig(); const habil = await lojasHabilitadas(pc); const cfg = await gestaoConfig();
  const metodo = b.metodo === "cartao" ? "cartao" : "pix"; const misto = String(b.misto || "separar");
  const { linhas, erros } = orc ? await linhasOrcamento(b.itens, habil) : await montarLinhas(b.itens, pc, habil, daFila); if (erros.length) return { error: erros[0], erros };
  const filaMsg = erroFila(linhas); if (filaMsg) return { error: filaMsg };
  const naFila = !daFila && linhas.some((l: any) => l.fila);
  if (naFila && metodo !== "pix") return { error: "Na fila da live o pagamento é só por Pix." };
  const c = b.cliente || {}; const cli = { nome: txt(c.nome, 80), cpf: so(c.cpf), email: txt(c.email, 120).toLowerCase(), telefone: so(c.telefone).replace(/^55(\d{11})$/, "$1") };
  if (cli.nome.split(/\s+/).length < 2) return { error: "Informe nome e sobrenome." };
  if (!cpfOk(cli.cpf)) return { error: "CPF inválido." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cli.email)) return { error: "E-mail inválido." };
  if (cli.telefone.length !== 11 || cli.telefone[2] !== "9") return { error: "Celular inválido: informe o DDD e o número com o 9 (11 números), ex.: (32) 99999-9999." };   // R-291
  // R-379: compra repetida — pago nas últimas 24 h pede confirmação; pedido em aberto continua nele (ou é fechado antes do novo)
  let repConf: any = null;
  if (!orc && !daFila) {
    const rep = await comprasRepetidas(cli, [...new Set(linhas.map((l: any) => String(l.produtoId || "")).filter(Boolean))]);
    // R-430: só o pedido de quem tem o MESMO e-mail ou celular aparece e pode ser fechado — CPF sozinho não revela nem cancela pedido de ninguém
    rep.pagos = rep.pagos.filter((x: any) => x.meu); rep.abertos = rep.abertos.filter((x: any) => x.meu);
    if (rep.pagos.length && !b.confirmarRepeticao) return { repetida: { tipo: "pago", numero: rep.pagos[0].numero, token: rep.pagos[0].token, pagoEm: rep.pagos[0].pagoEm, origem: rep.pagos[0].origem } };
    const abertos = rep.abertos.filter((x: any) => x.origem === "online");
    if (abertos.length && !b.novoPedido) return { repetida: { tipo: "aberto", numero: abertos[0].numero, token: abertos[0].token, expiraEm: abertos[0].expiraEm, origem: "online" } };
    for (const a of abertos) { const r = await encerrarAbertoOnline(pc, a.id); if (r.pago) return { repetida: { tipo: "pago", numero: a.numero, token: a.token, pagoEm: new Date().toISOString(), origem: "online" } }; if (!r.ok) return { error: r.erro || "Não foi possível fechar o pedido em aberto." }; }
    if (rep.pagos.length) repConf = { em: new Date().toISOString(), pedidos: rep.pagos.map((x: any) => x.numero) };
  }
  const e = b.endereco || {}; const end = { cep: so(e.cep), logradouro: txt(e.logradouro, 120), numero: txt(e.numero, 20), complemento: txt(e.complemento, 60), bairro: txt(e.bairro, 80), cidade: txt(e.cidade, 80), uf: txt(e.uf, 2).toUpperCase() };
  const grupos = agrupar(linhas, misto); const entregas = b.entregas || {}; const pedidos: any[] = [];
  for (const g of grupos) {
    const en = entregas[g.chave] || {}; let envio: any; let frete = 0;
    if (en.tipo === "retirada") {
      if (metodo !== "pix") return { error: "Retirada na loja é só com Pix. Para cartão a entrega é pelos Correios." };
      if (!g.retiradaOk) return { error: "A retirada na loja não está disponível para " + lojaNome(cfg, g.lojaId) + "." };
      envio = { tipo: "retirada", lojaId: g.lojaId, lojaNome: lojaNome(cfg, g.lojaId) };
    } else {
      if (end.cep.length !== 8 || !end.logradouro || !end.numero || !end.bairro || !end.cidade || end.uf.length !== 2) return { error: "Confira o endereço de entrega." };
      let servs: any[] = []; const origem = await cepDaLoja(g.lojaId); if (!origem) return { error: "Loja sem CEP cadastrado." };
      try { servs = await cotarFrete(pc, origem, end.cep, g.subtotal); } catch (er) { return { error: "Não foi possível calcular o frete agora." }; }
      const sv = servs.find((x) => String(x.codigo) === String(en.codigo)); if (!sv) return { error: "Escolha a forma de envio de " + lojaNome(cfg, g.lojaId) + "." };
      frete = sv.valor; envio = { tipo: "correios", servico: sv.servico, codigoServico: sv.codigo, prazoDias: sv.prazoDias, endereco: end };
    }
    if (g.producao) envio.producao = true;
    if (repConf) envio.repeticaoConfirmada = repConf;   // R-379: a cliente confirmou que quer comprar de novo
    if (orc) envio.orcamento = { id: txt(orc.id, 60), codigo: txt(orc.codigo, 20), por: txt(orc.por, 80) };   // R-378
    pedidos.push({ loja_id: g.lojaId, itens: g.linhas.map((l: any) => ({ produtoId: l.produtoId, nome: l.nome, preco: l.preco, precoCheio: l.precoCheio, quantidade: l.quantidade, entrega: l.entrega, campanhaItemId: l.campanhaItemId || null, prazoMinDias: l.prazoMinDias || null, variacao: l.variacao || "" })),
      subtotal: g.subtotal, frete, total: r2(g.subtotal + frete), envio });
  }
  if (naFila) return await entrarNaFila(linhas[0].campanhaItemId, { itens: b.itens, misto, cliente: cli, endereco: end, entregas, metodo: "pix", indicacao: String(b.indicacao || "").slice(0, 60) });
  // tempo para pagar: o menor entre as campanhas da sacola (live 5 min, promoção 15) e o padrão
  const reservaMin = Math.max(5, Math.floor(num(pc.reservaMin)) || 15);
  let minutos = orc ? 24 * 60 : reservaMin;   // R-378: orçamento reserva a peça por 24 h (o Pix vence junto)
  for (const l of linhas) if (l.campanhaItemId) { const { data: ci } = await admin.from("campanha_itens").select("campanha_id").eq("id", l.campanhaItemId).maybeSingle(); const { data: ca } = ci ? await admin.from("campanhas").select("reserva_min").eq("id", ci.campanha_id).maybeSingle() : { data: null }; if (ca && num(ca.reserva_min) > 0) minutos = Math.min(minutos, num(ca.reserva_min)); }
  await expirarVencidos();
  const grupo = crypto.randomUUID();
  if (!orc && !daFila && await muitosDoAparelho("reserva-online", 20)) return { error: "Muitos pedidos deste aparelho em pouco tempo. Aguarde alguns minutos e tente de novo." };
  const { data, error } = await admin.rpc("online_reservar", { p_grupo: grupo, p_cliente: { ...cli, endereco: end.cep ? end : null }, p_minutos: minutos, p_pedidos: pedidos });
  if (error) { const m = String(error.message || ""); const ix = m.indexOf("ERRO:"); return { error: ix >= 0 ? m.slice(ix + 5).split("\n")[0] : "Não foi possível reservar agora. Tente de novo." }; }
  // R-270: a compra cria/atualiza a conta da cliente (CPF) e liga os pedidos a ela — nunca atrapalha o pedido se a tabela ainda não existir
  try {
    const contaId = "ct_" + cli.cpf; const agoraIso = new Date().toISOString();
    // R-424: a compra CRIA a conta se não existir, mas nunca troca o e-mail/telefone de conta que já existe (CPF sozinho não é prova);
    // o pedido só entra na conta quando o e-mail da compra é o da conta (ou um e-mail já provado nela)
    const { data: ja } = await admin.from("clientes_contas").select("id,email,provas").eq("id", contaId).maybeSingle();
    const emailCompra = String(cli.email || "").trim().toLowerCase();
    let liga = false;
    if (!ja) { const { error: eIns } = await admin.from("clientes_contas").insert({ id: contaId, cpf: cli.cpf, nome: cli.nome, telefone: cli.telefone, email: cli.email }); liga = !eIns; }
    else { const provados = (Array.isArray((ja as any).provas) ? (ja as any).provas : []).filter((p: any) => p && p.tipo === "email").map((p: any) => String(p.v || "").toLowerCase()); liga = !!emailCompra && (String((ja as any).email || "").trim().toLowerCase() === emailCompra || provados.includes(emailCompra)); }
    if (liga) await admin.from("site_pedidos").update({ conta_id: contaId, updated_at: agoraIso }).in("id", (data.pedidos || []).map((x: any) => x.id));
  } catch (e) { console.error("conta da cliente", String((e as any)?.message || e).slice(0, 80)); }
  try { const ind = await indicacaoValida(b.indicacao, cfg); if (ind) await admin.from("site_pedidos").update({ origem_link: ind }).in("id", (data.pedidos || []).map((x: any) => x.id)); } catch (e) { console.error("indicação", String((e as any)?.message || e).slice(0, 80)); }   // R-274
  const out = (data.pedidos || []).map((x: any, i: number) => { const pd = pedidos[i]; return { token: x.token, numero: x.numero, lojaId: x.loja_id, lojaNome: lojaNome(cfg, x.loja_id), total: pd.total, totalCartao: totalCartaoPed({ itens: pd.itens, frete: pd.frete }), frete: pd.frete, retirada: pd.envio.tipo === "retirada", producao: !!pd.envio.producao }; });
  return { ok: true, grupo, expiraEm: data.expiraEm, pedidos: out, total: r2(out.reduce((a: number, x: any) => a + x.total, 0)), totalCartao: r2(out.reduce((a: number, x: any) => a + x.totalCartao, 0)) };
}
// ---------- R-271 live: fila de compra (parada no Finalizar; a vez chega sozinha; aviso SÓ na tela, nenhuma mensagem) ----------
const FIM_FILA = ["pago", "perdeu", "saiu"];
async function fecharFila(id: number, status: string, erro: string | null) { await admin.from("fila_compra").update({ status, erro, body: {}, updated_at: new Date().toISOString() }).eq("id", id); }
async function entrarNaFila(itemId: string, corpo: any) {
  const { data: ja } = await admin.from("fila_compra").select("id,body").eq("item_id", itemId).in("status", ["aguardando", "processando", "na_vez"]);
  if ((ja || []).some((x: any) => so(((x.body || {}).cliente || {}).cpf) === corpo.cliente.cpf)) return { error: "Você já está na fila desta peça." };
  const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const { error } = await admin.from("fila_compra").insert({ item_id: itemId, token, body: corpo });
  if (error) throw error;
  await avancarFila();
  return { ok: true, fila: true, filaToken: token, ...(await statusFila(token)) };
}
async function limparFila() {
  const { data: nv } = await admin.from("fila_compra").select("id,grupo").eq("status", "na_vez");
  for (const f of nv || []) {
    const { data: peds } = await admin.from("site_pedidos").select("status").eq("grupo", f.grupo).eq("origem", "online"); const st = (peds || []).map((x: any) => x.status);
    if (st.some((x: string) => PAGOS.includes(x))) await fecharFila(f.id, "pago", null);
    else if (st.length && st.every((x: string) => ["expirado", "cancelado"].includes(x))) await fecharFila(f.id, "perdeu", "O seu tempo para pagar acabou e a peça passou para a próxima pessoa.");
  }
  // live encerrada (campanha desligada): quem esperava sai da fila
  const { data: ag } = await admin.from("fila_compra").select("id,item_id").eq("status", "aguardando");
  const itens = [...new Set((ag || []).map((x: any) => x.item_id))]; if (!itens.length) return;
  const { data: cits } = await admin.from("campanha_itens").select("id,campanha_id").in("id", itens);
  const { data: camps } = await admin.from("campanhas").select("id,ativa").in("id", (cits || []).map((x: any) => x.campanha_id));
  const vivas = new Set((camps || []).filter((c: any) => c.ativa).map((c: any) => c.id));
  for (const f of ag || []) { const ci = (cits || []).find((x: any) => x.id === f.item_id); if (!ci || !vivas.has(ci.campanha_id)) await fecharFila(f.id, "saiu", "A live terminou."); }
}
async function avancarFila() {
  await limparFila();
  const { data: its } = await admin.from("fila_compra").select("item_id").eq("status", "aguardando"); const ids = [...new Set((its || []).map((x: any) => x.item_id))];
  for (const itemId of ids) {
    for (let k = 0; k < 20; k++) {
      const { data: fid } = await admin.rpc("live_pegar_proximo", { p_item: itemId }); if (!fid) break;
      const { data: row } = await admin.from("fila_compra").select("*").eq("id", fid).maybeSingle(); if (!row) break;
      let r: any; try { r = await opReservar(row.body || {}, true); } catch (_e) { r = { error: "Não foi possível reservar a sua vez agora." }; }
      if (r.error) await fecharFila(row.id, "perdeu", r.error);
      else await admin.from("fila_compra").update({ status: "na_vez", grupo: r.grupo, tokens: (r.pedidos || []).map((x: any) => x.token), vez_ate: r.expiraEm, updated_at: new Date().toISOString() }).eq("id", row.id);
    }
  }
}
async function statusFila(token: string) {
  const { data: f } = await admin.from("fila_compra").select("id,item_id,status,tokens,vez_ate,erro").eq("token", txt(token, 64)).maybeSingle();
  if (!f) return { status: "nao_achei", erro: "Fila não encontrada." };
  let posicao = 0;
  if (f.status === "aguardando" || f.status === "processando") { const { count } = await admin.from("fila_compra").select("id", { count: "exact", head: true }).eq("item_id", f.item_id).in("status", ["aguardando", "processando"]).lte("id", f.id); posicao = count || 1; }
  return { status: f.status, posicao, tokens: f.status === "na_vez" ? f.tokens : null, vezAte: f.vez_ate, erro: f.erro || null };
}
async function opFila(b: any) { await expirarVencidos().catch(() => 0); await avancarFila(); return { ok: true, ...(await statusFila(String(b.token || ""))) }; }
async function opFilaSair(b: any) {
  const { data: f } = await admin.from("fila_compra").select("id,status,grupo").eq("token", txt(b.token, 64)).maybeSingle(); if (!f) return { error: "Fila não encontrada." };
  if (f.status === "aguardando") await fecharFila(f.id, "saiu", null);
  else if (f.status === "na_vez") {
    const { data: peds } = await admin.from("site_pedidos").select("id").eq("grupo", f.grupo).eq("origem", "online").eq("status", "reservado");
    for (const x of peds || []) await admin.rpc("online_liberar", { p_pedido: x.id, p_status: "cancelado" });
    await fecharFila(f.id, "saiu", null);
  }
  await avancarFila(); return { ok: true };
}
// a live no ar: vídeo + peças liberadas (sem dado de cliente)
async function opLive(_b: any) {
  await expirarVencidos().catch(() => 0); await avancarFila();
  const { data: lv } = await admin.from("lives").select("*").eq("status", "ao_vivo").order("inicio", { ascending: false }).limit(1).maybeSingle();
  if (!lv) return { ok: true, live: null };
  const { data: its } = lv.campanha_id ? await admin.from("campanha_itens").select("*").eq("campanha_id", lv.campanha_id).eq("liberado", true).order("ordem") : { data: [] };
  const ids = (its || []).map((i: any) => i.id); const pids = (its || []).map((i: any) => i.produto_id).filter(Boolean);
  const { data: prods } = pids.length ? await admin.from("produtos_estoque").select("id,fotos:payload->fotos,sfotos:payload->site->fotos").in("id", pids) : { data: [] };
  const { data: pagando } = ids.length ? await admin.from("site_pedidos").select("itens").eq("origem", "online").in("status", ["reservado", "aguardando_pagamento"]).eq("campanha_id", lv.campanha_id) : { data: [] };
  const { data: fila } = ids.length ? await admin.from("fila_compra").select("item_id").in("status", ["aguardando", "processando"]).in("item_id", ids) : { data: [] };
  const fotoDe = (i: any) => { const m = (Array.isArray(i.midias) ? i.midias : []).filter((x: any) => typeof x === "string" && x.startsWith("https://"))[0]; if (m) return m; const pr: any = (prods || []).find((x: any) => x.id === i.produto_id) || {};
    return ([...(pr.sfotos || []), ...(pr.fotos || [])]).map((f: any) => (typeof f === "string" ? f : (f && f.tipo !== "video" && !f.ocultarSite ? (f.siteUrl || f.driveUrl || f.url) : ""))).filter((u: any) => typeof u === "string" && u.startsWith("https://"))[0] || null; };
  const itens = (its || []).map((i: any) => ({ id: i.id, produtoId: i.produto_id, codigo: i.codigo_curto, nome: i.nome, preco: num(i.preco_venda), precoCheio: num(i.preco_cheio) || null, restam: Math.max(0, num(i.quantidade) - num(i.vendidos)), foto: fotoDe(i),
    pagando: (pagando || []).filter((pp: any) => (pp.itens || []).some((x: any) => x.campanhaItemId === i.id)).length, fila: (fila || []).filter((f: any) => f.item_id === i.id).length }));
  const yt = /^[A-Za-z0-9_-]{6,20}$/.test(String(lv.youtube_id || "")) ? lv.youtube_id : null; const url = String(lv.url || "").startsWith("https://") ? lv.url : null;
  // R-309: peça toda paga (nada livre, ninguém pagando, ninguém na fila) some da lista da live
  const visiveis = itens.filter((i: any) => i.restam > 0 || i.pagando > 0 || i.fila > 0);
  return { ok: true, live: { id: lv.id, titulo: lv.titulo, plataforma: lv.plataforma, youtubeId: yt, url }, itens: visiveis };
}
async function pedidoPorToken(token: string) { const { data } = await admin.from("site_pedidos").select("*").eq("token", String(token || "")).eq("origem", "online").maybeSingle(); return data; }

async function opPagar(b: any, soOrc = false) {   // R-378: soOrc = só pedidos do Orçamento On Line (não depende da loja on line ligada)
  const tokens: string[] = (Array.isArray(b.tokens) ? b.tokens : []).map((t: any) => txt(t, 64)).filter(Boolean).slice(0, 10);
  if (!tokens.length) return { error: "Pedido não encontrado." };
  const pc = await promoConfig(); const metodo = b.metodo === "cartao" ? "cartao" : "pix"; const resultados: any[] = [];
  for (const tk of tokens) {
    const p = await pedidoPorToken(tk); if (!p || (soOrc && !(p.envio || {}).orcamento)) { resultados.push({ token: tk, error: "Pedido não encontrado." }); continue; }
    let r: any;
    if (PAGOS.includes(p.status)) r = { ok: true, pago: true };
    else if (!["reservado", "aguardando_pagamento"].includes(p.status)) r = { error: "Este pedido não pode mais ser pago (" + p.status + "). Faça a sacola de novo." };
    else if (p.pagamento && p.pagamento.expiraEm && new Date(p.pagamento.expiraEm).getTime() < Date.now() && !(p.pagamento.metodo === "cartao" && p.pagamento.yapayId)) r = { error: "O tempo para pagar acabou. Faça a sacola de novo." };
    else if (metodo === "cartao" && (p.envio || {}).tipo === "retirada") r = { error: "Cartão é só com entrega pelos Correios. Refaça a sacola escolhendo entrega." };
    else {
      const pgT = p.pagamento || {};
      if (pgT.cobrandoEm && Date.now() - new Date(pgT.cobrandoEm).getTime() < 90e3) r = { error: "Estamos processando o seu pagamento. Aguarde alguns segundos e atualize a página — não pague de novo." };
      else {
        const marca = new Date().toISOString();
        const { data: trava } = await admin.from("site_pedidos").update({ pagamento: { ...pgT, cobrandoEm: marca }, updated_at: marca }).eq("id", p.id).eq("updated_at", p.updated_at).select("id");
        if (!trava || !trava.length) r = { error: "Estamos processando o seu pagamento. Aguarde alguns segundos e atualize a página — não pague de novo." };
        else {
          try { r = await cobrarPedido(b, p, pc, metodo); }
          catch (e) { r = { error: "Não foi possível processar agora. Aguarde um instante e atualize a página antes de tentar de novo." }; console.error("cobrar", e); }
          finally { try { const { data: d } = await admin.from("site_pedidos").select("pagamento").eq("id", p.id).maybeSingle(); const pgd = (d && d.pagamento) || {}; if (pgd.cobrandoEm === marca) { const { cobrandoEm: _c, ...resto } = pgd; await admin.from("site_pedidos").update({ pagamento: resto }).eq("id", p.id).eq("pagamento->>cobrandoEm", marca); } } catch (_e) { /* expira sozinha em 90 s */ } }
        }
      }
    }
    resultados.push({ token: tk, numero: p.numero, ...r });
  }
  return { ok: resultados.every((x) => x.ok), resultados };
}
async function cobrarPedido(b: any, p: any, pc: any, metodo: string) {
  const prova = dadosProva({ ...b, metodo }, ipReq, navReq);
  if (metodo === "cartao") {   // R-417: cartão só no nome do comprador e entrega só no endereço do cadastro — antes de mexer em qualquer cobrança
    const barra = regraCartao(p, (b.cartao || {}).nome);
    if (barra) { await registrarTentativa(admin, p, prova, barra.motivo); return { error: barra.erro, regraCartao: true }; }
  }
  let tentativas: any[] = ((p.pagamento || {}).tentativas || []); const pg0 = p.pagamento || {};
  if (metodo === "pix" && p.status === "aguardando_pagamento" && pg0.metodo === "pix" && pg0.pix && (pg0.pix.copiaCola || pg0.pix.qrImagem)) return { ok: true, pago: false, pix: pg0.pix };
  if (p.status === "aguardando_pagamento" && pg0.yapayId) {
    let fim = pg0.cartaoRecusado ? "recusada pela adquirente" : "cancelada para nova tentativa";
    if (!pg0.cartaoRecusado) {
      const g = await consultarGateway(pc, p);
      if (g.aprovado) { await confirmarPago(p.id, "pagamento achado ao tentar de novo"); return { ok: true, pago: true }; }
      if (!g.ok) return { error: "Não conseguimos confirmar o pagamento anterior agora. Aguarde um instante e tente de novo — assim você não é cobrado duas vezes." };
      if (g.negado) fim = "recusada pela adquirente";
      else {
        if (pg0.metodo === "cartao") return { error: "Seu cartão ainda está em análise pela operadora. Aguarde a confirmação (normalmente poucos minutos) e atualize a página — não tente de novo para não ser cobrado duas vezes.", emAnalise: true };
        const c = await cancelarCobrancaPendente(pc, p);
        if (c.aprovado) { await confirmarPago(p.id, "pagamento achado ao tentar de novo"); return { ok: true, pago: true }; }
        fim = c.ok ? "cancelada para nova tentativa (confirmado na adquirente)" : "trocada por nova tentativa — continua aberta na adquirente (vigiada)";
      }
    }
    tentativas = [...tentativas, { em: new Date().toISOString(), metodo: pg0.metodo, yapayToken: pg0.yapayToken || null, yapayId: pg0.yapayId || null, pix: pg0.metodo === "pix" ? (pg0.pix || null) : null, fim }].slice(-20);
  }
  const lojaCfg = (pc.lojas || {})[p.loja_id] || {};
  if (lojaCfg.gateway !== "yapay" || !lojaCfg.yapayTestadoEm) return { error: "Pagamento desta loja ainda não configurado." };
  const parcelas = metodo === "cartao" ? Math.max(1, Math.min(num(b.parcelas) || 1, num(pc.parcelasMax) || 1)) : 1;
  let cartao: any = null;
  if (metodo === "cartao") {
    const c = b.cartao || {}; const m = String(c.validade || "").match(/^(\d{1,2})\s*\/\s*(\d{4})$/);
    if (!m || !so(c.numero) || !txt(c.nome, 60) || !so(c.cvv)) return { error: "Confira os dados do cartão." };
    cartao = { nome: txt(c.nome, 60), numero: so(c.numero), mes: m[1].padStart(2, "0"), ano: m[2], cvv: so(c.cvv), metodoId: METODO_CARTAO[String(c.bandeira || "")] || "3" };
  }
  const rr: any = await yapayCobrar(pc, p, metodo, parcelas, cartao, txt(b.fingerprint, 200));
  if (rr.erro && metodo === "cartao") await registrarTentativa(admin, p, prova, "recusado");
  if (rr.erro) return { error: metodo === "cartao" ? "Cartão não aprovado: " + rr.erro : "Não foi possível gerar o Pix: " + rr.erro };
  const sid = num(rr.t.status_id); const pay = rr.pay || {};
  const a = String(pay.qrcode_path || ""), bq = String(pay.qrcode_original_path || "");
  const img = /^https?:/i.test(a) ? a : (/^https?:/i.test(bq) ? bq : ""); const copia = [a, bq].find((x) => x && !/^https?:/i.test(x)) || "";
  const pix = metodo === "pix" ? { copiaCola: copia, qrImagem: img } : null;
  let pagamento: any = { ...(p.pagamento || {}), prova, gateway: "yapay", metodo, parcelas, cartaoRecusado: null, tentativas, totalCobrado: metodo === "cartao" ? totalCartaoPed(p) : num(p.total), yapayToken: rr.t.token_transaction, yapayId: rr.t.transaction_id, yapayStatus: sid, pix };
  if (metodo === "cartao") pagamento = comTentativa(pagamento, prova, YAPAY_NEGADA.includes(sid) ? "recusado" : "enviado");
  await admin.from("site_pedidos").update({ status: "aguardando_pagamento", pagamento, updated_at: new Date().toISOString() }).eq("id", p.id);
  if (sid === YAPAY_APROVADA) { await confirmarPago(p.id, "yapay aprovado na hora"); return { ok: true, pago: true }; }
  if (metodo === "cartao" && YAPAY_NEGADA.includes(sid)) { await admin.from("site_pedidos").update({ status: "reservado", pagamento: { ...pagamento, cartaoRecusado: new Date().toISOString() }, updated_at: new Date().toISOString() }).eq("id", p.id); return { error: "O cartão foi recusado. Tente outro cartão ou o Pix." }; }
  return { ok: true, pago: false, pix, emAnalise: metodo === "cartao" };
}
async function opStatus(b: any) {
  await expirarVencidos().catch(() => 0); await avancarFila().catch(() => 0); await tentarFabrica().catch(() => 0);   // R-271 / R-272: a vez da fila da live avança também enquanto alguém acompanha um pedido
  const tokens: string[] = (Array.isArray(b.tokens) ? b.tokens : []).map((t: any) => txt(t, 64)).filter(Boolean).slice(0, 10); const cfg = await gestaoConfig(); const out: any[] = [];
  for (const tk of tokens) {
    const p = await pedidoPorToken(tk); if (!p) { out.push({ token: tk, error: "Pedido não encontrado." }); continue; }
    const pg = p.pagamento || {}; const env = p.envio || {};
    out.push({ token: tk, numero: p.numero, lojaNome: lojaNome(cfg, p.loja_id), status: p.status, pago: PAGOS.includes(p.status), total: num(p.total), frete: num(p.frete), expiraEm: pg.expiraEm || null,
      pix: p.status === "aguardando_pagamento" && pg.metodo === "pix" ? pg.pix || null : null, recusado: !!pg.cartaoRecusado,
      emAnalise: p.status === "aguardando_pagamento" && pg.metodo === "cartao" && !pg.cartaoRecusado, itens: (p.itens || []).map((i: any) => ({ nome: i.nome, quantidade: qtdDe(i), preco: num(i.preco), entrega: i.entrega })),
      envio: { tipo: env.tipo, servico: env.servico || null, prazoDias: env.prazoDias || null, producao: !!env.producao, codigoRastreio: env.codigoRastreio || null, codigoRetirada: PAGOS.includes(p.status) && ["pago", "conferido", "separado"].includes(p.status) ? env.codigoRetirada || null : null } });
  }
  return { ok: true, pedidos: out };
}

/* R-287: código novo = loja + tipo (ON On Line, PM Promoção, PE Pedido) + nº do pedido do site + V (venda) ou S (serviço). Ex.: ECON220V. Códigos antigos não mudam. */
function codigoOnline(loja: string, tipo: string, numero: any, fim: "V" | "S") { return `${String(loja || "EC").toUpperCase()}${tipo}${Number(numero)}${fim}`; }
/* observação da via: nº da transação na adquirente + sequência do pedido */
function obsAdquirente(p: any, adq: string) { const pg = p.pagamento || {}; return `${adq.toUpperCase()} — transação ${pg.yapayId || pg.vindiId || "—"}${pg.yapayToken ? " · token " + pg.yapayToken : ""} · pedido do site #${p.numero}`; }
// ---------- pagamento confirmado → venda no PDV (só das peças que já existem) ----------
async function confirmarPago(pedidoId: string, origem: string) {
  const { data: p } = await admin.from("site_pedidos").update({ status: "pago", updated_at: new Date().toISOString() }).eq("id", pedidoId).eq("origem", "online").in("status", ["reservado", "aguardando_pagamento", "expirado"]).select("*").maybeSingle();
  if (!p) return { ja: true };
  const cfg = await gestaoConfig(); const loja = (cfg.lojas || []).find((l: any) => l.id === p.loja_id) || {};
  const pg = p.pagamento || {}; const env = p.envio || {}; const cli = p.cliente || {};
  const prontas = (p.itens || []).filter((i: any) => i.entrega !== "producao"); const fabrica = (p.itens || []).filter((i: any) => i.entrega === "producao");
  const adquirente = "Yapay"; const valorPago = num(pg.totalCobrado) || num(p.total); let vendaId = "", codigoVia = "";
  if (prontas.length) {
    const ab = String(loja.abreviacao || "EC").toUpperCase();
    const orc = env.orcamento || null;   // R-378: venda que veio do Orçamento On Line = loja + OR + nº + V
    codigoVia = codigoOnline(ab, "ON", p.numero, "V");
    if (orc) codigoVia = codigoOnline(ab, "OR", p.numero, "V"); vendaId = "venda_" + crypto.randomUUID().replace(/-/g, "").slice(0, 13);
    const formaId = pg.metodo === "pix" ? "pt_pix" : ((cfg.formasPagamento || []).find((f: any) => /^CART/i.test(f.nome || "")) || {}).id || "pt_ms62v6266b21r";
    const itens: any[] = []; const consumido: Record<string, number> = {}; let primeiro = true;
    for (const it of prontas) for (let k = 0; k < qtdDe(it); k++) {
      itens.push({ id: "it_" + vendaId.slice(6) + "_" + itens.length, produto: it.nome, produtoEstoqueId: it.produtoId, ...(it.variacao ? { variacao: it.variacao } : {}), quantidade: 1, precoOriginal: num(it.precoCheio) || num(it.preco), valorUnitario: r2(num(it.preco) + (primeiro ? num(p.frete) : 0)), avulso: false, observacaoItem: orc ? "ORÇAMENTO ON LINE " + orc.codigo + " #" + p.numero : "VILAÇA ON LINE #" + p.numero, estoqueConsumidoItem: { [it.produtoId]: 1 } });
      { const kc = it.produtoId + (it.variacao ? "@@" + it.variacao : ""); consumido[kc] = (consumido[kc] || 0) + 1; } primeiro = false;
    }
    const cartao = pg.metodo === "cartao"; const totalVenda = cartao ? valorPago : r2(prontas.reduce((a: number, i: any) => a + num(i.preco) * qtdDe(i), 0) + num(p.frete));
    const payload: any = { id: vendaId, data: hojeBR(), lojaId: p.loja_id, loja: loja.nome || "", status: "ativa", cliente: String(cli.nome || "").toUpperCase(), telefone: cli.telefone || "", cpf: cli.cpf || "",
      codigoVia, criadoEm: Date.now(), criadoPor: "VILAÇA ON LINE", vendedora: "VILAÇA ON LINE", itens, estoqueConsumido: consumido, estoqueLojaId: p.loja_id, valorTotal: totalVenda, descTotalR: "",
      ...(cartao ? { valorAVista: r2(totalVenda / FATOR_CARTAO), acrescimoCartao: r2(totalVenda - totalVenda / FATOR_CARTAO) } : {}),
      pagamentos: [{ data: hojeBR(), valor: totalVenda, ...(cartao ? { valorBase: totalVenda, noTotal: true } : {}), formaId, parcelas: pg.parcelas || 1, pessoa: "PF", origem: "yapay", yapayToken: pg.yapayToken || null }],
      emissaoNota: "sim", lojaNotaId: p.loja_id, numeroNota: "", onlinePedidoId: p.id, observacoes: [{ id: "obs_adq", nome: "ADQUIRENTE", descricao: obsAdquirente(p, adquirente).toUpperCase(), criadoEm: Date.now(), notificarPara: [], fotos: [], travada: true }], infoInterna: obsAdquirente(p, adquirente).toUpperCase(),
      ...(env.tipo === "correios" && env.endereco ? { enderecoEntrega: { ...env.endereco, servico: env.servico || "" } } : {}),
      pgConfirmado: { em: new Date().toISOString(), adquirente, metodo: pg.metodo || "", parcelas: pg.parcelas || 1, valor: valorPago, transacao: String(pg.yapayId || "") },
      historico: [{ em: new Date().toISOString(), por: "VILAÇA ON LINE", acao: orc ? `Venda criada pelo Orçamento On Line ${orc.codigo} (pedido #${p.numero}, ${origem}; pagamento liberado por ${orc.por || "—"}) — via ${codigoVia}` : `Venda criada pela sacola on line (pedido #${p.numero}, ${origem}) — via ${codigoVia}` },
        { em: new Date().toISOString(), por: "YAPAY", acao: `PG — Pagamento confirmado pela adquirente: ${pg.metodo === "cartao" ? "cartão " + (pg.parcelas || 1) + "x" : "Pix"} — R$ ${valorPago.toFixed(2).replace(".", ",")}${pg.yapayId ? " — transação " + pg.yapayId : ""}` }] };
    const { error: ev } = await admin.from("vendas_pdv").insert({ id: vendaId, payload }); if (ev) throw ev;
    for (const [chave, q] of Object.entries(consumido)) { const [pid, vr] = String(chave).split("@@"); await admin.rpc("registrar_movimento_estoque", { p_produto_id: pid, p_loja_id: p.loja_id, p_tipo_movimento: "venda", p_quantidade: -q, p_usuario: "VILAÇA ON LINE", p_referencia_id: vendaId, p_observacao: (vr ? "@@VAR:" + vr + "@@" : "") + "Sacola on line #" + p.numero }); }
  }
  await admin.from("estoque_reservas").update({ status: "baixada", updated_at: new Date().toISOString() }).eq("origem_tipo", "online").eq("origem_id", String(p.id)).eq("status", "ativa");
  // R-417: sinais de risco travam a etiqueta até a loja conferir
  let risco: any = null; try { const mot = await motivosRisco(admin, p); if (mot.length) risco = { em: new Date().toISOString(), motivos: mot }; } catch (e) { console.error("risco", e); }
  const hist = [...(p.historico || []), ...(risco ? [{ em: risco.em, por: "SISTEMA", acao: "PEDIDO TRAVADO para conferência antes de postar: " + risco.motivos.join("; ") }] : []), { em: new Date().toISOString(), acao: `Pago (${pg.metodo || ""})` + (codigoVia ? ` — venda ${codigoVia} no PDV` : "") + (fabrica.length ? " — peça(s) de produção aguardam a agenda da fábrica" : "") }];
  const envio = env.tipo === "retirada" ? { ...env, codigoRetirada: String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000))   /* R-438: sorteio forte */ } : env;
  await admin.from("site_pedidos").update({ historico: hist, envio, pagamento: { ...pg, pagoEm: new Date().toISOString(), vendaId: vendaId || null, codigoVia: codigoVia || null, aguardaFabrica: fabrica.length > 0, ...(risco ? { risco } : {}) }, updated_at: new Date().toISOString() }).eq("id", p.id);
  if (fabrica.length) { try { await agendarFabrica(p.id); } catch (e) { console.error("agendarFabrica", e); } }   // R-272: se falhar, fica aguardaFabrica e o status/cron tenta de novo
  return { ok: true, codigoVia };
}

// R-256 (igual à Promoção): antes de gerar etiqueta/postar, a adquirente precisa confirmar o pagamento AO VIVO. Devolve "" se está tudo certo, ou o motivo do bloqueio.
async function conferirAoVivo(p: any): Promise<string> {
  const pg = p.pagamento || {}; if (pg.alertaAdquirente) return "Pagamento com ALERTA da adquirente (" + (pg.alertaAdquirente.texto || "?") + "). Não poste: a diretoria precisa resolver.";
  const trava = textoTrava(pg); if (trava) return trava;   // R-417
  const pc = await promoConfig(); const g = await consultarGateway(pc, p);
  if (!g.ok) return "Não consegui confirmar o pagamento na adquirente agora (" + g.texto + "). Tente de novo em instantes.";
  const ag = new Date().toISOString();
  if (!g.aprovado) { await admin.from("site_pedidos").update({ pagamento: { ...pg, adqConferidoEm: ag, adqStatus: g.texto, alertaAdquirente: { em: ag, texto: g.texto, sid: (g as any).sid ?? null } }, historico: [...(p.historico || []), { em: ag, por: "SISTEMA", acao: "ALERTA na hora de postar: adquirente informa \"" + g.texto + "\" — bloqueado" }], updated_at: ag }).eq("id", p.id); return "A adquirente informa \"" + g.texto + "\" — não poste."; }
  await admin.from("site_pedidos").update({ pagamento: { ...pg, adqConferidoEm: ag, adqStatus: g.texto } }).eq("id", p.id);
  return "";
}

// ---------- R-272: peça de PRODUÇÃO paga → via de Pedido "E-commerce" na agenda da fábrica ----------
// Domingo e feriado não têm vaga (mesma regra da agenda das vias). 1 E-commerce por dia e o dia ainda precisa ter vaga no grupo da agenda.
function feriadosDoAno(y: number): string[] {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  const pascoa = new Date(Date.UTC(y, mes - 1, dia)); const off = (n: number) => { const x = new Date(pascoa); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  return ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"].map((x) => y + "-" + x).concat([off(-48), off(-47), off(-2)]);
}
const diaFechadoFab = (iso: string, extras: string[]) => { const d = new Date(iso + "T12:00:00Z"); return d.getUTCDay() === 0 || feriadosDoAno(d.getUTCFullYear()).includes(iso) || extras.includes(iso); };
async function agendarFabrica(pedidoId: string): Promise<{ ok: boolean; erro?: string }> {
  const { data: p } = await admin.from("site_pedidos").select("*").eq("id", pedidoId).eq("origem", "online").maybeSingle();
  if (!p || !PAGOS.includes(p.status)) return { ok: false, erro: "pedido não está pago" };
  const pg = p.pagamento || {}; const fabrica = (p.itens || []).filter((i: any) => i.entrega === "producao");
  if (!fabrica.length) return { ok: true };
  if (pg.viaId) return { ok: true };
  const cfg = await gestaoConfig(); const loja = (cfg.lojas || []).find((l: any) => l.id === p.loja_id) || {}; const cli = p.cliente || {}; const env = p.envio || {};
  const tipos0: any[] = cfg.tiposServico || [];
  const grupos = tipos0.filter((t: any) => t.grupoId && t.id !== "st_ecommerce").map((t: any) => t.grupoId); const grupo = grupos.sort((x: string, y: string) => grupos.filter((v: string) => v === y).length - grupos.filter((v: string) => v === x).length)[0] || "";
  const grupoFab = (tipos0.find((t: any) => t.grupoId && /^FABRICA/i.test(String(t.nome || ""))) || {}).grupoId || grupo;   // R-420: peça de produção divide as vagas da FABRICAÇÃO
  const { data: tipo } = await admin.rpc("online_garantir_tipo_ecommerce", { p_grupo: grupoFab }); if (!tipo) return { ok: false, erro: "tipo E-commerce não criado" };
  const { data: cfg2 } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); const todos: any[] = (cfg2 && cfg2.payload && cfg2.payload.tiposServico) || [];
  const tipoAtual = todos.find((t: any) => t.id === "st_ecommerce") || tipo;
  const idsGrupo = tipoAtual.grupoId ? todos.filter((t: any) => t.grupoId === tipoAtual.grupoId).map((t: any) => t.id) : ["st_ecommerce"];
  const maxGrupo = tipoAtual.grupoId ? Math.max(1, ...todos.filter((t: any) => t.grupoId === tipoAtual.grupoId && t.id !== "st_ecommerce").map((t: any) => num(t.maxPorDia) || 0)) : Math.max(1, num(tipoAtual.maxPorDia) || 1);
  const minDias = Math.max(num(tipoAtual.prazoMinimoDias) || 10, ...fabrica.map((i: any) => num(i.prazoMinDias) || 10));
  const extras: string[] = Array.isArray(cfg.feriados) ? cfg.feriados : []; const base = new Date(hojeBR() + "T12:00:00Z"); base.setUTCDate(base.getUTCDate() + minDias);
  const dias: string[] = []; for (let k = 0; k < 180; k++) { const iso = base.toISOString().slice(0, 10); if (!diaFechadoFab(iso, extras)) dias.push(iso); base.setUTCDate(base.getUTCDate() + 1); }
  const ab = String(loja.abreviacao || "EC").toUpperCase(); const codigoVia = codigoOnline(ab, "ON", p.numero, "S");
  const viaId = "ord_online_" + String(p.numero) + "_" + Date.now().toString(36);
  const cartao = pg.metodo === "cartao"; const valorPago = num(pg.totalCobrado) || num(p.total);
  const itens = fabrica.map((it: any, ix: number) => ({ id: "it_" + viaId.slice(4) + "_" + ix, produto: it.nome, produtoEstoqueId: it.produtoId, quantidade: qtdDe(it), precoOriginal: num(it.precoCheio) || num(it.preco), valorUnitario: r2(num(it.preco) + (ix === 0 && !(p.itens || []).some((i: any) => i.entrega !== "producao") ? num(p.frete) / qtdDe(it) : 0)), avulso: false, tipoItem: "produto", _modo: "ok", observacaoItem: "VILAÇA ON LINE #" + p.numero }));
  const total = cartao ? valorPago : r2(fabrica.reduce((a: number, i: any) => a + num(i.preco) * qtdDe(i), 0) + num(p.frete));
  const forma = pg.metodo === "pix" ? "pt_pix" : ((cfg.formasPagamento || []).find((f: any) => /^CART/i.test(f.nome || "")) || {}).id || "pt_ms62v6266b21r";
  const payload: any = { cliente: String(cli.nome || "").toUpperCase(), telefone: cli.telefone || "", cpf: cli.cpf || "", via: codigoVia, codigoVia, numeroNota: "", vendedora: "VILAÇA ON LINE", lojaId: p.loja_id,
    descricao: "VILAÇA ON LINE #" + p.numero + " — peça de produção (feita para a cliente)", serviceTypeId: "st_ecommerce", serviceTypeName: String(tipoAtual.nome || "E-COMMERCE"), vagas: 1, status: "aguardando",
    valorTotal: total, pagamentos: [{ data: hojeBR(), valor: total, ...(cartao ? { valorBase: total, noTotal: true } : {}), formaId: forma, parcelas: pg.parcelas || 1, pessoa: "PF", origem: "yapay", yapayToken: pg.yapayToken || null }],
    momentoPagamento: "agora", emissaoNota: "sim", lojaNotaId: p.loja_id, localAtual: "loja", historicoLocal: [{ local: "loja", em: Date.now(), por: "VILAÇA ON LINE" }], observacoes: [{ id: "obs_adq", nome: "ADQUIRENTE", descricao: obsAdquirente(p, "Yapay").toUpperCase(), criadoEm: Date.now(), notificarPara: [], fotos: [], travada: true }], infoInterna: obsAdquirente(p, "Yapay").toUpperCase(), fotos: [], pesoObrigatorio: false,
    itens, criadoEm: Date.now(), criadoPor: "VILAÇA ON LINE", origem: "online", onlinePedidoId: p.id, onlineNumero: p.numero,
    ...(env.tipo === "correios" && env.endereco ? { enderecoEntrega: { ...env.endereco, servico: env.servico || "" } } : {}),
    pgConfirmado: { em: new Date().toISOString(), adquirente: "Yapay", metodo: pg.metodo || "", parcelas: pg.parcelas || 1, valor: valorPago, transacao: String(pg.yapayId || "") },
    historico: [{ em: new Date().toISOString(), por: "VILAÇA ON LINE", acao: `Pedido criado pela sacola on line (#${p.numero}) — via ${codigoVia} — pagamento já confirmado na adquirente` }] };
  const { data: r, error } = await admin.rpc("online_criar_via_fabrica", { p_id: viaId, p_payload: payload, p_tipo: "st_ecommerce", p_max: Math.max(1, num(tipoAtual.maxPorDia) || 1), p_tipos_grupo: idsGrupo, p_max_grupo: maxGrupo, p_dias: dias });
  if (error || !r) { console.error("agendarFabrica", error); return { ok: false, erro: String((error as any)?.message || "sem data livre") }; }
  const { data: p2 } = await admin.from("site_pedidos").select("pagamento,historico").eq("id", p.id).maybeSingle();
  await admin.from("site_pedidos").update({ pagamento: { ...((p2 && p2.pagamento) || pg), viaId: r.id, dataFabrica: r.data, aguardaFabrica: false }, historico: [...((p2 && p2.historico) || p.historico || []), { em: new Date().toISOString(), por: "SISTEMA", acao: `Peça de produção na agenda da fábrica: entrega prevista da fábrica em ${String(r.data).split("-").reverse().join("/")} (via ${(r.ja ? "" : codigoVia)})` }], updated_at: new Date().toISOString() }).eq("id", p.id);
  return { ok: true };
}
async function tentarFabrica() {
  const { data } = await admin.from("site_pedidos").select("id").eq("origem", "online").in("status", PAGOS).eq("pagamento->>aguardaFabrica", "true").limit(10);
  let n = 0; for (const x of data || []) { const r = await agendarFabrica(x.id).catch(() => ({ ok: false })); if (r.ok) n++; } return n;
}

// ---------- R-283: cancelar pedido PAGO da Loja On Line = estorna na Yapay + cancela a venda no PDV + devolve ao estoque ----------
async function yapayEstornar(pc: any, lojaId: string, txId: any, valor: number): Promise<{ ok: boolean; erro?: string }> {
  try {
    const tk = await yapayToken(lojaId);
    const r = await fetch(yapayBase(pc) + "/api/v3/transactions/cancel", { method: "PATCH", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ access_token: tk, token_account: tk, transaction_id: Number(txId), refund_amount: r2(valor).toFixed(2) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || (j.error_response && Object.keys(j.error_response).length)) return { ok: false, erro: yapayErro(j) };
    return { ok: true };
  } catch (e) { return { ok: false, erro: String((e as any)?.message || e).slice(0, 120) }; }
}
async function concluirCancelamento(p: any, por: string, motivo: string, estorno: any) {
  const pg = p.pagamento || {}; const agora = new Date().toISOString();
  if (pg.vendaId) {
    const { data: v } = await admin.from("vendas_pdv").select("payload").eq("id", pg.vendaId).maybeSingle();
    if (v && v.payload.status !== "cancelada") {
      if (p.status !== "enviado") /* R-287: peça já postada está com os Correios: não volta ao estoque sozinha */ for (const [chave, q] of Object.entries(v.payload.estoqueConsumido || {})) { const [pid, vr] = String(chave).split("@@"); await admin.rpc("registrar_movimento_estoque", { p_produto_id: pid, p_loja_id: p.loja_id, p_tipo_movimento: "CANCELAMENTO_VENDA", p_quantidade: Number(q), p_usuario: por, p_referencia_id: pg.vendaId, p_observacao: (vr ? "@@VAR:" + vr + "@@" : "") + "Cancelamento da sacola on line #" + p.numero }); }
      await admin.from("vendas_pdv").update({ payload: { ...v.payload, status: "cancelada", motivoCancelamento: motivo, canceladoPor: por, canceladoEm: Date.now(), caixaSaidaCancelamento: saidaCaixaEstorno(v.payload), cancelamentoDestino: { tipo: "estorno_gateway", valor: num(pg.totalCobrado) || num(p.total) }, historico: [...(v.payload.historico || []), { em: agora, por, acao: "Venda cancelada: " + motivo }] } }).eq("id", pg.vendaId);
    }
  }
  await admin.from("estoque_reservas").update({ status: "liberada", updated_at: agora }).eq("origem_tipo", "online").eq("origem_id", String(p.id)).eq("status", "ativa");
  const { estornoPendente: _x, ...pgSem } = pg;
  const nota = pg.chaveNFe || pg.notaPdf ? { alertaNota: { numero: String(pg.numeroNota || pg.notaFiscal || ""), chave: String(pg.chaveNFe || ""), em: agora } } : {};
  await admin.from("site_pedidos").update({ status: "cancelado", pagamento: { ...pgSem, estorno, ...nota }, historico: [...(p.historico || []), { em: agora, por, acao: "Cancelado: " + motivo + " — dinheiro devolvido (" + estorno.via + ")" + (nota.alertaNota ? " — falta cancelar a NF-e nº " + nota.alertaNota.numero + " no emissor" : "") }], updated_at: agora }).eq("id", p.id);
}
async function cancelarPagoOnline(b: any) {
  const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).eq("origem", "online").maybeSingle(); if (!p) return { ok: false, erro: "Pedido não encontrado." };
  if (!["pago", "conferido", "separado", "enviado"].includes(p.status)) return { ok: false, erro: "Pedido " + p.status + ": só cancelo pedido pago e não entregue." };
  if (p.status === "enviado" && b.postadoCiente !== true) return { ok: false, erro: "O pedido já foi postado nos Correios. Confirme que a peça NÃO volta ao estoque sozinha (você confere quando ela voltar)." };
  const por = txt(b.por, 80) || "DIRETORIA"; const motivo = txt(b.motivo, 200) || "Cancelamento pelo painel"; const pg = p.pagamento || {}; const agora = new Date().toISOString();
  if (pg.estornoPendente && b.estornadoManual !== true) return { ok: true, pendente: true, texto: "Estorno já pedido à Yapay — aguardando a confirmação." };
  if (b.estornadoManual === true) { await concluirCancelamento(p, por, motivo, { via: "manual", em: agora, por, motivo }); return { ok: true, estornado: true }; }
  if (pg.gateway !== "yapay" || !pg.yapayId) return { ok: false, erro: "Este pedido não tem cobrança da Yapay. Estorne onde foi pago e cancele marcando que já estornou." };
  const pc = await promoConfig(); const valor = num(pg.totalCobrado) || num(p.total);
  const g = await consultarGateway(pc, p); if (!g.ok) return { ok: false, erro: "Não consegui falar com a Yapay agora: " + g.texto + ". Nada foi cancelado." };
  if (!g.aprovado) return { ok: false, erro: "A Yapay mostra a cobrança como \"" + g.texto + "\" e não como aprovada. Nada foi cancelado." };
  const e = await yapayEstornar(pc, p.loja_id, pg.yapayId, valor);
  if (!e.ok) return { ok: false, erro: "A Yapay não aceitou o estorno: " + e.erro + ". Nada foi cancelado. Se estornar pelo painel da Yapay, cancele de novo marcando que já estornou.", precisaManual: true };
  const g2 = await consultarGateway(pc, p);
  if (g2.ok && g2.sid === 7) { await concluirCancelamento(p, por, motivo, { via: "gateway", em: agora, por, motivo, valor }); return { ok: true, estornado: true }; }
  await admin.from("site_pedidos").update({ pagamento: { ...pg, estornoPendente: { em: agora, por, motivo, valor } }, historico: [...(p.historico || []), { em: agora, por, acao: "Estorno de R$ " + valor.toFixed(2).replace(".", ",") + " pedido à Yapay — aguardando confirmação (" + g2.texto + ")" }], updated_at: agora }).eq("id", p.id);
  return { ok: true, pendente: true, texto: "Estorno pedido à Yapay (" + g2.texto + "). O app confere a cada 30 minutos e conclui o cancelamento sozinho." };
}
async function conferirEstornos() {
  const { data } = await admin.from("site_pedidos").select("*").eq("origem", "online").in("status", ["pago", "conferido", "separado", "enviado"]).not("pagamento->estornoPendente", "is", null).limit(20);
  const pc = await promoConfig(); let n = 0;
  for (const p of data || []) { const g = await consultarGateway(pc, p).catch(() => ({ ok: false } as any)); const ep = (p.pagamento || {}).estornoPendente || {};
    if (g.ok && g.sid === 7) { await concluirCancelamento(p, ep.por || "SISTEMA", ep.motivo || "Cancelamento pelo painel", { via: "gateway", em: new Date().toISOString(), por: ep.por, motivo: ep.motivo, valor: ep.valor }); n++; } }
  return n;
}

// ---------- prazo vencido: confere a adquirente antes de soltar as peças ----------
async function expirarVencidos() {
  const { data } = await admin.from("site_pedidos").select("*").eq("origem", "online").in("status", ["reservado", "aguardando_pagamento"]).limit(200);
  const vencidos = (data || []).filter((x: any) => { const pg = x.pagamento || {}; if (!pg.expiraEm) return false; const analise = pg.metodo === "cartao" && !pg.cartaoRecusado && pg.yapayId; return new Date(pg.expiraEm).getTime() + (analise ? 2 * 3600e3 : 0) < Date.now(); });
  if (!vencidos.length) return 0; const pc = await promoConfig(); let n = 0;
  for (const x of vencidos) {
    if ((x.pagamento || {}).yapayId) {
      let c: any = { ok: false }; try { c = await cancelarCobrancaPendente(pc, x); } catch (_e) { /* tenta na próxima volta */ }
      if (c.aprovado) { try { await confirmarPago(x.id, "pagamento achado ao vencer a reserva"); } catch (e) { console.error("confirmar ao expirar", e); } continue; }
    }
    const { data: ok } = await admin.rpc("online_liberar", { p_pedido: x.id, p_status: "expirado" }); if (ok) n++;
  }
  return n;
}

/* R-287: carrinho abandonado. Chave site_config online.abandono.ligado (DESLIGADA por padrão — Felipe liga depois de ver o texto).
 * Quem montou a sacola e não pagou (reserva expirada), 30 min a 24 h depois, recebe UM e-mail. Nunca a quem já pagou (nem em outro pedido), nunca retroativo (só pedidos depois de ligar). */
function b64u8(str: string) { const bytes = new TextEncoder().encode(str); let bin = ""; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]); return btoa(bin); }
async function enviarEmailAbandono(to: string, assunto: string, html: string, texto: string) {
  const clientId = Deno.env.get("GOOGLE_OAUTH_CLIENT_ID"), clientSecret = Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET"), refreshToken = Deno.env.get("GMAIL_REFRESH_TOKEN");
  if (!clientId || !clientSecret || !refreshToken) throw new Error("Gmail não configurado.");
  const tr = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }) });
  const tj = await tr.json(); if (!tj.access_token) throw new Error("Gmail: sem acesso.");
  const from = Deno.env.get("GMAIL_FROM_EMAIL") || "vilacajoias3@gmail.com"; const bd = "alt_" + crypto.randomUUID().replace(/-/g, ""); const q = (x: string) => x.replace(/(.{76})/g, "$1\r\n");
  const raw = b64u8([`From: Vilaça Joias <${from}>`, `To: ${to}`, `Subject: =?UTF-8?B?${b64u8(assunto)}?=`, "MIME-Version: 1.0", `Content-Type: multipart/alternative; boundary="${bd}"`, "",
    `--${bd}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", q(b64u8(texto)), `--${bd}`, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", q(b64u8(html)), `--${bd}--`].join("\r\n")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST", headers: { Authorization: "Bearer " + tj.access_token, "Content-Type": "application/json" }, body: JSON.stringify({ raw }) });
  if (!r.ok) throw new Error("Gmail " + r.status);
}
async function lembretesAbandono(): Promise<number> {
  const { data: cfgRow } = await admin.from("site_config").select("payload").eq("id", "online").maybeSingle(); const conf = (cfgRow && cfgRow.payload) || {}; const ab = conf.abandono || {};
  if (ab.ligado !== true) return 0;
  if (!ab.desde) { await admin.from("site_config").update({ payload: { ...conf, abandono: { ...ab, desde: new Date().toISOString() } } }).eq("id", "online"); return 0; }
  const { data: lista } = await admin.from("site_pedidos").select("*").eq("origem", "online").in("status", ["reservado", "aguardando_pagamento", "expirado"]).gte("created_at", ab.desde).limit(100);
  let n = 0;
  for (const p of lista || []) {
    const pg = p.pagamento || {}; if (pg.abandono) continue; const cli = p.cliente || {}; if (!cli.email) continue;
    if ((p.envio || {}).orcamento) continue;   // R-378: pagamento do Orçamento On Line não é sacola abandonada (nenhum e-mail)
    const idade = (Date.now() - new Date(p.created_at).getTime()) / 60000; if (idade < 30 || idade > 1440) continue;
    if (p.status !== "expirado" && !(pg.expiraEm && new Date(pg.expiraEm).getTime() < Date.now())) continue;   // ainda dentro do prazo de pagar: não incomoda
    const cpf = String(cli.cpf || "").replace(/\D/g, ""); const { data: outros } = await admin.from("site_pedidos").select("id,status,cliente").eq("origem", "online").in("status", PAGOS).gte("created_at", p.created_at).limit(50);
    if ((outros || []).some((o: any) => (cpf && String((o.cliente || {}).cpf || "").replace(/\D/g, "") === cpf) || (String((o.cliente || {}).email || "").toLowerCase() === String(cli.email).toLowerCase()))) { await admin.from("site_pedidos").update({ pagamento: { ...pg, abandono: { pulado: "já comprou", em: new Date().toISOString() } } }).eq("id", p.id); continue; }
    const primeiro = String(cli.nome || "").trim().split(/\s+/)[0] || ""; const peca = ((p.itens || [])[0] || {}).nome || "suas peças"; const link = "https://vilaca.app/loja";
    const texto = `Olá${primeiro ? ", " + primeiro : ""}! Você deixou ${peca} na sacola da Vilaça Joias e o pagamento não foi concluído. As peças são únicas e podem ser vendidas a qualquer momento. Se ainda quiser, volte à loja: ${link}\n\nSe você já comprou, pode desconsiderar este e-mail.\n\nVilaça Joias`;
    const html = `<div style="font-family:Arial,sans-serif;max-width:480px"><p>Olá${primeiro ? ", <b>" + esc2(primeiro) + "</b>" : ""}!</p><p>Você deixou <b>${esc2(peca)}</b> na sacola da Vilaça Joias e o pagamento não foi concluído. As peças são únicas e podem ser vendidas a qualquer momento.</p><p><a href="${link}">Voltar à loja</a></p><p style="color:#667085;font-size:12px">Se você já comprou, pode desconsiderar este e-mail.</p></div>`;
    try { await enviarEmailAbandono(cli.email, "Você deixou uma peça na sacola · Vilaça Joias", html, texto); await admin.from("site_pedidos").update({ pagamento: { ...pg, abandono: { enviadoEm: new Date().toISOString(), canal: "email" } }, historico: [...(p.historico || []), { em: new Date().toISOString(), por: "SISTEMA", acao: "Lembrete de carrinho abandonado enviado por e-mail" }] }).eq("id", p.id); n++; }
    catch (e) { console.error("abandono", e); }
  }
  return n;
}
const esc2 = (v: any) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" } as any)[c]);

// ---------- aviso da adquirente (webhook) ----------
async function avisoYapay(tt: string) {
  const pc = await promoConfig();
  const { data: p } = await admin.from("site_pedidos").select("*").eq("origem", "online").eq("pagamento->>yapayToken", tt).maybeSingle();
  if (!p) {   // cobrança que NÃO é a atual de nenhum pedido (tentativa antiga ou perdida): nunca ignora — aprovada sem dono certo = estorno/alerta
    let ant: any = (await admin.from("site_pedidos").select("*").eq("origem", "online").contains("pagamento", { tentativas: [{ yapayToken: tt }] }).maybeSingle()).data; let t: any = null;
    if (ant) { const rr = await yapayConsultar(pc, ant.loja_id, tt); if (rr.ok) t = yapayTx(rr.j); }
    else for (const lj of Object.keys(pc.lojas || {}).filter((k) => ((pc.lojas || {})[k] || {}).gateway === "yapay")) {
      try { const rr = await yapayConsultar(pc, lj, tt); const tx = yapayTx(rr.j); if (!rr.ok || !tx.transaction_id) continue; t = tx; const m = String(tx.order_number || "").match(/^online_(\d+)/); if (m) ant = (await admin.from("site_pedidos").select("*").eq("origem", "online").eq("numero", Number(m[1])).maybeSingle()).data; break; } catch (_e) { /* próxima loja */ }
    }
    if (!ant || !t) return { ok: true, ignorado: "pedido não achado" };
    return await tratarExtra(pc, ant, t, tt);
  }
  const rr = await yapayConsultar(pc, p.loja_id, tt); const sid = num(yapayTx(rr.j).status_id);   // confere direto na adquirente
  if (sid === YAPAY_APROVADA && p.status === "cancelado") return await tratarExtra(pc, p, yapayTx(rr.j), tt);
  if (sid === YAPAY_APROVADA) return await confirmarPago(p.id, "aviso da Yapay");
  if (YAPAY_NEGADA.includes(sid) && ["reservado", "aguardando_pagamento"].includes(p.status)) {
    const ag = new Date().toISOString();
    if ((p.pagamento || {}).metodo === "cartao") { await admin.from("site_pedidos").update({ status: "reservado", pagamento: { ...(p.pagamento || {}), ...(((p.pagamento || {}).tentativasCartao || []).length ? { tentativasCartao: (p.pagamento as any).tentativasCartao.map((t: any, i: number, l: any[]) => i === l.length - 1 && t.resultado === "enviado" ? { ...t, resultado: "recusado" } : t) } : {}), cartaoRecusado: ag }, historico: [...(p.historico || []), { em: ag, por: "SISTEMA", acao: "Cartão não aprovado (Yapay: " + nomeStatusYapay(sid) + ") — reserva mantida, a cliente pode tentar de novo" }], updated_at: ag }).eq("id", p.id); return { ok: true, cartaoRecusado: true }; }
    await admin.rpc("online_liberar", { p_pedido: p.id, p_status: "cancelado" });
  }
  if ((sid === YAPAY_CONTESTADA || YAPAY_NEGADA.includes(sid)) && PAGOS.includes(p.status)) {
    const ag = new Date().toISOString(); const pg = p.pagamento || {};
    await admin.from("site_pedidos").update({ pagamento: { ...pg, adqConferidoEm: ag, adqStatus: "Yapay: " + nomeStatusYapay(sid), alertaAdquirente: { em: ag, texto: "Yapay: " + nomeStatusYapay(sid), sid } }, historico: [...(p.historico || []), { em: ag, por: "SISTEMA", acao: "ALERTA: aviso da adquirente \"" + nomeStatusYapay(sid) + "\" em pedido já pago — NÃO POSTAR" }], updated_at: ag }).eq("id", p.id);
  }
  return { ok: true };
}
async function tratarExtra(pc: any, ped: any, t: any, tt: string) {
  const ag = new Date().toISOString(); const pg = ped.pagamento || {}; const txId = String(t.transaction_id || ""); const sid = num(t.status_id);
  const hist = [...(ped.historico || [])]; const tent: any[] = [...(pg.tentativas || [])];
  if (sid === YAPAY_APROVADA) {
    if (PAGOS.includes(ped.status) || ped.status === "cancelado") {
      const c = ped.status === "cancelado" ? { ok: false, erro: "pedido cancelado — diretoria decide" } : await yapayCancelarTx(pc, ped.loja_id, txId);
      hist.push({ em: ag, por: "SISTEMA", acao: "ALERTA: cobrança extra " + txId + " APROVADA em pedido " + (ped.status === "cancelado" ? "cancelado" : "já pago") + (c.ok ? " — estornada" : " — ESTORNAR NO PAINEL DA ADQUIRENTE (" + (c as any).erro + ")") });
      await admin.from("site_pedidos").update({ pagamento: { ...pg, alertaAdquirente: { em: ag, texto: "cobrança extra " + txId + " aprovada — estornar", sid }, tentativas: tent }, historico: hist, updated_at: ag }).eq("id", ped.id);
      return { ok: true, alerta: true };
    }
    // pedido ainda não pago e a cobrança atual não aprovou: esta passa a ser o pagamento do pedido
    tent.push({ em: ag, metodo: pg.metodo, yapayToken: pg.yapayToken || null, yapayId: pg.yapayId || null, fim: "substituída: outra cobrança do pedido foi aprovada" });
    await admin.from("site_pedidos").update({ pagamento: { ...pg, tentativas: tent.slice(-20), gateway: "yapay", yapayToken: t.token_transaction || tt, yapayId: t.transaction_id, yapayStatus: sid, cartaoRecusado: null, metodo: num(t.payment && t.payment.payment_method_id) === 27 ? "pix" : "cartao" }, updated_at: ag }).eq("id", ped.id);
    return await confirmarPago(ped.id, "aviso da Yapay (cobrança " + txId + ")");
  }
  if (!(sid === 7 || YAPAY_NEGADA.includes(sid))) { const c = await yapayCancelarTx(pc, ped.loja_id, txId); tent.push({ em: ag, yapayToken: tt, yapayId: t.transaction_id, fim: c.ok ? "cancelada pelo sistema (não era a cobrança do pedido)" : "pendente fora do pedido — vigiada" }); await admin.from("site_pedidos").update({ pagamento: { ...pg, tentativas: tent.slice(-20) } }).eq("id", ped.id); }
  return { ok: true, tentativa: sid };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    ipReq = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim(); navReq = String(req.headers.get("user-agent") || "");
    const url = new URL(req.url);
    if (url.searchParams.has("yapay")) {
      const tok = await segredo("yapay_webhook_token"); if (!tok || url.searchParams.get("yapay") !== tok) return json({ error: "não autorizado" }, 401);
      const raw = await req.text(); const f = new URLSearchParams(raw); let tt = f.get("token_transaction") || f.get("transaction[transaction_token]") || "";
      if (!tt) { try { tt = JSON.parse(raw).token_transaction || ""; } catch (_) { /* form */ } }
      if (!tt) return json({ ok: true, ignorado: "sem token_transaction" });
      return json(await avisoYapay(tt));
    }
    const b = await req.json().catch(() => ({})); const op = String(b.op || "");
    if (op === "cron" || op === "confAoVivo" || op === "cancelarPago" || op === "orcBuscar" || op === "orcFrete" || op === "orcReservar" || op === "orcCancelar") {   // R-272: só o online-api / pg_cron chamam, com o token interno (guardado no banco, nunca no repositório)
      const tk = await segredo("online_cron_token"); if (!tk || req.headers.get("x-cron-token") !== tk) return json({ error: "não autorizado" }, 401);
      if (op === "cron") { const e = await expirarVencidos().catch(() => 0); const f = await tentarFabrica().catch(() => 0); await avancarFila().catch(() => 0); const es = await conferirEstornos().catch(() => 0); const ab2 = await lembretesAbandono().catch(() => 0); return json({ ok: true, expirados: e, fabrica: f, estornos: es }); }
      if (op === "cancelarPago") return json(await cancelarPagoOnline(b));
      // R-378: Orçamento On Line — só o reforma-api chama (token interno); a cliente paga pelo link do orçamento
      if (op === "orcBuscar") return json(await opOrcBuscar(b));
      if (op === "orcFrete") return json(await opFrete(b, true));
      if (op === "orcReservar") return json(await opReservar(b, false, b.orc || {}));
      if (op === "orcCancelar") return json(await opOrcCancelar(b));
      const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).eq("origem", "online").maybeSingle(); if (!p) return json({ ok: false, bloqueio: "Pedido não encontrado." });
      return json({ ok: true, bloqueio: await conferirAoVivo(p) });
    }
    if (op === "status") return json(await opStatus(b));
    if (op === "pagarOrc") return json(await opPagar(b, true));   // R-378: pagamento do Orçamento On Line (só pedidos com envio.orcamento)
    if (!(await onlineLigado())) return json({ ligada: false, error: "A loja on line ainda não está aberta." }, 403);
    if (op === "sacola") return json(await opSacola(b));
    if (op === "frete") return json(await opFrete(b));
    if (op === "reservar") return json(await opReservar(b));
    if (op === "live") return json(await opLive(b));
    if (op === "fila") return json(await opFila(b));
    if (op === "filaSair") return json(await opFilaSair(b));
    if (op === "pagar") return json(await opPagar(b));
    return json({ error: "op desconhecida" }, 400);
  } catch (e) {
    console.error("online-checkout", e); return json({ error: "Não foi possível agora. Tente de novo em instantes." }, 500);
  }
});
