// v3 (18/12/2026, R-380): código trazido para o repositório; disparar/consultar/conferir/nota só nas lojas da pessoa (fora da gestão).
// termo-ouro v1 (27/11/2026, Felipe): Termo de Declaração de Propriedade, Origem e Responsabilidade
// do ouro comprado no balcão, aceito pelo cliente no WhatsApp.
//
// Fluxo: a atendente lança as peças na via e aperta "Disparar termo" → o cliente recebe uma mensagem
// curta com um link individual, lê o termo, tira uma foto e aceita → só então aparece o código de 6
// dígitos, que ele informa à atendente → a atendente confere o código e o termo fica confirmado.
// O PDF (com a foto e o carimbo do aceite) vai para o Drive: APP GESTAO › TERMOS DE OURO. O cliente
// NÃO recebe o PDF. O número do termo é o mesmo da via. O nº da NF-e de entrada pode ser preenchido
// depois: o PDF é refeito e sobe de novo, sem reenviar nada ao cliente.
//
// Ops (com sessão): disparar | conferir | consultar | nota | criar_modelo | status
// Ops públicas (só com o token do link): cartao | aceitar
import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const G = "https://graph.facebook.com/v21.0";
const CHAVE = "termo_ouro";
const NOME_MODELO = "termo_ouro_v1";
const BASE_CARTAO = "https://vilaca.app/termo-ouro.html?t=";
const CORPO = "Olá, {{1}}.\n\nSegue o termo de aceite da compra do seu ouro.";
const PASTA_APP_GESTAO = "1YhHrzfrkPHPbfpk_t1Vqj2W38weC3Ykd";
const PASTA_TERMOS = "TERMOS DE OURO";
const VALIDADE_MIN = 30;        // o código vale 30 minutos
const MAX_TENTATIVAS = 3;

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const brl = (n: number) => "R$ " + r2(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const gr = (n: number) => (Math.round((Number(n) || 0) * 1000) / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const fmtBR = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
const fmtHora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const dataBR = (d = new Date()) => fmtBR.format(d);
const horaBR = (d = new Date()) => fmtHora.format(d);
const texto = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
function dataPorExtenso(d = new Date()) { const p = dataBR(d).split("/"); return `${p[0]} de ${MESES[Number(p[1]) - 1]} de ${p[2]}`; }

function sessaoValida(u: any, senha: string): boolean {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  const agora = Date.now();
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > agora)) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > agora));
}
function normalizaTelefone(t: string): string | null {
  let d = String(t || "").replace(/[^0-9]/g, "");
  if (d.length === 13 && d.startsWith("55")) d = d.slice(2);
  if (d.length !== 11) return null;
  if (Number(d.slice(0, 2)) < 11 || d[2] !== "9") return null;
  return "55" + d;
}
function primeiroNome(n: string) { const p = String(n || "").trim().split(/\s+/)[0] || ""; return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : ""; }

async function hmac(nome: string, dado: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(nome + "|" + Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(dado)));
  return Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256(s: string): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
}
const LINK_TERMO_DIAS = 30;   // R-383
const tokenDe = async (id: string) => id + "." + (await hmac("termo-ouro-cartao", id)).slice(0, 20);
function igual(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

/* ---------- Google Drive ---------- */
async function tokenDrive(): Promise<string> {
  const { data } = await admin.from("google_contas").select("refresh_token").eq("id", "drive").maybeSingle();
  if (!data || !(data as any).refresh_token) throw new Error("Drive não conectado");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: Deno.env.get("GOOGLE_OAUTH_CLIENT_ID")!, client_secret: Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET")!, refresh_token: (data as any).refresh_token, grant_type: "refresh_token" }) });
  const j = await r.json();
  if (!j.access_token) throw new Error("Drive indisponível");
  return j.access_token as string;
}
const aspas = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
async function pasta(tk: string, pai: string, nome: string): Promise<string> {
  const q = encodeURIComponent(`name='${aspas(nome)}' and '${pai}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const l = await (await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`, { headers: { Authorization: `Bearer ${tk}` } })).json();
  if (l.files && l.files[0]) return l.files[0].id;
  const c = await (await fetch("https://www.googleapis.com/drive/v3/files?fields=id", { method: "POST", headers: { Authorization: `Bearer ${tk}`, "Content-Type": "application/json" }, body: JSON.stringify({ name: nome, parents: [pai], mimeType: "application/vnd.google-apps.folder" }) })).json();
  if (!c.id) throw new Error("Não consegui criar a pasta no Drive");
  return c.id;
}
async function sobe(tk: string, pai: string, nome: string, tipo: string, dados: Uint8Array, substituir?: string | null): Promise<string> {
  const lim = "vlc" + crypto.randomUUID().replace(/-/g, "");
  const enc = new TextEncoder();
  const meta = substituir ? {} : { name: nome, parents: [pai] };
  const ini = enc.encode(`--${lim}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${lim}\r\nContent-Type: ${tipo}\r\n\r\n`);
  const fim = enc.encode(`\r\n--${lim}--`);
  const corpo = new Uint8Array(ini.length + dados.length + fim.length);
  corpo.set(ini, 0); corpo.set(dados, ini.length); corpo.set(fim, ini.length + dados.length);
  const url = substituir
    ? `https://www.googleapis.com/upload/drive/v3/files/${substituir}?uploadType=multipart&fields=id`
    : "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id";
  const r = await (await fetch(url, { method: substituir ? "PATCH" : "POST", headers: { Authorization: `Bearer ${tk}`, "Content-Type": `multipart/related; boundary=${lim}` }, body: corpo })).json();
  if (!r.id) throw new Error("Falha ao gravar no Drive");
  return r.id;
}
function bytesDe(b64: string): Uint8Array { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }

