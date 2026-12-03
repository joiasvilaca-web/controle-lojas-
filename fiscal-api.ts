// @ts-nocheck
// fiscal-api v1 (03/12/2026, Felipe — REGRAS.md R-160): lado do servidor da NOTA FISCAL do Vilaça App.
//   op "estado":    { ativo, emissor } — se a emissão pelo app está ligada.
//   op "previa":    { tabela, id } → monta a nota da via NO SERVIDOR (dados lidos do banco): saída (NFC-e/NF-e/NFS-e) e entrada do ouro (com o termo).
//   op "emitir":    { tabela, id } → só funciona com a emissão LIGADA e um emissor configurado. Hoje está DESLIGADA: não emite nada.
//   op "cancelar" / "consultar": idem.
// DESLIGADA por padrão (fiscal_kv.estado = { ativo:false, emissor:"nenhum" }). Enquanto estiver assim o app segue igual:
// o número da nota continua digitado à mão. Esta função NÃO grava nada nas vias.
// COMO É PUBLICADA: a função no Supabase é só um "index.ts" de 3 linhas, que lê do repositório, num COMMIT FIXO (não muda sozinho),
// primeiro o miolo do site (fiscal-core.js) e depois este arquivo:
//     import "jsr:@supabase/functions-js/edge-runtime.d.ts";
//     import "https://raw.githubusercontent.com/joiasvilaca-web/controle-lojas-/<COMMIT>/fiscal-core.js";
//     import "https://raw.githubusercontent.com/joiasvilaca-web/controle-lojas-/<COMMIT>/fiscal-api.ts";
// Assim a regra é uma só (site e servidor). Mudou o fiscal-core.js ou este arquivo: publique no GitHub, troque <COMMIT> e publique a função.
import { createClient } from "jsr:@supabase/supabase-js@2";

const VERSAO_ESPERADA = "2026-12-03d";
const Fiscal = (globalThis as any).FiscalCore;
if (!Fiscal) throw new Error("fiscal-core.js não foi carregado antes do fiscal-api.ts");

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const dig = (s: any) => String(s == null ? "" : s).replace(/\D/g, "");
const TABELAS: Record<string, string> = { vendas_pdv: "venda", ordens_servico: "pedido" };
const MSG_DESLIGADA = "A emissão de nota pelo app está desligada. O número da nota continua sendo informado à mão.";

