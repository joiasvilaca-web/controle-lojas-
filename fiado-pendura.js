/* R-384 (18/12, Felipe) — FIADO / PENDURA com autorização da gerência ou diretoria, à distância.
 *  - FiadoPendura.pedir({ gateway, registroId, lojaId, viaTipo:'venda'|'pedido', viaCodigo, valor, valorFixo, cliente, telefone, vendedora, formas })
 *      R-385: + totalVenda; a vendedora escolhe QUEM libera (lista do servidor: op fiadoAprovadores) e só essa pessoa recebe o pedido
 *      (na tela dela e no WhatsApp). Gerente/diretora da loja não escolhe: o pedido dela já sai liberado.
 *      Abre a tela: valor, forma de pagamento prevista, nº de parcelas e 1º vencimento. "Solicitar autorização" manda o pedido
 *      (op fiadoAutPedir); a tela espera a resposta. Sim → resolve { id, respondidoPor, plano }. Não → null (o fiado não passa).
 *      Sem resposta em 15 min o pedido vence: "Pedir de novo".
 *  - FiadoPendura.vigiar({ gateway, gestao }) — no app (index.html): a gestão vê o pedido na tela ao abrir e responde Sim/Não;
 *      todos veem o aviso de parcela em atraso (2+ dias) das penduras que venderam ou liberaram.
 *  O servidor (db-gateway) confere tudo de novo ao gravar a via; esta tela é só o caminho.
 */
