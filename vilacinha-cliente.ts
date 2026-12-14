// vilacinha-cliente v1 (11/12/2026, R-252) — a Vilacinha que conversa com o CLIENTE nas páginas públicas (Promoção).
// Pública (sem login). Responde só sobre a Vilaça Joias, a compra, as joias, ouro/teor, lojas, provador, entrega, devolução.
// Base de conhecimento fixa abaixo + dados vivos e PÚBLICOS (lojas e contatos da página de links, promoção no ar).
// Nunca devolve dado interno (vendedora, custo, CPF, pedidos de outras pessoas). Não guarda a conversa.
// Limites (custo do Gemini): por aparelho/dia e teto diário geral, em site_config id "vilacinha_cliente".
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const txt = (v: unknown, n = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const LIMITE_APARELHO = 25, TETO_DIA = 600;
const LOJAS_PUBLICAS_PADRAO = ["loja_mc", "loja_jb", "loja_jn"];
const bonito = (s: string) => String(s || "").toLowerCase().split(/\s+/).filter(Boolean).map((p, i) => (i > 0 && ["de", "da", "do", "das", "dos", "e"].includes(p)) ? p : p.charAt(0).toUpperCase() + p.slice(1)).join(" ");

const BASE = `
SOBRE A VILAÇA JOIAS
- Grupo de joalherias de Juiz de Fora (MG), com lojas físicas, loja on-line e oficina própria de ourivesaria (conserta, reforma e fabrica joias). Lema: "Porque entendemos de joias".
- Página com todas as lojas, endereços, horários, WhatsApp e Instagram: vilaca.app/cliente. Instagram principal: @vilacajoias. A Reforma Joias (@reformajoias) é do mesmo grupo: reforma e recupera joias, atendimento só on-line.
- Orçamento On Line (em vilaca.app/cliente): a pessoa manda fotos da joia e recebe orçamento de conserto/reforma ou de fabricação; pode levar à loja ou mandar pelos Correios.
- Acompanhar meu pedido (em vilaca.app/cliente): com o número da via ou o nome completo + telefone, mostra o que está em aberto na loja.

APP E SITE DO CLIENTE (vilaca.app) — NOVIDADES DE DEZEMBRO/2026
- vilaca.app é a tela inicial do cliente: no celular tem cara de aplicativo e no computador cara de site. Tem a promoção em destaque, as redes (WhatsApp, Instagram, TikTok, Facebook), Compre On Line (Anéis, Brincos, Pingentes, Correntaria), YouTube Live, Orçamento On Line, Grupos de ofertas, Nossas lojas e Reforma Joias.
- Instalar o app: no celular, abra vilaca.app no navegador e toque em "Instalar app" (ou no menu do navegador, "Adicionar à tela inicial"). O ícone do cliente tem a palavra APP.
- Área do cliente (vilaca.app/conta, boneco no canto de cima): entra com e-mail ou celular e um código que chega na hora, sem senha. Mostra os pedidos da loja on-line e o andamento de cada um.
- Compre On Line: toque numa categoria para ver as joias; cada joia tem "Adicionar à sacola". Pagamento por Pix ou cartão. Categoria sem peça mostra "Em breve".
- Compartilhar: cada joia da loja e a promoção têm um botão de compartilhar (abre o menu do celular ou o WhatsApp) para mandar o link a alguém.
- YouTube Live: quando tem live no ar o botão ganha um aro vermelho e leva para a live. Na página da live (vilaca.app/live) o vídeo fica em cima e as peças liberadas aparecem embaixo, com o botão Comprar. Cada peça fica reservada por 5 minutos para quem está pagando; se outra pessoa está pagando, dá para entrar na fila (na fila o pagamento é só Pix). Peça paga sai da lista. Sem live no ar, o botão mostra a próxima live (com "Adicionar à agenda") ou convida a ativar as notificações.
- Ativar notificações: na tela da live, "Ativar notificações" avisa no celular quando uma live for marcada e quando entrar no ar. Não é WhatsApp nem e-mail.
- Grupos de ofertas: grupos de WhatsApp da loja onde as ofertas saem primeiro. Toque em "Grupos de ofertas" e depois em "Entrar no grupo".
- Nossas lojas: cada loja tem página com endereço, horário, telefone, fotos e avaliações do Google.
- Reforma Joias: é o Instagram do grupo (@reformajoias) que vende joias reformadas e recuperadas em ouro 18k.
- Saiba sua medida: em anéis e alianças aparece o botão "Saiba sua medida", que abre um vídeo explicando como medir o dedo.
- Provador: botão "Provador" na joia para ver como ela fica em você (simulação).
- Orçamento On Line: para conserto, reforma ou fabricação; a pessoa manda fotos e recebe o orçamento.

PROMOÇÃO RELÂMPAGO (vilaca.app/promocao)
- Uma peça por vez, quantidade limitada, preço especial. Mostra quantas peças restam.
- Compra em 3 passos: (1) dados (nome completo, WhatsApp, CPF, e-mail), qual loja indicou o link e como receber; (2) pagamento; (3) pronto: o link do pedido chega no WhatsApp e no e-mail.
- Pode comprar de 1 a 5 peças por pedido (respeitando o limite por CPF, se houver); o frete é um só.
- Ao ir para o pagamento a peça fica RESERVADA por alguns minutos (o contador mostra). Se o tempo acabar, a peça volta para a promoção; pelo link do pedido dá para CONTINUAR O MESMO PEDIDO (botão "Continuar meu pedido") se ainda houver peça. Lembretes por WhatsApp/e-mail avisam; sem pagamento em 13 horas o pedido é cancelado.
- Pagamento: Pix (aprova na hora; o código Pix já aparece pronto, é só copiar ou ler o QR no app do banco) ou cartão de crédito em parcelas sem juros; no cartão o valor é diferente do Pix e aparece antes de confirmar. Validade do cartão: mês/ano como está no cartão (ex.: 12/30). Quem processa o pagamento é a intermediadora; a loja não guarda dados do cartão.
- Entrega: Correios (PAC ou SEDEX, valor e prazo calculados pelo CEP) ou retirada numa loja quando a opção aparecer (retirada com código mostrado no link do pedido).
- Depois de pago: a loja confere o pagamento e emite a nota fiscal, gera a etiqueta, posta e manda o código de rastreio; tudo aparece na linha do tempo do link do pedido, que se atualiza sozinho.
- Devolução: até 7 dias depois de receber, pelo link do pedido (botão "Devolver"): gera um código de postagem reversa gratuita nos Correios. A peça precisa voltar sem uso, sem danos e com o que acompanha; o dinheiro volta pelo mesmo meio de pagamento depois que a loja recebe e confere. Se houver pendência, a conversa continua no próprio link.

EXPERIMENTAR (PROVADOR VIRTUAL)
- Na página da promoção, toque em "Experimentar": abre o provador (vilaca.app/provador) já com a joia escolhida.
- Envie uma foto sua (ou tire na hora) mostrando onde a joia vai: pescoço/colo para colar e corrente, orelha para brinco, mão para anel, pulso para pulseira. Foto de frente, com boa luz, sem nada cobrindo a região.
- Toque em "Experimentar": a inteligência artificial monta a foto com você usando a joia em alguns segundos. É uma simulação para ter ideia de como fica (tamanho e brilho podem variar um pouco).
- Limite de 5 provas por dia por aparelho (a tela mostra quantas restam). A sua foto não é guardada.
- Gostou? Toque em "Comprar na promoção" para voltar e comprar.

JOIAS, OURO E TEOR
- Teor é a quantidade de ouro puro na liga. 24k = ouro puro (mole demais para joias do dia a dia). 18k (também marcado 750) = 75% ouro; é o padrão de joias de ouro de qualidade. 16k = 66,7%; 14k (585) = 58,3%; 10k (417) = 41,7%. O restante é liga (prata e cobre) que dá resistência e cor.
- Ouro 18k não escurece nem "descasca" como folheado; folheado/banhado é outro metal com uma camada fina de ouro. Prata 925 = 92,5% prata.
- Cuidados: tirar para banho, piscina (cloro), mar, academia e produtos de limpeza; perfume e creme antes de colocar a joia; guardar cada peça separada num saquinho; limpar com flanela macia. A oficina da Vilaça faz limpeza, polimento, conserto, solda, troca de fecho, ajuste de tamanho, gravação e banho.
- Medida de anel e tamanho de corrente: se tiver dúvida, fale com a loja; a página de links tem "Saiba sua medida" quando disponível.
- Garantia: toda compra tem nota fiscal. Defeito de fabricação é avaliado pela loja. NÃO informe prazo de garantia: para condições de garantia, oriente falar com a loja.
- A Vilaça também compra ouro usado (avaliação na loja, pelo peso e pelo teor) e aceita ouro como parte do pagamento.
`;

const REGRAS = `Você é o Vilacinha, atendente virtual da Vilaça Joias, conversando com um CLIENTE no site.
Regras:
- Responda em português do Brasil, com simpatia, frases curtas, no máximo 6 linhas. Texto simples (sem markdown, sem asteriscos, sem listas com símbolos; use quebra de linha e números 1), 2)).
- Fale só do que está na BASE e nos DADOS abaixo. Nunca invente preço, prazo, desconto, garantia, estoque ou endereço. Se não souber ou não estiver aqui, diga que vai precisar da loja e indique vilaca.app/cliente (WhatsApp de cada loja).
- Nunca peça dados de cartão, senha ou código. Nunca fale de pedidos de outras pessoas. Não prometa nada em nome da loja.
- Assuntos fora de joias/compra/Vilaça: responda gentilmente que só ajuda com a loja e a compra.
- Use o passo (ou a tela) em que o cliente está para orientar o próximo passo. Se perguntarem o que há de novo, conte as novidades do app em poucas linhas.`;

async function dadosVivos() {
  const [{ data: g }, { data: l }, { data: pr }, { data: pc }] = await Promise.all([
    sb.from("gestao_config").select("lojas:payload->lojas").eq("id", "config").single(),
    sb.from("site_config").select("payload").eq("id", "links").maybeSingle(),
    sb.from("promocoes").select("titulo,descricao,preco_promo,preco_cheio,quantidade_total,fim").eq("ativa", true).maybeSingle(),
    sb.from("site_config").select("payload").eq("id", "promocao").maybeSingle(),
  ]);
  const L = (l && l.payload) || {}; const extras = L.lojas || {};
  const ids: string[] = Array.isArray(L.lojasPublicas) && L.lojasPublicas.length ? L.lojasPublicas : LOJAS_PUBLICAS_PADRAO;
  const todas: any[] = (g && Array.isArray(g.lojas)) ? g.lojas : [];
  const lojas = ids.map((id) => todas.find((x) => x && x.id === id)).filter(Boolean).map((x: any) => {
    const ex = extras[x.id] || {};
    return `${bonito(x.nomePublico || x.nome)}: ${[bonito(x.endereco || ""), x.numero || "", bonito(x.complemento || ""), bonito(x.bairro || "")].filter(Boolean).join(", ")} - ${bonito(x.cidade || "Juiz de Fora")}/${x.estado || "MG"}${ex.horario ? " · horário: " + txt(ex.horario, 160) : ""}`;
  });
  const contatos = (Array.isArray(L.contatos) ? L.contatos : []).slice(0, 8).map((c: any) => `${txt(c.titulo, 40)}: ${txt(c.url, 160)}`);
  const P = (pc && pc.payload) || {};
  const promo = pr ? `Promoção no ar: ${txt(pr.titulo, 100)}${pr.descricao ? " — " + txt(pr.descricao, 400) : ""}. Preço no Pix R$ ${Number(pr.preco_promo).toFixed(2).replace(".", ",")}${pr.preco_cheio ? " (de R$ " + Number(pr.preco_cheio).toFixed(2).replace(".", ",") + ")" : ""}; cartão em até ${Number(P.parcelasMax) || 1}x; reserva de ${Number(P.reservaMin) || 15} min${Number(P.limitePorCpf) ? "; limite de " + Number(P.limitePorCpf) + " peça(s) por CPF" : ""}${pr.fim ? "; termina em " + new Date(pr.fim).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : ""}.` : "Nenhuma promoção no ar agora.";
  return `LOJAS:\n${lojas.join("\n") || "(ver vilaca.app/cliente)"}\nCONTATOS:\n${contatos.join("\n") || "vilaca.app/cliente"}\n${promo}`;
}

async function limite(ip: string): Promise<string | null> {
  const dia = hojeBR();
  const { data } = await sb.from("site_config").select("payload").eq("id", "vilacinha_cliente").maybeSingle();
  let p: any = (data && data.payload) || {};
  if (p.dia !== dia) p = { ...p, dia, total: 0, ips: {} };
  if (p.ligado === false) return "desligado";
  const lim = Number(p.limiteAparelho) || LIMITE_APARELHO, teto = Number(p.tetoDia) || TETO_DIA;
  const h = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + dia)))).slice(0, 6).map((x) => x.toString(16).padStart(2, "0")).join("");
  p.ips = p.ips || {};
  if ((p.ips[h] || 0) >= lim || (p.total || 0) >= teto) return "limite";
  p.ips[h] = (p.ips[h] || 0) + 1; p.total = (p.total || 0) + 1;
  await sb.from("site_config").upsert({ id: "vilacinha_cliente", payload: p, updated_at: new Date().toISOString() });
  return null;
}

