module.exports = { casos: [
 { nome: 'R-329: Adicionar produto do PDV ao app por On Line › Produtos (valor, apelido, qtd do Ecommerce, variações)', bug: 'só dava para marcar no cadastro do produto', rodar: async ({ t, ler }) => {
   const ad = ler('site-admin.ts'), h = ler('site.html');
   t.ok(/op === "appBuscar" \|\| op === "appAdicionar"/.test(ad) && /diretoria" \|\| user\.nivel === "gerente"/.test(ad), 'ops só para diretoria/gerência');
   t.ok(/AJUSTE_INVENTARIO/.test(ad) && /p_loja_id: "loja_ec"/.test(ad), 'quantidade ajusta o Ecommerce pelo histórico de estoque');
   t.ok(/A soma das variações precisa ser igual/.test(ad) && /varLoja\.loja_ec = vars/.test(ad), 'variações do Ecommerce validadas e gravadas');
   t.ok(!/codigoNcm|cfop|ncm/i.test(ad.slice(ad.indexOf('op === "appAdicionar"'), ad.indexOf('op === "appLista"'))), 'não mexe nos campos fiscais');
   t.ok(/data-aadd=/.test(h) && /data-asalvaradd=/.test(h) && /data-avadd=/.test(h) && /id="aaNome"/.test(h), 'botão, formulário, apelido e variações na tela');
 t.ok(/p\.appDisp&&p\.appDisp\.nome,p\.codigoInterno/.test(ler('index.html')) && /p\.appDisp&&p\.appDisp\.nome,p\.codigo,/.test(ler('vendas.html')), 'apelido acha no cadastro e no PDV');
 t.ok(/noAr:!!\(d\.appDisp&&d\.appDisp\.noAr\)/.test(ler('index.html')), 'salvar no cadastro não religa produto tirado do ar');
 } },
] };