function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
async function estado(): Promise<{ ativo: boolean; emissor: string }> {
  const { data } = await admin.from("fiscal_kv").select("valor").eq("chave", "estado").maybeSingle();
  const v = (data && (data as any).valor) || {};
  return { ativo: v.ativo === true, emissor: String(v.emissor || "nenhum") };
}
/* Emissores: cada um sabe mandar o "pedido de nota" montado pelo FiscalCore. Nenhum ligado por enquanto. */
const EMISSORES: Record<string, any> = {
  nenhum: {
    async emitir() { throw new Error("Nenhum emissor de nota está ligado ao app."); },
    async cancelar() { throw new Error("Nenhum emissor de nota está ligado ao app."); },
    async consultar() { throw new Error("Nenhum emissor de nota está ligado ao app."); },
  },
};
function podeVer(user: any, via: any): boolean {
  if (user.nivel === "diretoria") return true;
  return (Array.isArray(user.lojas) ? user.lojas : []).includes(via.lojaId);
}
async function acharCliente(via: any): Promise<any | null> {
  try {
    if (via.clienteId) { const { data } = await admin.from("clientes_cadastro").select("payload").eq("id", via.clienteId).maybeSingle(); if (data) return (data as any).payload; }
    const cpf = dig(via.cpf), tel = dig(via.telefone);
    if (cpf.length === 11) {
      const pat = "%" + [cpf.slice(0, 3), cpf.slice(3, 6), cpf.slice(6, 9), cpf.slice(9)].join("%") + "%";
      const { data } = await admin.from("clientes_cadastro").select("payload").ilike("payload->>cpf", pat).limit(5);
      const a = (data || []).map((r: any) => r.payload).find((c: any) => dig(c.cpf) === cpf); if (a) return a;
    }
    if (tel.length >= 8) {
      const u8 = tel.slice(-8), pat = "%" + u8.slice(0, 4) + "%" + u8.slice(4) + "%";
      const { data } = await admin.from("clientes_cadastro").select("payload").ilike("payload->>telefone", pat).limit(10);
      const a = (data || []).map((r: any) => r.payload).find((c: any) => { const d = dig(c.telefone); return d === tel || (d.length >= 8 && d.slice(-8) === u8 && d.slice(-10, -8) === tel.slice(-10, -8)); }); if (a) return a;
    }
  } catch (_e) { /* sem cliente: a nota mostra a pendência */ }
  return null;
}
async function contexto(via: any, config: any, tipo: string) {
  const ids = Fiscal.idsProdutos(via);
  const produtos: Record<string, any> = {};
  if (ids.length) { const { data } = await admin.from("produtos_estoque").select("id, payload").in("id", ids); (data || []).forEach((r: any) => { produtos[r.id] = r.payload; }); }
  const cliente = await acharCliente(via);
  let termo: any = null;
  if (Array.isArray(via.ouroItens) && via.ouroItens.length) {
    const chaves = [via.id, via.codigoVia, via.via, via.ouroTermo && via.ouroTermo.viaCodigo].map((x: any) => String(x || "").trim()).filter(Boolean);
    if (chaves.length) {
      const { data } = await admin.from("termos_ouro").select("id, via_id, via_codigo, loja_id, status, aceite, hash_termo, dados").in("via_id", chaves).neq("status", "cancelado").order("criado_em", { ascending: false }).limit(1);
      termo = (data && data[0]) || null;
    }
  }
  return { config, produtos, cliente, termo, tipo };
}
/* tira da resposta o que a tela não precisa (CPF inteiro, endereço): a prévia mostra só se tem ou não tem. */
function paraTela(m: any) {
  if (!m) return m;
  const mask = (p: any) => p ? { nome: p.nome, tipo: p.tipo || (dig(p.doc).length === 14 ? "PJ" : dig(p.doc).length === 11 ? "PF" : ""), doc: p.doc ? "informado" : "", enderecoCompleto: !!(p.endereco && p.endereco.logradouro && p.endereco.numero && p.endereco.bairro && p.endereco.cidade && p.endereco.uf && dig(p.endereco.cep).length === 8) } : p;
  const c = JSON.parse(JSON.stringify(m));
  if (c.destinatario) c.destinatario = mask(c.destinatario);
  if (c.remetente) c.remetente = mask(c.remetente);
  return c;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  try {
    const { data: cfg } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
    const config = (cfg && (cfg as any).payload) || {};
    const user = (config.users || []).find((u: any) => sessaoValida(u, String(b?.senha || "")));
    if (!user) return json({ error: "não autorizado" }, 401);
    const est = await estado();
    if (b.op === "estado") return json({ ok: true, ativo: est.ativo, emissor: est.emissor, versao: Fiscal.VERSAO, versaoOk: Fiscal.VERSAO === VERSAO_ESPERADA });

    const tabela = String(b.tabela || ""), id = String(b.id || "").slice(0, 80);
    if (!TABELAS[tabela] || !id) return json({ error: "via obrigatória" }, 400);
    const { data: row } = await admin.from(tabela).select("id, payload").eq("id", id).maybeSingle();
    const via = row && (row as any).payload;
    if (!via) return json({ error: "via não encontrada" }, 404);
    if (!podeVer(user, via)) return json({ error: "sem acesso a esta loja" }, 403);
    const ctx = await contexto(via, config, TABELAS[tabela]);
    const saida = Fiscal.montar(via, ctx), entrada = Fiscal.montarEntradaOuro(via, ctx);

    if (b.op === "previa") return json({ ok: true, ativo: est.ativo, saida: paraTela(saida), entrada: paraTela(entrada) });

    if (b.op === "emitir" || b.op === "cancelar" || b.op === "consultar") {
      if (!est.ativo) return json({ ok: false, desligada: true, error: MSG_DESLIGADA });
      const em = EMISSORES[est.emissor];
      if (!em) return json({ ok: false, error: "Emissor de nota desconhecido: " + est.emissor });
      if (b.op !== "emitir") { const r = await em[b.op]({ tabela, id, via, pedido: b }); return json({ ok: true, resultado: r }); }
      const pedidos: any[] = [];
      if (saida.deve && saida.pronto) saida.documentos.forEach((d: any) => pedidos.push({ doc: d, m: saida }));
      if (entrada.tem && entrada.deve && entrada.pronto) entrada.documentos.forEach((d: any) => pedidos.push({ doc: d, m: entrada }));
      if (!pedidos.length) return json({ ok: false, error: "Nada pronto para emitir nesta via.", saida: paraTela(saida), entrada: paraTela(entrada) });
      const resultados: any[] = [];
      for (const p of pedidos) {
        /* o índice único (via + tipo, enquanto a nota está viva) impede emitir duas vezes a mesma nota */
        const { data: nova, error: e1 } = await admin.from("notas_fiscais").insert({ via_tabela: tabela, via_id: id, via_codigo: via.codigoVia || via.via || "", loja_id: p.m.emitente && p.m.emitente.id, tipo: p.doc.tipo,
          ambiente: (p.m.emitente && p.m.emitente.ambiente) || "", status: "fila", serie: p.doc.serie, numero: p.doc.numero, total: p.doc.total, emissor: est.emissor,
          pedido: { documento: p.doc, emitente: p.m.emitente, destinatario: p.m.destinatario || null, remetente: p.m.remetente || null, termo: p.m.termo || null }, criado_por: user.nome || "" }).select("id").maybeSingle();
        if (e1 || !nova) { resultados.push({ tipo: p.doc.tipo, ok: false, erro: /duplicate|unique/i.test(String(e1 && e1.message)) ? "Esta nota já foi enviada." : "Não consegui registrar a nota." }); continue; }
        try {
          const r = await em.emitir({ nota: nova, documento: p.doc, emitente: p.m.emitente, destinatario: p.m.destinatario, remetente: p.m.remetente, termo: p.m.termo });
          await admin.from("notas_fiscais").update({ status: r.status || "enviada", chave: r.chave || null, protocolo: r.protocolo || null, numero: r.numero || p.doc.numero, pdf_url: r.pdf || null, xml_url: r.xml || null, resposta: r, atualizado_em: new Date().toISOString() }).eq("id", (nova as any).id);
          resultados.push({ tipo: p.doc.tipo, ok: true, status: r.status || "enviada", numero: r.numero || p.doc.numero });
        } catch (e) {
          await admin.from("notas_fiscais").update({ status: "erro", erro: String((e as any)?.message || e).slice(0, 500), atualizado_em: new Date().toISOString() }).eq("id", (nova as any).id);
          resultados.push({ tipo: p.doc.tipo, ok: false, erro: String((e as any)?.message || e) });
        }
      }
      return json({ ok: resultados.every((r) => r.ok), resultados });
    }
    return json({ error: "op inválida" }, 400);
  } catch (e) { console.error("fiscal-api", e); return json({ error: "Não consegui agora. Tente de novo." }, 500); }
});
