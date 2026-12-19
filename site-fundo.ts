// site-fundo — DESLIGADO em 18/12/2026 (R-383): ferramenta temporária sem uso no app (fundo branco nas fotos da Tray).
// O código original está em funcoes-desligadas/site-fundo.ts; para religar, publique aquele arquivo como esta função.
Deno.serve(() => new Response(JSON.stringify({ error: "função desativada" }), { status: 410, headers: { "Content-Type": "application/json" } }));
