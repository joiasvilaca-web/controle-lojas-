/* R-147 (01/12, Felipe): caixa por loja e por dia.
 * - Não lança via nova se algum caixa de DIA ANTERIOR da loja estiver aberto (sem fechar, ou reaberto).
 * - A via só pode ser lançada no caixa de HOJE (até 23:59); tela aberta desde ontem tem de ser recarregada.
 * Dia sem nenhum movimento (loja fechada, domingo) não conta como aberto. Dias antes de CORTE não contam. */
(function(){
  var CORTE = '2026-12-01', MAX_DIAS = 62;
  function pad(n){ return String(n).padStart(2,'0'); }
  function ymd(d){ return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); }
  var agora = function(){ return new Date(); };   // (troca-se nos testes)
  function hoje(){ return ymd(agora()); }
  function diaDeMs(ms){ var d = new Date(Number(ms)); return (ms && !isNaN(d)) ? ymd(d) : ''; }
  function diasAnteriores(){
    // R-424: os MAX_DIAS dias MAIS RECENTES (de ontem para trás), nunca antes do CORTE; devolve em ordem crescente
    var out = [], d = agora(); d = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
    for(var i=0;i<MAX_DIAS;i++){ d.setDate(d.getDate()-1); var s = ymd(d); if(s < CORTE) break; out.unshift(s); }
    return out;
  }
  var cacheMov = null;
  async function movimentos(gw){
    if(cacheMov && Date.now() - cacheMov.em < 60000) return cacheMov.set;
    var set = new Set();
    var viva = function(p){ return p && p.status !== 'cancelada' && p.status !== 'cancelado' && p.status !== 'abandonada' && p.status !== 'rascunho'; };
    var marca = function(p){
      if(!viva(p) || !p.lojaId) return;
      var d1 = p.criadoEm ? diaDeMs(p.criadoEm) : String(p.data||'').slice(0,10);
      if(d1) set.add(p.lojaId+'|'+d1);
      (p.pagamentos||[]).forEach(function(g){ if(g && Number(g.valor) > 0 && g.data) set.add(p.lojaId+'|'+String(g.data).slice(0,10)); });
    };
    var tabelas = ['vendas_pdv','ordens_servico'];
    for(var i=0;i<tabelas.length;i++){
      var r = await gw({ op:'selectAll', table:tabelas[i] });
      if(r && r.error) throw new Error(r.error);
      ((r && r.data) || []).forEach(function(row){ marca(row && row.payload); });
    }
    cacheMov = { em: Date.now(), set: set };
    return set;
  }
  /* Devolve o primeiro dia anterior ainda aberto da loja (yyyy-mm-dd) ou null. */
  async function diaAnteriorAberto(lojaId, gw){
    var dias = diasAnteriores(), pend = [];
    for(var i=0;i<dias.length;i++){
      var r = await gw({ op:'kvGet', table:'painel_ordens_kv', params:{ key:'caixa_fech:'+lojaId+':'+dias[i] } });
      if(r && r.error) throw new Error(r.error);
      var v = r && r.value;
      if(v && v.fechado) continue;
      if(v && v.fechado === false) return dias[i];   // reaberto e ainda não fechado de novo
      pend.push(dias[i]);
    }
    if(!pend.length) return null;
    var mov = await movimentos(gw);
    for(var k=0;k<pend.length;k++) if(mov.has(lojaId+'|'+pend[k])) return pend[k];
    return null;
  }
  function br(d){ var p = String(d).split('-'); return p[2]+'/'+p[1]+'/'+p[0]; }
  /* Retorna true se PODE lançar; senão avisa e retorna false. `dataTela` = dia que a tela carregou (opcional). */
  async function podeLancar(lojaId, gw, avisar, dataTela){
    if(dataTela && dataTela !== hoje()){
      avisar('Esta tela foi aberta em '+br(dataTela)+'. Recarregue a página (Ctrl+F5): a via só pode ser lançada no caixa de hoje, até 23:59.');
      return false;
    }
    try{
      var d = await diaAnteriorAberto(lojaId, gw);
      if(d){
        avisar('O caixa de '+br(d)+' desta loja ainda está aberto. Feche esse caixa (Caixa › Fechar caixa) antes de lançar uma via nova.');
        return false;
      }
    }catch(e){
      console.warn('CaixaRegras: não consegui conferir caixas anteriores', e);   // sem leitura = não trava a venda
    }
    return true;
  }
  window.CaixaRegras = { _relogio: function(f){ agora = f; }, CORTE: CORTE, hoje: hoje, diaAnteriorAberto: diaAnteriorAberto, podeLancar: podeLancar };
})();
