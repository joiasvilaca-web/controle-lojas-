/* R-382 (18/12, Felipe; auditoria cruzada, itens L e M): CSP de verdade nas telas internas da equipe e regras básicas no site todo.
 * Páginas com pagamento (promo, loja, reforma, live, provador, cartão) NÃO ganham trava de script: o antifraude (ClearSale, Konduto,
 * FingerprintJS/Vindi, online-metrix, Yapay) carrega scripts em cadeia de endereços que mudam — travar derrubaria o antifraude. */
module.exports = { casos: [
{ nome: 'R-382 vercel.json: CSP travado nas telas internas, básico no site todo, pagamento livre', bug: 'CSP só em modo observação (report-only)', rodar: async ({ t, ler }) => {
  const v = JSON.parse(ler('vercel.json')), hs = v.headers || [];
  const doSrc = (src) => (hs.find(h => h.source === src) || {}).headers || [];
  const geral = doSrc('/(.*)').find(h => h.key === 'Content-Security-Policy');
  t.ok(geral && /object-src 'none'/.test(geral.value) && /base-uri 'self'/.test(geral.value) && /frame-ancestors 'self'/.test(geral.value) && !/script-src/.test(geral.value), 'site todo: object/base/frame travados, sem trava de script');
  const ro = doSrc('/(.*)').find(h => h.key === 'Content-Security-Policy-Report-Only');
  t.ok(ro && /k-analytix/.test(ro.value) && /clearsale/.test(ro.value) && /brasilapi/.test(ro.value), 'observação lista antifraude e BrasilAPI');
  // 2 regras (a Vercel recusa alternativa vazia "(|...)" e grupo dentro de grupo): "/" e "/(gestao|x\.html|...)".
  const raiz = hs.find(h => h.source === '/');
  t.ok(!!raiz && raiz.headers.some(h => h.key === 'Content-Security-Policy' && /script-src 'self'/.test(h.value)), 'regra da raiz "/" existe com trava');
  const r = hs.find(h => /^\/\(gestao\|/.test(h.source));
  t.ok(!!r, 'regra das telas internas existe');
  t.ok(!/\(\|/.test(r.source) && !/\([^)]*\(/.test(r.source.slice(1)), 'sem alternativa vazia nem grupo dentro de grupo (Vercel recusa)');
  t.ok(raiz.headers.find(h => h.key === 'Content-Security-Policy').value === r.headers.find(h => h.key === 'Content-Security-Policy').value, 'raiz e telas internas com a mesma regra');
  const reI = new RegExp('^' + r.source.replace(/\\\\/g, '\\') + '$');
  const re = { test: (p) => p === '/' || reI.test(p) };
  for (const p of ['/', '/gestao', '/vendas.html', '/painel-ordens.html', '/caixa.html', '/dp.html', '/meus-dados.html', '/index.html', '/reforma-admin.html']) t.ok(re.test(p), 'trava em ' + p);
  for (const p of ['/promo.html', '/loja.html', '/reforma.html', '/live.html', '/provador.html', '/cartao.html', '/home.html', '/promo', '/loja', '/cliente']) t.ok(!re.test(p), 'sem trava de script em ' + p);
  const c = r.headers.find(h => h.key === 'Content-Security-Policy').value;
  t.ok(/script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https:\/\/cdn\.jsdelivr\.net https:\/\/cdnjs\.cloudflare\.com;/.test(c) && /form-action 'self'/.test(c) && /object-src 'none'/.test(c), 'telas internas: scripts só do app e das 2 CDNs');
  t.ok(doSrc('/(conta|conta\\.html)').some(h => h.key === 'Content-Security-Policy' && /script-src 'self';/.test(h.value)), 'conta.html segue com a regra própria (mais rígida)');
}},
]};
