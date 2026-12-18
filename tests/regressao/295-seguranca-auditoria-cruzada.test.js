/* R-380 (18/12, Felipe; auditoria cruzada GPT + Claude): travas de segurança no servidor.
 * RH em lote, checagem de loja que falhava aberta, caixa e estoque de outra loja, IA com dados da rede,
 * e-mail sem registro, webhooks da Meta sem assinatura, imagem de URL interna, meus-dados sem origem, .mcp.json público. */
module.exports = { casos: [
{ nome: 'R-380 gateway: deleteMany do RH, falha de consulta, caixa e estoque de outra loja', bug: 'vendedora apagava RH de outra pessoa em lote; erro na consulta liberava; fechava caixa e mexia estoque de outra loja', rodar: async ({ t, ler }) => {
  const s = ler('db-gateway.ts');
  const dm = s.slice(s.indexOf('if (op==="deleteMany")'), s.indexOf('if (op==="deleteMany")') + 1200);
  t.ok(/TABELAS_DP\.includes\(table\)&&!ehGestao\(user\)/.test(dm) && /\.in\("id",ids\)/.test(dm) && /!dpDoProprio\(ex\.payload,user\)/.test(dm), 'deleteMany confere cada registro de RH (só o da própria pessoa)');
  const rp = s.slice(s.indexOf('async function registroExistentePermitido'), s.indexOf('async function registroExistentePermitido') + 500);
  t.ok(/if \(error\) return false;/.test(rp) && !/if \(error \|\| !data\) return true/.test(rp), 'consulta com erro não libera escrita');
  t.ok(/const lojaDaChave = String\(chave\)\.split\(":"\)\[1\]/.test(s) && /sem permissão: caixa de outra loja/.test(s), 'kvSet de caixa_fech só nas lojas da pessoa');
  const mv = s.slice(s.indexOf('async function movimentoEmOutraLojaPermitido'), s.indexOf('async function movimentoEmOutraLojaPermitido') + 1800);
  t.ok(/if \(ehGestao\(user\)\) return true;/.test(mv) && /includes\(lojaId\)\) return true;/.test(mv), 'gestão e loja própria seguem livres');
  t.ok(/AJUSTE_INVENTARIO"\|\|tipo==="CRIACAO_INICIAL"\) && moduloAtivoParaUsuario\(user,"config"\)/.test(mv) && /tipo==="VENDA" && qtd<0/.test(mv), 'cadastro de produto e baixa de venda nova continuam funcionando');
  t.ok(/transferencias_controle/.test(mv) && /vendas_pdv/.test(mv) && /podeEscreverRegistro\(p, tabela, user\)/.test(mv), 'outra loja só com venda/transferência de que a pessoa participa');
  t.ok(/movimentoEmOutraLojaPermitido\(user,lojaId,tipoMovimento,qtd,referenciaId\)/.test(s), 'registrarMovimentoEstoque usa a trava');
}},
{ nome: 'R-380 IA e e-mail: resumo só da loja da pessoa; e-mail registrado e com limite', bug: 'vendedora via faturamento da rede e aniversariantes com telefone; e-mail sem registro de quem mandou', rodar: async ({ t, ler }) => {
  const g = ler('gemini-agente.ts');
  t.ok(/const daMinhaLoja = /.test(g) && /ler\("vendas_pdv"\)\)\.filter\(daMinhaLoja\)/.test(g) && /ler\("orcamentos"\)\)\.filter\(daMinhaLoja\)/.test(g), 'vendas e orçamentos filtrados pela loja');
  t.ok(/if \(gestao\) resumo\.aniversariantesHoje = /.test(g) && /totalAniversariantesHoje/.test(g), 'nome/telefone de cliente só para a gestão');
  t.ok(/modo === "monitoramento" && !\(auth\.user && \(auth\.user\.nivel === "diretoria"/.test(g), 'monitoramento só gestão');
  const e = ler('send-email-gmail.ts');
  t.ok(/acao: "email_enviado"/.test(e) && /limiteEmailsHora\(quem\)/.test(e) && /status: 429/.test(e), 'e-mail auditado e com limite por hora');
  t.ok(/destinatário inválido/.test(e), 'R-369 mantida (destinatário validado)');
}},
{ nome: 'R-380 webhooks, imagem externa, meus-dados e .mcp.json', bug: 'Meta aceitava evento sem assinatura; fetch de URL interna; meus-dados aceitava sessão de outro site; .mcp.json servido', rodar: async ({ t, ler }) => {
  const w = ler('atendimento-webhook.ts');
  t.ok(/if \(!chaves\.length\) \{[^}]*return json\(\{ error: "assinatura não configurada" \}, 401\)/.test(w), 'Meta sem segredo é recusada');
  t.ok(/function urlExternaSegura/.test(w) && /ctx\.imagem && urlExternaSegura\(String\(ctx\.imagem\)\)/.test(w) && /res\.url && !urlExternaSegura\(res\.url\)/.test(w), 'imagem só de https público, inclusive após redirecionar');
  t.ok(/mesmoToken\(tk, await tokenInterno\("WEBHOOK_TOKEN"\)\)/.test(w), 'Evolution segue exigindo o token');
  const wa = ler('atendimento-wa-webhook.ts');
  t.ok(/if \(!cfg\.app_secret\) \{ console\.error\("número oficial sem app_secret: evento recusado", pnid\); return json\(\{ error: "assinatura não configurada" \}, 401\); \}/.test(wa), 'WhatsApp oficial sem app_secret é recusado');
  t.ok(/if\(ev\.origin !== location\.origin\) return;/.test(ler('meus-dados.html')), 'meus-dados só aceita mensagem do próprio app');
  t.ok(/^\.mcp\.json$/m.test(ler('.vercelignore')), '.mcp.json fora do site');
}},
]};
