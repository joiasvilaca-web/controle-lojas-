/* 16/12 (Felipe): no app do cliente o produto com variações não mostrava a escolha — a função pública não lia `varLoja` do banco (R-324). */
module.exports = { casos: [
  { nome: 'online-public lê varLoja do produto (senão "variacoes" nunca chega à tela da cliente)', bug: 'CAMPOS da consulta sem varLoja: o botão Ver variações nunca aparecia', rodar: async ({ t, ler }) => {
    const s = ler('online-public.ts');
    const m = s.match(/const CAMPOS = \[([^\]]*)\]/); t.ok(m, 'lista de campos existe');
    t.ok(/"varLoja"/.test(m[1]), 'varLoja está entre os campos lidos');
    t.ok(/out\.variacoes = /.test(s), 'a peça devolve variacoes');
    const c = ler('online-checkout.ts').match(/const CAMPOS = \[([^\]]*)\]/); t.ok(c && /"varLoja"/.test(c[1]), 'o checkout também lê varLoja');
    t.ok(/p\.variacoes && p\.variacoes\.length && p\.disponivel/.test(ler('loja.html')), 'a tela mostra a escolha quando há variações');
  } },
] };
