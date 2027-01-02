// disparo-cloud v13 (29/12/2026, R-408): cada envio guarda o id da mensagem na Meta (wamid) e nasce como "aceita"; o retorno de entrega (disparo-status) atualiza para enviada / entregue / lida / falhou.
// disparo-cloud v12 (22/11/2026): orçamento com MODELO POR SITUAÇÃO — pronto / aprovado / encerrado vão nos modelos próprios de Utilidade (orc_pronto, orc_aprovado, orc_encerrado: nº do orçamento + loja + botão "Ver orçamento") só depois que a Meta aprovar; lembretes (Ação de fixação, Prorrogado) vão SEMPRE no modelo de lembrete (orc_lembrete, Marketing — regra da Meta). Sem modelo próprio aprovado, cai no genérico "orcamento" como antes.
// disparo-cloud v11 (22/11/2026): orçamento pela API oficial leva só uma FRASE CURTA ({{3}}: pronto / continua disponível / encerrado) — detalhes no link, mensagem neutra para aprovar como Utilidade (custo menor).
// disparo-cloud v10 (22/11/2026): aniversário com o botão "Abrir meu cartão" (link variável = primeiro nome → cartao-aniversario.html?n=Nome; só vai se o modelo ativo tiver o botão).
// disparo-cloud v9 (22/11/2026): número de variáveis = o do modelo ATIVO (meta_modelos.corpo) — permite versão nova com variável a mais sem quebrar enquanto a Meta analisa; pós-venda {{2}} = texto do pós-venda e botão "Avaliar no Google" com o link da LOJA (se o ativo tiver botao_dinamico); aniversário {{2}} = texto do Marketing; miolo também tira "Feliz aniversário X!", "Não responda…", "Atenciosamente", "Equipe Vilaça Joias" e www.
// disparo-cloud v8 (22/11/2026): pedido DISPONÍVEL PARA RETIRADA pelo botão usa o modelo pedido_pronto; aniversário enviado um por um (ícone) usa o modelo de aniversário (antes falhava);
//   reserva/retirada/link sem "Atendimento:" usam a vendedora e o NOME PÚBLICO da loja da fila (antes "nossa equipe" / "VILAÇA JOIAS"); nome do cliente sempre com 1ª maiúscula; orçamento: "Aqui é <vendedora>."
// disparo-cloud v7 (22/11/2026): miolo() do orçamento — links saem mas o texto do parágrafo fica (convite "o que podemos melhorar" do Recusado); "Aqui é <vendedora>, da <loja>." vira "Atendimento: <vendedora>." (loja não repete); sem emoji solto no início. supabase-js fixado em 2.119.0.
// disparo-cloud v6 (11/11/2026): envia pela API OFICIAL da Meta (numero +55 32 98830-7617) as linhas da marketing_fila com status 'cloud_fila'. v6: o NOME do modelo vem da tabela meta_modelos (tela 'Modelos de mensagem' do app; o padrao continua o do codigo) e cada envio grava modelo + categoria em disparo_envios (base do painel de custos). SEM restricao de horario. Cada linha e reservada (status 'cloud_envio') antes de enviar (sem duplicar).
// Chamada so com o header x-cron-token (= MARKETING_CRON_TOKEN) pela rotina ponte-disparo-cloud (pg_cron, todo minuto), pelo acompanhamento-auto e pelo enviar-via. Segredos da funcao: WHATSAPP_CLOUD_TOKEN, WHATSAPP_PHONE_NUMBER_ID.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.119.0";
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const GRAPH = "https://graph.facebook.com/v21.0";
const NL = String.fromCharCode(10);
const limpa = (t: string) => String(t || "").split(NL).join(" ").split("\t").join(" ").split("    ").join(" ").split("   ").join(" ").split("  ").join(" ").split("  ").join(" ").trim();
const bonito = (t: string) => String(t || "").trim().toLowerCase().replace(/(^|[ ])[^ ]/g, (m) => m.toUpperCase());
const fone8 = (t: string) => String(t || "").replace(/[^0-9]/g, "").slice(-8);
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
let MAPA: Record<string, { nome: string; categoria: string; nVars: number; botao: boolean; status: string }> = {};
let LOJAS: Record<string, string> = {};   // v8: loja_id -> nome público (para reserva/retirada)
let CFG: any = {};   // v11: config (status do orçamento para a frase curta)
let REVIEW: Record<string, string> = {};  // v9: loja_id -> final do link do Google (g.page/r/<final>) para o botão do pós-venda
const nVarsDe = (corpo: string) => new Set(String(corpo || "").match(/\{\{\s*\d+\s*\}\}/g) || []).size;
async function carregaMapa() {
  MAPA = {}; LOJAS = {};
  REVIEW = {};
  try { const { data: cf } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle(); CFG = (cf && cf.payload) || {}; for (const l of ((cf && cf.payload && cf.payload.lojas) || [])) if (l && l.id) { LOJAS[l.id] = String(l.nomePublico || l.nomeFantasia || l.nome || ""); const g = String(l.googleReviewUrl || "").match(/g[.]page[/]r[/](.+)$/); if (g) REVIEW[l.id] = g[1]; } } catch (_) {}
  try { const { data } = await admin.from("meta_modelos").select("chave,nome_template,categoria,corpo,botao_dinamico,status"); for (const m of data || []) MAPA[m.chave] = { nome: m.nome_template, categoria: m.categoria, nVars: nVarsDe(m.corpo), botao: !!m.botao_dinamico, status: String(m.status || "") }; } catch (_) {}
}
/** 22/11: frase CURTA do orçamento para o WhatsApp oficial ({{3}}). Mensagem neutra, de atualização do orçamento (categoria Utilidade = mais barata);
 *  valores, fotos e condições ficam no link. O texto completo do status continua indo só pelo número da Reforma. */
