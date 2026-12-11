/* R-250 (11/12, Felipe): checkout da Promoção com 3 cores, passos e a Vilacinha (ajuda sem IA) desde o início. */
module.exports = { casos: [
{ nome: 'R-250: checkout com passos e Vilacinha', bug: 'checkout sem guia; cliente desistia', rodar: async ({ t, ler }) => {
  const h = ler('promo.html');
  t.ok(/--esmeralda:#5A1633/.test(h) && !/#0B6B4F/.test(h) && !/#F1FAF6/.test(h), '3 cores: vinho (forte), ouro e creme — sem o verde');
  t.ok(/function passosHtml\(n\)/.test(h) && /passosHtml\(1\) \+ '<h2>Seus dados<\/h2>'/.test(h) && /passosHtml\(2\) \+ '<h2>Pagamento<\/h2>'/.test(h), 'passos 1 e 2 no checkout');
  t.ok(/class=\\"comofunc\\"/.test(h) || /class="comofunc"/.test(h), 'como funciona na vitrine');
  t.ok(/var VC = \(function\(\)/.test(h) && /VC\.passo\('vitrine'\)/.test(h) && /VC\.passo\('dados'\)/.test(h) && /VC\.passo\('pagamento'\)/.test(h) && /VC\.passo\('pedido', s\)/.test(h), 'Vilacinha sabe o passo (início, dados, pagamento, pedido)');
  t.ok(/instagram\.com\/vilacajoias/.test(h) && /LINKS = '\/cliente'/.test(h), 'Instagram e link do cliente');
  ['onde','como','reserva','pag','frete','seguro','acomp','troca','joia','loja','insta','falar'].forEach(k => t.ok(new RegExp("k:'" + k + "'").test(h), 'assunto ' + k));
  t.ok(!/functions\/v1\/(copiloto|ia-chat|gemini)/.test(h) && /functions\/v1\/vilacinha-cliente/.test(h), 'R-252: IA só pela função pública vilacinha-cliente (com limite)');
  t.ok(/R-252: mesmo rosto da Vilacinha/.test(h) && /class="vc-bt" id="vcBt"[^>]*>' \+ rosto\(48\)/.test(h), 'R-252: bolinha com o rosto da Vilacinha do app');
  ['exp','ouro','garantia'].forEach(k => t.ok(new RegExp("k:'" + k + "'").test(h), 'R-252: assunto ' + k));
  const f = ler('vilacinha-cliente.ts');
  t.ok(/LIMITE_APARELHO = \d+, TETO_DIA = \d+/.test(f) && /NÃO informe prazo de garantia/.test(f) && /EXPERIMENTAR \(PROVADOR VIRTUAL\)/.test(f) && /JOIAS, OURO E TEOR/.test(f) && /Nunca invente preço/.test(f), 'R-252: base de conhecimento, limites e regras da IA');
  t.ok(/\.vc-flut\{position:fixed;[^}]*width:48px/.test(h) && /pointermove/.test(h) && /sessionStorage\.setItem\('vcPos'/.test(h), 'R-251: bolinha pequena e arrastável (lugar lembrado)');
  t.ok(/id="vcX"/.test(h) && /sessionStorage\.setItem\('vcFechado', '1'\)/.test(h), 'R-251: dá para fechar a Vilacinha');
  t.ok(/id="btComprar"/.test(h) && /id="btReservar"/.test(h) && /id="btPagar"/.test(h) && /id="btRefazer"/.test(h), 'botões do fluxo intactos');
} },
] };
