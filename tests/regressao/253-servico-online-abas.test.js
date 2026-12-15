/* R-342 (14/12, Felipe): Serviço On Line com 4 abas — Painel · Pedidos · Cadastrar · Configurações. */
module.exports = { casos: [
{ nome: 'R-342: abas do Serviço On Line (Painel, Pedidos, Cadastrar, Configurações)', bug: 'abas espalhadas (Início, Pedidos, Estimativas, Links, Config, Site, Promoção) e sem balão de novos pedidos', rodar: async ({ t, ler }) => {
  const h = ler('reforma-admin.html');
  t.ok(/function tabsDoShell\(\)/.test(h) && /label:'Painel'/.test(h) && /label:'Pedidos'/.test(h) && /label:'Cadastrar'/.test(h) && /label:'Configurações'/.test(h), 'o shell recebe só as 4 abas');
  t.ok(/INIT && INIT\.gestao\) tabs\.push\(\{ id:'cadastrar'/.test(h), 'Cadastrar só para a gestão');
  t.ok(/data-go="metricas"/.test(h) && /data-go="est"/.test(h), 'Métricas e Estimativas dentro do Painel');
  t.ok(/pedSegs = \(\)=>\[ \['todos','Todos'/.test(h) && /\['fab','Fabricação'/.test(h) && /\['serv','Serviço'/.test(h) && /ONLINE\.painel \? \[\['produtos','Produtos'/.test(h), 'Pedidos: Todos, Promoção, Produtos (com a chave), Fabricação, Serviço');
  t.ok(/function definirBalao/.test(h) && /tab-badge|badge/.test(h) && /__BAD/.test(h), 'balão de pedidos novos');
  t.ok(/Vigentes/.test(h) && /Arquivadas/.test(h) && /admLigar/.test(h) && /Cadastrar promoção/.test(h), 'Cadastrar: lista de vigentes e arquivadas com ativar/desativar');
  t.ok(/produtos-app\.html/.test(h) && /Só Diretoria e Gerente cadastram produto no app/.test(h), 'Cadastrar produto = só app do cliente, só gestão');
  t.ok(/cfgSegs = \(\)=>/.test(h) && /'Site do cliente'/.test(h), 'Configurações unificadas (serviço, promoção, site do cliente só diretoria)');
} },
] };
