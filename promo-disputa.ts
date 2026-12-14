// promo-disputa v1 (10/12/2026, R-226) — DEVOLUÇÃO COM PENDÊNCIA da Promoção: conversa (chat) no card do cliente e resolução.
// Público (token): chat {token} · msg {token, texto} (só com a devolução em pendência).
// Gestão (sess_ diretoria/gerente): admMsg · admAceitarCancelamento (estorna na adquirente via promo-api admCancelar, cancela a venda, NÃO gera crédito,
//   a peça NÃO volta ao estoque: entra como INSUMO — metal pela peça (ouro/prata) e peso = FATOR, F1,0 = 1 g) · admDevolverCliente (nova pré-postagem loja→cliente; mesma joia).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const so = (v: any) => String(v ?? "").replace(/\D/g, "");
const txt = (v: any, n = 300) => String(v ?? "").trim().slice(0, n);
const agoraISO = () => new Date().toISOString();
const PESO_METAL_PADRAO: Record<string, string> = { ouro: "ins_ouro750", prata: "ins_prata925" };

async function gestaoConfig(): Promise<any> { const { data } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); return (data && data.payload) || {}; }
async function promoConfig(): Promise<any> { const { data } = await admin.from("site_config").select("payload").eq("id", "promocao").maybeSingle(); return (data && data.payload) || {}; }
function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
const CORREIOS_REFORMA: Record<string, string> = { correios_usuario: "correiosUsuario", correios_codigo_acesso: "correiosCodigoAcesso", correios_cartao_postagem: "correiosCartao" };
async function segredo(chave: string): Promise<string> {
  const { data } = await admin.from("site_segredos").select("valor").eq("chave", chave).maybeSingle();
  if (data && data.valor) return data.valor;
  if (CORREIOS_REFORMA[chave]) { const { data: r } = await admin.from("reforma_config").select("payload").eq("id", "segredos").maybeSingle(); return (r && r.payload && r.payload[CORREIOS_REFORMA[chave]]) || ""; }
  return "";
}
async function correiosToken(): Promise<string> {
  const usuario = await segredo("correios_usuario"), codigo = await segredo("correios_codigo_acesso"), cartao = await segredo("correios_cartao_postagem");
  if (!usuario || !codigo || !cartao) throw new Error("Envio pelos Correios ainda não configurado.");
  const r = await fetch("https://api.correios.com.br/token/v1/autentica/cartaopostagem", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Basic " + btoa(usuario + ":" + codigo) }, body: JSON.stringify({ numero: cartao }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.token) throw new Error("Correios recusou o acesso: " + (j.msgs || j.message || r.status));
  return j.token;
}
const pedidoPorToken = async (token: string) => { if (String(token || "").length < 16) return null; const { data } = await admin.from("site_pedidos").select("*").eq("token", String(token)).eq("origem", "promo").maybeSingle(); return data; };
const estado = (d: any) => ({ status: d.status, msgs: d.chat || [], aberto: d.status === "pendencia", devolvida: d.envioDevolucao ? { codigoRastreio: d.envioDevolucao.codigoRastreio, em: d.envioDevolucao.em } : null, canceladaEm: d.canceladaEm || null });
async function gravarChat(p: any, d: any, de: string, nome: string, texto: string) {
  const chat = [...(d.chat || []), { de, nome, texto, em: agoraISO() }].slice(-100);
  await admin.from("site_pedidos").update({ devolucao: { ...d, chat }, updated_at: agoraISO() }).eq("id", p.id);
}
function metalDe(prod: any): string {
  const n = String((prod && prod.nome) || "").toUpperCase(), t = String((prod && prod.tipoVenda) || "").toUpperCase();
  if (/(^|[^A-ZÀ-Ú])OURO([^A-ZÀ-Ú]|$)/.test(n) || t.includes("OURO")) return "ouro";
  if (/(^|[^A-ZÀ-Ú])PRATA([^A-ZÀ-Ú]|$)/.test(n) || t.includes("PRATA")) return "prata";
  return "";
}

async function resolver(op: string, b: any, user: any, senha: string) {
  const { data: p } = await admin.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).eq("origem", "promo").maybeSingle(); if (!p) return { error: "Pedido não encontrado." };
  const d = p.devolucao; if (!d) return { error: "Este pedido não tem devolução." };
  const hist = (acao: string) => [...(p.historico || []), { em: agoraISO(), por: user.nome, acao: "Devolução: " + acao }];
  if (op === "admMsg") {
    const t = txt(b.texto, 600); if (!t) return { error: "Escreva a mensagem." };
    if (!["pendencia", "devolvida", "cancelada"].includes(d.status)) return { error: "A conversa fica aberta só quando há pendência." };
    await gravarChat(p, d, "loja", String(user.apelido || user.nome || "Vilaça Joias").split(" ")[0], t); return { ok: true };
  }
  if (op === "admChat") return { ok: true, ...estado(d) };
  if (d.status !== "pendencia") return { error: "Só resolve quando a conferência encontrou pendência." };
  if (op === "admAceitarCancelamento") {
    const it = (p.itens || [])[0] || {}; const { data: pr } = await admin.from("produtos_estoque").select("payload").eq("id", it.produtoId).maybeSingle(); const prod = (pr && pr.payload) || {};
    const metal = ["ouro", "prata"].includes(String(b.metal)) ? String(b.metal) : metalDe(prod);
    if (!metal) return { error: "Não achei se a peça é ouro ou prata. Informe o metal.", precisaMetal: true };
    const peso = Number(String(prod.fator ?? "").replace(",", ".")); if (!(peso > 0)) return { error: "A peça não tem fator cadastrado (peso em gramas)." };
    const { data: cfgI } = await admin.from("insumos").select("payload").eq("id", "_config").maybeSingle(); const mapa: Record<string, string> = { ...PESO_METAL_PADRAO, ...((cfgI && cfgI.payload && cfgI.payload.pesoMetal) || {}) };
    const insumoId = mapa[metal]; if (!insumoId) return { error: "Insumo do metal não configurado." };
    // 1) dinheiro de volta pela adquirente (cancela a venda; sem crédito)
    const r = await fetch((Deno.env.get("SUPABASE_URL") || "") + "/functions/v1/promo-api", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "") }, body: JSON.stringify({ op: "admCancelar", params: { id: p.id, motivo: "Devolução com pendência — cancelamento aceito (peça vira insumo)", estornadoManual: b.estornadoManual === true }, senha }) });
    const j = await r.json().catch(() => ({})); if (!r.ok || j.error) return { error: j.error || "Não consegui estornar.", precisaManual: j.precisaManual };
    // 2) a peça NÃO volta ao estoque (o cancelamento devolveu 1 un.; tira de novo)
    const erros: string[] = [];
    const { error: e1 } = await admin.rpc("registrar_movimento_estoque", { p_produto_id: it.produtoId, p_loja_id: p.loja_id, p_tipo_movimento: "AJUSTE_INVENTARIO", p_quantidade: -Math.max(1, Math.floor(Number(it.quantidade)) || 1), p_usuario: user.nome, p_referencia_id: String((p.pagamento || {}).vendaId || p.id), p_observacao: "Devolução com pendência #" + p.numero + ": peça virou insumo, não volta ao estoque" }); if (e1) erros.push("estoque: " + e1.message);
    // 3) entra no insumo do metal, peso = fator (F1,0 = 1 g)
    const { data: mv, error: e2 } = await admin.from("insumos_movimentos").insert({ insumo_id: insumoId, loja_id: p.loja_id, local: "loja", tipo: "AJUSTE", quantidade: Math.round(peso * (Math.max(1, Math.floor(Number(it.quantidade)) || 1)) * 10000) / 10000, payload: { por: user.nome, obs: "Devolução de venda online #" + p.numero + ": peça não restituível entra como insumo (fator " + prod.fator + " = " + peso + " g)", origem: "devolucao", pedido: p.id } }).select("id"); if (e2) erros.push("insumo: " + e2.message);
    const nova = { ...d, status: "cancelada", canceladaEm: agoraISO(), insumo: { insumoId, metal, pesoG: peso, movimentoId: mv && mv[0] && mv[0].id }, ...(erros.length ? { erros } : {}), historico: [...(d.historico || []), { em: agoraISO(), por: user.nome, acao: "cancelamento aceito: dinheiro devolvido; peça entrou como insumo (" + metal + ", " + peso + " g)" }] };
    await admin.from("site_pedidos").update({ devolucao: { ...nova, chat: [...(d.chat || []), { de: "loja", nome: "Vilaça Joias", texto: "Cancelamento aceito. O valor está sendo devolvido pelo mesmo meio de pagamento.", em: agoraISO() }] }, historico: hist("cancelamento aceito — peça como insumo (" + metal + " " + peso + " g)"), updated_at: agoraISO() }).eq("id", p.id);
    return { ok: true, metal, pesoG: peso, erros };
  }
  if (op === "admDevolverCliente") {
    const cfg = await gestaoConfig(); const l = (cfg.lojas || []).find((x: any) => x.id === p.loja_id) || {}; const pc = await promoConfig(); const pk = pc.pacote || {};
    const env = p.envio || {}, e = env.endereco || {}, cli = p.cliente || {}; const tel = so(l.telefone), telC = so(cli.telefone);
    const corpo = { idCorreios: await segredo("correios_usuario"),
      remetente: { nome: l.razaoSocial || l.nome, cpfCnpj: so(l.cnpj), dddTelefone: tel.slice(0, 2), telefone: tel.slice(2), endereco: { cep: so(l.cep), logradouro: l.endereco, numero: l.numero, complemento: l.complemento || "", bairro: l.bairro, cidade: l.cidade, uf: l.estado } },
      destinatario: { nome: cli.nome, cpfCnpj: cli.cpf, dddCelular: telC.slice(-11, -9), celular: telC.slice(-9), email: cli.email, endereco: { cep: e.cep, logradouro: e.logradouro, numero: e.numero, complemento: e.complemento, bairro: e.bairro, cidade: e.cidade, uf: e.uf } },
      codigoServico: env.codigoServico, pesoInformado: String(pk.pesoG || 300), codigoFormatoObjetoInformado: "2", alturaInformada: String(pk.altura || 5), larguraInformada: String(pk.largura || 11), comprimentoInformado: String(pk.comprimento || 16),
      cienteObjetoNaoProibido: "1", numeroCartaoPostagem: await segredo("correios_cartao_postagem"),
      itensDeclaracaoConteudo: [{ conteudo: ((p.itens || [])[0] || {}).nome || "JOIA", quantidade: String(Math.max(1, Math.floor(Number(((p.itens || [])[0] || {}).quantidade)) || 1)), valor: String((Number(p.subtotal) || 0) / Math.max(1, Math.floor(Number(((p.itens || [])[0] || {}).quantidade)) || 1)) }] };
    const t = await correiosToken();
    const r = await fetch("https://api.correios.com.br/prepostagem/v1/prepostagens", { method: "POST", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({})); if (!r.ok || !j.codigoObjeto) return { error: "Correios não gerou a etiqueta: " + JSON.stringify(j.msgs || j).slice(0, 300) };
    const nova = { ...d, status: "devolvida", envioDevolucao: { codigoRastreio: j.codigoObjeto, idPrePostagem: j.id, em: agoraISO() }, chat: [...(d.chat || []), { de: "loja", nome: "Vilaça Joias", texto: "Vamos devolver a sua peça. Rastreio: " + j.codigoObjeto, em: agoraISO() }], historico: [...(d.historico || []), { em: agoraISO(), por: user.nome, acao: "peça devolvida ao cliente — rastreio " + j.codigoObjeto }] };
    await admin.from("site_pedidos").update({ devolucao: nova, historico: hist("peça devolvida ao cliente — rastreio " + j.codigoObjeto), updated_at: agoraISO() }).eq("id", p.id);
    return { ok: true, codigoRastreio: j.codigoObjeto };
  }
  return { error: "op desconhecida" };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  const op = String(b.op || ""), params = b.params || {};
  try {
    if (op === "chat" || op === "msg") {
      const p = await pedidoPorToken(params.token); if (!p || !p.devolucao) return json({ error: "Devolução não encontrada." }, 404);
      if (op === "msg") {
        const t = txt(params.texto, 600); if (!t) return json({ error: "Escreva a mensagem." }, 400);
        if (p.devolucao.status !== "pendencia") return json({ error: "A conversa está encerrada." }, 400);
        const nome = String((p.cliente || {}).nome || "Cliente").trim().split(/\s+/)[0];
        await gravarChat(p, p.devolucao, "cliente", nome, t);
        const { data: p2 } = await admin.from("site_pedidos").select("devolucao").eq("id", p.id).maybeSingle(); return json({ ok: true, ...estado((p2 && p2.devolucao) || p.devolucao) });
      }
      return json({ ok: true, ...estado(p.devolucao) });
    }
    if (op.startsWith("adm")) {
      const cfg = await gestaoConfig(); const user = (cfg.users || []).find((u: any) => sessaoValida(u, b.senha));
      if (!user) return json({ error: "Sessão inválida ou expirada." }, 401);
      if (!(user.nivel === "diretoria" || user.nivel === "gerente")) return json({ error: "Só a gestão resolve devolução." }, 403);
      const r: any = await resolver(op, params, user, b.senha); return json(r, r && r.error ? 400 : 200);
    }
    return json({ error: "op desconhecida" }, 400);
  } catch (e) { console.error(e); return json({ error: String((e as any)?.message || e) }, 500); }
});
