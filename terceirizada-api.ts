// terceirizada-api v1 (13/12, Felipe — REGRAS.md R-312): card ADM "O.S. TERCEIRIZADA" — cadastro de terceirizados, LOTES de vias enviadas a eles,
//   envio (foto + texto obrigatórios → a via vira PENDÊNCIA sozinha, com observação), editar/retirar item enquanto o lote está ABERTO, DESPACHAR (trava) e RECEBER
//   (a via volta para EM PRODUÇÃO). Aceita via (ordens_servico) e Ordem de Produção (ordens_producao, pela função producao-api).
// Sessão (sess_…) validada contra gestao_config, igual ao insumos-api. Enviar/receber: qualquer usuário logado.
//   Cadastrar terceirizado e ver valores: diretoria e oficina. Pagar (parte 3): só diretoria.
// A pendência de terceirização NÃO trava a vendedora e NÃO pede Ciente (observação sem notificarPara).
// Ops: init, terceirizadoSalvar, buscarVia, lotes, loteAberto, loteAbrir, loteAdd, loteItemEditar, loteItemRemover, loteDespachar, receber
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const erro = (m: string, s = 400) => json({ error: m }, s);

function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
const texto = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const digitos = (v: unknown, max: number) => String(v ?? "").replace(/\D/g, "").slice(0, max);
const rid = (p: string) => p + "_" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);
const OP_PARA_VIA: Record<string, string> = { aprovado: "aguardando", enviado_fabrica: "enviado_fabrica", em_producao: "em_producao", pendencia: "pendencia", liberado_fabrica: "oficina_pronto", distribuido: "pronto" };
const VIA_PARA_OP: Record<string, string> = { aguardando: "aprovado", enviado_fabrica: "enviado_fabrica", em_producao: "em_producao", pendencia: "pendencia", oficina_pronto: "liberado_fabrica", pronto: "distribuido" };
/** status em que a via pode sair para o terceirizado */
const PODE_ENVIAR = ["aguardando", "enviado_fabrica", "em_producao", "pendencia"];
const NOME_STATUS: Record<string, string> = { aguardando: "APROVADO", enviado_fabrica: "ENVIADO P/ FÁBRICA", em_producao: "EM PRODUÇÃO", pendencia: "PENDÊNCIA", oficina_pronto: "LIBERADO FÁBRICA", pronto: "DISPONÍVEL PARA RETIRADA", entregue: "ENTREGUE", cancelado: "CANCELADO", rascunho: "RASCUNHO" };

/** só https (Drive/Storage) ou data:image; no máximo 8 fotos */
const fotosOk = (arr: any) => (Array.isArray(arr) ? arr : []).map((f: any) => {
  const url = String((f && (f.driveUrl || f.url)) || (typeof f === "string" ? f : ""));
  if (!/^(https:\/\/|data:image\/)/.test(url) || url.length > 2_000_000) return null;
  return { id: texto(f && f.id, 60) || rid("foto"), nome: texto(f && f.nome, 120), criadoEm: Date.now(), driveUrl: url, driveFileId: texto(f && (f.driveFileId || f.fileId), 120) };
}).filter(Boolean).slice(0, 8) as any[];

let SENHA = "";   // sessão de quem chamou (a ordem de produção confere o acesso)
async function chamarProducao(op: string, params: any) {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const r = await fetch(Deno.env.get("SUPABASE_URL")! + "/functions/v1/producao-api", { method: "POST", headers: { "Content-Type": "application/json", apikey: key, Authorization: "Bearer " + key }, body: JSON.stringify({ op, params, senha: SENHA }) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.error) throw Object.assign(new Error((j && j.error) || "Falha na ordem de produção."), { status: r.status || 500 });
  return j;
}


/* ---------- R-312 parte 2–4: helpers de link público, valores e Correios ---------- */
const so = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const r2 = (n: number) => Math.round(n * 100) / 100;
/** "12,50" · "1.200,50" · 12.5 → número; vazio/inválido → NaN */
const dinheiro = (v: unknown): number => {
  if (typeof v === "number") return v;
  const s = String(v ?? "").trim().replace(/[^\d.,-]/g, "");
  if (!s) return NaN;
  return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
};
const hojeBR = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const pesoNum = (v: unknown) => { const n = dinheiro(v); return Number.isFinite(n) && n > 0 ? Math.round(n * 10000) / 10000 : 0; };
const fotosDe = (arr: any) => (Array.isArray(arr) ? arr : []).map((f: any) => f && (f.driveUrl || f.url || f.thumb) || null).filter((u: any) => typeof u === "string" && /^(https:\/\/|data:image\/)/.test(u)).slice(0, 8);
const diaAntes = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "")); if (!m) return ""; return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]) - 86400e3).toISOString().slice(0, 10); };
const ERRO_CADASTRO = "Este link de cadastro não vale mais. Peça um novo à Vilaça.";
const sha256hex = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))).map((x) => x.toString(16).padStart(2, "0")).join("");
function cpfValido(c: string) { if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false; for (const n of [9, 10]) { let s = 0; for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i); if (((s * 10) % 11) % 10 !== Number(c[n])) return false; } return true; }
const novoToken = () => Array.from(crypto.getRandomValues(new Uint8Array(20))).map((x) => x.toString(16).padStart(2, "0")).join("");

/** cartão da via para quem é de fora (igual ao link da fábrica, R-311): nada de valores, pagamento, cliente, telefone, CPF ou vendedora */
function cartaoVia(o: any) {
  const itens = (Array.isArray(o.itens) ? o.itens : []).map((i: any) => ({ descricao: String(i.produto || i.descricao || i.produtoNome || i.nome || ""), qtd: i.quantidade || i.qtd || 1, metal: String(i.metal || ""),
    obs: String(i.observacaoItem || ""), pesoEntrada: pesoNum(i.pesoEntrada) || null, fotos: fotosDe(i.fotos),
    gravacao: i.gravacao && typeof i.gravacao === "object" && (i.gravacao.nome || i.gravacao.observacoes) ? { texto: String(i.gravacao.nome || ""), tipo: String(i.gravacao.tipo || ""), orientacao: String(i.gravacao.orientacao || ""), obs: String(i.gravacao.observacoes || "") } : null }));
  const obs = (Array.isArray(o.observacoes) ? o.observacoes : []).map((x: any) => ({ descricao: String(x.descricao || x.recado || ""), nome: String(x.nome || ""), origem: String(x.origem || ""), criadoEm: x.criadoEm || null, fotos: fotosDe(x.fotos) }))
    .filter((x: any) => x.descricao || x.fotos.length).slice(-200);
  const tipo = String(o.serviceTypeName || "");
  const cravacao = /CRAVA/i.test([tipo, o.descricao, ...itens.map((i: any) => i.descricao + " " + i.obs)].join(" "));
  return { codigoVia: String(o.codigoVia || o.via || ""), tipo, entregaAte: diaAntes(o.data || ""), encaixe: !!o.encaixe, cravacao, descricao: String(o.descricao || ""), infoInterna: String(o.infoInterna || ""), itens, fotos: fotosDe(o.fotos), observacoes: obs };
}

async function acessoLink(token: string) {
  if (!/^[a-f0-9]{40}$/.test(token)) return null;
  const { data: link } = await admin.from("terc_links").select("*").eq("token", token).maybeSingle();
  if (!link || link.revogado) return null;
  const { data: terc } = await admin.from("terceirizados").select("id,nome,apelido,telefone,ativo,cidade").eq("id", link.terceirizado_id).maybeSingle();
  return terc ? { link, terc } : null;
}
const ERRO_LINK = "Link inválido ou desativado. Peça um novo à Vilaça Joias.";

/** nota na via: observação de origem "terceirizada" (sem Ciente) */
async function notaNaVia(osId: string, descricao: string, extra?: (o: any) => void) {
  const { data: row } = await admin.from("ordens_servico").select("id,payload").eq("id", osId).maybeSingle();
  if (!row) return;
  const o = row.payload || {};
  o.observacoes = Array.isArray(o.observacoes) ? o.observacoes : [];
  if (descricao) o.observacoes.push({ id: rid("obs"), nome: "TERCEIRIZADO", descricao, notificarPara: [], criadoEm: Date.now(), ciente: false, cienteNome: null, cienteEm: null, fotos: [], origem: "terceirizada" });
  if (extra) extra(o);
  await admin.from("ordens_servico").update({ payload: o, updated_at: new Date().toISOString() }).eq("id", osId);
}

