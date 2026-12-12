/* R-289 (12/12, Felipe): Conferência dos Correios = card no Painel + lista da remessa + "já consta abaixo" + Gerar conferência (folha + libera). */
module.exports = { casos: [ { nome: 'R-289: card no Painel, lista com repetido avisando, Gerar conferência registra e imprime', bug: 'OK pacote a pacote, sem lista nem folha para os Correios', rodar: async ({ t, ler }) => {
  const h = ler('reforma-admin.html'), a = ler('online-api.ts');
  t.ok(/id="escCorreios"/.test(h) && /getElementById\('escCorreios'\)\.onclick = olConferencia/.test(h) && /getElementById\('escCorreios'\)\.classList\.remove\('hide'\)/.test(h), 'card no Painel (só com o On Line ligado)');
  t.ok(/já consta abaixo/.test(h) && /lista\.some\(x=>x\.id===p\.id\)/.test(h), 'leitura repetida avisa "já consta abaixo"');
  t.ok(/if\(aviso\)\{ aviso_\(/.test(h) && /return;\s*\}\s*lista\.push\(p\)/.test(h), 'pacote cancelado / não pago / já conferido não entra na lista');
  t.ok(/const cache = new Map\(\)/.test(h) && /cache\.get\(rast\)/.test(h) && /postagem_dia/.test(h), 'leitura instantânea: pacotes do dia ficam em cache local (sem esperar a rede)');
  t.ok(/frameRate/.test(h) && /setTimeout\(ciclo, 120\)/.test(h) && /if\(!lendo && v\.readyState >= 2\)/.test(h) && !/await buscar\(/.test(h), 'câmera leve (960x540), sem travar esperando o servidor e sem leitura em fila');
  t.ok(/Gerar conferência/.test(h) && /postagem_conferencia/.test(h) && /abrirImpressao\('Conferência '/.test(h) && /Recebido por \(Correios\)/.test(h), 'Gerar conferência imprime a folha com assinatura');
  t.ok(/sessionStorage/.test(h), 'lista sobrevive a fechar a janela por engano');
  const c = a.slice(a.indexOf('if (op === "postagem_conferencia")'), a.indexOf('const { data: pp } = await sb.from("site_pedidos").select("*").eq("id", txt(b.id, 60)).in("origem"'));
  t.ok(/entregueCorreios: \{ em: ag, por: quem, lote \}/.test(c) && /"CONF-"/.test(c) && /já conferido antes/.test(c), 'registra o lote por pacote e recusa repetido');
  t.ok(!/status:/.test(c) && !/enviarEmail|whatsapp|avisoPostado/i.test(c), 'conferência não muda status nem avisa a cliente');
} } ] };
