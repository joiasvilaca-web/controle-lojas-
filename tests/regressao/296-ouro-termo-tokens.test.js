/* R-381 (18/12, Felipe; auditoria cruzada, lote 2): funções que só existiam no Supabase agora estão no repositório, com trava de loja
 * (termo de ouro, compra de ouro no balcão) e sem token fixo no código (agendador de lembretes e setup do assistente pessoal). */
module.exports = { casos: [
{ nome: 'R-381 termo de ouro e compra de ouro: só nas lojas da pessoa (fora da gestão)', bug: 'qualquer logado via CPF/foto de termo de outra loja e mexia no estoque/gasto de outra loja', rodar: async ({ t, ler }) => {
  const v = ler('termo-ouro-ver.ts');
  t.ok(/function lojasDaSessao\(u: any, senha: string\)/.test(v) && /if \(!ehGestao\(user\) && x\.loja_id && !lojasDaSessao\(user, senha\)\.includes\(String\(x\.loja_id\)\)\) return json\(\{ ok: true, termo: null \}\)/.test(v), 'termo-ouro-ver esconde termo de outra loja');
  const o = ler('termo-ouro.ts');
  t.ok(/const lojaLiberada = \(l: any\) => gestao \|\| /.test(o), 'termo-ouro calcula as lojas da pessoa');
  t.ok(/if \(!lojaLiberada\(texto\(b\.lojaId, 40\)\)\) return json\(\{ error: "sem permissão: loja de outra pessoa" \}, 403\)/.test(o), 'disparar só na própria loja');
  t.ok((o.match(/sem permissão: termo de outra loja/g) || []).length === 2, 'conferir e nota só na própria loja');
  t.ok(/\.replace\(\/\\u00a0\/g, " "\)/.test(o), 'espaço especial do PDF trocado por espaço comum');
  t.ok(/if \(op === "cartao" \|\| op === "aceitar"\)/.test(o), 'link do cliente (cartão/aceite) continua funcionando sem sessão');
  const a = ler('ouro-api.ts');
  t.ok(/const lojaLiberada = \(l: string\) => gestao \|\| minhas\.includes\(String\(l\)\)/.test(a), 'ouro-api calcula as lojas da pessoa');
  t.ok(/if \(!lojaLiberada\(lojaId\)\) return json\(\{ error: "sem permissão: loja de outra pessoa" \}, 403\)/.test(a) && /via de outra loja/.test(a), 'entrada e estorno só na própria loja');
  t.ok(/payload\.origemOuro !== true\) \{ console\.error\("gasto ouro: id ocupado por outro gasto"/.test(a), 'gasto automático não sobrescreve gasto que não é de ouro');
  t.ok(/só a ADM e a diretoria podem compor e descompor/.test(a), 'compor/descompor segue só ADM e diretoria');
}},
{ nome: 'R-381 tokens fora do código: agendador de lembretes e setup do assistente pessoal', bug: 'token fixo dentro do código da função', rodar: async ({ t, ler }) => {
  const c = ler('atendimento-lembretes-scheduler.ts'), s = ler('atendimento-pessoal-setup.ts');
  t.ok(!/vjw_/.test(c) && /eq\("chave", "LEMBRETES_CRON_TOKEN"\)/.test(c) && /if \(!esperado \|\| req\.headers\.get\("x-cron-token"\) !== esperado\)/.test(c), 'agendador lê o token do banco e recusa sem token');
  t.ok(!/vjw_/.test(s) && /eq\("chave", "PESSOAL_SETUP_TOKEN"\)/.test(s) && /if \(!esperado \|\| url\.searchParams\.get\("t"\) !== esperado\)/.test(s), 'setup lê o token do banco');
  t.ok(/\^\[a-z0-9_\]\{3,40\}\$/.test(s) && !/body: rCriar/.test(s) && !/body: rConectar/.test(s) && !/JSON\.stringify\(rConectar\)/.test(s), 'instância validada e sem resposta crua da Evolution');
}},
]};
