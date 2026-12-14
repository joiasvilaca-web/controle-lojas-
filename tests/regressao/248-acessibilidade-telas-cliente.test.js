module.exports = { casos: [
 { nome: 'R-337: telas do cliente — link da conta tem nome e "Área da equipe" tem contraste', bug: 'axe: link sem nome (/cliente, /links) e contraste 4,02 (/loja, /live).', rodar: async ({ t }) => {
   const fs = require('fs'), path = require('path'); const ler = f => fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8');
   t.ok(/class:'tap ac3', 'aria-label':'Área do cliente'/.test(ler('cli/home.js')), 'link Área do cliente tem aria-label');
   for (const f of ['loja.html', 'live.html', 'conta.html']) t.ok(/href="\/gestao" style="color:#6b5560;/.test(ler(f)) && !/#8a7480;text-decoration:none">Área da equipe/.test(ler(f)), f + ': "Área da equipe" com cor de contraste suficiente');
 } },
] };
