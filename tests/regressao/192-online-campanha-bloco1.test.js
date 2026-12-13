/* R-266 (12/12, Felipe): Vilaça On Line bloco 1 — campanha (Promoção/Live) sobre o produto, desligada por chave; sobra volta ao estoque. */
module.exports = { casos: [
{ nome: 'R-266: servidor só funciona com a chave ligada e não é público', bug: 'campanha acessível com o Vilaça On Line desligado', rodar: async ({ t, ler }) => {
  const a = ler('online-api.ts');
  t.ok(/payload\.painel === true|p\.painel === true/.test(a) && /painel: p\.painel === true/.test(a), 'chave painel nasce false e só true liga');
  t.ok(/if \(op === "config"\) return json\(\{ ok: true, \.\.\.ch \}\);\s*\n\s*if \(!ch\.painel\) return json\(\{ error: "Vilaça On Line está desligado" \}, 403\)/.test(a), 'com painel=false tudo recusa (menos config)');
  t.ok(/if \(!\(podeSite\(user\) \|\| \(opPainel && podeReforma\(user\)\)\)\) return json\(\{ error: "sem permissão para o módulo Site" \}, 403\)/.test(a) && /sessaoValida/.test(a) && !/opPainel = [^;]*(criar|ativar|encerrar|listar"|live)/.test(a), 'exige sessão e permissão do módulo Site (R-273: o card On Line só alcança config, painel_fila e ped_*)');
  t.ok(!/from\("promocoes"\)/.test(a) && !/from\("site_config"\)\s*\.(update|upsert|insert|delete)/.test(a.replace(/\/\/ ==== R-294 HOME INÍCIO[\s\S]*?\/\/ ==== R-294 HOME FIM/, '')), 'não mexe na Promoção em vigor (bloco 7 só LÊ as medidas do pacote)');
} },
{ nome: 'R-266: ativar reserva o estoque da loja e encerrar devolve a sobra', bug: 'campanha vendia peça que não existia ou prendia estoque para sempre', rodar: async ({ t, ler }) => {
  const a = ler('online-api.ts');
  const at = a.slice(a.indexOf('async function ativarCampanha('), a.indexOf('async function listar('));
  t.ok(/it\.quantidade > livre/.test(at) && /origem_tipo: "campanha"/.test(at), 'só reserva se houver estoque livre na loja, com origem campanha');
  t.ok(/if \(depois < 0\)/.test(at) && /desfazer\(\)/.test(at), 'confere depois de reservar (disputa) e desfaz');
  t.ok(/essa peça já está em outra campanha ativa/.test(at), 'mesma peça não entra em duas campanhas ativas');
  const en = a.slice(a.indexOf('async function encerrarCampanha('), a.indexOf('async function varrer('));
  t.ok(/status: "liberada"/.test(en) && /\.eq\("origem_tipo", "campanha"\)\.eq\("status", "ativa"\)/.test(en), 'encerrar libera só as reservas ativas da campanha (vendidas já estão baixadas)');
  t.ok(/async function varrer\(\)/.test(a) && /tolerancia_min/.test(a.slice(a.indexOf('async function varrer('))), 'campanha vencida encerra sozinha');
} },
{ nome: 'R-266: promoção exige tempo, preço e quantidade; Live pode ficar sem tempo', bug: 'campanha criada sem preço ou sem tempo', rodar: async ({ t, ler }) => {
  const a = ler('online-api.ts');
  t.ok(/digite o preço da campanha/.test(a) && /digite a quantidade/.test(a) && /promoção precisa de tempo ativo/.test(a), 'validações de criação');
  t.ok(/tipo === "promocao" && !\(dur && dur >= 1\)/.test(a) && /reserva_min: tipo === "live" \? 5 : 15/.test(a), 'promoção com tempo; reserva 15 min promoção / 5 min live');
} },
{ nome: 'R-266: tela só aparece com a chave e a SQL é segura', bug: 'seção Vilaça On Line visível ou tabela sem RLS', rodar: async ({ t, ler }) => {
  const h = ler('site.html'), q = ler('docs/vilaca-online-bloco1.sql');
  t.ok(/if\(ONLINE\.painel\) montarOnline\(p\)/.test(h) && /ONLINE = \{ painel:false \}/.test(h), 'seção só monta com painel ligado');
  t.ok(/Venda \(padrão\)/.test(h) && /value="promocao"/.test(h) && /value="live"/.test(h), 'botão Venda / Promoção / Live');
  t.ok(/alter table campanhas enable row level security/.test(q) && /alter table campanha_itens enable row level security/.test(q), 'RLS ligado nas tabelas novas');
  t.ok(/'\{"ligada": false, "painel": false\}'/.test(q) && /'campanha'\]\)/.test(q), 'chave nasce desligada e a reserva aceita origem campanha');
  t.ok(!/drop table|truncate|delete from/i.test(q), 'SQL sem exclusão de dados');
} },
] };