(function(){
  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  function brl(v){ return 'R$ ' + (Number(v)||0).toFixed(2).replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,'.'); }
  function r2(n){ return Math.round((Number(n)||0)*100)/100; }
  function dataBR(iso){ var p = String(iso||'').split('-'); return p.length===3 ? p[2]+'/'+p[1]+'/'+p[0] : iso; }
  function hojeISO(){ return new Date(Date.now()-3*3600000).toISOString().slice(0,10); }
  function maisDias(iso, d){ var t = new Date(iso+'T12:00:00Z'); t.setUTCDate(t.getUTCDate()+d); return t.toISOString().slice(0,10); }
  function maisMeses(iso, m){
    var p = iso.split('-').map(Number), y = p[0], mo = p[1]-1+m, d = p[2];
    y += Math.floor(mo/12); mo = ((mo%12)+12)%12;
    var ult = new Date(Date.UTC(y, mo+1, 0)).getUTCDate();
    return y + '-' + String(mo+1).padStart(2,'0') + '-' + String(Math.min(d, ult)).padStart(2,'0');
  }
  /** Divide o valor em n parcelas mensais (centavos na última), a partir do 1º vencimento. */
  function plano(valor, n, primeiro){
    valor = r2(valor); n = Math.max(1, Math.min(12, parseInt(n,10)||1));
    var base = Math.floor(valor*100/n)/100, out = [], soma = 0;
    for(var i=0;i<n;i++){ var v = i===n-1 ? r2(valor-soma) : base; soma = r2(soma+v); out.push({ n:i+1, valor:v, vence: maisMeses(primeiro, i) }); }
    return out;
  }
  function css(){
    if(document.getElementById('fpCss')) return;
    var s = document.createElement('style'); s.id = 'fpCss';
    s.textContent = '.fp-fundo{position:fixed;inset:0;background:rgba(10,20,30,.45);display:flex;align-items:center;justify-content:center;z-index:99999;padding:16px;}'
      + '.fp-caixa{background:var(--surface,#fff);color:var(--ink,#111);border-radius:14px;max-width:440px;width:100%;max-height:92vh;overflow:auto;padding:20px;box-shadow:0 12px 40px rgba(0,0,0,.25);font-family:inherit;}'
      + '.fp-caixa h3{margin:0 0 6px;font-size:17px;} .fp-caixa p{margin:0 0 12px;font-size:13.5px;color:var(--ink-soft,#445);line-height:1.45;}'
      + '.fp-grade{display:grid;grid-template-columns:1fr 1fr;gap:10px;} .fp-grade label{display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;color:var(--ink-soft,#445);} .fp-grade .fp-largo{grid-column:1/-1;}'
      + '.fp-caixa input,.fp-caixa select{width:100%;box-sizing:border-box;min-height:42px;border:1px solid var(--line-strong,#bbb);border-radius:10px;padding:0 10px;font:inherit;background:var(--surface,#fff);color:inherit;}'
      + '.fp-parcelas{margin:12px 0 0;padding:8px 10px;border:1px solid var(--line,#ddd);border-radius:10px;font-size:13px;line-height:1.6;max-height:150px;overflow:auto;}'
      + '.fp-erro{color:var(--danger,#b3261e);font-size:13px;font-weight:600;min-height:18px;margin-top:8px;}'
      + '.fp-espera{display:flex;align-items:center;gap:10px;padding:12px;border-radius:10px;background:var(--surface-2,#f4f1ea);font-size:14px;font-weight:600;}'
      + '.fp-ponto{width:12px;height:12px;border-radius:50%;background:var(--t-primary-strong,#1f5f7a);animation:fpPulso 1.1s ease-in-out infinite;flex:none;}'
      + '@keyframes fpPulso{0%,100%{opacity:.25}50%{opacity:1}} @media (prefers-reduced-motion:reduce){.fp-ponto{animation:none}}'
      + '.fp-acoes{display:flex;gap:8px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap;} .fp-acoes button{min-height:42px;padding:0 16px;border-radius:10px;font:inherit;font-weight:600;cursor:pointer;border:1px solid var(--line-strong,#bbb);background:var(--surface,#fff);color:inherit;}'
      + '.fp-acoes .fp-ok{background:var(--t-primary-strong,#1f5f7a);border-color:var(--t-primary-strong,#1f5f7a);color:#fff;} .fp-acoes .fp-nao{background:var(--danger,#b3261e);border-color:var(--danger,#b3261e);color:#fff;} .fp-acoes button:disabled{opacity:.6;cursor:default;}'
      + '.fp-aviso{position:fixed;right:16px;bottom:16px;z-index:99998;max-width:380px;background:var(--surface,#fff);color:var(--ink,#111);border-left:5px solid var(--danger,#b3261e);border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.22);padding:14px 16px;font-size:13.5px;line-height:1.45;}'
      + '.fp-aviso b{display:block;font-size:14.5px;margin-bottom:4px;} .fp-aviso ul{margin:6px 0 8px;padding-left:18px;} .fp-aviso button{min-height:36px;padding:0 14px;border-radius:9px;border:1px solid var(--line-strong,#bbb);background:var(--surface,#fff);font:inherit;font-weight:600;cursor:pointer;}';
    document.head.appendChild(s);
  }
  function abrirCaixa(html, rotulo){
    css();
    var fundo = document.createElement('div'); fundo.className = 'fp-fundo';
    fundo.innerHTML = '<div class="fp-caixa" role="dialog" aria-modal="true" aria-label="' + esc(rotulo) + '">' + html + '</div>';
    document.body.appendChild(fundo);
    return fundo;
  }

  function pedir(o){
    o = o || {};
    var formas = (o.formas || []).filter(Boolean);
    if(!formas.length) formas = ['Dinheiro','Pix','Cartão'];
    return new Promise(function(resolve){
      var fundo = null, timer = null, encerrado = false, aprovadorEscolhido = '', aprovadorNome = '', listaAprov = null;
      function fim(v){ if(encerrado) return; encerrado = true; if(timer) clearTimeout(timer); if(fundo) fundo.remove(); resolve(v); }
      function formulario(msgErro){
        if(fundo) fundo.remove();
        var primeiro = maisDias(hojeISO(), 30);
        fundo = abrirCaixa('<h3>' + (o.viaTipo==='pedido' ? 'Pendurar saldo — autorização' : 'Fiado — autorização') + '</h3>'
          + '<p>' + esc(o.cliente||'Cliente') + (o.viaCodigo ? ' · ' + esc(o.viaCodigo) : '') + '. O fiado só passa se a gerência ou a diretoria responder <b>Sim</b> (na tela dela ou no WhatsApp). O cliente recebe aviso no WhatsApp no dia de cada parcela.</p>'
          + '<div class="fp-grade">'
          + '<label>Valor que fica em aberto<input type="number" step="0.01" min="0.01" class="fp-valor" value="' + r2(o.valor).toFixed(2) + '"' + (o.valorFixo ? ' readonly' : '') + '></label>'
          + '<label>Parcelas<select class="fp-n">' + [1,2,3,4,5,6,7,8,9,10,11,12].map(function(n){ return '<option value="'+n+'">'+n+'x</option>'; }).join('') + '</select></label>'
          + '<label>Forma de pagamento prevista<select class="fp-forma">' + formas.map(function(f){ return '<option>' + esc(f) + '</option>'; }).join('') + '</select></label>'
          + '<label>1º vencimento<input type="date" class="fp-venc" min="' + hojeISO() + '" value="' + primeiro + '"></label>'
          + '<label class="fp-aprov-l" style="grid-column:1/-1">Quem vai liberar<select class="fp-aprov"><option value="">Carregando…</option></select></label>'
          + '</div><div class="fp-parcelas" aria-live="polite"></div><div class="fp-erro" role="alert">' + esc(msgErro||'') + '</div>'
          + '<div class="fp-acoes"><button type="button" class="fp-sair">Voltar</button><button type="button" class="fp-ok">Solicitar autorização</button></div>', 'Autorização de fiado');
        var $ = function(c){ return fundo.querySelector(c); };
        function desenhar(){
          var v = r2($('.fp-valor').value), n = $('.fp-n').value, d = $('.fp-venc').value;
          if(!(v>0) || !d){ $('.fp-parcelas').innerHTML = '<span style="opacity:.7">Informe valor e vencimento.</span>'; return; }
          $('.fp-parcelas').innerHTML = plano(v, n, d).map(function(p){ return p.n + 'ª · ' + brl(p.valor) + ' · vence ' + dataBR(p.vence); }).join('<br>');
        }
        ['.fp-valor','.fp-n','.fp-venc'].forEach(function(c){ $(c).addEventListener('input', desenhar); $(c).addEventListener('change', desenhar); });
        desenhar();
        function montarAprov(r){
          var sel = $('.fp-aprov'); if(!sel) return;
          if(r && r.auto){ $('.fp-aprov-l').style.display = 'none'; return; }
          var lst = (r && r.data) || [];
          if(!lst.length){ sel.innerHTML = '<option value="">' + esc((r && r.error) || 'Nenhum aprovador cadastrado') + '</option>'; return; }
          sel.innerHTML = '<option value="">Escolha…</option>' + lst.map(function(a){ return '<option value="' + esc(a.id) + '">' + esc(a.nome) + ' — ' + (a.nivel==='diretoria' ? 'Diretoria' : 'Gerência') + '</option>'; }).join('');
          if(aprovadorEscolhido) sel.value = aprovadorEscolhido;
        }
        if(listaAprov) montarAprov(listaAprov);
        else Promise.resolve(o.gateway({ op:'fiadoAprovadores', params:{ lojaId:o.lojaId||'' } })).then(function(r){ if(r && r.ok) listaAprov = r; montarAprov(r); }, function(){ montarAprov({ error:'Sem conexão' }); });
        $('.fp-sair').onclick = function(){ fim(null); };
        fundo.addEventListener('keydown', function(e){ if(e.key==='Escape') fim(null); });
        $('.fp-ok').onclick = async function(){
          var v = r2($('.fp-valor').value), n = $('.fp-n').value, d = $('.fp-venc').value, f = $('.fp-forma').value;
          var erro = $('.fp-erro');
          if(!(v>0)){ erro.textContent = 'Informe o valor.'; return; }
          if(o.valorMax && v > r2(o.valorMax)+0.009){ erro.textContent = 'O valor passa do que falta pagar (' + brl(o.valorMax) + ').'; return; }
          if(!d || d < hojeISO()){ erro.textContent = 'O 1º vencimento não pode ser antes de hoje.'; return; }
          var selA = $('.fp-aprov'), precisaAprov = !(listaAprov && listaAprov.auto);
          if(precisaAprov && !(selA && selA.value)){ erro.textContent = 'Escolha quem vai liberar.'; return; }
          aprovadorEscolhido = precisaAprov ? selA.value : ''; aprovadorNome = precisaAprov ? String(selA.options[selA.selectedIndex].text).split(' — ')[0] : '';
          var parcelas = plano(v, n, d);
          this.disabled = true; this.textContent = 'Enviando…'; erro.textContent = '';
          var r = null;
          try{ r = await o.gateway({ op:'fiadoAutPedir', params:{ registroId:o.registroId, lojaId:o.lojaId||'', viaTipo:o.viaTipo||'venda', viaCodigo:o.viaCodigo||'', valor:v, forma:f, parcelas:parcelas, cliente:o.cliente||'', telefone:o.telefone||'', vendedora:o.vendedora||'', totalVenda:r2(o.totalVenda)||0, aprovadorId:aprovadorEscolhido } }); }catch(e){ r = { error:'Sem conexão.' }; }
          if(!r || r.error || !r.ok){ this.disabled = false; this.textContent = 'Solicitar autorização'; erro.textContent = (r && r.error) || 'Não foi possível pedir agora.'; return; }
          var pl = { valor:v, forma:f, parcelas:parcelas };
          if(r.status==='aprovada'){ fim({ id:r.id, respondidoPor:r.respondidoPor||'', plano:pl }); return; }
          esperar(r.id, r.expiraEm, pl, r);
        };
      }
      function esperar(id, expiraEm, pl, rp){
        if(fundo) fundo.remove();
        var quem = (rp && rp.aprovador) || aprovadorNome || 'a gerência';
        var onde = rp && rp.whatsapp ? 'na tela e no WhatsApp de <b>' + esc(quem) + '</b>' : 'na tela de <b>' + esc(quem) + '</b>' + (rp && rp.whatsappErro ? ' (o WhatsApp não saiu agora: ' + esc(rp.whatsappErro) + ')' : '');
        fundo = abrirCaixa('<h3>Aguardando autorização</h3><p>O pedido apareceu ' + onde + '. Esta tela fecha sozinha quando responderem.</p>'
          + '<div class="fp-espera"><span class="fp-ponto" aria-hidden="true"></span><span class="fp-txt">Esperando resposta…</span></div>'
          + '<div class="fp-acoes"><button type="button" class="fp-sair">Desistir</button></div>', 'Aguardando autorização');
        fundo.querySelector('.fp-sair').onclick = function(){ fim(null); };
        var fimEm = Date.parse(expiraEm) || (Date.now()+15*60000);
        async function checar(){
          if(encerrado) return;
          var r = null;
          try{ r = await o.gateway({ op:'fiadoAutStatus', params:{ id:id } }); }catch(e){}
          if(encerrado) return;
          var st = r && r.status;
          if(st==='aprovada'){ fim({ id:id, respondidoPor:r.respondidoPor||'', plano:pl }); return; }
          if(st==='recusada'){ final('Fiado recusado', (r.respondidoPor ? r.respondidoPor + ' respondeu Não.' : 'A gerência respondeu Não.') + ' O fiado não passa: receba o pagamento.', false); return; }
          if(st==='vencida' || st==='substituida' || Date.now() > fimEm + 5000){ final('Ninguém respondeu', 'O pedido venceu (15 minutos sem resposta). Peça de novo.', true); return; }
          var resta = Math.max(0, Math.round((fimEm-Date.now())/1000));
          var t = fundo && fundo.querySelector('.fp-txt'); if(t) t.textContent = 'Esperando resposta… vence em ' + Math.floor(resta/60) + ':' + String(resta%60).padStart(2,'0');
          timer = setTimeout(checar, 3000);
        }
        timer = setTimeout(checar, 1500);
      }
      function final(titulo, texto, deNovo){
        if(fundo) fundo.remove();
        fundo = abrirCaixa('<h3>' + esc(titulo) + '</h3><p>' + esc(texto) + '</p><div class="fp-acoes"><button type="button" class="fp-sair">Fechar</button>' + (deNovo ? '<button type="button" class="fp-ok">Pedir de novo</button>' : '') + '</div>', titulo);
        fundo.querySelector('.fp-sair').onclick = function(){ fim(null); };
        var b = fundo.querySelector('.fp-ok'); if(b) b.onclick = function(){ formulario(''); };
      }
      formulario('');
    });
  }

  /* ── no app: pedidos para a gestão responder + avisos de atraso ── */
  var vistos = {}, abertoId = null, avisoFechado = false, estado = { gestao:false };
  function vigiar(o){
    o = o || {};
    if(!o.gateway) return;
    estado.gestao = !!o.gestao; avisoFechado = false;   // troca de usuário no mesmo aparelho: vale o perfil de agora
    if(window.__fpVigia) return;
    window.__fpVigia = true;
    async function pendentes(){
      if(!estado.gestao || abertoId || document.hidden) return;
      var r = null; try{ r = await o.gateway({ op:'fiadoAutPendentes' }); }catch(e){}
      var lista = (r && r.data) || [];
      var a = lista.find(function(x){ return !vistos[x.id]; });
      if(a) responder(a);
    }
    function responder(a){
      abertoId = a.id; vistos[a.id] = true;
      var d = a.detalhe || {};
      var parc = (d.parcelas||[]).map(function(p, i){ return (i+1) + 'ª ' + brl(p.valor) + ' em ' + dataBR(p.vence); }).join('<br>');
      var fundo = abrirCaixa('<h3>Liberar fiado?</h3>'
        + '<p><b>' + esc(a.solicitante_nome||'Vendedora') + '</b> pede para deixar <b>' + brl(d.valor) + '</b> em aberto para <b>' + esc(d.cliente||'') + '</b>'
        + ' (' + (d.viaTipo==='pedido' ? 'Pedido' : 'Venda') + (d.viaCodigo ? ' ' + esc(d.viaCodigo) : '') + '), com o produto entregue.</p>'
        + '<p>Forma prevista: <b>' + esc(d.forma||'') + '</b><br>' + parc + '</p>'
        + '<div class="fp-erro" role="alert"></div>'
        + '<div class="fp-acoes"><button type="button" class="fp-sair">Depois</button><button type="button" class="fp-nao">Não</button><button type="button" class="fp-ok">Sim, liberar</button></div>', 'Liberar fiado');
      function fechar(){ fundo.remove(); abertoId = null; }
      fundo.querySelector('.fp-sair').onclick = function(){ delete vistos[a.id]; fechar(); setTimeout(function(){ vistos[a.id] = false; }, 60000); };
      async function resp(sim, btn){
        btn.disabled = true;
        var r = null; try{ r = await o.gateway({ op:'fiadoAutResponder', params:{ id:a.id, sim:sim } }); }catch(e){}
        if(r && r.ok){ fechar(); if(typeof window.showToast==='function') window.showToast(sim ? 'Fiado liberado.' : 'Fiado recusado.'); setTimeout(pendentes, 500); return; }
        fundo.querySelector('.fp-erro').textContent = (r && (r.erro || r.error)) || 'Não foi possível responder. Tente de novo.';
        btn.disabled = false;
        if(r && r.erro) setTimeout(fechar, 2500);
      }
      fundo.querySelector('.fp-ok').onclick = function(){ resp(true, this); };
      fundo.querySelector('.fp-nao').onclick = function(){ resp(false, this); };
    }
    async function atrasos(){
      if(avisoFechado || document.getElementById('fpAviso')) return;
      var r = null; try{ r = await o.gateway({ op:'fiadoAvisos' }); }catch(e){}
      var lista = (r && r.data) || [];
      if(!lista.length) return;
      css();
      var div = document.createElement('div'); div.className = 'fp-aviso'; div.id = 'fpAviso'; div.setAttribute('role','alert');
      div.innerHTML = '<b>Fiado em atraso</b>Parcela não paga há 2 dias ou mais — o cliente está recebendo aviso diário no WhatsApp.'
        + '<ul>' + lista.slice(0,6).map(function(x){ return '<li>' + esc(x.cliente||'Cliente') + (x.via ? ' · ' + esc(x.via) : '') + ' — ' + brl(x.aberto) + ' em aberto, atrasado desde ' + dataBR(x.atrasoDesde) + '</li>'; }).join('') + '</ul>'
        + (lista.length>6 ? '<div>e mais ' + (lista.length-6) + '.</div>' : '') + 'Receba em Cadastro › Clientes › Fiado.<div style="margin-top:8px;text-align:right"><button type="button">Ciente</button></div>';
      document.body.appendChild(div);
      div.querySelector('button').onclick = function(){ avisoFechado = true; div.remove(); };
    }
    setTimeout(pendentes, 2500); setInterval(pendentes, 15000); document.addEventListener('visibilitychange', function(){ if(!document.hidden) pendentes(); });
    setTimeout(atrasos, 6000); setInterval(atrasos, 10*60000);
  }

  window.FiadoPendura = { pedir: pedir, vigiar: vigiar, plano: plano };
})();
