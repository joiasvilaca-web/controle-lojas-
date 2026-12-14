/* Configuração do site (R-294) — aba do painel On Line, só diretoria. Cada seção salva sozinha em site_config 'home' (online-api › home_salvar).
   As chaves do Google nunca voltam para a tela: aqui só aparece "cadastrada: sim/não" e um campo para colar. Nada carrega ao abrir a página; só ao tocar na aba. */
(function(){
  'use strict';
  var box, CFG = {}, CH = {}, aberto = false;
  function e(s){ return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function api(op, d){ return window.olApi(op, d); }
  function msg(t){ if(window.showToast) window.showToast(t); }
  function v(id){ var x = box.querySelector('#' + id); return x ? x.value : ''; }
  function ck(id){ var x = box.querySelector('#' + id); return !!(x && x.checked); }
  function iso(local){ if(!local) return ''; var d = new Date(local + ':00-03:00'); return isNaN(d) ? '' : d.toISOString(); }   /* horário de Brasília */
  function paraLocal(isoStr){ if(!isoStr) return ''; var d = new Date(new Date(isoStr).getTime() - 3 * 3600e3); return isNaN(d) ? '' : d.toISOString().slice(0, 16); }
  function campo(rot, id, val, ph, tipo){ return '<label class="f">' + e(rot) + '</label><input class="inp" id="' + id + '" type="' + (tipo || 'text') + '" value="' + e(val) + '" placeholder="' + e(ph || '') + '">'; }
  function marca(rot, id, on){ return '<label class="f" style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '> ' + e(rot) + '</label>'; }
  function grLinha(g){ return '<div class="gr-l" style="display:flex;gap:6px;margin:4px 0;flex-wrap:wrap"><input class="inp gr-n" style="flex:1 1 150px" placeholder="Nome (ex.: Grupo 1 · Ofertas)" value="' + e(g.titulo) + '"><input class="inp gr-u" style="flex:2 1 220px" placeholder="https://chat.whatsapp.com/…" value="' + e(g.url) + '"><button type="button" class="btn btn-sm gr-del" aria-label="Tirar este grupo">Tirar</button></div>'; }
  function secao(id, titulo, dica, corpo){
    return '<div class="card" id="cs-' + id + '" style="margin-bottom:12px"><div class="section-label">' + e(titulo) + '</div>' + (dica ? '<p class="dica" style="margin:0 0 8px">' + e(dica) + '</p>' : '') + corpo +
      '<div style="display:flex;gap:8px;align-items:center;margin-top:12px"><button type="button" class="btn btn-accent btn-sm" data-salvar="' + id + '">Salvar esta parte</button><span class="dica" id="ok-' + id + '"></span></div></div>';
  }
  var REDES_PAD = [['WhatsApp', 'whats'], ['Instagram', 'insta'], ['TikTok', 'tiktok'], ['Facebook', 'face']];
  var BOTOES = [['live', 'YouTube Live'], ['orcamento', 'Orçamento On Line'], ['grupos', 'Grupos de ofertas'], ['lojas', 'Nossas lojas'], ['reforma', 'Reforma Joias']];

  function desenhar(){
    var c = CFG, p = c.promo || {}, lv = (c.live || {}), man = lv.manual || {}, gr = c.grupos || {}, rf = c.reforma || {}, rd = c.rodape || {};
    var h = '<div class="card" style="margin-bottom:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button type="button" class="btn btn-accent btn-sm" id="cs-ver">Ver como ficou</button><span class="dica">Abre a tela do cliente em outra aba. Cada parte abaixo salva sozinha.</span></div>';
    h += secao('geral', 'Tela nova do cliente', 'Desligada, o cliente volta a ver a loja antiga. Use só se algo der errado.', marca('Tela nova ligada para todos', 'g-ligada', c.ligada !== false));
    h += secao('promo', 'Promoção em destaque', 'Faixa grande no alto. O botão leva para o link abaixo (ex.: /promo).',
      marca('Mostrar a promoção', 'p-lig', p.ligada) + campo('Selo (ex.: NATAL · ATÉ 40% OFF À VISTA)', 'p-selo', p.selo) + campo('Título', 'p-tit', p.titulo) + campo('Preço', 'p-preco', p.preco) + campo('Texto do botão', 'p-bot', p.botao) + campo('Link do botão', 'p-link', p.link, '/promo') + campo('Imagem (link https; vazio = cordão desenhado)', 'p-img', p.imagem) +
      '<div id="pi-box" style="margin-top:10px;padding:10px;border:1px dashed #c9b48a;border-radius:12px">' +
      '<div style="font-weight:600;margin-bottom:6px">Foto da joia do card</div>' +
      '<input type="file" id="pi-file" accept="image/*" style="display:none">' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-sm" id="pi-env">Enviar foto da joia</button>' +
      '<button type="button" class="btn btn-accent btn-sm" id="pi-ia" style="display:none">Criar imagem do card com IA</button></div>' +
      '<div id="pi-prev" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px"></div>' +
      '<div id="pi-msg" class="dica" style="margin-top:6px">Sem imagem, o card mostra o cordão desenhado. A IA faz a arte sem texto (título, preço e botão vêm dos campos). Limite: 10 imagens por dia.</div></div>');
    var redes = (c.redes && c.redes.length ? c.redes : REDES_PAD.map(function(r){ return { nome:r[0], tipo:r[1], link:'', ligada:true }; }));
    h += secao('redes', 'Redes sociais', 'Bolas logo abaixo da promoção.', redes.map(function(r, i){ return '<div class="grid g3" style="align-items:end"><div>' + campo('Nome', 'r-n' + i, r.nome) + '</div><div>' + campo('Link', 'r-l' + i, r.link, 'https://…') + '</div><div>' + marca('Mostrar', 'r-o' + i, r.ligada !== false) + '<input type="hidden" id="r-t' + i + '" value="' + e(r.tipo) + '"></div></div>'; }).join(''));
    h += secao('categorias', 'Compre On Line (os 4 cartões)', 'Os nomes das categorias do cadastro (separados por vírgula, sem acento) que entram em cada cartão. Sem peças = o cartão abre com "Em breve".',
      (c.categorias || []).map(function(x, i){ return '<div class="grid g3" style="align-items:end"><div>' + campo('Nome do cartão', 'c-n' + i, x.nome) + '</div><div>' + campo('Categorias do cadastro', 'c-s' + i, (x.slugs || []).join(', '), 'anel, alianca') + '</div><div>' + marca('Mostrar', 'c-o' + i, x.ligada !== false) + '<input type="hidden" id="c-i' + i + '" value="' + e(x.id) + '"><input type="hidden" id="c-m' + i + '" value="' + e(x.imagem) + '"></div></div>'; }).join(''));
    h += secao('botoes', 'Botões da tela inicial', 'Ligue, desligue e mude o texto. Botão desligado some sem deixar buraco.',
      BOTOES.map(function(b){ var x = (c.botoes || {})[b[0]] || {}; return '<div class="grid g3" style="align-items:end"><div>' + campo(b[1] + ' · título', 'b-t-' + b[0], x.titulo) + '</div><div>' + campo('Descrição', 'b-d-' + b[0], x.descricao) + '</div><div>' + marca('Mostrar', 'b-o-' + b[0], x.ligado !== false) + '</div></div>'; }).join(''));
    h += secao('live', 'YouTube Live', 'Funciona sozinha quando a chave do YouTube estiver cadastrada (abaixo). Enquanto isso, ou para forçar, preencha à mão: "no ar" faz o botão ganhar o aro vermelho e levar direto à live.',
      campo('Canal do YouTube', 'l-canal', lv.canal, 'https://www.youtube.com/@vilacajoias') + marca('Está AO VIVO agora (à mão)', 'l-ao', man.aoVivo) + campo('Link da live no ar', 'l-link', man.link, 'https://www.youtube.com/watch?v=…') + campo('Título da live', 'l-tit', man.titulo) + campo('Próxima live (dia e hora de Brasília)', 'l-quando', paraLocal(man.quando), '', 'datetime-local'));
    h += '<div class="card" id="cs-livepecas" style="margin-bottom:12px"><div class="section-label">Live: peças para vender</div><p class="dica" style="margin:0 0 8px">Crie a live, cadastre as peças (cadastro rápido ou do estoque) e toque em Disponibilizar na hora de falar de cada uma. A peça aparece abaixo do vídeo em vilaca.app/live, fica reservada 5 minutos para quem está pagando (Pix ou cartão) e some quando o pagamento é confirmado.</p><div id="clBox"></div></div>';
    h += secao('grupos', 'Grupos de ofertas', 'Sem lista aqui, usa os grupos já cadastrados na página de links.',
      '<label class="f">Texto da tela</label><textarea class="inp" id="gr-txt" rows="2">' + e(gr.texto) + '</textarea>' +
      '<label class="f">Grupos do WhatsApp (nome que aparece + link de convite)</label><div id="gr-rows">' + ((gr.lista && gr.lista.length ? gr.lista : [{ titulo:'', url:'' }]).map(function(g){ return grLinha(g); }).join('')) + '</div>' +
      '<button type="button" class="btn btn-sm" id="gr-add" style="margin-top:6px">+ Adicionar grupo</button>' +
      '<p class="dica" style="margin:6px 0 0">O link é o convite do grupo (WhatsApp › dados do grupo › Convidar via link), começa com https://chat.whatsapp.com/</p>');
    h += secao('lojas', 'Lojas (cartão e página)', 'O cartão mostra só horário e nota do Google. O resto aparece dentro da página da loja. Com a chave do Google e o código do lugar (Place ID), a nota e as 5 avaliações se atualizam sozinhas 1 vez por dia; senão, digite à mão.',
      (c.lojas || []).map(function(l, i){
        var av = (l.avaliacoes || []).map(function(a){ return (a.autor || '') + ' | ' + (a.nota || '') + ' | ' + (a.texto || ''); }).join('\n');
        return '<div style="border-top:1px solid var(--line);padding-top:10px;margin-top:10px"><b>' + e(l.nome) + '</b><input type="hidden" id="lj-id' + i + '" value="' + e(l.id) + '"><input type="hidden" id="lj-nm' + i + '" value="' + e(l.nome) + '">' +
          marca('Mostrar esta loja', 'lj-o' + i, l.ligada !== false) + '<div class="grid g2"><div>' + campo('Nome na página', 'lj-np' + i, l.nomePublico) + '</div><div>' + campo('Horário', 'lj-h' + i, l.horario) + '</div></div>' +
          campo('Endereço (só na página da loja)', 'lj-e' + i, l.endereco) + '<div class="grid g2"><div>' + campo('Telefone da loja', 'lj-t' + i, l.telefone, '(32) 0000-0000') + '</div><div>' + campo('Link "Como chegar" (Google Maps)', 'lj-m' + i, l.maps) + '</div></div>' +
          '<div class="grid g3"><div>' + campo('Place ID do Google', 'lj-p' + i, l.placeId) + '</div><div>' + campo('Nota', 'lj-n' + i, l.nota) + '</div><div>' + campo('Nº de avaliações', 'lj-q' + i, l.total) + '</div></div>' + campo('Link "Ver todas no Google"', 'lj-g' + i, l.googleUrl) +
          '<label class="f">Fotos (um link https por linha)</label><textarea class="inp" id="lj-f' + i + '" rows="2">' + e((l.fotos || []).join('\n')) + '</textarea>' +
          '<label class="f">Avaliações (até 5, uma por linha: Nome | nota | texto)</label><textarea class="inp" id="lj-a' + i + '" rows="4">' + e(av) + '</textarea></div>';
      }).join(''));
    h += secao('reforma', 'Reforma Joias', 'É o Instagram do grupo que vende joias recuperadas e reformadas.', '<label class="f">Texto</label><textarea class="inp" id="rf-txt" rows="3">' + e(rf.texto) + '</textarea>' + campo('Instagram', 'rf-ig', rf.instagram, 'https://www.instagram.com/reformajoias/'));
    h += secao('rodape', 'Rodapé (tablet e site)', 'Lojas e horários vêm da parte "Lojas". Aqui: a frase e os links de atendimento.', campo('Frase', 'rd-fr', rd.frase) +
      '<label class="f">Atendimento (um por linha: Texto | link)</label><textarea class="inp" id="rd-at" rows="3">' + e((rd.atendimento || []).map(function(a){ return a.titulo + ' | ' + a.url; }).join('\n')) + '</textarea>');
    h += secao('videoMedida', '"Saiba sua medida"', 'Vídeo que abre embaixo da peça. Cole o link do YouTube. Em cada peça, a chave "Saiba sua medida" fica no cadastro rápido (anel e aliança já nascem ligados).', campo('Link do vídeo', 'vm', 'https://youtu.be/' + (c.videoMedida || '')));
    h += '<div class="card" id="cs-chaves" style="margin-bottom:12px"><div class="section-label">Chaves do Google e aviso de live</div><p class="dica" style="margin:0 0 8px">Cole a chave e salve. Ela nunca volta para a tela nem vai para o repositório; aqui só aparece se está cadastrada.</p>' +
      chave('GOOGLE_PLACES_KEY', 'Google Places (nota e avaliações das lojas)') + chave('YOUTUBE_API_KEY', 'YouTube (live no ar / próxima live automática)') +
      '<div style="margin-top:12px"><b>Aviso de live no celular:</b> ' + (CH.avisoLive ? 'pronto' : 'ainda não preparado') + ' · ' + (CH.inscritos || 0) + ' aparelho(s) inscrito(s). ' +
      (CH.avisoLive ? '' : '<button type="button" class="btn btn-ghost btn-sm" id="cs-vapid">Preparar aviso de live</button> ') + '<button type="button" class="btn btn-ghost btn-sm" id="cs-agora">Atualizar avaliações e live agora</button><span class="dica" id="ok-agora"></span></div></div>';
    box.innerHTML = h;
  }
  function chave(nome, rot){ return '<div class="grid g2" style="align-items:end;margin-top:8px"><div><label class="f">' + e(rot) + ' — <b>' + (CH[nome] ? 'cadastrada: sim' : 'cadastrada: não') + '</b></label><input class="inp" id="k-' + nome + '" type="password" autocomplete="off" placeholder="Cole a chave aqui"></div><div style="display:flex;gap:6px"><button type="button" class="btn btn-accent btn-sm" data-chave="' + nome + '">Salvar chave</button>' + (CH[nome] ? '<button type="button" class="btn btn-ghost btn-sm" data-tirar="' + nome + '">Tirar</button>' : '') + '</div></div>'; }

  function coletar(s){
    var c = CFG;
    if(s === 'geral') return ck('g-ligada');
    if(s === 'promo') return { ligada:ck('p-lig'), selo:v('p-selo'), titulo:v('p-tit'), preco:v('p-preco'), botao:v('p-bot'), link:v('p-link'), imagem:v('p-img') };
    if(s === 'redes') return (c.redes && c.redes.length ? c.redes : REDES_PAD).map(function(x, i){ return { nome:v('r-n' + i), tipo:v('r-t' + i), link:v('r-l' + i), ligada:ck('r-o' + i) }; });
    if(s === 'categorias') return (c.categorias || []).map(function(x, i){ return { id:v('c-i' + i), nome:v('c-n' + i), imagem:v('c-m' + i), slugs:v('c-s' + i), ligada:ck('c-o' + i) }; });
    if(s === 'botoes'){ var o = {}; BOTOES.forEach(function(b){ o[b[0]] = { ligado:ck('b-o-' + b[0]), titulo:v('b-t-' + b[0]), descricao:v('b-d-' + b[0]) }; }); return o; }
    if(s === 'live') return { canal:v('l-canal'), manual:{ aoVivo:ck('l-ao'), link:v('l-link'), titulo:v('l-tit'), quando:iso(v('l-quando')) } };
    if(s === 'grupos') return { texto:v('gr-txt'), lista:[].map.call(box.querySelectorAll('#gr-rows .gr-l'), function(l){ return { titulo:l.querySelector('.gr-n').value.trim(), url:l.querySelector('.gr-u').value.trim() }; }).filter(function(g){ return g.url; }) };
    if(s === 'lojas') return (c.lojas || []).map(function(l, i){
      return { id:v('lj-id' + i), nome:v('lj-nm' + i), nomePublico:v('lj-np' + i), horario:v('lj-h' + i), endereco:v('lj-e' + i), telefone:v('lj-t' + i), maps:v('lj-m' + i), googleUrl:v('lj-g' + i), placeId:v('lj-p' + i), nota:String(v('lj-n' + i)).replace(',', '.'), total:v('lj-q' + i), ligada:ck('lj-o' + i), atualizadoEm:l.atualizadoEm || null,
        fotos:v('lj-f' + i).split('\n').map(function(x){ return x.trim(); }).filter(Boolean),
        avaliacoes:v('lj-a' + i).split('\n').map(function(x){ var p = x.split('|'); return { autor:(p[0] || '').trim(), nota:String(p[1] || '').replace(',', '.').trim(), texto:(p.slice(2).join('|') || '').trim() }; }).filter(function(a){ return a.texto; }) };
    });
    if(s === 'reforma') return { texto:v('rf-txt'), instagram:v('rf-ig') };
    if(s === 'rodape') return { frase:v('rd-fr'), atendimento:v('rd-at').split('\n').map(function(l){ var p = l.split('|'); return { titulo:(p[0] || '').trim(), url:(p[1] || '').trim() }; }).filter(function(a){ return a.titulo; }) };
    if(s === 'videoMedida') return v('vm');
    return null;
  }
  /* R-305: foto da joia → (opcional) arte do card com IA → guarda e preenche p-img */
  var PI = { orig:'', ia:'' };
  function piMsg(t){ var m = box.querySelector('#pi-msg'); if(m) m.textContent = t; }
  function piPrev(){
    var d = box.querySelector('#pi-prev'); if(!d) return; d.innerHTML = '';
    [['orig', 'Foto original'], ['ia', 'Arte com IA']].forEach(function(x){
      if(!PI[x[0]]) return;
      var w = document.createElement('div'); w.style.cssText = 'width:150px;text-align:center';
      var im = document.createElement('img'); im.src = PI[x[0]]; im.alt = x[1]; im.style.cssText = 'width:150px;height:200px;object-fit:contain;background:#3A0E21;border-radius:10px';
      var b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-sm'; b.dataset.piusar = x[0]; b.textContent = x[0] === 'ia' ? 'Usar esta' : 'Usar a foto original'; b.style.marginTop = '4px';
      var c = document.createElement('div'); c.className = 'dica'; c.textContent = x[1];
      w.appendChild(im); w.appendChild(c); w.appendChild(b); d.appendChild(w);
    });
  }
  function piLer(file){
    return new Promise(function(ok, er){
      var fr = new FileReader();
      fr.onerror = function(){ er(new Error('não consegui ler a foto')); };
      fr.onload = function(){
        var im = new Image();
        im.onerror = function(){ er(new Error('foto inválida')); };
        im.onload = function(){
          var m = 1200, k = Math.min(1, m / Math.max(im.width, im.height)), cv = document.createElement('canvas');
          cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
          cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
          ok(cv.toDataURL('image/jpeg', 0.88));
        };
        im.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }
  function piGerar(btn){
    if(!PI.orig) return; btn.disabled = true; piMsg('Criando a arte com IA… (até 30 segundos)');
    api('home_imagem_gerar', { foto:PI.orig }).then(function(r){ PI.ia = r.imagem; piPrev(); piMsg('Pronto. Restam ' + r.restantes + ' imagens hoje. Escolha "Usar esta" ou gere outra.'); })
      .catch(function(er){ piMsg(er.message); }).then(function(){ btn.disabled = false; });
  }
  function piUsar(img, btn){
    if(!img) return; btn.disabled = true; piMsg('Guardando…');
    api('home_imagem_usar', { imagem:img }).then(function(r){ var c = box.querySelector('#p-img'); if(c) c.value = r.url; piMsg('Imagem escolhida. Clique em "Salvar esta parte" para publicar.'); })
      .catch(function(er){ piMsg(er.message); }).then(function(){ btn.disabled = false; });
  }
  function ligar(){
    box.addEventListener('change', function(ev){
      if(ev.target.id !== 'pi-file' || !ev.target.files[0]) return;
      piMsg('Lendo a foto…');
      piLer(ev.target.files[0]).then(function(d){ PI.orig = d; PI.ia = ''; piPrev(); var b = box.querySelector('#pi-ia'); if(b) b.style.display = ''; piMsg('Foto pronta. Use a original ou crie a arte do card com IA.'); }).catch(function(er){ piMsg(er.message); });
    });
    box.addEventListener('click', function(ev){
      var t = ev.target.closest('button'); if(!t) return;
      if(t.id === 'cs-ver'){ window.open('/home.html', '_blank'); return; }
      if(t.id === 'gr-add'){ box.querySelector('#gr-rows').insertAdjacentHTML('beforeend', grLinha({})); return; }
      if(t.classList.contains('gr-del')){ t.closest('.gr-l').remove(); return; }
      if(t.id === 'pi-env'){ var fi = box.querySelector('#pi-file'); if(fi) fi.click(); return; }
      if(t.id === 'pi-ia'){ piGerar(t); return; }
      if(t.dataset.piusar){ piUsar(t.dataset.piusar === 'ia' ? PI.ia : PI.orig, t); return; }
      if(t.dataset.salvar){
        var s = t.dataset.salvar; t.disabled = true;
        api('home_salvar', { secao:s, valor:coletar(s) }).then(function(){ var o = box.querySelector('#ok-' + s); if(o) o.textContent = 'Salvo ✓ ' + new Date().toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' }); msg('Salvo'); return api('home_ler').then(function(r){ CFG = r.config || {}; }); })
          .catch(function(er){ msg(er.message); }).then(function(){ t.disabled = false; });
      } else if(t.dataset.chave){
        var n = t.dataset.chave, val = v('k-' + n); if(!val){ msg('Cole a chave primeiro.'); return; }
        t.disabled = true; api('home_chave', { nome:n, valor:val }).then(function(){ msg('Chave cadastrada'); return recarregar(); }).catch(function(er){ msg(er.message); t.disabled = false; });
      } else if(t.dataset.tirar){
        if(!confirm('Tirar esta chave? As atualizações automáticas dela param (o preenchimento à mão continua).')) return;
        api('home_chave', { nome:t.dataset.tirar, valor:'' }).then(function(){ msg('Chave retirada'); return recarregar(); }).catch(function(er){ msg(er.message); });
      } else if(t.id === 'cs-vapid'){
        t.disabled = true; api('home_push_gerar').then(function(){ msg('Aviso de live preparado'); return recarregar(); }).catch(function(er){ msg(er.message); t.disabled = false; });
      } else if(t.id === 'cs-agora'){
        t.disabled = true; var o = box.querySelector('#ok-agora'); if(o) o.textContent = ' Atualizando…';
        api('home_atualizar_agora').then(function(r){ if(o) o.textContent = ' Lojas atualizadas: ' + r.places + ' · live: ' + (r.youtube ? 'consultada' : 'sem chave') + (r.avisos ? ' · avisos enviados: ' + r.avisos : ''); return recarregar(); }).catch(function(er){ msg(er.message); }).then(function(){ t.disabled = false; });
      }
    });
  }
  function recarregar(){ return api('home_ler').then(function(r){ CFG = r.config || {}; CH = r.chaves || {}; desenhar(); if(window.CfgLive) window.CfgLive.montar(box.querySelector('#clBox')); }); }
  window.CfgSite = { abrir:function(){
    box = document.getElementById('csBox'); if(!box) return;
    if(!aberto){ aberto = true; ligar(); }
    box.innerHTML = '<div class="carregando">Carregando…</div>';
    recarregar().catch(function(er){ box.innerHTML = '<div class="card">' + e(er.message) + '</div>'; });
  } };
})();
