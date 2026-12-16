/* 16/12 (Felipe, pós Bloco 4): quando a carga FALHA, a tela mostra erro com "Tentar de novo", nunca "vazio" (Gastos, Conciliação, Código, Ficha, Marketing, Transferências). */
module.exports = { casos: [
  { nome: 'Gastos: falha de carga mostra erro com botão', bug: 'falha parecia lista vazia', rodar: async ({ t, ler }) => {
    const h = ler('gastos.html'); t.ok(h.includes('Não foi possível carregar os gastos.'), 'texto de erro'); t.ok(h.includes('location.reload()'), 'tentar de novo');
  } },
  { nome: 'Conciliação: falha de carga mostra erro', bug: 'falha parecia tela sem dados', rodar: async ({ t, ler }) => {
    const h = ler('conciliacao.html'); t.ok(h.includes('__falhaCarga'), 'marca a falha'); t.ok(h.includes('Tentar de novo'), 'botão');
  } },
  { nome: 'Código: falha ao ler autorizações não diz "Nenhuma solicitação"', bug: 'erro de rede virava lista vazia', rodar: async ({ t, ler }) => {
    const h = ler('painel-ordens.html'); t.ok(h.includes('__storageFalhou'), 'marca a falha'); t.ok(h.includes('solTentar'), 'botão de nova tentativa');
  } },
  { nome: 'Ficha da loja: erro de servidor ≠ sem acesso', bug: 'qualquer falha mostrava cadeado', rodar: async ({ t, ler }) => {
    const h = ler('ficha-loja.html'); t.ok(h.includes('__http'), 'guarda HTTP'); t.ok(h.includes('Não foi possível abrir a ficha da loja'), 'texto de erro');
  } },
  { nome: 'Marketing: falha na configuração mostra erro na Mala direta', bug: 'config vazia parecia sem clientes', rodar: async ({ t, ler }) => {
    const h = ler('marketing.html'); t.ok(h.includes('__falhaCarga'), 'marca a falha'); t.ok(h.includes('Tentar de novo'), 'botão');
  } },
  { nome: 'Transferências: carga com erro não mostra "Nada pendente aqui"', bug: 'listas vazias escondiam falha de carga', rodar: async ({ t, ler }) => {
    const h = ler('transferencias-reposicoes.html'); t.ok(h.includes('ERRO_CARGA_HTML'), 'constante'); t.ok(h.includes("state.erroCarga ? ERRO_CARGA_HTML : '<div class=\"empty-state\">Nada pendente aqui."), 'colunas');
  } },
] };
