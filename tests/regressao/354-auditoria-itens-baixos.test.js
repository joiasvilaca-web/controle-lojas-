/* 02/01/2027 — R-438 (auditoria, itens baixos 65, 70, 71 e 78). */
module.exports = { casos: [
  { nome: 'Código de retirada com sorteio forte, ainda com 6 dígitos', bug: 'usava Math.random', rodar: async ({ t, ler }) => {
    for (const f of ['online-checkout.ts', 'promo-api.ts']) {
      const s = ler(f);
      t.ok(/codigoRetirada: String\(100000 \+ \(crypto\.getRandomValues\(new Uint32Array\(1\)\)\[0\] % 900000\)\)/.test(s), f + ': sorteio pelo gerador seguro');
      t.ok(!/codigoRetirada: String\(Math\.floor\(100000 \+ Math\.random/.test(s), f + ': não usa mais o sorteio fraco');
    }
    for (let i = 0; i < 200; i++) { const c = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)); if (!/^[1-9]\d{5}$/.test(c)) t.ok(false, 'código fora do formato: ' + c); }
    t.ok(true, '200 códigos sorteados, todos com 6 dígitos');
  } },
  { nome: 'Avisos só aceita a sessão enviada pelo próprio app', bug: 'aceitava mensagem de qualquer origem', rodar: async ({ t, ler }) => {
    const s = ler('avisos.html');
    t.ok(/window\.addEventListener\('message', async ev=>\{\s*if\(!mensagemConfiavel\(ev\)\) return;/.test(s), 'confere a origem antes de ler a mensagem');
  } },
  { nome: 'Aniversário só é marcado como enviado se o envio deu certo', bug: 'marcava enviado mesmo com falha', rodar: async ({ t, ler }) => {
    const s = ler('marketing.html'); const f = s.slice(s.indexOf('async function sendWhatsAppAniversario('), s.indexOf('async function sendEmailAniversario('));
    t.ok(/const okAniv = await WhatsAuto\.enviar\(/.test(f) && /if\(okAniv === false\) return;/.test(f), 'falha no envio: não marca');
    t.ok(/Envio automático indisponível[^\n]*\n\s*return;/.test(f), 'sem envio automático: não marca');
    t.ok(f.indexOf('if(okAniv === false) return;') < f.indexOf('await marcarAniversarioEnviado(clienteId);'), 'a marcação vem depois da conferência');
  } },
  { nome: 'Devolução de item do pedido: peça que não voltou ao estoque avisa na tela', bug: 'falha era silenciosa e a tela somava o saldo sozinha', rodar: async ({ t, ler }) => {
    const s = ler('painel-ordens.html'); const i = s.indexOf("console.error('erro ao devolver item do pedido'"); const l = s.slice(i, i + 420);
    t.ok(/showToast\('Atenção: a peça "' \+ \(p\.nome\|\|pid\) \+ '" NÃO voltou para o estoque/.test(l), 'avisa qual peça não voltou');
    t.ok(!/p\.estoquePorLoja\[lojaEstoque\] = \(Number\(p\.estoquePorLoja\[lojaEstoque\]\)\|\|0\) \+ q/.test(l), 'não soma mais o saldo só na tela');
  } },
] };
