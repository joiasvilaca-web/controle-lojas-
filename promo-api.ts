// promo-api v18 (11/12/2026, R-260 blindagem contra cobrança em dobro, R-211/R-212/R-214/R-215/R-239/R-240/R-241/R-242/R-244/R-253/R-254/R-255/R-256/R-258, R-265 etiqueta só com a nota anexada) — PROMOÇÃO RELÂMPAGO (vilaca.app/promo). Gateways: Vindi e Yapay Intermediador.
// Público (sem login): ver, frete, reservar, pagar, status, refazer. Webhook da Vindi: POST ?vindi=<segredo>.
// Gestão (sessão sess_…): adm* — config, promoção, mídias, pedidos, etiqueta e rastreio dos Correios.
// Regras: 1 promoção ativa; vende quem TEM ESTOQUE e está HABILITADA (Vindi ligada e testada); Ecommerce nunca tem retirada;
// preço/frete sempre calculados aqui; venda no PDV só nasce com o pagamento CONFIRMADO pela Vindi.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { regraCartao, dadosProva, comTentativa, registrarTentativa, motivosRisco, textoTrava } from "./antifraude.ts";   // R-417

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const r2 = (v: number) => Math.round(v * 100) / 100;
const num = (v: any) => { const n = Number(String(v ?? "").replace(",", ".")); return isFinite(n) ? n : 0; };

// R-383: estorno pela adquirente sai do Caixa como um cancelamento normal (devolve o que entrou: cartão/Pix online), no dia do estorno.
const saidaCaixaEstorno = (vp: any) => Math.round((vp.pagamentos || []).filter((x: any) => x && !["__fiado", "__credito", "__cashback", "__sem_custo"].includes(x.formaId)).reduce((a: number, x: any) => a + num(x.valor), 0) * 100) / 100;
const so = (v: any) => String(v ?? "").replace(/\D/g, "");
const txt = (v: any, n = 200) => String(v ?? "").trim().slice(0, n);
const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const LOJA_EC = "loja_ec";
const FATOR_CARTAO = 1.2;   // R-214: cartão = à vista + 20%, em até 12x sem acréscimo (regra do app, condicoes-pagamento.js)
const cartaoDe = (v: number) => r2(num(v) * FATOR_CARTAO);
// R-215: o frete vai POR FORA do acréscimo do cartão (soma igual no Pix e no cartão): cartão = subtotal × 1,2 + frete.
const qtdDe = (it: any) => Math.max(1, Math.floor(num(it && it.quantidade)) || 1);   // R-239: peças do pedido (antes sempre 1)
const MAX_PECAS_PEDIDO = 5;   // R-239: o frete é único até 5 peças
const totalCartaoPedido = (p: any) => { const it = (p.itens || [])[0] || {}; return r2(cartaoDe(it.preco) * qtdDe(it) + num(p.frete)); };

// ---------- sessão do app ----------
function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
async function gestaoConfig(): Promise<any> { const { data } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); return (data && data.payload) || {}; }
// R-388: prazo (em dias úteis, sem sábado e domingo) que a loja tem para postar; 0 = não mostrar ao cliente
const prazoPostagem = (pc: any) => pc && pc.prazoPostagemDias !== undefined && pc.prazoPostagemDias !== null ? Math.max(0, Math.min(15, Math.floor(num(pc.prazoPostagemDias)))) : 2;
async function promoConfig(): Promise<any> { const { data } = await admin.from("site_config").select("payload").eq("id", "promocao").maybeSingle(); return (data && data.payload) || {}; }
async function salvarPromoConfig(p: any) { const { error } = await admin.from("site_config").upsert({ id: "promocao", payload: p, updated_at: new Date().toISOString() }); if (error) throw error; }
// Credenciais dos Correios: a mesma conta do Serviço On Line (reforma_config id=segredos) serve à Promoção — vale a da Promoção se houver, senão a do Serviço On Line.
const CORREIOS_REFORMA: Record<string, string> = { correios_usuario: "correiosUsuario", correios_codigo_acesso: "correiosCodigoAcesso", correios_cartao_postagem: "correiosCartao" };
async function segredo(chave: string): Promise<string> {
  const { data } = await admin.from("site_segredos").select("valor").eq("chave", chave).maybeSingle();
  if (data && data.valor) return data.valor;
  if (CORREIOS_REFORMA[chave]) { const { data: r } = await admin.from("reforma_config").select("payload").eq("id", "segredos").maybeSingle(); return (r && r.payload && r.payload[CORREIOS_REFORMA[chave]]) || ""; }
  return "";
}
async function segredosLista(prefixos: string[]): Promise<Record<string, boolean>> {
  const { data } = await admin.from("site_segredos").select("chave,valor"); const out: Record<string, boolean> = {};
  for (const r of data || []) if (prefixos.some((p) => r.chave.startsWith(p))) out[r.chave] = !!r.valor;
  if (prefixos.includes("correios_")) for (const k of Object.keys(CORREIOS_REFORMA)) if (!out[k]) out[k] = !!(await segredo(k));
  return out;
}

// ---------- lojas habilitadas e saldo ----------
async function lojasHabilitadas(pc: any): Promise<string[]> {
  const out: string[] = [];
  for (const [id, l] of Object.entries<any>(pc.lojas || {})) {
    if (!l || !l.vende) continue;
    if (l.gateway === "yapay") { if (l.yapayTestadoEm && await segredo("yapay_token_" + id)) out.push(id); }
    else if (l.vindiTestadoEm && await segredo("vindi_api_key_" + id)) out.push(id);
  }
  return out;
}
async function promoAtiva(): Promise<any> {
  const pcg = await promoConfig(); if (pcg.ligada === false) return null;   // chave geral desligada (R-212)
  const { data } = await admin.from("promocoes").select("*").eq("ativa", true).maybeSingle();
  if (!data) return null;
  const agora = Date.now();
  if (data.inicio && new Date(data.inicio).getTime() > agora) return null;
  if (data.fim && new Date(data.fim).getTime() < agora) return null;
  return data;
}
async function saldos(promo: any, lojas: string[]) {
  const { data: prod } = await admin.from("produtos_estoque").select("payload").eq("id", promo.produto_id).maybeSingle();
  const est = (prod && prod.payload && prod.payload.estoquePorLoja) || {};
  const { data: res } = await admin.from("estoque_reservas").select("loja_id,quantidade").eq("produto_id", promo.produto_id).eq("status", "ativa");
  const { data: pedidosUsados } = await admin.from("site_pedidos").select("itens").eq("origem", "promo").eq("itens->0->>promoId", promo.id).not("status", "in", "(expirado,cancelado)");
  const usados = (pedidosUsados || []).reduce((s: number, x: any) => s + qtdDe((x.itens || [])[0]), 0);   // R-239: conta peças, não pedidos
  const porLoja: Record<string, number> = {};
  for (const l of lojas) { const r = (res || []).filter((x: any) => x.loja_id === l).reduce((s: number, x: any) => s + num(x.quantidade), 0); porLoja[l] = Math.max(0, Math.floor(num(est[l]) - r)); }
  const somaLojas = Object.values(porLoja).reduce((a, b) => a + b, 0);
  const restam = Math.max(0, Math.min(somaLojas, promo.quantidade_total - usados));
  return { porLoja, restam, produto: prod && prod.payload };
}

// ---------- Correios (API oficial com contrato) ----------
let tokenCorreios: { token: string; exp: number } | null = null;
async function correiosToken(): Promise<string> {
  if (tokenCorreios && tokenCorreios.exp > Date.now() + 60e3) return tokenCorreios.token;
  const usuario = await segredo("correios_usuario"), codigo = await segredo("correios_codigo_acesso"), cartao = await segredo("correios_cartao_postagem");
  if (!usuario || !codigo || !cartao) throw new Error("Envio pelos Correios ainda não configurado.");
  const r = await fetch("https://api.correios.com.br/token/v1/autentica/cartaopostagem", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Basic " + btoa(usuario + ":" + codigo) }, body: JSON.stringify({ numero: cartao }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.token) throw new Error("Correios recusou o acesso: " + (j.msgs || j.message || r.status));
  tokenCorreios = { token: j.token, exp: j.expiraEm ? new Date(j.expiraEm).getTime() : Date.now() + 3600e3 };
  return j.token;
}
async function correiosGet(path: string) {
  const t = await correiosToken();
  const r = await fetch("https://api.correios.com.br" + path, { headers: { Authorization: "Bearer " + t, Accept: "application/json", "Accept-Language": "pt-BR" } });   // R-333: o rastreio (SRO) recusa sem o idioma (SRO-018)
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error("Correios: " + JSON.stringify(j.msgs || j).slice(0, 200)); return j;
}
let rawFrete: any[] = [];
async function cotarFrete(pc: any, cepOrigem: string, cepDestino: string, valorDeclarado: number) {
  const pk = pc.pacote || {}; const out: any[] = []; rawFrete = [];
  for (const s of (pc.correios && pc.correios.servicos) || []) {
    const q = `cepOrigem=${so(cepOrigem)}&cepDestino=${so(cepDestino)}`;
    const preco = await correiosGet(`/preco/v1/nacional/${s.codigo}?${q}&psObjeto=${pk.pesoG || 300}&tpObjeto=2&comprimento=${pk.comprimento || 16}&largura=${pk.largura || 11}&altura=${pk.altura || 5}${pc.valorDeclarado ? `&servicosAdicionais=019&vlDeclarado=${r2(valorDeclarado)}` : ""}`);
    const prazo = await correiosGet(`/prazo/v1/nacional/${s.codigo}?${q}`).catch(() => ({}));
    rawFrete.push({ codigo: s.codigo, preco, prazo });
    let valor = num(preco.pcFinal);
    if (pc.freteGratisAcima && valorDeclarado >= num(pc.freteGratisAcima)) valor = 0;
    out.push({ servico: s.nome, codigo: s.codigo, valor: r2(valor), prazoDias: num(prazo.prazoEntrega) || null });
  }
  return out;
}

// ---------- Vindi ----------
async function vindiBase(pc: any) { return pc.vindiAmbiente === "sandbox" ? "https://sandbox-app.vindi.com.br/api/v1" : "https://app.vindi.com.br/api/v1"; }
async function vindi(pc: any, lojaId: string, metodo: string, path: string, body?: any) {
  const key = await segredo("vindi_api_key_" + lojaId); if (!key) throw new Error("Pagamento desta loja ainda não configurado.");
  const r = await fetch((await vindiBase(pc)) + path, { method: metodo, headers: { "Content-Type": "application/json", Authorization: "Basic " + btoa(key + ":") }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("Vindi: " + ((j.errors || []).map((e: any) => e.message).join("; ") || r.status));
  return j;
}
function pixDaBill(bill: any) {
  const ch = (bill && bill.charges && bill.charges[0]) || {}; const f = (ch.last_transaction && ch.last_transaction.gateway_response_fields) || {};
  return { copiaCola: f.qrcode_original_path || f.qrcode || "", qrImagem: f.qrcode_path || "", chargeId: ch.id || null };
}

// ---------- Yapay Intermediador (docs: developers.vindi.com.br/reference/criacao-de-transacoes) ----------
let ipReq = "";
let navReq = "";   // R-417: navegador do cliente (prova para a defesa)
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
  const cli = p.cliente || {}; const env = p.envio || {}; const e = env.endereco || {}; const it = (p.itens || [])[0] || {};
  const tok = await tokenWebhookYapay();
  const corpo: any = { token_account: await yapayToken(p.loja_id), finger_print: fingerprint || undefined,
    customer: { name: cli.nome, email: cli.email, cpf: cli.cpf, contacts: [{ type_contact: "M", number_contact: cli.telefone }],
      addresses: e.cep ? [{ type_address: "D", postal_code: so(e.cep), street: e.logradouro, number: e.numero, completion: e.complemento || "", neighborhood: e.bairro, city: e.cidade, state: e.uf }] : undefined },
    transaction: { order_number: "promo_" + p.numero + "_" + Date.now().toString(36), customer_ip: ipReq || undefined, shipping_price: String(r2(num(p.frete))), shipping_type: env.servico || "Frete", max_split_transaction: String(num(pc.parcelasMax) || 1),
      url_notification: (Deno.env.get("SUPABASE_URL") || "") + "/functions/v1/promo-api?yapay=" + tok },
    transaction_product: [{ description: it.nome || "Promoção", quantity: String(qtdDe(it)), price_unit: String(metodo === "cartao" ? cartaoDe(it.preco) : r2(num(it.preco))) }],
    payment: metodo === "pix" ? { payment_method_id: "27" } : { payment_method_id: String(cartao.metodoId || "3"), split: String(parcelas), card_name: cartao.nome, card_number: so(cartao.numero), card_expdate_month: cartao.mes, card_expdate_year: cartao.ano, card_cvv: cartao.cvv } };
  const r = await fetch(yapayBase(pc) + "/api/v3/transactions/payment", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { erro: yapayErro(j) };
  const t = yapayTx(j); return { t, pay: t.payment || {} };
}
// R-256: status da Yapay — só 6 (Aprovada) é pago; 4/5/87 ainda em análise; 7 Cancelada, 88 Reprovada, 89 Em recuperação = negado; 24 Contestada
const YAPAY_APROVADA = 6; const YAPAY_NEGADA = [7, 88, 89]; const YAPAY_CONTESTADA = 24;
const PAGOS = ["pago", "conferido", "separado", "enviado", "entregue"];
const nomeStatusYapay = (s: number) => ({ 4: "Aguardando pagamento", 5: "Em processamento", 6: "Aprovada", 7: "Cancelada", 24: "Contestada", 87: "Em monitoramento", 88: "Reprovada", 89: "Em recuperação" } as Record<number, string>)[s] || ("código " + s);
// consulta a adquirente e devolve a situação REAL da cobrança atual do pedido (nunca confia no que está gravado)
async function consultarGateway(pc: any, p: any): Promise<{ ok: boolean; aprovado: boolean; negado: boolean; contestado: boolean; texto: string; sid?: number; txId?: any }> {
  const pg = p.pagamento || {};
  try {
    if (pg.gateway === "yapay" && pg.yapayToken) {
      const rr = await yapayConsultar(pc, p.loja_id, pg.yapayToken); if (!rr.ok) return { ok: false, aprovado: false, negado: false, contestado: false, texto: "Yapay não respondeu (" + rr.status + ")" };
      const t = yapayTx(rr.j); const sid = num(t.status_id);
      return { ok: true, aprovado: sid === YAPAY_APROVADA, negado: YAPAY_NEGADA.includes(sid), contestado: sid === YAPAY_CONTESTADA, texto: "Yapay: " + nomeStatusYapay(sid), sid, txId: t.transaction_id };
    }
    if (pg.vindiBillId) {
      const b = await vindi(pc, p.loja_id, "GET", "/bills/" + pg.vindiBillId); const st = String((b.bill || {}).status || "");
      return { ok: true, aprovado: st === "paid", negado: ["canceled", "rejected"].includes(st), contestado: false, texto: "Vindi: " + (st || "sem status") };
    }
    return { ok: false, aprovado: false, negado: false, contestado: false, texto: "sem cobrança na adquirente" };
  } catch (e) { return { ok: false, aprovado: false, negado: false, contestado: false, texto: "falha ao consultar: " + String((e as any)?.message || e).slice(0, 80) }; }
}
const METODO_CARTAO: Record<string, string> = { visa: "3", mastercard: "4", american_express: "5", elo: "16", discover: "15", jcb: "19", aura: "18", hipercard: "20", hiper: "25" };


// ---------- cadastro de clientes (CPF é o principal) ----------
const fmtCpf = (c: string) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
const fmtTel = (d: string) => d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d;
const fmtCep = (c: string) => c.replace(/^(\d{5})(\d{3})$/, "$1-$2");
async function sincronizarCliente(cli: any, env: any, lojaId: string): Promise<string | null> {
  const cpf = so(cli.cpf); const tel = so(cli.telefone).replace(/^55(\d{11})$/, "$1"); const email = String(cli.email || "").toLowerCase();
  const nome = String(cli.nome || "").trim().toUpperCase();
  let achado: any = null;
  { const { data } = await admin.from("clientes_cadastro").select("id,payload").or(`payload->>cpf.eq."${cpf}",payload->>cpf.eq."${fmtCpf(cpf)}"`).limit(5); if (data && data[0]) achado = data[0]; }
  if (!achado) {   // parecido: mesmo e-mail ou telefone, só se o cadastro ainda não tem CPF (CPF diferente = outra pessoa)
    const filtros = [email ? `payload->>email.ilike."${email.replace(/[%,"]/g, "")}"` : "", tel.length >= 10 ? `payload->>telefone.eq."${tel}"` : "", tel.length === 11 ? `payload->>telefone.eq."${fmtTel(tel)}"` : ""].filter(Boolean);
    if (filtros.length) {
      const { data } = await admin.from("clientes_cadastro").select("id,payload").or(filtros.join(",")).limit(10);
      const sem = (data || []).filter((r: any) => !so(r.payload && r.payload.cpf));
      achado = sem.find((r: any) => String(r.payload.nome || "").toUpperCase() === nome) || sem.find((r: any) => String(r.payload.nome || "").toUpperCase().split(" ")[0] === nome.split(" ")[0]) || null;
    }
  }
  // R-217: endereço normal do cadastro = o que o cliente digitou como "seu endereço"; o de entrega (etiqueta dos Correios) fica à parte quando for outro.
  const entrega = (env && env.endereco) || {}; const e = (cli.endereco && cli.endereco.cep) ? cli.endereco : entrega;
  const novo: any = { nome, cpf, email, telefone: tel };
  const blocoCad = (x: any) => ({ cep: fmtCep(so(x.cep)), endereco: String(x.logradouro || "").toUpperCase(), numero: String(x.numero || ""), complemento: String(x.complemento || "").toUpperCase(), bairro: String(x.bairro || "").toUpperCase(), cidade: String(x.cidade || "").toUpperCase(), estado: String(x.uf || "").toUpperCase() });
  if (e.cep) Object.assign(novo, blocoCad(e));
  if (entrega.cep) { const igual = mesmoEnd(e, entrega); novo.entregaMesmo = igual; novo.entrega = igual ? null : blocoCad(entrega); }
  if (achado) {
    const payload = { ...achado.payload, ...novo, lojasImportadas: Array.from(new Set([...(achado.payload.lojasImportadas || []), lojaId])) };
    const { error } = await admin.from("clientes_cadastro").update({ payload, updated_at: new Date().toISOString() }).eq("id", achado.id); if (error) throw error;
    return achado.id;
  }
  const id = "cli_" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  const { error } = await admin.from("clientes_cadastro").insert({ id, payload: { id, ...novo, criadoEm: Date.now(), lojasImportadas: [lojaId], origem: "PROMOÇÃO ONLINE" } }); if (error) throw error;
  return id;
}

// ---------- aviso ao cliente: WhatsApp (API oficial, modelo "via") + e-mail ----------
const linkPedido = (p: any) => "https://vilaca.app/promo?pedido=" + encodeURIComponent(p.token);
const b64Utf8 = (str: string) => { const bytes = new TextEncoder().encode(str); let bin = ""; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]); return btoa(bin); };
async function gmailToken(): Promise<string> {
  const clientId = Deno.env.get("GOOGLE_OAUTH_CLIENT_ID"), clientSecret = Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET"), refreshToken = Deno.env.get("GMAIL_REFRESH_TOKEN");
  if (!clientId || !clientSecret || !refreshToken) throw new Error("Gmail não configurado.");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }) });
  const j = await r.json(); if (!j.access_token) throw new Error("Gmail: sem acesso."); return j.access_token;
}
async function enviarEmail(to: string, assunto: string, html: string, texto: string) {
  const from = Deno.env.get("GMAIL_FROM_EMAIL") || "vilacajoias3@gmail.com"; const b = "alt_" + crypto.randomUUID().replace(/-/g, "");
  const q = (x: string) => x.replace(/(.{76})/g, "$1\r\n");
  const raw = b64Utf8([`From: Vilaça Joias <${from}>`, `To: ${to}`, `Subject: =?UTF-8?B?${b64Utf8(assunto)}?=`, "MIME-Version: 1.0", `Content-Type: multipart/alternative; boundary="${b}"`, "",
    `--${b}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", q(b64Utf8(texto)), `--${b}`, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", q(b64Utf8(html)), `--${b}--`, ""].join("\r\n")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST", headers: { Authorization: "Bearer " + await gmailToken(), "Content-Type": "application/json" }, body: JSON.stringify({ raw }) });
  if (!r.ok) throw new Error("Gmail " + r.status);
}
const esc = (v: any) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" } as any)[c]);
const brl = (v: number) => "R$ " + num(v).toFixed(2).replace(".", ",");
async function notificarCompra(p: any, codigoVia: string, vendaId = "") {
  const cli = p.cliente || {}; const it = (p.itens || [])[0] || {}; const env = p.envio || {}; const pg = p.pagamento || {}; const link = linkPedido(p);
  const cfg = await gestaoConfig(); const loja = (cfg.lojas || []).find((l: any) => l.id === p.loja_id) || {};
  const lojaNome = String(loja.nomePublico || loja.nomeFantasia || "Vilaça Joias").replace(/[.]/g, "");
  const cap = (t: string) => String(t || "").trim().toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
  const primeiro = cap(String(cli.nome || "").split(/\s+/)[0]) || "cliente"; const log: string[] = [];
  try {   // WhatsApp pelo número oficial (fila → disparo-cloud)
    const d = so(cli.telefone); const dd = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
    if (dd.length === 11) {
      // R-253: a MESMA mensagem da venda no PDV (modelo da via), com o link da via da venda (que leva ao acompanhamento do envio)
      const linkVia = vendaId ? "https://vilaca.app/via.html?t=venda&id=" + encodeURIComponent(vendaId) : link;
      const texto = `Olá, ${primeiro}!\n\nAtendimento: nossa equipe · ${lojaNome}.\n\nTodas as informações da sua via podem ser visualizadas pelo link:\n${linkVia}\n\nPara falar com a gente, é só clicar no link:\nhttps://wa.me/5532988307617`;
      const { data: ins, error } = await admin.from("marketing_fila").insert({ tipo: "via", campanha: "PROMOÇÃO ONLINE (API oficial)", cliente_nome: String(cli.nome || "").slice(0, 160), telefone: "55" + dd, texto, loja_id: p.loja_id, criado_por: "PROMOÇÃO ONLINE", dia_criacao: hojeBR(), status: "cloud_fila", registro_tabela: vendaId ? "venda" : "promo", registro_id: vendaId || String(p.id), rotulo: vendaId ? "Venda" : "Compra efetuada", vendedora: "nossa equipe", marcar: null, atualizado_em: new Date().toISOString() }).select("id");
      if (error) throw error;
      const { data: tk } = await admin.from("atendimento_segredos").select("valor").eq("chave", "MARKETING_CRON_TOKEN").maybeSingle();
      if (tk && tk.valor) await fetch((Deno.env.get("SUPABASE_URL") || "") + "/functions/v1/disparo-cloud", { method: "POST", headers: { "Content-Type": "application/json", "x-cron-token": tk.valor }, body: "{}", signal: AbortSignal.timeout(20000) }).catch(() => {});
      log.push("WhatsApp na fila (#" + (ins && ins[0] && ins[0].id) + ")");
    } else log.push("WhatsApp: telefone sem 11 dígitos");
  } catch (e) { log.push("WhatsApp falhou: " + String((e as any)?.message || e).slice(0, 120)); }
  try {   // e-mail com o card do pedido
    const entrega = env.tipo === "correios" ? `${esc(env.servico || "Correios")}${env.prazoDias ? " · até " + env.prazoDias + " dias úteis" : ""}` : "Retirada na loja";
    const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;border:1px solid #e6dccf;border-radius:14px;overflow:hidden"><div style="background:#5b1a2b;color:#fff;padding:18px 20px"><div style="font-size:13px;letter-spacing:1px;opacity:.8">VILAÇA JOIAS</div><div style="font-size:20px;font-weight:bold">Compra efetuada!</div></div><div style="padding:18px 20px;color:#2b2b2b"><p>Olá, ${esc(primeiro)}! Recebemos o seu pedido <b>nº ${esc(p.numero)}</b>.</p><table style="width:100%;font-size:15px"><tr><td>${qtdDe(it) > 1 ? qtdDe(it) + "x " : ""}${esc(it.nome)}</td><td style="text-align:right"><b>${brl(p.subtotal)}</b></td></tr>${num(p.frete) > 0 ? `<tr><td>Frete</td><td style="text-align:right">${brl(p.frete)}</td></tr>` : ""}<tr><td>Total pago${pg.metodo === "cartao" ? " (" + (pg.parcelas || 1) + "x no cartão)" : " (Pix)"}</td><td style="text-align:right"><b>${brl(pg.totalCobrado || p.total)}</b></td></tr><tr><td>Entrega</td><td style="text-align:right">${entrega}</td></tr></table><p style="font-size:14px">Agora o financeiro confere o pagamento, a gente embala e despacha. Você acompanha tudo por aqui:</p><p style="text-align:center"><a href="${esc(link)}" style="background:#5b1a2b;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;display:inline-block">Acompanhar meu pedido</a></p></div></div>`;
    if (cli.email) { await enviarEmail(cli.email, `Compra efetuada — pedido ${p.numero} · Vilaça Joias`, html, `Olá, ${primeiro}! Recebemos o seu pedido nº ${p.numero} (${qtdDe(it) > 1 ? qtdDe(it) + "x " : ""}${it.nome}). Acompanhe: ${link}`); log.push("e-mail enviado"); }
  } catch (e) { log.push("e-mail falhou: " + String((e as any)?.message || e).slice(0, 120)); }
  const { data: atual } = await admin.from("site_pedidos").select("historico").eq("id", p.id).maybeSingle();
  await admin.from("site_pedidos").update({ historico: [...((atual && atual.historico) || p.historico || []), { em: new Date().toISOString(), acao: "Aviso ao cliente: " + log.join(" · ") }], updated_at: new Date().toISOString() }).eq("id", p.id);
}

