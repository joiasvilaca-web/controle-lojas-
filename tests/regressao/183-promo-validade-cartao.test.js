/* R-249 (11/12, Felipe): validade do cartão aceita MM/AA ou MM/AAAA; envia MM/AAAA; erro claro se inválida. */
module.exports = { casos: [
{ nome: 'R-249: validade do cartão com 2 ou 4 dígitos no ano', bug: 'cliente digitava 12/30 e o cartão dava erro', rodar: async ({ t, ler }) => {
  const h = ler('promo.html');
  t.ok(/placeholder="12\/30"/.test(h) && /Ex\.: 12\/30/.test(h) && !/MM\/AAAA\)<\/label>/.test(h), 'campo pede como está no cartão (12/30)');
  t.ok(/card_expiration:validadeCartao\(/.test(h) && /validade:validadeCartao\(/.test(h), 'Vindi e Yapay recebem a validade normalizada');
  t.ok(/Validade do cartão inválida/.test(h) && /mascaraValidade\(\$\('cVal'\)\)/.test(h), 'erro claro e máscara ao digitar');
  const ini = h.indexOf('function validadeCartao'), fim = h.indexOf('function mascaraValidade');
  const f = new Function(h.slice(ini, fim) + '; return validadeCartao;')();
  const a = new Date().getFullYear() + 2, aa = String(a).slice(2);
  t.igual(f('12/' + aa), '12/' + a, 'MM/AA vira MM/AAAA'); t.igual(f('1/' + a), '', 'mês com 1 dígito sem barra separada não passa'); t.igual(f('01/' + a), '01/' + a, 'MM/AAAA aceito');
  t.igual(f('0' + '3' + aa), '03/' + a, 'só números (MMAA) aceito'); t.igual(f('13/' + aa), '', 'mês 13 recusado'); t.igual(f('12/20'), '', 'vencido recusado'); t.igual(f(''), '', 'vazio recusado');
  t.ok(/match\(\/\^\(\\d\{1,2\}\)\\s\*\\\/\\s\*\(\\d\{4\}\)\$\//.test(ler('promo-api.ts')), 'servidor segue recebendo MM/AAAA');
} },
] };
