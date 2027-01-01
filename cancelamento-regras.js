/* cancelamento-regras.js (30/11/2026, ordem do Felipe — REGRAS.md R-045, R-046, R-047)
 * Regra ÚNICA usada por vendas.html (Venda e card Cancelamento) e painel-ordens.html (Pedido):
 *  R-045  Via já PAGA e com o CAIXA FECHADO (dia da via ou de algum pagamento): só a DIRETORIA edita (cancelar e devolver: R-418 liberou).
 *         Senha de vendedora ou de gerente não libera.
 *  R-046  Cancelar a via ou um item de uma via já PAGA: só pelo card CANCELAMENTO (PDV).
 *  R-402  Cancelar a via INTEIRA já paga: a pessoa diz o que aconteceu e confere para onde vai cada valor, sempre com senha da gerência:
 *         a venda não valeu (sem crédito e fora do caixa) · o cliente desistiu (volta como pagou) · o cliente vai trocar (crédito).
 * Não grava nada. */
(function(){
  'use strict';
  if(window.CancRegras) return;
  function dia(v){
    if(v == null || v === '') return '';
    if(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
    var n = typeof v === 'number' ? v : (/^\d+$/.test(String(v)) ? Number(v) : Date.parse(String(v)));
    if(!isFinite(n)) return '';
    var d = new Date(n); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  }
  /** Paga = tem pagamento com valor (qualquer forma, menos fiado/"pagar depois"). */
  function viaPaga(r){ return !!r && (r.pagamentos||[]).some(function(p){ return p && p.formaId !== '__fiado' && !p.saldoDepois && Number(p.valor) > 0; }); }
  /** Dias de caixa em que a via mexeu: o dia da via e o de cada pagamento. */
  function diasDaVia(r){
    var s = {};
    var base = dia(r && (r.criadoEm || r.data)) || dia(r && r.data);
    if(base) s[base] = 1;
    (r && r.pagamentos || []).forEach(function(p){ if(p && Number(p.valor) > 0 && p.formaId !== '__fiado'){ var d = dia(p.data) || base; if(d) s[d] = 1; } });
    return Object.keys(s).filter(Boolean).sort();
  }
  /** R-045: devolve { dia, por } do primeiro caixa fechado que bloqueia, ou null. caixaFechadoEm(lojaId, dia) vem da tela. */
  async function caixaFechadoDaVia(r, caixaFechadoEm){
    if(!viaPaga(r) || !r.lojaId || typeof caixaFechadoEm !== 'function') return null;
    var dias = diasDaVia(r);
    for(var i = 0; i < dias.length; i++){ var f = await caixaFechadoEm(r.lojaId, dias[i]); if(f) return { dia: dias[i], por: f.por || '' }; }
    return null;
  }
  function fmt(d){ var p = String(d||'').split('-'); return p.length === 3 ? p[2]+'/'+p[1]+'/'+p[0] : d; }
  /** true = bloqueado (e já avisou). acao: 'editar' | 'cancelar' | 'devolver o item'. */
  async function bloqueioDiretoria(r, user, acao, caixaFechadoEm, avisar){
    if(user && user.nivel === 'diretoria') return false;
    if(acao === 'cancelar' || acao === 'devolver o item') return false;   // 30/12 R-418: a vendedora cancela e devolve mesmo com o caixa do dia fechado (o dia fechado não muda; a saída entra hoje). Editar segue só diretoria.
    var c = await caixaFechadoDaVia(r, caixaFechadoEm);
    if(!c) return false;
    var msg = 'Esta via já foi paga e o caixa de ' + fmt(c.dia) + ' já foi fechado' + (c.por ? ' (por ' + c.por + ')' : '') + '. Só a DIRETORIA pode ' + (acao || 'alterar') + ' esta via.';
    (avisar || window.alert)(msg);
    return true;
  }
  /** R-046: true = tem de ir para o card Cancelamento (e já avisou/abriu). */
  function soPeloCard(r, noCard, avisar, embedded, tipo){
    if(noCard || !viaPaga(r)) return false;
    // 16/12 (Felipe, R-357): os botões Cancelar saíram da Venda e do Pedido — o cancelamento é só pelo cartão CANCELAMENTO, no PDV
    (avisar || window.alert)('Via já paga: o cancelamento (da via inteira ou de um item) é feito só pelo cartão CANCELAMENTO, no PDV. Lá a tela mostra para onde vai cada valor.');
    if(embedded){ try{ window.parent.postMessage({ type:'irParaModulo', alvo: 'cancelamento' }, '*'); }catch(e){} }
    return true;
  }
  /** R-392 (23/12, Felipe): via paga em CARTÃO ou DINHEIRO devolve o item sem gerar crédito: estorno na operadora / dinheiro do caixa.
   *  Devolve { cartao:{formaId,pago,fator}|null, dinheiro:{formaId}|null } a partir dos pagamentos da via. */
  function opcoesDevolucao(r, config){
    var res = { cartao: null, dinheiro: null, lista: [] };
    var formas = (config && (config.formasPagamento || config.paymentTypes)) || [];
    var vistas = {};
    (r && r.pagamentos || []).forEach(function(p){
      if(!p || !(Number(p.valor) > 0) || !p.formaId || String(p.formaId).indexOf('__') === 0 || vistas[p.formaId]) return;
      var f = formas.filter(function(x){ return x.id === p.formaId; })[0];
      var nome = String((f && (f.nome || f.label)) || '').toUpperCase();
      if(/OURO/.test(nome)) return;   // ouro (troca) não se devolve em dinheiro/estorno: segue como crédito
      vistas[p.formaId] = 1;
      var pg = Number(p.valor), o = { formaId: p.formaId, pago: pg, fator: 1, nome: nome };
      if(window.CondPag && window.CondPag.ehCartao(p.formaId, config, p)){
        var vb = Number(p.valorBase) > 0 ? Number(p.valorBase) : 0, ac = Number(r.acrescimoCartao) || 0;
        /* o acréscimo do cartão vem da via (acrescimoCartao); valorBase do pagamento nem sempre guarda o valor sem acréscimo */
        o.tipo = 'cartao'; o.fator = (ac > 0.004 && pg > ac) ? pg / (pg - ac) : (vb > 0 ? pg / vb : 1);
        o.rotulo = 'ESTORNO NO ' + nome + ' (feito na operadora — não gera crédito)';
        if(!res.cartao) res.cartao = o;
      } else if(/D[EÉ]BITO/.test(nome)){
        o.tipo = 'debito'; o.rotulo = 'ESTORNO NO ' + nome + ' (feito na operadora — não gera crédito)';
      } else if(/DINHEIRO/.test(nome)){
        o.tipo = 'dinheiro'; o.rotulo = 'DINHEIRO (sai do caixa — não gera crédito)';
        if(!res.dinheiro) res.dinheiro = o;
      } else {
        o.tipo = 'outra'; o.rotulo = nome + ' (devolvido ao cliente nesta forma — não gera crédito)';
      }
      res.lista.push(o);
    });
    return res;
  }
  /* ===== R-402 (28/12, Felipe): CANCELAR A VIA INTEIRA — para onde vai cada valor =====================================================
   * acao: 'nao_valeu' | 'devolver' | 'credito'. Nada vem marcado. Usado igual por Venda e Pedido. */
  var FORA_RECEBIDO = ['__fiado', '__credito', '__cashback'];
  function r2(v){ return Math.round((Number(v) || 0) * 100) / 100; }
  /** Pagamentos recebidos, somados por forma: [{ formaId, nome, tipo: cartao|debito|dinheiro|pix|ouro|outra, valor }]. */
  function partesDaVia(r, config){
    var formas = (config && (config.formasPagamento || config.paymentTypes)) || [], por = {}, ordem = [];
    (r && r.pagamentos || []).forEach(function(p){
      if(!p || !Number(p.valor) || FORA_RECEBIDO.indexOf(p.formaId) >= 0) return;
      var id = p.formaId || '';
      if(!por[id]){
        var f = formas.filter(function(x){ return x.id === id; })[0], nome = String((f && (f.nome || f.label)) || p.tipoNome || 'SEM FORMA').toUpperCase();
        var tipo = /OURO/.test(nome) ? 'ouro' : (window.CondPag && window.CondPag.ehCartao(id, config, p)) ? 'cartao' : /D[EÉ]BITO/.test(nome) ? 'debito' : /DINHEIRO/.test(nome) ? 'dinheiro' : /PIX/.test(nome) ? 'pix' : 'outra';
        por[id] = { formaId: id, nome: nome, tipo: tipo, valor: 0 }; ordem.push(id);
      }
      por[id].valor = r2(por[id].valor + Number(p.valor));
    });
    return ordem.map(function(id){ return por[id]; });
  }
  function noCartao(p){ return p.tipo === 'cartao' || p.tipo === 'debito'; }
  var PORQUES = { cartao_nao_passou: 'O cartão não passou', cartao_cancelado: 'O cartão passou e foi cancelado na operadora', duplicada: 'Foi lançada duas vezes', erro: 'Erro de lançamento' };
  /** Motivos de "a venda não valeu" que cabem nesta via (os do cartão só quando TUDO foi no cartão: Pix ou dinheiro no meio entrou de verdade). */
  function porquesDaVia(partes){ var so = partes.length > 0 && partes.every(noCartao); return Object.keys(PORQUES).filter(function(k){ return so || k.indexOf('cartao') !== 0; }); }
  /** true = dá para tirar a via do caixa como se não existisse: tudo no mês corrente e com os caixas daqueles dias ainda abertos. */
  async function podeAnular(r, caixaFechadoEm){
    var mes = dia(Date.now()).slice(0, 7), dias = diasDaVia(r);
    if(!dias.length || dias.some(function(d){ return d.slice(0, 7) !== mes; })) return false;
    return !(await caixaFechadoDaVia(r, caixaFechadoEm));
  }
  /** Conta de para onde vai o dinheiro. sel = { acao, porque, ouro }. Devolve { erro } ou o plano pronto para conferir e gravar. */
  function planoCancelamento(partes, sel, anular){
    var total = r2(partes.reduce(function(a, p){ return a + p.valor; }, 0));
    var pl = { acao: sel.acao, tipo: '', valor: total, credito: 0, dinheiro: 0, pix: 0, cartao: 0, ouro: 0, outras: 0, saida: 0, semMovimento: false, manterOuro: false, partes: [] };
    if(!sel.acao) return { erro: 'Escolha o que aconteceu com esta via.' };
    if(sel.acao === 'credito'){
      pl.tipo = 'credito'; pl.credito = total;
      pl.partes = partes.map(function(p){ return { formaId: p.formaId, nome: p.nome, valor: p.valor, como: 'credito', texto: 'fica na loja e vira crédito do cliente' }; });
      return pl;
    }
    if(sel.acao === 'nao_valeu'){
      if(porquesDaVia(partes).indexOf(sel.porque) < 0) return { erro: 'Diga por que a venda não valeu.' };
      pl.tipo = sel.porque === 'duplicada' ? 'duplicidade' : 'nao_valeu'; pl.porque = sel.porque;
      pl.semMovimento = !!anular; pl.saida = anular ? 0 : total;
      if(sel.porque === 'cartao_cancelado') pl.cartao = total;
      pl.partes = partes.map(function(p){ return { formaId: p.formaId, nome: p.nome, valor: p.valor, como: 'mesma', texto: sel.porque === 'cartao_cancelado' ? 'cancelado na operadora' : 'nada a devolver' }; });
      return pl;
    }
    var falta = false;
    pl.tipo = 'devolvido'; pl.saida = total;
    pl.partes = partes.map(function(p){
      var como = 'mesma', texto;
      if(noCartao(p)){ texto = 'estornar na operadora'; pl.cartao += p.valor; }
      else if(p.tipo === 'pix'){ texto = 'devolver por Pix'; pl.pix += p.valor; }
      else if(p.tipo === 'dinheiro'){ texto = 'sai da gaveta'; pl.dinheiro += p.valor; }
      else if(p.tipo === 'ouro'){
        if(sel.ouro === 'dinheiro'){ como = 'dinheiro'; texto = 'o ouro fica na loja; o valor sai da gaveta'; pl.dinheiro += p.valor; pl.manterOuro = true; }
        else if(sel.ouro === 'pix'){ como = 'pix'; texto = 'o ouro fica na loja; devolver o valor por Pix'; pl.pix += p.valor; pl.manterOuro = true; }
        else if(sel.ouro === 'ouro'){ texto = 'devolver o ouro ao cliente'; pl.ouro += p.valor; }
        else { falta = true; texto = 'escolha acima'; }
      } else { texto = 'devolver nesta mesma forma'; pl.outras += p.valor; }
      return { formaId: p.formaId, nome: p.nome, valor: p.valor, como: como, texto: texto };
    });
    ['dinheiro', 'pix', 'cartao', 'ouro', 'outras'].forEach(function(k){ pl[k] = r2(pl[k]); });
    if(falta) pl.erro = 'Escolha como devolver o ouro: o próprio ouro ou o valor.';
    return pl;
  }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function moeda(v){ return 'R$ ' + r2(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  /** Quadro de conferência: cada pagamento e o destino, e os totais. */
  function conferenciaHtml(pl, r){
    var lin = function(a, b){ return '<div style="display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-bottom:1px solid var(--line);"><span>' + a + '</span><span style="text-align:right;">' + b + '</span></div>'; };
    var h = pl.partes.map(function(p){ return lin('<b>' + esc(p.nome) + '</b> ' + moeda(p.valor), esc(p.texto)); }).join('');
    var usado = r2((r.pagamentos || []).reduce(function(a, p){ return a + (p && p.formaId === '__credito' ? Number(p.valor) || 0 : 0); }, 0));
    if(usado > 0) h += lin('<b>CRÉDITO USADO</b> ' + moeda(usado), 'volta para o cadastro do cliente');
    if(r.fiadoDebitoId) h += lin('<b>FIADO</b>', 'a dívida é apagada; parcela já paga volta como crédito');
    var tot = [['Crédito novo para o cliente', pl.credito, 1], ['Sai da gaveta', pl.dinheiro, 1], ['Devolver por Pix', pl.pix], [pl.acao === 'nao_valeu' ? 'Cancelado no cartão' : 'Estornar no cartão', pl.cartao], ['Devolver em ouro', pl.ouro], ['Devolver em outras formas', pl.outras]];
    h += '<div style="margin-top:8px;font-weight:700;">' + tot.filter(function(x){ return x[2] || x[1] > 0; }).map(function(x){ return '<div style="display:flex;justify-content:space-between;gap:12px;"><span>' + x[0] + '</span><span style="white-space:nowrap;">' + moeda(x[1]) + '</span></div>'; }).join('') + '</div>';
    var cx = pl.acao === 'credito' ? 'Caixa: não sai nada.' : pl.semMovimento ? 'Caixa: esta via deixa de contar, como se não existisse.' : pl.acao === 'nao_valeu' ? 'Caixa: o caixa daquele dia já fechou (ou é de outro mês) e não muda. A saída de ' + moeda(pl.saida) + ' entra hoje.' : 'Caixa: a saída de ' + moeda(pl.saida) + ' entra hoje.';
    h += '<div class="muted" style="margin-top:6px;font-size:13px;">' + cx + (pl.cartao > 0 ? ' O cartão fica pendente até um gerente conferir na operadora (Resumo do caixa › Conferir caixa).' : '') + '</div>';
    return h;
  }
  /** Bloco da janela de cancelar. pre = prefixo dos campos ('cv' Venda, 'co' Pedido). */
  function destinoHtml(pre, r, config){
    var partes = partesDaVia(r, config), temOuro = partes.some(function(p){ return p.tipo === 'ouro'; });
    var op = function(v, t, d){ return '<label class="cv-radio" style="display:flex;gap:10px;align-items:flex-start;"><input type="radio" name="' + pre + '_acao" value="' + v + '"> <span><b>' + t + '</b><br>' + d + '</span></label>'; };
    return '<div class="field" style="display:grid;gap:8px;"><label>1. O que aconteceu? <span class="muted">(obrigatório)</span></label>'
      + op('nao_valeu', 'A venda não valeu', 'Cartão não passou ou foi cancelado, lançada duas vezes ou erro. Não gera crédito.')
      + op('devolver', 'O cliente desistiu', 'O dinheiro volta do jeito que ele pagou. Não gera crédito.')
      + op('credito', 'O cliente vai trocar', 'O valor fica na loja como crédito para a próxima compra.') + '</div>'
      + '<div class="field" id="' + pre + '_porqueBox" hidden><label for="' + pre + '_porque">Por que não valeu? <span class="muted">(obrigatório)</span></label><select id="' + pre + '_porque"><option value="">Escolha…</option>' + porquesDaVia(partes).map(function(k){ return '<option value="' + k + '">' + PORQUES[k] + '</option>'; }).join('') + '</select></div>'
      + (temOuro ? '<div class="field" id="' + pre + '_ouroBox" hidden><label for="' + pre + '_ouro">Como devolver o ouro? <span class="muted">(obrigatório)</span></label><select id="' + pre + '_ouro"><option value="">Escolha…</option><option value="ouro">Devolver o próprio ouro</option><option value="dinheiro">Ficar com o ouro e devolver o valor em dinheiro</option><option value="pix">Ficar com o ouro e devolver o valor por Pix</option></select></div>' : '')
      + '<div class="field" id="' + pre + '_confBox" hidden><label>2. Confira para onde vai cada valor</label><div id="' + pre + '_conf" style="border:1px solid var(--line);border-radius:10px;padding:10px 12px;font-size:14px;"></div>'
      + '<label style="display:flex;gap:10px;align-items:flex-start;margin-top:10px;"><input type="checkbox" id="' + pre + '_ok" style="width:18px;height:18px;min-height:0;flex:0 0 18px;margin-top:2px;"> <span id="' + pre + '_okTxt"></span></label></div>';
  }
  /** Liga o bloco e devolve ler() → plano conferido ou { erro }. */
  function ligarDestino(pre, r, config, anular){
    var el = function(s){ return document.getElementById(pre + '_' + s); }, partes = partesDaVia(r, config);
    var acao = function(){ var e = document.querySelector('input[name="' + pre + '_acao"]:checked'); return e ? e.value : ''; };
    var plano = function(){ return planoCancelamento(partes, { acao: acao(), porque: el('porque').value, ouro: el('ouro') ? el('ouro').value : '' }, anular); };
    var desenhar = function(){
      var a = acao(), pl = plano();
      el('porqueBox').hidden = a !== 'nao_valeu'; if(el('ouroBox')) el('ouroBox').hidden = a !== 'devolver';
      el('ok').checked = false;   // mudou a escolha: confere de novo
      el('confBox').hidden = !!pl.erro; if(pl.erro) return;
      el('conf').innerHTML = conferenciaHtml(pl, r);
      el('okTxt').innerHTML = a === 'nao_valeu' ? '<b>Conferi:</b> o valor desta via não ficou na loja, ou já está lançado em outra via.' : '<b>Conferi</b> para onde vai cada valor.';
    };
    Array.prototype.forEach.call(document.querySelectorAll('input[name="' + pre + '_acao"]'), function(e){ e.addEventListener('change', desenhar); });
    el('porque').addEventListener('change', desenhar); if(el('ouro')) el('ouro').addEventListener('change', desenhar);
    return function(){ var pl = plano(); return pl.erro ? pl : el('ok').checked ? pl : { erro: 'Confira para onde vai cada valor e marque "Conferi".' }; };
  }
  /** Ação do LOG e resumo que o gerente lê ao digitar a senha. */
  function pedidoDeSenha(pl, via){
    var t = moeda(pl.valor);
    if(pl.acao === 'credito') return { acao: 'cancelar_credito', resumo: 'Cancelar ' + via + ' e deixar ' + t + ' de CRÉDITO para o cliente' };
    if(pl.tipo === 'duplicidade') return { acao: 'cancelar_duplicidade', resumo: 'Cancelar ' + via + ' como LANÇAMENTO EM DUPLICIDADE (' + t + ' sem crédito nem devolução)' };
    if(pl.acao === 'nao_valeu') return { acao: 'cancelar_nao_valeu', resumo: 'Cancelar ' + via + ': a venda NÃO VALEU (' + PORQUES[pl.porque] + '). ' + t + ' sem crédito' };
    return { acao: 'cancelar_devolver', resumo: 'Cancelar ' + via + ' e DEVOLVER ao cliente: ' + pl.partes.map(function(p){ return p.nome + ' ' + moeda(p.valor) + ' (' + p.texto + ')'; }).join('; ') };
  }
  /** Grava o destino (menos crédito) na via já cancelada. Devolve o texto do histórico. */
  function gravarDestino(reg, pl, por, lancadoPor){
    var d = { tipo: pl.tipo, valor: pl.valor, autorizadoPor: por || '', partes: pl.partes.map(function(p){ return { formaId: p.formaId, nome: p.nome, valor: p.valor, como: p.como }; }) };
    if(pl.porque) d.porque = pl.porque;
    if(!por && lancadoPor) d.lancadoPor = lancadoPor;   // R-418
    if(pl.semMovimento) d.semMovimento = true;   // CaixaCalc.anulada: não entra nem sai do caixa
    if(pl.cartao > 0) d.estornoCartao = { valor: pl.cartao, pendente: true };
    reg.cancelamentoDestino = d; reg.caixaSaidaCancelamento = pl.saida;
    var txt = pl.acao === 'nao_valeu' ? (pl.tipo === 'duplicidade' ? 'Lançamento em duplicidade' : 'A venda não valeu (' + PORQUES[pl.porque] + ')') + ': ' + moeda(pl.valor) + ' sem crédito' + (pl.semMovimento ? ' e fora do caixa' : ' e saída no caixa de hoje')
      : 'Devolvido ao cliente, sem crédito: ' + pl.partes.map(function(p){ return p.nome + ' ' + moeda(p.valor) + ' (' + p.texto + ')'; }).join('; ');
    return txt + (por ? ' (autorizado por ' + por + ')' : lancadoPor ? ' (lançado por ' + lancadoPor + ')' : ' (autorizado por gerência)');
  }
  /** Estorno no cartão ainda não conferido na operadora. */
  function estornoPendente(r){ var e = r && r.cancelamentoDestino && r.cancelamentoDestino.estornoCartao; return !!(e && e.pendente); }
  /** Devolução de PARTE da quantidade: separa a linha em duas (a que fica e a devolvida). Devolve a linha devolvida (a própria, se for tudo). */
  function dividirItem(item, qtd, novoId){
    var total = Number(item.quantidade) || 0; qtd = Number(qtd) || 0;
    if(!(qtd > 0) || qtd >= total) return item;
    var parte = JSON.parse(JSON.stringify(item));
    parte.quantidade = qtd; item.quantidade = total - qtd;
    if(item.id) parte.id = novoId;
    if(item.estoqueConsumidoItem && Object.keys(item.estoqueConsumidoItem).length){
      parte.estoqueConsumidoItem = {};
      Object.keys(item.estoqueConsumidoItem).forEach(function(k){
        var t = Number(item.estoqueConsumidoItem[k]) || 0, d = Math.round(t * qtd / total);
        parte.estoqueConsumidoItem[k] = d; item.estoqueConsumidoItem[k] = t - d;
      });
    }
    return parte;
  }
  window.CancRegras = { partesDaVia: partesDaVia, podeAnular: podeAnular, planoCancelamento: planoCancelamento, destinoHtml: destinoHtml, ligarDestino: ligarDestino, pedidoDeSenha: pedidoDeSenha, gravarDestino: gravarDestino, estornoPendente: estornoPendente, opcoesDevolucao: opcoesDevolucao, dividirItem: dividirItem, viaPaga: viaPaga, diasDaVia: diasDaVia, caixaFechadoDaVia: caixaFechadoDaVia, bloqueioDiretoria: bloqueioDiretoria, soPeloCard: soPeloCard };
})();
