/* 16/12 (redesign Bloco 4 — ADM): telas do ADM abriam EM BRANCO (ou com botões que não respondem) até os dados chegarem.
   Cada caso trava uma correção mínima: o "Carregando…" aparece no HTML/handler antes da carga. Só estado de carregamento — nada de regra. */
module.exports = { casos: [
  { nome: 'Ordem de produção: mostra "Carregando ordens de produção…" enquanto o init não volta (não fica em branco)', bug: '#semAcesso começava vazio e #app escondido até o api("init")', rodar: async ({ t, ler }) => {
    const h = ler('producao.html');
    t.ok(/<div id="semAcesso"><div class="estado" role="status">Carregando ordens de produção…<\/div><\/div>/.test(h), 'texto de carregamento no #semAcesso');
    t.ok(h.indexOf("$('semAcesso').innerHTML = ''") > 0, 'o init bem-sucedido continua limpando o #semAcesso');
  } },
] };