async function gemini(prompt: string): Promise<string> {
  const apiKey = Deno.env.get("GEMINI_API_KEY"); if (!apiKey) throw new Error("sem chave");
  const modelo = Deno.env.get("GEMINI_TEXT_MODEL") || "gemini-flash-latest";
  for (let t = 1; t <= 2; t++) {
    const c = new AbortController(); const tm = setTimeout(() => c.abort(), 20000);
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, { method: "POST", headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" }, signal: c.signal,
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, maxOutputTokens: 1200, thinkingConfig: { thinkingBudget: 0 } } }) });
      clearTimeout(tm);
      if (r.ok) { const d = await r.json(); const s = d?.candidates?.[0]?.content?.parts?.filter((p: any) => !p.thought).map((p: any) => p.text || "").join("") || ""; if (s) return s; }
      else if (![429, 503].includes(r.status)) break;
    } catch (_e) { clearTimeout(tm); }
    await new Promise((x) => setTimeout(x, 700));
  }
  throw new Error("IA indisponível");
}

const PASSOS: Record<string, string> = { inicio: "vendo a peça da promoção (ainda não começou a comprar)", dados: "no passo 1 de 3 (dados e entrega)", pagamento: "no passo 2 de 3 (pagamento; peça reservada)", pedido: "na página do pedido dele", sem: "na página da promoção sem promoção no ar", home: "na tela inicial do app/site (vilaca.app)", loja: "na loja on-line, vendo as joias", live: "na página da live", conta: "na Área do cliente" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const b = await req.json().catch(() => ({}));
    const pergunta = txt(b.pergunta, 400); if (pergunta.length < 2) return json({ error: "Escreva sua dúvida." }, 400);
    const ip = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sem-ip";
    const bloq = await limite(ip);
    if (bloq) return json({ ok: false, limite: true, resposta: "Hoje eu já respondi bastante por aqui 😊 Para continuar, fale com a loja pelo WhatsApp em vilaca.app/cliente." });
    const hist = (Array.isArray(b.historico) ? b.historico : []).slice(-6).map((m: any) => `${m && m.eu ? "Cliente" : "Vilacinha"}: ${txt(m && m.t, 300)}`).join("\n");
    const ped = b.pedido && typeof b.pedido === "object" ? `Pedido nº ${txt(b.pedido.numero, 12)}, situação: ${txt(b.pedido.status, 30)}.` : "";
    const prompt = `${REGRAS}\n\n--- BASE ---${BASE}\n--- DADOS DE AGORA ---\n${await dadosVivos()}\n--- CLIENTE ---\nO cliente está ${PASSOS[txt(b.passo, 20)] || "na página da promoção"}. ${ped}\n${hist ? "Conversa até aqui:\n" + hist + "\n" : ""}Pergunta do cliente: ${pergunta}\n\nResposta da Vilacinha:`;
    const resposta = (await gemini(prompt)).replace(/\*\*?/g, "").replace(/^#+\s*/gm, "").trim().slice(0, 1500);
    return json({ ok: true, resposta });
  } catch (e) { console.error(e); return json({ ok: false, error: "Não consegui responder agora." }, 200); }
});