// ---------- rastreio automático (Correios) ----------
async function atualizarRastreio(p: any) {
  const j = await correiosGet("/srorastro/v1/objetos/" + p.envio.codigoRastreio + "?resultado=T");
  const ev = (((j.objetos || [])[0] || {}).eventos || []).map((e: any) => ({ em: e.dtHrCriado, descricao: e.descricao, local: e.unidade && e.unidade.endereco ? (e.unidade.endereco.cidade + "/" + e.unidade.endereco.uf) : "" }));
  const entregue = ev.some((e: any) => /entregue ao destinat/i.test(e.descricao || ""));
  const evReais = ev.filter((e: any) => !/etiqueta emitida|pr[ée]-?postagem|aguardando postagem/i.test(e.descricao || ""));   // R-343: "etiqueta emitida" NÃO é postagem
  const novoStatus = entregue ? "entregue" : (evReais.length ? "enviado" : p.status);
  // R-281: "postado" vem do rastreio dos Correios; no 1º evento sai UM e-mail à cliente (só e-mail, sem WhatsApp)
  const avisar = !p.envio.emailPostadoEm && evReais.length > 0 && ["pago", "conferido", "separado"].includes(p.status);
  let emailPostadoEm: string | null = null;
  if (avisar) emailPostadoEm = await avisoPostado(p, "https://vilaca.app/promo?pedido=" + encodeURIComponent(p.token));
  await admin.from("site_pedidos").update({ envio: { ...p.envio, eventos: ev, ...(emailPostadoEm ? { emailPostadoEm } : {}) }, status: novoStatus, updated_at: new Date().toISOString() }).eq("id", p.id);
  return { eventos: ev, entregue };
}
async function avisoPostado(p: any, link: string): Promise<string | null> {
  const cli = p.cliente || {}; if (!cli.email) return null;
  const primeiro = String(cli.nome || "").trim().split(/\s+/)[0] || "";
  const rastreio = String((p.envio || {}).codigoRastreio || "");
  const texto = `Olá${primeiro ? ", " + primeiro : ""}! Seu pedido nº ${p.numero} foi postado nos Correios.\nCódigo de rastreio: ${rastreio}\nAcompanhe: ${link}\n\nVilaça Joias`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:480px"><p>Olá${primeiro ? ", <b>" + esc(primeiro) + "</b>" : ""}! Seu pedido nº <b>${esc(p.numero)}</b> foi postado nos Correios.</p><p>Código de rastreio: <b>${esc(rastreio)}</b></p><p><a href="${esc(link)}">Acompanhar meu pedido</a></p><p style="color:#666">Vilaça Joias</p></div>`;
  try { await enviarEmail(String(cli.email), `Seu pedido ${p.numero} foi postado · Vilaça Joias`, html, texto); return new Date().toISOString(); } catch (e) { console.error("email postado", e); return null; }
}

// ---------- estorno no gateway ----------
async function estornarGateway(pc: any, p: any, motivo: string): Promise<{ ok: boolean; erro?: string }> {
  const pg = p.pagamento || {};
  try {
    if (pg.gateway === "yapay") {
      const tk = await yapayToken(p.loja_id);
      const r = await fetch(yapayBase(pc) + "/api/v3/transactions/cancel", { method: "PATCH", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ access_token: tk, token_account: tk, transaction_id: Number(pg.yapayId) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || (j.error_response && Object.keys(j.error_response).length)) return { ok: false, erro: "Yapay: " + yapayErro(j) + " (HTTP " + r.status + ")" };
      return { ok: true };
    }
    if (pg.vindiBillId) {
      const b = await vindi(pc, p.loja_id, "GET", "/bills/" + pg.vindiBillId); const ch = b.bill && b.bill.charges && b.bill.charges[0];
      if (!ch) return { ok: false, erro: "Vindi: cobrança não encontrada." };
      await vindi(pc, p.loja_id, "POST", "/charges/" + ch.id + "/refund", { cancel_bill: true, comments: motivo });
      return { ok: true };
    }
    return { ok: false, erro: "Sem dados do gateway neste pedido." };
  } catch (e) { return { ok: false, erro: String((e as any)?.message || e) }; }
}

// R-240: cancela no gateway o Pix ainda não pago (quando a cliente troca para o cartão)
// R-260: cancela uma transação na Yapay e CONFERE a resposta (antes o resultado era ignorado)
// A API de cancelamento da Vindi Intermediador exige "access_token" (OAuth de parceiro); com o token_account ela responde 422 "Transação inválida ou inexistente".
// Enquanto não houver access_token, o sistema NÃO consegue cancelar/estornar sozinho: vigia a cobrança e ALERTA a diretoria (que cancela no painel).
const YAPAY_CANCELA_API = false;
async function yapayCancelarTx(pc: any, lojaId: string, txId: any): Promise<{ ok: boolean; erro?: string }> {
  if (!YAPAY_CANCELA_API) return { ok: false, erro: "cancelamento automático indisponível na Vindi (precisa access_token) — cancelar/estornar no painel" };
  try {
    const tk = await yapayToken(lojaId);
    const r = await fetch(yapayBase(pc) + "/api/v3/transactions/cancel", { method: "PATCH", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ access_token: tk, token_account: tk, transaction_id: Number(txId) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || (j.error_response && Object.keys(j.error_response).length)) return { ok: false, erro: yapayErro(j) + " (HTTP " + r.status + ")" };
    return { ok: true };
  } catch (e) { return { ok: false, erro: String((e as any)?.message || e).slice(0, 120) }; }
}
// R-260: cancela a cobrança ATUAL do pedido só se ela AINDA NÃO FOI PAGA. Se a adquirente já aprovou, NÃO cancela (seria estorno) e avisa (aprovado:true).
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
  if (pg.vindiBillId) { try { await vindi(pc, p.loja_id, "DELETE", "/bills/" + pg.vindiBillId); return { ok: true }; } catch (e) { return { ok: false, erro: String((e as any)?.message || e).slice(0, 120) }; } }
  return { ok: true };
}
// R-260: uma cobrança da Yapay que NÃO é a atual do pedido (tentativa anterior ou cobrança perdida). Regra: NUNCA cobrar duas vezes.
// aprovada + pedido já pago ou cancelado → estorna na hora; aprovada + pedido não pago → vira o pagamento do pedido; pendente → cancela.
async function tratarCobrancaExtra(pc: any, ped: any, t: any, sid: number, origem: string): Promise<any> {
  const ag = new Date().toISOString(); const pg = ped.pagamento || {}; const txId = String(t.transaction_id || "");
  const metodoTx = num(t.payment && t.payment.payment_method_id) === 27 ? "pix" : "cartao";
  const tent: any[] = [...(pg.tentativas || [])]; let ix = tent.findIndex((x: any) => String(x.yapayId) === txId);
  if (ix < 0) { tent.push({ em: ag, metodo: metodoTx, yapayToken: t.token_transaction || null, yapayId: t.transaction_id, vindiBillId: null, fim: "achada na adquirente (" + origem + ")" }); ix = tent.length - 1; }
  const hist = [...(ped.historico || [])];
  if (sid === YAPAY_APROVADA && ped.status === "cancelado") {
    tent[ix] = { ...tent[ix], final: "aprovada com o pedido CANCELADO — diretoria decide", checadoEm: ag };
    hist.push({ em: ag, por: "SISTEMA", acao: "ALERTA: cobrança " + txId + " APROVADA com o pedido já cancelado — a diretoria precisa decidir: entregar a peça ou estornar no painel da Vindi (" + origem + ")" });
    await admin.from("site_pedidos").update({ pagamento: { ...pg, tentativas: tent, alertaAdquirente: { em: ag, texto: "cobrança " + txId + " aprovada com o pedido CANCELADO — decidir: entregar ou estornar", sid } }, historico: hist, updated_at: ag }).eq("id", ped.id);
    return { ok: true, alerta: true };
  }
  if (sid === YAPAY_APROVADA) {
    if (PAGOS.includes(ped.status)) {
      const c = await yapayCancelarTx(pc, ped.loja_id, txId);
      tent[ix] = { ...tent[ix], final: c.ok ? "aprovada e ESTORNADA (duplicidade)" : "aprovada — ESTORNO FALHOU", checadoEm: ag };
      const motivo = "pedido já pago pela transação " + (pg.yapayId || "?");
      hist.push({ em: ag, por: "SISTEMA", acao: c.ok ? "Cobrança extra (transação " + txId + ") aprovada — " + motivo + " — ESTORNADA automaticamente (" + origem + ")" : "ALERTA: cobrança extra (transação " + txId + ") aprovada (" + motivo + ") e o estorno automático FALHOU: " + c.erro + " — estornar no painel da Vindi" });
      const novoPg: any = { ...pg, tentativas: tent };
      if (!c.ok && !(pg.duplicidade || []).some((d: any) => String(d.transacao) === txId)) novoPg.duplicidade = [...(pg.duplicidade || []), { em: ag, transacao: txId, valor: num(t.payment && t.payment.price_payment) || null, metodo: metodoTx, resolvido: false }];
      await admin.from("site_pedidos").update({ pagamento: novoPg, historico: hist, updated_at: ag }).eq("id", ped.id);
      return { ok: true, duplicada: true, estornada: c.ok };
    }
    // pedido ainda não pago: antes de trocar, confere a cobrança atual (se ela também já aprovou, ela fica e esta é estornada)
    if (pg.yapayId && String(pg.yapayId) !== txId) {
      const c0 = await cancelarCobrancaPendente(pc, ped);
      if (c0.aprovado) {
        await confirmarPago(ped.id, "pagamento atual aprovado (" + origem + ")");
        const { data: atual } = await admin.from("site_pedidos").select("*").eq("id", ped.id).maybeSingle();
        return await tratarCobrancaExtra(pc, atual || ped, t, sid, origem);
      }
      tent.push({ em: ag, metodo: pg.metodo, yapayToken: pg.yapayToken || null, yapayId: pg.yapayId, vindiBillId: pg.vindiBillId || null, fim: "substituída: outra cobrança do pedido foi aprovada", final: c0.ok ? "cancelada pelo sistema" : undefined });
    }
    tent.splice(ix, 1);
    hist.push({ em: ag, por: "SISTEMA", acao: "Cobrança " + txId + " aprovada pela adquirente — passou a ser o pagamento do pedido (" + origem + ")" });
    await admin.from("site_pedidos").update({ pagamento: { ...pg, tentativas: tent.slice(-20), gateway: "yapay", yapayToken: t.token_transaction || pg.yapayToken, yapayId: t.transaction_id, yapayStatus: sid, cartaoRecusado: null, metodo: metodoTx, totalCobrado: metodoTx === "cartao" ? totalCartaoPedido(ped) : num(ped.total) }, historico: hist, updated_at: ag }).eq("id", ped.id);
    if (["reservado", "aguardando_pagamento", "expirado"].includes(ped.status)) return await confirmarPago(ped.id, origem + " (cobrança " + txId + ")");
    return { ok: true };
  }
  if (sid === 7 || YAPAY_NEGADA.includes(sid)) { tent[ix] = { ...tent[ix], final: nomeStatusYapay(sid), checadoEm: ag }; }
  else { const c = await yapayCancelarTx(pc, ped.loja_id, txId); tent[ix] = { ...tent[ix], checadoEm: ag, ...(c.ok ? { final: "cancelada pelo sistema (não era a cobrança do pedido)" } : {}) }; }
  await admin.from("site_pedidos").update({ pagamento: { ...pg, tentativas: tent.slice(-20) } }).eq("id", ped.id);
  return { ok: true, tentativa: sid };
}

// ---------- pagamento confirmado → venda no PDV ----------
async function confirmarPago(pedidoId: string, origem: string) {
  const { data: p } = await admin.from("site_pedidos").update({ status: "pago", updated_at: new Date().toISOString() }).eq("id", pedidoId).in("status", ["reservado", "aguardando_pagamento", "expirado"]).select("*").maybeSingle();
  if (!p) return { ja: true };   // já confirmado antes (webhook repetido)
  const cfg = await gestaoConfig(); const loja = (cfg.lojas || []).find((l: any) => l.id === p.loja_id) || {};
  const ab = String(loja.abreviacao || "EC").toUpperCase();
  const codigoVia = `${String(ab).toUpperCase()}PM${Number(p.numero)}V`, vendaId = "venda_" + crypto.randomUUID().replace(/-/g, "").slice(0, 13);
  const it = (p.itens || [])[0] || {}; const pg = p.pagamento || {}; const env = p.envio || {};
  const formaId = pg.metodo === "pix" ? "pt_pix" : ((cfg.formasPagamento || []).find((f: any) => /^CART/i.test(f.nome || "")) || {}).id || "pt_ms62v6266b21r";
  const qtd = qtdDe(it);
  // R-239: uma linha por peça; o frete único entra no valor da 1ª (soma exata, sem arredondar)
  const itens: any[] = Array.from({ length: qtd }, (_, i) => ({ id: "it_" + vendaId.slice(6) + (i ? "_" + (i + 1) : ""), produto: it.nome, produtoEstoqueId: it.produtoId, quantidade: 1, precoOriginal: num(it.precoCheio) || num(it.preco), valorUnitario: r2(num(it.preco) + (i === 0 ? num(p.frete) : 0)), avulso: false, observacaoItem: "PROMOÇÃO ONLINE #" + p.numero + (qtd > 1 ? " (" + (i + 1) + "/" + qtd + ")" : ""), estoqueConsumidoItem: { [it.produtoId]: 1 } }));
  // R-215: o frete NÃO é item separado — entra no valor da peça (a loja não tem produto "frete"; o valor varia por pedido)
  const cli = p.cliente || {};
  // R-417: sinais de risco (antes de sincronizar o cadastro) — travam a postagem até a loja liberar
  let risco: any = null; try { const mot = await motivosRisco(admin, p); if (mot.length) risco = { em: new Date().toISOString(), motivos: mot }; } catch (e) { console.error("risco", e); }
  let clienteId: string | null = null; try { clienteId = await sincronizarCliente(cli, env, p.loja_id); } catch (e) { console.error("sync cliente", e); }
  const adquirente = pg.gateway === "yapay" ? "Yapay" : "Vindi"; const valorPago = num(pg.totalCobrado) || num(p.total);
  const payload = { id: vendaId, data: hojeBR(), lojaId: p.loja_id, loja: loja.nome || "", status: "ativa", cliente: String(cli.nome || "").toUpperCase(), telefone: cli.telefone || "", cpf: cli.cpf || "",
    codigoVia, criadoEm: Date.now(), criadoPor: "PROMOÇÃO ONLINE", vendedora: "PROMOÇÃO ONLINE", itens, estoqueConsumido: { [it.produtoId]: qtd }, estoqueLojaId: p.loja_id, clienteId: clienteId || undefined, valorTotal: pg.metodo === "cartao" ? (num(pg.totalCobrado) || num(p.total)) : num(p.total), ...(pg.metodo === "cartao" ? { valorAVista: num(p.total), acrescimoCartao: r2((num(pg.totalCobrado) || num(p.total)) - num(p.total)) } : {}), descTotalR: "",
    pagamentos: [{ data: hojeBR(), valor: num(pg.totalCobrado) || num(p.total), ...(pg.metodo === "cartao" ? { valorBase: num(pg.totalCobrado) || num(p.total), noTotal: true } : {}), formaId, parcelas: pg.parcelas || 1, pessoa: "PF", origem: pg.gateway || "vindi", vindiBillId: pg.vindiBillId || null, yapayToken: pg.yapayToken || null }],
    emissaoNota: "sim", lojaNotaId: p.loja_id, numeroNota: "", promoPedidoId: p.id, infoInterna: (String(adquirente || "").toUpperCase() + " — TRANSAÇÃO " + String(pg.yapayId || pg.vindiBillId || "—") + " · PEDIDO DO SITE #" + p.numero),
    ...(env.tipo === "correios" && env.endereco ? { enderecoEntrega: { ...env.endereco, servico: env.servico || "" } } : {}),
    pgConfirmado: { em: new Date().toISOString(), adquirente, metodo: pg.metodo || "", parcelas: pg.parcelas || 1, valor: valorPago, transacao: String(pg.yapayId || pg.vindiBillId || "") },
    historico: [{ em: new Date().toISOString(), por: "PROMOÇÃO ONLINE", acao: `Venda criada pela promoção online (pedido #${p.numero}, ${origem}) — via ${codigoVia}` },
      { em: new Date().toISOString(), por: adquirente.toUpperCase(), acao: `PG — Pagamento confirmado e autorizado pela adquirente (${adquirente}): ${pg.metodo === "cartao" ? "cartão " + (pg.parcelas || 1) + "x" : "Pix"} — R$ ${valorPago.toFixed(2).replace(".", ",")}${pg.yapayId || pg.vindiBillId ? " — transação " + (pg.yapayId || pg.vindiBillId) : ""}` }] };
  const { error: ev } = await admin.from("vendas_pdv").insert({ id: vendaId, payload }); if (ev) throw ev;
  await admin.rpc("registrar_movimento_estoque", { p_produto_id: it.produtoId, p_loja_id: p.loja_id, p_tipo_movimento: "venda", p_quantidade: -qtd, p_usuario: "PROMOÇÃO ONLINE", p_referencia_id: vendaId, p_observacao: "Promoção online #" + p.numero });
  await admin.from("estoque_reservas").update({ status: "baixada", updated_at: new Date().toISOString() }).eq("origem_tipo", "promo").eq("origem_id", String(p.id)).eq("status", "ativa");
  const hist = [...(p.historico || []), { em: new Date().toISOString(), acao: `Pago (${pg.metodo || ""}) — venda ${codigoVia} no PDV` }, ...(risco ? [{ em: risco.em, por: "SISTEMA", acao: "PEDIDO TRAVADO para conferência antes de postar: " + risco.motivos.join("; ") }] : [])];
  const envio = env.tipo === "retirada" ? { ...env, codigoRetirada: String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000))   /* R-438: sorteio forte */ } : env;
  await admin.from("site_pedidos").update({ historico: hist, envio, pagamento: { ...pg, pagoEm: new Date().toISOString(), vendaId, codigoVia, clienteId, ...(risco ? { risco } : {}) }, updated_at: new Date().toISOString() }).eq("id", p.id);
  try { await notificarCompra({ ...p, envio }, codigoVia, vendaId); } catch (e) { console.error("aviso compra", e); }
  return { ok: true, codigoVia };
}

