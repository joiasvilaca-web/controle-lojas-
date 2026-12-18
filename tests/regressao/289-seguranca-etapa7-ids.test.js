/* R-374 (18/12, Felipe): id dos registros do DP com parte aleatória forte (a advertência vira link público). */
module.exports = { casos: [
{ nome: 'R-374: uid do DP usa crypto.getRandomValues (20 caracteres aleatórios)', bug: 'link público da advertência tinha só 5 caracteres aleatórios (Math.random)', rodar: async ({ t, ler }) => {
  const h = ler('dp.html'); const m = h.match(/function uid\(prefix\)\{[\s\S]*?\n\}/);
  t.ok(!!m && /crypto\.getRandomValues/.test(m[0]), 'usa crypto.getRandomValues');
  const uid = new Function('crypto', m[0] + '; return uid;')(require('crypto').webcrypto);
  const a = uid('dpreg'), b = uid('dpreg');
  t.ok(/^dpreg_[0-9a-z]+$/.test(a), 'formato continua prefixo_letrasnumeros: ' + a);
  t.ok(a !== b && a.length >= 6 + 8 + 20, 'longo e diferente a cada chamada');
} } ] };
