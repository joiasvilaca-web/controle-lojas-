/* 30/11 (Felipe, REGRAS.md R-067): Dashboard sem abas (gráficos antes de Dados incompletos, metas das 3 lojas, listas com rolagem); recado do Vilacinha em Configurações › Avisos aos usuários; uma inteligência só (Vilacinha + Ajuda). */
module.exports = { casos: [
  { nome: 'Dashboard: sem abas; gráficos entre orçamentos e dados incompletos; metas das 3 lojas; rolagem', bug: 'abas e listas longas', rodar: async ({ t, ler }) => {
    const d = ler('dashboard.html');
    t.ok(!/\["graficos"|\["analises"/.test(d) && !/data-painel="graficos"/.test(d), 'sem aba Gráficos');
    t.ok(/id="secInteligencia"><\/div>\s*<div class="section" id="secGraficos"><\/div>\s*<\/div>/.test(d) && !/id="secDados"><\/div>\s*<\/div>` : ""/.test(d), 'ordem: análises, gráficos (01/12 R-077: dados incompletos foi para a Agenda)');
    t.ok(/METAS_LOJAS = \[\["loja_mc","Vilaça MC"\],\["loja_jb","JV"\],\["loja_jn","Shopping"\]\]/.test(d) && /class="metas-grid"/.test(d), 'metas só das 3 lojas');
    t.ok((d.match(/tabela-wrap rolagem/g) || []).length >= 3 && /\.rolagem\{ max-height:360px; overflow-y:auto/.test(d), 'rolagem em produtos, ranking e dados incompletos');
  } },
  { nome: 'Recado pelo Vilacinha saiu de Avisos e foi para Configurações › Avisos aos usuários', bug: 'dois lugares para avisar', rodar: async ({ t, ler }) => {
    const a = ler('avisos.html'), i = ler('index.html');
    t.ok(!/Recado pelo Vilacinha|renderVilacinha|recadoEnviar/.test(a), 'avisos.html sem o recado');
    t.ok(/renderRecadoVilacinhaCfg\(boxRec\)/.test(i) && /op:'recadoEnviar'/.test(i) && /Mensagem pelo Vilacinha/.test(i), 'index.html tem o recado junto dos avisos');
  } },
  { nome: 'Uma inteligência só: aba IA saiu; chat do Vilacinha responde dados pela ia-chat; oficina sem faturamento', bug: 'três IAs separadas', rodar: async ({ t, ler }) => {
    const i = ler('index.html'), c = ler('copiloto.js');
    t.ok(!/src:'ia\.html'/.test(i), 'aba IA fora do PAINEL');
    t.ok(/function rotaPergunta\(t\)/.test(c) && /URL_FN\('ia-chat'\)/.test(c), 'dados vão para a ia-chat');
    t.ok(/if\(ehOficina\(\) && financeiro\) return 'bloqueio-oficina'/.test(c) && /não posso responder por aqui/.test(c), 'oficina não recebe faturamento');
  } },
] };
