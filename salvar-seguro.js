/* salvar-seguro.js (29/11) — evita perder venda, pedido ou cadastro de cliente quando o salvamento falha.
   Antes de enviar, guarda uma cópia no aparelho. Envia com até 3 tentativas e CONFIRMA lendo de volta do servidor.
   Se não confirmar, a cópia continua guardada e aparece uma faixa vermelha "ENVIAR AGORA" até enviar (ou descartar).
   Uso: no gatewayCall do módulo: if(SalvarSeguro.cuida(body)) return SalvarSeguro.upsert(body, gatewayCallBruto). */
(function(){ if(window.__vilacaErros) return; window.__vilacaErros = []; function add(m){ try{ window.__vilacaErros.push({ t:new Date().toISOString(), m:String(m).slice(0,400) }); if(window.__vilacaErros.length > 30) window.__vilacaErros.shift(); }catch(e){} }
  window.addEventListener('error', function(e){ add((e.message||'erro') + ' @' + (e.filename||'') + ':' + (e.lineno||'')); });
  window.addEventListener('unhandledrejection', function(e){ add('promessa: ' + ((e.reason && e.reason.message) || e.reason)); });
  var ce = console.error; console.error = function(){ try{ add(Array.prototype.slice.call(arguments).map(function(x){ return (x && x.message) || String(x); }).join(' ')); }catch(e){} return ce.apply(console, arguments); }; })();
(function(){
  'use strict';
  var CHAVE = 'vilaca_pendentes_v1', TABELAS = ['vendas_pdv','ordens_servico','clientes_cadastro'];
  var NOMES = { vendas_pdv:'Venda', ordens_servico:'Pedido/O.S.', clientes_cadastro:'Cadastro de cliente' };
  var bruto = null, enviando = false;
  function ler(){ try{ var l = JSON.parse(localStorage.getItem(CHAVE)||'[]'); return Array.isArray(l) ? l : []; }catch(e){ return []; } }
  function gravar(l){ try{ localStorage.setItem(CHAVE, JSON.stringify(l)); }catch(e){} }
  function rowDe(b){ return b && b.params && b.params.row; }
  function chave(b){ var r = rowDe(b); return b.table + ':' + (r && r.id); }
  function guardar(b){ var k = chave(b); var l = ler().filter(function(x){ return x.k !== k; }); l.push({ k:k, body:b, ts:Date.now() }); gravar(l); }
  function liberar(b){ var k = chave(b); gravar(ler().filter(function(x){ return x.k !== k; })); desenhar(); }
  function dorme(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
  function cuida(b){ var r = rowDe(b); return !!(b && b.op === 'upsert' && TABELAS.indexOf(b.table) >= 0 && r && r.id); }

  /* uma tentativa: envia e confirma lendo de volta */
  async function tentar(b, fn){
    var r = await fn(b);
    if(!r || r.error) return r || { error:'Sem resposta do servidor.' };
    try{
      var v = await fn({ op:'selectOne', table:b.table, params:{ column:'id', value:rowDe(b).id } });
      if(v && !v.error && !v.data) return { error:'O servidor respondeu OK, mas o registro não apareceu.' };
    }catch(e){ /* não deu para conferir: aceita a resposta do envio */ }
    return r;
  }
  async function upsert(b, fn){
    bruto = fn;
    guardar(b);
    var esperas = [0, 1500, 4000], ultimo = null;
    for(var i = 0; i < esperas.length; i++){
      if(esperas[i]) await dorme(esperas[i]);
      ultimo = await tentar(b, fn);
      if(ultimo && !ultimo.error){ liberar(b); return ultimo; }
      if(ultimo && ultimo.fiadoAutorizacao){ liberar(b); return ultimo; }   // R-384: fiado sem autorização é recusa definitiva — não guarda para reenviar
    }
    desenhar();
    return { error: (ultimo && ultimo.error) || 'Não foi possível salvar.' };
  }

  function rotulo(p){
    var r = (rowDe(p.body) || {}).payload || {};
    var nome = r.codigoVia || r.nome || '';
    var cli = r.cliente && r.codigoVia ? ' · ' + r.cliente : '';
    var val = Number(r.valorTotal) ? ' · R$ ' + Number(r.valorTotal).toFixed(2).replace('.', ',') : '';
    return (NOMES[p.body.table] || p.body.table) + ' ' + nome + cli + val;
  }
  function esc(s){ return String(s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]; }); }

  async function enviarTodos(){
    if(enviando || !bruto) return;
    enviando = true; var falhou = 0, ok = 0;
    var l = ler();
    for(var i = 0; i < l.length; i++){
      var p = l[i];
      try{
        var r = await tentar(p.body, bruto);
        if(r && !r.error){ ok++; liberar(p.body); } else falhou++;
      }catch(e){ falhou++; }
    }
    enviando = false; desenhar();
    try{ if(ok && typeof window.SalvarSeguroEnviado === 'function') window.SalvarSeguroEnviado(); }catch(e){}   // R-426: a tela lança o que ficou pendente da venda
    if(typeof showToast === 'function') showToast(falhou ? ('Enviei ' + ok + ' e ' + falhou + ' ainda não foi. Confira a internet e tente de novo.') : ('Tudo enviado: ' + ok + ' lançamento(s) salvo(s).'));
  }
  function descartar(){
    if(!confirm('Descartar do aparelho os lançamentos não enviados? Eles serão PERDIDOS.')) return;
    gravar([]); desenhar();
  }
  function desenhar(){
    try{
      var l = ler().filter(function(p){ return Date.now() - p.ts < 7 * 86400000; });
      var el = document.getElementById('salvarSeguroFaixa');
      if(!l.length){ if(el) el.remove(); return; }
      if(!document.body) return;
      if(!el){
        el = document.createElement('div'); el.id = 'salvarSeguroFaixa';
        el.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;background:#b3261e;color:#fff;border-radius:12px;padding:12px 14px;box-shadow:0 6px 24px rgba(0,0,0,.35);font:600 14px/1.35 system-ui,sans-serif;';
        document.body.appendChild(el);
      }
      el.innerHTML = '<div style="margin-bottom:8px">⚠ ' + l.length + ' lançamento(s) NÃO chegaram ao servidor (guardados neste aparelho):</div>'
        + '<div style="font-weight:400;font-size:13px;margin-bottom:10px;max-height:90px;overflow:auto">' + l.map(function(p){ return '• ' + esc(rotulo(p)); }).join('<br>') + '</div>'
        + '<button id="ssEnviar" style="background:#fff;color:#b3261e;border:0;border-radius:8px;padding:9px 16px;font-weight:700;margin-right:8px">ENVIAR AGORA</button>'
        + '<button id="ssDescartar" style="background:transparent;color:#fff;border:1px solid #fff;border-radius:8px;padding:8px 12px">Descartar</button>';
      document.getElementById('ssEnviar').onclick = enviarTodos;
      document.getElementById('ssDescartar').onclick = descartar;
    }catch(e){}
  }
  function iniciar(fn){
    bruto = fn;
    var l = ler().filter(function(p){ return Date.now() - p.ts < 7 * 86400000; }); gravar(l);
    if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', desenhar); else desenhar();
  }
  window.SalvarSeguro = { cuida:cuida, upsert:upsert, iniciar:iniciar, pendentes:function(){ return ler(); }, enviarTodos:enviarTodos };
})();
