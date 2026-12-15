/* R-344 (15/12, Felipe): login Google em /conta — regras de segurança do servidor (online-conta.ts). */
module.exports = { casos: [
 { nome: 'R-344: servidor — Google verificado, uso único, sem juntar contas, CPF e prova', bug: 'conta tomada por e-mail do Google, comprovante reusado, junção automática', rodar: async ({ t, ler }) => {
   const a = ler('online-conta.ts');
   t.ok(/getUser/.test(a) && /clientes_google_trocas/.test(a) && /insert\(\{ token_hash: await sha256\(tok\)/.test(a), 'valida o token no Supabase Auth e gasta o comprovante uma vez só');
   t.ok(/signOut|logout/i.test(a), 'encerra a sessão do Supabase Auth depois da troca');
   t.ok(/email_verified|confirmed_at|email_confirmed_at/.test(a), 'só aceita e-mail verificado pelo Google');
   t.ok(/googleVincular/.test(a) && /async function opGoogleVincular[\s\S]*?conferirCodigo/.test(a), 'vincular Google a conta existente exige código no contato da conta');
   t.ok(/cpfOk/.test(a) && /googleCadastro/.test(a), 'CPF validado no cadastro');
   t.ok(/derrubarSessoes/.test(a), 'vínculo/desvínculo derruba as outras sessões');
   t.ok(/desvincularGoogle/.test(a) && /promoProvarConfirmar/.test(a), 'desvincular e prova da promoção só com código');
   t.ok(/mpgkvstzigeaimuynpxc/.test(a) && /CONTA_ENVIO_SIMULADO/.test(a), 'simulação de código só no projeto de teste, com chave');
   t.ok(!/codigo\s*=\s*["']\d{6}["']/.test(a), 'nenhum código fixo');
   t.ok(!/service_role['"]\s*:|sk_live|GOCSPX/.test(a), 'sem segredo no código');
 } },
 { nome: 'R-344: /conta — PKCE, sem innerHTML, CSP sem script inline', bug: 'XSS na conta ou fluxo Google sem PKCE', rodar: async ({ t, ler }) => {
   const j = ler('cli/conta.js'), h = ler('conta.html'), v = JSON.parse(ler('vercel.json'));
   t.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/.test(j), 'conta.js sem innerHTML/eval');
   t.ok(/code_challenge/.test(j) && /s256/i.test(j) && /grant_type=pkce/.test(j), 'PKCE com S256');
   t.ok(!/desvincularGoogle/.test(j), 'sem botão de desvincular na tela da cliente (pedido do Felipe, 15/12)');
   t.ok(!/<script>[^<]/.test(h) && /src="\/cli\/conta\.js"/.test(h), 'sem script inline na página');
   const ent = (v.headers || []).find(x => /conta/.test(x.source));
   const csp = ent && (ent.headers.find(x => /content-security-policy/i.test(x.key)) || {}).value || '';
   t.ok(/script-src 'self'/.test(csp) && !/script-src[^;]*unsafe-inline/.test(csp) && /frame-ancestors 'none'/.test(csp), 'CSP forçada sem unsafe-inline em script');
 } },
] };