/* ----- Correios (mesmo contrato e credenciais da loja on line / promoção) ----- */
const CORREIOS_REFORMA: Record<string, string> = { correios_usuario: "correiosUsuario", correios_codigo_acesso: "correiosCodigoAcesso", correios_cartao_postagem: "correiosCartao" };
async function segredo(chave: string): Promise<string> {
  const { data } = await admin.from("site_segredos").select("valor").eq("chave", chave).maybeSingle();
  if (data && data.valor) return data.valor;
  if (CORREIOS_REFORMA[chave]) { const { data: r } = await admin.from("reforma_config").select("payload").eq("id", "segredos").maybeSingle(); return (r && r.payload && r.payload[CORREIOS_REFORMA[chave]]) || ""; }
  return "";
}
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
  const r = await fetch("https://api.correios.com.br" + path, { headers: { Authorization: "Bearer " + t, Accept: "application/json" } });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error("Correios: " + JSON.stringify(j.msgs || j).slice(0, 200)); return j;
}
const PAC = ["03298", "04510", "03336"];
/** seguro = metade do peso das peças × ouro 18k (Balcão do dia). Mínimo/máximo do valor declarado dos Correios. */
function calcSeguro(pesoPecasG: number, ouro18: number) { return Math.min(10000, Math.max(25, r2((pesoPecasG / 2) * ouro18))); }
async function ouro18kDoDia(config: any): Promise<number> {
  const v = Number(config && config.fator && config.fator.compraMetal && config.fator.compraMetal.ouroBalcaoDia);
  if (!(v > 0)) throw Object.assign(new Error("O valor do ouro 18k Balcão do dia não está definido. Defina-o na compra de ouro antes de gerar a etiqueta."), { status: 409 });
  return v;
}
/** serviço MAIS BARATO entre os cadastrados da loja on line (PAC/SEDEX…), já com o valor declarado */
async function servicoMaisBarato(cepOrigem: string, cepDestino: string, caixa: any, seguro: number) {
  const { data: pc } = await admin.from("site_config").select("payload").eq("id", "promocao").maybeSingle();
  const lista: any[] = (pc && pc.payload && pc.payload.correios && pc.payload.correios.servicos) || [{ nome: "PAC", codigo: "03298" }, { nome: "SEDEX", codigo: "03220" }];
  const out: any[] = [];
  for (const s of lista) {
    try {
      const adic = PAC.includes(String(s.codigo)) ? "064" : "019";
      const q = `cepOrigem=${so(cepOrigem)}&cepDestino=${so(cepDestino)}&psObjeto=${caixa.pesoG}&tpObjeto=2&comprimento=${caixa.comprimento}&largura=${caixa.largura}&altura=${caixa.altura}&servicosAdicionais=${adic}&vlDeclarado=${seguro.toFixed(2)}`;
      const preco = await correiosGet(`/preco/v1/nacional/${s.codigo}?${q}`);
      const valor = Number(preco.pcFinal);
      if (Number.isFinite(valor) && valor > 0) out.push({ servico: s.nome, codigo: String(s.codigo), valor: r2(valor), adicional: adic });
    } catch (_e) { /* serviço que não atende o CEP: ignora */ }
  }
  if (!out.length) throw Object.assign(new Error("Os Correios não devolveram preço para este trajeto. Confira os CEPs e tente de novo."), { status: 409 });
  return out.sort((a, b) => a.valor - b.valor)[0];
}
const caixaDe = async (p: any) => {
  const { data: pc } = await admin.from("site_config").select("payload").eq("id", "promocao").maybeSingle();
  const pk = (pc && pc.payload && pc.payload.pacote) || {};
  const n = (v: any, d: number) => { const x = dinheiro(v); return Number.isFinite(x) && x > 0 ? x : d; };
  return { pesoG: Math.round(n(p && p.caixaPesoG, Number(pk.pesoG) || 300)), altura: Math.round(n(p && p.caixaAltura, Number(pk.altura) || 6)), largura: Math.round(n(p && p.caixaLargura, Number(pk.largura) || 11)), comprimento: Math.round(n(p && p.caixaComprimento, Number(pk.comprimento) || 16)) };
};
const lojaEcommerce = (config: any) => {
  const ls: any[] = config.lojas || [];
  return ls.find((x: any) => x.id === "loja_ec") || ls.find((x: any) => /ECOMMERCE/i.test(String(x.nome || ""))) || {};
};
const parteLoja = (l: any) => { const tel = so(l.telefone); return { nome: l.razaoSocial || l.nome, cpfCnpj: so(l.cnpj), dddTelefone: tel.slice(0, 2), telefone: tel.slice(2), endereco: { cep: so(l.cep), logradouro: l.endereco, numero: l.numero, complemento: l.complemento || "", bairro: l.bairro, cidade: l.cidade, uf: l.estado } }; };
/** R-345: Juiz de Fora (sem acento/caixa) = entrega em mãos; qualquer outra cidade = Correios */
const ehJuizDeFora = (cidade: unknown) => String(cidade ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase() === "juiz de fora";
const padraoEntregaDe = (cidade: unknown) => (ehJuizDeFora(cidade) ? "maos" : "correios");
/** R-345: a devolução (reversa) SEMPRE chega ao Ecommerce: Rua Halfeld, 640 – 1º andar, Centro, Juiz de Fora/MG, CEP 36010-002 (a loja mudou em 14/12/2026) */
const DESTINO_REVERSA = { endereco: "RUA HALFELD", numero: "640", complemento: "1º ANDAR", bairro: "CENTRO", cidade: "Juiz de Fora", estado: "MG", cep: "36010002" };
const lojaReversa = (loja: any) => ({ ...loja, ...DESTINO_REVERSA });
const parteTerc = (t: any) => { const tel = so(t.telefone); return { nome: t.nome, cpfCnpj: so(t.cpf), dddCelular: tel.slice(0, 2), celular: tel.slice(2), endereco: { cep: so(t.cep), logradouro: t.rua, numero: t.numero, complemento: t.complemento || "", bairro: t.bairro, cidade: t.cidade, uf: t.uf } }; };
/** pré-postagem com DECLARAÇÃO DE CONTEÚDO (sem nota): sempre "SERVIÇO / REPAROS DE PEÇAS", com valor declarado (seguro) */
async function criarPrePostagem(remetente: any, destinatario: any, servico: any, caixa: any, seguro: number, qtd: number) {
  const corpo = { idCorreios: await segredo("correios_usuario"), remetente, destinatario, codigoServico: servico.codigo,
    pesoInformado: String(caixa.pesoG), codigoFormatoObjetoInformado: "2", alturaInformada: String(caixa.altura), larguraInformada: String(caixa.largura), comprimentoInformado: String(caixa.comprimento),
    servicosAdicionais: [{ codigoServicoAdicional: servico.adicional, valorDeclarado: String(seguro.toFixed(2)) }],
    cienteObjetoNaoProibido: "1", numeroCartaoPostagem: await segredo("correios_cartao_postagem"),
    itensDeclaracaoConteudo: [{ conteudo: "SERVIÇO / REPAROS DE PEÇAS", quantidade: String(Math.max(1, qtd)), valor: String(seguro.toFixed(2)) }] };
  const t = await correiosToken();
  const r = await fetch("https://api.correios.com.br/prepostagem/v1/prepostagens", { method: "POST", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.codigoObjeto) throw Object.assign(new Error("Correios não gerou a etiqueta: " + JSON.stringify(j.msgs || j).slice(0, 300)), { status: 400 });
  return { codigo: j.codigoObjeto, idPrePostagem: j.id };
}
async function rotuloPdf(codigo: string): Promise<string> {
  const token = await correiosToken(), usuario = await segredo("correios_usuario"), cartao = await segredo("correios_cartao_postagem");
  const H = { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json" };
  const r1 = await fetch("https://api.correios.com.br/prepostagem/v1/prepostagens/rotulo/assincrono/pdf", { method: "POST", headers: H, body: JSON.stringify({ idCorreios: usuario, numeroCartaoPostagem: cartao, codigosObjeto: [codigo], tipoRotulo: "P", formatoRotulo: "ET", layoutImpressao: "PADRAO" }) });
  const j1 = await r1.json().catch(() => ({})); const recibo = j1 && (j1.idRecibo || j1.recibo);
  if (!r1.ok || !recibo) throw new Error("Correios não gerou o PDF da etiqueta: " + JSON.stringify(j1.msgs || j1).slice(0, 300));
  for (let i = 0; i < 8; i++) {
    await new Promise((res) => setTimeout(res, i === 0 ? 1200 : 1800));
    const r2_ = await fetch("https://api.correios.com.br/prepostagem/v1/prepostagens/rotulo/download/assincrono/" + encodeURIComponent(String(recibo)), { headers: { Authorization: "Bearer " + token, Accept: "application/json" } });
    const j2 = await r2_.json().catch(() => ({}));
    if (r2_.ok && j2 && j2.dados) return j2.dados;
  }
  throw Object.assign(new Error("Os Correios ainda estão preparando o PDF. Tente de novo em alguns segundos."), { status: 202 });
}

/** R-317: data em que a oficina deve entregar a via (dia antes da data do cliente; OP: data prevista) */
async function entregaAteDe(osId: string, tipoVia: string): Promise<string> {
  if (tipoVia === "op") { const { data } = await admin.from("ordens_producao").select("payload").eq("id", osId).maybeSingle(); return String((data && (data as any).payload && (data as any).payload.dataPrevista) || "").slice(0, 10); }
  const { data } = await admin.from("ordens_servico").select("payload").eq("id", osId).maybeSingle();
  return diaAntes(String((data && (data as any).payload && (data as any).payload.data) || ""));
}

/** acha via por código/id (ex. MC12P) ou ordem de produção (OP-001, op_…) */
async function acharVia(termo: string) {
  const cod = texto(termo, 60).toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!cod) return null;
  const opId = /^OP_/i.test(String(termo).trim());
  if (/^OP-?\d+$/.test(cod) || opId) {
    let row: any = null;
    if (opId) { const { data } = await admin.from("ordens_producao").select("id,payload").eq("id", String(termo).trim()).maybeSingle(); row = data; }
    else { const { data } = await admin.from("ordens_producao").select("id,payload").eq("payload->>codigo", "OP-" + cod.replace(/\D/g, "").padStart(3, "0")).limit(1); row = data && data[0]; }
    if (!row) return null;
    const o = row.payload || {};
    return { tipoVia: "op", id: row.id, codigo: o.codigo || "", tipo: "ORDEM DE PRODUÇÃO", status: OP_PARA_VIA[o.status] || String(o.status || ""), data: o.dataPrevista || "", descricao: String(o.observacao || "") };
  }
  const { data } = await admin.from("ordens_servico").select("id,payload").or(`payload->>codigoVia.eq.${cod},payload->>via.eq.${cod},id.eq.${cod}`).limit(1);
  const row = data && data[0];
  if (!row) return null;
  const o = row.payload || {};
  return { tipoVia: "via", id: row.id, codigo: o.codigoVia || o.via || "", tipo: String(o.serviceTypeName || ""), status: String(o.status || ""), data: String(o.data || ""), descricao: String(o.descricao || ""), terceirizado: o.terceirizado || null };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return erro("method not allowed", 405);
  let b: any; try { b = await req.json(); } catch { return erro("json inválido"); }
  try {
    // ===== R-345: cadastro do terceirizado POR LINK (uso único, 7 dias). Só CRIA cadastro novo; nunca lê nem altera cadastro existente. =====
    if (b.op === "cadastroVer" || b.op === "cadastroSalvar") {
      const tok = String(b.token || ""); if (!/^[a-f0-9]{40}$/.test(tok)) return erro(ERRO_CADASTRO, 404);
      const th = await sha256hex("cad|" + tok);
      const { data: lk } = await admin.from("terc_cadastro_links").select("*").eq("token_hash", th).maybeSingle();
      if (!lk || lk.usado || new Date(lk.expira_em).getTime() < Date.now() || (lk.tentativas || 0) >= 10) return erro(ERRO_CADASTRO, 404);
      if (b.op === "cadastroVer") return json({ ok: true, valido: true, apelido: String(lk.apelido || "") });
      const pc = b.params || {};
      await admin.from("terc_cadastro_links").update({ tentativas: (lk.tentativas || 0) + 1 }).eq("token_hash", th);
      const nome = texto(pc.nome, 120).toUpperCase(); if (nome.split(/\s+/).filter(Boolean).length < 2) return erro("Informe o nome completo.");
      const cpf = digitos(pc.cpf, 11); if (!cpfValido(cpf)) return erro("CPF inválido. Confira os 11 números.");
      const tel = digitos(pc.telefone, 11); if (tel.length !== 11 || tel[2] !== "9") return erro("Celular inválido: DDD + 9 + 8 números (11 no total).");
      const cep = digitos(pc.cep, 8); if (cep.length !== 8) return erro("Informe o CEP completo (8 números).");
      const rua = texto(pc.rua, 160).toUpperCase(), numero = texto(pc.numero, 20).toUpperCase(), bairro = texto(pc.bairro, 80).toUpperCase(), cidade = texto(pc.cidade, 80).toUpperCase(), uf = texto(pc.uf, 2).toUpperCase();
      if (!rua || !numero || !bairro || !cidade || uf.length !== 2) return erro("Informe o endereço completo: rua, número, bairro, cidade e UF.");
      const pixInf = texto(pc.pix, 140); if (pixInf.length < 5) return erro("Informe a chave PIX para receber seus pagamentos.");
      const { data: igual } = await admin.from("terceirizados").select("id").or("cpf.eq." + cpf + ",telefone.eq." + tel).limit(1);
      if (igual && igual.length) return erro("Já existe um cadastro com este CPF ou celular. Fale com a Vilaça.");
      // usa o link ANTES de gravar (atômico): duas abas não criam dois cadastros
      const { data: usou } = await admin.from("terc_cadastro_links").update({ usado: true, usado_em: new Date().toISOString() }).eq("token_hash", th).eq("usado", false).select("token_hash");
      if (!usou || !usou.length) return erro(ERRO_CADASTRO, 404);
      const novo = rid("terc");
      const { error: ei } = await admin.from("terceirizados").insert({ id: novo, criado_por: "LINK DE CADASTRO", nome, telefone: tel, cep, rua, numero, complemento: texto(pc.complemento, 80).toUpperCase(), bairro, cidade, uf, apelido: String(lk.apelido || ""), cpf, pix: pixInf, ativo: true, origem: "link" });
      if (ei) { await admin.from("terc_cadastro_links").update({ usado: false, usado_em: null }).eq("token_hash", th); console.error("cadastro terceirizado", String(ei.message || ei).slice(0, 80)); return erro("Não foi possível salvar agora. Tente de novo em instantes.", 500); }
      await admin.from("terc_cadastro_links").update({ terceirizado_id: novo }).eq("token_hash", th);
      return json({ ok: true });
    }

    // ===== R-313: ops PÚBLICAS do terceirizado (link com token de 40 hex; nunca valores da via, cliente, CPF ou Pix) =====
    if (String(b.op || "").startsWith("t") && b.token) {
      const ac = await acessoLink(String(b.token));
      if (!ac) return erro(ERRO_LINK, 404);
      const { link, terc } = ac;
      const nomeT = String(terc.apelido || terc.nome || "TERCEIRIZADO").toUpperCase();
      const opP = String(b.op), pp = b.params || {};
      /* R-321: o terceirizado vê TODAS as peças que estão com ele (de todos os lotes despachados e ainda não devolvidos), sem abrir lote.
         Sem pendência, mostra o último lote devolvido (mesmo dia/hora). */
      const carregarLoteT = async () => {
        const { data: l0 } = await admin.from("terc_lotes").select("*").eq("id", link.lote_id).maybeSingle();
        const { data: todosL } = await admin.from("terc_lotes").select("*").eq("terceirizado_id", terc.id).neq("status", "aberto");
        const lotes = (todosL || []) as any[];
        let pend = lotes.filter((x) => x.terc_status !== "despachado");
        let l: any = l0, mostrar = pend;
        if (!pend.length) {
          const dev = lotes.filter((x) => x.terc_status === "despachado").sort((a, b) => String(b.terc_despachado_em || "").localeCompare(String(a.terc_despachado_em || "")));
          mostrar = dev.length ? dev.filter((x) => x.terc_despachado_em === dev[0].terc_despachado_em) : (l0 ? [l0] : []);
          l = mostrar[0] || l0;
        } else l = { ...pend[0], codigo: pend.map((x) => x.codigo).join(" · "), terc_status: null };
        const ids = mostrar.map((x) => x.id);
        const { data: its } = ids.length ? await admin.from("terc_itens").select("*").in("lote_id", ids).order("criado_em", { ascending: true }) : { data: [] };
        return { l, its: (its || []) as any[], pend };
      };
      const itemDoLote = async (id: string) => { const { its } = await carregarLoteT(); return its.find((x) => x.id === id && x.status !== "recebido") || null; };
      const viaDe = async (osId: string, tipoVia: string) => {
        if (tipoVia === "op") {
          const { data: op } = await admin.from("ordens_producao").select("id,payload").eq("id", osId).maybeSingle();
          const o: any = (op && (op as any).payload) || {};
          return { codigoVia: String(o.codigo || o.codigoOP || osId), tipo: "ORDEM DE PRODUÇÃO", descricao: String(o.descricao || o.observacao || ""), itens: [], fotos: fotosDe(o.fotos), observacoes: [] };
        }
        const { data: row } = await admin.from("ordens_servico").select("id,payload").eq("id", osId).maybeSingle();
        return row ? cartaoVia((row as any).payload || {}) : null;
      };
      if (opP === "tPublica") {
        const { l, its, pend } = await carregarLoteT();
        if (!l) return erro(ERRO_LINK, 404);
        const itens = [];
        for (const it of its) {
          const via = await viaDe(it.os_id, it.tipo_via);
          itens.push({ entregaAte: (via && (via as any).entregaAte) || await entregaAteDe(it.os_id, it.tipo_via), id: it.id, codigo: it.codigo, retorno: !!it.retorno, status: it.status, valor: it.valor, infoTerc: it.info_terc || "", textoNosso: it.texto, fotosNossas: fotosDe(it.fotos), via });
        }
        const rev = l.terc_reverso || null;
        return json({ ok: true, terceirizado: nomeT, padraoEntrega: padraoEntregaDe(terc.cidade), lote: { codigo: l.codigo, status: l.status, tercStatus: pend.length ? "" : "despachado", tercEntrega: l.terc_entrega, reverso: rev ? { codigo: rev.codigo } : null }, itens });
      }
      const { l, its, pend } = await carregarLoteT();
      if (!l) return erro(ERRO_LINK, 404);
      if (l.status === "aberto" && !pend.length) return erro("O lote ainda não foi despachado pela Vilaça.", 409);
      if (["tPronto", "tInfo", "tDespachar"].includes(opP) && !pend.length) return erro("Você já despachou este lote. Para ajustes, fale com a Vilaça.", 409);
      if (opP === "tPronto") {
        const it = its.find((x) => x.id === texto(pp.itemId, 80) && x.status !== "recebido");
        if (!it) return erro("Peça não encontrada neste lote.", 404);
        const v = dinheiro(pp.valor);
        if (!Number.isFinite(v) || v < 0) return erro("Informe o valor do serviço (pode ser zero).");
        const valor = r2(v);
        const upd: any = { status: "pronto", valor, pronto_em: new Date().toISOString() };
        const { error } = await admin.from("terc_itens").update(upd).eq("id", it.id);
        if (error) throw error;
        if (it.tipo_via === "via") await notaNaVia(it.os_id, "[TERCEIRIZADO — " + nomeT + "] PRONTO", (o) => { if (o.terceirizado) o.terceirizado.pronto = true; });
        return json({ ok: true });
      }
      if (opP === "tInfo") {
        const it = its.find((x) => x.id === texto(pp.itemId, 80) && x.status !== "recebido");
        if (!it) return erro("Peça não encontrada neste lote.", 404);
        const txt = texto(pp.texto, 1500);
        if (txt.length < 2) return erro("Escreva a informação.");
        const fotos = fotosOk(pp.fotos);
        const novo = (it.info_terc ? it.info_terc + "\n" : "") + txt;
        await admin.from("terc_itens").update({ info_terc: novo.slice(-3000) }).eq("id", it.id);
        // vira uma observação NOVA na via (a nossa continua intacta)
        if (it.tipo_via === "via") {
          const { data: row } = await admin.from("ordens_servico").select("id,payload").eq("id", it.os_id).maybeSingle();
          if (row) {
            const o = (row as any).payload || {}; o.observacoes = Array.isArray(o.observacoes) ? o.observacoes : [];
            o.observacoes.push({ id: rid("obs"), nome: "TERCEIRIZADO", descricao: "[TERCEIRIZADO — " + nomeT + "] " + txt, notificarPara: [], criadoEm: Date.now(), ciente: false, cienteNome: null, cienteEm: null, fotos: fotos.map((u: string) => ({ url: u })), origem: "terceirizada" });
            await admin.from("ordens_servico").update({ payload: o, updated_at: new Date().toISOString() }).eq("id", it.os_id);
          }
        }
        return json({ ok: true });
      }
      if (opP === "tDespachar") {
        const ativos = its.filter((x) => x.status !== "recebido");
        if (!ativos.length) return erro("Nada a despachar.", 409);
        const faltam = ativos.filter((x) => x.status !== "pronto");
        if (faltam.length) return erro("Dê baixa em todas as peças (pronto + valor) antes de despachar. Faltam: " + faltam.map((x) => x.codigo).join(", ") + ".", 409);
        const conf = Array.isArray(pp.conferidos) ? pp.conferidos.map((x: any) => String(x)) : [];
        const naoConf = ativos.filter((x) => !conf.includes(x.id));
        if (naoConf.length) return erro("Confira todas as peças do lote antes de devolver. Faltam: " + naoConf.map((x) => x.codigo).join(", ") + ".", 409);
        const agoraIso = new Date().toISOString();
        const entrega = String(pp.entrega) === "maos" ? "maos" : "correios";
        let reverso: any = null;
        if (entrega === "correios") {
          const config = (await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle()).data?.payload || {};
          const loja = lojaReversa(lojaEcommerce(config));   // R-345: destino fixo da reversa
          const caixa = await caixaDe({});
          const peso = pend.reduce((x: number, y: any) => x + (Number(y.peso_g) || 0), 0);
          const seguro = pend.reduce((x: number, y: any) => x + (Number(y.seguro) || 0), 0) || calcSeguro(peso || 10, await ouro18kDoDia(config));
          const { data: tcompleto } = await admin.from("terceirizados").select("*").eq("id", terc.id).maybeSingle();
          const srv = await servicoMaisBarato(String(tcompleto.cep || ""), so(loja.cep), caixa, seguro);
          const pre = await criarPrePostagem(parteTerc(tcompleto), parteLoja(loja), srv, caixa, seguro, ativos.length);
          reverso = { codigo: pre.codigo, idPrePostagem: pre.idPrePostagem, servico: srv.servico, valor: srv.valor, seguro, em: new Date().toISOString() };
        }
        const { error } = await admin.from("terc_lotes").update({ terc_status: "despachado", terc_despachado_em: agoraIso, terc_entrega: entrega, terc_reverso: reverso }).in("id", pend.map((x: any) => x.id));
        if (error) throw error;
        return json({ ok: true, entrega, reverso: reverso ? { codigo: reverso.codigo } : null });
      }
      if (opP === "tDados") {
        const agora = Date.now();
        if (link.bloqueado_ate && new Date(link.bloqueado_ate).getTime() > agora) return erro("Muitas tentativas. Tente de novo mais tarde.", 429);
        const u4 = so(pp.ultimos4);
        const ok = u4.length === 4 && so(terc.telefone).slice(-4) === u4;
        if (!ok) {
          const t = (link.tentativas || 0) + 1;
          await admin.from("terc_links").update(t >= 5 ? { tentativas: 0, bloqueado_ate: new Date(agora + 30 * 60e3).toISOString() } : { tentativas: t }).eq("token", link.token);
          return erro("Os 4 últimos números do telefone não conferem.", 403);
        }
        await admin.from("terc_links").update({ tentativas: 0, bloqueado_ate: null }).eq("token", link.token);
        const { data: todos } = await admin.from("terc_itens").select("*,terc_lotes!inner(terceirizado_id,codigo,terc_status,terc_despachado_em)").eq("terc_lotes.terceirizado_id", terc.id).order("criado_em", { ascending: false }).limit(500);
        const { data: pgs } = await admin.from("terc_pagamentos").select("id,valor,pago_em,itens").eq("terceirizado_id", terc.id).order("pago_em", { ascending: false }).limit(100);
        const linhas = (todos || []).map((i: any) => ({ codigo: i.codigo, retorno: !!i.retorno, status: i.status, valor: i.valor, pago: !!i.pago, lote: i.terc_lotes && i.terc_lotes.codigo, prontoEm: i.pronto_em }));
        const aberto = (todos || []).filter((i: any) => i.valor != null && !i.pago && i.terc_lotes && i.terc_lotes.terc_status === "despachado").reduce((s: number, i: any) => s + Number(i.valor || 0), 0);
        return json({ ok: true, linhas, pagamentos: (pgs || []).map((x: any) => ({ valor: x.valor, pagoEm: x.pago_em, qtd: (x.itens || []).length })), aReceber: r2(aberto) });
      }
      return erro("operação desconhecida");
    }

    const { data: cfgRow } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
    const config = (cfgRow && cfgRow.payload) || {};
    const user = (config.users || []).find((u: any) => sessaoValida(u, b.senha));
    if (!user) return erro("não autorizado", 401);
    SENHA = String(b.senha);
    const nivel = String(user.nivel || "vendedora");
    const podeValores = nivel === "diretoria" || nivel === "oficina";
    const podePagar = nivel === "diretoria";
    const funcs: any[] = config.funcionarios || [];
    const f = funcs.find((x) => x.id === (user.funcionarioId || user.id));
    const quem = (f && (String(f.apelido || "").trim() || f.nome)) || user.nome || "";
    const op = String(b.op || "");
    const p = b.params || {};

    const nomeTerc = async (id: string) => { const { data } = await admin.from("terceirizados").select("nome").eq("id", id).maybeSingle(); return (data && data.nome) || ""; };
    const carregarLote = async (id: string) => {
      const { data: l } = await admin.from("terc_lotes").select("*").eq("id", id).maybeSingle();
      if (!l) return null;
      const { data: its } = await admin.from("terc_itens").select("*").eq("lote_id", id).order("criado_em", { ascending: true });
      const itens = (its || []).map((i: any) => { const x: any = { ...i }; if (!podeValores) delete x.valor; return x; });
      return { ...l, terceirizado: await nomeTerc(l.terceirizado_id), itens };
    };
    const proximoCodigo = async () => { const { count } = await admin.from("terc_lotes").select("id", { count: "exact", head: true }); return "LT-" + String((count || 0) + 1).padStart(4, "0"); };

    if (op === "init") {
      const { data: ts } = await admin.from("terceirizados").select("*").order("nome", { ascending: true });
      const terceirizados = (ts || []).map((t: any) => podeValores ? t : { id: t.id, nome: t.nome, ativo: t.ativo });
      return json({ ok: true, nivel, podeValores, podePagar, quem, terceirizados });
    }

    if (op === "cadastroLinkCriar") {
      if (!podeValores) return erro("Só a diretoria e a oficina geram o link de cadastro.", 403);
      const ape = texto(p.apelido, 60).toUpperCase(); if (ape.length < 2) return erro("Informe o apelido do terceirizado antes de gerar o link.");
      const tok = novoToken(); const agora = Date.now();
      const { error } = await admin.from("terc_cadastro_links").insert({ token_hash: await sha256hex("cad|" + tok), criado_por: quem, apelido: ape, expira_em: new Date(agora + 7 * 86400e3).toISOString() });
      if (error) throw error;
      const base = String(Deno.env.get("SUPABASE_URL") || "").includes("mpgkvstzigeaimuynpxc") ? "https://teste.vilaca.app" : "https://vilaca.app";
      return json({ ok: true, url: base + "/terc-cadastro.html?t=" + tok, validoAte: new Date(agora + 7 * 86400e3).toISOString() });
    }

    if (op === "loteRastreio") {   // R-345: status dos Correios das etiquetas (ida e reversa) do lote — "Etiqueta emitida" NÃO é postado (R-343)
      const lote = await carregarLote(texto(p.loteId, 80));
      if (!lote) return erro("Lote não encontrado.", 404);
      const ver = async (codigo: string) => {
        if (!codigo) return null;
        try {
          const tk = await correiosToken();
          const r = await fetch("https://api.correios.com.br/srorastro/v1/objetos/" + encodeURIComponent(codigo) + "?resultado=T", { headers: { Authorization: "Bearer " + tk, Accept: "application/json", "Accept-Language": "pt-BR" }, signal: AbortSignal.timeout(15000) });
          const j: any = await r.json().catch(() => ({})); if (!r.ok) throw new Error("Correios " + r.status);
          const ev = (((j.objetos || [])[0] || {}).eventos || []).map((e: any) => ({ em: e.dtHrCriado, descricao: String(e.descricao || ""), local: e.unidade && e.unidade.endereco ? (e.unidade.endereco.cidade + "/" + e.unidade.endereco.uf) : "" }));
          const reais = ev.filter((e: any) => !/etiqueta emitida|pr[ée]-?postagem|aguardando postagem/i.test(e.descricao));
          const u = reais[0] || null;   // a API devolve do mais novo para o mais antigo
          return { codigo, status: u ? u.descricao : "Etiqueta emitida — aguardando postagem", em: u ? u.em : null, local: u ? u.local : "", postado: reais.length > 0, entregue: reais.some((e: any) => /entregue ao destinat/i.test(e.descricao)) };
        } catch (e) { return { codigo, status: "Não consegui consultar agora", em: null, local: "", postado: false, entregue: false, erro: true }; }
      };
      const ida = lote.etiqueta && lote.etiqueta.codigo ? await ver(String(lote.etiqueta.codigo)) : null;
      const reversa = lote.terc_reverso && lote.terc_reverso.codigo ? await ver(String(lote.terc_reverso.codigo)) : null;
      return json({ ok: true, ida, reversa });
    }

    if (op === "terceirizadoSalvar") {
      if (!podeValores) return erro("Só a diretoria e a oficina cadastram terceirizados.", 403);
      const nome = texto(p.nome, 120).toUpperCase();
      if (nome.length < 2) return erro("Informe o nome do terceirizado.");
      const tel = digitos(p.telefone, 11);
      if (tel.length < 10) return erro("Informe o telefone completo, com DDD.");
      const cep = digitos(p.cep, 8);
      if (cep.length !== 8) return erro("Informe o CEP completo (8 números).");
      const rua = texto(p.rua, 160).toUpperCase(), numero = texto(p.numero, 20).toUpperCase(), bairro = texto(p.bairro, 80).toUpperCase(), cidade = texto(p.cidade, 80).toUpperCase(), uf = texto(p.uf, 2).toUpperCase();
      if (!rua || !numero || !bairro || !cidade || uf.length !== 2) return erro("Informe o endereço completo: rua, número, bairro, cidade e UF.");
      const cpfOk = digitos(p.cpf, 11);
      if (cpfOk && cpfOk.length !== 11) return erro("CPF deve ter 11 números.");
      const linha: any = { nome, telefone: tel, cep, rua, numero, complemento: texto(p.complemento, 80).toUpperCase(), bairro, cidade, uf, apelido: texto(p.apelido, 60).toUpperCase(), cpf: cpfOk, pix: texto(p.pix, 140), ativo: p.ativo === false ? false : true };
      const id = texto(p.id, 80);
      if (id) { const { error } = await admin.from("terceirizados").update(linha).eq("id", id); if (error) throw error; return json({ ok: true, id }); }
      const novo = rid("terc");
      const { error } = await admin.from("terceirizados").insert({ id: novo, criado_por: quem, ...linha });
      if (error) throw error;
      return json({ ok: true, id: novo });
    }

    if (op === "buscarVia") {
      const v = await acharVia(p.termo);
      if (!v) return erro("Via não encontrada.", 404);
      const { data: it } = await admin.from("terc_itens").select("id,lote_id,status,retorno").eq("os_id", v.id).in("status", ["enviado", "pronto"]).limit(1);
      let com: any = null;
      if (it && it[0]) { const l = await carregarLote(it[0].lote_id); com = { itemId: it[0].id, loteId: it[0].lote_id, loteCodigo: l && l.codigo, loteStatus: l && l.status, terceirizado: l && l.terceirizado, statusItem: it[0].status }; }
      return json({ ok: true, via: { ...v, statusNome: NOME_STATUS[v.status] || v.status }, com });
    }

    if (op === "lotes") {
      let q = admin.from("terc_lotes").select("id").order("criado_em", { ascending: false }).limit(60);
      if (p.terceirizadoId) q = q.eq("terceirizado_id", texto(p.terceirizadoId, 80));
      if (p.status === "abertos") q = q.in("status", ["aberto", "despachado"]);
      if (p.status === "recebidos") q = q.eq("status", "recebido").limit(30);   // R-350: lotes já recebidos, para consultar os itens
      const { data } = await q;
      const lotes = [];
      for (const r of data || []) { const l = await carregarLote(r.id); if (l) lotes.push(l); }
      return json({ ok: true, lotes });
    }

    if (op === "lotePrint") {
      const lote = await carregarLote(texto(p.loteId, 80));
      if (!lote) return erro("Lote não encontrado.", 404);
      const itens = [];
      for (const i of lote.itens) itens.push({ codigo: i.codigo, retorno: !!i.retorno, texto: i.texto || "", entregaAte: await entregaAteDe(i.os_id, i.tipo_via) });
      return json({ ok: true, lote: { codigo: lote.codigo, terceirizado: lote.terceirizado, status: lote.status, despachadoEm: lote.despachado_em || null }, itens });
    }

    if (op === "loteAberto") {
      const { data } = await admin.from("terc_lotes").select("id").eq("terceirizado_id", texto(p.terceirizadoId, 80)).eq("status", "aberto").order("criado_em", { ascending: false }).limit(1);
      return json({ ok: true, lote: data && data[0] ? await carregarLote(data[0].id) : null });
    }

    if (op === "loteAbrir") {
      const tid = texto(p.terceirizadoId, 80);
      const { data: t } = await admin.from("terceirizados").select("id,ativo").eq("id", tid).maybeSingle();
      if (!t || !t.ativo) return erro("Escolha um terceirizado ativo.");
      const { data: aberto } = await admin.from("terc_lotes").select("id").eq("terceirizado_id", tid).eq("status", "aberto").limit(1);
      if (aberto && aberto[0]) return json({ ok: true, existia: true, lote: await carregarLote(aberto[0].id) });
      const id = rid("lote");
      const { error } = await admin.from("terc_lotes").insert({ id, codigo: await proximoCodigo(), terceirizado_id: tid, criado_por: quem });
      if (error) throw error;
      return json({ ok: true, existia: false, lote: await carregarLote(id) });
    }

    if (op === "loteAdd") {
      const lote = await carregarLote(texto(p.loteId, 80));
      if (!lote) return erro("Lote não encontrado.", 404);
      if (lote.status !== "aberto") return erro("Este lote já foi despachado e não aceita mais itens.", 409);
      const v = await acharVia(p.codigo || p.osId);
      if (!v) return erro("Via não encontrada.", 404);
      const txt = texto(p.texto, 1000).toUpperCase();
      if (txt.length < 3) return erro("Escreva o que o terceirizado deve fazer (informação interna obrigatória).");
      const fotos = fotosOk(p.fotos);
      if (!fotos.length) return erro("A foto é obrigatória: tire uma foto da peça.");
      if (!PODE_ENVIAR.includes(v.status)) return erro("A via está " + (NOME_STATUS[v.status] || v.status) + " e não pode ir para terceirizado.", 409);
      const { data: ja } = await admin.from("terc_itens").select("id").eq("os_id", v.id).in("status", ["enviado", "pronto"]).limit(1);
      if (ja && ja[0]) return erro("Esta via já está com um terceirizado (lote em andamento).", 409);
      const itemId = rid("titem"), obsId = rid("obs");
      const agora = Date.now();
      const retorno = p.retorno === true;
      const desc = "[TERCEIRIZADO — " + lote.terceirizado + (retorno ? " — RETORNO" : "") + "] " + txt;
      if (v.tipoVia === "via") {
        const { data: row } = await admin.from("ordens_servico").select("id,payload").eq("id", v.id).maybeSingle();
        if (!row) return erro("Via não encontrada.", 404);
        const o = row.payload || {};
        const hist = Array.isArray(o.historicoOficina) ? o.historicoOficina : [];
        if (o.status !== "pendencia") hist.push({ em: agora, por: quem, de: o.status, para: "pendencia", terceirizado: lote.terceirizado });
        o.status = "pendencia"; o.statusEm = agora; o.historicoOficina = hist.slice(-50);
        o.terceirizado = { itemId, loteId: lote.id, terceirizadoId: lote.terceirizado_id, nome: lote.terceirizado, retorno, desde: agora };
        o.observacoes = Array.isArray(o.observacoes) ? o.observacoes : [];
        o.observacoes.push({ id: obsId, nome: quem, descricao: desc, notificarPara: [], criadoEm: agora, ciente: false, cienteNome: null, cienteEm: null, fotos, origem: "terceirizada" });
        const { error } = await admin.from("ordens_servico").update({ payload: o, updated_at: new Date().toISOString() }).eq("id", v.id);
        if (error) throw error;
      } else {
        await chamarProducao("status", { id: v.id, status: "pendencia", obs: desc });
      }
      const { error: eI } = await admin.from("terc_itens").insert({ id: itemId, lote_id: lote.id, os_id: v.id, codigo: v.codigo, tipo_via: v.tipoVia, retorno, texto: txt, fotos, obs_id: v.tipoVia === "via" ? obsId : null, status_antes: v.status, criado_por: quem });
      if (eI) throw eI;
      return json({ ok: true, lote: await carregarLote(lote.id) });
    }

    if (op === "loteItemEditar" || op === "loteItemRemover") {
      const { data: it } = await admin.from("terc_itens").select("*").eq("id", texto(p.itemId, 80)).maybeSingle();
      if (!it) return erro("Item não encontrado.", 404);
      const lote = await carregarLote(it.lote_id);
      if (!lote) return erro("Lote não encontrado.", 404);
      // R-317: depois de despachado a oficina ainda pode ajustar só o TEXTO (observação interna) enquanto o terceirizado não devolveu o lote
      const soTexto = op === "loteItemEditar" && p.fotos === undefined && p.retorno === undefined;
      if (lote.status !== "aberto" && !(soTexto && lote.terc_status !== "despachado" && it.status !== "recebido")) return erro("Este lote já foi despachado: não dá mais para editar" + (lote.terc_status === "despachado" ? " (o terceirizado já devolveu)." : "."), 409);
      let row: any = null;
      if (it.tipo_via === "via") { const { data } = await admin.from("ordens_servico").select("id,payload").eq("id", it.os_id).maybeSingle(); row = data; }
      const o = row && row.payload;
      if (op === "loteItemEditar") {
        const txt = p.texto !== undefined ? texto(p.texto, 1000).toUpperCase() : it.texto;
        if (txt.length < 3) return erro("Escreva o que o terceirizado deve fazer.");
        const fotos = p.fotos !== undefined ? fotosOk(p.fotos) : it.fotos;
        if (!fotos.length) return erro("A foto é obrigatória.");
        const retorno = p.retorno !== undefined ? p.retorno === true : it.retorno;
        await admin.from("terc_itens").update({ texto: txt, fotos, retorno }).eq("id", it.id);
        if (o) {
          const ob = (o.observacoes || []).find((x: any) => x.id === it.obs_id);
          if (ob) { ob.descricao = "[TERCEIRIZADO — " + lote.terceirizado + (retorno ? " — RETORNO" : "") + "] " + txt; ob.fotos = fotos; }
          if (o.terceirizado && o.terceirizado.itemId === it.id) o.terceirizado.retorno = retorno;
          await admin.from("ordens_servico").update({ payload: o, updated_at: new Date().toISOString() }).eq("id", it.os_id);
        }
      } else {
        if (o) {
          if (o.terceirizado && o.terceirizado.itemId === it.id) { delete o.terceirizado; if (o.status === "pendencia") { o.status = it.status_antes || "em_producao"; o.statusEm = Date.now(); } }
          o.observacoes = (o.observacoes || []).filter((x: any) => x.id !== it.obs_id);
          await admin.from("ordens_servico").update({ payload: o, updated_at: new Date().toISOString() }).eq("id", it.os_id);
        } else if (it.tipo_via === "op") {
          try { await chamarProducao("status", { id: it.os_id, status: VIA_PARA_OP[it.status_antes] || "em_producao", obs: "Retirada do lote do terceirizado" }); } catch (_) { /* a OP continua como está; o item sai do lote */ }
        }
        await admin.from("terc_itens").delete().eq("id", it.id);
      }
      return json({ ok: true, lote: await carregarLote(lote.id) });
    }

    if (op === "loteDespachar") {
      const lote = await carregarLote(texto(p.loteId, 80));
      if (!lote) return erro("Lote não encontrado.", 404);
      if (lote.status !== "aberto") return erro("Este lote já foi despachado.", 409);
      if (!lote.itens.length) return erro("O lote está vazio: lance pelo menos uma via antes de despachar.");
      const entrega = p.entrega === "maos" ? "maos" : p.entrega === "correios" ? "correios" : "";
      const upd: any = { status: "despachado", despachado_em: new Date().toISOString(), despachado_por: quem };
      let etiqueta: any = null;
      if (entrega === "correios") {
        const peso = pesoNum(p.pesoG);
        if (!peso) return erro("Digite o peso das peças (em gramas) para calcular o seguro.");
        const { data: t } = await admin.from("terceirizados").select("*").eq("id", lote.terceirizado_id).maybeSingle();
        const loja = lojaEcommerce(config);
        const caixa = await caixaDe(p);
        const seguro = calcSeguro(peso, await ouro18kDoDia(config));
        const srv = await servicoMaisBarato(so(loja.cep), String(t.cep || ""), caixa, seguro);
        const pre = await criarPrePostagem(parteLoja(loja), parteTerc(t), srv, caixa, seguro, lote.itens.length);
        etiqueta = { codigo: pre.codigo, idPrePostagem: pre.idPrePostagem, servico: srv.servico, valor: srv.valor, seguro, caixa, em: new Date().toISOString() };
        Object.assign(upd, { peso_g: peso, seguro, etiqueta });
      }
      if (entrega) upd.entrega = entrega;
      const { error } = await admin.from("terc_lotes").update(upd).eq("id", lote.id);
      if (error) throw error;
      return json({ ok: true, etiqueta: etiqueta ? { codigo: etiqueta.codigo, servico: etiqueta.servico, valor: etiqueta.valor, seguro: etiqueta.seguro } : null, lote: await carregarLote(lote.id) });
    }

    if (op === "receber") {
      const v = await acharVia(p.termo || p.codigo);
      if (!v) return erro("Via não encontrada.", 404);
      const { data: its } = await admin.from("terc_itens").select("*").eq("os_id", v.id).in("status", ["enviado", "pronto"]).limit(1);
      const it = its && its[0];
      if (!it) return erro("Esta via não está com nenhum terceirizado.", 404);
      const lote = await carregarLote(it.lote_id);
      if (!lote || lote.status === "aberto") return erro("O lote desta via ainda não foi despachado. Despache o lote antes de receber.", 409);
      const agora = Date.now();
      if (v.tipoVia === "via") {
        const { data: row } = await admin.from("ordens_servico").select("id,payload").eq("id", v.id).maybeSingle();
        const o = (row && row.payload) || {};
        const hist = Array.isArray(o.historicoOficina) ? o.historicoOficina : [];
        hist.push({ em: agora, por: quem, de: o.status, para: "em_producao", terceirizado: lote.terceirizado });
        o.status = "em_producao"; o.statusEm = agora; o.historicoOficina = hist.slice(-50);
        delete o.terceirizado;
        o.observacoes = Array.isArray(o.observacoes) ? o.observacoes : [];
        o.observacoes.push({ id: rid("obs"), nome: quem, descricao: "[TERCEIRIZADO — " + lote.terceirizado + "] RECEBIDA DE VOLTA NA FÁBRICA", notificarPara: [], criadoEm: agora, ciente: false, cienteNome: null, cienteEm: null, fotos: [], origem: "terceirizada" });
        const { error } = await admin.from("ordens_servico").update({ payload: o, updated_at: new Date().toISOString() }).eq("id", v.id);
        if (error) throw error;
      } else {
        await chamarProducao("status", { id: v.id, status: "em_producao", obs: "Recebida do terceirizado " + lote.terceirizado });
      }
      await admin.from("terc_itens").update({ status: "recebido", recebido_em: new Date().toISOString(), recebido_por: quem }).eq("id", it.id);
      const { data: resta } = await admin.from("terc_itens").select("id").eq("lote_id", lote.id).in("status", ["enviado", "pronto"]).limit(1);
      if (!resta || !resta[0]) await admin.from("terc_lotes").update({ status: "recebido" }).eq("id", lote.id);
      return json({ ok: true, via: { codigo: v.codigo }, lote: await carregarLote(lote.id) });
    }

    // ===== R-315: link direto pelo WhatsApp oficial (Meta), modelo de UTILIDADE curto — só o link =====
    if (op === "modeloSolicitar" || op === "linkEnviar") {
      const tk = Deno.env.get("WHATSAPP_CLOUD_TOKEN"), waba = Deno.env.get("WHATSAPP_WABA_ID"), pid = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
      const G = "https://graph.facebook.com/v21.0";
      const metaLista = async () => { if (!tk || !waba) return null; const r = await fetch(`${G}/${waba}/message_templates?limit=200&fields=name,status,category,rejected_reason`, { headers: { Authorization: "Bearer " + tk } }); const j: any = await r.json().catch(() => ({})); return r.ok && Array.isArray(j.data) ? j.data : null; };
      const lerModelo = async () => (await admin.from("meta_modelos").select("*").eq("chave", "terc_link").maybeSingle()).data;
      const sincronizaModelo = async () => {   // promove a versão aprovada (mesma lógica da tela Modelos de mensagem)
        const m = await lerModelo(); if (!m) return null; const lista = await metaLista(); if (!lista) return m;
        const por: Record<string, any> = {}; for (const t of lista) por[t.name] = t;
        const upd: any = {}; const r = m.rascunho_nome && por[m.rascunho_nome];
        if (r) { if (r.status === "APPROVED") Object.assign(upd, { nome_template: m.rascunho_nome, corpo: m.rascunho_corpo, categoria: r.category || m.categoria, status: "APPROVED", botao_dinamico: !!m.rascunho_botao_dinamico, rascunho_botao_dinamico: false, rascunho_nome: null, rascunho_corpo: null, rascunho_status: null, rascunho_motivo: null }); else if (r.status !== m.rascunho_status) Object.assign(upd, { rascunho_status: r.status, rascunho_motivo: r.status === "REJECTED" ? String(r.rejected_reason || "") : null }); }
        if (Object.keys(upd).length) { upd.atualizado_em = new Date().toISOString(); await admin.from("meta_modelos").update(upd).eq("chave", "terc_link"); return await lerModelo(); }
        return m;
      };
      if (op === "modeloSolicitar") {
        if (!podePagar) return erro("Só a diretoria solicita a aprovação do modelo.", 403);
        if (!tk || !waba) return erro("Faltam as chaves da Meta no servidor.", 409);
        const ex = await sincronizaModelo();
        if (ex && ex.status === "APPROVED") return json({ ok: true, status: "APPROVED" });
        if (ex && ex.rascunho_nome && ["PENDING", "IN_APPEAL"].includes(String(ex.rascunho_status))) return json({ ok: true, status: "PENDING", nome: ex.rascunho_nome });
        const lista = (await metaLista()) || []; let maior = 0;
        for (const t of lista) { const mm = String(t.name).match(/^terc_link_v(\d+)$/); if (mm) maior = Math.max(maior, Number(mm[1])); }
        const nome = "terc_link_v" + (maior + 1);
        const corpo = "Olá, {{1}}. As peças da Vilaça Joias para você estão no link abaixo.";
        const extras = [{ type: "BUTTONS", buttons: [{ type: "URL", text: "Abrir peças", url: "https://vilaca.app/terc.html?t={{1}}", example: "https://vilaca.app/terc.html?t=exemplo123" }] }];
        const components = [{ type: "BODY", text: corpo, example: { body_text: [["Antonio"]] } }, { type: "BUTTONS", buttons: [{ type: "URL", text: "Abrir peças", url: "https://vilaca.app/terc.html?t={{1}}", example: ["https://vilaca.app/terc.html?t=exemplo123"] }] }];
        const r = await fetch(`${G}/${waba}/message_templates`, { method: "POST", headers: { Authorization: "Bearer " + tk, "Content-Type": "application/json" }, body: JSON.stringify({ name: nome, language: "pt_BR", category: "UTILITY", components }) });
        const j: any = await r.json().catch(() => ({}));
        if (!r.ok || !j.id) { const e = j && j.error; return erro("A Meta recusou: " + String((e && (e.error_user_msg || e.error_user_title || e.message)) || r.status).slice(0, 300), 409); }
        const linha = { rascunho_nome: nome, rascunho_corpo: corpo, rascunho_status: String(j.status || "PENDING"), rascunho_motivo: null, rascunho_botao_dinamico: true, atualizado_em: new Date().toISOString() };
        if (ex) await admin.from("meta_modelos").update(linha).eq("chave", "terc_link");
        else await admin.from("meta_modelos").insert({ chave: "terc_link", local_nome: "Link do terceirizado", descricao: "Envia só o link das peças ao terceirizado (O.S. Terceirizada). Pede Utilidade (mais barata).", nome_template: "terc_link_v0", categoria: "UTILITY", corpo: "Olá, {{1}}. Segue o link.", exemplos: ["Antonio"], variaveis: ["Nome do terceirizado"], status: "PENDING", ordem: 90, extras, botao_dinamico: true, ...linha });
        return json({ ok: true, status: linha.rascunho_status, nome });
      }
      // linkEnviar
      const lote = await carregarLote(texto(p.loteId, 80));
      if (!lote) return erro("Lote não encontrado.", 404);
      const m = await sincronizaModelo();
      if (!m || m.status !== "APPROVED") return erro("O modelo do WhatsApp ainda não foi aprovado pela Meta. Use \"Enviar no WhatsApp\" manual por enquanto.", 409);
      if (!tk || !pid) return erro("API oficial sem token configurado.", 409);
      const { data: t } = await admin.from("terceirizados").select("nome,apelido,telefone").eq("id", lote.terceirizado_id).maybeSingle();
      const fone = so(t && t.telefone); if (fone.length < 10) return erro("O terceirizado está sem telefone válido.", 409);
      const { data: ex2 } = await admin.from("terc_links").select("token").eq("lote_id", lote.id).eq("revogado", false).limit(1);
      let token = ex2 && ex2[0] && ex2[0].token;
      if (!token) { token = novoToken(); const { error } = await admin.from("terc_links").insert({ token, terceirizado_id: lote.terceirizado_id, lote_id: lote.id, criado_em: new Date().toISOString() }); if (error) throw error; }
      const nomeT = String((t && (t.apelido || String(t.nome).split(" ")[0])) || "").toLowerCase().replace(/(^|\s)\S/g, (c: string) => c.toUpperCase()) || "tudo bem";
      const r = await fetch(`${G}/${pid}/messages`, { method: "POST", headers: { Authorization: "Bearer " + tk, "Content-Type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", to: "55" + fone, type: "template", template: { name: m.nome_template, language: { code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text: nomeT }] }, { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: token }] }] } }) });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok || !(j.messages && j.messages[0])) { const e = j && j.error; return erro("Meta: " + String((e && (e.error_user_msg || e.message)) || r.status).slice(0, 200), 502); }
      return json({ ok: true, enviado: true, para: "55" + fone.slice(0, 2) + "*****" + fone.slice(-4) });
    }

    // ===== R-313: link do lote, valores, avisos, pagamento (Gastos) e etiqueta =====
    if (op === "linkLote") {
      const lote = await carregarLote(texto(p.loteId, 80));
      if (!lote) return erro("Lote não encontrado.", 404);
      const { data: ex } = await admin.from("terc_links").select("token").eq("lote_id", lote.id).eq("revogado", false).limit(1);
      let token = ex && ex[0] && ex[0].token;
      if (!token) { token = novoToken(); const { error } = await admin.from("terc_links").insert({ token, terceirizado_id: lote.terceirizado_id, lote_id: lote.id, criado_em: new Date().toISOString() }); if (error) throw error; }
      const { data: t } = await admin.from("terceirizados").select("nome,apelido,telefone").eq("id", lote.terceirizado_id).maybeSingle();
      return json({ ok: true, loteId: lote.id, url: "https://vilaca.app/terc.html?t=" + token, nome: (t && (t.apelido || t.nome)) || "", telefone: podeValores && t ? t.telefone : "" });
    }
    if (op === "itemValor") {
      if (!podeValores) return erro("Só a diretoria e a oficina editam valores.", 403);
      const v = dinheiro(p.valor);
      if (!Number.isFinite(v) || v < 0) return erro("Informe um valor válido (pode ser zero).");
      const { data: it } = await admin.from("terc_itens").select("id,pago").eq("id", texto(p.itemId, 80)).maybeSingle();
      if (!it) return erro("Item não encontrado.", 404);
      if (it.pago) return erro("Este item já foi pago.", 409);
      await admin.from("terc_itens").update({ valor: r2(v) }).eq("id", it.id);
      return json({ ok: true });
    }
    if (op === "avisos") {
      if (!podeValores) return json({ ok: true, prontos: [], retirada: [] });
      const { data: its } = await admin.from("terc_itens").select("id,codigo,status,retorno,terc_lotes!inner(codigo,terceirizado_id,terc_status,terc_entrega,status)").eq("status", "pronto").limit(200);
      const { data: ts } = await admin.from("terceirizados").select("id,nome,apelido");
      const nm = (id: string) => { const t = (ts || []).find((x: any) => x.id === id); return t ? (t.apelido || t.nome) : ""; };
      const prontos = (its || []).map((i: any) => ({ codigo: i.codigo, terceirizado: nm(i.terc_lotes.terceirizado_id), lote: i.terc_lotes.codigo, entrega: i.terc_lotes.terc_status === "despachado" ? i.terc_lotes.terc_entrega : null, despachado: i.terc_lotes.terc_status === "despachado" }));
      return json({ ok: true, prontos, retirada: prontos.filter((x) => x.despachado && x.entrega === "maos") });
    }
    // R-350 (16/12, Felipe): "a pagar" = serviço ainda não pago que o terceirizado já devolveu — ele despachou de volta OU a via/lote já foi recebido na Fábrica.
    const devolvido = (i: any) => i.terc_lotes.terc_status === "despachado" || i.terc_lotes.status === "recebido" || i.status === "recebido";
    if (op === "resumoTerceirizados") {
      if (!podeValores) return erro("Sem permissão.", 403);
      const { data: its } = await admin.from("terc_itens").select("id,codigo,texto,valor,pago,status,retorno,pronto_em,recebido_em,terc_lotes!inner(id,codigo,terceirizado_id,terc_status,status)").eq("pago", false).limit(1000);
      const { data: pgs } = await admin.from("terc_pagamentos").select("*").order("pago_em", { ascending: false }).limit(200);
      const dev: Record<string, any> = {}, semValor: Record<string, any[]> = {};
      for (const i of (its || []) as any[]) {
        if (!devolvido(i)) continue;
        const k = i.terc_lotes.terceirizado_id;
        const linha = { id: i.id, codigo: i.codigo, texto: String(i.texto || "").slice(0, 160), valor: i.valor, retorno: !!i.retorno, lote: i.terc_lotes.codigo, loteId: i.terc_lotes.id, recebido: i.status === "recebido" };
        if (i.valor === null || i.valor === undefined) { (semValor[k] = semValor[k] || []).push(linha); continue; }   // devolvido sem valor: aparece para a diretoria informar o valor
        dev[k] = dev[k] || { total: 0, itens: [] };
        dev[k].total = r2(dev[k].total + Number(i.valor)); dev[k].itens.push(linha);
      }
      return json({ ok: true, devendo: dev, semValor, pagamentos: pgs || [] });
    }
    if (op === "terceirizadoPagar") {
      if (!podePagar) return erro("Só a diretoria paga terceirizados.", 403);
      const tid = texto(p.terceirizadoId, 80), loteId = texto(p.loteId, 80);   // R-350: loteId (opcional) paga só aquele lote
      const FORMAS = ["PIX", "DINHEIRO", "TRANSFERÊNCIA"]; const forma = FORMAS.includes(String(p.forma || "").toUpperCase()) ? String(p.forma).toUpperCase() : "PIX";
      const { data: t } = await admin.from("terceirizados").select("nome").eq("id", tid).maybeSingle();
      if (!t) return erro("Terceirizado não encontrado.", 404);
      const { data: its } = await admin.from("terc_itens").select("id,codigo,valor,status,terc_lotes!inner(id,codigo,terceirizado_id,terc_status,status)").eq("terc_lotes.terceirizado_id", tid).eq("pago", false).not("valor", "is", null);
      const lista = ((its || []) as any[]).filter((i) => devolvido(i) && (!loteId || i.terc_lotes.id === loteId));
      if (!lista.length) return erro(loteId ? "Nada a pagar neste lote." : "Nada a pagar para este terceirizado.", 409);
      const total = r2(lista.reduce((s, i) => s + Number(i.valor), 0));
      const pagId = rid("tpg"); let gastoId: string | null = null; const hoje = hojeBR();
      if (total > 0) {
        gastoId = "g" + crypto.randomUUID().replace(/-/g, "").slice(0, 15);
        const { error } = await admin.from("gastos").insert({ id: gastoId, payload: { id: gastoId, nome: "TERCEIRIZADO — " + t.nome, categoria: "Terceirizado", valor: total, lojaId: "loja_ec", status: "pago", pago: true, vencimento: hoje, dataPagamento: hoje, formaPagamento: forma, criadoEm: hoje, responsavel: quem, obs: "Pagamento de " + lista.length + " serviço(s) terceirizado(s): " + lista.map((i) => i.codigo).join(", ") } });
        if (error) throw error;
      }
      const { error: e2 } = await admin.from("terc_pagamentos").insert({ id: pagId, terceirizado_id: tid, valor: total, itens: lista.map((i) => ({ id: i.id, codigo: i.codigo, valor: i.valor, lote: i.terc_lotes.codigo })), pago_em: new Date().toISOString(), pago_por: quem, gasto_id: gastoId });
      if (e2) throw e2;
      await admin.from("terc_itens").update({ pago: true, pagamento_id: pagId }).in("id", lista.map((i) => i.id));
      return json({ ok: true, total, gastoId, qtd: lista.length, forma });
    }
    if (op === "etiquetaPdf") {
      const { data: l } = await admin.from("terc_lotes").select("*").eq("id", texto(p.loteId, 80)).maybeSingle();
      if (!l) return erro("Lote não encontrado.", 404);
      const cod = p.lado === "reverso" ? (l.terc_reverso || {}).codigo : (l.etiqueta || {}).codigo;
      if (!cod) return erro("Este lote não tem etiqueta dos Correios.", 404);
      return json({ ok: true, nome: "etiqueta-" + cod + ".pdf", base64: await rotuloPdf(String(cod)), codigo: cod });
    }

    return erro("operação desconhecida");
  } catch (e: any) {
    console.error(e);
    return json({ error: String((e && (e.message || e.error_description)) || JSON.stringify(e)) }, (e && e.status) || 500);
  }
});
