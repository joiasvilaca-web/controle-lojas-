/* R-383 (18/12, Felipe): (1) estorno pela adquirente (devolução de 7 dias e cancelamento de pedido pago da Promoção/Loja On Line) sai do Caixa
 * como um cancelamento normal; (2) devoluções abertas com botão em destaque e balão; (3) links públicos vencem (termo de ouro 30 dias,
 * cartão de cashback 45 dias; links antigos do cashback até 31/01/2027); voto repetido limitado por rede; site-fundo desligado; CodeQL. */
module.exports = { casos: [
{ nome: 'R-383 estorno pela adquirente lança a saída no Caixa (como cancelamento normal)', bug: 'devolução/cancelamento online deixava a entrada do cartão/Pix no Caixa sem a saída', rodar: async ({ t, ler }) => {
  for (const f of ['promo-api.ts', 'online-checkout.ts']) {
    const s = ler(f);
    t.ok(/const saidaCaixaEstorno = \(vp: any\) =>/.test(s) && /\["__fiado", "__credito", "__cashback", "__sem_custo"\]/.test(s), f + ': soma só o que entrou no caixa');
    t.ok(/caixaSaidaCancelamento: saidaCaixaEstorno\(v\.payload\), cancelamentoDestino: \{ tipo: "estorno_gateway"/.test(s) && !/caixaSaidaCancelamento: 0, cancelamentoDestino: \{ tipo: "estorno_gateway"/.test(s), f + ': saída = valor recebido');
  }
  // a conta: o mesmo filtro aplicado a uma venda online de cartão + parte em crédito
  const num = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : 0; };
  const saidaCaixaEstorno = (vp) => Math.round((vp.pagamentos || []).filter((x) => x && !['__fiado', '__credito', '__cashback', '__sem_custo'].includes(x.formaId)).reduce((a, x) => a + num(x.valor), 0) * 100) / 100;
  t.ok(saidaCaixaEstorno({ pagamentos: [{ formaId: 'pt_ms', valor: 500.81 }, { formaId: '__credito', valor: 50 }] }) === 500.81, 'cartão sai; crédito usado não');
  t.ok(/if\(ehCanc\(r\) && saida > 0\)/.test(ler('caixa-calc.js')), 'o Caixa lança "Devolução (cancelamento)" quando há saída');
}},
{ nome: 'R-383 devoluções abertas: coluna, botão em destaque e balão', bug: 'devolução pedida pela cliente ficava escondida entre os entregues', rodar: async ({ t, ler }) => {
  const h = ler('reforma-admin.html');
  t.ok(/const PM_DEV_ABERTA = \['solicitada','postada','recebida','conferida','pendencia'\];/.test(h), 'o que conta como devolução aberta');
  t.ok(/\{ k:'devolucao', t:'↩ Devoluções',[^\n]*f:p=>pmDevAberta\(p\), tarefa:true, destaque:true \}/.test(h), 'coluna própria, primeira, como tarefa');
  t.ok(/f:p=>p\.status==='entregue' && !pmDevAberta\(p\)/.test(h), 'não repete em Entregue');
  t.ok(/x\.c\.destaque\?'btn-danger pm-dev-destaque'/.test(h) && /\.pm-dev-destaque\{/.test(h), 'botão em destaque na barra "Precisa de você"');
  t.ok(/const devBtn = nDev \? `<button type="button" class="aviso-lin tem pm-dev-destaque" data-pm-go="devolucao">/.test(h), 'no Painel só aparece quando há devolução');
  t.ok(/definirBalao\('promo', \(f\.nota\|\|0\) \+ \(f\.etiqueta\|\|0\) \+ \(f\.postar\|\|0\) \+ nDev\)/.test(h), 'balão conta as devoluções');
}},
{ nome: 'R-383 pendências de segurança: links vencem, voto limitado, site-fundo desligado, CodeQL', bug: 'links públicos sem validade; voto sem limite; ferramenta antiga no ar', rodar: async ({ t, ler }) => {
  const o = ler('termo-ouro.ts');
  t.ok(/const LINK_TERMO_DIAS = 30;/.test(o) && /\(t as any\)\.status === "cancelado" \|\| Date\.now\(\) - new Date\(\(t as any\)\.criado_em\)\.getTime\(\) > LINK_TERMO_DIAS \* 864e5/.test(o), 'termo: 30 dias e cancelado não abre');
  const c = ler('cashback-aviso.ts');
  t.ok(/const LINK_DIAS = 45;/.test(c) && /const LEGADO_ATE = "2027-01-31";/.test(c), 'cashback: validade e fim dos links antigos');
  t.ok(/exp < hoje\(\)\.replace\(\/-\/g, ""\)\) return null/.test(c) && /if \(hoje\(\) > LEGADO_ATE\) return null/.test(c), 'cashback: link vencido não abre');
  t.ok(/return id \+ "\." \+ exp \+ "\." \+ \(await hmac\(id \+ "\|" \+ exp\)\)/.test(c), 'cashback: validade assinada (não dá para trocar a data)');
  t.ok(/já venceu/.test(ler('cashback.html')), 'página avisa que o link venceu');
  const v = ler('votacao-cores.ts');
  t.ok(/const MAX_POR_REDE = 5;/.test(v) && /'limite de votos desta rede' \}, 429/.test(v) && /ip_hash: rede/.test(v), 'voto: no máximo 5 aparelhos por rede');
  t.ok(/status: 410/.test(ler('site-fundo.ts')) && /FUNDO_TOKEN/.test(ler('funcoes-desligadas/site-fundo.ts')), 'site-fundo desligado e original guardado');
  const q = ler('.github/workflows/codeql.yml');
  t.ok(/github\/codeql-action\/analyze@v3/.test(q) && /javascript-typescript/.test(q), 'CodeQL ligado');
}},
]};
