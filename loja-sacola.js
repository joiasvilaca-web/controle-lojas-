/* Vilaça On Line — sacola e pagamento (bloco 4, R-269). Usado pela /loja. Fala só com a edge function online-checkout.
   Preço, estoque, frete e total vêm SEMPRE do servidor; aqui só se guarda "qual peça e quantas" no aparelho. */
(function(){
  var API = window.SUPABASE_URL + '/functions/v1/online-checkout';
  function aparelho(){ try { var a = localStorage.getItem('vilaca_aparelho'); if (!a) { a = 'ap_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); localStorage.setItem('vilaca_aparelho', a); } return a; } catch(e) { return ''; } }   // R-417
  var CHAVE = 'vilaca_sacola_v1';
  var FORCADO = null;   // /live: a compra é de UMA peça só (não mexe na sacola da loja)
  function ler(){ if(FORCADO) return FORCADO.slice(); try { var v = JSON.parse(localStorage.getItem(CHAVE) || '[]'); return Array.isArray(v) ? v.filter(function(x){ return x && x.id && x.qtd > 0; }).slice(0, 10) : []; } catch(e){ return []; } }
  // R-274: quem indicou (?de=cliente ou ?de=cartao:<apelido>) — guardado só nesta aba (sessionStorage), nunca em cookie
  var DE = 'vilaca_de_v1';
  (function(){ try { var d = (new URLSearchParams(location.search).get('de') || '').toLowerCase(); if(/^(cliente|cartao:[a-z0-9-]{1,40})$/.test(d)) sessionStorage.setItem(DE, d); } catch(e){} })();
  function indicacao(){ try { return sessionStorage.getItem(DE) || ''; } catch(e){ return ''; } }
  function gravar(v){ if(FORCADO) return; try { localStorage.setItem(CHAVE, JSON.stringify(v)); } catch(e){} }
  function chamar(op, dados){
    return fetch(API, { method:'POST', headers:{ 'Content-Type':'application/json', apikey: window.SUPABASE_ANON_KEY, Authorization:'Bearer '+window.SUPABASE_ANON_KEY }, body: JSON.stringify(Object.assign({ op: op }, dados||{})) }).then(function(r){ return r.json(); });
  }
  var S = {
    itens: ler,
    qtd: function(){ return ler().reduce(function(a, x){ return a + x.qtd; }, 0); },
    adicionar: function(id, variacao){ variacao = variacao || ''; var v = ler(), x = v.find(function(i){ return i.id === id && (i.v || '') === variacao; }); if(x) x.qtd = Math.min(5, x.qtd + 1); else if(v.length < 10) v.push({ id:id, qtd:1, v:variacao }); gravar(v); },   // R-324: linha = peça + variação
    remover: function(id, variacao){ gravar(ler().filter(function(i){ return i.id !== id || (variacao !== undefined && (i.v || '') !== (variacao || '')); })); },
    limpar: function(){ gravar([]); }
  };
  var fpFeito = false;
  function carregarFp(){ if(fpFeito) return; fpFeito = true; var s = document.createElement('script'); s.src = 'https://static.traycheckout.com.br/js/finger_print.js'; s.onload = function(){ try { if(window.yapay && window.yapay.FingerPrint) window.yapay.FingerPrint({}); } catch(x){} }; document.head.appendChild(s); }
  function fp(){ try { var e = document.querySelector('[name="finger_print"],#finger_print,[name="transaction[finger_print]"]'); return e ? e.value : ''; } catch(x){ return ''; } }
  function bandeira(n){ n = String(n).replace(/\D/g,''); if(/^4/.test(n)) return 'visa'; if(/^(5[1-5]|2[2-7])/.test(n)) return 'mastercard'; if(/^3[47]/.test(n)) return 'american_express'; if(/^(4011|4312|4389|4514|4576|5041|5066|5067|509|6277|6362|6363|650|6516|6550)/.test(n)) return 'elo'; if(/^(606282|3841)/.test(n)) return 'hipercard'; return ''; }

  // abre a tela da sacola dentro de `app`. H = { h, brl, mensagem }
  S.abrir = function(app, H){
    var h = H.h, brl = H.brl; if(H.live) FORCADO = [{ id:H.live, qtd:1 }]; var VOLTA = H.live ? '/live' : '/loja'; var st = { rotulo:'Finalizar compra', dados:null, frete:null, entregas:{}, metodo:'pix', misto:'separar', resultado:null, ocupado:false };
    // R-278: máscara (00) 00000-0000 (celular) ou (00) 0000-0000 (fixo); o servidor segue recebendo só os dígitos
    function mascaraTel(t){ var d = String(t||'').replace(/\D/g,''); if(d.indexOf('55') === 0 && d.length > 11) d = d.slice(2); d = d.slice(0,11); if(!d) return ''; if(d.length <= 2) return '(' + d; if(d.length <= 6) return '(' + d.slice(0,2) + ') ' + d.slice(2); if(d.length <= 10) return '(' + d.slice(0,2) + ') ' + d.slice(2,6) + '-' + d.slice(6); return '(' + d.slice(0,2) + ') ' + d.slice(2,7) + '-' + d.slice(7); }
    S.mascaraTel = mascaraTel;
    document.addEventListener('input', function(ev){ var t = ev.target; if(!t) return;
      if(t.id === 'cTel'){ var m = mascaraTel(t.value); if(m !== t.value) t.value = m; }
      else if(t.id === 'cCpf'){ var c = t.value.replace(/\D/g,'').slice(0,11); var mc = c.replace(/^(\d{3})(\d)/,'$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/,'$1.$2.$3').replace(/\.(\d{3})(\d)/,'.$1-$2'); if(mc !== t.value) t.value = mc; }   // R-287
      else if(t.id === 'eCep'){ var e = t.value.replace(/\D/g,'').slice(0,8); var me = e.length > 5 ? e.slice(0,5) + '-' + e.slice(5) : e; if(me !== t.value) t.value = me; } });
    var AUTO = { cNomeC:'name', cMail:'email', cTel:'tel', eCep:'postal-code', eRua:'address-line1', eNum:'address-line2', eBai:'address-level3', eCid:'address-level2', eUf:'address-level1' };   // R-287: o navegador preenche sozinho
    function campo(rot, id, attrs){ var i = h('input', Object.assign({ id:id, class:'cp', autocomplete: AUTO[id] || 'off' }, attrs||{})); return h('label', { class:'lb' }, [ rot, i ]); }
    function v(id){ var e = document.getElementById(id); return e ? e.value.trim() : ''; }
    function erro(t){ var e = document.getElementById('sacErro'); if(e){ e.textContent = t || ''; e.style.display = t ? 'block' : 'none'; if(t) e.scrollIntoView({ block:'center' }); }   /* 16/12: o aviso nascia escondido e nunca aparecia */ }
    function itensReq(){ return ler().map(function(x){ return { id:x.id, qtd:x.qtd, variacao:x.v || '' }; }); }

    function desenhar(){
      var itens = ler();
      if(!itens.length){ H.mensagem('Sua sacola está vazia', 'Escolha uma joia na loja.'); app.appendChild(h('a', { class:'voltar', href:'/loja', text:'← Voltar à loja' })); return; }
      app.replaceChildren(h('div', { class:'msg' }, [ h('div', { text:'Atualizando a sacola…' }) ]));
      chamar('sacola', { itens:itensReq(), misto:st.misto }).then(function(r){
        if(r.ligada === false){ H.mensagem('Loja em breve', 'Estamos preparando uma novidade para você.'); return; }
        if(r.error){ H.mensagem('Não foi possível agora', r.error); return; }
        montar(r);
      }).catch(function(){ H.mensagem('Loja indisponível no momento', 'Tente de novo em instantes.'); });
    }

    function montar(r){
      var raiz = h('div', { class:'sac' });
      raiz.appendChild(h('a', { class:'voltar', href:VOLTA, text: H.live ? '← Voltar à live' : '← Continuar comprando' }));
      st.rotulo = r.fila ? 'Entrar na fila' : 'Finalizar compra';
      if(r.fila) raiz.appendChild(h('div', { class:'aviso' }, [ 'Esta peça está sendo paga por outra pessoa. Preencha tudo e entre na fila: quando chegar a sua vez, o Pix aparece aqui e você tem 5 minutos para pagar. Na fila é só Pix.' ]));
      raiz.appendChild(h('div', { class:'tit', text:'Sua sacola' }));
      (r.problemas||[]).forEach(function(pr){ raiz.appendChild(h('div', { class:'aviso erro' }, [ pr.erro + ' ', h('button', { type:'button', class:'x', text:'Tirar da sacola', onclick:function(){ S.remover(pr.id); desenhar(); } }) ])); });
      r.grupos.forEach(function(g){
        var bloco = h('div', { class:'grp' }, [ h('div', { class:'grp-t', text:'Enviado por ' + g.lojaNome + (g.producao ? ' · feita para você' : '') }) ]);
        g.linhas.forEach(function(l){
          bloco.appendChild(h('div', { class:'lin' }, [ h('div', { class:'lin-f' }, [ l.foto && l.foto.indexOf('https://')===0 ? h('img', { src:l.foto, alt:'' }) : '◆' ]),
            h('div', { class:'lin-i' }, [ h('div', { text:l.nome }), h('div', { class:'parc', text:l.quantidade + ' × ' + brl(l.preco) + (l.entrega==='producao' ? ' · pronta a partir de ' + l.prazoMinDias + ' dias' : '') }) ]),
            h('button', { type:'button', class:'x', text:'Tirar', onclick:function(){ S.remover(l.produtoId, l.variacao || ''); desenhar(); } }) ]));
        });
        bloco.appendChild(h('div', { class:'parc', text:'Subtotal ' + brl(g.subtotal) }));
        raiz.appendChild(bloco);
      });
      if(!r.grupos.length || (r.erros||[]).length){
        if((r.erros||[]).length) raiz.appendChild(h('div', { class:'aviso', text:'Tire da sacola as peças com aviso para continuar.' }));
        app.replaceChildren(raiz); return;
      }
      st.grupos = r.grupos; st.parcelasMax = r.parcelasMax;
      if(r.misto){ raiz.appendChild(h('div', { class:'aviso' }, [ 'Sua sacola tem peça pronta e peça feita para você da mesma loja. ',
        h('label', { class:'lb ck' }, [ h('input', { type:'checkbox', id:'juntar', checked: st.misto==='juntar' ? 'checked' : null, onclick:function(ev){ st.misto = ev.target.checked ? 'juntar' : 'separar'; st.frete = null; desenhar(); } }), ' Receber tudo junto (um frete só, quando a peça de produção ficar pronta)' ]) ])); }
      // dados
      raiz.appendChild(h('div', { class:'tit', text:'Seus dados' }));
      var d = st.dados || {};
      var f1 = h('div', { class:'form' }, [ campo('Nome e sobrenome','cNomeC',{ value:d.nome||'' }), campo('CPF','cCpf',{ inputmode:'numeric', value:d.cpf||'' }), campo('E-mail','cMail',{ type:'email', value:d.email||'' }), campo('Celular com DDD','cTel',{ inputmode:'tel', placeholder:'(00) 00000-0000', maxlength:'15', value:mascaraTel(d.telefone||'') }) ]);
      raiz.appendChild(f1);
      // pagamento (antes da entrega: define se a retirada aparece)
      raiz.appendChild(h('div', { class:'tit', text:'Pagamento' }));
      var tot = r.subtotal;
      var pg = h('div', { class:'form' }, [
        h('label', { class:'lb ck' }, [ h('input', { type:'radio', name:'met', value:'pix', checked: st.metodo==='pix' ? 'checked' : null, onclick:function(){ st.metodo='pix'; trocaMetodo(); } }), ' Pix — melhor preço' ]),
        h('label', { class:'lb ck', style: H.live ? 'display:none' : null }, [ h('input', { type:'radio', name:'met', value:'cartao', checked: st.metodo==='cartao' ? 'checked' : null, onclick:function(){ st.metodo='cartao'; trocaMetodo(); } }), ' Cartão em até ' + r.parcelasMax + 'x' ]),
        h('div', { id:'boxCartao', class:'form', style:'display:' + (st.metodo==='cartao' ? 'block' : 'none') }, [ h('p', { id:'avisoCartao', text:'No cartão: só cartão no seu próprio nome (o mesmo de “Seus dados”). Cartão de outra pessoa? Pague por Pix.' }), campo('Número do cartão','kNum',{ inputmode:'numeric', autocomplete:'cc-number' }), campo('Nome como no cartão','kNome',{ autocomplete:'cc-name' }),
          campo('Validade (MM/AAAA)','kVal',{ placeholder:'MM/AAAA', autocomplete:'cc-exp' }), campo('CVV','kCvv',{ inputmode:'numeric', autocomplete:'cc-csc' }),
          h('label', { class:'lb' }, [ 'Parcelas', h('select', { id:'kParc', class:'cp' }, Array.apply(null, { length: r.parcelasMax }).map(function(_, i){ return h('option', { value:String(i+1), text:(i+1)+'x' }); })) ]) ]) ]);
      raiz.appendChild(pg);
      // entrega
      raiz.appendChild(h('div', { class:'tit', text:'Entrega' }));
      var e = st.end || {};
      var f2 = h('div', { class:'form' }, [ campo('CEP','eCep',{ inputmode:'numeric', value:e.cep||'' }), campo('Rua','eRua',{ value:e.logradouro||'' }), campo('Número','eNum',{ value:e.numero||'' }), campo('Complemento','eCompl',{ value:e.complemento||'' }), campo('Bairro','eBai',{ value:e.bairro||'' }), campo('Cidade','eCid',{ value:e.cidade||'' }), campo('UF','eUf',{ maxlength:'2', value:e.uf||'' }),
        h('button', { type:'button', class:'bt sec', text:'Calcular frete', onclick:calcFrete }), h('div', { id:'fretes' }) ]);
      raiz.appendChild(f2);
      raiz.appendChild(h('div', { class:'tot', id:'totais' }));
      raiz.appendChild(h('div', { class:'aviso erro', id:'sacErro', style:'display:none' }));
      raiz.appendChild(h('button', { type:'button', class:'bt', id:'btFim', text:st.rotulo, onclick:finalizar }));
      app.replaceChildren(raiz); carregarFp();
      var cep = document.getElementById('eCep');
      cep.addEventListener('blur', function(){ var c = cep.value.replace(/\D/g,''); if(c.length===8) fetch('https://viacep.com.br/ws/'+c+'/json/').then(function(x){ return x.json(); }).then(function(j){ if(j && !j.erro){ document.getElementById('eRua').value = j.logradouro||''; document.getElementById('eBai').value = j.bairro||''; document.getElementById('eCid').value = j.localidade||''; document.getElementById('eUf').value = j.uf||''; var nm = document.getElementById('eNum'); if(nm && !nm.value) nm.focus(); calcFrete(); } }).catch(function(){}); });
      pintarFretes(); totais();
    }
    function trocaMetodo(){ document.getElementById('boxCartao').style.display = st.metodo==='cartao' ? 'block' : 'none'; pintarFretes(); totais(); }
    function lerEnd(){ return { cep:v('eCep'), logradouro:v('eRua'), numero:v('eNum'), complemento:v('eCompl'), bairro:v('eBai'), cidade:v('eCid'), uf:v('eUf') }; }
    function calcFrete(){
      erro(''); var end = lerEnd(); st.end = end; st.frete = null;
      if(end.cep.replace(/\D/g,'').length !== 8){ erro('Informe o CEP.'); return; }
      document.getElementById('fretes').textContent = 'Calculando o frete…';
      chamar('frete', { itens:itensReq(), cep:end.cep, misto:st.misto }).then(function(r){
        if(r.error){ document.getElementById('fretes').textContent = ''; erro(r.error); return; }
        st.frete = r.grupos; st.entregas = {}; pintarFretes(); totais();
      }).catch(function(){ erro('Não foi possível calcular o frete agora.'); });
    }
    function pintarFretes(){
      var box = document.getElementById('fretes'); if(!box) return; box.replaceChildren();
      (st.grupos||[]).forEach(function(g){
        var fr = (st.frete||[]).find(function(x){ return x.chave === g.chave; });
        var bl = h('div', { class:'grp' }, [ h('div', { class:'grp-t', text:g.lojaNome + (g.producao ? ' (feita para você)' : '') }) ]);
        if(g.retiradaOk && st.metodo === 'pix') bl.appendChild(h('label', { class:'lb ck' }, [ h('input', { type:'radio', name:'ent_'+g.chave, onclick:function(){ st.entregas[g.chave] = { tipo:'retirada' }; totais(); } }), ' Retirar na loja (grátis) — só com Pix' ]));
        if(fr) fr.servicos.forEach(function(s){ bl.appendChild(h('label', { class:'lb ck' }, [ h('input', { type:'radio', name:'ent_'+g.chave, checked: (st.entregas[g.chave]||{}).codigo === s.codigo ? 'checked' : null, onclick:function(){ st.entregas[g.chave] = { tipo:'correios', codigo:s.codigo, valor:s.valor }; totais(); } }), ' ' + s.servico + ' — ' + (s.valor ? brl(s.valor) : 'frete grátis') + (s.prazoDias ? ' · ' + s.prazoDias + (s.prazoDias === 1 ? ' dia útil' : ' dias úteis') : '') ])); });
        else if(!(g.retiradaOk && st.metodo === 'pix')) bl.appendChild(h('div', { class:'parc', text:'Informe o CEP e calcule o frete.' }));
        box.appendChild(bl);
      });
    }
    function totais(){
      var el = document.getElementById('totais'); if(!el) return; var sub = 0, fr = 0, falta = false;
      (st.grupos||[]).forEach(function(g){ sub += (st.metodo==='cartao' ? g.subtotalCartao : g.subtotal); var en = st.entregas[g.chave]; if(!en) falta = true; else if(en.tipo==='correios') fr += en.valor; });
      el.replaceChildren(h('div', { text:'Peças: ' + brl(sub) }), h('div', { text:'Frete: ' + (falta ? 'escolha a entrega' : brl(fr)) }), h('div', { class:'tot-v', text:'Total: ' + (falta ? '—' : brl(sub + fr)) }));
    }

    function finalizar(){
      if(st.ocupado) return; erro('');
      var cli = { nome:v('cNomeC'), cpf:v('cCpf'), email:v('cMail'), telefone:v('cTel') }; st.dados = cli; st.end = lerEnd();
      try { localStorage.setItem('vilaca_contato_v1', cli.email || cli.telefone || ''); } catch(e){}
      var telD = String(cli.telefone||'').replace(/\D/g,'').replace(/^55(\d{11})$/,'$1'); if(telD.length !== 11 || telD.charAt(2) !== '9'){ erro('Confira o celular: DDD + 9 + número (11 números), ex.: (32) 99999-9999.'); return; }   /* R-291 */
      var falta = (st.grupos||[]).some(function(g){ return !st.entregas[g.chave]; }); if(falta){ erro('Escolha a entrega de cada envio.'); return; }
      if(st.metodo === 'cartao' && (!v('kNum') || !v('kNome') || !v('kVal') || !v('kCvv'))){ erro('Confira os dados do cartão.'); return; }
      st.ocupado = true; var bt = document.getElementById('btFim'); bt.disabled = true; bt.textContent = 'Reservando suas peças…';
      var ent = {}; Object.keys(st.entregas).forEach(function(k){ ent[k] = { tipo:st.entregas[k].tipo, codigo:st.entregas[k].codigo }; });
      var rep0 = document.getElementById('sacRep'); if(rep0) rep0.remove();
      chamar('reservar', Object.assign({ itens:itensReq(), misto:st.misto, cliente:cli, endereco:st.end, entregas:ent, metodo:st.metodo, indicacao:indicacao() }, st.rep || {})).then(function(r){
        if(r.repetida){ st.ocupado = false; bt.disabled = false; bt.textContent = st.rotulo; avisoRepetida(r.repetida); return; }   /* R-379 */
        if(r.error){ st.ocupado = false; bt.disabled = false; bt.textContent = st.rotulo; erro(r.error); return; }
        if(r.fila){ st.ocupado = false; try { S.limpar(); } catch(e){} esperarVez(r.filaToken); return; }
        st.reserva = r; bt.textContent = 'Processando o pagamento…';
        var cartao = st.metodo === 'cartao' ? { numero:v('kNum'), nome:v('kNome'), validade:v('kVal'), cvv:v('kCvv'), bandeira:bandeira(v('kNum')) } : null;
        return chamar('pagar', { tokens:r.pedidos.map(function(p){ return p.token; }), metodo:st.metodo, parcelas:Number(v('kParc')||1), cartao:cartao, fingerprint:fp(), aparelho:aparelho() }).then(function(pg){
          st.ocupado = false; try { S.limpar(); } catch(e){} resultado(r, pg);
        });
      }).catch(function(){ st.ocupado = false; var b2 = document.getElementById('btFim'); if(b2){ b2.disabled = false; b2.textContent = st.rotulo; } erro('Não foi possível agora. Se o pagamento foi iniciado, confira "Meus pedidos" antes de tentar de novo.'); });
    }

    /* R-379: compra repetida — mesmo CPF e mesma peça nas últimas 24 h. Pedido em aberto: continua nele. Já pago: só segue se a cliente confirmar. */
    function avisoRepetida(x){
      var alvo = document.getElementById('sacErro'); if(!alvo) return; var n = String(x.numero);
      var link = x.origem === 'online' ? '/conta?pedido=' + encodeURIComponent(x.numero) : (x.token ? '/promocao?pedido=' + encodeURIComponent(x.token) : '');
      var hora = x.pagoEm ? new Date(x.pagoEm).toLocaleString('pt-BR', { dateStyle:'short', timeStyle:'short', timeZone:'America/Sao_Paulo' }) : '';
      var pago = x.tipo === 'pago';
      var box = h('div', { class:'aviso rep', id:'sacRep', role:'alert' }, [
        h('b', { text: pago ? 'Você já comprou esta peça' + (hora ? ' em ' + hora : '') + ' (pedido #' + n + ').' : 'Você já tem o pedido #' + n + ' com esta peça esperando pagamento.' }),
        h('div', { text: pago ? 'O pagamento foi aprovado. Não precisa pagar de novo.' : 'Continue por ele para não pagar duas vezes.' + (link ? '' : ' Use o link que você recebeu.') }),
        link ? h('a', { class:'bt', href:link, text: pago ? 'Ver meu pedido #' + n : 'Continuar o pedido #' + n }) : null,
        h('button', { type:'button', class:'bt sec', text: pago ? 'Quero comprar outra peça' : 'Fazer um pedido novo (o #' + n + ' será cancelado)', onclick:function(){ var k = {}; k[pago ? 'confirmarRepeticao' : 'novoPedido'] = true; st.rep = Object.assign({}, st.rep, k); box.remove(); finalizar(); } }) ].filter(Boolean));
      alvo.parentNode.insertBefore(box, alvo); box.scrollIntoView({ block:'center' });
    }
    function resultado(r, pg){
      try { localStorage.setItem('vilaca_pedidos_v1', JSON.stringify(r.pedidos.map(function(p){ return p.token; }))); } catch(e){}
      acompanhar(r.pedidos.map(function(p){ return p.token; }), pg);
    }
    function acompanhar(tokens, pg){
      var raiz = h('div', { class:'sac' }); app.replaceChildren(raiz);
      var porToken = {}; ((pg && pg.resultados) || []).forEach(function(x){ porToken[x.token] = x; });
      function pintar(lista){
        raiz.replaceChildren(h('div', { class:'tit', text:'Seu pedido' }));
        lista.forEach(function(p){
          var rp = porToken[p.token] || {}; var bloco = h('div', { class:'grp' }, [ h('div', { class:'grp-t', text:'Pedido #' + p.numero + ' · ' + p.lojaNome + ' · ' + brl(p.total) }) ]);
          if(p.pago){ bloco.appendChild(h('div', { class:'ok', text:'Pagamento confirmado!' })); if(p.envio && p.envio.producao) bloco.appendChild(h('div', { class:'aviso', text:'Sua peça será feita para você. Avisaremos quando ficar pronta.' })); if(p.envio && p.envio.codigoRetirada) bloco.appendChild(h('div', { class:'aviso' }, [ 'Código de retirada: ', h('b', { text:p.envio.codigoRetirada }) ])); bloco.appendChild(h('a', { class:'bt', href:'/conta?pedido=' + encodeURIComponent(p.numero), text:'Acompanhar minha compra' })); }
          else if(p.status === 'expirado' || p.status === 'cancelado'){ bloco.appendChild(h('div', { class:'aviso erro', text:'O tempo para pagar acabou e as peças voltaram à loja.' })); }
          else if(p.pix && (p.pix.copiaCola || p.pix.qrImagem)){
            bloco.appendChild(h('div', { class:'aviso', text:'Pague o Pix abaixo. A confirmação aparece aqui sozinha.' }));
            if(p.pix.qrImagem && p.pix.qrImagem.indexOf('https://')===0) bloco.appendChild(h('img', { src:p.pix.qrImagem, alt:'QR Code do Pix', class:'qr' }));
            if(p.pix.copiaCola){ bloco.appendChild(h('textarea', { class:'cp', readonly:'readonly', rows:'3', text:p.pix.copiaCola })); bloco.appendChild(h('button', { type:'button', class:'bt sec', text:'Copiar código Pix', onclick:function(ev){ try { navigator.clipboard.writeText(p.pix.copiaCola); ev.target.textContent = 'Copiado!'; } catch(e){} } })); }
            if(p.expiraEm) bloco.appendChild(h('div', { class:'parc', text:'Vale até ' + new Date(p.expiraEm).toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' }) }));
          } else if(p.emAnalise){ bloco.appendChild(h('div', { class:'aviso', text:'Seu cartão está em análise. Aguarde a confirmação nesta tela — não pague de novo.' })); }
          else if(p.recusado || rp.error){ bloco.appendChild(h('div', { class:'aviso erro', text:rp.error || 'O cartão foi recusado. Tente outro cartão ou o Pix.' })); }
          raiz.appendChild(bloco);
        });
        raiz.appendChild(h('a', { class:'voltar', href:'/loja', text:'← Voltar à loja' }));
      }
      var vivo = true, viuPendente = !!pg, indo = false;   // R-277: só vai sozinho para Minha conta quando acabou de pagar
      function ciclo(){
        chamar('status', { tokens:tokens }).then(function(s){
          var lista = (s.pedidos||[]).filter(function(p){ return !p.error; }); pintar(lista);
          var pendente = lista.some(function(p){ return !p.pago && p.status !== 'expirado' && p.status !== 'cancelado'; });
          if(pendente) viuPendente = true;
          if(!pendente && viuPendente && !indo && lista.some(function(p){ return p.pago; })){ indo = true; var pago = lista.filter(function(p){ return p.pago; })[0]; setTimeout(function(){ location.href = '/conta?pedido=' + encodeURIComponent(pago.numero); }, 2500); }
          if(vivo && pendente) setTimeout(ciclo, 6000);
        }).catch(function(){ if(vivo) setTimeout(ciclo, 10000); });
      }
      ciclo();
    }
    // ---- R-271 fila da live: parada no Finalizar até chegar a vez; o aviso é SÓ na tela (som e vibração), nada é enviado à cliente ----
    function lerFila(){ try { return JSON.parse(localStorage.getItem('vilaca_fila_v1') || 'null'); } catch(e){ return null; } }
    function gravarFila(t){ try { if(t) localStorage.setItem('vilaca_fila_v1', JSON.stringify({ token:t, em:Date.now() })); else localStorage.removeItem('vilaca_fila_v1'); } catch(e){} }
    function apito(){ try { var C = window.AudioContext || window.webkitAudioContext; var c = new C(); [0, 0.25, 0.5].forEach(function(d){ var o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.value = 0.2; o.connect(g); g.connect(c.destination); o.start(c.currentTime + d); o.stop(c.currentTime + d + 0.15); }); } catch(e){} try { if(navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch(e){} }
    function esperarVez(token){
      gravarFila(token); var raiz = h('div', { class:'sac' }); app.replaceChildren(raiz); var vivo = true, pagou = false;
      function fim(titulo, texto){ vivo = false; gravarFila(null); raiz.replaceChildren(h('div', { class:'tit', text:titulo }), h('div', { class:'aviso erro', text:texto }), h('a', { class:'voltar', href:'/live', text:'← Voltar à live' })); }
      function pintar(s){
        raiz.replaceChildren(h('div', { class:'tit', text:'Você está na fila' }),
          h('div', { class:'grp' }, [ h('div', { class:'grp-t', text:'Sua posição: ' + (s.posicao || 1) + 'ª' }), h('div', { class:'parc', text:'Seus dados já estão preenchidos. Quando chegar a sua vez, o Pix aparece aqui sozinho e você tem 5 minutos para pagar. Deixe esta tela aberta.' }) ]),
          h('button', { type:'button', class:'bt sec', text:'Sair da fila', onclick:function(){ vivo = false; chamar('filaSair', { token:token }).then(function(){ gravarFila(null); location.href = '/live'; }); } }));
      }
      function ciclo(){
        if(!vivo) return;
        chamar('fila', { token:token }).then(function(s){
          if(s.status === 'nao_achei'){ fim('Fila encerrada', 'Não encontramos esta fila.'); return; }
          if(s.status === 'aguardando' || s.status === 'processando'){ pintar(s); setTimeout(ciclo, 4000); return; }
          if(s.status === 'na_vez'){
            if(pagou) return; pagou = true; apito(); try { localStorage.setItem('vilaca_pedidos_v1', JSON.stringify(s.tokens)); } catch(e){}
            raiz.replaceChildren(h('div', { class:'tit', text:'Chegou a sua vez!' }), h('div', { class:'ok', text:'Gerando o seu Pix…' }));
            chamar('status', { tokens:s.tokens }).then(function(sp){
              if((sp.pedidos||[]).some(function(p){ return p.pix || p.pago; })){ gravarFila(null); vivo = false; acompanhar(s.tokens, null); return; }
              return chamar('pagar', { tokens:s.tokens, metodo:'pix', parcelas:1, cartao:null, fingerprint:fp() }).then(function(pg){ gravarFila(null); vivo = false; acompanhar(s.tokens, pg); });
            }).catch(function(){ pagou = false; setTimeout(ciclo, 3000); });
            return;
          }
          if(s.status === 'pago'){ vivo = false; gravarFila(null); S.abrirPedidos(); return; }
          if(s.status === 'perdeu'){ fim('Sua vez passou', s.erro || 'Não foi possível reservar a peça para você.'); return; }
          fim('Fila encerrada', s.erro || 'Você saiu da fila.');
        }).catch(function(){ if(vivo) setTimeout(ciclo, 6000); });
      }
      ciclo();
    }
    // volta para os pedidos feitos neste aparelho
    S.abrirPedidos = function(){ var t = []; try { t = JSON.parse(localStorage.getItem('vilaca_pedidos_v1') || '[]'); } catch(e){} if(!t.length){ H.mensagem('Nenhum pedido neste aparelho', ''); return; } acompanhar(t, null); };
    if(H.pedidos){ S.abrirPedidos(); return; }
    if(H.retomarFila){ var fl = lerFila(); if(fl && fl.token){ esperarVez(fl.token); return; } }
    desenhar();
  };
  S.temFila = function(){ try { var f = JSON.parse(localStorage.getItem('vilaca_fila_v1') || 'null'); return !!(f && f.token && Date.now() - f.em < 3 * 3600e3); } catch(e){ return false; } };
  window.Sacola = S;
})();
