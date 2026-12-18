/* R-378 (18/12, Felipe): Orçamento On Line, etapa 4 — a loja libera o pagamento do modelo escolhido (peça do estoque + valor combinado);
 * a cliente paga Pix ou cartão pelo link do pedido; o online-checkout reserva 24 h, cobra na Yapay da loja e cria a venda ECOR<nº>V no PDV. */
const { abrir, ler } = require('../lib/harness');
const GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

module.exports = { casos: [
{ nome: 'R-378 servidor: liberar, reservar 24 h, pagar e venda ECOR…V', bug: 'modelo escolhido não tinha como ser pago pelo link', rodar: async ({ t }) => {
  const s = ler('reforma-api.ts');
  const lib = s.slice(s.indexOf('if (op === "liberarPagamento" || op === "cancelarPagamento")'), s.indexOf('if (op === "responder" || op === "marcarLido")'));
  t.ok(/podeVerLoja\(row\.loja_id\)/.test(lib), 'liberar/cancelar só na loja da vendedora');
  t.ok(/if \(!p\.escolha\) return json/.test(lib) && /s\.escolhida === true/.test(lib), 'só com modelo escolhido pela cliente; uma peça do estoque para cada modelo');
  t.ok(/lojas\.length !== 1/.test(lib), 'todos os modelos saem da mesma loja (um pagamento só)');
  t.ok(/DESCONTO_LIVRE\)\) - 0\.001\) precisaAut = true/.test(lib) && /gestaoTotal\(user\)/.test(lib) && /consumirAutorizacao\(user, "desconto_orcamento", row\.id\)/.test(lib), 'mais de 10% abaixo da etiqueta precisa da senha da gerência (gerente/diretoria liberam direto)');
  t.ok(/const DESCONTO_LIVRE = 0\.10;/.test(s), 'limite de 10%');
  t.ok(/evento\(p, "pagamento_liberado", por/.test(lib) && /evento\(p, "pagamento_cancelado", por/.test(lib), 'liberação e cancelamento na linha do tempo');
  t.ok(/chamarCheckout\("orcCancelar"/.test(lib) && /if \(r\.pago\)/.test(lib), 'cancelar a liberação cancela o Pix pendente e não desfaz o que já foi pago');
  const pub = s.slice(s.indexOf('if (op === "publicFreteOrc" || op === "publicPagar")'), s.indexOf('if (op === "publicAceitar")'));
  t.ok(/getPedidoPorToken/.test(pub) && /c\.pagoEm\) return json/.test(pub), 'cliente paga pelo token do pedido; pago não cobra de novo');
  t.ok(/chamarCheckout\("orcReservar"/.test(pub) && /orc: \{ id: row\.id, codigo: codigoDe/.test(pub), 'reserva pelo online-checkout com o vínculo do orçamento');
  t.ok(/"x-cron-token": tk/.test(s) && /eq\("chave", "online_cron_token"\)/.test(s), 'chamada interna com o token do banco (nunca no repositório)');
  t.ok(/async function sincronizarCobranca/.test(s) && /evento\(p, "pago", "YAPAY"/.test(s) && /evento\(p, "reserva_vencida"/.test(s), 'pago/vencido volta para o orçamento');
  t.ok(/function podeEscolherModelo\(p: any\) \{\s*if \(!p \|\| p\.cobranca/.test(s), 'com pagamento liberado a cliente não troca mais o modelo');
  const ck = ler('online-checkout.ts');
  t.ok(/async function linhasOrcamento/.test(ck) && /preco: valor/.test(ck.slice(ck.indexOf('async function linhasOrcamento'), ck.indexOf('async function opOrcBuscar'))), 'preço do orçamento (não o da vitrine)');
  t.ok(/!habil\.includes\(loja\)/.test(ck.slice(ck.indexOf('async function linhasOrcamento'), ck.indexOf('async function opOrcBuscar'))), 'só loja com Yapay configurada e testada');
  t.ok(/let minutos = orc \? 24 \* 60 : reservaMin;/.test(ck), 'reserva de 24 h (o Pix vence junto)');
  t.ok(/if \(orc\) envio\.orcamento = /.test(ck), 'pedido do site guarda o orçamento');
  t.ok(/if \(orc\) codigoVia = codigoOnline\(ab, "OR", p\.numero, "V"\);/.test(ck), 'código da venda: loja + OR + nº + V');
  t.ok(/op === "cancelarPago" \|\| op === "orcBuscar" \|\| op === "orcFrete" \|\| op === "orcReservar" \|\| op === "orcCancelar"\) \{/.test(ck), 'ops do orçamento atrás do token interno');
  t.ok(/if \(op === "pagarOrc"\) return json\(await opPagar\(b, true\)\);/.test(ck) && /soOrc && !\(p\.envio \|\| \{\}\)\.orcamento/.test(ck), 'pagarOrc só aceita pedido do orçamento');
  t.ok(ck.indexOf('if (op === "pagarOrc")') < ck.indexOf('if (!(await onlineLigado()))'), 'pagamento do orçamento não depende da Loja On Line aberta');
  t.ok(/if \(\(p\.envio \|\| \{\}\)\.orcamento\) continue;   \/\/ R-378/.test(ck.slice(ck.indexOf('async function lembretesAbandono'))), 'orçamento não recebe e-mail de sacola abandonada');
  t.ok(/const FATOR_CARTAO_ONLINE = 1\.2;/.test(s) && /const FATOR_CARTAO = 1\.2;/.test(ck), 'cartão +20% igual nos dois lados');
} },
{ nome: 'R-378 link da cliente: Pix com retirada e acompanhamento', rodar: async ({ t, browser }) => {
  const env = []; let pago = false;
  const base = () => ({ codigo: 'APP9F', status: 'aprovado', tipo: 'fabricacao', criadoEm: Date.now(), atendente: '', cliente: { nome: 'MARIA SILVA', telefone: '(32) 99999-0000' },
    entrega: { modo: 'loja', loja: { id: 'loja_mc', nome: 'Marechal' } }, devolucao: { modo: 'retirar', loja: { id: 'loja_mc', nome: 'Marechal' } },
    itens: [{ id: 'it1', descricao: 'anel', servicoNome: 'Fabricação', fotos: [], orcamento: null, aprovado: null, custodia: null }], conversa: [],
    sugestoes: [{ id: 'sg2', itemId: '', titulo: 'ANEL RETO', descricao: '', valor: 900, validadeAte: '2099-01-01', escolhida: true, fotos: [{ id: 'f2', url: GIF }] }],
    escolha: { em: Date.now(), sugestoes: [{ id: 'sg2', titulo: 'ANEL RETO', valor: 900 }], total: 900 }, podeEscolher: false,
    cobranca: { itens: [{ titulo: 'ANEL RETO', valor: 900 }], total: 900, totalCartao: 1080, lojaNome: 'Marechal', retiradaOk: true, parcelasMax: 10,
      reserva: env.length ? { tokens: ['stk'], expiraEm: new Date(Date.now() + 86400e3).toISOString(), total: 900, totalCartao: 1080, retirada: true, metodo: 'pix' } : null,
      pagoEm: pago ? Date.now() : null, pagos: pago ? [{ metodo: 'pix', valor: 900 }] : [] },
    orcamento: null, totais: null, aceite: null, custodia: null, postagem: null, os: null, historico: [] });
  const page = await abrir(browser, 'reforma.html?t=tk', { entrar: false, w: 390, h: 900, servidor: (body) => {
    if (body.op === 'publicInit') return { ok: true, lojas: [], servicos: [], maxItens: 10, metais: [], frete: {}, textos: {} };
    if (body.op === 'publicConsultar') return { ok: true, pedido: base() };
    if (body.op === 'publicPagar') { env.push(body.params); return { ok: true, reserva: { tokens: ['stk'], expiraEm: new Date(Date.now() + 86400e3).toISOString(), total: 900, totalCartao: 1080, retirada: true, metodo: 'pix' } }; }
    if (body.op === 'pagarOrc') { env.push(body); return { ok: true, resultados: [{ token: 'stk', ok: true, pago: false, pix: { copiaCola: '000201PIXTESTE', qrImagem: '' } }] }; }
    if (body.op === 'status') return { ok: true, pedidos: [{ token: 'stk', status: pago ? 'pago' : 'aguardando_pagamento', pago, total: 900, pix: pago ? null : { copiaCola: '000201PIXTESTE', qrImagem: '' } }] };
    return undefined; } });
  await page.waitForTimeout(900);
  const tx = await page.locator('#acPagar').innerText();
  t.ok(/900,00/.test(tx) && /1\.080,00/.test(tx) && /Retirar na loja Marechal/.test(tx), 'mostra total Pix, total no cartão e a retirada na loja');
  await page.fill('#pgCpf', '529.982.247-25'); await page.fill('#pgMail', 'maria@exemplo.com');
  await page.check('input[name="pgEnt"][value="retirada"]'); await page.waitForTimeout(100);
  t.ok(await page.locator('#pgMetCartao').isHidden(), 'retirada na loja: cartão some (retirada só Pix)');
  await page.click('#pgPagar'); await page.waitForTimeout(1200);
  const r = env.find(x => x.token === 'tk'); const pg = env.find(x => x.op === 'pagarOrc');
  t.ok(r && r.metodo === 'pix' && r.entrega.tipo === 'retirada' && r.cliente.cpf === '529.982.247-25' && r.refazer === false, 'reserva pelo token com os dados da cliente');
  t.ok(pg && JSON.stringify(pg.tokens) === '["stk"]' && pg.metodo === 'pix', 'cobra pelo online-checkout com o pedido reservado');
  t.ok(/000201PIXTESTE/.test(await page.locator('#pgCopia').inputValue()), 'mostra o Pix copia e cola');
  pago = true; await page.evaluate(() => carregarAcomp('tk')); await page.waitForTimeout(1200);
  t.ok(await page.locator('#pgPago').count() === 1, 'pago: mostra pagamento confirmado');
  t.ok(page.errosJs.length === 0, 'sem erro de JS: ' + page.errosJs.join(' | '));
  await page.close();
} },
{ nome: 'R-378 tela da loja: libera o pagamento com peça do estoque; desconto acima de 10% pede senha', rodar: async ({ t, browser }) => {
  const env = []; let liberado = false;
  const ped = () => ({ id: 'ref_1', token: 'tok', codigo: 'APP9F', numero: 9, tipo: 'fabricacao', status: 'aprovado', statusCalc: 'aprovado', criadoEm: Date.now(), origem: 'cliente',
    cliente: { nome: 'MARIA TESTE', telefone: '(32) 99999-0000', email: '' }, lojaId: 'loja_mc', entrega: { modo: 'loja', lojaId: 'loja_mc' }, devolucao: { modo: 'retirar', lojaId: 'loja_mc' }, endereco: {},
    itens: [{ id: 'it1', descricao: 'anel', servico: 'fabricacao', servicoNome: 'Fabricação', fotos: [], orcamento: null, aprovado: null, custodia: { entrada: null, saida: null } }],
    orcamento: null, aceite: null, totaisPrevia: null, historico: [], conversa: [],
    sugestoes: [{ id: 'sg2', titulo: 'ANEL RETO', valor: 900, fotos: [{ id: 'f2', url: GIF }], enviadaEm: Date.now(), escolhida: true }],
    escolha: { em: Date.now(), sugestoes: [{ id: 'sg2', titulo: 'ANEL RETO', valor: 900 }], total: 900 },
    cobranca: liberado ? { itens: [{ sugestaoId: 'sg2', titulo: 'ANEL RETO', produtoId: 'p1', produtoNome: 'ANEL OURO', codigo: 'A100', valor: 800, precoEtiqueta: 1000 }], lojaId: 'loja_mc', total: 800, autorizadoPor: 'GERENTE X', reserva: null, pagos: [] } : null });
  const page = await abrir(browser, 'reforma-admin.html', { entrar: false, servidor: (body) => {
    if (body.op === 'init') return { ok: true, user: { id: 'u1', nome: 'ANA', nivel: 'vendedora', lojas: ['loja_mc'] }, gestao: false, lojaEnvio: 'loja_ec', whatsappNumero: '5532988307617',
      lojas: [{ id: 'loja_mc', nome: 'MARECHAL' }], lojasPublicas: [{ id: 'loja_mc', nome: 'Marechal' }], serviceTypes: [], servicos: [], config: {}, frete: {} };
    if (body.op === 'resumo' || body.op === 'resumoAvisos') return { ok: true, servico: { novos: 0, ciente: 0, envio: 0 }, fabricacao: { novos: 0, ciente: 0, envio: 0 }, mensagens: [], modelos: [], total: 0 };
    if (body.op === 'listar') return { ok: true, pedidos: [] };
    if (body.op === 'obter') return { ok: true, pedido: ped() };
    if (body.op === 'buscarProdutoOrc') return { ok: true, produtos: [{ id: 'p1', nome: 'ANEL OURO', codigo: 'A100', precoEtiqueta: 1000, lojas: [{ lojaId: 'loja_mc', lojaNome: 'Marechal', livre: 2, variacoes: [] }] }], lojasPagamento: [{ lojaId: 'loja_mc', lojaNome: 'Marechal' }] };
    if (body.sessao && body.acao === 'desconto_orcamento') { env.push({ aut: body }); return { ok: true, nome: 'GERENTE X', nivel: 'gerente' }; }
    if (body.op === 'liberarPagamento') { env.push(body.params); liberado = true; return { ok: true }; }
    return undefined; } });
  await page.evaluate(() => window.postMessage({ type: 'auth', user: { id: 'u1', nome: 'ANA', senha: 'sess_x', lojas: ['loja_mc'] }, origin: location.origin }, '*'));
  await page.waitForTimeout(900);
  await page.evaluate(() => abrirPedido('ref_1')); await page.waitForTimeout(500);
  t.ok(await page.locator('#mCobLiberar').count() === 1 && await page.locator('#mGerarOS').count() === 0, 'botão Liberar pagamento (e nada de Ciente)');
  await page.click('#mCobLiberar'); await page.waitForTimeout(200);
  await page.fill('[data-cob-q="sg2"]', 'A100'); await page.click('[data-cob-b="sg2"]'); await page.waitForTimeout(500);
  t.ok(/Marechal \(2 livre\)/.test(await page.locator('[data-cob-r="sg2"]').innerText()), 'lista peça com saldo livre da loja');
  await page.check('[data-cob-r="sg2"] input[type=radio]'); await page.fill('[data-cob-v="sg2"]', '800');
  await page.click('#cobSalvar'); await page.waitForTimeout(400);
  t.ok(await page.locator('.autz-fundo').count() === 1, '20% abaixo da etiqueta: pede a senha da gerência');
  await page.fill('.autz-fundo input[type=password]', 'x'); await page.click('.autz-ok'); await page.waitForTimeout(900);
  const a = env.find(x => x.aut); const l = env.find(x => x.itens);
  t.ok(a && a.aut.registroId === 'ref_1' && a.aut.sessao === 'sess_x', 'autorização gravada no pedido certo');
  t.ok(l && l.id === 'ref_1' && l.itens.length === 1 && l.itens[0].produtoId === 'p1' && l.itens[0].lojaId === 'loja_mc' && l.itens[0].valor === 800 && l.itens[0].sugestaoId === 'sg2', 'libera com peça, loja e valor');
  const box = await page.locator('#mCobSec').innerText();
  t.ok(/Liberado, aguardando a cliente pagar/.test(box) && /A100/.test(box) && /GERENTE X/.test(box) && await page.locator('#mCobLink').count() === 1 && await page.locator('#mCobCancelar').count() === 1, 'mostra a liberação, quem autorizou, copiar link e cancelar');
  await page.close();
} } ] };
