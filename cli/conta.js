/* Conta da cliente (R-270, R-344). Script próprio (a CSP da /conta bloqueia script inline). Só textContent; nada do Supabase Auth fica guardado. */
(function(){
  var API = window.SUPABASE_URL + '/functions/v1/online-conta';
  var CHAVE = 'vilaca_conta_v1', K_VER = 'vilaca_pkce_v', K_NON = 'vilaca_pkce_n';
  var app = document.getElementById('app');
  var brl = function(n){ return 'R$ ' + Number(n).toLocaleString('pt-BR',{ minimumFractionDigits:2, maximumFractionDigits:2 }); };
  var ROT = { reservado:'Aguardando pagamento', aguardando_pagamento:'Aguardando pagamento', pago:'Pago', conferido:'Pago', separado:'Separando sua joia', enviado:'Enviado', entregue:'Entregue', expirado:'Expirado', cancelado:'Cancelado' };
  var cfg = { whatsapp:false, google:false, cadastro:false };
  function chamar(op, dados){
    return fetch(API, { method:'POST', headers:{ 'Content-Type':'application/json', apikey: window.SUPABASE_ANON_KEY, Authorization:'Bearer '+window.SUPABASE_ANON_KEY }, body: JSON.stringify(Object.assign({ op: op }, dados||{})) }).then(function(r){ return r.json(); });
  }
  function h(tag, attrs, filhos){
    var e = document.createElement(tag);
    Object.keys(attrs||{}).forEach(function(k){ if(k==='class') e.className = attrs[k]; else if(k==='text') e.textContent = attrs[k]; else if(k==='onclick') e.addEventListener('click', attrs[k]); else if(attrs[k]!==null && attrs[k]!==undefined && attrs[k]!==false) e.setAttribute(k, attrs[k]); });
    (filhos||[]).forEach(function(f){ if(f) e.appendChild(typeof f==='string' ? document.createTextNode(f) : f); });
    return e;
  }
  function guardar(v){ try { if(v) localStorage.setItem(CHAVE, v); else localStorage.removeItem(CHAVE); } catch(e){} }
  function sessao(){ try { return localStorage.getItem(CHAVE) || ''; } catch(e){ return ''; } }
  function mensagem(t, s){ app.replaceChildren(h('div', { class:'msg' }, [ h('h2', { text:t }), s ? h('div', { text:s }) : null ])); }
  function msg(id, t, erro){ var e = document.getElementById(id); if(e){ e.textContent = t || ''; e.className = 'aviso' + (erro ? ' erro' : ''); e.style.display = t ? 'block' : 'none'; } }
  function val(id){ var e = document.getElementById(id); return e ? e.value.trim() : ''; }
  function ocupado(b, on, txt){ if(!b) return; b.disabled = on; if(txt !== undefined){ if(on) b.setAttribute('data-t', b.textContent); b.textContent = on ? txt : (b.getAttribute('data-t') || b.textContent); } }
  var falhou = function(id){ return function(){ msg(id, 'Não foi possível agora. Tente de novo.', true); }; };
  function aparelho(){ return (navigator.userAgent||'').slice(0,60); }
  function emNavegadorEmbutido(){ return /Instagram|FBAN|FBAV|FB_IAB|WhatsApp|Line\/|; wv\)/i.test(navigator.userAgent||''); }
  function mascaraTel(t){ var d = String(t||'').replace(/\D/g,''); if(d.indexOf('55') === 0 && d.length > 11) d = d.slice(2); d = d.slice(0,11); if(!d) return ''; if(d.length <= 2) return '(' + d; if(d.length <= 6) return '(' + d.slice(0,2) + ') ' + d.slice(2); if(d.length <= 10) return '(' + d.slice(0,2) + ') ' + d.slice(2,6) + '-' + d.slice(6); return '(' + d.slice(0,2) + ') ' + d.slice(2,7) + '-' + d.slice(7); }
  function mCpf(t){ var d = String(t||'').replace(/\D/g,'').slice(0,11); return d.replace(/^(\d{3})(\d)/,'$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/,'$1.$2.$3').replace(/\.(\d{3})(\d)/,'.$1-$2'); }
  document.addEventListener('input', function(ev){ var t = ev.target; if(!t) return;
    if(t.id === 'ctt' && /^[\d(]/.test(t.value)){ var m = mascaraTel(t.value); if(m !== t.value) t.value = m; }
    if(t.getAttribute && t.getAttribute('data-m') === 'tel'){ var m2 = mascaraTel(t.value); if(m2 !== t.value) t.value = m2; }
    if(t.getAttribute && t.getAttribute('data-m') === 'cpf'){ var m3 = mCpf(t.value); if(m3 !== t.value) t.value = m3; } });
  function tela(titulo, filhos){ app.replaceChildren(h('div', { class:'tit', text:titulo }), h('div', { class:'cx' }, filhos)); }

  /* ---------- Google: OAuth à mão com PKCE ---------- */
  function b64url(buf){ var s = ''; new Uint8Array(buf).forEach(function(b){ s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); }
  function aleat(n){ return b64url(crypto.getRandomValues(new Uint8Array(n)).buffer); }
  function googleIniciar(){
    var ver = aleat(32), non = aleat(16);
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver)).then(function(d){
      try { sessionStorage.setItem(K_VER, ver); sessionStorage.setItem(K_NON, non); } catch(e){ mensagem('Não foi possível entrar com o Google', 'Seu navegador bloqueou o armazenamento. Use outra forma de entrar.'); return; }
      var redir = (window.APP_URL || location.origin) + '/conta';
      location.href = window.SUPABASE_URL + '/auth/v1/authorize?provider=google&redirect_to=' + encodeURIComponent(redir) + '&code_challenge=' + b64url(d) + '&code_challenge_method=s256&scopes=' + encodeURIComponent('email profile');
    });
  }
  function googleVolta(){
    var q = new URLSearchParams(location.search); var code = q.get('code'), erro = q.get('error') || q.get('error_code');
    if(!code && !erro) return false;
    try { history.replaceState(null, '', location.pathname); } catch(e){}
    var ver = ''; try { ver = sessionStorage.getItem(K_VER) || ''; sessionStorage.removeItem(K_VER); sessionStorage.removeItem(K_NON); } catch(e){}
    if(erro || !code || !ver){ entradaMsg('Não foi possível entrar com o Google. Tente de novo ou use outra forma de entrar.'); return true; }
    app.replaceChildren(h('div', { class:'msg', text:'Entrando…' }));
    fetch(window.SUPABASE_URL + '/auth/v1/token?grant_type=pkce', { method:'POST', headers:{ 'Content-Type':'application/json', apikey: window.SUPABASE_ANON_KEY }, body: JSON.stringify({ auth_code: code, code_verifier: ver }) })
      .then(function(r){ return r.json(); })
      .then(function(j){ var t = j && j.access_token; if(!t) throw new Error('sem token'); return chamar('google', { token:t, aparelho:aparelho() }); })
      .then(googleResposta)
      .catch(function(){ entradaMsg('Não foi possível entrar com o Google. Tente de novo ou use outra forma de entrar.'); });
    return true;
  }
  function googleResposta(r){
    if(r.error){ entradaMsg(r.error); return; }
    if(r.sessao){ guardar(r.sessao); painel(); return; }
    if(r.etapa === 'codigo') telaCodigoGoogle(r.pend, r.texto);
    else if(r.etapa === 'escolher') telaEscolher(r.pend);
    else if(r.etapa === 'novo') telaNovo(r.pend, r.nome);
    else entradaMsg('Não foi possível entrar com o Google.');
  }
  function entradaMsg(t){ entrada(); msg('m0', t, true); }

  function telaNovo(pend, nome){
    var primeiro = String(nome||'').split(' ')[0];
    tela(primeiro ? 'Olá, ' + primeiro : 'Quase lá', [
      h('div', { class:'suave', text:'Não achamos uma conta com o e-mail do seu Google. Escolha uma opção.' }),
      h('div', { class:'cx-t', style:'margin-top:14px', text:'Já comprei na Vilaça' }),
      h('div', { class:'suave', text:'Informe o e-mail ou celular da sua compra. Enviamos um código para ele.' }),
      h('input', { id:'gv', class:'cp', autocomplete:'off', placeholder:'(00) 00000-0000 ou e-mail' }),
      h('div', { id:'m1', class:'aviso', style:'display:none' }),
      h('button', { class:'bt ouro', id:'b1', type:'button', text:'Enviar código', onclick:function(){
        var c = val('gv'); if(!c){ msg('m1','Informe o e-mail ou celular da compra.',true); return; } var b = document.getElementById('b1'); ocupado(b,true,'Enviando…');
        chamar('googleVincular', { pend:pend, contato:c }).then(function(r){ ocupado(b,false); if(r.error){ msg('m1', r.error, true); return; } telaCodigoGoogle(pend, r.texto); }).catch(function(){ ocupado(b,false); falhou('m1')(); });
      } }),
      h('div', { class:'cx-t', style:'margin-top:22px', text:'Sou nova aqui' }),
      h('label', { class:'lb' }, [ 'CPF', h('input', { id:'gc', class:'cp', inputmode:'numeric', 'data-m':'cpf', placeholder:'000.000.000-00' }) ]),
      h('label', { class:'lb' }, [ 'WhatsApp com DDD', h('input', { id:'gt', class:'cp', inputmode:'tel', 'data-m':'tel', placeholder:'(00) 00000-0000' }) ]),
      h('div', { id:'m3', class:'aviso', style:'display:none' }),
      h('button', { class:'bt sec', id:'b3', type:'button', text:'Criar minha conta', onclick:function(){
        var b = document.getElementById('b3'); ocupado(b,true,'Criando…');
        chamar('googleCadastro', { pend:pend, cpf:val('gc'), telefone:val('gt'), aparelho:aparelho() }).then(function(r){ ocupado(b,false); if(r.error){ msg('m3', r.error, true); return; } if(r.sessao){ guardar(r.sessao); painel(); } else telaCodigoGoogle(pend, r.texto); }).catch(function(){ ocupado(b,false); falhou('m3')(); });
      } }) ]);
  }
  function telaEscolher(pend){
    tela('Confirme o seu CPF', [
      h('div', { class:'suave', text:'Há mais de uma conta com o e-mail do seu Google. Informe o CPF da compra para continuar.' }),
      h('label', { class:'lb' }, [ 'CPF', h('input', { id:'gc', class:'cp', inputmode:'numeric', 'data-m':'cpf', placeholder:'000.000.000-00' }) ]),
      h('div', { id:'m1', class:'aviso', style:'display:none' }),
      h('button', { class:'bt ouro', id:'b1', type:'button', text:'Continuar', onclick:function(){
        var b = document.getElementById('b1'); ocupado(b,true,'Enviando…');
        chamar('googleEscolher', { pend:pend, cpf:val('gc') }).then(function(r){ ocupado(b,false); if(r.error){ msg('m1', r.error, true); return; } telaCodigoGoogle(pend, r.texto); }).catch(function(){ ocupado(b,false); falhou('m1')(); });
      } }) ]);
  }
  function telaCodigoGoogle(pend, texto){
    tela('Digite o código', [
      h('div', { class:'suave', text:texto || '' }),
      h('input', { id:'cod', class:'cp cod', inputmode:'numeric', maxlength:'6', autocomplete:'one-time-code', placeholder:'••••••' }),
      h('div', { id:'m2', class:'aviso', style:'display:none' }),
      h('button', { class:'bt ouro', id:'b2', type:'button', text:'Entrar', onclick:function(){
        var cod = val('cod').replace(/\D/g,''); if(cod.length !== 6){ msg('m2','O código tem 6 números.',true); return; } var b = document.getElementById('b2'); ocupado(b,true,'Conferindo…');
        chamar('googleVincular', { pend:pend, codigo:cod, aparelho:aparelho() }).then(function(r){ ocupado(b,false); if(r.error){ msg('m2', r.error, true); return; } guardar(r.sessao); painel(); }).catch(function(){ ocupado(b,false); falhou('m2')(); });
      } }),
      h('button', { class:'bt sec', type:'button', text:'Voltar', onclick:function(){ iniciar(); } }) ]);
  }

  /* ---------- cadastro manual ---------- */
  function telaCadastro(){
    tela('Criar conta', [
      h('div', { class:'suave', text:'Enviamos um código ao seu e-mail para confirmar.' }),
      h('label', { class:'lb' }, [ 'Nome completo', h('input', { id:'cn', class:'cp', autocomplete:'name' }) ]),
      h('label', { class:'lb' }, [ 'CPF', h('input', { id:'cc', class:'cp', inputmode:'numeric', 'data-m':'cpf', placeholder:'000.000.000-00' }) ]),
      h('label', { class:'lb' }, [ 'E-mail', h('input', { id:'ce', class:'cp', type:'email', autocomplete:'email' }) ]),
      h('label', { class:'lb' }, [ 'WhatsApp com DDD', h('input', { id:'ct2', class:'cp', inputmode:'tel', 'data-m':'tel', placeholder:'(00) 00000-0000' }) ]),
      h('div', { id:'m1', class:'aviso', style:'display:none' }),
      h('button', { class:'bt ouro', id:'b1', type:'button', text:'Enviar código', onclick:function(){
        var b = document.getElementById('b1'); ocupado(b,true,'Enviando…');
        chamar('cadastro', { nome:val('cn'), cpf:val('cc'), email:val('ce'), telefone:val('ct2') }).then(function(r){ ocupado(b,false); if(r.error){ msg('m1', r.error, true); return; } telaCodigoCadastro(r.pend, r.texto); }).catch(function(){ ocupado(b,false); falhou('m1')(); });
      } }),
      h('button', { class:'bt sec', type:'button', text:'Voltar', onclick:function(){ iniciar(); } }) ]);
  }
  function telaCodigoCadastro(pend, texto){
    tela('Digite o código', [
      h('div', { class:'suave', text:texto || '' }),
      h('input', { id:'cod', class:'cp cod', inputmode:'numeric', maxlength:'6', autocomplete:'one-time-code', placeholder:'••••••' }),
      h('div', { id:'m2', class:'aviso', style:'display:none' }),
      h('button', { class:'bt ouro', id:'b2', type:'button', text:'Confirmar', onclick:function(){
        var cod = val('cod').replace(/\D/g,''); if(cod.length !== 6){ msg('m2','O código tem 6 números.',true); return; } var b = document.getElementById('b2'); ocupado(b,true,'Conferindo…');
        chamar('cadastroConfirmar', { pend:pend, codigo:cod, aparelho:aparelho() }).then(function(r){ ocupado(b,false); if(r.error){ msg('m2', r.error, true); return; } guardar(r.sessao); painel(); }).catch(function(){ ocupado(b,false); falhou('m2')(); });
      } }),
      h('button', { class:'bt sec', type:'button', text:'Voltar', onclick:function(){ iniciar(); } }) ]);
  }

  /* ---------- entrada por código (como antes) ---------- */
  function entrada(contato){
    var c = h('div', { class:'cx' }, [
      cfg.google && !emNavegadorEmbutido() ? h('button', { class:'gbtn', id:'bg', type:'button', onclick:googleIniciar }, [ gLogo(), h('span', { text:'Entrar com o Google' }) ]) : null,
      cfg.google && emNavegadorEmbutido() ? h('div', { class:'aviso', text:'Para entrar com o Google, abra esta página no Chrome ou no Safari.' }) : null,
      cfg.google ? h('div', { class:'ou', text:'ou' }) : null,
      h('div', { class:'cx-t', text:'Entrar de outra forma' }),
      h('div', { class:'suave', text:'Use o e-mail ou o celular que você informou na sua compra. Enviamos um código para o e-mail cadastrado — sem senha.' }),
      h('label', { class:'lb' }, [ 'E-mail ou celular com DDD', h('input', { id:'ctt', class:'cp', autocomplete:'username', inputmode:'email', placeholder:'(00) 00000-0000 ou e-mail', value:contato||'' }) ]),
      h('div', { id:'m0', class:'aviso', style:'display:none' }),
      h('button', { class:'bt ouro', id:'b0', type:'button', text:'Enviar código', onclick:function(){
        var ct = val('ctt'); if(!ct){ msg('m0','Informe seu e-mail ou celular.',true); return; }
        var b = document.getElementById('b0'); ocupado(b,true,'Enviando…');
        chamar('codigo', { contato:ct }).then(function(r){ ocupado(b,false); if(r.error){ msg('m0', r.error, true); return; } codigo(ct, r.texto); }).catch(function(){ ocupado(b,false); falhou('m0')(); });
      } }),
      cfg.cadastro ? h('button', { class:'bt sec', type:'button', text:'Criar conta', onclick:telaCadastro }) : null ]);
    app.replaceChildren(h('div', { class:'tit', text:'Sua conta Vilaça' }), c);
  }
  function gLogo(){
    var ns = 'http://www.w3.org/2000/svg'; var s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox','0 0 48 48'); s.setAttribute('width','20'); s.setAttribute('height','20'); s.setAttribute('aria-hidden','true');
    [['#EA4335','M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z'],['#4285F4','M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.2 5.5-4.7 7.2l7.6 5.9c4.4-4.1 6.9-10.1 6.9-17.6z'],['#FBBC05','M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.100 0 24s.9 7.600 2.600 10.800l7.900-6.100z'],['#34A853','M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.600-5.900c-2.100 1.400-4.800 2.300-8.300 2.300-6.300 0-11.600-4.100-13.500-9.800l-7.900 6.100C6.500 42.600 14.600 48 24 48z']].forEach(function(p){ var e = document.createElementNS(ns, 'path'); e.setAttribute('fill', p[0]); e.setAttribute('d', p[1]); s.appendChild(e); });
    return s;
  }
  function codigo(contato, texto){
    var c = h('div', { class:'cx' }, [
      h('div', { class:'cx-t', text:'Digite o código' }), h('div', { class:'suave', text:texto || '' }),
      h('input', { id:'cod', class:'cp cod', inputmode:'numeric', maxlength:'6', autocomplete:'one-time-code', placeholder:'••••••' }),
      h('div', { id:'m2', class:'aviso', style:'display:none' }),
      h('button', { class:'bt ouro', id:'b2', type:'button', text:'Entrar', onclick:function(){
        var cod = val('cod').replace(/\D/g,''); if(cod.length !== 6){ msg('m2','O código tem 6 números.',true); return; }
        var b = document.getElementById('b2'); ocupado(b,true);
        chamar('entrar', { contato:contato, codigo:cod, aparelho:aparelho() }).then(function(r){ ocupado(b,false); if(r.error){ msg('m2', r.error, true); return; } guardar(r.sessao); painel(); }).catch(function(){ ocupado(b,false); falhou('m2')(); });
      } }),
      h('button', { class:'bt sec', type:'button', text:'Voltar', onclick:function(){ iniciar(); } }) ]);
    app.replaceChildren(h('div', { class:'tit', text:'Sua conta Vilaça' }), c);
  }

  /* ---------- conta logada ---------- */
  function blocoCodigo(raiz, titulo, texto, pedir, confirmar){
    var cx = h('div', { class:'cx' }, [ h('div', { class:'cx-t', text:titulo }), h('div', { class:'suave', text:texto }),
      h('div', { id:'mp', class:'aviso', style:'display:none' }),
      h('button', { class:'bt sec', id:'bp', type:'button', text:'Enviar código', onclick:function(){
        var b = document.getElementById('bp'); ocupado(b,true,'Enviando…');
        pedir().then(function(r){ ocupado(b,false); if(r.error){ msg('mp', r.error, true); return; }
          var entra = h('input', { id:'cp2', class:'cp cod', inputmode:'numeric', maxlength:'6', placeholder:'••••••' });
          var ok = h('button', { class:'bt ouro', id:'bo', type:'button', text:'Confirmar', onclick:function(){
            var cod = val('cp2').replace(/\D/g,''); if(cod.length !== 6){ msg('mp','O código tem 6 números.',true); return; }
            confirmar(cod).then(function(x){ if(x.error){ msg('mp', x.error, true); return; } painel(); }).catch(falhou('mp')); } });
          msg('mp', r.texto || 'Enviamos um código.', false); cx.appendChild(entra); cx.appendChild(ok); b.style.display = 'none'; }).catch(function(){ ocupado(b,false); falhou('mp')(); });
      } }) ]);
    raiz.appendChild(cx);
  }
  function painel(){
    app.replaceChildren(h('div', { class:'msg' }, [ h('div', { text:'Carregando seus pedidos…' }) ]));
    chamar('eu', { sessao:sessao() }).then(function(r){
      if(r.ligada === false){ mensagem('Conta em breve', 'Estamos preparando uma novidade para você.'); return; }
      if(r.error){ guardar(''); iniciar(); return; }
      var raiz = h('div', {}); var nome = (r.conta.nome || '').split(' ')[0];
      raiz.appendChild(h('div', { class:'tit', text: nome ? 'Olá, ' + nome : 'Minha conta' }));
      raiz.appendChild(h('div', { class:'tit', style:'font-size:19px;padding-top:6px', text:'Meus pedidos' }));
      if(!r.pedidos.length) raiz.appendChild(h('div', { class:'cx suave', text:'Você ainda não tem pedidos na loja on line.' }));
      r.pedidos.forEach(function(p){
        var cx = h('div', { class:'cx' }, [ h('div', { class:'cx-t', text:'Pedido #' + p.numero + ' · ' + brl(p.total) }), h('div', { class:p.pago ? 'ok' : 'suave', text:ROT[p.status] || p.status }) ]);
        p.itens.forEach(function(i){ cx.appendChild(h('div', { class:'suave', text:i.quantidade + ' × ' + i.nome + (i.entrega==='producao' ? ' (feita para você)' : '') })); });
        if(p.producao && p.pago) cx.appendChild(h('div', { class:'aviso', text:'Sua peça está sendo feita para você. Avisaremos quando ficar pronta.' }));
        (p.linhaTempo||[]).forEach(function(t){ cx.appendChild(h('div', { class:t.ok ? 'ok' : 'suave', text:(t.ok ? '✓ ' : '○ ') + t.rot + (t.data ? ' · ' + String(t.data).split('-').reverse().join('/') : '') })); });
        if(p.rastreio) cx.appendChild(h('div', { class:'aviso', text:'Código de rastreio: ' + p.rastreio }));
        if(p.codigoRetirada) cx.appendChild(h('div', { class:'aviso' }, [ 'Código de retirada: ', h('b', { text:p.codigoRetirada }) ]));
        if(p.aberto) cx.appendChild(h('button', { class:'bt', type:'button', text:'Pagar agora', onclick:function(){ try { localStorage.setItem('vilaca_pedidos_v1', JSON.stringify([p.token])); } catch(e){} location.href = '/loja?pedidos=1'; } }));
        cx.setAttribute('data-n', String(p.numero)); raiz.appendChild(cx);
      });
      try { var alvo = new URLSearchParams(location.search).get('pedido'); var el = alvo && raiz.querySelector('[data-n="' + String(alvo).replace(/[^0-9]/g,'') + '"]'); if(el){ el.style.boxShadow = '0 0 0 2px #b8893b'; setTimeout(function(){ try { el.scrollIntoView({ block:'center' }); } catch(e){} }, 150); } } catch(e){}
      if((r.promo||[]).length){
        raiz.appendChild(h('div', { class:'tit', style:'font-size:19px;padding-top:18px', text:'Meus pedidos da promoção' }));
        r.promo.forEach(function(p){ var cx = h('div', { class:'cx' }, [ h('div', { class:'cx-t', text:'Pedido #' + p.numero }), h('div', { class:'suave', text:p.status }) ]);
          p.itens.forEach(function(i){ cx.appendChild(h('div', { class:'suave', text:i.quantidade + ' × ' + i.nome })); });
          if(p.rastreio) cx.appendChild(h('div', { class:'aviso', text:'Código de rastreio: ' + p.rastreio }));
          // R-415: Devolver (7 dias da entrega) ou acompanhar a devolução, no card do próprio pedido
          if(p.token){
            var rot = p.devolverAte ? 'Devolver' : p.devolucao ? 'Acompanhar devolução' : 'Ver pedido';
            if(p.devolverAte) cx.appendChild(h('div', { class:'suave', text:'Você pode devolver até ' + new Date(p.devolverAte).toLocaleDateString('pt-BR', { timeZone:'America/Sao_Paulo' }) + '.' }));
            cx.appendChild(h('button', { class:p.devolverAte ? 'bt' : 'bt sec', type:'button', text:rot, onclick:function(){ location.href = '/promo?pedido=' + encodeURIComponent(p.token); } }));
          }
          raiz.appendChild(cx); });
      }
      if(r.promoPendente) blocoCodigo(raiz, 'Não encontrou um pedido?', 'Se você comprou na promoção, enviamos um código ao contato daquela compra para confirmar que o pedido é seu.', function(){ return chamar('promoProvar', { sessao:sessao() }); }, function(c){ return chamar('promoProvarConfirmar', { sessao:sessao(), codigo:c }); });
      if(r.servicos.length){
        raiz.appendChild(h('div', { class:'tit', style:'font-size:19px;padding-top:18px', text:'Meus serviços (reforma e joias)' }));
        r.servicos.forEach(function(s){ var l = String(s.link||''); raiz.appendChild(h('div', { class:'cx' }, [ h('div', { class:'cx-t', text:'Serviço #' + s.numero }), h('div', { class:'suave', text:s.status }), l.indexOf('/reforma.html?t=') === 0 ? h('a', { class:'x', href:l, text:'Acompanhar' }) : null ])); });
      }
      if(r.google){ /* R-344 (15/12, Felipe): sem botão de desvincular; quem precisa trocar de Google fala com a loja (resgate) */ }
      else if(cfg.google && !emNavegadorEmbutido()) raiz.appendChild(h('div', { class:'cx' }, [ h('div', { class:'cx-t', text:'Entrar com o Google' }), h('div', { class:'suave', text:'Vincule o seu Google para entrar sem esperar código.' }), h('button', { class:'gbtn', type:'button', onclick:googleIniciar }, [ gLogo(), h('span', { text:'Vincular Google' }) ]) ]));
      raiz.appendChild(h('button', { class:'bt sec', type:'button', style:'width:calc(100% - 32px);margin:18px 16px 40px', text:'Sair', onclick:function(){ chamar('sair', { sessao:sessao() }).catch(function(){}); guardar(''); iniciar(); } }));
      app.replaceChildren(raiz);
    }).catch(function(){ mensagem('Conta indisponível no momento', 'Tente de novo em instantes.'); });
  }
  function iniciar(){
    chamar('config').then(function(r){
      if(r.ligada === false){ mensagem('Conta em breve', 'Estamos preparando uma novidade para você.'); return; }
      cfg = { whatsapp:!!r.whatsapp, google:!!r.google, cadastro:!!r.cadastro };
      if(googleVolta()) return;
      if(sessao()){ painel(); return; }
      var c0 = ''; try { c0 = localStorage.getItem('vilaca_contato_v1') || ''; } catch(e){}
      entrada(/^[\d(]/.test(c0) ? mascaraTel(c0) : c0);
    }).catch(function(){ mensagem('Conta indisponível no momento', 'Tente de novo em instantes.'); });
  }
  iniciar();
})();