// ---------- R-242: lembretes de pagamento (10 min · 1 h · 12 h) e cancelamento automático (13 h) ----------
const LEMBRETE_PASSOS_MIN = [10, 60, 720];   // depois de reservar
const CANCELAR_APOS_MIN = 780;               // 13 h sem pagar → cancela
let ultimoProcLembretes = 0;
const horaBR = () => new Date(Date.now() - 3 * 3600e3).getUTCHours();
async function pagoNoGateway(pc: any, p: any): Promise<boolean> {   // confere direto no gateway antes de expirar/cancelar (não perde pagamento atrasado)
  try {
    const pg = p.pagamento || {};
    if (pg.gateway === "yapay" && pg.yapayToken) { const rr = await yapayConsultar(pc, p.loja_id, pg.yapayToken); return num(yapayTx(rr.j).status_id) === 6; }
    if (pg.vindiBillId) { const b = await vindi(pc, p.loja_id, "GET", "/bills/" + pg.vindiBillId); return !!(b.bill && b.bill.status === "paid"); }
  } catch (_e) { /* sem resposta: trata como não pago, o aviso do gateway ainda confirma depois */ }
  return false;
}
// o prazo de pagamento vencido vira "expirado" e a peça volta para o estoque (antes só acontecia quando outra cliente reservava)
async function expirarVencidos() {
  const { data } = await admin.from("site_pedidos").select("id,loja_id,status,pagamento,historico").eq("origem", "promo").in("status", ["reservado", "aguardando_pagamento"]).limit(300);
  // R-256: cartão em análise na adquirente ganha 2 h de folga antes de expirar (a peça fica reservada enquanto o banco decide)
  const ids = (data || []).filter((x: any) => { const pg = x.pagamento || {}; if (!pg.expiraEm) return false; const analise = pg.metodo === "cartao" && !pg.cartaoRecusado && (pg.yapayId || pg.vindiBillId); return new Date(pg.expiraEm).getTime() + (analise ? 2 * 3600e3 : 0) < Date.now(); }).map((x: any) => x.id);
  if (!ids.length) return 0;
  // R-260: ao vencer a reserva a cobrança MORRE na adquirente (o QR Code/Pix antigo não pode mais ser pago). Se já foi paga, confirma em vez de expirar.
  const pc = await promoConfig(); const expirar: string[] = [];
  for (const id of ids) {
    const x = (data || []).find((y: any) => y.id === id); const pg = (x && x.pagamento) || {};
    if (!x || !(pg.yapayId || pg.vindiBillId)) { expirar.push(id); continue; }
    let c: any = { ok: false, erro: "sem resposta" }; try { c = await cancelarCobrancaPendente(pc, x); } catch (_e) { /* tenta de novo na próxima volta */ }
    if (c.aprovado) { try { await confirmarPago(id, "pagamento achado ao vencer a reserva"); } catch (e) { console.error("confirmar ao expirar", e); } continue; }
    expirar.push(id);
    await admin.from("site_pedidos").update({ pagamento: { ...pg, cobrancaEncerrada: c.ok ? new Date().toISOString() : null }, historico: [...(x.historico || []), { em: new Date().toISOString(), por: "SISTEMA", acao: c.ok ? "Reserva vencida — cobrança " + (pg.yapayId || pg.vindiBillId) + " cancelada na adquirente (o Pix/QR antigo não vale mais)" : "Reserva vencida — cobrança " + (pg.yapayId || pg.vindiBillId) + " segue aberta na Vindi e fica VIGIADA (se for paga, o sistema confirma no mesmo pedido; se o pedido já tiver sido pago de outro jeito, alerta de duplicidade)" }] }).eq("id", id);
  }
  if (!expirar.length) return 0;
  const agora = new Date().toISOString();
  await admin.from("site_pedidos").update({ status: "expirado", updated_at: agora }).in("id", expirar).in("status", ["reservado", "aguardando_pagamento"]);
  await admin.from("estoque_reservas").update({ status: "liberada", updated_at: agora }).eq("origem_tipo", "promo").eq("status", "ativa").in("origem_id", expirar.map(String));
  return expirar.length;
}
function textoLembrete(p: any, passo: number, ainda: boolean, restam: number, nomeLoja: string, link: string) {
  const cli = p.cliente || {}; const cap = (t: string) => String(t || "").trim().toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
  const primeiro = cap(String(cli.nome || "").split(/\s+/)[0]) || "cliente"; const it = (p.itens || [])[0] || {};
  const peca = (qtdDe(it) > 1 ? qtdDe(it) + "x " : "") + (it.nome || "sua peça");
  const ultimo = passo === LEMBRETE_PASSOS_MIN[LEMBRETE_PASSOS_MIN.length - 1];
  const ate = ainda && p.pagamento && p.pagamento.expiraEm ? new Date(p.pagamento.expiraEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "";
  const corpo = ainda
    ? `Seu pedido nº ${p.numero} (${peca}) está reservado e pronto — só falta o pagamento, que é pelo Pix na hora. A reserva vale até ${ate}. Pague por aqui: ${link}`
    : `Seu pedido nº ${p.numero} (${peca}) ficou pronto, só faltou o pagamento, e o tempo da reserva acabou. A promoção ainda tem ${restam} peça(s): continue de onde parou pelo link, sem digitar nada de novo (pague só pelo link, nunca dois códigos): ${link}`;
  const fim = (ultimo ? " Este é o último aviso: depois disso o pedido é cancelado." : "") + " Se você já pagou, pode desconsiderar esta mensagem.";
  return { primeiro, corpo: corpo + fim, assunto: ainda ? `Seu pedido ${p.numero} está pronto — falta só o pagamento` : `Sua peça da promoção ainda pode ser sua — pedido ${p.numero}`, nomeLoja };
}
async function enviarLembrete(p: any, t: any, link: string, restam: number, ainda: boolean) {
  const cli = p.cliente || {}; const log: string[] = [];
  try {   // WhatsApp pelo número oficial: modelo aprovado "chamar_cliente" (texto livre); fila → disparo-cloud
    const d = so(cli.telefone); const dd = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
    if (dd.length === 11) {
      const texto = t.corpo + "\n\n—\nnossa equipe · " + String(t.nomeLoja || "Vilaça Joias");
      const { error } = await admin.from("marketing_fila").insert({ tipo: "via", campanha: "PROMOÇÃO ONLINE — lembrete de pagamento", cliente_nome: String(cli.nome || "").slice(0, 160), telefone: "55" + dd, texto, loja_id: p.loja_id, criado_por: "PROMOÇÃO ONLINE", dia_criacao: hojeBR(), status: "cloud_fila", registro_tabela: "chamar_cliente", registro_id: String(p.id), rotulo: "Lembrete de pagamento", vendedora: "nossa equipe", marcar: null, atualizado_em: new Date().toISOString() });
      if (error) throw error;
      const { data: tk } = await admin.from("atendimento_segredos").select("valor").eq("chave", "MARKETING_CRON_TOKEN").maybeSingle();
      if (tk && tk.valor) await fetch((Deno.env.get("SUPABASE_URL") || "") + "/functions/v1/disparo-cloud", { method: "POST", headers: { "Content-Type": "application/json", "x-cron-token": tk.valor }, body: "{}", signal: AbortSignal.timeout(20000) }).catch(() => {});
      log.push("WhatsApp na fila");
    } else log.push("WhatsApp: telefone sem 11 dígitos");
  } catch (e) { log.push("WhatsApp falhou: " + String((e as any)?.message || e).slice(0, 100)); }
  try {
    if (cli.email) {
      const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;border:1px solid #e6dccf;border-radius:14px;overflow:hidden"><div style="background:#5b1a2b;color:#fff;padding:18px 20px"><div style="font-size:13px;letter-spacing:1px;opacity:.8">VILAÇA JOIAS</div><div style="font-size:20px;font-weight:bold">${ainda ? "Falta só o pagamento" : "Sua peça ainda pode ser sua"}</div></div><div style="padding:18px 20px;color:#2b2b2b"><p>Olá, ${esc(t.primeiro)}!</p><p>${esc(t.corpo.replace(link, "").trim())}</p><p style="text-align:center"><a href="${esc(link)}" style="background:#5b1a2b;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;display:inline-block">${ainda ? "Pagar com Pix" : "Continuar meu pedido"}</a></p></div></div>`;
      await enviarEmail(cli.email, t.assunto + " · Vilaça Joias", html, t.corpo); log.push("e-mail enviado");
    }
  } catch (e) { log.push("e-mail falhou: " + String((e as any)?.message || e).slice(0, 100)); }
  return log.join(" · ");
}
// R-253: PÓS-VENDA no dia em que o pedido fica ENTREGUE (Correios ou retirada) — mesmo modelo do pós-venda das vendas/pedidos
// (pos_venda_garantia, com o botão "Avaliar no Google" da loja). Só 8h–21h (Brasília); uma vez por pedido; não manda se houve estorno.
async function processarPosVenda() {
  const h = horaBR(); if (h < 8 || h >= 21) return 0;
  const { data } = await admin.from("site_pedidos").select("id,numero,cliente,loja_id,pagamento,historico,status").eq("origem", "promo").eq("status", "entregue").gte("updated_at", new Date(Date.now() - 30 * 86400e3).toISOString()).limit(100);
  const lista = (data || []).filter((p: any) => { const pg = p.pagamento || {}; return !pg.posVendaEm && pg.vendaId && !pg.estorno; });
  if (!lista.length) return 0;
  const cfg = await gestaoConfig(); let n = 0;
  const cap = (t: string) => String(t || "").trim().toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
  for (const p of lista) {
    const pg = p.pagamento || {}; const agora = new Date().toISOString();
    const { data: got } = await admin.from("site_pedidos").update({ pagamento: { ...pg, posVendaEm: agora } }).eq("id", p.id).is("pagamento->>posVendaEm", null).select("id");
    if (!got || !got.length) continue;   // outra execução já pegou
    const cli = p.cliente || {}; const d = so(cli.telefone); const dd = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
    let log = "";
    if (dd.length === 11) {
      const l = (cfg.lojas || []).find((x: any) => x.id === p.loja_id) || {}; const lojaNome = String(l.nomePublico || l.nomeFantasia || l.nome || "Vilaça Joias").replace(/[.]/g, "");
      const texto = `Olá, ${cap(String(cli.nome || "").split(/\s+/)[0]) || "cliente"}! 💛\n\nAqui é da ${lojaNome}. A sua joia chegou e queremos saber: está tudo certo? Se precisar de qualquer ajuste, limpeza ou tiver alguma dúvida, estamos à disposição.\n\nObrigado por escolher a Vilaça Joias!\n\nPara falar com a gente, é só clicar no link:\nhttps://wa.me/5532988307617`;
      const { error } = await admin.from("marketing_fila").insert({ tipo: "via", campanha: "PROMOÇÃO ONLINE — pós-venda", cliente_nome: String(cli.nome || "").slice(0, 160), telefone: "55" + dd, texto, loja_id: p.loja_id, criado_por: "PROMOÇÃO ONLINE", dia_criacao: hojeBR(), status: "cloud_fila", registro_tabela: "posvenda", registro_id: String(pg.vendaId), rotulo: "Pós-venda", vendedora: "nossa equipe", marcar: { tabela: "vendas_pdv", chave: "posvenda", posVenda: true }, atualizado_em: agora });
      log = error ? "falhou: " + String(error.message || error).slice(0, 100) : "WhatsApp na fila"; if (!error) n++;
    } else log = "telefone sem 11 dígitos";
    await admin.from("site_pedidos").update({ historico: [...(p.historico || []), { em: agora, por: "SISTEMA", acao: "Pós-venda (entregue): " + log }] }).eq("id", p.id);
  }
  if (n) { try { const { data: tk } = await admin.from("atendimento_segredos").select("valor").eq("chave", "MARKETING_CRON_TOKEN").maybeSingle(); if (tk && tk.valor) await fetch((Deno.env.get("SUPABASE_URL") || "") + "/functions/v1/disparo-cloud", { method: "POST", headers: { "Content-Type": "application/json", "x-cron-token": tk.valor }, body: "{}", signal: AbortSignal.timeout(20000) }).catch(() => {}); } catch (_e) { /* a fila sai no próximo disparo */ } }
  return n;
}
// R-255/R-256: cartão recusado pela adquirente — a reserva continua (ou vira "expirado" se já venceu); o pedido NUNCA é cancelado por recusa de cartão
async function registrarRecusaCartao(pedidoId: string, texto: string) {
  const { data: pr } = await admin.from("site_pedidos").select("status,pagamento,historico").eq("id", pedidoId).maybeSingle(); if (!pr || !["reservado", "aguardando_pagamento"].includes(pr.status)) return false;
  const pgr = pr.pagamento || {}; const ag = new Date().toISOString(); const viva = pgr.expiraEm && new Date(pgr.expiraEm).getTime() > Date.now();
  { const tc: any[] = pgr.tentativasCartao || []; if (tc.length) pgr.tentativasCartao = tc.map((t: any, i: number) => i === tc.length - 1 && t.resultado === "enviado" ? { ...t, resultado: "recusado" } : t); }   // R-417
  await admin.from("site_pedidos").update({ status: viva ? "reservado" : "expirado", pagamento: { ...pgr, cartaoRecusado: ag }, historico: [...(pr.historico || []), { em: ag, por: "SISTEMA", acao: "Cartão não aprovado (" + texto + ") — " + (viva ? "reserva mantida, cliente pode tentar de novo" : "reserva já vencida: pedido pode ser continuado") }], updated_at: ag }).eq("id", pedidoId);
  if (!viva) await admin.from("estoque_reservas").update({ status: "liberada", updated_at: ag }).eq("origem_tipo", "promo").eq("origem_id", String(pedidoId)).eq("status", "ativa");
  return true;
}
async function cancelarPorPixNegado(p: any) {
  await admin.from("site_pedidos").update({ status: "cancelado", updated_at: new Date().toISOString() }).eq("id", p.id).in("status", ["reservado", "aguardando_pagamento"]);
  await admin.from("estoque_reservas").update({ status: "liberada", updated_at: new Date().toISOString() }).eq("origem_tipo", "promo").eq("origem_id", String(p.id)).eq("status", "ativa");
}
// R-256: CONFERÊNCIA PERIÓDICA na adquirente (não confia só no aviso dela):
// (a) pedidos aguardando pagamento → aprovado vira pago; negado vira recusa (cartão) ou cancela (Pix);
// (b) pedidos pagos ainda não postados → se a adquirente mudou (cancelada, reprovada, contestada) marca ALERTA e trava etiqueta/postagem.
async function conferirAdquirente() {
  const pc = await promoConfig(); const out: any = { pendentes: 0, aprovados: 0, negados: 0, alertas: 0 };
  const { data: pend } = await admin.from("site_pedidos").select("*").eq("origem", "promo").eq("status", "aguardando_pagamento").gte("updated_at", new Date(Date.now() - 48 * 3600e3).toISOString()).limit(30);
  for (const p of pend || []) {
    const pg = p.pagamento || {}; if (!(pg.yapayToken || pg.vindiBillId)) continue;
    if (pg.adqConferidoEm && Date.now() - new Date(pg.adqConferidoEm).getTime() < 90e3) continue;
    const g = await consultarGateway(pc, p); out.pendentes++;
    if (!g.ok) continue;
    if (g.aprovado) { await confirmarPago(p.id, "conferência periódica na adquirente"); out.aprovados++; continue; }
    if (g.negado) { out.negados++; if (pg.metodo === "cartao") await registrarRecusaCartao(p.id, g.texto); else await cancelarPorPixNegado(p); continue; }
    await admin.from("site_pedidos").update({ pagamento: { ...pg, adqConferidoEm: new Date().toISOString(), adqStatus: g.texto } }).eq("id", p.id);
  }
  // R-260 (a2): varre as TENTATIVAS antigas de cada pedido — aprovada depois = estorna (ou vira o pagamento); pendente = cancela (o QR antigo morre)
  (out as any).duplicadas = 0; (out as any).canceladas = 0; let consultas = 0;
  const { data: comTent } = await admin.from("site_pedidos").select("*").eq("origem", "promo").not("pagamento->tentativas", "is", null).gte("created_at", new Date(Date.now() - 4 * 86400e3).toISOString()).order("updated_at", { ascending: true }).limit(80);
  for (const p of comTent || []) {
    if (consultas >= 25) break;
    const pg = p.pagamento || {}; const tent: any[] = [...(pg.tentativas || [])]; let mudou = false, tratou = false;
    for (let i = 0; i < tent.length && consultas < 25; i++) {
      const x = tent[i]; if (!x || !x.yapayToken || x.final || String(x.yapayId) === String(pg.yapayId)) continue;
      if (x.checadoEm && Date.now() - new Date(x.checadoEm).getTime() < 30 * 60e3) continue;
      consultas++; const rr = await yapayConsultar(pc, p.loja_id, x.yapayToken).catch(() => ({ ok: false, j: {} } as any)); if (!rr.ok) continue;
      const t = yapayTx(rr.j); const sid = num(t.status_id);
      if (sid === YAPAY_APROVADA) { await tratarCobrancaExtra(pc, p, { ...t, token_transaction: x.yapayToken }, sid, "conferência periódica"); (out as any).duplicadas++; tratou = true; break; }
      if (sid === 7 || YAPAY_NEGADA.includes(sid)) { tent[i] = { ...x, final: nomeStatusYapay(sid), checadoEm: new Date().toISOString() }; mudou = true; continue; }
      const c = await yapayCancelarTx(pc, p.loja_id, x.yapayId); tent[i] = { ...x, checadoEm: new Date().toISOString(), ...(c.ok ? { final: "cancelada pelo sistema (não era a cobrança do pedido)" } : {}) }; mudou = true; if (c.ok) (out as any).canceladas++;
    }
    if (mudou && !tratou) await admin.from("site_pedidos").update({ pagamento: { ...pg, tentativas: tent } }).eq("id", p.id).eq("updated_at", p.updated_at);
  }
  // R-260 (a3): pedido EXPIRADO ou CANCELADO com cobrança ainda viva na adquirente → aprovada: confirma (expirado) ou estorna (cancelado); pendente: cancela
  const { data: mortos } = await admin.from("site_pedidos").select("*").eq("origem", "promo").in("status", ["expirado", "cancelado"]).is("pagamento->>cobrancaEncerrada", null).not("pagamento->>yapayToken", "is", null).gte("created_at", new Date(Date.now() - 4 * 86400e3).toISOString()).limit(60);
  for (const p of mortos || []) {
    if (consultas >= 40) break; const pg = p.pagamento || {}; if (pg.estorno) continue;
    if (pg.adqConferidoEm && Date.now() - new Date(pg.adqConferidoEm).getTime() < 30 * 60e3) continue;
    consultas++; const rr = await yapayConsultar(pc, p.loja_id, pg.yapayToken).catch(() => ({ ok: false, j: {} } as any)); if (!rr.ok) continue;
    const t = yapayTx(rr.j); const sid = num(t.status_id); const ag = new Date().toISOString();
    if (sid === YAPAY_APROVADA) {
      if (p.status === "expirado") { await confirmarPago(p.id, "conferência periódica (pago depois de vencer a reserva)"); (out as any).aprovados++; continue; }
      if (!pg.alertaAdquirente) await admin.from("site_pedidos").update({ pagamento: { ...pg, adqConferidoEm: ag, alertaAdquirente: { em: ag, texto: "cobrança " + pg.yapayId + " aprovada com o pedido CANCELADO — decidir: entregar ou estornar", sid } }, historico: [...(p.historico || []), { em: ag, por: "SISTEMA", acao: "ALERTA: cobrança " + pg.yapayId + " APROVADA com o pedido cancelado — diretoria decide: entregar a peça ou estornar no painel" }], updated_at: ag }).eq("id", p.id);
      else await admin.from("site_pedidos").update({ pagamento: { ...pg, adqConferidoEm: ag } }).eq("id", p.id);
      (out as any).alertas++; continue;
    }
    let fim = "";
    if (sid === 7 || YAPAY_NEGADA.includes(sid)) fim = nomeStatusYapay(sid);
    else { const c = await yapayCancelarTx(pc, p.loja_id, pg.yapayId); if (c.ok) { fim = "cancelada pelo sistema"; (out as any).canceladas++; } }
    await admin.from("site_pedidos").update({ pagamento: { ...pg, adqConferidoEm: ag, ...(fim ? { cobrancaEncerrada: ag } : {}) } }).eq("id", p.id).eq("updated_at", p.updated_at);
  }
  const { data: pagos } = await admin.from("site_pedidos").select("*").eq("origem", "promo").in("status", ["pago", "conferido", "separado"]).gte("updated_at", new Date(Date.now() - 60 * 86400e3).toISOString()).limit(40);
  for (const p of pagos || []) {
    const pg = p.pagamento || {}; if (!(pg.yapayToken || pg.vindiBillId) || pg.estorno) continue;
    if (pg.adqConferidoEm && Date.now() - new Date(pg.adqConferidoEm).getTime() < 30 * 60e3) continue;   // a cada 30 min por pedido
    const g = await consultarGateway(pc, p); if (!g.ok) continue;
    const ag = new Date().toISOString(); const hist = p.historico || [];
    if (!g.aprovado) {
      const alerta = { em: ag, texto: g.texto, sid: g.sid ?? null };
      await admin.from("site_pedidos").update({ pagamento: { ...pg, adqConferidoEm: ag, adqStatus: g.texto, alertaAdquirente: alerta }, historico: pg.alertaAdquirente && pg.alertaAdquirente.texto === g.texto ? hist : [...hist, { em: ag, por: "SISTEMA", acao: "ALERTA: a adquirente mudou o pagamento para \"" + g.texto + "\" — NÃO POSTAR até a diretoria resolver" }], updated_at: ag }).eq("id", p.id);
      out.alertas++;
    } else {
      const { alertaAdquirente: _a, ...semAlerta } = pg;
      await admin.from("site_pedidos").update({ pagamento: { ...semAlerta, adqConferidoEm: ag, adqStatus: g.texto }, historico: pg.alertaAdquirente ? [...hist, { em: ag, por: "SISTEMA", acao: "Adquirente voltou a confirmar o pagamento (" + g.texto + ") — alerta retirado" }] : hist }).eq("id", p.id);
    }
  }
  // R-417: depois de postado/entregue o aviso da adquirente pode não chegar — confere 1x por dia, por 180 dias, as duas lojas on line
  const { data: idos } = await admin.from("site_pedidos").select("*").in("origem", ["promo", "online"]).in("status", ["enviado", "entregue"]).eq("pagamento->>metodo", "cartao").gte("created_at", new Date(Date.now() - 180 * 86400e3).toISOString()).order("pagamento->>adqConferidoEm", { ascending: true, nullsFirst: true }).limit(25);
  for (const p of idos || []) {
    const pg = p.pagamento || {}; if (!(pg.yapayToken || pg.vindiBillId) || pg.estorno) continue;
    if (pg.adqConferidoEm && Date.now() - new Date(pg.adqConferidoEm).getTime() < 24 * 3600e3) continue;
    const g = await consultarGateway(pc, p); if (!g.ok) continue;
    const ag = new Date().toISOString();
    if (g.negado || g.contestado) {
      const novo = !pg.alertaAdquirente || pg.alertaAdquirente.texto !== g.texto;
      await admin.from("site_pedidos").update({ pagamento: { ...pg, adqConferidoEm: ag, adqStatus: g.texto, alertaAdquirente: novo ? { em: ag, texto: g.texto, sid: g.sid ?? null } : pg.alertaAdquirente }, ...(novo ? { historico: [...(p.historico || []), { em: ag, por: "SISTEMA", acao: "ALERTA DE CONTESTAÇÃO: a adquirente informa \"" + g.texto + "\" em pedido já enviado — montar o dossiê de defesa" }], updated_at: ag } : {}) }).eq("id", p.id);
      if (novo) out.alertas++;
    } else await admin.from("site_pedidos").update({ pagamento: { ...pg, adqConferidoEm: ag, adqStatus: g.texto } }).eq("id", p.id);
  }
  return out;
}
// trava antes de postar/entregar: confere AO VIVO na adquirente
async function pagamentoConfirmadoAoVivo(p: any): Promise<string> {
  const pg = p.pagamento || {}; if (pg.alertaAdquirente) return "Pagamento com ALERTA da adquirente (" + pg.alertaAdquirente.texto + "). Não poste: a diretoria precisa resolver.";
  const trava = textoTrava(pg); if (trava) return trava;   // R-417
  const pc = await promoConfig(); const g = await consultarGateway(pc, p);
  if (!g.ok) return "Não consegui confirmar o pagamento na adquirente agora (" + g.texto + "). Tente de novo em instantes.";
  if (!g.aprovado) { const ag = new Date().toISOString(); await admin.from("site_pedidos").update({ pagamento: { ...pg, adqConferidoEm: ag, adqStatus: g.texto, alertaAdquirente: { em: ag, texto: g.texto, sid: g.sid ?? null } }, historico: [...(p.historico || []), { em: ag, por: "SISTEMA", acao: "ALERTA na hora de postar: adquirente informa \"" + g.texto + "\" — bloqueado" }], updated_at: ag }).eq("id", p.id); return "A adquirente NÃO confirma este pagamento (" + g.texto + "). Bloqueado: não poste."; }
  await admin.from("site_pedidos").update({ pagamento: { ...pg, adqConferidoEm: new Date().toISOString(), adqStatus: g.texto } }).eq("id", p.id);
  return "";
}
async function processarLembretes(forca = false) {
  if (!forca && Date.now() - ultimoProcLembretes < 45000) return { pulado: true };
  ultimoProcLembretes = Date.now();
  const out = { expirados: 0, lembretes: 0, cancelados: 0 };
  out.expirados = await expirarVencidos();
  try { (out as any).posVenda = await processarPosVenda(); } catch (e) { console.error("pós-venda", e); }
  try { (out as any).adquirente = await conferirAdquirente(); } catch (e) { console.error("adquirente", e); }
  try { (out as any).etiquetas = await etiquetasAutomaticas(); } catch (e) { console.error("etiquetas auto", e); }
  const pc = await promoConfig(); const lc = pc.lembretes || {};
  if (lc.ligado === false) return out;
  if (!lc.desde) { pc.lembretes = { ...lc, desde: new Date().toISOString() }; await salvarPromoConfig(pc); lc.desde = pc.lembretes.desde; }   // só pedidos feitos DEPOIS de ligar (nunca retroativo)
  const { data: lista } = await admin.from("site_pedidos").select("*").eq("origem", "promo").in("status", ["reservado", "aguardando_pagamento", "expirado"]).gte("created_at", lc.desde).limit(100);
  const cfg = await gestaoConfig(); let promo: any = null, restam = 0, carregou = false;
  const nomeLojaDe = (p: any) => { const it = (p.itens || [])[0] || {}; const id = LOJAS_INDICACAO.includes(it.indicacao) ? it.indicacao : p.loja_id; const l = (cfg.lojas || []).find((x: any) => x.id === id) || {}; return String(l.nomePublico || l.nomeFantasia || l.nome || "Vilaça Joias").replace(/[.]/g, ""); };
  for (const p of lista || []) {
    const pg = p.pagamento || {}; if (pg.refeito) continue;
    if ((pg.lembretes || {}).parados) continue;   // R-323: lembretes parados (promoção/produto desativado) nunca voltam
    const idade = (Date.now() - new Date(p.created_at).getTime()) / 60000;
    const lem = pg.lembretes || { enviados: {}, pulados: [] };
    const vivo = pg.expiraEm && new Date(pg.expiraEm).getTime() > Date.now() && ["reservado", "aguardando_pagamento"].includes(p.status);   // R-244: pedido retomado com reserva valendo não é cancelado
    if (idade >= CANCELAR_APOS_MIN && !vivo) {   // fim do prazo: confere o gateway, senão cancela
      if (await pagoNoGateway(pc, p)) { await confirmarPago(p.id, "pagamento achado no gateway antes de cancelar"); continue; }
      const agora = new Date().toISOString();
      const { data: ok } = await admin.from("site_pedidos").update({ status: "cancelado", historico: [...(p.historico || []), { em: agora, por: "SISTEMA", acao: "Cancelado automaticamente: sem pagamento em " + Math.round(CANCELAR_APOS_MIN / 60) + " h (lembretes enviados: " + Object.keys(lem.enviados || {}).length + ")" }], updated_at: agora }).eq("id", p.id).in("status", ["reservado", "aguardando_pagamento", "expirado"]).select("id");
      if (ok && ok.length) { await admin.from("estoque_reservas").update({ status: "liberada", updated_at: agora }).eq("origem_tipo", "promo").eq("origem_id", String(p.id)).eq("status", "ativa"); try { await cancelarCobrancaPendente(pc, p); } catch (_e) { /* já vencida no gateway */ } out.cancelados++; }
      continue;
    }
    const vencidos = LEMBRETE_PASSOS_MIN.filter((m) => idade >= m && !(lem.enviados || {})[m] && !(lem.pulados || []).includes(m));
    if (!vencidos.length) continue;
    // R-260: a cliente já comprou em OUTRO pedido feito depois (mesmo CPF) → este pedido foi abandonado: cancela, mata a cobrança e NÃO manda lembrete
    { const cpf = String((p.cliente || {}).cpf || "");
      if (cpf) {
        const { data: outro } = await admin.from("site_pedidos").select("numero").eq("origem", "promo").eq("cliente->>cpf", cpf).in("status", PAGOS).gt("created_at", p.created_at).neq("id", p.id).limit(1);
        if (outro && outro.length) {
          if (await pagoNoGateway(pc, p)) { await confirmarPago(p.id, "pagamento achado antes do lembrete"); continue; }
          let c: any = { ok: true }; try { c = await cancelarCobrancaPendente(pc, p); } catch (_e) { c = { ok: false }; }
          if (c.aprovado) { await confirmarPago(p.id, "pagamento achado antes do lembrete"); continue; }
          const agora = new Date().toISOString();
          const { data: okc } = await admin.from("site_pedidos").update({ status: "cancelado", pagamento: { ...pg, cobrancaEncerrada: c.ok ? agora : null }, historico: [...(p.historico || []), { em: agora, por: "SISTEMA", acao: "Cancelado sem lembrete: a cliente concluiu a compra no pedido #" + outro[0].numero + (c.ok ? " — cobrança antiga cancelada na adquirente" : " — cobrança antiga segue aberta na Vindi e fica vigiada") }], updated_at: agora }).eq("id", p.id).in("status", ["reservado", "aguardando_pagamento", "expirado"]).select("id");
          if (okc && okc.length) await admin.from("estoque_reservas").update({ status: "liberada", updated_at: agora }).eq("origem_tipo", "promo").eq("origem_id", String(p.id)).eq("status", "ativa");
          continue;
        }
      }
      if (await pagoNoGateway(pc, p)) { await confirmarPago(p.id, "pagamento achado antes do lembrete"); continue; }   // nunca lembra quem já pagou
    }
    const h = horaBR(); if (h < 8 || h >= 21) continue;   // sem mensagem de madrugada/noite: espera abrir (8h–21h, Brasília)
    const passo = Math.max(...vencidos);
    if (!carregou) { carregou = true; const chk = await admin.from("promocoes").select("id").limit(1); if (chk.error) return out;   /* R-330: falha passageira do banco não para lembretes para sempre */ promo = await promoAtiva(); if (promo) { const s = await saldos(promo, await lojasHabilitadas(pc)); restam = s.restam; } }
    const it = (p.itens || [])[0] || {};
    // R-323: promoção desativada, encerrada ou outra no lugar (produto desativado por qualquer motivo) → PARA os lembretes de pagamento deste pedido, para sempre
    if (!promo || it.promoId !== promo.id) { await admin.from("site_pedidos").update({ pagamento: { ...pg, lembretes: { ...lem, parados: new Date().toISOString() } } }).eq("id", p.id); continue; }
    const semPeca = !promo || it.promoId !== promo.id || restam <= 0;
    const ainda = pg.expiraEm && new Date(pg.expiraEm).getTime() > Date.now() && ["reservado", "aguardando_pagamento"].includes(p.status);
    // reserva ainda valendo: lembra de pagar; reserva vencida: só vale lembrar se ainda há peça (continuar o mesmo pedido)
    const claim = { ...pg, lembretes: { enviados: { ...(lem.enviados || {}), ...(semPeca && !ainda ? {} : { [passo]: new Date().toISOString() }) }, pulados: Array.from(new Set([...(lem.pulados || []), ...vencidos.filter((m) => m !== passo || (semPeca && !ainda))])) } };
    const { data: got } = await admin.from("site_pedidos").update({ pagamento: claim, updated_at: new Date().toISOString() }).eq("id", p.id).eq("updated_at", p.updated_at).select("id");
    if (!got || !got.length) continue;   // outra execução já pegou este lembrete (nunca envia duas vezes)
    if (semPeca && !ainda) continue;      // sem peça para continuar: não manda nada
    const link = linkPedido(p); const t = textoLembrete(p, passo, !!ainda, restam, nomeLojaDe(p), link);
    const log = await enviarLembrete(p, t, link, restam, !!ainda);
    const { data: at } = await admin.from("site_pedidos").select("historico").eq("id", p.id).maybeSingle();
    await admin.from("site_pedidos").update({ historico: [...((at && at.historico) || []), { em: new Date().toISOString(), por: "SISTEMA", acao: `Lembrete de pagamento (${passo >= 60 ? passo / 60 + " h" : passo + " min"}): ` + log }] }).eq("id", p.id);
    out.lembretes++;
  }
  return out;
}
const dispararLembretes = () => { try { const pr = processarLembretes().catch((e) => console.error("lembretes", e)); const er = (globalThis as any).EdgeRuntime; if (er && er.waitUntil) er.waitUntil(pr); } catch (_e) { /* best-effort */ } };
async function opRefazer(b: any) {   // R-244: pedido expirado CONTINUA no mesmo número (não cria pedido novo); só perde a reserva
  const p = await pedidoPorToken(b.token); if (!p) return { error: "Pedido não encontrado." };
  const pg = p.pagamento || {}; const venceu = ["reservado", "aguardando_pagamento"].includes(p.status) && pg.expiraEm && new Date(pg.expiraEm).getTime() < Date.now();
  if (!(p.status === "expirado" || venceu)) return { error: "Este pedido não pode ser retomado." };
  const pc = await promoConfig();
  if (await pagoNoGateway(pc, p)) { await confirmarPago(p.id, "pagamento achado ao retomar"); return { ok: true, token: p.token, pago: true }; }
  await expirarVencidos();
  const promo = await promoAtiva(); const it = (p.itens || [])[0] || {};
  if (!promo || promo.id !== it.promoId) return { error: "A promoção terminou." };
  const qtd = qtdDe(it); const lojas = await lojasHabilitadas(pc); const s = await saldos(promo, lojas);   // saldo já desconta as reservas dos outros
  if (s.restam < qtd) return { error: s.restam <= 0 ? "Esgotou: outra cliente ficou com a peça." : "Restam só " + s.restam + " peça(s) na promoção." };
  if ((s.porLoja[p.loja_id] || 0) < qtd) return { error: "A peça não está mais disponível para este pedido." };
  const limCpf = Math.max(0, Math.floor(num(pc.limitePorCpf)));
  if (limCpf > 0) { const { data: dc } = await admin.from("site_pedidos").select("itens").eq("origem", "promo").eq("itens->0->>promoId", promo.id).eq("cliente->>cpf", (p.cliente || {}).cpf).not("status", "in", "(expirado,cancelado)"); const jaTem = (dc || []).reduce((x: number, y: any) => x + qtdDe((y.itens || [])[0]), 0); if (jaTem + qtd > limCpf) return { error: "O limite é de " + limCpf + " peça(s) por CPF nesta promoção." }; }
  const agora = new Date().toISOString(); const novaExp = new Date(Date.now() + (num(pc.reservaMin) || 15) * 60000).toISOString();
  // R-260: o Pix/cobrança antigo MORRE na adquirente antes de abrir pagamento novo (se não der para cancelar, não abre outro — nunca duas cobranças vivas)
  if ((pg.yapayId || pg.vindiBillId) && !pg.cobrancaEncerrada) {
    const c = await cancelarCobrancaPendente(pc, p);
    if (c.aprovado) { await confirmarPago(p.id, "pagamento achado ao retomar"); return { ok: true, token: p.token, pago: true }; }
    if (c.ok) pg.cobrancaEncerrada = agora;
  }
  const tentAnt = (pg.yapayId || pg.vindiBillId) ? [{ em: agora, metodo: pg.metodo, yapayToken: pg.yapayToken || null, yapayId: pg.yapayId || null, vindiBillId: pg.vindiBillId || null, pix: pg.metodo === "pix" ? (pg.pix || null) : null, fim: "reserva vencida (pedido retomado)", ...(pg.cobrancaEncerrada ? { final: "cancelada" } : {}) }] : [];
  const pagamento: any = { expiraEm: novaExp, lembretes: pg.lembretes, retomadas: [...(pg.retomadas || []), agora], tentativas: [...(pg.tentativas || []), ...tentAnt].slice(-20) };
  const { data: got } = await admin.from("site_pedidos").update({ status: "reservado", pagamento, historico: [...(p.historico || []), { em: agora, acao: "Retomado pela cliente no mesmo pedido (nova reserva)" }], updated_at: agora }).eq("id", p.id).eq("status", "expirado").select("id");
  if (!got || !got.length) return { ok: true, token: p.token, numero: p.numero };   // já foi retomado (clique duplo)
  await admin.from("estoque_reservas").insert({ produto_id: promo.produto_id, loja_id: p.loja_id, quantidade: qtd, origem_tipo: "promo", origem_id: String(p.id), status: "ativa", usuario: "PROMOÇÃO ONLINE", observacao: "Reserva retomada da promoção #" + p.numero });
  // conferência depois de reservar: se duas clientes disputaram a última peça ao mesmo tempo, volta atrás (nunca vende a mais)
  const { data: us } = await admin.from("site_pedidos").select("itens").eq("origem", "promo").eq("itens->0->>promoId", promo.id).not("status", "in", "(expirado,cancelado)");
  const usados = (us || []).reduce((x: number, y: any) => x + qtdDe((y.itens || [])[0]), 0); const s2 = await saldos(promo, lojas);
  const { data: pr } = await admin.from("produtos_estoque").select("payload").eq("id", promo.produto_id).maybeSingle(); const estLoja = num(((pr && pr.payload && pr.payload.estoquePorLoja) || {})[p.loja_id]);
  const { data: rs } = await admin.from("estoque_reservas").select("quantidade").eq("produto_id", promo.produto_id).eq("loja_id", p.loja_id).eq("status", "ativa"); const resLoja = (rs || []).reduce((x: number, y: any) => x + num(y.quantidade), 0);
  if (usados > num(promo.quantidade_total) || estLoja - resLoja < 0 || s2.restam < 0) {
    await admin.from("site_pedidos").update({ status: "expirado", pagamento: pg, historico: [...(p.historico || []), { em: agora, acao: "Retomada desfeita: a peça acabou na disputa" }], updated_at: new Date().toISOString() }).eq("id", p.id).eq("status", "reservado");
    await admin.from("estoque_reservas").update({ status: "liberada", updated_at: new Date().toISOString() }).eq("origem_tipo", "promo").eq("origem_id", String(p.id)).eq("status", "ativa");
    return { error: "Esgotou: outra cliente ficou com a peça." };
  }
  return { ok: true, token: p.token, numero: p.numero, retomado: true };
}

// ---------- público ----------
async function opVer() {
  dispararLembretes();
  const pc = await promoConfig(); const promo = await promoAtiva();
  if (!promo) return { ok: true, ativa: false };
  const lojas = await lojasHabilitadas(pc); const s = await saldos(promo, lojas); const cfg = await gestaoConfig();
  const nomeLoja = (id: string) => { const l = (cfg.lojas || []).find((x: any) => x.id === id) || {}; return l.nomePublico || l.nomeFantasia || l.nome || id; };
  const comSaldo = lojas.filter((l) => s.porLoja[l] > 0);
  const vendedora = comSaldo[0] || null;
  return { ok: true, ativa: true, promo: { id: promo.id, titulo: promo.titulo, descricao: promo.descricao, precoPromo: num(promo.preco_promo), precoCheio: num(promo.preco_cheio), midias: promo.midias || [], tipo: promo.tipo_provador, fim: promo.fim },
    restam: s.restam, esgotado: s.restam <= 0, envio: !!vendedora, cadastroObrigatorio: pc.cadastroObrigatorio === true,
    limitePecas: Math.max(0, Math.floor(num(pc.limitePorCpf))), maxEnvio: Math.max(0, ...lojas.map((l) => s.porLoja[l] || 0)), maxPedido: MAX_PECAS_PEDIDO,
    indicacoes: indicacoesLista(cfg),
    retirada: comSaldo.filter((l) => l !== LOJA_EC && pc.lojas[l] && pc.lojas[l].retirada).map((l) => ({ id: l, nome: nomeLoja(l), restam: s.porLoja[l] })),
    parcelasMax: num(pc.parcelasMax) || 1, prazoPostagemDias: prazoPostagem(pc), fatorCartao: FATOR_CARTAO, freteGratisAcima: pc.freteGratisAcima || null,
    gateway: vendedora ? (pc.lojas[vendedora].gateway === "yapay" ? "yapay" : "vindi") : "vindi", yapayAmbiente: pc.yapayAmbiente || "producao",
    vindiChavePublica: vendedora && pc.lojas[vendedora].gateway !== "yapay" ? (pc.lojas[vendedora].vindiChavePublica || "") : "", vindiAmbiente: pc.vindiAmbiente || "producao" };
}
async function escolherLojaEnvio(promo: any, pc: any, qtd = 1) { const lojas = await lojasHabilitadas(pc); const s = await saldos(promo, lojas); return lojas.find((l) => s.porLoja[l] >= qtd) || null; }
// R-239: "Quem indicou o link?" — só métrica (não muda o pedido): as 3 lojas + Instagram
const LOJAS_INDICACAO = ["loja_mc", "loja_jb", "loja_jn"];
function indicacoesLista(cfg: any) { const nome = (id: string) => { const l = ((cfg && cfg.lojas) || []).find((x: any) => x.id === id) || {}; return l.nomePublico || l.nomeFantasia || l.nome || id; }; return [...LOJAS_INDICACAO.map((id) => ({ id, nome: String(nome(id)) })), { id: "instagram", nome: "Vi no Instagram" }]; }
async function cepDaLoja(lojaId: string) { const cfg = await gestaoConfig(); const l = (cfg.lojas || []).find((x: any) => x.id === lojaId) || {}; return so(l.cep); }

async function opFrete(b: any) {
  const pc = await promoConfig(); const promo = await promoAtiva(); if (!promo) return { error: "A promoção não está ativa." };
  const qtd = Math.max(1, Math.min(MAX_PECAS_PEDIDO, Math.floor(num(b.qtd)) || 1));
  const loja = await escolherLojaEnvio(promo, pc, qtd); if (!loja) return { error: qtd > 1 ? "Não temos " + qtd + " peças para enviar." : "Esgotado." };
  const cep = so(b.cep); if (cep.length !== 8) return { error: "CEP inválido." };
  const opcoes = await cotarFrete(pc, await cepDaLoja(loja), cep, r2(num(promo.preco_promo) * qtd));   // R-239: frete único (mesmo pacote) até 5 peças
  return { ok: true, opcoes, ...(b.debug === "1" ? { raw: rawFrete } : {}) };
}
function cpfOk(c: string) { if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false; for (const t of [9, 10]) { let s = 0; for (let i = 0; i < t; i++) s += Number(c[i]) * (t + 1 - i); if (((s * 10) % 11) % 10 !== Number(c[t])) return false; } return true; }
// R-219: o nº da nota é UM só valor — o painel da Promoção grava `numeroNota` e o SITE > Pedidos grava `notaFiscal`; aqui os dois sempre andam juntos.
const notaDe = (pg: any) => String((pg && (pg.numeroNota || pg.notaFiscal)) || "");
const endSan = (e: any) => ({ cep: so(e && e.cep), logradouro: txt(e && e.logradouro, 120), numero: txt(e && e.numero, 20), complemento: txt(e && e.complemento, 60), bairro: txt(e && e.bairro, 80), cidade: txt(e && e.cidade, 80), uf: txt(e && e.uf, 2).toUpperCase() });
const mesmoEnd = (a: any, b: any) => !!a && !!b && so(a.cep) === so(b.cep) && String(a.numero || "").trim() === String(b.numero || "").trim() && String(a.complemento || "").trim().toUpperCase() === String(b.complemento || "").trim().toUpperCase();
// R-379: COMPRA REPETIDA — outro pedido do mesmo CPF com a mesma peça (Promoção ou Loja On Line) nas últimas 24 h.
// O site avisa antes de reservar (pedido em aberto → continua nele; já pago → pede confirmação) e o painel marca "Possível compra repetida".
const prodIdsRep = (itens: any[]) => [...new Set((itens || []).map((i: any) => String((i && i.produtoId) || "")).filter(Boolean))];
const contatoRep = (a: any, b: any) => { const ea = String((a && a.email) || "").toLowerCase().trim(), eb = String((b && b.email) || "").toLowerCase().trim(); const ta = so(a && a.telefone).slice(-9), tb = so(b && b.telefone).slice(-9); return (!!ea && ea === eb) || (ta.length === 9 && ta === tb); };
// R-430: teto de pedidos novos por aparelho (IP) em 1 hora — reserva falsa em série segurava o estoque. Se o contador falhar, nunca barra a venda.
async function muitosDoAparelho(nome: string, max: number): Promise<boolean> { if (!ipReq) return false; try { const { data } = await admin.rpc("rl_gerencial_falha", { p_chave: nome + ":" + ipReq, p_janela_seg: 3600 }); return Number(data) > max; } catch (_e) { return false; } }
async function comprasRepetidas(cli: any, produtos: string[], semId: any = null) {
  const out = { pagos: [] as any[], abertos: [] as any[] }; const cpf = so(cli && cli.cpf);
  if (cpf.length !== 11 || !produtos.length) return out;
  const { data } = await admin.from("site_pedidos").select("id,numero,token,origem,status,cliente,itens,pagamento,created_at").eq("cliente->>cpf", cpf).in("origem", ["promo", "online"]).gte("created_at", new Date(Date.now() - 24 * 3600e3).toISOString()).not("status", "in", "(expirado,cancelado)").order("created_at", { ascending: false }).limit(20);
  for (const p of data || []) {
    if (semId && String(p.id) === String(semId)) continue;
    if (!prodIdsRep(p.itens).some((x) => produtos.includes(x))) continue;
    const pg = p.pagamento || {}; const meu = contatoRep(cli, p.cliente);   // o link do outro pedido só volta se o e-mail ou o celular também batem
    const base = { id: p.id, numero: p.numero, origem: p.origem, token: meu ? p.token : null, meu };
    if (PAGOS.includes(p.status)) out.pagos.push({ ...base, pagoEm: pg.pagoEm || p.created_at });
    else if (["reservado", "aguardando_pagamento"].includes(p.status)) {
      const analise = pg.metodo === "cartao" && !pg.cartaoRecusado && (pg.yapayId || pg.vindiBillId);
      if (!(pg.expiraEm && new Date(pg.expiraEm).getTime() < Date.now() && !analise)) out.abertos.push({ ...base, expiraEm: pg.expiraEm || null });
    }
  }
  return out;
}
// R-379: a cliente pediu "fazer um pedido novo" — o pedido em aberto da Promoção é fechado ANTES (nunca duas cobranças vivas). Se já tinha sido pago, confirma.
async function encerrarAbertoPromo(pc: any, id: any): Promise<{ ok: boolean; pago?: boolean; erro?: string }> {
  const { data: p } = await admin.from("site_pedidos").select("*").eq("id", id).maybeSingle();
  if (!p || !["reservado", "aguardando_pagamento"].includes(p.status)) return { ok: true, pago: !!p && PAGOS.includes(p.status) };
  const pg = p.pagamento || {};
  if (pg.yapayId || pg.vindiBillId) {
    let c: any = { ok: false }; try { c = await cancelarCobrancaPendente(pc, p); } catch (_e) { /* abaixo */ }
    if (c.aprovado) { await confirmarPago(p.id, "pagamento achado ao abrir pedido novo"); return { ok: false, pago: true }; }
    if (!c.ok) return { ok: false, erro: "O pagamento do pedido #" + p.numero + " ainda está sendo confirmado pelo banco. Espere a resposta antes de fazer outro pedido." };
  }
  const ag = new Date().toISOString();
  const { data: got } = await admin.from("site_pedidos").update({ status: "cancelado", pagamento: { ...pg, cobrancaEncerrada: (pg.yapayId || pg.vindiBillId) ? ag : (pg.cobrancaEncerrada || null) }, historico: [...(p.historico || []), { em: ag, por: "SISTEMA", acao: "Cancelado: a cliente preferiu fazer um pedido novo (R-379)" }], updated_at: ag }).eq("id", p.id).in("status", ["reservado", "aguardando_pagamento"]).select("id");
  if (got && got.length) await admin.from("estoque_reservas").update({ status: "liberada", updated_at: ag }).eq("origem_tipo", "promo").eq("origem_id", String(p.id)).eq("status", "ativa");
  return { ok: true };
}
// R-379: para o painel — marca os pedidos pagos que têm outro pedido pago do mesmo CPF com a mesma peça (até 24 h de diferença)
async function marcarRepetidas(peds: any[]) {
  const alvo = peds.filter((p: any) => PAGOS.includes(p.status) && so((p.cliente || {}).cpf).length === 11); if (!alvo.length) return;
  const cpfs = [...new Set(alvo.map((p: any) => so(p.cliente.cpf)))];
  const { data } = await admin.from("site_pedidos").select("id,numero,origem,status,cliente,itens,created_at").in("cliente->>cpf", cpfs).in("origem", ["promo", "online"]).in("status", PAGOS).limit(1000);
  for (const p of alvo) {
    const pr = prodIdsRep(p.itens); const t = new Date(p.created_at).getTime();
    const outros = (data || []).filter((o: any) => String(o.id) !== String(p.id) && so((o.cliente || {}).cpf) === so(p.cliente.cpf) && Math.abs(new Date(o.created_at).getTime() - t) <= 24 * 3600e3 && prodIdsRep(o.itens).some((x) => pr.includes(x)));
    if (outros.length) p.repetida = { com: outros.map((o: any) => ({ numero: o.numero, origem: o.origem })), confirmadaPelaCliente: !!((p.envio || {}).repeticaoConfirmada), ok: (p.pagamento || {}).repeticaoOk || null };
  }
}
// R-416: a compra só segue com o cadastro confirmado por código (online-conta compraSalvar)
async function cadastroConfirmado(token: any, cpf: string): Promise<boolean> {
  const t = String(token || ""); if (t.length < 32) return false;
  const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, "0")).join("");
  const { data } = await admin.from("clientes_pend").select("tipo,etapa,dados,usado,expira_em").eq("token_hash", h).maybeSingle();
  return !!(data && !data.usado && data.tipo === "compra" && data.etapa === "ok" && data.dados && data.dados.cpf === cpf && new Date(data.expira_em).getTime() > Date.now());
}
async function contatosProvados(token: any): Promise<any[]> {
  const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(token || ""))))].map((x) => x.toString(16).padStart(2, "0")).join("");
  const { data } = await admin.from("clientes_pend").select("dados").eq("token_hash", h).maybeSingle();
  return ((data && data.dados && data.dados.provados) || []).map((c: any) => ({ tipo: c.tipo, v: c.v }));
}
async function opReservar(b: any) {
  const pc = await promoConfig(); const promo = await promoAtiva(); if (!promo) return { error: "A promoção não está ativa." };
  const c = b.cliente || {}; const telD = so(c.telefone); const telN = ((telD.length === 12 || telD.length === 13) && telD.startsWith("55")) ? telD.slice(2) : telD;   // R-256: "+55" digitado não vai para a adquirente
  const cliente = { nome: txt(c.nome, 120), telefone: telN.slice(0, 11), cpf: so(c.cpf), email: txt(c.email, 120).toLowerCase(), endereco: c.endereco ? endSan(c.endereco) : null as any };   // R-217: endereço do cadastro (normal), separado do de entrega
  if (cliente.nome.split(/\s+/).length < 2) return { error: "Informe o nome completo." };
  if (cliente.telefone.length !== 11 || cliente.telefone[2] !== "9") return { error: "Celular inválido: informe o DDD e o número com o 9 (11 números), ex.: (32) 99999-9999." };   // R-291: sem o 9 os Correios recusam a etiqueta
  if (!cpfOk(cliente.cpf)) return { error: "CPF inválido." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cliente.email)) return { error: "E-mail inválido." };
  if (pc.cadastroObrigatorio === true && !(await cadastroConfirmado(b.cadToken, cliente.cpf))) return { error: "Confirme o seu cadastro para continuar.", precisaCadastro: true };   // R-416
  const qtd = Math.floor(num(b.qtd)) || 1; if (qtd < 1 || qtd > MAX_PECAS_PEDIDO) return { error: "Quantidade inválida (de 1 a " + MAX_PECAS_PEDIDO + " peças)." };
  const limCpf = Math.max(0, Math.floor(num(pc.limitePorCpf))); if (limCpf > 0 && qtd > limCpf) return { error: "O limite é de " + limCpf + " peça(s) por CPF." };
  // R-379: compra repetida — pago nas últimas 24 h pede confirmação; pedido em aberto continua nele (ou é fechado antes do novo)
  let repConf: any = null;
  { const rep = await comprasRepetidas(cliente, [String(promo.produto_id)]);
    // R-430: só o pedido de quem tem o MESMO e-mail ou celular aparece e pode ser fechado — CPF sozinho não revela nem cancela pedido de ninguém
    rep.pagos = rep.pagos.filter((x: any) => x.meu); rep.abertos = rep.abertos.filter((x: any) => x.meu);
    if (rep.pagos.length && !b.confirmarRepeticao) return { repetida: { tipo: "pago", numero: rep.pagos[0].numero, token: rep.pagos[0].token, pagoEm: rep.pagos[0].pagoEm, origem: rep.pagos[0].origem } };
    const abertos = rep.abertos.filter((x: any) => x.origem === "promo");
    if (abertos.length && !b.novoPedido) return { repetida: { tipo: "aberto", numero: abertos[0].numero, token: abertos[0].token, expiraEm: abertos[0].expiraEm, origem: "promo" } };
    for (const a of abertos) { const r = await encerrarAbertoPromo(pc, a.id); if (r.pago) return { repetida: { tipo: "pago", numero: a.numero, token: a.token, pagoEm: new Date().toISOString(), origem: "promo" } }; if (!r.ok) return { error: r.erro || "Não foi possível fechar o pedido em aberto." }; }
    if (rep.pagos.length) repConf = { em: new Date().toISOString(), pedidos: rep.pagos.map((x: any) => x.numero) }; }
  const indic = String(b.indicacao || ""); const cfgInd = await gestaoConfig(); const listaInd = indicacoesLista(cfgInd);
  const indOpc = indic ? listaInd.find((x) => x.id === indic) : { id: "sem", nome: "Não informado" };   // a página nova sempre pergunta; página antiga (em cache) segue comprando
  if (!indOpc) return { error: "Escolha qual loja indicou o link (ou Instagram)." };
  const rec = b.receber || {}; let lojaId: string | null = null; let frete = 0; let envio: any;
  if (rec.tipo === "retirada") {
    lojaId = String(rec.lojaId || "");
    if (lojaId === LOJA_EC || !(pc.lojas && pc.lojas[lojaId] && pc.lojas[lojaId].retirada)) return { error: "Retirada não disponível nesta loja." };
    if (!(await lojasHabilitadas(pc)).includes(lojaId)) return { error: "Esta loja ainda não vende pela promoção." };
    { const sl = await saldos(promo, [lojaId]); if ((sl.porLoja[lojaId] || 0) < qtd) return { error: "Esta loja tem só " + (sl.porLoja[lojaId] || 0) + " peça(s)." }; }
    envio = { tipo: "retirada", lojaRetiradaId: lojaId };
  } else {
    lojaId = await escolherLojaEnvio(promo, pc, qtd); if (!lojaId) return { error: qtd > 1 ? "Não temos " + qtd + " peças para enviar." : "Esgotado." };
    const e = rec.endereco || {}; const cep = so(e.cep); if (cep.length !== 8) return { error: "CEP inválido." };
    const ops = await cotarFrete(pc, await cepDaLoja(lojaId), cep, r2(num(promo.preco_promo) * qtd));
    const op = ops.find((o) => o.codigo === String(rec.servico || "")) || ops[0]; if (!op) return { error: "Frete indisponível para este CEP." };
    frete = op.valor;
    envio = { tipo: "correios", servico: op.servico, codigoServico: op.codigo, prazoDias: op.prazoDias, valor: op.valor,
      endereco: { cep, logradouro: txt(e.logradouro, 120), numero: txt(e.numero, 20), complemento: txt(e.complemento, 60), bairro: txt(e.bairro, 80), cidade: txt(e.cidade, 80), uf: txt(e.uf, 2).toUpperCase() } };
    if (!envio.endereco.logradouro || !envio.endereco.numero || !envio.endereco.cidade || envio.endereco.uf.length !== 2) return { error: "Endereço incompleto." };
  }
  if (pc.cadastroObrigatorio === true) envio.contatoConfirmado = await contatosProvados(b.cadToken);   // R-417: prova para a defesa
  if (repConf) envio.repeticaoConfirmada = repConf;   // R-379: a cliente confirmou que quer comprar de novo
  const { data: prod } = await admin.from("produtos_estoque").select("payload").eq("id", promo.produto_id).maybeSingle();
  const preco = num(promo.preco_promo);
  const subtotal = r2(preco * qtd);
  const itens = [{ promoId: promo.id, produtoId: promo.produto_id, nome: promo.titulo || (prod && prod.payload && prod.payload.nome) || "Peça", preco, precoCheio: num(promo.preco_cheio), quantidade: qtd, indicacao: indOpc.id, indicacaoNome: indOpc.nome }];
  if (await muitosDoAparelho("reserva-promo", 20)) return { error: "Muitos pedidos deste aparelho em pouco tempo. Aguarde alguns minutos e tente de novo." };
  const { data, error } = await admin.rpc("promo_reservar", { p_promo_id: promo.id, p_loja_id: lojaId, p_cpf: cliente.cpf, p_limite_cpf: limCpf, p_minutos: num(pc.reservaMin) || 15, p_qtd: qtd,
    p_pedido: { cliente, itens, subtotal, frete, total: r2(subtotal + frete), envio } });
  if (error) throw error; if (data && data.erro) return { error: data.erro };
  return { ok: true, token: data.token, numero: data.numero, total: r2(subtotal + frete), qtd, expiraEm: data.expiraEm };
}
async function pedidoPorToken(token: string) { const { data } = await admin.from("site_pedidos").select("*").eq("token", String(token || "")).eq("origem", "promo").maybeSingle(); return data; }
async function opPagar(b: any) {
  const p = await pedidoPorToken(b.token); if (!p) return { error: "Pedido não encontrado." };
  if (p.status === "pago") return { ok: true, pago: true };
  if (!["reservado", "aguardando_pagamento"].includes(p.status)) return { error: "Este pedido não pode mais ser pago (" + p.status + ")." };
  if (p.pagamento && p.pagamento.expiraEm && new Date(p.pagamento.expiraEm).getTime() < Date.now()) return { error: "O tempo para pagar acabou. Faça de novo." };
  const pc = await promoConfig(); const metodo = b.metodo === "cartao" ? "cartao" : "pix";
  // R-260: TRAVA — uma cobrança por vez por pedido (clique duplo, duas abas, voltar e pagar de novo)
  const pgT = p.pagamento || {};
  if (pgT.cobrandoEm && Date.now() - new Date(pgT.cobrandoEm).getTime() < 90e3) return { error: "Estamos processando o seu pagamento. Aguarde alguns segundos e atualize a página — não pague de novo." };
  const marca = new Date().toISOString();
  { const { data: trava } = await admin.from("site_pedidos").update({ pagamento: { ...pgT, cobrandoEm: marca }, updated_at: marca }).eq("id", p.id).eq("updated_at", p.updated_at).select("id");
    if (!trava || !trava.length) return { error: "Estamos processando o seu pagamento. Aguarde alguns segundos e atualize a página — não pague de novo." }; }
  try { return await opPagarCobrar(b, p, pc, metodo); }
  finally {   // solta a trava (se ninguém mexeu depois)
    try { const { data: d } = await admin.from("site_pedidos").select("pagamento").eq("id", p.id).maybeSingle(); const pgd = (d && d.pagamento) || {}; if (pgd.cobrandoEm === marca) { const { cobrandoEm: _c, ...resto } = pgd; await admin.from("site_pedidos").update({ pagamento: resto }).eq("id", p.id).eq("pagamento->>cobrandoEm", marca); } } catch (_e) { /* expira sozinha em 90 s */ }
  }
}
async function opPagarCobrar(b: any, p: any, pc: any, metodo: string) {
  const prova = dadosProva({ ...b, metodo }, ipReq, navReq);
  if (metodo === "cartao") {   // R-417: cartão só no nome do comprador e entrega só no endereço do cadastro — antes de mexer em qualquer cobrança
    const barra = regraCartao(p, ((pc.lojas || {})[p.loja_id] || {}).gateway === "yapay" ? (b.cartao || {}).nome : b.cartaoNome);
    if (barra) { await registrarTentativa(admin, p, prova, barra.motivo); return { error: barra.erro, regraCartao: true }; }
  }
  // R-240: o Pix nasce ao reservar. Repetir o pedido de Pix devolve o MESMO código (sem cobrança duplicada); tentar o cartão cancela o Pix pendente.
  let tentativas: any[] = ((p.pagamento || {}).tentativas || []);
  { const pg0 = p.pagamento || {};
    if (metodo === "pix" && p.status === "aguardando_pagamento" && pg0.metodo === "pix" && pg0.pix && (pg0.pix.copiaCola || pg0.pix.qrImagem)) return { ok: true, pago: false, pix: pg0.pix };
    // R-256: NUNCA duas cobranças vivas no mesmo pedido. Antes de cobrar de novo (cartão em análise, Pix pendente, cartão recusado):
    // 1) confere na adquirente — se a anterior já foi aprovada, confirma e não cobra; 2) senão cancela a anterior; 3) guarda a tentativa para reconhecer o aviso dela depois.
    if (p.status === "aguardando_pagamento" && (pg0.yapayId || pg0.vindiBillId)) {
      let fim = pg0.cartaoRecusado ? "recusada pela adquirente" : "cancelada para nova tentativa";
      if (!pg0.cartaoRecusado) {
        const g = await consultarGateway(pc, p);
        if (g.aprovado) { await confirmarPago(p.id, "pagamento achado ao tentar de novo"); return { ok: true, pago: true }; }
        if (!g.ok) return { error: "Não conseguimos confirmar o pagamento anterior agora. Aguarde um instante e tente de novo — assim você não é cobrado duas vezes." };
        if (g.negado) fim = "recusada pela adquirente";
        else {
          // R-260: cartão ainda em análise → NÃO cobra de novo (foi assim que saíram as cobranças em dobro)
          if (pg0.metodo === "cartao") return { error: "Seu cartão ainda está em análise pela operadora. Aguarde a confirmação (normalmente poucos minutos) e atualize a página — não tente de novo para não ser cobrado duas vezes.", emAnalise: true };
          const c = await cancelarCobrancaPendente(pc, p);
          if (c.aprovado) { await confirmarPago(p.id, "pagamento achado ao tentar de novo"); return { ok: true, pago: true }; }
          fim = c.ok ? "cancelada para nova tentativa (confirmado na adquirente)" : "trocada por nova tentativa — continua aberta na Vindi (vigiada: se for paga também, alerta de duplicidade)";
        }
      }
      tentativas = [...tentativas, { em: new Date().toISOString(), metodo: pg0.metodo, yapayToken: pg0.yapayToken || null, yapayId: pg0.yapayId || null, vindiBillId: pg0.vindiBillId || null, pix: pg0.metodo === "pix" ? (pg0.pix || null) : null, fim }].slice(-20);
    } }
  const parcelas = metodo === "cartao" ? Math.max(1, Math.min(num(b.parcelas) || 1, num(pc.parcelasMax) || 1)) : 1;
  const cli = p.cliente || {}; const lojaCfg = (pc.lojas || {})[p.loja_id] || {};
  // R-260: Pix — se este pedido já tem um Pix aberto na Vindi (de antes da troca/retomada), reaproveita o MESMO código em vez de gerar outro
  if (metodo === "pix" && lojaCfg.gateway === "yapay") {
    const ult = [...tentativas].reverse().find((x: any) => x && x.metodo === "pix" && x.yapayToken && x.pix && (x.pix.copiaCola || x.pix.qrImagem) && !x.final);
    if (ult) {
      const rr: any = await yapayConsultar(pc, p.loja_id, ult.yapayToken).catch(() => null); const tx = rr && rr.ok ? yapayTx(rr.j) : null; const sidU = tx ? num(tx.status_id) : -1;
      if (sidU === YAPAY_APROVADA) { const { data: fresco } = await admin.from("site_pedidos").select("*").eq("id", p.id).maybeSingle(); await tratarCobrancaExtra(pc, fresco || p, { ...tx, token_transaction: ult.yapayToken }, sidU, "Pix antigo pago"); return { ok: true, pago: true }; }
      if (sidU === 4) {
        const resto = tentativas.filter((x: any) => x !== ult);
        const pagamentoR = { ...(p.pagamento || {}), gateway: "yapay", metodo: "pix", parcelas: 1, cartaoRecusado: null, tentativas: resto, totalCobrado: num(p.total), yapayToken: ult.yapayToken, yapayId: ult.yapayId, yapayStatus: 4, pix: ult.pix };
        await admin.from("site_pedidos").update({ status: "aguardando_pagamento", pagamento: pagamentoR, updated_at: new Date().toISOString() }).eq("id", p.id);
        return { ok: true, pago: false, pix: ult.pix };
      }
    }
  }
  if (lojaCfg.gateway === "yapay") {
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
    let pagamento: any = { ...(p.pagamento || {}), prova, gateway: "yapay", metodo, parcelas, cartaoRecusado: null, tentativas, totalCobrado: metodo === "cartao" ? totalCartaoPedido(p) : num(p.total), yapayToken: rr.t.token_transaction, yapayId: rr.t.transaction_id, yapayStatus: sid, pix };
    if (metodo === "cartao") pagamento = comTentativa(pagamento, prova, YAPAY_NEGADA.includes(sid) ? "recusado" : "enviado");
    await admin.from("site_pedidos").update({ status: "aguardando_pagamento", pagamento, updated_at: new Date().toISOString() }).eq("id", p.id);
    if (sid === 6) { await confirmarPago(p.id, "yapay aprovado na hora"); return { ok: true, pago: true }; }
    if (metodo === "cartao" && YAPAY_NEGADA.includes(sid)) { await admin.from("site_pedidos").update({ status: "reservado", pagamento: { ...pagamento, cartaoRecusado: new Date().toISOString() }, updated_at: new Date().toISOString() }).eq("id", p.id); return { error: "O cartão foi recusado. Tente outro cartão ou o Pix." }; }
    return { ok: true, pago: false, pix };
  }
  if (!lojaCfg.vindiProdutoId) return { error: "Pagamento desta loja ainda não configurado." };
  const achado = await vindi(pc, p.loja_id, "GET", "/customers?query=" + encodeURIComponent("registry_code:" + cli.cpf));
  let custId = achado.customers && achado.customers[0] && achado.customers[0].id;
  if (!custId) { const c = await vindi(pc, p.loja_id, "POST", "/customers", { name: cli.nome, email: cli.email, registry_code: cli.cpf, code: "cpf_" + cli.cpf, phones: [{ phone_type: "mobile", number: "55" + cli.telefone }] }); custId = c.customer.id; }
  const bill: any = { customer_id: custId, payment_method_code: metodo === "pix" ? "pix" : "credit_card", installments: parcelas, code: "promo_" + p.numero + "_" + Date.now(),
    bill_items: [{ product_id: lojaCfg.vindiProdutoId, amount: metodo === "cartao" ? totalCartaoPedido(p) : num(p.total), description: (qtdDe((p.itens || [])[0]) > 1 ? qtdDe((p.itens || [])[0]) + "x " : "") + (((p.itens || [])[0] || {}).nome || "Promoção") }] };
  if (metodo === "cartao") { if (!b.gatewayToken) return { error: "Cartão não informado." }; bill.payment_profile = { gateway_token: String(b.gatewayToken) }; }
  const r = await vindi(pc, p.loja_id, "POST", "/bills", bill); const bl = r.bill || {};
  const pix = metodo === "pix" ? pixDaBill(bl) : null;
  let pagamento: any = { ...(p.pagamento || {}), prova, metodo, parcelas, cartaoRecusado: null, tentativas, totalCobrado: metodo === "cartao" ? totalCartaoPedido(p) : num(p.total), vindiBillId: bl.id, vindiStatus: bl.status, pix };
  if (metodo === "cartao") pagamento = comTentativa(pagamento, prova, ["canceled", "rejected"].includes(String(bl.status)) ? "recusado" : "enviado");
  await admin.from("site_pedidos").update({ status: "aguardando_pagamento", pagamento, updated_at: new Date().toISOString() }).eq("id", p.id);
  if (bl.status === "paid") { await confirmarPago(p.id, "cartão aprovado na hora"); return { ok: true, pago: true }; }
  if (metodo === "cartao" && ["canceled", "rejected"].includes(String(bl.status))) return { error: "O cartão foi recusado. Tente outro cartão ou o Pix." };
  return { ok: true, pago: false, pix };
}
async function opStatus(b: any) {
  dispararLembretes();
  const p = await pedidoPorToken(b.token); if (!p) return { error: "Pedido não encontrado." };
  const env = p.envio || {}; const pg = p.pagamento || {};
  return { ok: true, prazoPostagemDias: prazoPostagem(await promoConfig()), numero: p.numero, status: p.status, total: num(p.total), frete: num(p.frete), item: ((p.itens || [])[0] || {}).nome, qtd: qtdDe((p.itens || [])[0]), expiraEm: pg.expiraEm, notaNumero: notaDe(pg) || null, notaIncluida: notaIncluida(p) && !pg.estorno, notaArquivo: !!pg.notaPdf, estornado: !!pg.estorno, recusado: !!pg.cartaoRecusado, emAnalise: p.status === "aguardando_pagamento" && pg.metodo === "cartao" && !pg.cartaoRecusado && !!(pg.yapayId || pg.vindiBillId), parcelas: pg.metodo === "cartao" ? (pg.parcelas || 1) : null, pagoComo: pg.metodo || null, totalPago: pg.totalCobrado || null, pix: p.status === "aguardando_pagamento" ? pg.pix : null,
    envio: { tipo: env.tipo, servico: env.servico, prazoDias: env.prazoDias, codigoRastreio: env.codigoRastreio || null, eventos: env.eventos || [], codigoRetirada: ["pago", "conferido", "separado"].includes(p.status) ? env.codigoRetirada || null : null } };
}

