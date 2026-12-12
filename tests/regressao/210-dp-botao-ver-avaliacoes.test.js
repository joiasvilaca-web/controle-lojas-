/* R-285 (12/12, Felipe): botão "Ver todas as avaliações" na tela Funcionários do DP. */
module.exports = { casos: [
{ nome: 'R-285: Funcionários tem botão que abre a aba Avaliações, só diretoria/gerência', bug: 'avaliações dos clientes escondidas atrás do cartão do Início do DP', rodar: async ({ t, ler }) => {
  const h = ler('dp.html');
  t.ok(/Ver todas as avaliações/.test(h) && /id="btnVerAvaliacoes"/.test(h), 'botão na tela Funcionários');
  t.ok(/currentTab = 'avaliacoes'; renderTabs\(\); renderView\(\)/.test(h), 'abre a aba Avaliações dos clientes');
  t.ok(/function podeVerAvaliacoesDP\(\)\{ return !!\(currentUser && !soProprioDP\(\) && \(currentUser\.nivel==='diretoria' \|\| currentUser\.nivel==='gerente'\)\)/.test(h), 'mesma regra da aba (diretoria/gerente)');
} } ] };
