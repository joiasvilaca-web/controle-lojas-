/* R-240 (11/12, Felipe): o Pix da promoção nasce ao reservar (sem clique), com contador; sem cobrança duplicada. */
module.exports = { casos: [
{ nome: 'R-240: Pix automático ao reservar, contador e sem duplicar', bug: '9 de 10 pedidos não pagos nem escolhiam a forma de pagamento', rodar: async ({ t, ler }) => {
  const html = ler('promo.html'), api = ler('promo-api.ts');
  t.ok(/st\.metodo = 'pix'; setTimeout\(function\(\)\{ if \(st\.metodo === 'pix' && !\$\('btCopiar'\)\) pagar\(\); \}/.test(html), 'a página gera o Pix sozinha');
  t.ok(/id="cron"/.test(html) && /restam <b>/.test(html), 'contador da reserva e peças restantes');
  t.ok(/id="btPagar" type="button">Pagar com cartão<\/button>/.test(html) && /oculto" id="btPagar"/.test(html), 'o botão de pagar fica só para o cartão');
  t.ok(/pg0\.metodo === "pix" && pg0\.pix/.test(api) && /return \{ ok: true, pago: false, pix: pg0\.pix \}/.test(api), 'pedir o Pix de novo devolve o mesmo código');
  t.ok(/cancelarCobrancaPendente\(pc, p\)/.test(api) && /"DELETE", "\/bills\/"/.test(api), 'tentar o cartão cancela o Pix pendente');
} },
] };
