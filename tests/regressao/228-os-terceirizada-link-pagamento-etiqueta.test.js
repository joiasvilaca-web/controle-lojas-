/* R-313 (13/12, Felipe): O.S. TERCEIRIZADA partes 2–4 — link do terceirizado, valores/pagamento nos Gastos, etiqueta/entrega em mãos. */
module.exports = { casos: [
 { nome: 'R-313: link público só com token e sem dados sensíveis', bug: 'terceirizado vê cliente/valores da via, CPF ou Pix, ou link adivinhável', rodar: async ({ t, ler }) => {
   const api = ler('terceirizada-api.ts');
   const pub = api.slice(api.indexOf('const ac = await acessoLink'), api.indexOf('const { data: cfgRow }'));
   t.ok(/\^\[a-f0-9\]\{40\}\$/.test(api) && /acessoLink/.test(pub) && /revogado/.test(api), 'token de 40 hex e link revogável');
   t.ok(!/cpf|pix/i.test(pub.replace(/cpfCnpj/g, '')), 'a parte pública não lê CPF nem Pix');
   t.ok(!/cliente|telefoneCliente|vendedora/i.test(api.slice(api.indexOf('function cartaoVia'), api.indexOf('async function acessoLink'))), 'cartão da via sem cliente/vendedora');
   t.ok(/bloqueado_ate/.test(pub) && /ultimos4/.test(pub) && /tentativas/.test(pub), 'Ver meus dados: 4 últimos dígitos com limite de tentativas');
   t.ok(/v < 0/.test(pub) && /pode ser zero/.test(pub), 'valor pode ser zero, nunca negativo');
   t.ok(/tInfo/.test(pub) && /observacoes\.push/.test(pub) && !/observacoes = \[\]/.test(pub), 'informação do terceirizado vira observação nova (a nossa não some)');
   t.ok(/Dê baixa em todas as peças/.test(pub) && /terc_status: "despachado"/.test(pub), 'despachar dele exige tudo pronto e trava');
 } },
 { nome: 'R-313: pagamento só diretoria, lança em Gastos (Ecommerce) e zera a dívida', bug: 'pagamento sem gasto, em loja errada ou por quem não é diretoria', rodar: async ({ t, ler }) => {
   const api = ler('terceirizada-api.ts');
   const pg = api.slice(api.indexOf('op === "terceirizadoPagar"'), api.indexOf('op === "etiquetaPdf"'));
   t.ok(/!podePagar/.test(pg), 'só a diretoria paga');
   t.ok(/from\("gastos"\)\.insert/.test(pg) && /lojaId: "loja_ec"/.test(pg) && /categoria: "Terceirizado"/.test(pg) && /TERCEIRIZADO — /.test(pg), 'gasto na loja Ecommerce, categoria Terceirizado, um item por nome');
   t.ok(/pago: true, pagamento_id/.test(pg) && /terc_pagamentos/.test(pg), 'itens marcados pagos e histórico mantido');
   t.ok(/if \(total > 0\)/.test(pg), 'total zero não gera gasto');
   t.ok(/op === "itemValor"/.test(api) && /podeValores/.test(api.slice(api.indexOf('op === "itemValor"'), api.indexOf('op === "avisos"'))), 'diretoria/oficina editam valores');
 } },
 { nome: 'R-313: etiqueta (cheapest, seguro, declaração) e entrega em mãos', bug: 'etiqueta cara, sem seguro ou sem declaração de conteúdo', rodar: async ({ t, ler }) => {
   const api = ler('terceirizada-api.ts');
   t.ok(/sort\(\(a, b\) => a\.valor - b\.valor\)\[0\]/.test(api), 'serviço mais barato');
   t.ok(/pesoPecasG \/ 2\) \* ouro18/.test(api) && /ouroBalcaoDia/.test(api), 'seguro = metade do peso × ouro 18k Balcão do dia');
   t.ok(/SERVIÇO \/ REPAROS DE PEÇAS/.test(api) && /itensDeclaracaoConteudo/.test(api) && !/chaveNFe/.test(api), 'declaração de conteúdo, sem nota');
   t.ok(/lojaEcommerce\(config\)/.test(api) && /id === "loja_ec"/.test(api), 'remetente/destinatário = Ecommerce');
   const dsp = api.slice(api.indexOf('op === "loteDespachar"'), api.indexOf('op === "receber"'));
   t.ok(/entrega === "maos"/.test(dsp) && /entrega === "correios"/.test(dsp) && /Digite o peso/.test(dsp), 'despacho: etiqueta (com peso) ou em mãos');
   const ui = ler('os-terceirizada.html'), pubp = ler('terc.html');
   t.ok(/GERAR ETIQUETA/.test(ui) && /ENTREGAR EM MÃOS/.test(ui) && /Link do terceirizado/.test(ui) && /terceirizadoPagar/.test(ui), 'botões no card');
   t.ok(/GERAR CÓDIGO DE POSTAGEM/.test(pubp) && /ENTREGAR EM MÃOS/.test(pubp) && /noindex/.test(pubp) && /overflow-x:auto/.test(pubp), 'página dele: código reverso, em mãos, fotos laterais, noindex');
 } },
] };
