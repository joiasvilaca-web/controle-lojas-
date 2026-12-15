/* R-277 / R-278 (12/12, Felipe): depois de pagar vai para Minha conta; telefone com máscara. */
function extrai(src, nome) { const m = src.match(new RegExp('function ' + nome + '\\(t\\)\\{[^\\n]*')); return m ? m[0] : ''; }
module.exports = { casos: [
{ nome: 'R-277: pagamento confirmado leva a /conta?pedido (só logo depois de pagar) e conta destaca o pedido', bug: 'cliente ficava parada na tela do Pix depois de pagar', rodar: async ({ t, ler }) => {
  const l = ler('loja-sacola.js');
  t.ok(/Acompanhar minha compra/.test(l) && /\/conta\?pedido=/.test(l), 'botão e destino');
  t.ok(/viuPendente = !!pg/.test(l) && /if\(!pendente && viuPendente && !indo/.test(l) && /setTimeout\(function\(\)\{ location\.href = '\/conta\?pedido='/.test(l), 'vai sozinho, só após ver o pagamento pendente');
  const c = ler('conta.html') + ler('cli/conta.js');
  t.ok(/get\('pedido'\)/.test(c) && /data-n/.test(c) && /vilaca_contato_v1/.test(c), 'conta destaca o pedido e preenche o contato');
  t.ok(/localStorage\.setItem\('vilaca_contato_v1'/.test(l), 'loja guarda o contato da compra');
} },
{ nome: 'R-278: máscara do telefone (celular, fixo, com 55) na loja e no /conta', bug: 'telefone sem máscara', rodar: async ({ t, ler }) => {
  for (const f of ['loja-sacola.js', 'cli/conta.js']) {
    const src = ler(f); const fn = extrai(src, 'mascaraTel'); t.ok(fn, f + ': função mascaraTel');
    const m = new Function(fn + '; return mascaraTel;')();
    t.igual(m('32988070309'), '(32) 98807-0309', f + ': celular');
    t.igual(m('3232001234'), '(32) 3200-1234', f + ': fixo');
    t.igual(m('5532988070309'), '(32) 98807-0309', f + ': com 55');
    t.igual(m('329'), '(32) 9', f + ': parcial'); t.igual(m(''), '', f + ': vazio');
  }
  t.ok(/placeholder:'\(00\) 00000-0000'/.test(ler('loja-sacola.js')) && /id === 'cTel'/.test(ler('loja-sacola.js')), 'campo da compra com placeholder e máscara ao digitar');
  t.ok(/id === 'ctt'/.test(ler('cli/conta.js')), 'contato do /conta com máscara quando começa por número');
} }
] };