// ---------- R-365: cupom (nota + certificados) ----------
// Número do certificado: fixo e derivado do pedido (não precisa gravar nada): G = garantia, O = ouro.
const numCertificado = (p: any, tipo: "G" | "O") => tipo + "-" + String(p.created_at || new Date().toISOString()).slice(0, 4) + "-" + String(Number(p.numero) || 0).padStart(6, "0");
// 17/12 (Felipe): certificado ÚNICO (garantia + ouro) com o MESMO texto do pós-venda enviado ao cliente (modelo pos_venda_garantia_v2, aprovado na Meta)
const TEXTO_GARANTIA = [
  { titulo: "GARANTIA", itens: ["90 dias contra defeitos de fabricação (CDC). Compras online: 7 dias para arrependimento.", "Cobre pedras soltas sem impacto e falhas no fecho ou na solda, com reparo e frete por nossa conta.", "Não cobre mau uso (peças amassadas, riscadas, oxidadas ou quebradas por tração ou impacto)."] },
  { titulo: "CORTESIAS", itens: ["Ajuste de aro de até 3 pontos (1 vez, em até 1 ano) e polimento vitalício. Frete por conta do cliente."] },
  { titulo: "ASSISTÊNCIA", itens: ["Responda a mensagem de pós-venda (WhatsApp) com foto da joia e da nota."] },
];
async function dadosCupom(p: any): Promise<any> {
  const cfg = await gestaoConfig(); const l = (cfg.lojas || []).find((x: any) => x.id === p.loja_id) || {};
  const pg = p.pagamento || {}, env = p.envio || {}, cli = p.cliente || {}, it = (p.itens || [])[0] || {}, qtd = qtdDe(it);
  const ch = so(pg.chaveNFe), nd = pg.notaDados || {};
  let prod: any = {}; try { if (it.produtoId) { const { data: pr } = await admin.from("produtos_estoque").select("payload").eq("id", it.produtoId).maybeSingle(); prod = (pr && pr.payload) || {}; } } catch (_) { /* sem dados da peça: o certificado sai só com o nome */ }
  const nome = String(it.nome || prod.nome || "JOIA"); const metal = String(prod.controleMetal || "").toLowerCase() || (/ouro/i.test(nome) ? "ouro" : /prata/i.test(nome) ? "prata" : "");
  const teorM = (nome + " " + String(prod.nome || "")).match(/(\d{2})\s*K\b/i);
  const e = env.endereco || {}; const sc = ((await promoConfig()) || {}) as any;
  return {
    numero: p.numero, status: p.status, loja: p.loja_id,
    emitente: { razao: String(nd.razao || l.razaoSocial || l.nome || ""), fantasia: String(l.nomePublico || l.nomeFantasia || l.nome || ""), cnpj: so(nd.cnpj) || so(l.cnpj) || (ch ? ch.slice(6, 20) : ""), ie: String(nd.ie || l.inscricaoEstadual || l.ie || ""), uf: String(l.uf || ""), endereco: [l.endereco, l.numero, l.bairro, l.cidade].filter(Boolean).join(", "), telefone: String(l.telefone || "") },
    nota: { numero: notaDe(pg) || (ch ? String(Number(ch.slice(25, 34))) : ""), serie: ch ? String(Number(ch.slice(22, 25))) : "", chave: ch, emissao: nd.dhEmi ? String(nd.dhEmi).slice(0, 10) : "", protocolo: String(nd.protocolo || nd.nProt || ""), temArquivo: !!pg.notaPdf },
    cliente: { nome: String(cli.nome || ""), cpf: so(cli.cpf), telefone: String(cli.telefone || ""), email: String(cli.email || "") },
    entrega: env.tipo === "correios" ? { tipo: "correios", servico: String(env.servico || ""), rastreio: String(env.codigoRastreio || ""), endereco: [e.logradouro, e.numero, e.complemento, e.bairro, e.cidade, e.uf, e.cep].filter(Boolean).join(", ") } : { tipo: "retirada" },
    itens: [{ nome, qtd, unitario: r2(num(it.preco)), total: r2(num(it.preco) * qtd) }], subtotal: r2(num(p.subtotal) || num(it.preco) * qtd), frete: r2(num(p.frete)), total: r2(num(pg.totalCobrado) || num(p.total)),
    pagamento: { metodo: String(pg.metodo || ""), parcelas: Number(pg.parcelas || 1), pagoEm: String(pg.pagoEm || "") },
    peca: { nome, metal, ehOuro: metal === "ouro", teor: teorM ? teorM[1] + "K" : "", pesoG: num(prod.peso) || null, codigo: String(prod.codigoInterno || prod.codigo || "") },
    certificados: { garantia: numCertificado(p, "G") },   // número ÚNICO (garantia + ouro)
    garantia: { dias: Number(sc.garantiaDias || cfg.garantiaDias || 0) || null, secoes: TEXTO_GARANTIA },
  };
}
// cliente: ver nota e certificado só DEPOIS de a nota entrar (número, arquivo ou chave) e com o pedido pago, não estornado
function notaIncluida(p: any) { const pg = p.pagamento || {}; return !!(notaDe(pg) || pg.notaPdf || pg.chaveNFe); }
async function opNotaCliente(b: any) {
  const p = await pedidoPorToken(b.token); if (!p) return { error: "Pedido não encontrado." };
  const pg = p.pagamento || {}; if (!notaIncluida(p) || !["pago", "conferido", "separado", "enviado", "entregue"].includes(p.status) || pg.estorno) return { error: "A nota fiscal ainda não foi incluída." };
  const np = pg.notaPdf; if (!np) return { error: "O arquivo da nota ainda não está disponível. Fale com a loja." };
  const { data: u, error } = await admin.storage.from("promo-notas").createSignedUrl(np.path, 300); if (error) throw error; return { ok: true, url: u.signedUrl, mime: np.mime };
}
async function opCertificadoCliente(b: any) {
  const p = await pedidoPorToken(b.token); if (!p) return { error: "Pedido não encontrado." };
  const pg = p.pagamento || {}; if (!notaIncluida(p) || !["pago", "conferido", "separado", "enviado", "entregue"].includes(p.status) || pg.estorno) return { error: "O certificado fica disponível depois que a nota fiscal é incluída." };
  const d = await dadosCupom(p); return { ok: true, certificado: { numero: p.numero, cliente: d.cliente.nome, peca: d.peca, certificados: d.certificados, garantia: d.garantia, emissao: String(pg.conferidoEm || pg.pagoEm || p.updated_at || "").slice(0, 10), nota: { numero: d.nota.numero }, emitente: d.emitente.fantasia || d.emitente.razao } };
}

