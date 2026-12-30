// R-417 (30/12, Felipe): proteção contra contestação no cartão. Usado pela promo-api e pelo online-checkout.
// Nunca guarda número completo nem CVV: só o nome impresso e os 4 últimos dígitos, como prova para a defesa.
const so = (v: any) => String(v ?? "").replace(/\D/g, "");
const txt = (v: any, n: number) => String(v ?? "").trim().slice(0, n);
const semAcento = (v: any) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const PARTICULAS = ["DE", "DA", "DO", "DAS", "DOS", "E"];
const partes = (v: any) => semAcento(v).replace(/[^A-Z]+/g, " ").trim().split(" ").filter((x) => x && !PARTICULAS.includes(x));
const alnum = (v: any) => semAcento(v).replace(/[^A-Z0-9]+/g, "");

export const MSG_CARTAO_NOME = "No cartão só vale cartão no seu próprio nome (o mesmo nome do pedido). Cartão de outra pessoa? Pague por Pix.";
export const MSG_CARTAO_ENDERECO = "No cartão a entrega é só no endereço do seu cadastro. Para entregar em outro endereço, pague por Pix ou refaça o pedido com o mesmo endereço.";

// primeiro nome igual + pelo menos um sobrenome do cartão no nome do pedido (o banco abrevia e corta nomes)
export function nomeBate(cartao: any, cliente: any): boolean {
  const a = partes(cartao), b = partes(cliente);
  if (a.length < 2 || b.length < 2 || a[0] !== b[0]) return false;
  const sobrenomes = b.slice(1);
  return a.slice(1).some((x) => x.length >= 2 && sobrenomes.some((y) => y === x || (x.length >= 4 && y.startsWith(x))));
}
export const enderecoIgual = (a: any, b: any) => !!a && !!b && so(a.cep) === so(b.cep) && alnum(a.logradouro) === alnum(b.logradouro) && alnum(a.numero) === alnum(b.numero) && alnum(a.complemento) === alnum(b.complemento);

// null = pode cobrar no cartão
export function regraCartao(p: any, nomeCartao: any): { motivo: string; erro: string } | null {
  const env = p.envio || {}, cli = p.cliente || {};
  if (env.tipo === "correios" && !enderecoIgual(cli.endereco, env.endereco)) return { motivo: "endereço diferente", erro: MSG_CARTAO_ENDERECO };
  if (!nomeBate(nomeCartao, cli.nome)) return { motivo: "nome diferente", erro: MSG_CARTAO_NOME };
  return null;
}

// prova para a defesa: de onde veio a compra e qual cartão (só nome e final)
export function dadosProva(b: any, ip: string, navegador: string) {
  const c = b.cartao || {};
  const nome = txt(c.nome || b.cartaoNome, 60), final = so(c.numero).slice(-4) || so(b.cartaoFinal).slice(-4);
  return { em: new Date().toISOString(), ip: txt(ip, 60), aparelho: txt(b.aparelho, 80), navegador: txt(navegador, 200), ...(b.metodo === "cartao" ? { nomeCartao: nome, finalCartao: final, bandeira: txt(c.bandeira, 20) } : {}) };
}
export function comTentativa(pg: any, prova: any, resultado: string) {
  const t = { em: prova.em, nomeCartao: prova.nomeCartao || "", finalCartao: prova.finalCartao || "", ip: prova.ip, aparelho: prova.aparelho, resultado };
  return { ...(pg || {}), tentativasCartao: [...((pg || {}).tentativasCartao || []), t].slice(-10) };
}
// grava a tentativa relendo o pedido (não apaga a trava de cobrança nem o que o aviso da adquirente escreveu)
export async function registrarTentativa(admin: any, p: any, prova: any, resultado: string) {
  try {
    const { data } = await admin.from("site_pedidos").select("pagamento").eq("id", p.id).maybeSingle();
    const pagamento = comTentativa((data && data.pagamento) || p.pagamento, prova, resultado);
    await admin.from("site_pedidos").update({ pagamento }).eq("id", p.id);
    p.pagamento = { ...(p.pagamento || {}), tentativasCartao: pagamento.tentativasCartao };
  } catch (e) { console.error("tentativa de cartão", e); }
}

// sinais de risco de um pedido pago no cartão: qualquer um trava a postagem até a loja liberar
export async function motivosRisco(admin: any, p: any): Promise<string[]> {
  const pg = p.pagamento || {}, cli = p.cliente || {}, env = p.envio || {};
  if (pg.metodo !== "cartao") return [];
  const motivos: string[] = [], cpf = so(cli.cpf), aparelho = String((pg.prova || {}).aparelho || "");
  const desde = (dias: number) => new Date(Date.now() - dias * 86400e3).toISOString();
  let tentativas: any[] = pg.tentativasCartao || [];
  if (cpf) {   // o mesmo CPF pode ter feito um pedido novo depois das recusas
    const { data } = await admin.from("site_pedidos").select("id,pagamento").eq("cliente->>cpf", cpf).gte("created_at", desde(2)).limit(20);
    for (const o of data || []) if (o.id !== p.id) tentativas = tentativas.concat((o.pagamento || {}).tentativasCartao || []);
  }
  if (tentativas.some((t) => t.resultado === "nome diferente")) motivos.push("Tentou antes um cartão no nome de outra pessoa");
  const recusas = tentativas.filter((t) => t.resultado === "recusado").length;
  if (recusas >= 2) motivos.push(recusas + " recusas no cartão antes de aprovar");
  if (new Set(tentativas.map((t) => t.finalCartao).filter(Boolean)).size >= 3) motivos.push("3 ou mais cartões diferentes");
  if (aparelho) {
    const { data } = await admin.from("site_pedidos").select("id,cliente").eq("pagamento->prova->>aparelho", aparelho).gte("created_at", desde(90)).limit(20);
    if ((data || []).some((o: any) => o.id !== p.id && so((o.cliente || {}).cpf) !== cpf)) motivos.push("Mesmo aparelho usado em compra de outro CPF");
  }
  if (cpf) {
    const f = cpf.length === 11 ? cpf.slice(0, 3) + "." + cpf.slice(3, 6) + "." + cpf.slice(6, 9) + "-" + cpf.slice(9) : cpf;
    const { data } = await admin.from("clientes_cadastro").select("payload").or(`payload->>cpf.eq."${cpf}",payload->>cpf.eq."${f}"`).limit(5);
    for (const c of data || []) {
      const a = c.payload || {};
      if ((a.tags || []).includes("tag_fraude")) motivos.push("Cliente com a marca FRAUDE no cadastro");
      if (env.tipo !== "correios") continue;
      const cep = so((env.endereco || {}).cep);
      const trocou = (a.historicoCadastro || []).some((h: any) => h && h.em >= desde(2) && h.antes && so(h.antes.cep) && (h.campos || []).includes("cep"));
      if (trocou) motivos.push("Endereço do cadastro foi trocado na hora desta compra");
      else if (so(a.cep) && so(a.cep) !== cep) motivos.push("CEP de entrega diferente do que está no cadastro");
    }
  }
  return [...new Set(motivos)];
}
export function textoTrava(pg: any): string {
  const r = (pg || {}).risco;
  if (!r || !(r.motivos || []).length || r.liberado) return "";
  return "Pedido TRAVADO para conferência (" + r.motivos.join("; ") + "). A gerência ou a diretoria precisa conferir e liberar no painel antes de postar ou entregar.";
}
