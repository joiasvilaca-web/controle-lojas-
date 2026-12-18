import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

/** reforma-vinculo — v2 (07/12/2026, R-186): orçamento do Serviço On Line vinculado à via presencial (Pedido/Venda). Ops: abertosDoCliente, converterPresencial, sincronizarVia, renumerarViaCiente. Mesma sessão (`senha`) e mesma tabela (reforma_pedidos) da reforma-api. */

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const LOJA_ENVIO = "loja_ec";                       // v6: pedido que vai/volta pelos Correios é do Ecommerce
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const STATUS = {
  NOVO: "novo", ORCADO: "orcado", APROVADO: "aprovado", RECUSADO: "recusado",
  EM_CUSTODIA: "em_custodia", OS_GERADA: "os_gerada", PRONTO: "pronto", ENVIADO: "enviado",
  ENTREGUE: "entregue", CANCELADO: "cancelado",
};
function ehFab(p: any) { return !!p && p.tipo === "fabricacao"; }
/** v6: peça de serviço que o cliente manda pelos Correios — depois do ciente falta o código reverso e o rastreio. */
function faltaEnvioCliente(p: any) {
  return !ehFab(p) && p.entrega?.modo === "correios" && !!p.os && !p.custodia?.entrada && !["cancelado", "entregue"].includes(p.status) && !(p.envioCliente?.reverso && p.envioCliente?.rastreio);
}
/** R-188: só pede Ciente (notifica) quando a peça vem pelos Correios (ou é fabricação). Entrega na loja: o Ciente acontece na chegada, pelo Pedido (R-186). */
function pedeCienteAgora(p: any) { return ehFab(p) || p.entrega?.modo === "correios"; }

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function onlyDigits(s: unknown) { return String(s || "").replace(/\D/g, ""); }
function maiusc(s: unknown) { return s == null ? "" : String(s).trim().toUpperCase(); }
function num(v: unknown) { let s = String(v ?? "").trim(); if (s.includes(",")) s = s.replace(/\./g, "").replace(",", "."); const n = Number(s); return isNaN(n) ? NaN : n; }
function round2(v: number) { return Math.round(v * 100) / 100; }
function hojeBR() { return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); }
function addDias(iso: string, n: number) { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function sessoesVivas(u: any): any[] { const agora = Date.now(); return (Array.isArray(u.sessoes) ? u.sessoes : []).filter((s: any) => s && s.token && (!s.exp || Number(s.exp) > agora)); }
function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_")) return false;
  if (u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return sessoesVivas(u).some((s: any) => s.token === senha);
}
function moduloAtivo(user: any): boolean {
  const perm = user.permissoes;
  if (perm && perm.reforma && typeof perm.reforma.ativo === "boolean") return perm.reforma.ativo;
  if (user.nivel === "diretoria" || user.nivel === "gerente") return true;
  if (user.nivel === "oficina") return false;
  return true;
}
function lojasDaSessao(u: any, token: string): string[] {
  const base: string[] = Array.isArray(u?.lojas) ? u.lojas.map(String) : [];
  const s = (Array.isArray(u?.sessoes) ? u.sessoes : []).find((x: any) => x && x.token === token);
  const e = s && s.lojaExtra;
  return e && e.id && Number(e.ate) > Date.now() && !base.includes(String(e.id)) ? [...base, String(e.id)] : base;
}
function gestaoTotal(u: any) { return u.nivel === "diretoria" || u.nivel === "gerente"; }
async function loadConfig() { const { data, error } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); if (error) throw error; return (data && data.payload) || {}; }
function lojaDe(config: any, id: string) { return (config.lojas || []).find((l: any) => l.id === id) || null; }
async function getPedido(id: string) { const { data, error } = await admin.from("reforma_pedidos").select("*").eq("id", id).maybeSingle(); if (error) throw error; if (data) normalizar(data.payload); return data; }
async function salvarPedido(row: any, payload: any) {
  const { error } = await admin.from("reforma_pedidos").update({ payload, status: payload.status, loja_id: payload.lojaId || null, updated_at: new Date().toISOString() }).eq("id", row.id);
  if (error) throw error;
}
function evento(p: any, tipo: string, por: string, detalhe?: string) { p.historico = Array.isArray(p.historico) ? p.historico : []; p.historico.push({ em: Date.now(), tipo, por, detalhe: detalhe || "" }); }
function orcamentoExpirado(p: any) { return p.status === STATUS.ORCADO && p.orcamento && p.orcamento.validadeAte && p.orcamento.validadeAte < hojeBR(); }
function normalizar(p: any) {
  if (!p || Array.isArray(p.itens)) return p;
  const c = p.custodia || {};
  p.itens = [{
    id: "it_legado", descricao: p.descricao || "", servico: p.servico || "outro", servicoNome: p.servicoNome || "", pesoInformado: p.pesoInformado || null,
    fotos: p.fotos || [], obsCliente: "",
    orcamento: p.orcamento ? { valor: p.orcamento.valor, obsPublica: p.orcamento.observacoesCliente || "", obsInterna: p.orcamento.observacoesInternas || "", inviavel: false } : null,
    aprovado: p.aceite ? true : (p.recusa ? false : null),
    custodia: { entrada: c.entrada ? { peso: c.entrada.peso, teor: c.entrada.teor, teorObs: c.entrada.teorObs, lacre: c.entrada.lacre, fotos: c.entrada.fotos || [] } : null,
      saida: c.saida ? { peso: c.saida.peso, lacre: c.saida.lacre, fotos: c.saida.fotos || [] } : null },
  }];
  p.entrega = p.entrega || { modo: "loja", lojaId: p.lojaId };
  p.devolucao = p.devolucao || { modo: "retirar", lojaId: p.lojaId };
  if (p.orcamento && !p.orcamento.frete) p.orcamento.frete = { ida: null, volta: null, gratis: false, reembolsarIda: false, gratisAcima: null };
  p.versao = 2;
  return p;
}
function itensAprovados(p: any) { return (p.itens || []).filter((it: any) => it.aprovado === true); }
function subtotalItens(itens: any[]) { return round2(itens.reduce((s: number, it: any) => s + (Number(it.orcamento?.valor) || 0), 0)); }
function calcularTotais(p: any, itens: any[]) {
  const o = p.orcamento || {}; const fr = o.frete || {};
  const subtotal = subtotalItens(itens);
  const voltaCorreios = p.devolucao?.modo === "correios" && fr.volta && Number(fr.volta.valor) > 0;
  const gratisRegra = fr.gratisAcima != null && Number(fr.gratisAcima) > 0 && subtotal >= Number(fr.gratisAcima);
  const gratis = !!fr.gratis || gratisRegra;
  const freteVolta = voltaCorreios ? Number(fr.volta.valor) : 0;
  const freteCobrado = voltaCorreios && !gratis ? freteVolta : 0;
  const reembolso = fr.reembolsarIda && p.entrega?.modo === "correios" && fr.ida && Number(fr.ida.valor) > 0 ? Number(fr.ida.valor) : 0;
  const absorvido = round2((voltaCorreios && gratis ? freteVolta : 0) + reembolso);
  return { subtotal, freteVolta: round2(freteVolta), freteCobrado: round2(freteCobrado), gratis, gratisRegra, reembolso: round2(reembolso), absorvido, total: round2(subtotal + freteCobrado - reembolso) };
}
function codigoDe(numero: number, p?: any) { return "APP" + String(numero) + (p && p.tipo === "fabricacao" ? "F" : "S"); }
/** v8 (R-186): completa a linha do tempo do pedido on line com o que aconteceu na VIA da loja (produção, pronto, entregue, cancelada). Idempotente (p.espelho.status). Devolve true se mudou. */
async function espelharVia(p: any): Promise<boolean> {
  const viaId = p?.os?.id; if (!viaId || !p.convertido) return false;
  const tabela = p.os.tabela === "vendas_pdv" ? "vendas_pdv" : "ordens_servico";
  const { data } = await admin.from(tabela).select("payload").eq("id", viaId).maybeSingle();
  const v = data?.payload; if (!v) return false;
  const st = String(v.status || ""); if (p.espelho?.status === st) return false;
  const cod = p.os.codigoVia || v.codigoVia || "";
  const quando = Number(v.statusEm) || Date.now();
  const ev = (tipo: string, det: string) => { p.historico = Array.isArray(p.historico) ? p.historico : []; p.historico.push({ em: quando, tipo, por: "via " + cod, detalhe: det }); };
  if (["enviado_fabrica", "em_producao", "pendencia"].includes(st)) ev("via_producao", `Via ${cod}: ${st === "pendencia" ? "PENDÊNCIA da Fábrica" : st === "em_producao" ? "EM PRODUÇÃO" : "ENVIADA À FÁBRICA"}`);
  else if (["oficina_pronto", "produzido", "pronto"].includes(st)) ev("via_pronto", `Via ${cod}: ${st === "pronto" ? "PRONTA para retirada" : "liberada pela Fábrica"}`);
  else if (st === "entregue") { ev("entregue", `Entregue pela via ${cod}`); p.status = STATUS.ENTREGUE; p.custodia = p.custodia || {}; p.custodia.entrega = p.custodia.entrega || { em: quando, por: "via " + cod, modo: "loja", recebidoPor: p.cliente?.nome || "", viaCodigo: cod }; }
  else if (["cancelado", "cancelada", "abandonada"].includes(st)) { ev("cancelado", `Via ${cod} cancelada`); p.status = STATUS.CANCELADO; p.cancelamento = p.cancelamento || { motivo: "via " + cod + " cancelada", em: quando, por: "via" }; }
  p.espelho = { status: st, em: Date.now() };
  return true;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const body = await req.json().catch(() => ({}));
    const op = String(body.op || ""); const params = body.params || {};
    const config = await loadConfig();
    const senha = body.senha;
    const user = (Array.isArray(config.users) ? config.users : []).find((u: any) => sessaoValida(u, senha)) || null;
    if (!user) return json({ error: "Sessão inválida ou expirada." }, 401);
    if (!moduloAtivo(user)) return json({ error: "Sem permissão." }, 403);
    const por = user.nome; const lojasUser: string[] = lojasDaSessao(user, senha);
    const podeVerLoja = (lojaId: string) => gestaoTotal(user) || !lojasUser.length || lojasUser.includes(lojaId) || lojaId === LOJA_ENVIO;
    if (op === "resumoAvisos") {   // R-188: badge do PDV / aviso da tela on line — Ciente só para Correios (ou fabricação)
      const { data, error } = await admin.from("reforma_pedidos").select("id,numero,status,loja_id,payload").in("status", [STATUS.NOVO, STATUS.APROVADO, STATUS.OS_GERADA]).limit(500); if (error) throw error;
      const modelos: any[] = [];   // R-377
      const out: any = { servico: { novos: 0, ciente: 0, envio: 0, chegada: 0 }, fabricacao: { novos: 0, ciente: 0, envio: 0, chegada: 0 } };
      for (const r of (data || []).filter((x: any) => podeVerLoja(x.loja_id))) {
        const p = normalizar(r.payload) || {}; const k = ehFab(p) ? "fabricacao" : "servico";
        if (r.status === STATUS.NOVO) out[k].novos++;
        if (r.status === STATUS.APROVADO && !p.os && p.escolha && !p.aceite) { if (!p.cobranca) modelos.push({ id: r.id, codigo: codigoDe(r.numero, p), cliente: String(p.cliente?.nome || "").trim().split(/\s+/)[0], em: p.escolha.em || null, total: p.escolha.total || 0 }); continue; }   // R-377: aprovado só pelo modelo: falta liberar o pagamento, não o Ciente
        if (r.status === STATUS.APROVADO && !p.os) { if (pedeCienteAgora(p)) out[k].ciente++; else out[k].chegada++; }
        if (faltaEnvioCliente(p)) out[k].envio++;
      }
      // R-376: pedidos com mensagem da cliente ainda não lida pela loja
      const { data: comMsg } = await admin.from("reforma_pedidos").select("id,numero,loja_id,payload").eq("payload->>msgNaoLidaLoja", "true").limit(100);
      out.mensagens = (comMsg || []).filter((x: any) => podeVerLoja(x.loja_id)).map((x: any) => { const p = x.payload || {}; const ult = (p.conversa || []).filter((m: any) => m.de === "cliente").slice(-1)[0];
        return { id: x.id, codigo: codigoDe(x.numero, p), cliente: String(p.cliente?.nome || "").trim().split(/\s+/)[0], em: ult ? ult.em : null }; }).sort((a: any, b: any) => (a.em || 0) - (b.em || 0));
      out.modelos = modelos.sort((a: any, b: any) => (a.em || 0) - (b.em || 0));
      out.total = out.servico.novos + out.servico.ciente + out.servico.envio + out.fabricacao.novos + out.fabricacao.ciente + out.fabricacao.envio + out.mensagens.length + out.modelos.length;
      return json({ ok: true, ...out });
    }
    if (op === "abertosDoCliente") {   // v8 (R-186): orçamentos on line do cliente que está na loja (Pedido/Venda perguntam se vai converter)
      const dig = onlyDigits(params.telefone).slice(-11); const nome = String(params.nome || "").trim().toUpperCase();
      if (dig.length < 10 && nome.length < 4) return json({ ok: true, abertos: [], comVia: [] });
      const { data, error } = await admin.from("reforma_pedidos").select("id,numero,status,loja_id,created_at,payload").in("status", [STATUS.NOVO, STATUS.ORCADO, STATUS.APROVADO, STATUS.RECUSADO, STATUS.EM_CUSTODIA, STATUS.OS_GERADA]).order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      const abertos: any[] = [], comVia: any[] = []; const corte = Date.now() - 30 * 86400000;
      for (const r of (data || []).filter((x: any) => podeVerLoja(x.loja_id))) {
        const p = normalizar(r.payload) || {};
        const tel = onlyDigits(p.cliente?.telefone).slice(-11);
        const igual = (dig.length >= 10 && tel === dig) || (nome.length >= 4 && String(p.cliente?.nome || "").trim().toUpperCase() === nome);
        if (!igual) continue;
        const itens = (p.itens || []).map((it: any, i: number) => ({ id: it.id, nome: it.servicoNome || it.servico || "", descricao: it.descricao || "", metal: it.metal || "", medida: it.medida || "", valor: it.orcamento && !it.orcamento.inviavel ? it.orcamento.valor : null, inviavel: !!it.orcamento?.inviavel }));
        const valor = p.aceite?.totais?.total ?? (p.orcamento ? calcularTotais(p, (p.itens || []).filter((it: any) => it.orcamento && !it.orcamento.inviavel)).total : null);
        const base = { id: r.id, codigo: codigoDe(r.numero, p), tipo: ehFab(p) ? "fabricacao" : "servico", status: orcamentoExpirado(p) ? "expirado" : r.status, lojaId: r.loja_id, criadoEm: p.criadoEm, itens, valor, validadeAte: p.orcamento?.validadeAte || null, cliente: p.cliente };
        if (p.os?.id) { if (!p.convertido) comVia.push({ ...base, via: p.os.codigoVia }); continue; }   // já tem via (ciente normal): só avisa
        if (r.status === STATUS.RECUSADO && (p.recusa?.em || p.criadoEm || 0) < corte) continue;
        abertos.push(base);
      }
      return json({ ok: true, abertos, comVia });
    }
    if (op === "historicoCliente") {   // R-195: orçamentos do Serviço On Line (e estimativas) do cliente, para o histórico do cadastro
      const dig = onlyDigits(params.telefone).slice(-11); const nome = String(params.nome || "").trim().toUpperCase(); const cid = String(params.clienteId || "");
      if (dig.length < 10 && nome.length < 4 && !cid) return json({ ok: true, itens: [] });
      const ROT: Record<string, string> = { novo: "Novo", orcado: "Orçado", aprovado: "Aprovado", recusado: "Recusado", expirado: "Expirado", em_custodia: "Em custódia", os_gerada: "Via gerada", pronto: "Pronto", enviado: "Enviado", entregue: "Entregue", cancelado: "Cancelado" };
      const { data, error } = await admin.from("reforma_pedidos").select("id,numero,status,loja_id,created_at,payload").order("created_at", { ascending: false }).limit(1000); if (error) throw error;
      const itens: any[] = [];
      for (const r of (data || []).filter((x: any) => podeVerLoja(x.loja_id))) {
        const p = normalizar(r.payload) || {};
        const tel = onlyDigits(p.cliente?.telefone).slice(-11);
        const igual = (dig.length >= 10 && tel === dig) || (nome.length >= 4 && String(p.cliente?.nome || "").trim().toUpperCase() === nome) || (cid && p.cliente?.id === cid);
        if (!igual) continue;
        const valor = p.aceite?.totais?.total ?? (p.orcamento ? calcularTotais(p, (p.itens || []).filter((it: any) => it.orcamento && !it.orcamento.inviavel)).total : null);
        const st = orcamentoExpirado(p) ? "expirado" : r.status;
        itens.push({ origem: "online", id: r.id, codigo: codigoDe(r.numero, p), data: p.criadoEm ? new Date(p.criadoEm).toISOString().slice(0, 10) : String(r.created_at || "").slice(0, 10), valor, status: st, statusRotulo: ROT[st] || st, lojaId: r.loja_id, tipo: ehFab(p) ? "Fabricação" : "Serviço", produto: (p.itens || []).map((it: any) => it.servicoNome || it.servico || "").filter(Boolean).join("; "), via: p.os?.codigoVia || "" });
      }
      const { data: est } = await admin.from("reforma_estimativas").select("id,numero,cliente_id,loja_id,created_at,payload").order("created_at", { ascending: false }).limit(1000);
      for (const r of (est || []).filter((x: any) => podeVerLoja(x.loja_id))) {
        const p = r.payload || {}; const tel = onlyDigits(p.cliente?.telefone).slice(-11);
        const igual = (cid && r.cliente_id === cid) || (dig.length >= 10 && tel === dig) || (nome.length >= 4 && String(p.cliente?.nome || "").trim().toUpperCase() === nome);
        if (!igual) continue;
        itens.push({ origem: "estimativa", id: r.id, codigo: p.codigo || "E" + String(r.numero || ""), data: p.criadoEm ? new Date(p.criadoEm).toISOString().slice(0, 10) : String(r.created_at || "").slice(0, 10), valor: p.valorOrc != null && p.valorOrc !== "" ? Number(p.valorOrc) : null, status: "estimativa", statusRotulo: "Estimativa", lojaId: r.loja_id, tipo: "Estimativa", produto: [p.modeloNome, p.tipoNome].filter(Boolean).join(" — "), via: "" });
      }
      return json({ ok: true, itens });
    }
    if (op === "converterPresencial") {   // v8 (R-186): o cliente veio à loja e a vendedora converteu o orçamento on line na via dela
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload; const v = params.via || {};
      if (!podeVerLoja(row.loja_id) && !podeVerLoja(String(v.lojaId || ""))) return json({ error: "Pedido de outra loja." }, 403);
      if (p.os?.id) return json({ error: "Este pedido já tem a via " + (p.os.codigoVia || "") }, 400);
      if ([STATUS.ENTREGUE, STATUS.CANCELADO].includes(p.status)) return json({ error: "Pedido já encerrado." }, 400);
      const tabela = v.tabela === "vendas_pdv" ? "vendas_pdv" : "ordens_servico";
      const { data: viaRow } = await admin.from(tabela).select("id,payload").eq("id", String(v.id || "")).maybeSingle();
      if (!viaRow) return json({ error: "Via não encontrada." }, 404);
      const vp = viaRow.payload || {}; const cod = String(vp.codigoVia || v.codigoVia || ""); const lojaId = String(vp.lojaId || v.lojaId || p.lojaId); const vend = maiusc(vp.vendedora || v.vendedora || por);
      const agora = Date.now(); const venda = tabela === "vendas_pdv";
      const hist = (tipo: string, det: string) => evento(p, tipo, por, det);
      if (!p.aceite) {
        for (const it of p.itens) it.aprovado = !it.orcamento?.inviavel;
        p.aceite = { em: agora, modo: "presencial", por, itens: (p.itens || []).filter((it: any) => it.aprovado).map((it: any) => ({ id: it.id, valor: it.orcamento?.valor ?? null })), totais: { total: round2(num(vp.valorTotal) || 0) }, prazoDias: p.orcamento?.prazoDias };
        p.status = STATUS.APROVADO; p.recusa = null;
        hist("aprovado", `Aceite presencial na loja (${vend})`);
      }
      hist("presencial", `Cliente esteve na loja ${lojaDe(config, lojaId)?.nome || lojaId}, atendido por ${vend}`);
      if (!ehFab(p) && !venda && !p.custodia?.entrada) {
        p.custodia = { ...(p.custodia || {}), entrada: { em: agora, por, lojaId, presencial: true, observacoes: "CLIENTE ESTEVE PRESENCIAL NA LOJA — peça recebida no balcão (peso e lacre seguem pela via)", assinatura: null, recebidoPelosCorreios: false }, fotosPacote: [] };
      }
      p.os = { id: vp.id || viaRow.id, tabela, codigoVia: cod, lojaId, serviceTypeId: vp.serviceTypeId || "", serviceTypeName: vp.serviceTypeName || "", data: vp.data || "", em: agora, por, vendedora: vend };
      p.responsavel = { id: user.id, nome: vend, em: agora, cientePor: por };
      p.convertido = { em: agora, por, modo: "presencial", tipo: venda ? "venda" : "pedido", viaCodigo: cod };
      p.status = STATUS.OS_GERADA; p.lojaId = lojaId;
      hist("convertido", `Convertido em ${venda ? "Venda" : "Pedido"} — via ${cod} · ${vend}`);
      if (venda) { p.status = STATUS.ENTREGUE; p.custodia = p.custodia || {}; p.custodia.entrega = { em: agora, por, modo: "loja", recebidoPor: p.cliente?.nome || "", viaCodigo: cod }; hist("entregue", `Entregue pela via ${cod} (venda concluída na loja)`); p.espelho = { status: String(vp.status || ""), em: agora }; }
      // a via guarda de onde veio (o app já gravou reformaId/origem; aqui garantimos, sem mexer em mais nada)
      vp.origem = "reforma"; vp.reformaId = row.id; vp.reformaCodigo = codigoDe(row.numero, p);
      await admin.from(tabela).update({ payload: vp, updated_at: new Date().toISOString() }).eq("id", viaRow.id);
      await admin.from("reforma_pedidos").update({ loja_id: lojaId }).eq("id", row.id);
      await salvarPedido(row, p);
      return json({ ok: true, codigo: codigoDe(row.numero, p) });
    }
    if (op === "sincronizarVia") {   // v8: a via mudou de status na loja → completa a linha do tempo do on line
      const row = params.id ? await getPedido(String(params.id)) : (await admin.from("reforma_pedidos").select("*").eq("payload->os->>id", String(params.viaId || "")).maybeSingle()).data;
      if (!row) return json({ ok: true, achou: false });
      const mudou = await espelharVia(row.payload); if (mudou) await salvarPedido(row, row.payload);
      return json({ ok: true, achou: true, mudou });
    }
    if (op === "renumerarViaCiente") {   // R-186: via gerada pelo Ciente passa a seguir o número da loja + letra (P/S) + APP
      const row = await getPedido(String(params.id || "")); if (!row) return json({ error: "Pedido não encontrado." }, 404);
      const p = row.payload; if (!p.os?.id || p.convertido) return json({ ok: true, igual: true, codigo: p.os?.codigoVia || "" });
      if (!/^APP\d+[FS]$/.test(String(p.os.codigoVia || ""))) return json({ ok: true, igual: true, codigo: p.os.codigoVia });   // já renumerada
      const { data: o } = await admin.from("ordens_servico").select("payload").eq("id", p.os.id).maybeSingle(); const pl = o?.payload; if (!pl) return json({ error: "Via não encontrada." }, 404);
      const loja = lojaDe(config, String(p.os.lojaId || p.lojaId)); const abrev = String(loja?.abreviacao || "").trim().toUpperCase(); if (!abrev) return json({ error: "Loja sem abreviação." }, 400);
      const nome = String(p.os.serviceTypeName || pl.serviceTypeName || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
      const letra = nome.startsWith("ALIANCA") || nome.startsWith("FABRICA") || ehFab(p) ? "P" : "S";
      const { data: n, error: en } = await admin.rpc("incrementar_via_sequence", { p_chave: `codigo_${abrev}_pedido` }); if (en) throw en;
      const antigo = p.os.codigoVia; const novo = `${abrev}${n}${letra}APP`;
      pl.codigoVia = novo; pl.descricao = String(pl.descricao || "").split(antigo).join(novo);
      await admin.from("ordens_servico").update({ payload: pl, updated_at: new Date().toISOString() }).eq("id", p.os.id);
      p.os.codigoVia = novo; evento(p, "via_renumerada", por, `Via ${antigo} passou a ${novo} (numeração da loja)`);
      await salvarPedido(row, p);
      return json({ ok: true, codigo: novo, antigo });
    }
    return json({ error: "op desconhecida: " + op }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as any)?.message || e) }, 500);
  }
});
