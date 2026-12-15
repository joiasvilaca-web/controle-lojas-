/* R-272 (12/12, Felipe): Vilaça On Line bloco 7 — agenda da fábrica "E-commerce" + etiqueta / postado / recebido. */
module.exports = { casos: [
{ nome: 'R-272: banco — 1 por dia, divide o grupo da agenda, sem corrida e sem via duplicada', bug: 'dois pagamentos no mesmo dia da fábrica ou via criada duas vezes', rodar: async ({ t, ler }) => {
  const sql = ler('docs/vilaca-online-bloco7.sql');
  t.ok(/pg_advisory_xact_lock\(hashtext\('online_via_fabrica'\)\)/.test(sql), 'trava: duas compras ao mesmo tempo não pegam o mesmo dia');
  t.ok(/where payload->>'onlinePedidoId' = v_ped/.test(sql) && /'ja', true/.test(sql), 'idempotente: pedido que já tem via devolve a mesma');
  t.ok(/v_proprio \+ 1 <= p_max and v_grupo \+ 1 <= p_max_grupo/.test(sql) && /in \('aguardando','enviado_fabrica','em_producao','pendencia'\)/.test(sql), '1 E-commerce por dia E vaga no grupo, contando só vias que ocupam vaga');
  t.ok(/revoke all on function public\.online_criar_via_fabrica/.test(sql) && /revoke all on function public\.online_garantir_tipo_ecommerce/.test(sql), 'funções fechadas para anon/authenticated');
  t.ok(/not exists \(select 1 from jsonb_array_elements[^;]*'st_ecommerce'/.test(sql) && /'prazoMinimoDias',10,'maxPorDia',1/.test(sql) && /'soOnline',true/.test(sql), 'tipo E-COMMERCE criado sem sobrescrever a configuração: 10 dias, 1 por dia');
  t.ok(/'promo-notas', 'promo-notas', false/.test(sql) && !/<TOKEN>[^\n]*[0-9a-f]{32}/.test(sql), 'balde de notas privado e nenhum segredo no arquivo');
} },
{ nome: 'R-272: checkout — pago com peça de produção entra na agenda; domingo/feriado pulam; tenta de novo', bug: 'peça de produção paga ficava sem data na fábrica', rodar: async ({ t, ler }) => {
  const c = ler('online-checkout.ts');
  t.ok(/if \(fabrica\.length\) \{ try \{ await agendarFabrica\(p\.id\)/.test(c), 'confirmarPago agenda a fábrica');
  t.ok(/async function agendarFabrica/.test(c) && /rpc\("online_criar_via_fabrica"/.test(c) && /rpc\("online_garantir_tipo_ecommerce"/.test(c), 'cria o tipo e a via pelo banco');
  t.ok(/getUTCDay\(\) === 0 \|\| feriadosDoAno\(/.test(c) && /"01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"/.test(c), 'sem domingo nem feriado (mesma lista da agenda)');
  t.ok(/Math\.max\(num\(tipoAtual\.prazoMinimoDias\) \|\| 10, \.\.\.fabrica\.map/.test(c), 'prazo = o maior entre o tipo e o da peça (mínimo 10 dias)');
  t.ok(/serviceTypeId: "st_ecommerce"/.test(c) && /vagas: 1/.test(c) && /vendedora: "VILAÇA ON LINE"/.test(c) && /onlinePedidoId: p\.id/.test(c) && /pgConfirmado:/.test(c), 'via nasce com tipo, 1 vaga por pedido e pagamento confirmado');
  t.ok(/async function tentarFabrica/.test(c) && /aguardaFabrica", "true"/.test(c) && /await tentarFabrica\(\)\.catch/.test(c), 'se não achou data, tenta de novo sozinho');
  t.ok(/op === "cron" \|\| op === "confAoVivo"/.test(c) && /x-cron-token/.test(c) && c.indexOf('op === "cron" || op === "confAoVivo"') < c.indexOf('onlineLigado()))'), 'cron e conferência ao vivo só com o token interno');
  const trecho = c.slice(c.indexOf('// ---------- R-272: peça de PRODUÇÃO'), c.indexOf('// ---------- prazo vencido'));
  t.ok(trecho.length > 3000 && !/whatsapp|gmail|send-email|disparo/i.test(trecho), 'agendar a fábrica nunca manda mensagem');
} },
{ nome: 'R-272: envio — etiqueta só com NF-e, pagamento ao vivo e peça pronta; nada de mensagem', bug: 'etiqueta sem nota, antes da peça ficar pronta ou sem conferir a adquirente', rodar: async ({ t, ler }) => {
  const a = ler('online-api.ts');
  const ped = a.slice(a.indexOf('// R-272 (bloco 7)'), a.indexOf('// ==== R-294 HOME INÍCIO'));
  t.ok(ped.length > 6000, 'bloco de envio existe');
  const et = ped.slice(ped.indexOf('async function gerarEtiquetaPed'), ped.indexOf('async function opPed'));
  t.ok(/if \(!pg\.chaveNFe\) return \{ error: "Sem a nota fiscal anexada/.test(et) && et.indexOf('pg.chaveNFe') < et.indexOf('confAoVivo') && et.indexOf('confAoVivo') < et.indexOf('prepostagens'), 'ordem das travas: nota, adquirente ao vivo, só então Correios');
  t.ok(/\["oficina_pronto", "pronto", "entregue"\]\.includes\(via\.status\)/.test(et) && /pg\.aguardaFabrica/.test(et), 'peça de produção só sai com a via pronta');
  t.ok(/chaveNFe: String\(pg\.chaveNFe\)/.test(et), 'a NF-e vai na pré-postagem');
  t.ok(/if \(op === "ped_retirada"\)/.test(ped) && /so\(b\.codigo\) !== so\(env\.codigoRetirada\)/.test(ped), 'retirada só com o código da cliente');
  t.ok(/marcarViaEntregue\(p, "SISTEMA", "Correios"\)/.test(ped) && /marcarViaEntregue\(p, quem, "retirada na loja"\)/.test(ped), 'recebido/retirado põe a via em ENTREGUE');
  t.ok(!/whatsapp|gmail|send-email|disparo|evolution/i.test(ped.replace(/chamarCheckout/g, '').replace(/const b64Utf8[\s\S]*?(?=async function atualizarRastreioPed)/, '').replace(/\/\/ R-281[^\n]*\n/g, '').replace(/await avisoPostado\(p\)/g, '')), 'nenhuma mensagem para a cliente no envio (R-281: só o e-mail único de postado, que vem do rastreio dos Correios)');
  t.ok(/if \(op === "cronRastrear"\)/.test(a) && /x-cron-token/.test(a) && a.indexOf('op === "cronRastrear"') < a.indexOf('sessaoValida(u, senha)'), 'rastreio automático só com o token interno');
  t.ok(/if \(opPainel\) return await opPed\(/.test(a) && a.indexOf('if (!ch.painel) return json') < a.indexOf('if (opPainel) return await opPed('), 'painel de pedidos atrás da chave painel');
  t.ok(/"online\/" \+ p\.numero/.test(a) && /from\("promo-notas"\)/.test(a), 'nota no balde privado, pasta online/');
  const pr = ler('promo-api.ts'); t.ok(!/online_cron_token|online_criar_via_fabrica/.test(pr), 'promo-api (produção) não foi tocada');
} },
{ nome: 'R-272: via On Line fora dos disparos automáticos; conta da cliente só com datas; telas', bug: 'cliente receber pós-venda sem o Felipe mandar, ou ver nome de funcionário', rodar: async ({ t, ler }) => {
  const ac = ler('acompanhamento-auto.ts');
  t.ok(/o\.rascunho \|\| o\.status === "cancelado" \|\| o\.onlinePedidoId\) continue/.test(ac) && /o\.status !== "pronto" \|\| o\.onlinePedidoId\) continue/.test(ac), 'aviso de pronto, pós-venda e abandono ignoram a via On Line');
  const ct = ler('online-conta.ts'); const linha = ct.slice(ct.indexOf('// R-272: linha do tempo'), ct.indexOf('const pedidos = (peds'));
  t.ok(/rot: "Pagamento confirmado"/.test(linha) && /Peça sendo feita/.test(linha) && !/por\b|criadoPor|vendedora|historico/.test(linha), 'linha do tempo só com passos e datas');
  const cv = ler('cli/conta.js'); t.ok(/p\.linhaTempo/.test(cv), 'conta mostra a linha do tempo');
  const po = ler('painel-ordens.html'); t.ok(/!s\.soOnline \|\| selected===s\.id/.test(po) && /ON LINE #/.test(po), 'tipo E-COMMERCE some do pedido manual; via mostra selo ON LINE');
  const st = ler('reforma-admin.html'); t.ok(/id="tab-lojaol"/.test(st) && /ONLINE\.painel \? \[\['produtos','Produtos'/.test(st) && /olApi\('ped_etiqueta'/.test(st) && /olApi\('ped_retirada'/.test(st) && !/pedon/.test(ler('site.html')), 'aba Loja On Line só com a chave painel (R-273: saiu do SITE e veio para o card On Line)');
  t.ok(/Todo o resto só sai com AÇÃO HUMANA/.test(ler('AGENTS.md')), 'regra fixa do disparo intacta');
} },
] };
