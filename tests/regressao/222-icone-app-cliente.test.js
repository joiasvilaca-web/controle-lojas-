/* R-301 (12/12, Felipe): ícone do app do cliente diferente do app da equipe. */
module.exports = { casos: [ { nome: 'R-301: manifesto do cliente usa ícones próprios; o da equipe não muda', bug: 'dois apps com o mesmo ícone no celular', rodar: async ({ t, ler }) => {
  const c = JSON.parse(ler('manifest-cliente.json')), e = JSON.parse(ler('manifest.json')), h = ler('home.html');
  t.ok(c.icons.length >= 4 && c.icons.every(i => /^\/cli\/icones\//.test(i.src)), 'ícones do cliente em cli/icones');
  t.ok(e.icons.every(i => !/cli\/icones/.test(i.src)), 'app da equipe mantém os ícones dele');
  t.ok(/cli\/icones\/apple-touch-icon\.png/.test(h), 'iOS usa o ícone do cliente');
} } ] };
