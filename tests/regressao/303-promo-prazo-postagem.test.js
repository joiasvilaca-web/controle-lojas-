/* R-388 (21/12, Felipe): prazo de postagem da Promoção em dias úteis (padrão 2; sábado e domingo não contam), configurável e avisado à cliente. */
module.exports = { casos: [
{ nome: 'R-388 prazo de postagem configurável e mostrado à cliente', bug: 'cliente sem aviso do prazo para postar', rodar: async ({ t, ler }) => {
  const api = ler('promo-api.ts'), adm = ler('reforma-admin.html'), pr = ler('promo.html');
  t.ok(/const prazoPostagem = \(pc: any\)/.test(api) && /: 2;/.test(api.split('const prazoPostagem')[1].split('\n')[0]), 'padrão 2 dias úteis');
  t.ok(/prazoPostagemDias: prazoPostagem\(pc\), fatorCartao/.test(api), 'vai na configuração pública');
  t.ok(/prazoPostagemDias: n\.prazoPostagemDias === undefined/.test(api), 'admConfig grava');
  t.ok(/prazoPostagemDias: prazoPostagem\(await promoConfig\(\)\), numero: p\.numero/.test(api), 'status do pedido traz o prazo');
  t.ok(/id="cfPz"/.test(adm) && /prazoPostagemDias:v\('cfPz'\)/.test(adm) && /sábado e domingo não contam/.test(adm), 'campo no painel (Configurações › Promoção)');
  t.ok(/P\.prazoPostagemDias/.test(pr) && /s\.prazoPostagemDias/.test(pr) && /após a confirmação do pagamento/.test(pr), 'aviso no frete e no card do pedido');
} },
] };
