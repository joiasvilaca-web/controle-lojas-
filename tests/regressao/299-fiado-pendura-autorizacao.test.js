/* R-384 (18/12, Felipe): fiado/pendura com autorização da gerência ou diretoria pedida à distância.
 * Venda (todo fiado) e Pedido (pendurar o saldo na entrega) só gravam com autorização aprovada — conferida no servidor.
 * Pedido sem resposta vence em 15 min (pede de novo). Fiado = preço à vista. Cobrança diária no WhatsApp pelo modelo oficial. */
const vm = require('vm');
module.exports = { casos: [
{ nome: 'R-384 servidor: fiado que aumenta só grava com autorização aprovada, da mesma via, não usada', bug: 'fiado/pendura sem autorização da gestão', rodar: async ({ t, ler }) => {
  const g = ler('db-gateway.ts');
  t.ok(/const AUT_FIADO_MIN = 15;/.test(g), 'pedido vence em 15 min');
  t.ok(/if \(table==="ordens_servico"\) return r2\(p\.fiadoPenduradoValor\);/.test(g) && /x\.formaId==="__fiado"\)/.test(g), 'conta o fiado da Venda e o pendurado do Pedido');
  t.ok(/const autF = await conferirAutFiado\(table, row, antesRow \? antesRow\.payload : null, user\);\s*if \(autF\.erro\) return json\(\{error:autF\.erro,fiadoAutorizacao:true\},403\);\s*const\{error\}=await admin\.from\(table\)\.upsert\(row\);/.test(g), 'confere ANTES de gravar');
  t.ok(/if \(a\.usada_em\) return/.test(g) && /String\(a\.registro_id\|\|""\)!==String\(row\.id\)/.test(g) && /a\.status!=="aprovada"/.test(g), 'aprovada, mesma via, uma vez só');
  t.ok(/r2\(a\.detalhe && a\.detalhe\.valor\) \+ 0\.01 < aumento/.test(g), 'valor autorizado cobre o aumento');
  t.ok(/\.eq\("id",id\)\.eq\("status","pendente"\)\.gt\("expira_em"/.test(g), 'resposta só em pedido pendente e não vencido');
  t.ok(/if \(!ehGestao\(user\)\) return json\(\{error:"só a gerência ou a diretoria libera fiado"\},403\);/.test(g), 'só gestão responde');
  t.ok(/if\(ultimo && ultimo\.fiadoAutorizacao\)\{ liberar\(b\); return ultimo; \}/.test(ler('salvar-seguro.js')), 'recusa do fiado não fica na fila de reenvio');
}},
{ nome: 'R-384 telas: Venda e Pedido pedem autorização; gestão responde Sim/Não; fiado à vista', bug: '—', rodar: async ({ t, ler }) => {
  const v = ler('vendas.html'), p = ler('painel-ordens.html'), i = ler('index.html');
  t.ok(/CondPag\.fiadoPrazo = false;/.test(v), 'fiado no preço à vista');
  t.ok(/if\(totalFiado > 0\.009\)\{   \/\/ R-384/.test(v) && /venda\.fiadoAutorizacaoId = _a\.id;/.test(v), 'venda nova pede autorização');
  t.ok(v.indexOf('if(_fiNovo - _fiAnt > 0.009)') > 0 && v.indexOf('if(_fiNovo - _fiAnt > 0.009)') < v.indexOf('// ===== 1) Desfaz o que a venda original lançou'), 'edição pede antes de desfazer');
  t.ok(/if\(pend > 0\.009 && penduraCobre\(o, pend\)\) return false;/.test(p) && /return !\(await pendurarSaldoOrdem\(o, pend\)\);/.test(p), 'Pedido: pendurar saldo na entrega');
  t.ok(/o\.fiadoPenduradoValor = Math\.round\(\(pv \+ valor\)\*100\)\/100;/.test(p), 'Pedido grava o valor pendurado');
  t.ok(/FiadoPendura\.vigiar\(\{ gateway: gatewayCall, gestao:/.test(i) && /<script src="fiado-pendura\.js"><\/script>/.test(i), 'app mostra os pedidos e os atrasos');
  for (const f of ['vendas.html', 'painel-ordens.html']) t.ok(/<script src="fiado-pendura\.js"><\/script>/.test(ler(f)), f + ' carrega a tela');
}},
{ nome: 'R-384 parcelas: divide em meses, centavos na última, soma fecha', bug: '—', rodar: async ({ t, ler }) => {
  const ctx = { window: {}, document: {}, setTimeout, clearTimeout, Promise };
  vm.createContext(ctx); vm.runInContext(ler('fiado-pendura.js'), ctx);
  const pl = ctx.window.FiadoPendura.plano(100, 3, '2027-01-31');
  t.ok(pl.length === 3 && pl[0].valor === 33.33 && pl[2].valor === 33.34, 'valores ' + JSON.stringify(pl.map(x => x.valor)));
  t.ok(pl[1].vence === '2027-02-28' && pl[2].vence === '2027-03-31', 'meses sem pular (31/01 → 28/02 → 31/03)');
  t.ok(Math.round(pl.reduce((a, x) => a + x.valor, 0) * 100) === 10000, 'soma fecha');
}},
{ nome: 'R-384 cobrança: no dia e, depois de 2 dias de atraso, todo dia; só com modelo aprovado', bug: '—', rodar: async ({ t, ler }) => {
  const c = ler('fiado-cobranca.ts');
  t.ok(/if \(s\.atrasoDesde && difDias\(s\.atrasoDesde, dia\) >= 2\)/.test(c) && /else if \(s\.venceHoje\)/.test(c), 'regra do dia e do atraso');
  t.ok(/if \(!ml \|\| ml\.status !== "APPROVED"\)/.test(c), 'sem modelo aprovado não envia');
  t.ok(/\.eq\("tipo", TIPO\)\.eq\("registro_id", reg\)/.test(c) && /const reg = `\$\{x\.pd\.id\}:\$\{dia\}`;/.test(c), 'uma por pendura por dia');
  t.ok(/x-cron-token/.test(c) && /MARKETING_CRON_TOKEN/.test(c), 'só o cron chama');
  t.ok(/\(12\) Cobrança de fiado\/pendura/.test(ler('AGENTS.md')), 'exceção registrada no AGENTS.md');
  t.ok(/m\.status !== "NAO_ENVIADO"/.test(ler('modelos-api.ts')) && /NAO_ENVIADO:\[/.test(ler('modelos-whatsapp.html')), 'modelo novo pode ser enviado à Meta pela tela');
}},
{ nome: 'R-384 cartão do cliente: link assinado com validade; total, parcelas pagas e que faltam', bug: '—', rodar: async ({ t, ler }) => {
  const c = ler('fiado-cobranca.ts'), h = ler('fiado.html');
  t.ok(/if \(op === "cartao"\) return json\(await cartao\(String\(body\.t \|\| ""\)\)\);/.test(c) && /exp < hoje\(\)\.replace\(\/-\/g, ""\)\) return null;/.test(c), 'link assinado e que vence');
  t.ok(/const situacao = pago >= v - 0\.009 \? "paga"/.test(c), 'parcela paga marcada pelo que foi recebido');
  t.ok(/ml\.botao_dinamico \? await tokenDe\(x\.pd\.id\)/.test(c), 'mensagem leva o link no botão');
  t.ok(/Valor total da compra/.test(h) && /Suas <em>parcelas<\/em>/.test(h) && /paga:'Paga'/.test(h), 'cartão mostra total e parcelas');
}},
] };
