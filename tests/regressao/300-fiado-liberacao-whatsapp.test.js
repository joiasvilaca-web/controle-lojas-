/* R-385 (18/12, Felipe): no pedido de fiado a vendedora escolhe QUEM libera (diretoria ou gerente da loja, telefone cadastrado);
 * só essa pessoa recebe o pedido — na tela dela e no WhatsApp (modelo fiado_liberacao com os dados completos da venda).
 * Os botões Sim/Não abrem liberar.html (link assinado), que mostra o cartão e grava a resposta. */
module.exports = { casos: [
{ nome: 'R-385 servidor: aprovador escolhido, só ele recebe e só ele responde', bug: 'pedido de liberação ia para toda a gestão', rodar: async ({ t, ler }) => {
  const g = ler('db-gateway.ts');
  t.ok(/if \(op==="fiadoAprovadores"\)/.test(g) && /from\("autorizacao_aprovadores"\)\.select\("user_id,nome,telefone"\)\.eq\("ativo", true\)/.test(g), 'lista vem da tabela de aprovadores');
  t.ok(/if \(u && gestaoDaLoja\(u, lojaId\)\) out\.push/.test(g), 'só diretoria ou gerente daquela loja');
  t.ok(/map\(\(a: any\)=>\(\{ id:a\.id, nome:a\.nome, nivel:a\.nivel \}\)\)/.test(g), 'telefone não vai para a tela');
  t.ok(/if \(!aprovador\) return json\(\{error: lista\.length \? "escolha quem vai liberar o fiado"/.test(g), 'sem escolher, não pede');
  t.ok(/waErro = await avisarAprovadorWhatsapp\(reg, aprovador, config\)/.test(g), 'dispara só para o escolhido');
  t.ok(/!a\.aprovador_id \|\| String\(a\.aprovador_id\)===String\(user\.id\)/.test(g) && /este pedido foi enviado para /.test(g), 'na tela, só o escolhido vê e responde');
  t.ok(/index:"0", parameters:\[\{ type:"text", text:token \}\]/.test(g) && /index:"1", parameters:\[\{ type:"text", text:token \}\]/.test(g), 'botões Sim e Não com o link assinado');
  t.ok(/"fiado-liberar\|" \+ Deno\.env\.get\("SUPABASE_SERVICE_ROLE_KEY"\)/.test(g), 'assinatura do link');
}},
{ nome: 'R-385 resposta pelo link: confere assinatura, só pendente e no prazo, grava quem respondeu', bug: '—', rodar: async ({ t, ler }) => {
  const c = ler('fiado-cobranca.ts'), h = ler('liberar.html');
  t.ok(/if \(op === "liberacao_ver"\)/.test(c) && /if \(op === "liberacao_responder"\)/.test(c), 'ops públicas da página');
  t.ok(/await hmacLib\(a\.id \+ "\|" \+ a\.aprovador_id\) !== m\[2\]\) return null;/.test(c), 'link só vale para o aprovador escolhido');
  t.ok(/\.eq\("id", a\.id\)\.eq\("status", "pendente"\)\.gt\("expira_em", new Date\(\)\.toISOString\(\)\)/.test(c), 'resposta atômica, só se ainda aberto');
  t.ok(/Liberou fiado pelo WhatsApp: /.test(c), 'fica no Log');
  t.ok(/const MODELOS_PERMITIDOS = \[CHAVE, "fiado_liberacao"\];/.test(c), 'modelo novo pode ser enviado à Meta');
  t.ok(/op:'liberacao_responder', t:T, sim: escolha/.test(h) && /q\.get\('r'\) === 's'/.test(h) && /Valor total da compra/.test(h), 'cartão com Sim/Não e dados da venda');
}},
{ nome: 'R-385 tela da vendedora: escolhe quem libera; manda o total da venda', bug: '—', rodar: async ({ t, ler }) => {
  const f = ler('fiado-pendura.js');
  t.ok(/op:'fiadoAprovadores', params:\{ lojaId:o\.lojaId\|\|'' \}/.test(f) && /Escolha quem vai liberar\./.test(f), 'escolha obrigatória');
  t.ok(/totalVenda:r2\(o\.totalVenda\)\|\|0, aprovadorId:aprovadorEscolhido/.test(f), 'manda aprovador e total');
  t.ok(/totalVenda: Number\(venda\.valorTotal\)\|\|0/.test(ler('vendas.html')) && /totalVenda:Number\(o\.valorTotal\)\|\|0/.test(ler('painel-ordens.html')), 'Venda e Pedido mandam o total');
}},
] };
