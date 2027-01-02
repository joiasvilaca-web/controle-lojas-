/* 02/01/2027 (Felipe, REGRAS.md R-429): Lote 6 da auditoria — senha da gerência, envio de arquivo e Caixa com carga incompleta. */
module.exports = { casos: [
  { nome: 'Senha da gerência com teto diário, upload sem arquivo perigoso, Caixa não fecha com dados incompletos', bug: '720 tentativas de senha por dia; upload aceitava qualquer arquivo; Caixa dizia "pode fechar" sem ter carregado tudo', rodar: async ({ t, ler }) => {
    const ag = ler('autorizar-gestor.ts'), up = ler('upload-foto-drive.ts'), cx = ler('caixa.html');
    t.ok(/\(dia \|\| 0\) >= 20/.test(ag) && /24 \* 3600 \* 1000/.test(ag) && /\(count \|\| 0\) >= 5/.test(ag), 'teto de 20 senhas erradas em 24 h, além das 5 em 10 min');
    t.ok(/Tipo de arquivo não permitido/.test(up) && /image\\\/svg\\\+xml/.test(up) && /base64Data\.length > 80_000_000/.test(up), 'recusa página/script/programa e arquivo gigante');
    t.ok(up.indexOf('Tipo de arquivo não permitido') > up.indexOf('chamadaAutorizada(senha, tokenCadastro)))'), 'a conferência vem depois do login e antes de enviar');
    t.igual((cx.match(/caixaCargaFalhou\.push\(/g) || []).length, 3, 'vendas, gastos e pedidos anotam a falha');
    t.ok(/const tudoOk = cargaOk && /.test(cx) && /else if\(!cargaOk\) acao = /.test(cx), 'com carga incompleta não libera o fechamento');
  } },
] };
