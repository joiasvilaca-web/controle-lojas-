/* Guardas do CRÉDITO DO CLIENTE (02/12, Felipe — REGRAS.md R-156).
 * Um lugar só para as travas que impedem crédito indevido, usado pela Venda e pelo Pedido:
 *   1) via GÊMEA: mesmo cliente, mesmo dia (e mesmo valor) — avisa ao lançar e trava o crédito ao cancelar;
 *   2) SOBRA DE OURO alta virando crédito — pede senha da gerência;
 *   3) DEVOLUÇÃO como crédito acima do que a via realmente recebeu — pede senha da gerência;
 *   4) cadastro do cliente sempre RELIDO do servidor antes de mexer no crédito (não grava por cima com saldo antigo).
 * Nada aqui grava crédito: só confere e pergunta. Em caso de falha de conexão, não trava a loja (segue como antes).
 */
(function(){
  var LIMITE_SOBRA_OURO = 500;   // sobra de ouro acima disto só vira crédito com senha de gerente/diretoria
  var TOL_VALOR = 1;             // diferença de até R$ 1,00 ainda é "mesmo valor" (4.999,00 x 4.999,01)
  var URL_FN = (window.SUPABASE_URL || 'https://wxiokmqnjtgbejgoepch.supabase.co') + '/functions/v1/creditos-guarda';

  function num(v){ var n = Number(v); return isFinite(n) ? n : 0; }
  function r2(v){ return Math.round(num(v) * 100) / 100; }
  function digitos(s){ return String(s == null ? '' : s).replace(/\D/g, ''); }
  function norm(s){ return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim(); }
  function moeda(v){ return 'R$ ' + r2(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  /** dia local (Brasil) em que a via foi CRIADA; sem criadoEm, usa a data da via */
  function diaDe(reg){
    var ms = num(reg && reg.criadoEm);
    if(ms > 0) return new Date(ms - 3 * 3600 * 1000).toISOString().slice(0, 10);
    return String((reg && reg.data) || '').slice(0, 10);
  }
  function mesmoCliente(a, b){
    var ta = digitos(a && a.telefone), tb = digitos(b && b.telefone);
    if(ta.length >= 8 && ta === tb) return true;
    var na = norm(a && a.cliente), nb = norm(b && b.cliente);
    return !!na && na === nb;
  }
  function inativa(reg){ var s = String((reg && reg.status) || ''); return /^cancel|^rascunho|^abandon/.test(s); }
  /** dinheiro que entrou de verdade (fiado, crédito e cashback não contam) */
  function recebido(reg){
    return r2(((reg && reg.pagamentos) || []).reduce(function(a, p){
      return a + ((p && (p.formaId === '__fiado' || p.formaId === '__credito' || p.formaId === '__cashback' || p.formaId === '__sem_custo')) ? 0 : num(p && p.valor)); }, 0));
  }
  function mesmoValor(a, b){ return Math.abs(num(a) - num(b)) <= TOL_VALOR; }
  /** via gêmea de `reg` dentro de `lista`: mesmo cliente, criada no mesmo dia, ativa. `igual` = mesmo valor também. */
  function gemeasEm(reg, lista, tipo){
    var dia = diaDe(reg), tot = num(reg && reg.valorTotal), rec = recebido(reg), out = [];
    (lista || []).forEach(function(o){
      if(!o || o === reg || (reg && o.id === reg.id) || inativa(o) || o.tipo === 'recargaCredito' || o.tipo === 'recebimentoFiado') return;
      if(diaDe(o) !== dia || !mesmoCliente(reg, o)) return;
      var igual = (tot > 0 && mesmoValor(tot, o.valorTotal)) || (rec > 0 && mesmoValor(rec, recebido(o)));
      out.push({ id: o.id, tipo: tipo, codigo: o.codigoVia || String(o.id || '').slice(-8), valor: r2(o.valorTotal), recebido: recebido(o), igual: !!igual });
    });
    return out;
  }
  /** pergunta ao servidor pelas vias do OUTRO tipo (pedido x venda). Falhou? devolve [] e segue. */
  async function gemeasNoServidor(reg, sessao){
    try{
      var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
      var t = ctl ? setTimeout(function(){ ctl.abort(); }, 6000) : null;
      var r = await fetch(URL_FN, { method: 'POST', signal: ctl ? ctl.signal : undefined,
        headers: { 'Content-Type': 'application/json', apikey: window.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + window.SUPABASE_ANON_KEY },
        body: JSON.stringify({ senha: sessao, op: 'gemeas', id: reg.id || '', cliente: reg.cliente || '', telefone: reg.telefone || '', dia: diaDe(reg), valor: num(reg.valorTotal), recebido: recebido(reg) }) });
      if(t) clearTimeout(t);
      var j = await r.json();
      return (j && Array.isArray(j.data)) ? j.data : [];
    }catch(e){ return []; }
  }
  /** todas as gêmeas: as que a tela já tem em memória + as do servidor (sem repetir) */
  async function gemeas(reg, o){
    o = o || {};
    var locais = gemeasEm(reg, o.locais, o.tipoLocal || 'venda');
    var remotas = o.sessao ? await gemeasNoServidor(reg, o.sessao) : [];
    var vistos = {}; var out = [];
    locais.concat(remotas).forEach(function(g){ if(g && g.id && !vistos[g.id]){ vistos[g.id] = 1; out.push(g); } });
    return out;
  }
  function descreve(g){ return (g.tipo === 'os' || g.tipo === 'pedido' ? 'pedido ' : 'venda ') + g.codigo + ' (' + moeda(g.valor) + ')'; }
  function lista(gs){ return gs.map(descreve).join(', '); }
  /** Ao LANÇAR via nova: se já existe outra igual (mesmo cliente, dia e valor), pede confirmação. true = pode lançar. */
  async function confirmarNovaVia(reg, o){
    var iguais = (await gemeas(reg, o)).filter(function(g){ return g.igual; });
    if(!iguais.length) return true;
    var perguntar = (o && o.confirmar) || function(m){ return window.confirm(m); };
    return !!perguntar('ATENÇÃO — possível lançamento em duplicidade.\n\nEste cliente já tem hoje: ' + lista(iguais) + ', no mesmo valor.\n\nSe for a mesma compra, clique em CANCELAR e não lance de novo.\nLançar esta via mesmo assim?');
  }
  /** Ao CANCELAR via paga: havendo outra via do cliente no mesmo dia, o crédito só sai com senha da gerência.
   *  Devolve { ok:true } quando pode seguir, ou { ok:false } quando voltou. `pedirSenha(acao, resumo)` é da tela. */
  async function liberarCreditoNoCancelamento(reg, valor, o){
    var gs = await gemeas(reg, o);
    if(!gs.length) return { ok: true, gemeas: [] };
    var iguais = gs.filter(function(g){ return g.igual; });
    var resumo = (iguais.length
        ? 'PARECE LANÇAMENTO EM DUPLICIDADE: este cliente tem, no mesmo dia e valor, ' + lista(iguais)
        : 'Este cliente tem outra via no mesmo dia: ' + lista(gs))
      + '. Se esta via é repetida, volte e marque "Lançamento em duplicidade" (não gera crédito). Para gerar ' + moeda(valor) + ' de crédito mesmo assim';
    var a = await o.pedirSenha('credito_com_outra_via', resumo);
    return a ? { ok: true, gemeas: gs, autorizadoPor: a.nome || '' } : { ok: false, gemeas: gs };
  }
  /** Sobra de ouro virando crédito: acima do limite, só com senha da gerência. Devolve o autorizador, true (não precisa) ou null (voltou). */
  async function liberarSobraOuro(valor, jaAutorizado, o){
    valor = r2(valor);
    if(!(valor > LIMITE_SOBRA_OURO) || valor <= r2(jaAutorizado) + 0.009) return true;
    return await o.pedirSenha('credito_sobra_ouro', 'Sobra de ouro de ' + moeda(valor) + ' vai virar CRÉDITO do cliente ' + (o.cliente || '') + ' (acima de ' + moeda(LIMITE_SOBRA_OURO) + '). Confira o peso e o valor do ouro antes de liberar');
  }
  /** Teto do que pode voltar como crédito numa devolução: o que a via recebeu em dinheiro + o crédito que ela usou
   *  + diferenças de troca pagas − o que já foi devolvido. Fiado não pago não vira crédito. */
  function tetoDevolucaoCredito(reg){
    var pags = (reg && reg.pagamentos) || [], trocas = (reg && reg.trocas) || [];
    var credUsado = pags.reduce(function(a, p){ return a + (p && p.formaId === '__credito' ? num(p.valor) : 0); }, 0);
    var entrou = trocas.reduce(function(a, t){ return a + (t && !t.desfeita && num(t.diferenca) > 0 && t.formaDiferenca !== '__fiado' ? num(t.diferenca) : 0); }, 0);
    var saiu = trocas.reduce(function(a, t){ return a + (t && !t.desfeita && num(t.diferenca) < 0 ? Math.abs(num(t.diferenca)) : 0); }, 0);
    return r2(Math.max(0, recebido(reg) + credUsado + entrou - saiu));
  }
  /** Devolução como crédito acima do teto: só com senha da gerência. true (dentro do teto), autorizador, ou null (voltou). */
  async function liberarDevolucaoCredito(reg, valor, o){
    var teto = tetoDevolucaoCredito(reg);
    if(r2(valor) <= teto + 0.005) return true;
    return await o.pedirSenha('credito_devolucao_acima_do_recebido', 'Devolução de ' + moeda(valor) + ' como CRÉDITO, mas esta via só recebeu ' + moeda(teto) + ' (o resto é fiado em aberto ou já foi devolvido). Crédito acima do que foi pago');
  }
  /** Relê o cadastro do cliente no servidor e atualiza o objeto em memória (saldo, movimentos e fiado). Falhou? fica como está. */
  async function atualizarCliente(gatewayCall, cli){
    if(!cli || !cli.id || typeof gatewayCall !== 'function') return cli;
    try{
      var r = await gatewayCall({ op: 'selectOne', table: 'clientes_cadastro', params: { column: 'id', value: cli.id } });
      var p = r && !r.error && r.data && r.data.payload;
      if(p && p.id === cli.id){
        cli.credito = p.credito; cli.creditoMovimentos = p.creditoMovimentos; cli.fiadoDebitos = p.fiadoDebitos;
        if(p.cashback !== undefined) cli.cashback = p.cashback;
      }
    }catch(e){}
    return cli;
  }
  /* ---- auditoria (diretoria): mudanças de crédito que o banco marcou para conferir ---- */
  async function api(sessao, corpo){
    try{
      var r = await fetch(URL_FN, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: window.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + window.SUPABASE_ANON_KEY },
        body: JSON.stringify(Object.assign({ senha: sessao }, corpo)) });
      return await r.json();
    }catch(e){ return { error: 'Falha de conexão' }; }
  }
  var ROTULO = { historico_perdido: 'histórico de crédito sumiu (gravação por cima)', historico_alterado: 'histórico de crédito foi alterado',
    saldo_mudou_sem_movimento: 'saldo mudou sem movimento registrado', saldo_diferente_dos_movimentos: 'saldo não bate com os movimentos',
    saldo_negativo: 'saldo de crédito negativo', credito_alto: 'crédito alto', cancelamento_com_outra_via: 'cancelamento com outra via do cliente no dia' };
  function rotulo(a){ return ROTULO[a] || a; }

  window.CreditoGuardas = {
    LIMITE_SOBRA_OURO: LIMITE_SOBRA_OURO, TOL_VALOR: TOL_VALOR,
    diaDe: diaDe, mesmoCliente: mesmoCliente, recebido: recebido, gemeasEm: gemeasEm, gemeas: gemeas,
    confirmarNovaVia: confirmarNovaVia, liberarCreditoNoCancelamento: liberarCreditoNoCancelamento,
    liberarSobraOuro: liberarSobraOuro, tetoDevolucaoCredito: tetoDevolucaoCredito, liberarDevolucaoCredito: liberarDevolucaoCredito,
    atualizarCliente: atualizarCliente, api: api, rotulo: rotulo, moeda: moeda
  };
})();