function fraseOrc(cfg: any, statusId: string): string {
  const st = ((cfg && cfg.statusOrcamento) || []).find((s: any) => s && s.id === statusId) || null;
  if (!st) return "Seu orçamento foi atualizado.";
  if (st.inicial) return "Seu orçamento está pronto.";
  if (st.encerra && statusId !== "aprovado") return "Seu orçamento foi encerrado. Se puder, conte no link o que podemos melhorar.";
  if (st.encerra) return "Seu orçamento foi aprovado.";
  return "Seu orçamento continua disponível para você.";
}
/** v12: modelo de cada situação do orçamento. Lembrete (status em aberto que não é o inicial) é Marketing pela regra da Meta
 *  ("lembrete de oferta é marketing, mesmo pedido pelo cliente") e NUNCA sai por modelo de Utilidade. */
function chaveOrc(cfg: any, statusId: string): string {
  const st = ((cfg && cfg.statusOrcamento) || []).find((s: any) => s && s.id === statusId) || null;
  if (!st) return "orcamento";
  if (st.inicial) return "orc_pronto";
  if (st.encerra) return statusId === "aprovado" ? "orc_aprovado" : "orc_encerrado";
  return "orc_lembrete";
}
function normalizaTelefone(t: string): string | null {
  let d = String(t || "").replace(/[^0-9]/g, "");
  if (d.length === 13 && d.startsWith("55")) d = d.slice(2);
  if (d.length !== 11) return null;
  if (Number(d.slice(0, 2)) < 11 || d[2] !== "9") return null;
  return "55" + d;
}
/** Miolo da mensagem para os modelos de texto livre (orcamento, campanha): tira saudacao, links, convite para falar e pedido de joinha; junta tudo numa linha. */
function miolo(texto: string): string {
  // 22/11: links saem do parágrafo mas o TEXTO fica (o convite "o que podemos melhorar" do Recusado voltava cortado);
  // "Aqui é <vendedora>, da <loja>." vira "Aqui é <vendedora>." (o modelo já diz "Aqui é da <loja>": a loja saía duas vezes); emoji solto no começo sai.
  const paras = String(texto || "").split(NL + NL)
    .map((p) => p.replace(/https?:[/][/]\S+/g, "").replace(/[ \t]+$/gm, "").trim())
    .map((p) => p.replace(/\bwww[.]\S+/gi, "").trim())
    .filter((p) => p && !/Para falar com a gente/i.test(p) && !/Responda com/i.test(p) && !/responda SAIR/i.test(p) && !/Veja o seu or/i.test(p) && !/^(Clique no link|Caso precise falar conosco|N[ãa]o responda|Atenciosamente|Equipe Vila[çc]a)/i.test(p));
  let s = paras.join(" ").split(NL).join(" ").replace(/\s+/g, " ").trim();
  s = s.replace(/^(Ol[aá]|Oi),? [^!]+! ?/i, "").replace(/^Feliz anivers[aá]rio[^!]*! ?/i, "").replace(/^[^\p{L}\p{N}*]+/u, "").replace(/Aqui [eé] da [^.]+[.] ?/i, "")
    .replace(/Aqui [eé] ([^,.!]{1,60}), da [^.!]+[.!] ?/i, "Aqui é $1. ");
  return s.replace(/\s+/g, " ").trim().slice(0, 900);
}
function modelo(item: any, orcOn: boolean): { chave: string; name: string; params: string[]; botao?: string } | null {
  const flat = String(item.texto || "").split(NL).join(" ");
  const primeiro = bonito(String(item.cliente_nome || "").split(" ")[0]);
  if (item.tipo === "aniversario") {
    const m = flat.match(/anivers[aá]rio, ([^!]+)!/i);
    const nome = limpa(m ? m[1] : primeiro) || "cliente";
    return { chave: "aniversario", name: "aniversario_vilaca", params: [nome, miolo(item.texto) || "Desejamos a você um dia muito especial e cheio de alegria."], botao: encodeURIComponent(nome === "cliente" ? "" : nome) || "-" };   // sem nome: o cartão fica "para você!"   // v9: {{2}} = texto do Marketing (só se o modelo ativo tiver {{2}})
  }
  const n = flat.match(/Ol[aá], ([^!]+)!/);
  const nome = bonito(limpa(n ? n[1] : primeiro).split(" ")[0]) || "cliente";   // v8: "MARIA" -> "Maria"
  if (item.tipo === "via" && item.registro_tabela === "aniversario") return { chave: "aniversario", name: "aniversario_vilaca", params: [primeiro || nome, miolo(item.texto) || "Desejamos a você um dia muito especial e cheio de alegria."], botao: encodeURIComponent(primeiro || (nome === "cliente" ? "" : nome)) || "-" };   // v8: ícone individual
  if (item.tipo === "campanha") {
    const corpo = miolo(item.texto);
    return corpo ? { chave: "campanha", name: "campanha_vilaca", params: [nome, corpo] } : null;
  }
  if (item.tipo === "posVenda" || (item.tipo === "via" && item.registro_tabela === "posvenda")) return { chave: "posvenda", name: "pos_venda_garantia", params: [nome, miolo(item.texto) || "Queremos agradecer a oportunidade de fazer parte de um momento especial com a sua nova joia."], botao: REVIEW[item.loja_id] || REVIEW.loja_mc || "" };   // v9: {{2}} texto do pós-venda + botão Google da loja
  if (item.tipo === "via" && item.registro_tabela === "chamar_cliente") {
    const partes = String(item.texto || "").split(NL + NL + "—" + NL);
    const corpo = limpa(partes[0]).slice(0, 900);
    const rod = partes[1] ? partes[1].split(NL)[0] : "";
    const q = rod.split(" · ");
    const atend = q.length > 1 ? q[0] : (item.vendedora ? bonito(item.vendedora) : "nossa equipe");
    const loja = q.length > 1 ? q.slice(1).join(" · ") : (limpa(rod) || "Vilaça Joias");
    if (!corpo) return null;
    return { chave: "chamar_cliente", name: "chamar_cliente_vilaca", params: [primeiro || "cliente", limpa(atend) || "nossa equipe", limpa(loja) || "Vilaça Joias", corpo] };
  }
  if (item.tipo === "via" && item.registro_tabela === "orc_acao" && orcOn) {
    const l = flat.match(/https:[/][/]vilaca[.]app[/][^ ]+/);
    const lj = flat.match(/da ([^.]+)[.]/);
    if (!l) return null;
    // v11: {{3}} = frase curta (os detalhes ficam no link); loja = nome público da loja da fila
    const statusId = String((item.marcar && item.marcar.chave) || "");
    const loja = LOJAS[item.loja_id] || limpa(lj ? lj[1] : "Vilaça Joias");
    const corpo = fraseOrc(CFG, statusId);
    // v12: modelo próprio da situação (Utilidade) só depois de aprovado pela Meta; lembrete sempre no modelo de lembrete (Marketing)
    const k = chaveOrc(CFG, statusId), proprio = MAPA[k];
    const idLink = (l[0].match(/[?&]id=([A-Za-z0-9_%.-]+)/) || [])[1] || "";
    if (k === "orc_lembrete" && proprio) return { chave: k, name: proprio.nome, params: [nome, loja, corpo, l[0]] };
    if (k !== "orc_lembrete" && k !== "orcamento" && proprio && proprio.status === "APPROVED" && item.__codOrc && idLink) return { chave: k, name: proprio.nome, params: [nome, item.__codOrc, loja], botao: idLink };
    return { chave: "orcamento", name: "orcamento_acompanhamento", params: [nome, loja, corpo, l[0]] };
  }
  if (item.tipo === "via") {
    const l = flat.match(/https:[/][/]vilaca[.]app[/][^ ]+/);
    if (!l) return null;
    const a = flat.match(/Atendimento: (.+?) · (.+?)[.] +Todas/);
    const vend = a ? a[1] : (item.vendedora ? bonito(String(item.vendedora).trim().split(/\s+/).slice(0, 2).join(" ")) : "nossa equipe");
    const loja = a ? a[2] : (LOJAS[item.loja_id] || "Vilaça Joias");
    // v8: pedido DISPONÍVEL PARA RETIRADA (status gravado na O.S.) usa o modelo próprio, com os mesmos 4 parâmetros
    if (item.registro_tabela === "os" && item.__statusOs === "pronto" && /acompanhar[.]html/.test(l[0])) return { chave: "pedido_pronto", name: "pedido_pronto_acompanhamento", params: [nome, vend, loja, l[0]] };
    return { chave: "via", name: "via_acompanhamento", params: [nome, vend, loja, l[0]] };
  }
  return null;
}
async function enviaCloud(item: any, numero: string, orcOn: boolean) {
  const tk = Deno.env.get("WHATSAPP_CLOUD_TOKEN"), pid = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  if (!tk || !pid) return { ok: false, erro: "API oficial sem token/ID configurado", status: 0, parar: true };
  if (item.tipo === "via" && item.registro_tabela === "os" && item.registro_id) {   // v8: status atual do pedido (para o modelo "pronto")
    try { const { data: os } = await admin.from("ordens_servico").select("payload").eq("id", item.registro_id).maybeSingle(); item.__statusOs = os && os.payload ? String(os.payload.status || "") : ""; } catch (_) {}
  }
  if (item.tipo === "via" && item.registro_tabela === "orc_acao" && item.registro_id) {   // v12: nº do orçamento (código da via) para os modelos próprios
    try { const { data: oc } = await admin.from("orcamentos").select("payload").eq("id", item.registro_id).maybeSingle(); item.__codOrc = oc && oc.payload ? String(oc.payload.codigoVia || "").trim() : ""; } catch (_) {}
  }
  const p = modelo(item, orcOn);
  if (!p) return { ok: false, erro: "Sem modelo da API oficial para esta mensagem", status: 0, definitivo: true };
  const ativo = MAPA[p.chave];
  const nomeModelo = ativo ? ativo.nome : p.name;
  try {
    const r = await fetch(`${GRAPH}/${pid}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${tk}`, "Content-Type": "application/json" },
      // v9: manda só as variáveis que o modelo ATIVO tem (uma versão nova com {{2}} só passa a receber depois de aprovada) e o botão com link variável só se o ativo tiver
      body: JSON.stringify({ messaging_product: "whatsapp", to: numero, type: "template", template: { name: nomeModelo, language: { code: "pt_BR" }, components: [
        { type: "body", parameters: (ativo && ativo.nVars ? p.params.slice(0, ativo.nVars) : p.params).map((x) => ({ type: "text", text: limpa(x).slice(0, 900) || "-" })) },
        ...(ativo && ativo.botao && p.botao ? [{ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: p.botao }] }] : [])] } }),
      signal: AbortSignal.timeout(15000),
    });
    const j: any = await r.json().catch(() => ({}));
    const ok = r.ok && !!(j && j.messages && j.messages[0]);
    const e = j && j.error;
    return { ok, erro: ok ? "" : `Meta: ${e ? (String(e.code || "") + " " + String(e.message || "").slice(0, 140)) : r.status}`, status: r.status, parar: r.status === 401 || (e && e.code === 190), id: ok ? j.messages[0].id : null, modelo: nomeModelo, categoria: ativo ? ativo.categoria : null };
  } catch (_) { return { ok: false, erro: "Falha de conexão com a Meta", status: 0, transitorio: true }; }
}
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const { data: sg } = await admin.from("atendimento_segredos").select("valor").eq("chave", "MARKETING_CRON_TOKEN").maybeSingle();
  if (!sg || !sg.valor || req.headers.get("x-cron-token") !== sg.valor) return json({ error: "não autorizado" }, 401);
  if (!Deno.env.get("WHATSAPP_CLOUD_TOKEN") || !Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")) return json({ ok: false, erro: "faltam WHATSAPP_CLOUD_TOKEN / WHATSAPP_PHONE_NUMBER_ID nos segredos" });
  const { data: fl } = await admin.from("atendimento_segredos").select("valor").eq("chave", "ORC_API").maybeSingle();
  const orcOn = !!(fl && String(fl.valor || "").trim().toLowerCase() === "on");
  await carregaMapa();
  await admin.from("marketing_fila").update({ status: "cloud_fila" }).eq("status", "cloud_envio").lt("atualizado_em", new Date(Date.now() - 5 * 60000).toISOString());
  // R-424: campanha e aniversário só saem das 9h às 20h de Brasília (mensagem da via, cobrança e avisos seguem a qualquer hora)
  const horaBR = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).format(new Date())) % 24;
  let qPend = admin.from("marketing_fila").select("id").eq("status", "cloud_fila");
  if (!(horaBR >= 9 && horaBR < 20)) qPend = qPend.not("tipo", "in", "(campanha,aniversario)");
  const { data: pend } = await qPend.order("id", { ascending: true }).limit(80);
  const ini = Date.now();
  const idTagOff = (() => { const n = (x: any) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase(); const t = ((CFG && CFG.tagsClientes) || []).find((x: any) => x && n(x.nome) === "marketing off"); return t ? String(t.id) : ""; })();   // R-428
  let enviados = 0, falhas = 0, parou = "";
  for (const alvo of pend || []) {
    if (Date.now() - ini > 42000) break;
    const agoraIso = () => new Date().toISOString();
    const { data: cl } = await admin.from("marketing_fila").update({ status: "cloud_envio", atualizado_em: agoraIso() }).eq("id", alvo.id).eq("status", "cloud_fila").select("*");
    const item = cl && cl[0];
    if (!item) continue;
    const numero = normalizaTelefone(item.telefone);
    if (!numero) { await admin.from("marketing_fila").update({ status: "cancelado", erro: "Telefone fora do padrão", atualizado_em: agoraIso() }).eq("id", item.id); continue; }
    // R-428: campanha, pós-venda e aniversário pela API oficial também respeitam a tag MARKETING OFF (antes só o número antigo conferia)
    if (item.tipo !== "via" && idTagOff) {
      let off: any = null;
      try { const q = await admin.rpc("cliente_marketing_off", { p_id: String(item.cliente_id || ""), p_fone8: fone8(numero), p_tag: idTagOff }); off = q.data; } catch (_) {}
      if (off === true) { await admin.from("marketing_fila").update({ status: "cancelado", erro: "Cliente com a tag MARKETING OFF", atualizado_em: agoraIso() }).eq("id", item.id); continue; }
    }
    const r: any = await enviaCloud(item, numero, orcOn);
    const tent = Number(item.tentativas || 0) + 1;
    if (r.ok) {
      enviados++;
      await admin.from("marketing_fila").update({ status: "enviado", enviado_em: agoraIso(), tentativas: tent, erro: null, atualizado_em: agoraIso() }).eq("id", item.id);
      try { await admin.from("disparo_envios").insert({ fone8: fone8(numero), telefone: numero, loja_id: item.loja_id || null, vendedora: item.vendedora || null, tipo: item.tipo === "via" ? (item.registro_tabela || "via") : item.tipo, registro_id: item.registro_id || null, origem: "cloud_api", modelo: r.modelo || null, categoria: r.categoria || null, wamid: r.id || null, status: "aceita" }); } catch (_) {}
      if (item.tipo === "via") {
        try { await admin.from("auditoria_log").insert({ usuario_nome: item.criado_por || "SISTEMA", nivel: "sistema", loja_sessao: item.loja_id || null, acao: "via_whatsapp_enviada", modulo: "Envio da via", tabela: item.registro_tabela || "", registro_id: item.registro_id || "", resumo: `Enviou (API oficial da Meta) a via por WhatsApp para …${String(numero).slice(-4)}`, detalhe: { canal: "cloud_api", wamid: r.id, botao: item.botao || "", rotulo: item.rotulo || "", fila: true } }); } catch (_) {}
        const mc = item.marcar;
        if (mc && mc.tabela && mc.chave && item.registro_id) {
          try {
            const { data: rw } = await admin.from(mc.tabela).select("payload").eq("id", item.registro_id).maybeSingle();
            const pl = rw && rw.payload;
            if (pl) { pl.msgEnviadas = pl.msgEnviadas || {}; if (mc.posVenda) { pl.posVendaEnviadoEm = agoraIso(); pl.posVendaPor = item.criado_por || "sistema"; delete pl.autoAgenda; } if (!pl.msgEnviadas[mc.chave]) pl.msgEnviadas[mc.chave] = agoraIso(); await admin.from(mc.tabela).update({ payload: pl, updated_at: agoraIso() }).eq("id", item.registro_id); }
          } catch (_) {}
        }
      }
    } else {
      falhas++;
      const volta = r.transitorio && tent < 3;
      await admin.from("marketing_fila").update({ status: volta || r.parar ? "cloud_fila" : "falhou", tentativas: tent, erro: r.erro, atualizado_em: agoraIso() }).eq("id", item.id);
      if (r.parar) { parou = r.erro + " (status " + r.status + ")"; break; }
      if (falhas >= 5) { parou = "5 falhas na rodada: " + r.erro; break; }
    }
    await espera(1100);
  }
  return json({ ok: true, enviados, falhas, parou, restantes: Math.max(0, (pend || []).length - enviados - falhas) });
});
