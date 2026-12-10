/* R-217 (10/12, Felipe): endereço normal x entrega x nota fiscal; via da Promoção mostra a entrega. */
module.exports = { casos: [
{ nome: 'R-217: link da Promoção tem "mesmo endereço" e entrega separada', bug: 'cliente não escolhia outro endereço de entrega', rodar: async ({ t, ler }) => {
  const f = ler('promo.html');
  t.ok(/id="mesmoEnt"/.test(f) && /Entregar neste mesmo endereço/.test(f) && /lerEnd\(\$\('mesmoEnt'\)\.checked \? 'e' : 'x'\)/.test(f), 'checkbox e endereço de entrega');
} },
{ nome: 'R-217: servidor separa endereço do cadastro e de entrega e grava na venda', bug: 'via sem endereço de entrega', rodar: async ({ t, ler }) => {
  const f = ler('promo-api.ts');
  t.ok(/novo\.entregaMesmo = igual/.test(f) && /enderecoEntrega: \{ \.\.\.env\.endereco/.test(f), 'sincroniza e grava enderecoEntrega');
} },
{ nome: 'R-217: via e cadastro mostram os endereços', bug: 'sem endereço na via / cadastro sem entrega e nota', rodar: async ({ t, ler }) => {
  const v = ler('vendas.html'), i = ler('index.html');
  t.ok(/v\.enderecoEntrega && v\.enderecoEntrega\.cep/.test(v) && /ENTREGA\$\{en\.servico/.test(v), 'via imprime ENTREGA');
  t.ok(/ccEntMesmo/.test(i) && /ccNfMesmo/.test(i) && /entregaMesmo:/.test(i) && /notaMesmo:/.test(i), 'cadastro com entrega e nota');
} },
] };
