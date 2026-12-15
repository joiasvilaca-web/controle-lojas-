/* 15/12 (redesign Fase 3): Venda, Orçamento e Pedido abriam EM BRANCO dentro do app até todos os dados chegarem.
   Causa: ao receber o login do shell ({type:'auth'}), a tela só mostrava #view-app DEPOIS do await loadAll().
   Correção: mostrar #view-app antes de carregar — aparece o "Carregando…" que já existe no HTML. */
const trechoAuth = (h, depoisDe) => { const i = h.indexOf("ev.data.type === 'auth'", depoisDe || 0); return i < 0 ? '' : h.slice(i, i + 1600); };
module.exports = { casos: [
  { nome: 'Orçamento: ao entrar pelo app, mostra "Carregando orçamentos…" (não fica em branco)', bug: '#view-app só aparecia depois do loadAll()', rodar: async ({ t, ler }) => {
    const h = ler('orcamentos.html'), a = trechoAuth(h);
    t.ok(a, 'tratamento do auth encontrado');
    const mostra = a.indexOf("getElementById('view-app').style.display = 'block'"), carrega = a.indexOf('await loadAll()');
    t.ok(mostra > 0 && carrega > 0 && mostra < carrega, 'view-app aparece antes de await loadAll()');
    t.ok(/<main id="mainContent"><div class="estado" role="status">Carregando orçamentos…<\/div><\/main>/.test(h), 'texto de carregamento continua no HTML');
  } },
  { nome: 'Venda: ao entrar pelo app, mostra "Carregando vendas…" (não fica em branco)', bug: '#view-app só aparecia no enterApp(), depois do loadAll()', rodar: async ({ t, ler }) => {
    const h = ler('vendas.html'), a = trechoAuth(h);
    t.ok(a, 'tratamento do auth encontrado');
    const mostra = a.indexOf("getElementById('view-app').style.display = 'block'"), carrega = a.indexOf('await loadAll()');
    t.ok(mostra > 0 && carrega > 0 && mostra < carrega, 'view-app aparece antes de await loadAll()');
    t.ok(/<main id="mainContent"><p class="carregando-tela">Carregando vendas…<\/p><\/main>/.test(h), 'texto de carregamento continua no HTML');
  } },
  { nome: 'Pedido: ao entrar pelo app, mostra "Carregando pedidos…" (não fica em branco)', bug: 'não havia texto de carregamento e #view-app só aparecia no enterApp(), depois do loadAll()', rodar: async ({ t, ler }) => {
    const h = ler('painel-ordens.html'), a = trechoAuth(h);
    t.ok(a, 'tratamento do auth encontrado');
    const mostra = a.indexOf("getElementById('view-app').style.display = 'block'"), carrega = a.indexOf('await loadAll()');
    t.ok(mostra > 0 && carrega > 0 && mostra < carrega, 'view-app aparece antes de await loadAll()');
    t.ok(/<main id="mainContent"><div class="estado" role="status">Carregando pedidos…<\/div><\/main>/.test(h), 'texto de carregamento no HTML');
  } },
] };