// ---------- gestão ----------
async function gerarEtiqueta(p: any, porNome: string): Promise<any> {   // R-264: manual (botão) e automática (5 min após anexar a nota)
    const env = p.envio || {}; if (env.tipo !== "correios") return { error: "Este pedido é de retirada." };
    if (!["conferido", "separado"].includes(p.status)) return { error: p.status === "pago" ? "Antes, o financeiro confere o pagamento e informa o nº da nota (botão Conferir)." : "Só gera etiqueta de pedido conferido." };
    if (env.codigoRastreio) return { ok: true, codigoRastreio: env.codigoRastreio, idPrePostagem: env.idPrePostagem };
    if (!(p.pagamento || {}).chaveNFe) return { error: "Sem a nota fiscal anexada a etiqueta não é gerada. Anexe a nota do pedido: a etiqueta sai sozinha 5 min depois, já com a NF-e." };   // R-265: etiqueta SÓ com a nota anexada (substitui a liberação de 11/12 18:32 da R-264)
    { const bloq = await pagamentoConfirmadoAoVivo(p); if (bloq) return { error: bloq }; }   // R-256: etiqueta só com a adquirente confirmando AO VIVO
    const cfg = await gestaoConfig(); const l = (cfg.lojas || []).find((x: any) => x.id === p.loja_id) || {}; const pc = await promoConfig(); const pk = pc.pacote || {};
    const tel = so(l.telefone), e = env.endereco || {};
    let telC = so((p.cliente || {}).telefone).replace(/^55(\d{11})$/, "$1");
    if (telC.length !== 11) {   // R-291: telefone do pedido sem o 9 → tenta o cadastro do cliente; senão pede para corrigir (os Correios recusam DDD inválido)
      const cpfP = so((p.cliente || {}).cpf);
      const { data: cc } = await admin.from("clientes_cadastro").select("payload").or(`payload->>cpf.eq."${cpfP}",payload->>cpf.eq."${fmtCpf(cpfP)}"`).limit(5);
      const t = (cc || []).map((x: any) => so((x.payload || {}).telefone).replace(/^55(\d{11})$/, "$1")).find((x: string) => x.length === 11 && x[2] === "9");
      if (!t) return { error: "O telefone do pedido tem " + telC.length + " números (faltou o 9?). Use \"Corrigir telefone\" no card do pedido." };
      telC = t; await admin.from("site_pedidos").update({ cliente: { ...(p.cliente || {}), telefone: t }, historico: [...(p.historico || []), { em: new Date().toISOString(), por: porNome, acao: "Telefone do pedido completado pelo cadastro do cliente (" + t + ")" }], updated_at: new Date().toISOString() }).eq("id", p.id);
    }
    const corpo = { idCorreios: await segredo("correios_usuario"),
      remetente: { nome: l.razaoSocial || l.nome, cpfCnpj: so(l.cnpj), dddTelefone: tel.slice(0, 2), telefone: tel.slice(2), endereco: { cep: so(l.cep), logradouro: l.endereco, numero: l.numero, complemento: l.complemento || "", bairro: l.bairro, cidade: l.cidade, uf: l.estado } },
      destinatario: { nome: (p.cliente || {}).nome, cpfCnpj: (p.cliente || {}).cpf, dddCelular: telC.slice(-11, -9), celular: telC.slice(-9), email: (p.cliente || {}).email, endereco: { cep: e.cep, logradouro: e.logradouro, numero: e.numero, complemento: e.complemento, bairro: e.bairro, cidade: e.cidade, uf: e.uf } },
      codigoServico: env.codigoServico, pesoInformado: String(pk.pesoG || 300), codigoFormatoObjetoInformado: "2", alturaInformada: String(pk.altura || 5), larguraInformada: String(pk.largura || 11), comprimentoInformado: String(pk.comprimento || 16),
      cienteObjetoNaoProibido: "1", ...((p.pagamento || {}).chaveNFe ? { chaveNFe: String(p.pagamento.chaveNFe), numeroNotaFiscal: String(notaDe(p.pagamento) || "") } : {}),   // R-264: com a nota anexada vai a NF-e; sem anexo, só a declaração de conteúdo (como antes) numeroCartaoPostagem: await segredo("correios_cartao_postagem"),
      itensDeclaracaoConteudo: [{ conteudo: ((p.itens || [])[0] || {}).nome || "JOIA", quantidade: String(qtdDe((p.itens || [])[0])), valor: String(r2(num(p.subtotal) / qtdDe((p.itens || [])[0]))) }] };
    const t = await correiosToken();
    const r = await fetch("https://api.correios.com.br/prepostagem/v1/prepostagens", { method: "POST", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({})); if (!r.ok || !j.codigoObjeto) return { error: "Correios não gerou a etiqueta: " + JSON.stringify(j.msgs || j).slice(0, 300) };
    const novoEnv = { ...env, codigoRastreio: j.codigoObjeto, idPrePostagem: j.id };
    await admin.from("site_pedidos").update({ envio: novoEnv, status: "separado", historico: [...(p.historico || []), { em: new Date().toISOString(), por: porNome, acao: "Etiqueta gerada — rastreio " + j.codigoObjeto }], updated_at: new Date().toISOString() }).eq("id", p.id);
    return { ok: true, codigoRastreio: j.codigoObjeto, idPrePostagem: j.id };
  }// R-264: chave de acesso da NF-e — 44 dígitos com dígito verificador (módulo 11); CNPJ do emitente nas posições 7-20, nº da nota nas 26-34
function chaveNFeInfo(c: string): { ok: boolean; cnpj?: string; numero?: string; modelo?: string; erro?: string } {
  const d = so(c); if (d.length !== 44) return { ok: false, erro: "a chave tem " + d.length + " números (são 44)" };
  let soma = 0, peso = 2; for (let i = 42; i >= 0; i--) { soma += Number(d[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const r = soma % 11; const dv = r < 2 ? 0 : 11 - r; if (dv !== Number(d[43])) return { ok: false, erro: "dígito verificador da chave não confere (digitação errada?)" };
  return { ok: true, cnpj: d.slice(6, 20), modelo: d.slice(20, 22), numero: String(Number(d.slice(25, 34))) };
}
// liga a chave da nota ao pedido: valida CNPJ da loja e nº da nota; pedido "pago" já fica CONFERIDO com o nº; etiqueta automática 5 min depois
async function ligarChaveNFe(p: any, chave: string, porNome: string): Promise<any> {
  const info = chaveNFeInfo(chave); if (!info.ok) return { error: "Chave da nota inválida: " + info.erro };
  const cfg = await gestaoConfig(); const l = (cfg.lojas || []).find((x: any) => x.id === p.loja_id) || {};
  if (so(l.cnpj) && so(l.cnpj) !== info.cnpj) return { error: "Esta nota é de outro CNPJ (" + info.cnpj + "), não da loja do pedido (" + so(l.cnpj) + ")." };
  const pg = p.pagamento || {}; const notaAtual = notaDe(pg);
  if (notaAtual && String(Number(notaAtual)) !== info.numero) return { error: "A chave é da nota nº " + info.numero + ", mas o pedido está com a nota nº " + notaAtual + ". Confira o arquivo." };
  const { data: dup } = await admin.from("site_pedidos").select("numero").eq("origem", "promo").eq("pagamento->>chaveNFe", so(chave)).neq("id", p.id).limit(1);
  if (dup && dup.length) return { error: "Esta nota já está no pedido #" + dup[0].numero + "." };
  const ag = new Date().toISOString(); const nota = notaAtual || info.numero; const conferir = p.status === "pago";
  if (conferir && pg.vendaId) { const { data: v } = await admin.from("vendas_pdv").select("payload").eq("id", pg.vendaId).maybeSingle(); if (v) await admin.from("vendas_pdv").update({ payload: { ...v.payload, numeroNota: nota, historico: [...(v.payload.historico || []), { em: ag, por: porNome, acao: "Nota fiscal nº " + nota + " (arquivo anexado na promoção)" }] } }).eq("id", pg.vendaId); }
  const auto = (p.envio || {}).tipo === "correios" && !(p.envio || {}).codigoRastreio;
  const novoPg = { ...pg, chaveNFe: so(chave), numeroNota: nota, notaFiscal: nota, ...(conferir ? { conferidoPor: porNome, conferidoEm: ag } : {}), ...(auto ? { etiquetaAutoApos: new Date(Date.now() + 5 * 60e3).toISOString(), etiquetaAutoTentativas: 0 } : {}) };
  await admin.from("site_pedidos").update({ ...(conferir ? { status: "conferido" } : {}), pagamento: novoPg, historico: [...(p.historico || []), { em: ag, por: porNome, acao: "Chave da NF-e ligada ao pedido — nota nº " + nota + (conferir ? " (conferido pelo anexo da nota)" : "") + (auto ? " — etiqueta dos Correios automática em 5 min" : "") }], updated_at: ag }).eq("id", p.id);
  return { ok: true, nota, conferido: conferir, etiquetaAuto: auto };
}
// R-264: gera sozinha a etiqueta dos pedidos com nota anexada há 5 min (roda no cron de 5 min e nas visitas)
async function etiquetasAutomaticas() {
  const { data } = await admin.from("site_pedidos").select("*").eq("origem", "promo").eq("status", "conferido").not("pagamento->>etiquetaAutoApos", "is", null).lte("pagamento->>etiquetaAutoApos", new Date().toISOString()).limit(8);
  let n = 0;
  for (const p of data || []) {
    const env = p.envio || {}; const pg = p.pagamento || {}; if (env.codigoRastreio || env.tipo !== "correios") { await admin.from("site_pedidos").update({ pagamento: { ...pg, etiquetaAutoApos: null } }).eq("id", p.id); continue; }
    const tent = num(pg.etiquetaAutoTentativas) + 1;
    const { data: got } = await admin.from("site_pedidos").update({ pagamento: { ...pg, etiquetaAutoApos: tent >= 3 ? null : new Date(Date.now() + 30 * 60e3).toISOString(), etiquetaAutoTentativas: tent } }).eq("id", p.id).eq("updated_at", p.updated_at).select("*").maybeSingle();
    if (!got) continue;   // outra execução pegou
    const r = await gerarEtiqueta(got, "SISTEMA (automático)").catch((e: any) => ({ error: String(e?.message || e) }));
    if (r && r.ok) { n++; const { data: a } = await admin.from("site_pedidos").select("pagamento").eq("id", p.id).maybeSingle(); const pa = (a && a.pagamento) || {}; await admin.from("site_pedidos").update({ pagamento: { ...pa, etiquetaAutoApos: null } }).eq("id", p.id); }
    else { const { data: a } = await admin.from("site_pedidos").select("historico").eq("id", p.id).maybeSingle(); await admin.from("site_pedidos").update({ historico: [...((a && a.historico) || []), { em: new Date().toISOString(), por: "SISTEMA", acao: "Etiqueta automática NÃO gerada (tentativa " + tent + "/3): " + String((r && r.error) || "erro").slice(0, 200) + (tent >= 3 ? " — gere pelo botão" : " — nova tentativa em 30 min") }] }).eq("id", p.id); }
  }
  return n;
}
async function opAdm(op: string, b: any, user: any) {
  const diretoria = user.nivel === "diretoria";
  if (op === "admRiscoLiberar") {   // R-417: a gestão conferiu com o cliente e libera a postagem
    const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).maybeSingle(); if (!p) return { error: "Pedido não encontrado." };
    const pg = p.pagamento || {}; if (!pg.risco || pg.risco.liberado) return { ok: true };
    const obs = txt(b.obs, 300); if (obs.length < 5) return { error: "Escreva como o pedido foi conferido." };
    const ag = new Date().toISOString();
    await admin.from("site_pedidos").update({ pagamento: { ...pg, risco: { ...pg.risco, liberado: { em: ag, por: user.nome, obs } } }, historico: [...(p.historico || []), { em: ag, por: user.nome, acao: "Pedido travado LIBERADO após conferência: " + obs }], updated_at: ag }).eq("id", p.id);
    return { ok: true };
  }
  if (op === "admInit") {
    const pc = await promoConfig(); const cfg = await gestaoConfig();
    const { data: promos } = await admin.from("promocoes").select("*").order("created_at", { ascending: false }).limit(30);
    const lojas = (cfg.lojas || []).filter((l: any) => l && l.id && l.id !== "loja_of").map((l: any) => ({ id: l.id, nome: l.nomePublico || l.nome, cep: l.cep || "" }));
    return { ok: true, diretoria, config: pc, lojas, promos: promos || [], segredos: await segredosLista(["vindi_api_key_", "yapay_token_", "correios_"]), webhook: (Deno.env.get("SUPABASE_URL") || "") + "/functions/v1/promo-api?vindi=" + (await segredo("vindi_webhook_token") ? "••••" : "(salve as configurações)") };
  }
  if (op === "admProdutos") {
    const q = txt(b.q, 60); if (q.length < 2) return { ok: true, itens: [] };
    const { data } = await admin.from("produtos_estoque").select("id,payload").or(`payload->>nome.ilike.%${q.replace(/[%,()]/g, "")}%,payload->>codigoInterno.ilike.%${q.replace(/[%,()]/g, "")}%`).limit(20);
    return { ok: true, itens: (data || []).map((r: any) => ({ id: r.id, nome: r.payload.nome, codigo: r.payload.codigoInterno || "", preco: num(r.payload.precoVenda), fotos: r.payload.fotos || [], estoque: r.payload.estoquePorLoja || {} })) };
  }
  if (op === "admSalvarPromo") {
    const p = b.promo || {}; const id = txt(p.id, 40) || "promo_" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    if (!p.produto_id || !(num(p.preco_promo) > 0) || !(num(p.quantidade_total) >= 1)) return { error: "Escolha a peça, o preço da promoção e a quantidade." };
    const row = { id, produto_id: txt(p.produto_id, 80), titulo: txt(p.titulo, 120), descricao: txt(p.descricao, 1000), preco_promo: r2(num(p.preco_promo)), preco_cheio: p.preco_cheio ? r2(num(p.preco_cheio)) : null,
      quantidade_total: Math.floor(num(p.quantidade_total)), midias: Array.isArray(p.midias) ? p.midias.filter((m: any) => m && /^https:\/\//.test(m.url)).slice(0, 12) : [],
      tipo_provador: txt(p.tipo_provador, 20) || null, inicio: p.inicio || null, fim: p.fim || null, criado_por: user.nome, updated_at: new Date().toISOString() };
    const { error } = await admin.from("promocoes").upsert(row); if (error) throw error; return { ok: true, id };
  }
  if (op === "admLigar") {
    const id = txt(b.id, 40);
    if (b.ativa) { await admin.from("promocoes").update({ ativa: false }).neq("id", id).eq("ativa", true); }
    const { error } = await admin.from("promocoes").update({ ativa: !!b.ativa, updated_at: new Date().toISOString() }).eq("id", id); if (error) throw error; return { ok: true };
  }
  if (op === "admUpload") {
    const mime = txt(b.mime, 40); if (!/^(image\/(jpeg|png|webp)|video\/(mp4|webm|quicktime))$/.test(mime)) return { error: "Formato não aceito (foto JPG/PNG/WEBP ou vídeo MP4)." };
    const bin = Uint8Array.from(atob(String(b.base64 || "")), (c) => c.charCodeAt(0)); if (bin.length > 30 * 1024 * 1024) return { error: "Arquivo maior que 30 MB." };
    const nome = crypto.randomUUID() + "." + (mime.split("/")[1].replace("quicktime", "mov").replace("jpeg", "jpg"));
    const { error } = await admin.storage.from("promocoes").upload(nome, bin, { contentType: mime }); if (error) throw error;
    return { ok: true, url: admin.storage.from("promocoes").getPublicUrl(nome).data.publicUrl, tipo: mime.startsWith("video") ? "video" : "foto" };
  }
  if (op === "admChave") {
    const atual = await promoConfig(); await salvarPromoConfig({ ...atual, ligada: !!b.ligada }); return { ok: true, ligada: !!b.ligada };
  }
  if (op === "admConfig") {
    const atual = await promoConfig(); const n = b.config || {};
    const lojas: any = {};
    for (const [id, l] of Object.entries<any>(n.lojas || atual.lojas || {})) {
      const ant = (atual.lojas || {})[id] || {};
      const querVender = !!l.vende;
      const gateway = l.gateway === "yapay" ? "yapay" : "vindi";
      if (querVender && gateway === "yapay" && !ant.yapayTestadoEm) return { error: "Antes de ligar a venda em " + id + ", clique em Testar Yapay dessa loja." };
      if (querVender && gateway === "vindi" && !ant.vindiTestadoEm) return { error: "Antes de ligar a venda em " + id + ", teste a conexão da Vindi dessa loja." };
      lojas[id] = { ...ant, gateway, vende: querVender, retirada: id === LOJA_EC ? false : !!l.retirada, vindiChavePublica: txt(l.vindiChavePublica ?? ant.vindiChavePublica, 200) };
    }
    const nova = { ...atual, lojas, cadastroObrigatorio: n.cadastroObrigatorio === undefined ? atual.cadastroObrigatorio === true : !!n.cadastroObrigatorio, parcelasMax: Math.max(1, Math.min(12, num(n.parcelasMax) || 1)), freteGratisAcima: n.freteGratisAcima ? num(n.freteGratisAcima) : null,
      lembretes: { ...(atual.lembretes || {}), ligado: n.lembretesLigado === undefined ? (atual.lembretes || {}).ligado !== false : !!n.lembretesLigado },
      prazoPostagemDias: n.prazoPostagemDias === undefined || n.prazoPostagemDias === "" ? prazoPostagem(atual) : prazoPostagem({ prazoPostagemDias: n.prazoPostagemDias }), limitePorCpf: Math.max(0, Math.floor(num(n.limitePorCpf))), reservaMin: Math.max(5, Math.min(60, num(n.reservaMin) || 15)),
      pacote: { pesoG: num(n.pacote && n.pacote.pesoG) || 300, comprimento: num(n.pacote && n.pacote.comprimento) || 16, largura: num(n.pacote && n.pacote.largura) || 11, altura: num(n.pacote && n.pacote.altura) || 5 },
      correios: { ...(atual.correios || {}), servicos: Array.isArray(n.correios && n.correios.servicos) ? n.correios.servicos.map((s: any) => ({ nome: txt(s.nome, 20), codigo: so(s.codigo) })).filter((s: any) => s.nome && s.codigo) : (atual.correios || {}).servicos },
      vindiAmbiente: n.vindiAmbiente === "sandbox" ? "sandbox" : "producao", yapayAmbiente: n.yapayAmbiente === "sandbox" ? "sandbox" : "producao" };
    await salvarPromoConfig(nova);
    if (b.segredos && Object.keys(b.segredos).length) {
      if (!diretoria) return { error: "Só a diretoria grava as chaves (Vindi e Correios)." };
      for (const [k, v] of Object.entries<any>(b.segredos)) {
        if (!/^(vindi_api_key_loja_[a-z0-9_]+|yapay_token_loja_[a-z0-9_]+|correios_(usuario|codigo_acesso|cartao_postagem|contrato|dr))$/.test(k) || !String(v || "").trim()) continue;
        await admin.from("site_segredos").upsert({ chave: k, valor: String(v).trim(), updated_at: new Date().toISOString() });
        if (k.startsWith("yapay_token_")) { const id = k.replace("yapay_token_", ""); if (nova.lojas[id]) { nova.lojas[id].yapayTestadoEm = null; if (nova.lojas[id].gateway === "yapay") nova.lojas[id].vende = false; } }
        if (k.startsWith("vindi_api_key_")) { const id = k.replace("vindi_api_key_", ""); if (nova.lojas[id]) { nova.lojas[id].vindiTestadoEm = null; nova.lojas[id].vende = false; } }
      }
      if (!(await segredo("yapay_webhook_token"))) await admin.from("site_segredos").upsert({ chave: "yapay_webhook_token", valor: crypto.randomUUID().replace(/-/g, ""), updated_at: new Date().toISOString() });
      if (!(await segredo("vindi_webhook_token"))) await admin.from("site_segredos").upsert({ chave: "vindi_webhook_token", valor: crypto.randomUUID().replace(/-/g, ""), updated_at: new Date().toISOString() });
      await salvarPromoConfig(nova);
    }
    return { ok: true };
  }
  if (op === "admWebhook") { if (!diretoria) return { error: "Só a diretoria vê o endereço do webhook." }; const base = (Deno.env.get("SUPABASE_URL") || "") + "/functions/v1/promo-api"; return { ok: true, url: base + "?vindi=" + (await segredo("vindi_webhook_token")), urlYapay: base + "?yapay=" + (await tokenWebhookYapay()) }; }
  if (op === "admTestarYapay") {
    const lojaId = txt(b.lojaId, 40); const pc = await promoConfig();
    const rr = await yapayConsultar(pc, lojaId, "teste-conexao-vilaca");
    const msg = yapayErro(rr.j); const invalido = /001001|token/i.test(JSON.stringify((rr.j || {}).error_response || {})) && /invál|invalid|001001/i.test(msg + JSON.stringify((rr.j || {}).error_response || {}));
    if (rr.status === 401 || rr.status === 403 || invalido) return { error: "A Yapay não aceitou o token desta loja (" + (msg || rr.status) + ")." };
    if (rr.status >= 500) return { error: "A Yapay não respondeu (" + rr.status + "). Tente de novo." };
    pc.lojas = pc.lojas || {}; pc.lojas[lojaId] = { ...(pc.lojas[lojaId] || {}), gateway: "yapay", yapayTestadoEm: new Date().toISOString() };
    await salvarPromoConfig(pc);
    return { ok: true, resposta: rr.status, detalhe: msg };
  }
  if (op === "admTestarVindi") {
    const lojaId = txt(b.lojaId, 40); const pc = await promoConfig();
    const pm = await vindi(pc, lojaId, "GET", "/payment_methods"); const codes = (pm.payment_methods || []).filter((m: any) => m.status === "active").map((m: any) => m.code);
    const busca = await vindi(pc, lojaId, "GET", "/products?query=" + encodeURIComponent("code:PROMO-ONLINE"));
    let prodId = busca.products && busca.products[0] && busca.products[0].id;
    if (!prodId) { const c = await vindi(pc, lojaId, "POST", "/products", { name: "Promoção online", code: "PROMO-ONLINE", status: "active", pricing_schema: { price: 1, schema_type: "flat" } }); prodId = c.product.id; }
    pc.lojas = pc.lojas || {}; pc.lojas[lojaId] = { ...(pc.lojas[lojaId] || {}), vindiTestadoEm: new Date().toISOString(), vindiProdutoId: prodId, vindiMetodos: codes };
    await salvarPromoConfig(pc);
    return { ok: true, metodos: codes, pix: codes.includes("pix"), cartao: codes.includes("credit_card") };
  }
  if (op === "admTestarCorreios") { tokenCorreios = null; await correiosToken(); const pc = await promoConfig(); const cep = await cepDaLoja(LOJA_EC); const f = await cotarFrete(pc, cep, cep, 100); return { ok: true, exemplo: f }; }
  if (op === "admPedidos") {
    dispararLembretes();
    const { data } = await admin.from("site_pedidos").select("*").eq("origem", "promo").order("created_at", { ascending: false }).limit(200);
    const ids = [...new Set((data || []).map((p: any) => p.pagamento && p.pagamento.clienteId).filter(Boolean))]; const cad: any = {};   // R-218: cadastro do cliente (endereço normal e da nota) para "ver dados completos"
    if (ids.length) { const { data: cs } = await admin.from("clientes_cadastro").select("id,payload").in("id", ids as string[]); for (const c of cs || []) cad[c.id] = c.payload; }
    const peds: any[] = [];
    for (const p of data || []) {   // R-219: unifica o nº da nota (SITE > Pedidos x Promoção) e leva para a venda do PDV
      let pg = p.pagamento || {}; const n = notaDe(pg);
      if (n && (pg.numeroNota !== n || pg.notaFiscal !== n)) { pg = { ...pg, numeroNota: n, notaFiscal: n }; await admin.from("site_pedidos").update({ pagamento: pg }).eq("id", p.id); }
      if (n && pg.vendaId) { const { data: v } = await admin.from("vendas_pdv").select("payload").eq("id", pg.vendaId).maybeSingle(); if (v && String(v.payload.numeroNota || "") !== n) await admin.from("vendas_pdv").update({ payload: { ...v.payload, numeroNota: n, historico: [...(v.payload.historico || []), { em: new Date().toISOString(), por: "SISTEMA", acao: "Nota fiscal nº " + n + " sincronizada do pedido da Promoção" }] } }).eq("id", pg.vendaId); }
      peds.push({ ...p, pagamento: pg, cadastro: cad[pg.clienteId] || null });
    }
    try { await marcarRepetidas(peds); } catch (e) { console.error("repetidas", String((e as any)?.message || e).slice(0, 80)); }   // R-379
    return { ok: true, pedidos: peds };
  }
  if (op === "admEtiqueta") {
    const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).maybeSingle(); if (!p) return { error: "Pedido não encontrado." };
    return await gerarEtiqueta(p, user.nome);
  }

  if (op === "admEndereco") {   // R-258: corrigir o endereço de entrega (CEP errado) antes da etiqueta — só gestão, tudo no histórico
    const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).maybeSingle(); if (!p) return { error: "Pedido não encontrado." };
    const env = p.envio || {}; if (env.tipo !== "correios") return { error: "Este pedido é de retirada." };
    if (!["pago", "conferido", "separado"].includes(p.status)) return { error: "Só dá para corrigir o endereço de pedido pago que ainda não foi postado (situação: " + p.status + ")." };
    if (env.codigoRastreio) return { error: "A etiqueta já foi gerada (" + env.codigoRastreio + "). Para mudar o endereço agora, fale com a diretoria." };
    const n = endSan(b.endereco || {});
    if (n.cep.length !== 8) return { error: "CEP inválido (8 números)." };
    if (!n.logradouro || !n.numero || !n.bairro || !n.cidade || n.uf.length !== 2) return { error: "Preencha rua, número, bairro, cidade e UF." };
    const pc = await promoConfig(); const it = (p.itens || [])[0] || {};
    let freteNovo: number | null = null; let aviso = "";
    try { const ops = await cotarFrete(pc, await cepDaLoja(p.loja_id), n.cep, r2(num(it.preco) * qtdDe(it))); const op = ops.find((o) => o.codigo === String(env.codigoServico || "")); if (!op) return { error: "Os Correios não atendem este CEP com o serviço " + (env.servico || "") + ". Confira o CEP." }; freteNovo = op.valor; }
    catch (e) { return { error: "Os Correios não aceitaram este CEP: " + String((e as any)?.message || e).slice(0, 160) }; }
    const dif = r2((freteNovo || 0) - num(p.frete)); if (dif !== 0) aviso = "O frete deste CEP é " + brl(freteNovo || 0) + " (a cliente pagou " + brl(num(p.frete)) + "; diferença de " + brl(Math.abs(dif)) + (dif > 0 ? " a mais" : " a menos") + "). Nada foi cobrado nem devolvido.";
    const ag = new Date().toISOString(); const ant = env.endereco || {};
    const txtEnd = (e: any) => [e.logradouro, e.numero, e.complemento, e.bairro, e.cidade, e.uf, e.cep].filter(Boolean).join(", ");
    const rearmar = !!(p.pagamento || {}).chaveNFe;   // R-265: nota já anexada → a etiqueta automática tenta de novo com o endereço certo
    await admin.from("site_pedidos").update({ ...(rearmar ? { pagamento: { ...(p.pagamento || {}), etiquetaAutoApos: new Date(Date.now() + 60e3).toISOString(), etiquetaAutoTentativas: 0 } } : {}), envio: { ...env, endereco: n, enderecosAnteriores: [...(env.enderecosAnteriores || []), { ...ant, trocadoEm: ag, por: user.nome }] }, historico: [...(p.historico || []), { em: ag, por: user.nome, acao: "Endereço de entrega corrigido — de: " + txtEnd(ant) + " — para: " + txtEnd(n) + (aviso ? " — " + aviso : "") }], updated_at: ag }).eq("id", p.id);
    const pg = p.pagamento || {};
    if (pg.vendaId) { const { data: v } = await admin.from("vendas_pdv").select("payload").eq("id", pg.vendaId).maybeSingle(); if (v) await admin.from("vendas_pdv").update({ payload: { ...v.payload, enderecoEntrega: { ...n, servico: env.servico || "" }, historico: [...(v.payload.historico || []), { em: ag, por: user.nome, acao: "Endereço de entrega corrigido no pedido da Promoção: " + txtEnd(n) }] } }).eq("id", pg.vendaId); }
    return { ok: true, aviso, freteNovo };
  }
  if (op === "admTelefone") {   // R-291: corrigir o celular do pedido (faltou o 9) antes da etiqueta — só gestão, tudo no histórico
    const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).maybeSingle(); if (!p) return { error: "Pedido não encontrado." };
    if (["cancelado", "expirado"].includes(p.status)) return { error: "Pedido " + p.status + "." };
    if ((p.envio || {}).codigoRastreio) return { error: "A etiqueta já foi gerada (" + (p.envio || {}).codigoRastreio + ")." };
    const t = so(b.telefone).replace(/^55(\d{11})$/, "$1");
    if (t.length !== 11 || t[2] !== "9") return { error: "Celular inválido: DDD + 9 + 8 números (11 no total), ex.: (32) 99999-9999." };
    const ant = so((p.cliente || {}).telefone); const ag = new Date().toISOString(); const pg0 = p.pagamento || {}; const rearmar = !!pg0.chaveNFe;
    await admin.from("site_pedidos").update({ cliente: { ...(p.cliente || {}), telefone: t }, ...(rearmar ? { pagamento: { ...pg0, etiquetaAutoApos: new Date(Date.now() + 60e3).toISOString(), etiquetaAutoTentativas: 0 } } : {}), historico: [...(p.historico || []), { em: ag, por: user.nome, acao: "Telefone do pedido corrigido: " + ant + " → " + t }], updated_at: ag }).eq("id", p.id);
    if (pg0.vendaId) { const { data: v } = await admin.from("vendas_pdv").select("payload").eq("id", pg0.vendaId).maybeSingle(); if (v) await admin.from("vendas_pdv").update({ payload: { ...v.payload, telefone: t, historico: [...(v.payload.historico || []), { em: ag, por: user.nome, acao: "Telefone corrigido no pedido da Promoção: " + t }] } }).eq("id", pg0.vendaId); }
    return { ok: true };
  }
  if (op === "admRastrear") {
    const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).maybeSingle(); if (!p || !(p.envio || {}).codigoRastreio) return { error: "Sem código de rastreio." };
    return { ok: true, ...(await atualizarRastreio(p)) };
  }
  if (op === "admConferir") {
    const nota = so(txt(b.numeroNota, 40)); if (!nota || nota !== txt(b.numeroNota, 40)) return { error: "Informe o número da nota fiscal (somente números)." };
    const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).maybeSingle(); if (!p) return { error: "Pedido não encontrado." };
    if (!["pago", "conferido"].includes(p.status)) return { error: "Só confere pedido pago (situação atual: " + p.status + ")." };
    const pg = p.pagamento || {};
    if (pg.vendaId) { const { data: v } = await admin.from("vendas_pdv").select("payload").eq("id", pg.vendaId).maybeSingle(); if (v) await admin.from("vendas_pdv").update({ payload: { ...v.payload, numeroNota: nota, historico: [...(v.payload.historico || []), { em: new Date().toISOString(), por: user.nome, acao: "Nota fiscal nº " + nota + " informada (conferência do financeiro)" }] } }).eq("id", pg.vendaId); }
    await admin.from("site_pedidos").update({ status: "conferido", pagamento: { ...pg, numeroNota: nota, notaFiscal: nota, conferidoPor: user.nome, conferidoEm: new Date().toISOString() }, historico: [...(p.historico || []), { em: new Date().toISOString(), por: user.nome, acao: "Conferido pelo financeiro — nota nº " + nota }], updated_at: new Date().toISOString() }).eq("id", p.id);
    return { ok: true };
  }
  if (op === "admRelatorioPostagem") {   // R-262: relatório de postagem com checklist AO VIVO — só sai liberado o que está 100% ok
    const { data } = await admin.from("site_pedidos").select("*").eq("origem", "promo").in("status", ["pago", "conferido", "separado"]).order("numero", { ascending: true }).limit(150);
    const pc = await promoConfig(); const cfg = await gestaoConfig(); const ok: any[] = [], fora: any[] = []; let retiradas = 0, semEtiqueta = 0;
    const nomeLoja = (id: string) => { const l = (cfg.lojas || []).find((x: any) => x.id === id) || {}; return String(l.nomePublico || l.nome || id || ""); };
    for (const p of data || []) {
      const env = p.envio || {}; if (env.tipo !== "correios") { retiradas++; continue; }
      if (!env.codigoRastreio) { semEtiqueta++; continue; }   // sem etiqueta ainda não entra no relatório (só conta)
      const pg = p.pagamento || {}; const e = env.endereco || {}; const it = (p.itens || [])[0] || {}; const qtd = qtdDe(it); const cli = p.cliente || {};
      const checks: any[] = []; const add = (nome: string, passou: boolean, det = "", aviso = false) => checks.push({ nome, ok: passou, det, aviso });
      // 1) pagamento confirmado AO VIVO na adquirente
      let g: any = { ok: false, aprovado: false, texto: "sem consulta" };
      try { g = await consultarGateway(pc, p); } catch (_e) { /* fica sem consulta */ }
      add("Pagamento aprovado na adquirente (conferido agora)", !!(g.ok && g.aprovado), g.texto || "");
      add("Sem estorno / alerta da adquirente", !pg.estorno && !pg.alertaAdquirente, pg.estorno ? "pedido com estorno" : pg.alertaAdquirente ? String(pg.alertaAdquirente.texto || "alerta") : "");
      // 2) venda ativa no PDV com a quantidade certa
      let vendaOk = false, vendaDet = "sem venda no PDV";
      if (pg.vendaId) { const { data: v } = await admin.from("vendas_pdv").select("payload").eq("id", pg.vendaId).maybeSingle(); const vp = (v && v.payload) || {}; const nItens = (vp.itens || []).reduce((x: number, y: any) => x + (num(y.quantidade) || 1), 0);
        vendaOk = !!v && vp.status !== "cancelada" && nItens === qtd; vendaDet = !v ? "venda não encontrada" : vp.status === "cancelada" ? "venda CANCELADA no PDV" : nItens !== qtd ? "venda com " + nItens + " peça(s), pedido com " + qtd : (vp.codigoVia || ""); }
      add("Venda ativa no PDV com a mesma quantidade", vendaOk, vendaDet);
      // 3) nota fiscal
      const nota = notaDe(pg); add("Nota fiscal informada", !!nota, nota ? "nº " + nota : "falta o nº da nota (Conferir)");
      // 4) etiqueta
      add("Etiqueta dos Correios gerada", !!env.codigoRastreio, env.codigoRastreio || "falta gerar a etiqueta");
      // 5) endereço completo
      const endOk = so(e.cep || "").length === 8 && !!e.logradouro && !!e.numero && !!e.cidade && !!e.uf;
      add("Endereço completo (CEP, rua, nº, cidade, UF)", endOk, endOk ? "" : "endereço incompleto — Corrigir endereço");
      // 6) aviso (não trava): cobrança em dobro pendente de estorno
      const dupPend = (pg.duplicidade || []).filter((d: any) => !d.resolvido);
      if (dupPend.length) add("Cobrança em dobro estornada", false, "transação " + dupPend.map((d: any) => d.transacao).join(", ") + " — estornar na Vindi (não impede postar)", true);
      const linha = { id: p.id, numero: p.numero, status: p.status, cliente: cli.nome || "", cpf: cli.cpf ? String(cli.cpf).replace(/^(\d{3})\d{6}(\d{2})$/, "$1.***.***-$2") : "", telefone: cli.telefone || "",
        peca: it.nome || "", qtd, servico: env.servico || "", rastreio: env.codigoRastreio || "", nota, venda: pg.codigoVia || "", loja: nomeLoja(p.loja_id),
        pagamento: (pg.metodo === "cartao" ? "Cartão " + (pg.parcelas || 1) + "x" : "Pix") + " · R$ " + (num(pg.totalCobrado) || num(p.total)).toFixed(2).replace(".", ","), transacao: String(pg.yapayId || pg.vindiBillId || ""), adq: g.texto || "",
        endereco: [e.logradouro, e.numero, e.complemento, e.bairro].filter(Boolean).join(", ") + " — " + [e.cidade, e.uf].filter(Boolean).join("/") + " — CEP " + fmtCep(so(e.cep || "")),
        checks, conferencia: (pg.conferenciaPostagem || null), temNotaArquivo: !!pg.notaPdf };
      (checks.every((c: any) => c.ok || c.aviso) ? ok : fora).push(linha);
    }
    return { ok: true, emitidoEm: new Date().toISOString(), por: user.nome, liberados: ok, bloqueados: fora, retiradas, semEtiqueta };
  }
  if (op === "admNotaPdf") {   // R-263: anexa o PDF (ou foto) da nota fiscal do pedido — bucket PRIVADO promo-notas
    const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).maybeSingle(); if (!p) return { error: "Pedido não encontrado." };
    const mime = txt(b.mime, 40); if (!/^(application\/pdf|image\/(jpeg|png))$/.test(mime)) return { error: "Envie o PDF da nota (ou foto JPG/PNG)." };
    const bin = Uint8Array.from(atob(String(b.base64 || "")), (c) => c.charCodeAt(0)); if (bin.length > 10 * 1024 * 1024) return { error: "Arquivo maior que 10 MB." };
    const path = p.numero + "/" + Date.now() + (mime === "application/pdf" ? ".pdf" : mime === "image/png" ? ".png" : ".jpg");
    const { error } = await admin.storage.from("promo-notas").upload(path, bin, { contentType: mime }); if (error) throw error;
    const ag = new Date().toISOString(); const pg = p.pagamento || {};
    const chave = so(b.chave || "");
    if (chave) { const info = chaveNFeInfo(chave); if (!info.ok) return { error: "Chave da nota inválida: " + info.erro }; }
    const notaPdf = { path, mime, nome: txt(b.nomeArquivo, 120), em: ag, por: user.nome, chave: chave || null };
    await admin.from("site_pedidos").update({ pagamento: { ...pg, notaPdf }, historico: [...(p.historico || []), { em: ag, por: user.nome, acao: (pg.notaPdf ? "Nota fiscal (arquivo) trocada" : "Nota fiscal (arquivo) anexada") + (notaDe(pg) ? " — nota " + notaDe(pg) : "") }], updated_at: ag }).eq("id", p.id);
    if (!chave) return { ok: true, notaPdf, semChave: true };
    const { data: p2 } = await admin.from("site_pedidos").select("*").eq("id", p.id).maybeSingle();
    const lig = await ligarChaveNFe(p2 || p, chave, user.nome); if (lig.error) return { ok: true, notaPdf, aviso: lig.error };
    return { ok: true, notaPdf, ...lig };
  }
  if (op === "admNotaChave") {   // chave digitada à mão (foto ou PDF sem texto)
    const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).maybeSingle(); if (!p) return { error: "Pedido não encontrado." };
    if (!["pago", "conferido", "separado"].includes(p.status)) return { error: "Pedido " + p.status + "." };
    const r = await ligarChaveNFe(p, String(b.chave || ""), user.nome); if (r.error) return r;
    const { data: a } = await admin.from("site_pedidos").select("pagamento").eq("id", p.id).maybeSingle(); const pa = (a && a.pagamento) || {}; if (pa.notaPdf) await admin.from("site_pedidos").update({ pagamento: { ...pa, notaPdf: { ...pa.notaPdf, chave: so(String(b.chave)) } } }).eq("id", p.id);
    return r;
  }
  if (op === "admCupom") {   // R-365: dados do cupom (nota + certificados) para imprimir em 80 mm
    const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).eq("origem", "promo").maybeSingle(); if (!p) return { error: "Pedido não encontrado." };
    if (!["pago", "conferido", "separado", "enviado", "entregue"].includes(p.status)) return { error: "Só pedido pago tem cupom." };
    return { ok: true, cupom: await dadosCupom(p) };
  }
  if (op === "admNotaPdfUrl") {
    const { data: p } = await admin.from("site_pedidos").select("pagamento").eq("id", txt(b.id, 60)).maybeSingle(); const np = p && p.pagamento && p.pagamento.notaPdf; if (!np) return { error: "Este pedido não tem nota anexada." };
    const { data: u, error } = await admin.storage.from("promo-notas").createSignedUrl(np.path, 600); if (error) throw error; return { ok: true, url: u.signedUrl, mime: np.mime };
  }
  if (op === "admNotasFila") {   // notas anexadas de pedidos AINDA NÃO POSTADOS (ao postar, saem da fila sozinhas)
    const { data } = await admin.from("site_pedidos").select("id,numero,origem,status,cliente,pagamento,envio").in("origem", ["promo", "online"]).in("status", ["pago", "conferido", "separado"]).order("numero", { ascending: true }).limit(300);   // R-279: fila única (Promoção + Loja On Line)
    const fila: any[] = []; let semArquivo = 0;
    for (const p of data || []) { const pg = p.pagamento || {}; const np = pg.notaPdf;
      if ((p.envio || {}).danfeNaEtiqueta) continue;   // R-280: etiqueta já saiu com o DANFE embutido
      if (!np) { if (notaDe(pg)) semArquivo++; continue; }
      const { data: u } = await admin.storage.from("promo-notas").createSignedUrl(np.path, 1800);
      fila.push({ id: p.id, numero: p.numero, origem: (p as any).origem || "", status: p.status, cliente: (p.cliente || {}).nome || "", nota: notaDe(pg), rastreio: (p.envio || {}).codigoRastreio || "", mime: np.mime, url: u ? u.signedUrl : "", impressaEm: np.impressaEm || null }); }
    return { ok: true, fila, semArquivo };
  }
  if (op === "admNotasImpressas") {
    const ids: string[] = (b.ids || []).map((x: any) => txt(x, 60)).slice(0, 300); const ag = new Date().toISOString(); let n = 0;
    for (const id of ids) { const { data: p } = await admin.from("site_pedidos").select("pagamento").eq("id", id).maybeSingle(); const pg = (p && p.pagamento) || {}; if (!pg.notaPdf) continue;
      await admin.from("site_pedidos").update({ pagamento: { ...pg, notaPdf: { ...pg.notaPdf, impressaEm: ag, impressaPor: user.nome } } }).eq("id", id); n++; }
    return { ok: true, marcadas: n };
  }
  if (op === "admConferirPostagem") {   // R-262: conferência física na tela (peça/qtd, etiqueta = rastreio, nota na caixa) — reconfere o pagamento AO VIVO antes de gravar
    const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).maybeSingle(); if (!p) return { error: "Pedido não encontrado." };
    if (!["conferido", "separado"].includes(p.status)) return { error: "Este pedido está " + p.status + " — não está na fila de postagem." };
    const env = p.envio || {}; const pg = p.pagamento || {};
    if (!env.codigoRastreio) return { error: "Pedido sem etiqueta." }; if (!notaDe(pg)) return { error: "Pedido sem nota fiscal." };
    const bloq = await pagamentoConfirmadoAoVivo(p); if (bloq) return { error: bloq };
    const { data: p2 } = await admin.from("site_pedidos").select("pagamento,historico").eq("id", p.id).maybeSingle();
    const ag = new Date().toISOString(); const conf = { em: ag, por: user.nome, rastreio: env.codigoRastreio, nota: notaDe(pg) };
    await admin.from("site_pedidos").update({ pagamento: { ...((p2 && p2.pagamento) || pg), conferenciaPostagem: conf }, historico: [...((p2 && p2.historico) || []), { em: ag, por: user.nome, acao: "Conferência para postagem OK: peça e quantidade conferidas, etiqueta " + env.codigoRastreio + " colada, nota " + notaDe(pg) + " na caixa (pagamento reconferido na adquirente)" }], updated_at: ag }).eq("id", p.id);
    return { ok: true, conferencia: conf };
  }
  if (op === "admRepeticaoOk") {   // R-379: a loja falou com a cliente — a compra repetida está certa (ou já foi resolvida); some o alerta
    const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).eq("origem", "promo").maybeSingle(); if (!p) return { error: "Pedido não encontrado." };
    const ag = new Date().toISOString(); const obs = txt(b.obs, 200);
    await admin.from("site_pedidos").update({ pagamento: { ...(p.pagamento || {}), repeticaoOk: { em: ag, por: user.nome, obs } }, historico: [...(p.historico || []), { em: ag, por: user.nome, acao: "Compra repetida conferida com a cliente" + (obs ? ": " + obs : "") }], updated_at: ag }).eq("id", p.id);
    return { ok: true };
  }
  if (op === "admDuplicidadeOk") {   // R-260: diretoria marca que já estornou no painel da Vindi a cobrança em dobro
    if (!diretoria) return { error: "Só a diretoria marca o estorno." };
    const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).maybeSingle(); if (!p) return { error: "Pedido não encontrado." };
    const pg = p.pagamento || {}; const tx = txt(b.transacao, 30); const ag = new Date().toISOString();
    const dup = (pg.duplicidade || []).map((d: any) => String(d.transacao) === tx ? { ...d, resolvido: true, resolvidoEm: ag, resolvidoPor: user.nome } : d);
    await admin.from("site_pedidos").update({ pagamento: { ...pg, duplicidade: dup }, historico: [...(p.historico || []), { em: ag, por: user.nome, acao: "Cobrança em dobro " + tx + " estornada no painel da Vindi (marcado)" }], updated_at: ag }).eq("id", p.id);
    return { ok: true };
  }
  if (op === "admCancelar") {
    const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).maybeSingle(); if (!p) return { error: "Pedido não encontrado." };
    if (["cancelado", "expirado"].includes(p.status)) return { error: "Este pedido já está " + p.status + "." };
    const motivo = txt(b.motivo, 200) || "Cancelamento pelo painel"; const pg = p.pagamento || {}; const agora = new Date().toISOString();
    const pago = ["pago", "conferido", "separado", "enviado", "entregue"].includes(p.status);
    let estorno: any = null;
    if (pago) {
      if (b.estornadoManual === true) estorno = { via: "manual", em: agora, por: user.nome, motivo };
      else {
        const pc = await promoConfig(); const r = await estornarGateway(pc, p, motivo);
        if (!r.ok) return { error: "Não consegui estornar no gateway: " + r.erro + ". Nada foi cancelado. Se estornar pelo painel do gateway, cancele de novo marcando que já estornou.", precisaManual: true };
        estorno = { via: "gateway", em: agora, por: user.nome, motivo };
      }
      if (pg.vendaId) {
        const { data: v } = await admin.from("vendas_pdv").select("payload").eq("id", pg.vendaId).maybeSingle();
        if (v && v.payload.status !== "cancelada") {
          const it = (p.itens || [])[0] || {};
          await admin.rpc("registrar_movimento_estoque", { p_produto_id: it.produtoId, p_loja_id: p.loja_id, p_tipo_movimento: "CANCELAMENTO_VENDA", p_quantidade: qtdDe(it), p_usuario: user.nome, p_referencia_id: pg.vendaId, p_observacao: "Cancelamento da promoção online #" + p.numero });
          await admin.from("vendas_pdv").update({ payload: { ...v.payload, status: "cancelada", motivoCancelamento: motivo, canceladoPor: user.nome, canceladoEm: Date.now(), caixaSaidaCancelamento: saidaCaixaEstorno(v.payload), cancelamentoDestino: { tipo: "estorno_gateway", valor: num(pg.totalCobrado) || num(p.total) }, historico: [...(v.payload.historico || []), { em: agora, por: user.nome, acao: "Venda cancelada" + (motivo ? ": " + motivo : "") + " — dinheiro devolvido pelo gateway (" + (estorno.via === "manual" ? "estorno feito à mão" : "automático") + ")" }] } }).eq("id", pg.vendaId);
        }
      }
    }
    await admin.from("estoque_reservas").update({ status: "liberada", updated_at: agora }).eq("origem_tipo", "promo").eq("origem_id", String(p.id)).eq("status", "ativa");
    await admin.from("site_pedidos").update({ status: "cancelado", pagamento: estorno ? { ...pg, estorno } : pg, historico: [...(p.historico || []), { em: agora, por: user.nome, acao: "Cancelado: " + motivo + (estorno ? " — dinheiro devolvido (" + estorno.via + ")" : "") }], updated_at: agora }).eq("id", p.id);
    return { ok: true, estornado: !!estorno };
  }
  if (op === "admStatus") {
    const novo = txt(b.status, 20); if (!["separado", "enviado", "entregue"].includes(novo)) return { error: "Status inválido." };
    const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).maybeSingle(); if (!p) return { error: "Pedido não encontrado." };
    if (novo === "entregue" && (p.envio || {}).tipo === "retirada" && String(b.codigo || "") !== String((p.envio || {}).codigoRetirada || "")) return { error: "Código de retirada não confere." };
    // R-241: cada etapa só vale uma vez e nunca anda para trás (clique repetido/duas pessoas não duplicam)
    { const ordem = ["pago", "conferido", "separado", "enviado", "entregue"]; const a = ordem.indexOf(p.status), n = ordem.indexOf(novo);
      if (a < 0) return { error: "Este pedido está " + p.status + " e não pode mudar de etapa." };
      if (a >= n) return { ok: true, jaFeito: true };
      if (novo === "enviado" && a < 2) return { error: "Antes de postar, confira a nota e gere a etiqueta." }; }
    if (["enviado", "entregue"].includes(novo)) { const bloq = await pagamentoConfirmadoAoVivo(p); if (bloq) return { error: bloq }; }   // R-256: postar/entregar só com a adquirente confirmando AO VIVO
    if (novo === "cancelado") {
      if (["pago", "separado", "enviado", "entregue"].includes(p.status) && !diretoria) return { error: "Pedido pago: só a diretoria cancela (e precisa estornar na Vindi e cancelar a venda no PDV)." };
      await admin.from("estoque_reservas").update({ status: "liberada", updated_at: new Date().toISOString() }).eq("origem_tipo", "promo").eq("origem_id", String(p.id)).eq("status", "ativa");
    }
    await admin.from("site_pedidos").update({ status: novo, historico: [...(p.historico || []), { em: new Date().toISOString(), por: user.nome, acao: "Status: " + novo }], updated_at: new Date().toISOString() }).eq("id", p.id);
    return { ok: true };
  }
  return { error: "op desconhecida: " + op };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const url = new URL(req.url);
    // ----- webhook da Vindi (bill_paid etc.) -----
    if (url.searchParams.has("vindi")) {
      const tok = await segredo("vindi_webhook_token"); if (!tok || url.searchParams.get("vindi") !== tok) return json({ error: "não autorizado" }, 401);
      const ev = await req.json().catch(() => ({})); const tipo = ev && ev.event && ev.event.type; const bill = ev && ev.event && ev.event.data && ev.event.data.bill;
      if (!bill || !bill.id) return json({ ok: true, ignorado: tipo || "sem bill" });
      const { data: p } = await admin.from("site_pedidos").select("id,loja_id,status,pagamento").eq("origem", "promo").eq("pagamento->>vindiBillId", String(bill.id)).maybeSingle();
      if (!p) return json({ ok: true, ignorado: "pedido não achado" });
      const pc = await promoConfig(); const conf = await vindi(pc, p.loja_id, "GET", "/bills/" + bill.id);   // confere direto na Vindi (não confia só no aviso)
      if (conf.bill && conf.bill.status === "paid") return json(await confirmarPago(p.id, "aviso da Vindi"));
      if (conf.bill && ["canceled", "rejected"].includes(conf.bill.status) && ["reservado", "aguardando_pagamento"].includes(p.status)) {
        if ((p.pagamento || {}).metodo === "cartao") await registrarRecusaCartao(p.id, "Vindi: " + conf.bill.status); else await cancelarPorPixNegado(p);   // R-256
      }
      return json({ ok: true });
    }
    ipReq = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim(); navReq = String(req.headers.get("user-agent") || "");
    if (url.searchParams.has("yapay")) {
      const tok = await segredo("yapay_webhook_token"); if (!tok || url.searchParams.get("yapay") !== tok) return json({ error: "não autorizado" }, 401);
      const raw = await req.text(); const f = new URLSearchParams(raw); let tt = f.get("token_transaction") || f.get("transaction[transaction_token]") || "";
      if (!tt) { try { const jj = JSON.parse(raw); tt = jj.token_transaction || ""; } catch (_) { /* form */ } }
      if (!tt) return json({ ok: true, ignorado: "sem token_transaction" });
      const pc = await promoConfig();
      const { data: p } = await admin.from("site_pedidos").select("id,loja_id,status,numero,pagamento,historico").eq("origem", "promo").eq("pagamento->>yapayToken", tt).maybeSingle();
      if (!p) {
        // R-260: aviso de uma cobrança que NÃO é a atual do pedido (tentativa anterior, ou cobrança perdida por clique duplo).
        // Acha o pedido pelas tentativas OU pelo nº do pedido gravado na Yapay (promo_<nº>_...). Nunca ignora: aprovada sem dono certo = estorno.
        let ant: any = (await admin.from("site_pedidos").select("*").eq("origem", "promo").contains("pagamento", { tentativas: [{ yapayToken: tt }] }).maybeSingle()).data;
        let t: any = null;
        if (ant) { const rr = await yapayConsultar(pc, ant.loja_id, tt); if (rr.ok) t = yapayTx(rr.j); }
        else {
          const lojasYapay = Object.keys(pc.lojas || {}).filter((k) => ((pc.lojas || {})[k] || {}).gateway === "yapay");
          for (const lj of lojasYapay) {
            try { const rr = await yapayConsultar(pc, lj, tt); const tx = yapayTx(rr.j); if (!rr.ok || !tx.transaction_id) continue; t = tx;
              const m = String(tx.order_number || "").match(/^promo_(\d+)/); if (m) ant = (await admin.from("site_pedidos").select("*").eq("origem", "promo").eq("numero", Number(m[1])).maybeSingle()).data;
              break; } catch (_e) { /* tenta a próxima loja */ }
          }
        }
        // R-261: pedido lançado à mão pela diretoria só com o nº da transação (sem o token) — casa pelo nº e grava o token
        if (t && t.transaction_id) {
          const { data: porId } = await admin.from("site_pedidos").select("*").eq("origem", "promo").eq("pagamento->>yapayId", String(t.transaction_id)).is("pagamento->>yapayToken", null).maybeSingle();
          if (porId) {
            const sidI = num(t.status_id); const agI = new Date().toISOString();
            await admin.from("site_pedidos").update({ pagamento: { ...(porId.pagamento || {}), yapayToken: tt, yapayStatus: sidI }, historico: [...(porId.historico || []), { em: agI, por: "SISTEMA", acao: "Aviso da Vindi ligou a transação " + t.transaction_id + " a este pedido (" + nomeStatusYapay(sidI) + ")" }], updated_at: agI }).eq("id", porId.id);
            if (sidI === YAPAY_APROVADA && ["reservado", "aguardando_pagamento", "expirado"].includes(porId.status)) return json(await confirmarPago(porId.id, "aviso da Yapay (transação " + t.transaction_id + ")"));
            return json({ ok: true, ligado: true, sid: sidI });
          }
        }
        if (!ant || !t) { console.error("yapay: cobrança sem pedido", tt); return json({ ok: true, ignorado: "pedido não achado" }); }
        return json(await tratarCobrancaExtra(pc, ant, { ...t, token_transaction: t.token_transaction || tt }, num(t.status_id), "aviso da Yapay"));
      }
      const rr = await yapayConsultar(pc, p.loja_id, tt);   // confere direto na Yapay (não confia só no aviso)
      const sid = num(yapayTx(rr.j).status_id);
      if (sid === YAPAY_APROVADA && p.status === "cancelado") { const { data: full } = await admin.from("site_pedidos").select("*").eq("id", p.id).maybeSingle(); return json(await tratarCobrancaExtra(pc, full || p, { ...yapayTx(rr.j), token_transaction: tt }, sid, "aviso da Yapay")); }   // R-260: pago com pedido cancelado → alerta para a diretoria
      if (sid === YAPAY_APROVADA) return json(await confirmarPago(p.id, "aviso da Yapay"));
      if (YAPAY_NEGADA.includes(sid) && ["reservado", "aguardando_pagamento"].includes(p.status)) {
        if ((p.pagamento || {}).metodo === "cartao") { await registrarRecusaCartao(p.id, "Yapay: " + nomeStatusYapay(sid)); return json({ ok: true, cartaoRecusado: true }); }
        await cancelarPorPixNegado(p);
      }
      if ((sid === YAPAY_CONTESTADA || YAPAY_NEGADA.includes(sid)) && PAGOS.includes(p.status)) {   // pagamento já aceito e a adquirente voltou atrás → alerta
        const ag = new Date().toISOString(); const pg = p.pagamento || {};
        await admin.from("site_pedidos").update({ pagamento: { ...pg, adqConferidoEm: ag, adqStatus: "Yapay: " + nomeStatusYapay(sid), alertaAdquirente: { em: ag, texto: "Yapay: " + nomeStatusYapay(sid), sid } }, historico: [...(p.historico || []), { em: ag, por: "SISTEMA", acao: "ALERTA: aviso da adquirente \"" + nomeStatusYapay(sid) + "\" em pedido já pago — NÃO POSTAR" }], updated_at: ag }).eq("id", p.id);
      }
      return json({ ok: true });
    }
    const b = await req.json().catch(() => ({})); const op = String(b.op || ""); const params = b.params || b;
    if (op === "cronRastrear") {   // chamado pelo pg_cron a cada 30 min com o token do cron
      const tk = await segredo("promo_cron_token"); if (!tk || req.headers.get("x-cron-token") !== tk) return json({ error: "não autorizado" }, 401);
      const { data: ps } = await admin.from("site_pedidos").select("*").eq("origem", "promo").in("status", ["separado", "enviado"]).not("envio->>codigoRastreio", "is", null).limit(100);
      let n = 0; for (const p of ps || []) { try { await atualizarRastreio(p); n++; } catch (e) { console.error("rastreio", e); } }
      const lem = await processarLembretes(true).catch((e) => ({ erro: String(e) }));
      return json({ ok: true, atualizados: n, lembretes: lem });
    }
    if (op === "cronLembretes") {   // pg_cron a cada 5 min (opcional; sem ele o 30 min do rastreio e as visitas à página já rodam)
      const tk = await segredo("promo_cron_token"); if (!tk || req.headers.get("x-cron-token") !== tk) return json({ error: "não autorizado" }, 401);
      return json({ ok: true, ...(await processarLembretes(true)) });
    }
    if (op === "ver") return json(await opVer());
    if (op === "frete") return json(await opFrete(params));
    if (op === "reservar") return json(await opReservar(params));
    if (op === "pagar") return json(await opPagar(params));
    if (op === "status") return json(await opStatus(params));
    if (op === "notaCliente") return json(await opNotaCliente(params));   // R-365
    if (op === "certificadoCliente") return json(await opCertificadoCliente(params));   // R-365
    if (op === "refazer") return json(await opRefazer(params));
    if (op.startsWith("adm")) {
      const cfg = await gestaoConfig(); const user = (cfg.users || []).find((u: any) => sessaoValida(u, b.senha));
      if (!user) return json({ error: "Sessão inválida ou expirada." }, 401);
      if (op !== "admCancelar" && !(user.nivel === "diretoria" || user.nivel === "gerente")) return json({ error: "Só a gestão mexe na promoção." }, 403);
      const r = await opAdm(op, params, user); return json(r, r && (r as any).error ? 400 : 200);
    }
    return json({ error: "op desconhecida" }, 400);
  } catch (e) { console.error(e); return json({ error: String((e as any)?.message || e) }, 500); }
});