/* ---------- Meta (modelo e envio) ---------- */
async function metaStatus() {
  const tk = Deno.env.get("WHATSAPP_CLOUD_TOKEN"), waba = Deno.env.get("WHATSAPP_WABA_ID");
  if (!tk || !waba) return null;
  try {
    const r = await fetch(`${G}/${waba}/message_templates?name=${NOME_MODELO}&fields=name,status,category,rejected_reason`, { headers: { Authorization: `Bearer ${tk}` }, signal: AbortSignal.timeout(20000) });
    const j: any = await r.json().catch(() => ({}));
    const t = r.ok && Array.isArray(j.data) ? j.data.find((x: any) => x.name === NOME_MODELO) : null;
    return t ? { status: String(t.status), categoria: String(t.category || ""), motivo: String(t.rejected_reason || "") } : { status: "NAO_EXISTE", categoria: "", motivo: "" };
  } catch (_) { return null; }
}
async function criarModelo() {
  const tk = Deno.env.get("WHATSAPP_CLOUD_TOKEN"), waba = Deno.env.get("WHATSAPP_WABA_ID");
  if (!tk || !waba) return { ok: false, erro: "Faltam as chaves da Meta no servidor." };
  const exemplos = ["Maria"];
  const extras = [{ type: "FOOTER", text: "Vilaça Joias" }, { type: "BUTTONS", buttons: [{ type: "URL", text: "Ler e aceitar", url: BASE_CARTAO + "{{1}}", example: BASE_CARTAO + "termo_exemplo.0123456789abcdef0123" }] }];
  const components: any[] = [
    { type: "BODY", text: CORPO, example: { body_text: [exemplos] } },
    { type: "FOOTER", text: "Vilaça Joias" },
    { type: "BUTTONS", buttons: [{ type: "URL", text: "Ler e aceitar", url: BASE_CARTAO + "{{1}}", example: [BASE_CARTAO + "termo_exemplo.0123456789abcdef0123"] }] },
  ];
  const ja = await metaStatus();
  let meta: any = ja;
  if (!ja || ja.status === "NAO_EXISTE") {
    const r = await fetch(`${G}/${waba}/message_templates`, { method: "POST", headers: { Authorization: `Bearer ${tk}`, "Content-Type": "application/json" }, body: JSON.stringify({ name: NOME_MODELO, language: "pt_BR", category: "UTILITY", components }), signal: AbortSignal.timeout(25000) });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok || !j.id) { const e = j && j.error; return { ok: false, erro: "A Meta recusou: " + String((e && (e.error_user_msg || e.error_user_title || e.message)) || r.status).slice(0, 400) }; }
    meta = { status: String(j.status || "PENDING"), categoria: String(j.category || "UTILITY"), motivo: "" };
  }
  const linha = { chave: CHAVE, local_nome: "Termo de compra de ouro", descricao: "Enviado pela atendente ao marcar pagamento em ouro: o cliente lê o termo, tira a foto e aceita; o código de confirmação só aparece depois do aceite.", nome_template: NOME_MODELO, categoria: meta.categoria || "UTILITY", corpo: CORPO, exemplos, variaveis: ["Nome do cliente"], status: meta.status, ordem: 13, extras, botao_dinamico: true, atualizado_em: new Date().toISOString() };
  const { data: ex } = await admin.from("meta_modelos").select("chave").eq("chave", CHAVE).maybeSingle();
  const { error } = ex ? await admin.from("meta_modelos").update(linha).eq("chave", CHAVE) : await admin.from("meta_modelos").insert(linha);
  return { ok: !error, erro: error ? error.message : "", meta };
}
async function enviaMensagem(numero: string, nome: string, token: string) {
  const tk = Deno.env.get("WHATSAPP_CLOUD_TOKEN"), pid = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  if (!tk || !pid) return { ok: false, erro: "WhatsApp oficial sem token/ID no servidor." };
  try {
    const r = await fetch(`${G}/${pid}/messages`, { method: "POST", headers: { Authorization: `Bearer ${tk}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ messaging_product: "whatsapp", to: numero, type: "template", template: { name: NOME_MODELO, language: { code: "pt_BR" }, components: [
        { type: "body", parameters: [{ type: "text", text: nome || "cliente" }] },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: token }] }] } }) });
    const j: any = await r.json().catch(() => ({}));
    const ok = r.ok && !!(j && j.messages && j.messages[0]);
    const e = j && j.error;
    return { ok, erro: ok ? "" : `Meta: ${e ? (String(e.code || "") + " " + String(e.message || "").slice(0, 160)) : r.status}`, id: ok ? j.messages[0].id : null };
  } catch (_) { return { ok: false, erro: "Falha de conexão com a Meta" }; }
}

/* ---------- Texto do termo (o mesmo que o cliente lê no cartão e que vai no PDF) ---------- */
const CLAUSULAS: [string, string][] = [
  ["1ª — Propriedade e exoneração.", "O(A) DECLARANTE é o(a) legítimo(a) e exclusivo(a) proprietário(a) do bem, com plena disponibilidade, livre de ônus, restrição judicial ou administrativa, contestação de terceiros ou origem em furto, roubo, apropriação indébita ou estelionato, e exime o receptor, seus sócios, prepostos e funcionários de qualquer questionamento ou litígio futuro, de natureza cível, fiscal, ambiental, trabalhista ou criminal."],
  ["2ª — Implicações penais.", "Está ciente de que declaração falsa pode configurar falsidade ideológica (art. 299 do Código Penal), além de receptação (art. 180), lavagem de capitais e financiamento do terrorismo (Lei nº 9.613/1998), crime ambiental (art. 55 da Lei nº 9.605/1998), usurpação de bem da União (art. 2º da Lei nº 8.176/1991) e descumprimento de sanções do Conselho de Segurança da ONU (Lei nº 13.810/2019)."],
  ["3ª — Nota Fiscal Eletrônica de Entrada.", "Este termo é lastro e prova de devida diligência para a NF-e de Entrada, CFOP 1.101, sem destaque de ICMS, conforme RICMS/2002, Anexo V, Parte 1, art. 20, I, e Consulta SEF/MG nº 127/2019, pois o material será fundido e transformado no atelier."],
  ["4ª — Direito de regresso.", "O receptor tem direito de regresso por perda, dano, multa, condenação, custas, honorários ou indisponibilidade de bens decorrentes de vício de origem, falsidade ou inexatidão de qualquer declaração, sem prejuízo da responsabilização criminal."],
  ["5ª — Cooperação e guarda de dados.", "Compromete-se a comparecer perante autoridades, quando convocado(a), e a manter seus dados atualizados por, no mínimo, 5 anos. Declara não constar em lista de sanções do CSNU nem em outra lista restritiva nacional ou internacional."],
  ["6ª — LGPD.", "Consente com o tratamento de seus dados e documentos (Lei nº 13.709/2018) para identificação e prevenção à lavagem de dinheiro, obrigações fiscais (Receita Federal, SEF/MG, ANM), requisições de autoridades e defesa em processos, e autoriza o compartilhamento com esses órgãos e com o COAF, sem prévia comunicação."],
];
const GARIMPO = "O(A) Declarante declara, sob as penas da lei, que o metal não provém de exploração mineral clandestina, terra indígena, unidade de conservação, área de proteção ambiental, cavidade natural subterrânea ou garimpo ilegal, e que cumpre a legislação ambiental e de controle de metais preciosos (art. 55 da Lei nº 9.605/1998; art. 2º da Lei nº 8.176/1991). Está ciente de que, com a declaração de inconstitucionalidade do § 4º do art. 39 da Lei nº 12.844/2013 pelo STF (ADIs 7.273 e 7.345), não há mais presunção de boa-fé do adquirente, cabendo a ele(a) demonstrar a origem lícita do material.";
const ORIGEM = "Origem: desfazimento de bem de uso pessoal. Descrição para a Nota Fiscal de Entrada (art. 2º da Parte 1 do Anexo V do RICMS/MG-2002 e Consulta SEF/MG nº 127/2019):";
const FORO = "Fica eleito o foro da Comarca de Juiz de Fora/MG, com renúncia a qualquer outro.";

/** Frase única das partes, do jeito que aparece no cartão e no PDF. */
function fraseDasPartes(d: any): string {
  const c = d.declarante || {}, r = d.receptor || {};
  const end = [c.endereco, c.numero, c.complemento, c.bairro, c.cidade ? c.cidade + (c.uf ? "/" + c.uf : "") : "", c.cep ? "CEP " + c.cep : ""].filter(Boolean).join(", ");
  const pessoais = [c.nascimento ? "nascido(a) em " + c.nascimento : "", c.cpf ? "CPF " + c.cpf : "", c.fone ? "WhatsApp " + c.fone : "", c.email ? "e-mail " + c.email : "", end ? "residente na " + end : ""].filter(Boolean).join(", ");
  const loja = [r.loja, r.endereco].filter(Boolean).join(", ");
  return `${c.nome}${pessoais ? ", " + pessoais : ""}, doravante DECLARANTE (vendedor(a)), declara não ser Pessoa Exposta Politicamente (PEP) nem manter relação próxima com PEP (Resolução COAF nº 40/2021), e entrega o material descrito abaixo a ${r.nome}${r.cnpj ? " (CNPJ " + r.cnpj + ")" : ""}${loja ? ", " + loja : ""}, doravante RECEPTOR.`;
}
function frasePagamento(d: any): string {
  const p = d.pagamento || {};
  const n = p.notaNumero ? `Nota fiscal de entrada (CFOP 1.101) emitida sob o nº ${p.notaNumero}${p.notaData ? ", em " + p.notaData : ""}.` : "Nota fiscal de entrada (CFOP 1.101) emitida sob o nº ____________, em ____/____/______.";
  return `Valor total: ${brl(p.total)}, pago como desconto na compra de nova joia (via ${d.viaCodigo || ""}). ${n} Base legal: Consultas SEF/MG nº 127/2019 e 190/2018.`;
}

/* ---------- PDF (pdf-lib). Mesmo desenho do modelo aprovado: uma página A4. ---------- */
const VINHO = rgb(0.4, 0.137, 0.267);
const CINZA = rgb(0.45, 0.45, 0.45);
const LINHA = rgb(0.73, 0.73, 0.73);
/** As fontes padrão do PDF só aceitam WinAnsi: tira o que não couber (emoji, símbolos) e
 *  troca aspas e travessões tipográficos pelos equivalentes simples. Acentos passam normal. */
function win(s: string): string {
  return String(s ?? "")
    .replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"')
    .replace(/[–—]/g, "-").replace(/…/g, "...").replace(/\u00a0/g, " ")
    .replace(/[✓✔]/g, "").replace(/[^ -ÿ]/g, "");
}
async function montarPdf(t: any, fotoJpg: Uint8Array | null): Promise<Uint8Array> {
  const d = t.dados || {};
  const doc = await PDFDocument.create();
  const pg = doc.addPage([595.28, 841.89]);
  const F = await doc.embedFont(StandardFonts.Helvetica);
  const B = await doc.embedFont(StandardFonts.HelveticaBold);
  const M = 40, L = 595.28 - M * 2;
  let y = 841.89 - 36;
  const txt = (s: string, x: number, yy: number, size: number, font = F, cor = rgb(0.13, 0.13, 0.13)) => pg.drawText(win(s), { x, y: yy, size, font, color: cor });
  /** Quebra o parágrafo na largura disponível e devolve a altura usada. */
  const paragrafo = (s: string, x: number, larg: number, size: number, font = F, cor = rgb(0.13, 0.13, 0.13), lh = 1.32) => {
    const palavras = String(s).split(/\s+/); let linha = "";
    for (const p of palavras) {
      const tentativa = linha ? linha + " " + p : p;
      if (font.widthOfTextAtSize(win(tentativa), size) > larg && linha) { txt(linha, x, y, size, font, cor); y -= size * lh; linha = p; }
      else linha = tentativa;
    }
    if (linha) { txt(linha, x, y, size, font, cor); y -= size * lh; }
  };
  const faixa = (titulo: string) => {
    y -= 6;
    pg.drawRectangle({ x: M, y: y - 2, width: L, height: 13, color: VINHO });
    txt(titulo, M + 5, y + 1.5, 8.2, B, rgb(1, 1, 1));
    y -= 14;
  };
  // Cabeçalho
  txt("VILAÇA", M, y - 14, 22, B, VINHO);
  txt("J O A L H E R I A   E   O U R I V E S A R I A", M + 1, y - 24, 5.4, F, CINZA);
  const dirX = 595.28 - M;
  const dir = (s: string, yy: number, size: number, font = F, cor = rgb(0.13, 0.13, 0.13)) => txt(s, dirX - font.widthOfTextAtSize(win(s), size), yy, size, font, cor);
  dir("TERMO Nº (igual ao nº da via)", y - 2, 7.2, F, CINZA);
  dir(t.via_codigo || "—", y - 20, 17, B, VINHO);
  dir("Aceite eletrônico em " + (d.aceiteData || dataBR()), y - 30, 7.2, F, CINZA);
  y -= 36;
  pg.drawRectangle({ x: M, y, width: L, height: 1.4, color: VINHO });
  y -= 18;
  const titulo = "TERMO DE DECLARAÇÃO DE PROPRIEDADE, ORIGEM E RESPONSABILIDADE";
  txt(titulo, (595.28 - B.widthOfTextAtSize(win(titulo), 10.5)) / 2, y, 10.5, B);
  y -= 8;

  faixa("IDENTIFICAÇÃO DAS PARTES");
  paragrafo(fraseDasPartes(d), M, L, 8.2);

  faixa("1. BENS ENTREGUES");
  paragrafo(ORIGEM, M, L, 8.2);
  y -= 3;
  // tabela
  const cValor = M + L - 75;
  const linhaTab = (a: string, b: string, c: string, font = F, fundo?: boolean) => {
    if (fundo) pg.drawRectangle({ x: M, y: y - 3.5, width: L, height: 13, color: rgb(0.957, 0.937, 0.914) });
    txt(a, M + 4, y, 8, font);
    txt(b, cValor - 6 - font.widthOfTextAtSize(win(b), 8), y, 8, font);
    txt(c, M + L - 4 - font.widthOfTextAtSize(win(c), 8), y, 8, font);
    y -= 13;
    pg.drawRectangle({ x: M, y: y + 8.5, width: L, height: 0.5, color: LINHA });
  };
  linhaTab("Item", "Peso (g)", "Valor (R$)", B, true);
  let somaG = 0, somaV = 0;
  for (const it of (d.itens || [])) {
    somaG += Number(it.gramas) || 0; somaV += Number(it.valor) || 0;
    linhaTab(texto(it.descricao, 120), gr(it.gramas), brl(it.valor).replace("R$ ", ""));
  }
  linhaTab("TOTAL", gr(somaG), brl(somaV).replace("R$ ", ""), B, true);

  faixa("2. DECLARAÇÃO DE NÃO-VÍNCULO COM GARIMPO ILEGAL");
  paragrafo(GARIMPO, M, L, 8.2);

  faixa("3. DECLARAÇÕES DE RESPONSABILIDADE");
  for (const [tit, corpo] of CLAUSULAS) {
    const largTit = B.widthOfTextAtSize(win(tit), 8.2);
    txt(tit, M, y, 8.2, B);
    // primeira linha ao lado do título
    const palavras = corpo.split(/\s+/); let linha = ""; let primeira = true;
    const larguraPrim = L - largTit - 4;
    for (const p of palavras) {
      const tent = linha ? linha + " " + p : p;
      const larg = primeira ? larguraPrim : L;
      if (F.widthOfTextAtSize(win(tent), 8.2) > larg && linha) {
        txt(linha, primeira ? M + largTit + 4 : M, y, 8.2);
        y -= 10.8; linha = p; primeira = false;
      } else linha = tent;
    }
    if (linha) { txt(linha, primeira ? M + largTit + 4 : M, y, 8.2); y -= 10.8; }
    y -= 1.5;
  }

  faixa("4. PAGAMENTO");
  paragrafo(frasePagamento(d), M, L, 8.2);

  faixa("5. FORO E ASSINATURAS");
  paragrafo(FORO + "  Juiz de Fora/MG, " + (d.aceiteExtenso || dataPorExtenso()) + ".", M, L, 8.2);
  y -= 6;

  // Duas assinaturas eletrônicas lado a lado
  const alt = 86, meio = (L - 10) / 2;
  const caixa = (x: number) => { pg.drawRectangle({ x, y: y - alt, width: meio, height: alt, color: rgb(0.984, 0.965, 0.933), borderColor: VINHO, borderWidth: 1 }); };
  caixa(M); caixa(M + meio + 10);
  const a = d.aceite || {};
  let yy = y - 12;
  let xTexto = M + 8;
  if (fotoJpg) {
    try {
      const img = await doc.embedJpg(fotoJpg);
      pg.drawImage(img, { x: M + 7, y: y - alt + 8, width: 62, height: 62 });
      xTexto = M + 76;
    } catch (_) { /* foto ilegível: segue sem ela */ }
  }
  pg.drawCircle({ x: xTexto + 3, y: yy + 3, size: 3.2, color: rgb(0.12, 0.42, 0.24) });
  txt("ASSINADO ELETRONICAMENTE", xTexto + 10, yy, 8.4, B, rgb(0.12, 0.42, 0.24)); yy -= 11;
  const linhasCli = [
    `${d.declarante?.nome || ""} (declarante)`,
    `CPF ${d.declarante?.cpf || "—"} · Celular ${d.declarante?.fone || "—"}`,
    `Aceite: ${a.data || ""} ${a.hora || ""} (Brasília)`,
    `Código: ${a.codigoMostrado || "—"} (conferido ${a.conferidoHora || ""})`,
    `IP ${a.ip || "—"} · ${texto(a.aparelho, 40) || "—"}`,
    fotoJpg ? "Foto tirada no aceite" : "Sem foto",
  ];
  for (const l of linhasCli) { txt(texto(l, 70), xTexto, yy, 7.4); yy -= 9.2; }
  let yv = y - 12; const xv = M + meio + 18;
  pg.drawCircle({ x: xv + 3, y: yv + 3, size: 3.2, color: rgb(0.12, 0.42, 0.24) });
  txt("ASSINADO ELETRONICAMENTE", xv + 10, yv, 8.4, B, rgb(0.12, 0.42, 0.24)); yv -= 11;
  const r = d.receptor || {};
  for (const l of [`${r.nome || ""} (receptora)`, `CNPJ ${r.cnpj || "—"}`, `Loja ${r.loja || "—"}`, `Atendente: ${d.atendente || "—"}`, `Termo enviado em ${d.envioData || ""} ${d.envioHora || ""}`, `Aceite conferido em ${a.conferidoData || ""} ${a.conferidoHora || ""}`]) {
    txt(texto(l, 70), xv, yv, 7.4); yv -= 9.2;
  }
  y -= alt + 10;
  txt(`Termo nº ${t.via_codigo} · Hash do termo aceito (SHA-256): ${t.hash_termo || ""}`, M, y, 6, F, CINZA);
  return await doc.save();
}

/** Gera o PDF e grava no Drive (APP GESTAO › TERMOS DE OURO). Refaz por cima quando o nº da nota chega depois. */
async function gravarPdf(t: any): Promise<{ id: string | null; erro?: string }> {
  try {
    const tk = await tokenDrive();
    const destino = await pasta(tk, PASTA_APP_GESTAO, PASTA_TERMOS);
    let foto: Uint8Array | null = null;
    if (t.foto_drive_id) {
      try {
        const r = await fetch(`https://www.googleapis.com/drive/v3/files/${t.foto_drive_id}?alt=media`, { headers: { Authorization: `Bearer ${tk}` } });
        if (r.ok) foto = new Uint8Array(await r.arrayBuffer());
      } catch (_) { /* sem foto no PDF */ }
    }
    const pdf = await montarPdf(t, foto);
    const nome = `TERMO ${t.via_codigo || t.id} - ${texto(t.cliente_nome, 40) || "cliente"}.pdf`;
    const id = await sobe(tk, destino, nome, "application/pdf", pdf, t.pdf_drive_id || null);
    return { id };
  } catch (e) { console.error("pdf termo", e); return { id: null, erro: String((e as any)?.message || e) }; }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "json inválido" }, 400); }
  const op = String(b.op || "");
  try {
    /* ===== Operações públicas: só quem tem o link individual ===== */
    if (op === "cartao" || op === "aceitar") {
      const tkn = String(b.t || "");
      if (!/^[A-Za-z0-9_.-]{10,120}$/.test(tkn)) return json({ error: "link inválido" }, 400);
      const { data: t } = await admin.from("termos_ouro").select("*").eq("token", tkn).maybeSingle();
      if (!t) return json({ error: "link inválido ou vencido" }, 404);
      // R-383: o link do cliente vence (mostra CPF, endereço e telefone): cancelado não abre; os demais abrem por LINK_TERMO_DIAS desde o envio
      if ((t as any).status === "cancelado" || Date.now() - new Date((t as any).criado_em).getTime() > LINK_TERMO_DIAS * 864e5) return json({ error: "link inválido ou vencido" }, 404);
      const d = (t as any).dados || {};
      if (op === "cartao") {
        const a = (t as any).aceite || {};
        return json({
          ok: true, numero: (t as any).via_codigo, status: (t as any).status,
          primeiroNome: primeiroNome((t as any).cliente_nome),
          partes: fraseDasPartes(d), origem: ORIGEM, itens: d.itens || [],
          total: (d.pagamento || {}).total || 0, pagamento: frasePagamento(d),
          garimpo: GARIMPO, clausulas: CLAUSULAS, foro: FORO,
          atendente: d.atendente || "", receptor: d.receptor || {}, declarante: d.declarante || {},
          codigo: (t as any).status !== "enviado" ? (a.codigoMostrado || null) : null,
          aceiteEm: a.data ? a.data + " às " + a.hora : null,
          validadeMin: VALIDADE_MIN,
        });
      }
      // aceitar: só uma vez; exige a foto
      if ((t as any).status !== "enviado") {
        const a = (t as any).aceite || {};
        return json({ ok: true, jaAceito: true, codigo: a.codigoMostrado || null, aceiteEm: a.data ? a.data + " às " + a.hora : null });
      }
      const fotoB64 = String(b.foto || "");
      if (!fotoB64 || fotoB64.length > 4 * 1024 * 1024) return json({ error: "tire a foto para poder aceitar" }, 400);
      let fotoId: string | null = null;
      try {
        const tk = await tokenDrive();
        const destino = await pasta(tk, PASTA_APP_GESTAO, PASTA_TERMOS);
        fotoId = await sobe(tk, destino, `FOTO ${(t as any).via_codigo || (t as any).id}.jpg`, "image/jpeg", bytesDe(fotoB64), null);
      } catch (e) { console.error("foto termo", e); return json({ error: "não consegui guardar a foto; tente de novo" }, 500); }
      const agora = new Date();
      const codigo = String(Math.floor(100000 + Math.random() * 900000));
      const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim().slice(0, 45);
      const ua = texto(req.headers.get("user-agent") || "", 160);
      const aceite = { data: dataBR(agora), hora: horaBR(agora), em: agora.toISOString(), ip, aparelho: ua, codigoMostrado: codigo };
      const dados = { ...d, aceite, aceiteData: dataBR(agora), aceiteExtenso: dataPorExtenso(agora) };
      const hash = await sha256(JSON.stringify({ via: (t as any).via_codigo, partes: fraseDasPartes(d), itens: d.itens, pagamentoTotal: (d.pagamento || {}).total, aceiteEm: aceite.em }));
      await admin.from("termos_ouro").update({
        status: "aceito", aceite, dados, foto_drive_id: fotoId, hash_termo: hash,
        codigo_hash: await hmac("termo-ouro-codigo", (t as any).id + "|" + codigo),
        codigo_expira: new Date(agora.getTime() + VALIDADE_MIN * 60000).toISOString(),
        tentativas: 0, atualizado_em: agora.toISOString(),
      }).eq("id", (t as any).id);
      return json({ ok: true, codigo, aceiteEm: aceite.data + " às " + aceite.hora, validadeMin: VALIDADE_MIN });
    }

    /* ===== Daqui para baixo, só com sessão do app ===== */
    const { data: cfgRow } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
    const config = (cfgRow && (cfgRow as any).payload) || {};
    const user = (config.users || []).find((u: any) => sessaoValida(u, b.senha));
    if (!user) return json({ error: "não autorizado" }, 401);
    const quem = user.nome || user.id || "";
    // R-380: fora da gestão, só termos das lojas da pessoa (+ loja extra da sessão). Antes qualquer logado disparava/conferia de qualquer loja.
    const gestao = user.nivel === "diretoria" || user.nivel === "gerente";
    const minhas: string[] = Array.isArray(user.lojas) ? user.lojas.map(String) : [];
    { const se = (Array.isArray(user.sessoes) ? user.sessoes : []).find((x: any) => x && x.token === b.senha); const e = se && se.lojaExtra; if (e && e.id && Number(e.ate) > Date.now()) minhas.push(String(e.id)); }
    const lojaLiberada = (l: any) => gestao || (!!l && minhas.includes(String(l)));

    if (op === "status") { const m = await metaStatus(); return json({ ok: true, meta: m }); }
    if (op === "criar_modelo") {
      if (user.nivel !== "diretoria") return json({ error: "só a diretoria cria o modelo" }, 403);
      return json(await criarModelo());
    }

    if (op === "consultar") {
      const viaId = texto(b.viaId, 80); if (!viaId) return json({ error: "via obrigatória" }, 400);
      const { data: t } = await admin.from("termos_ouro").select("id,via_codigo,status,aceite,criado_em,pdf_drive_id,nota_numero").eq("via_id", viaId).neq("status", "cancelado").order("criado_em", { ascending: false }).limit(1).maybeSingle();
      if (t && !gestao) { const { data: lj } = await admin.from("termos_ouro").select("loja_id").eq("id", (t as any).id).maybeSingle(); if (lj && (lj as any).loja_id && !lojaLiberada((lj as any).loja_id)) return json({ ok: true, termo: null }); }
      return json({ ok: true, termo: t || null });
    }

    if (op === "disparar") {
      const viaId = texto(b.viaId, 80); if (!viaId) return json({ error: "via obrigatória" }, 400);
      if (!lojaLiberada(texto(b.lojaId, 40))) return json({ error: "sem permissão: loja de outra pessoa" }, 403);
      const fone = normalizaTelefone(b.fone);
      if (!fone) return json({ error: "o celular do cliente precisa estar completo e com DDD no cadastro" }, 400);
      const itens = (Array.isArray(b.itens) ? b.itens : []).slice(0, 40).map((i: any) => ({ descricao: texto(i.descricao, 140), gramas: Number(i.gramas) || 0, valor: r2(i.valor) }));
      if (!itens.length) return json({ error: "lance as peças do ouro antes de disparar o termo" }, 400);
      const { data: ml } = await admin.from("meta_modelos").select("status").eq("chave", CHAVE).maybeSingle();
      if (!ml || (ml as any).status !== "APPROVED") {
        const m = await metaStatus();
        if (!m || m.status !== "APPROVED") return json({ error: "o modelo do termo ainda não foi aprovado pela Meta" }, 400);
        await admin.from("meta_modelos").update({ status: m.status }).eq("chave", CHAVE);
      }
      // um termo por via: se já existe e ainda não foi confirmado, cancela o antigo
      await admin.from("termos_ouro").update({ status: "cancelado", atualizado_em: new Date().toISOString() }).eq("via_id", viaId).in("status", ["enviado", "aceito"]);
      const agora = new Date();
      const id = "to_" + crypto.randomUUID().replace(/-/g, "").slice(0, 20);
      const token = await tokenDe(id);
      const dados = {
        viaCodigo: texto(b.viaCodigo, 40),
        declarante: {
          nome: texto(b.cliente?.nome, 90), cpf: texto(b.cliente?.cpf, 20), nascimento: texto(b.cliente?.nascimento, 12),
          fone: texto(b.cliente?.fone, 25), email: texto(b.cliente?.email, 80), endereco: texto(b.cliente?.endereco, 90),
          numero: texto(b.cliente?.numero, 12), complemento: texto(b.cliente?.complemento, 40), bairro: texto(b.cliente?.bairro, 50),
          cidade: texto(b.cliente?.cidade, 50), uf: texto(b.cliente?.uf, 2), cep: texto(b.cliente?.cep, 12),
        },
        receptor: { nome: texto(b.receptor?.nome, 80), cnpj: texto(b.receptor?.cnpj, 25), loja: texto(b.receptor?.loja, 60), endereco: texto(b.receptor?.endereco, 120) },
        itens, pagamento: { total: r2(b.total), notaNumero: "", notaData: "" },
        atendente: texto(b.atendente || quem, 70),
        envioData: dataBR(agora), envioHora: horaBR(agora),
      };
      const env = await enviaMensagem(fone, primeiroNome(texto(b.cliente?.nome, 90)), token);
      if (!env.ok) return json({ error: "Não consegui enviar o termo pelo WhatsApp. " + env.erro }, 502);
      const { error } = await admin.from("termos_ouro").insert({
        id, via_id: viaId, via_codigo: texto(b.viaCodigo, 40), via_tipo: texto(b.viaTipo, 10) || "venda",
        loja_id: texto(b.lojaId, 40), cliente_nome: texto(b.cliente?.nome, 90), cliente_fone: fone,
        dados, token, status: "enviado", criado_por: quem, criado_em: agora.toISOString(), atualizado_em: agora.toISOString(),
      });
      if (error) throw error;
      try { await admin.from("disparo_envios").insert({ tipo: "termo_ouro", registro_id: id, fone8: fone.slice(-8), modelo: NOME_MODELO, categoria: "UTILITY", origem: "cloud_api" }); } catch (_) { /* log é só apoio */ }
      return json({ ok: true, id, enviadoPara: fone.slice(-4), em: horaBR(agora) });
    }

    if (op === "conferir") {
      const viaId = texto(b.viaId, 80);
      const codigo = String(b.codigo || "").replace(/\D/g, "");
      if (codigo.length !== 6) return json({ error: "o código tem 6 números" }, 400);
      const { data: t } = await admin.from("termos_ouro").select("*").eq("via_id", viaId).in("status", ["aceito", "enviado"]).order("criado_em", { ascending: false }).limit(1).maybeSingle();
      if (!t) return json({ error: "não achei um termo em aberto para esta via" }, 404);
      if ((t as any).loja_id && !lojaLiberada((t as any).loja_id)) return json({ error: "sem permissão: termo de outra loja" }, 403);
      if ((t as any).status === "enviado") return json({ error: "o cliente ainda não aceitou o termo" }, 400);
      if ((t as any).tentativas >= MAX_TENTATIVAS) return json({ error: "código errado 3 vezes — dispare o termo de novo" }, 400);
      if ((t as any).codigo_expira && new Date((t as any).codigo_expira) < new Date()) return json({ error: "o código venceu (vale " + VALIDADE_MIN + " minutos) — dispare o termo de novo" }, 400);
      const esperado = await hmac("termo-ouro-codigo", (t as any).id + "|" + codigo);
      if (!igual(esperado, String((t as any).codigo_hash || ""))) {
        const n = ((t as any).tentativas || 0) + 1;
        await admin.from("termos_ouro").update({ tentativas: n, atualizado_em: new Date().toISOString() }).eq("id", (t as any).id);
        return json({ error: `código incorreto. Tentativas restantes: ${Math.max(0, MAX_TENTATIVAS - n)}` }, 400);
      }
      const agora = new Date();
      const aceite = { ...((t as any).aceite || {}), conferidoData: dataBR(agora), conferidoHora: horaBR(agora), conferidoPor: quem };
      const dados = { ...((t as any).dados || {}), aceite };
      await admin.from("termos_ouro").update({ status: "confirmado", aceite, dados, atualizado_em: agora.toISOString() }).eq("id", (t as any).id);
      const atual = { ...(t as any), aceite, dados, status: "confirmado" };
      const pdf = await gravarPdf(atual);
      if (pdf.id) await admin.from("termos_ouro").update({ pdf_drive_id: pdf.id, pdf_em: agora.toISOString() }).eq("id", (t as any).id);
      return json({ ok: true, id: (t as any).id, pdf: !!pdf.id, erroPdf: pdf.erro || "" });
    }

    if (op === "nota") {
      const viaId = texto(b.viaId, 80);
      const numero = texto(b.numero, 30);
      if (!numero) return json({ error: "informe o número da nota" }, 400);
      const { data: t } = await admin.from("termos_ouro").select("*").eq("via_id", viaId).eq("status", "confirmado").order("criado_em", { ascending: false }).limit(1).maybeSingle();
      if (!t) return json({ ok: true, semTermo: true });
      if ((t as any).loja_id && !lojaLiberada((t as any).loja_id)) return json({ error: "sem permissão: termo de outra loja" }, 403);
      const agora = new Date();
      const dados = { ...((t as any).dados || {}) };
      dados.pagamento = { ...(dados.pagamento || {}), notaNumero: numero, notaData: dataBR(agora) };
      await admin.from("termos_ouro").update({ dados, nota_numero: numero, nota_em: agora.toISOString(), nota_por: quem, atualizado_em: agora.toISOString() }).eq("id", (t as any).id);
      const pdf = await gravarPdf({ ...(t as any), dados });
      if (pdf.id) await admin.from("termos_ouro").update({ pdf_drive_id: pdf.id, pdf_em: agora.toISOString() }).eq("id", (t as any).id);
      return json({ ok: true, pdf: !!pdf.id, erroPdf: pdf.erro || "" });
    }

    return json({ error: "op desconhecida" }, 400);
  } catch (e) {
    console.error("termo-ouro", e);
    return json({ error: String((e as any)?.message || e) }, 500);
  }
});
