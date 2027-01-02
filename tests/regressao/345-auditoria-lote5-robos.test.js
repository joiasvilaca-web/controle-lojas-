/* 02/01/2027 (Felipe, REGRAS.md R-428): Lote 5 da auditoria — robôs de mensagem e dois itens de tela. */
module.exports = { casos: [
  { nome: 'Robôs: MARKETING OFF na API oficial, trava de repetido, cobrança não desliga por falha, lembrete único', bug: 'campanha oficial ignorava MARKETING OFF; campanha em dobro; cobrança de fiado encerrada por queda passageira; lembrete repetido', rodar: async ({ t, ler }) => {
    const dc = ler('disparo-cloud.ts'), md = ler('marketing-disparo.ts'), fc = ler('fiado-cobranca.ts'), pl = ler('presente-lembrete.ts');
    t.ok(/if \(item\.tipo !== "via" && idTagOff\)/.test(dc) && /erro: "Cliente com a tag MARKETING OFF"/.test(dc), 'envio oficial cancela quem tem MARKETING OFF');
    t.ok(dc.indexOf('Cliente com a tag MARKETING OFF') < dc.indexOf('const r: any = await enviaCloud(item, numero, orcOn);'), 'a conferência vem antes do envio');
    t.igual((md.match(/\["enviado", "pendente", "enviando", "cloud_fila", "cloud_envio"\]/g) || []).length, 2, 'trava de já recebeu enxerga a fila oficial (campanha e aniversário)');
    t.ok(/if \(error\) throw error;   \/\/ R-428: falha de leitura/.test(fc) && /catch \(e\) \{ console\.error\("fiado-cobranca leitura", pd\.id, e\); adiadas\+\+; continue; \}/.test(fc), 'falha de leitura adia, não cancela a cobrança');
    t.ok(/\.like\("registro_id", `\$\{f\.cid\}:%:\$\{f\.data\}`\)/.test(pl), 'um lembrete por cliente e data');
  } },
  { nome: 'Fiado/crédito sem duplo clique e relatório de horas completo', bug: 'dois cliques lançavam recebimento/recarga em dobro; período longo cortava em 1.000 batidas', rodar: async ({ t, ler }) => {
    const ix = ler('index.html'), h = ler('horas-api.ts');
    t.ok(/getElementById\('crAdicionar'\)\.addEventListener\('click', travarCliqueDuplo\(/.test(ix) && /getElementById\('rfConfirmar'\)\.addEventListener\('click', travarCliqueDuplo\(/.test(ix) && /function travarCliqueDuplo\(fn\)/.test(ix), 'os dois botões travam enquanto gravam');
    t.ok(/\.range\(from, from \+ 999\)/.test(h) && !/from\("horas_batidas"\)\.select\("\*"\)[^;]*\.limit\(5000\)/.test(h), 'batidas lidas em páginas');
  } },
] };
