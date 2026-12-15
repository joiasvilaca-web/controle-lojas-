/* R-303/R-304/R-305 (12/12, Felipe): logo oficial + frase, Área do cliente com a cara nova, imagem da promoção com IA. */
module.exports = { casos: [
 { nome: 'R-303: logo oficial com a frase embaixo', bug: 'logo fora do padrão', rodar: async ({ t, ler }) => {
   const css = ler('cli/cli.css'), js = ler('cli/home.js'), ct = ler('conta.html');
   t.ok(/logo-vilaca-original\.svg/.test(css) && /\.logo em\{/.test(css), 'css usa a logo oficial e a frase');
   t.ok(/Porque entendemos de joias/.test(js) && /Porque entendemos de joias/.test(ct), 'frase na home e na conta');
 } },
 { nome: 'R-304: Área do cliente com a cara da tela nova', bug: 'conta.html com fontes e cores antigas', rodar: async ({ t, ler }) => {
   const ct = ler('conta.html'), css = ler('cli/conta.css');
   t.ok(/cli\/conta\.css/.test(ct) && !/fonts\.googleapis/.test(ct) && !/Cormorant/.test(ct), 'usa o css novo, sem fontes do Google');
   t.ok(/Marcellus/.test(css) && /#5A1633|var\(--vinho\)/.test(css) && /#0B6B4F|var\(--verde\)/.test(css), 'vinho, esmeralda e Marcellus');
   t.ok(/online-conta/.test(ler('cli/conta.js')) && /chamar\('entrar'/.test(ler('cli/conta.js')) && /chamar\('codigo'/.test(ler('cli/conta.js')), 'lógica de login e pedidos segue no lugar');
 } },
 { nome: 'R-305: imagem da promoção com IA', bug: 'sem como pôr foto da joia no card', rodar: async ({ t, ler }) => {
   const api = ler('online-api.ts'), ui = ler('cli/config-site.js');
   t.ok(/home_imagem_gerar/.test(api) && /home_imagem_usar/.test(api), 'operações existem');
   t.ok(/n >= 10/.test(api) && /home_ia_uso/.test(api), 'limite de 10 por dia');
   t.ok(/GEMINI_API_KEY/.test(api) && /responseModalities/.test(api) && /No text/.test(api), 'Gemini, imagem sem texto');
   t.ok(/site-produtos/.test(api), 'guarda no storage só ao usar');
   t.ok(/Enviar foto da joia/.test(ui) && /Criar imagem do card com IA/.test(ui) && /Usar a foto original/.test(ui), 'botões e prévia na configuração');
 } } ] };
