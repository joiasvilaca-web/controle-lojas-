/* R-291 (12/12, Felipe): celular com DDD + 9 — validação no checkout, Corrigir telefone e telefone do cadastro na etiqueta. */
module.exports = { casos: [ { nome: 'R-291: celular de 11 números no checkout (Promoção e Loja On Line), Corrigir telefone e etiqueta busca o telefone do cadastro', bug: 'pedido com 10 dígitos: Correios recusam "DDD do celular inválido"', rodar: async ({ t, ler }) => {
  const pa = ler('promo-api.ts'), oc = ler('online-checkout.ts'), ph = ler('promo.html'), ls = ler('loja-sacola.js'), ad = ler('reforma-admin.html');
  t.ok(/cliente\.telefone\.length !== 11 \|\| cliente\.telefone\[2\] !== "9"/.test(pa), 'Promoção: servidor exige 11 números com 9');
  t.ok(/cli\.telefone\.length !== 11 \|\| cli\.telefone\[2\] !== "9"/.test(oc), 'Loja On Line: servidor exige 11 números com 9');
  t.ok(/telD\.length !== 11 \|\| telD\.charAt\(2\) !== '9'/.test(ph) && /telD\.length !== 11 \|\| telD\.charAt\(2\) !== '9'/.test(ls), 'navegador avisa antes de reservar (Promoção e Loja)');
  const op = pa.slice(pa.indexOf('if (op === "admTelefone")'), pa.indexOf('if (op === "admRastrear")'));
  t.ok(/t\.length !== 11 \|\| t\[2\] !== "9"/.test(op) && /codigoRastreio/.test(op) && /vendas_pdv/.test(op) && /Telefone do pedido corrigido/.test(op), 'admTelefone valida, não mexe depois da etiqueta, grava na venda e no histórico');
  t.ok(/data-pmtel=/.test(ad) && /function pmModalTelefone/.test(ad) && /pmApi\('admTelefone'/.test(ad), 'botão Corrigir telefone no card da Promoção');
  const g = pa.slice(pa.indexOf('async function gerarEtiqueta'), pa.indexOf('const corpo = { idCorreios'));
  t.ok(/clientes_cadastro/.test(g) && /Corrigir telefone/.test(g) && /x\[2\] === "9"/.test(g), 'etiqueta busca o celular do cadastro e, sem achar, manda corrigir');
} } ] };
