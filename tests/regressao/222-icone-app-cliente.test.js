/* R-301 (12/12, Felipe): ícone/nome próprios — cliente APP, equipe GESTÃO, cartão com o nome da vendedora. */
module.exports = { casos: [ { nome: 'R-301: manifestos e ícones por tipo de app', bug: 'três apps com o mesmo ícone e nome no celular', rodar: async ({ t, ler }) => {
  const c = JSON.parse(ler('manifest-cliente.json')), e = JSON.parse(ler('manifest.json')), h = ler('home.html'), ct = ler('cartao.html'), js = ler('cli/cartao-app.js');
  t.ok(c.icons.length >= 4 && c.icons.every(i => /^\/cli\/icones\//.test(i.src)) && /Vilaça App/.test(c.name), 'cliente: ícones próprios e nome "Vilaça App"');
  t.ok(e.icons.length >= 4 && e.icons.every(i => /^\/icones\/gestao-/.test(i.src)) && /GESTÃO/.test(e.name) && e.start_url === '/gestao', 'equipe: ícones GESTÃO, abre em /gestao');
  t.ok(/cli\/icones\/apple-touch-icon\.png/.test(h), 'iOS do cliente usa o ícone do cliente');
  t.ok(/cartao-app\.js/.test(ct) && /CartaoApp\.montar/.test(ct) && /start_url:inicio/.test(js) && /toUpperCase\(\)/.test(js), 'cartão: manifesto e ícone com o nome dela');
  t.ok(/serviceWorker\.register\('\/sw\.js'\)/.test(ler('cli/home.js')) && /serviceWorker\.register\('\/sw\.js'\)/.test(js), 'R-302: cliente e cartão registram o service worker (instalável)');
  const ix = ler('index.html'); t.ok(/logo-gestao\.webp/.test(ix) && !/VILAÇA APP/.test(ix) && /<title>VILAÇA GESTÃO<\/title>/.test(ix), 'por dentro do Gestão: logo e textos dizem GESTÃO');
} } ] };
