/* 30/11 (Felipe, REGRAS.md R-059): Dashboard › pizza por tipo de item (serviço, relógio, aliança, fabricação início 8 sem aliança, início 9). */
module.exports = { casos: [
  { nome: 'Pizza por tipo de item: classifica pelo nome do item e fecha com o líquido', bug: 'não existia o total por tipo de item', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(/\/RELOGIO\/\.test\(n\)\) return "relogio"/.test(d) && /\/ALIANCA\/\.test\(n\)\) return "alianca"/.test(d), 'relógio e aliança pelo nome');
    t.ok(/n\.startsWith\("8"\)\) return "fabricacao"/.test(d) && /n\.startsWith\("9"\)\) return "itens9"/.test(d), 'fabricação = início 8 (aliança já saiu antes); itens 9');
    t.ok(/rateia\(m, 1\)/.test(d) && /rateia\(m, -1\)/.test(d) && /\$\{pzCat\}/.test(d), 'repartição do líquido e card da pizza');
    t.ok(/grA = catTot\.relogio \+ catTot\.itens9 \+ catTot\.outros, grB = catTot\.alianca \+ catTot\.servico \+ catTot\.fabricacao/.test(d) && /\$\{pzGrupos\}/.test(d), 'dois conjuntos somados');
  } },
] };
