/* R-256 (11/12, Felipe): sem cobrança dupla; conferência periódica na adquirente; trava antes de postar. */
module.exports = { casos: [
{ nome: 'R-256: nova cobrança cancela a anterior e guarda a tentativa', bug: 'cartão em análise + Pix novo = duas cobranças vivas', rodar: async ({ t, ler }) => {
  const a = ler('promo-api.ts');
  t.ok(/if \(g\.aprovado\) \{ await confirmarPago\(p\.id, "pagamento achado ao tentar de novo"\)/.test(a) && /tentativas = \[\.\.\.tentativas, \{ em:/.test(a), 'consulta e cancela a anterior antes de cobrar');
  t.ok(/\.contains\("pagamento", \{ tentativas: \[\{ yapayToken: tt \}\] \}\)/.test(a) && /async function tratarCobrancaExtra/.test(a) && /ESTORNADA automaticamente/.test(a), 'aviso de tentativa antiga aprovada → estorno automático');
} },
{ nome: 'R-256: conferência periódica e trava ao postar', bug: 'dava como pago e postava sem reconferir a adquirente', rodar: async ({ t, ler }) => {
  const a = ler('promo-api.ts');
  t.ok(/async function conferirAdquirente\(\)/.test(a) && /adquirente = await conferirAdquirente\(\)/.test(a) && /alertaAdquirente: alerta/.test(a), 'conferência periódica com alerta');
  t.ok(/async function pagamentoConfirmadoAoVivo/.test(a) && (a.match(/await pagamentoConfirmadoAoVivo\(p\)/g) || []).length >= 2, 'etiqueta e postagem conferem ao vivo');
  t.ok(/YAPAY_NEGADA = \[7, 88, 89\]/.test(a) && /YAPAY_APROVADA = 6/.test(a) && /analise \? 2 \* 3600e3 : 0/.test(a), 'status da Yapay corretos e folga da análise');
  t.ok(/registrarRecusaCartao/.test(a) && !/\[7, 89\]\.includes\(sid\)/.test(a), 'recusa de cartão nunca cancela o pedido');
} },
{ nome: 'R-256: site e painel', bug: 'tela do pedido gerava Pix sobre cartão em análise; painel não mostrava alerta', rodar: async ({ t, ler }) => {
  const h = ler('promo.html'), r = ler('reforma-admin.html'), a = ler('promo-api.ts');
  t.ok(/emAnalise: p\.status === "aguardando_pagamento"/.test(a) && /Pagar com Pix em vez disso/.test(h) && /if \(st\.analise\) \{/.test(h), 'análise tratada no site');
  t.ok(/if \(st\.metodo === 'pix' && !\$\('btCopiar'\)\) pagar\(\);/.test(h) && /Confira a internet e tente de novo/.test(h) && /'Falta ' \+ falta/.test(h), 'sem atropelo do Pix, sem botão travado, campos vazios avisam');
  t.ok(/telD\.startsWith\("55"\)/.test(a), 'telefone sem +55');
  t.ok(/pg\.alertaAdquirente/.test(r) && /NÃO POSTAR/.test(r), 'painel mostra o alerta');
} },
] };
