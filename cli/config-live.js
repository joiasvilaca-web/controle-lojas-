/* R-309 (13/12, Felipe): Live dentro de Configuração do site — criar a live, cadastro rápido de peça (foto + preço), peça do estoque,
   Disponibilizar/Esconder e ver quem está pagando. Usa as mesmas operações da aba Lives do módulo Site (online-api: lives_listar, live_*).
   Nada aqui envia mensagem a cliente. */
(function(){
  var box = null, lives = [], aberta = null, timer = null, form = null;
  var ST = { rascunho:'Rascunho', ao_vivo:'AO VIVO', encerrada:'Encerrada' };
  function e(s){ return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function api(op, d){ return window.olApi(op, d); }
  function msg(t){ if(window.showToast) window.showToast(t); }
  function brl(n){ return 'R$ ' + Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 }); }
  function num(v){ return Number(String(v || '').replace(/\./g, '').replace(',', '.')) || 0; }
  function lojas(){ try { return ((INIT && INIT.lojas) || []).filter(function(l){ return l.id !== 'loja_uc'; }); } catch(x){ return []; } }
  function nomeLoja(id){ var l = lojas().filter(function(x){ return x.id === id; })[0]; return l ? l.nome : (id || ''); }
  function selLojas(id, lista){ return '<select class="inp" id="' + id + '">' + (lista || lojas()).map(function(l){ return '<option value="' + e(l.id) + '">' + e(l.nome) + (l.qtd != null ? ' (' + l.qtd + ')' : '') + '</option>'; }).join('') + '</select>'; }
  function iso(local){ var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(local || '')); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5])).toISOString() : ''; }   /* Brasília → UTC */
  function paraLocal(i){ if(!i) return ''; var d = new Date(Date.parse(i) - 3 * 3600e3); return isNaN(d) ? '' : d.toISOString().slice(0, 16); }
  function dataBR(i){ var d = new Date(Date.parse(i) - 3 * 3600e3); if(isNaN(d)) return ''; var p = function(n){ return String(n).padStart(2, '0'); }; return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()); }
  function foto(arq){
    return new Promise(function(ok){
      if(!arq) return ok(null);
      var rd = new FileReader();
      rd.onload = function(){ var im = new Image(); im.onload = function(){ var k = Math.min(1, 1000 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', 0.82)); }; im.onerror = function(){ ok(null); }; im.src = rd.result; };
      rd.onerror = function(){ ok(null); }; rd.readAsDataURL(arq);
    });
  }
  function carregar(){
    clearTimeout(timer);
    return api('lives_listar').then(function(r){
      lives = r.lives || [];
      if(!aberta || !lives.some(function(l){ return l.id === aberta; })) aberta = ((lives.filter(function(l){ return l.status === 'ao_vivo'; })[0] || lives.filter(function(l){ return l.status !== 'encerrada'; })[0] || lives[0] || {}).id) || null;
      desenhar();
      if(lives.some(function(l){ return l.status === 'ao_vivo'; })) timer = setTimeout(tique, 8000);   /* fila e "pagando" atualizam sozinhos */
    }).catch(function(er){ if(box) box.innerHTML = '<p class="dica">' + e(er.message) + '</p>'; });
  }
  function tique(){ if(!box || !document.body.contains(box)) return; if(box.offsetParent !== null && !form) carregar(); else timer = setTimeout(tique, 8000); }
  function htmlForm(){
    if(!form) return '';
    var l = form.live;
    if(form.tipo === 'live') return '<div class="cl-form"><b>' + (l ? 'Editar live' : 'Nova live') + '</b>' +
      '<label class="f">Título</label><input class="inp" id="cl-t" value="' + e(l ? l.titulo : '') + '" placeholder="Ex.: Live de Natal">' +
      '<div class="grid g2"><div><label class="f">Onde vai passar</label><select class="inp" id="cl-p"><option value="youtube">YouTube (o vídeo aparece na página)</option><option value="instagram">Instagram (botão para assistir lá)</option><option value="tiktok">TikTok (botão para assistir lá)</option></select></div>' +
      '<div><label class="f">Link da live</label><input class="inp" id="cl-u" value="' + e(l ? l.url : '') + '" placeholder="https://"></div></div>' +
      '<label class="f">Programar para (horário de Brasília; vazio = sem data)</label><input class="inp" id="cl-d" type="datetime-local" value="' + e(paraLocal(l && l.agendada_para)) + '">' +
      '<div class="cl-ac"><button type="button" class="btn btn-accent btn-sm" data-cl="salvar-live">Salvar</button><button type="button" class="btn btn-sm" data-cl="cancelar">Cancelar</button></div></div>';
    if(form.tipo === 'rapida') return '<div class="cl-form"><b>Cadastro rápido de peça</b>' +
      '<label class="f">Nome da peça</label><input class="inp" id="cl-n" placeholder="Ex.: Anel solitário ouro 18k">' +
      '<div class="grid g3"><div><label class="f">Preço à vista (R$)</label><input class="inp" id="cl-pr" inputmode="decimal"></div><div><label class="f">Quantidade</label><input class="inp" id="cl-q" inputmode="numeric" value="1"></div><div><label class="f">Sai de qual loja</label>' + selLojas('cl-l') + '</div></div>' +
      '<label class="f">Foto (tire agora ou escolha)</label><input class="inp" id="cl-f" type="file" accept="image/*">' +
      '<label class="f" style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" id="cl-lib"> Disponibilizar já (desmarcado = fica guardada até você disponibilizar)</label>' +
      '<p class="dica">Vira uma peça no estoque da loja, marcada "live", fora da vitrine. No cartão vale a regra do app (à vista + 20%, até 12x). Depois complete NCM e categoria no cadastro do produto, para a nota fiscal.</p>' +
      '<div class="cl-ac"><button type="button" class="btn btn-accent btn-sm" data-cl="salvar-rapida">Cadastrar peça</button><button type="button" class="btn btn-sm" data-cl="cancelar">Cancelar</button></div></div>';
    if(form.tipo === 'estoque') return '<div class="cl-form"><b>Selecionar peça do estoque</b>' +
      '<label class="f">Buscar (nome ou código)</label><div style="display:flex;gap:8px"><input class="inp" id="cl-b"><button type="button" class="btn btn-sm" data-cl="buscar">Buscar</button></div>' +
      '<div id="cl-res" style="margin:8px 0"></div><div id="cl-esc"></div>' +
      '<div class="cl-ac"><button type="button" class="btn btn-sm" data-cl="cancelar">Fechar</button></div></div>';
    return '';
  }
  function htmlItens(l){
    if(!(l.itens || []).length) return '<p class="dica">Nenhuma peça ainda. Use o cadastro rápido ou selecione do estoque.</p>';
    return l.itens.map(function(i){
      var paga = i.restam <= 0 && !i.pagando && !i.fila;
      var estado = paga ? '<b style="color:#128C4B">vendida (paga) · saiu da tela da cliente</b>' : (i.liberado ? '<b style="color:#128C4B">disponível na live</b>' : 'guardada (cliente não vê)');
      return '<div class="cl-it"><div><b>Peça ' + e(i.codigo_curto || '') + '</b> · ' + e(i.nome) + ' · ' + brl(i.preco_venda) + ' · ' + e(nomeLoja(i.loja_id)) +
        '<br><span class="dica">' + i.restam + ' livre(s) de ' + i.quantidade + (i.pagando ? ' · ' + i.pagando + ' pagando (reservada)' : '') + (i.fila ? ' · ' + i.fila + ' na fila' : '') + ' · ' + estado + '</span></div>' +
        (l.status !== 'encerrada' ? '<div class="cl-ac">' + (paga ? '' : '<button type="button" class="btn btn-sm ' + (i.liberado ? '' : 'btn-accent') + '" data-cl="' + (i.liberado ? 'esconder' : 'liberar') + '" data-item="' + e(i.id) + '">' + (i.liberado ? 'Esconder' : 'Disponibilizar') + '</button>') + '<button type="button" class="btn btn-sm" data-cl="remover" data-item="' + e(i.id) + '">Tirar</button></div>' : '') + '</div>';
    }).join('');
  }
  function desenhar(){
    if(!box) return;
    var l = lives.filter(function(x){ return x.id === aberta; })[0];
    var h = '<style>.cl-it{display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--line,#e5dccb);padding:8px 0}.cl-ac{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.cl-it .cl-ac{margin-top:0}.cl-form{border:1px dashed #c9b48a;border-radius:12px;padding:10px;margin:10px 0}.cl-chip{border:1px solid #c9b48a;background:#fff;border-radius:999px;padding:6px 12px;font-size:13px;cursor:pointer}.cl-chip.on{background:#5A1633;color:#fff;border-color:#5A1633}</style>';
    h += '<div class="cl-ac" style="margin-top:0">' + lives.slice(0, 8).map(function(x){ return '<button type="button" class="cl-chip' + (x.id === aberta ? ' on' : '') + '" data-cl="abrir" data-id="' + e(x.id) + '">' + e(x.titulo) + ' · ' + ST[x.status] + '</button>'; }).join('') + '<button type="button" class="btn btn-sm btn-accent" data-cl="nova-live">+ Nova live</button></div>';
    if(!lives.length) h += '<p class="dica" style="margin-top:8px">Nenhuma live ainda. Toque em "+ Nova live".</p>';
    if(form && form.tipo === 'live') h += htmlForm();
    if(l){
      h += '<div style="margin-top:10px"><b>' + e(l.titulo) + '</b> · <b style="color:' + (l.status === 'ao_vivo' ? '#C8102E' : '#6A5560') + '">' + ST[l.status] + '</b><br><span class="dica">' + e(l.plataforma) + (l.url ? ' · ' + e(l.url) : '') + (l.status === 'rascunho' && l.agendada_para ? ' · programada para ' + e(dataBR(l.agendada_para)) : '') + '</span>' +
        '<div class="cl-ac">' + (l.status === 'rascunho' ? '<button type="button" class="btn btn-accent btn-sm" data-cl="ao_vivo">Entrar ao vivo</button>' : '') + (l.status === 'ao_vivo' ? '<button type="button" class="btn btn-sm" data-cl="encerrada">Encerrar a live</button><a class="btn btn-sm" href="/live" target="_blank" rel="noopener">Ver como a cliente vê</a>' : '') + (l.status !== 'encerrada' ? '<button type="button" class="btn btn-sm" data-cl="editar-live">Editar</button>' : '') + '</div></div>';
      h += '<div class="section-label" style="margin-top:12px">Peças desta live</div>' + htmlItens(l);
      if(l.status !== 'encerrada') h += '<div class="cl-ac"><button type="button" class="btn btn-accent btn-sm" data-cl="rapida">Cadastro rápido (foto + preço)</button><button type="button" class="btn btn-sm" data-cl="estoque">Selecionar do estoque</button></div>';
      if(form && form.tipo !== 'live') h += htmlForm();
    }
    box.innerHTML = h;
    if(form && form.tipo === 'live' && form.live){ var sp = box.querySelector('#cl-p'); if(sp) sp.value = form.live.plataforma; }
  }
  function buscar(){
    var res = box.querySelector('#cl-res'); res.innerHTML = '<p class="dica">Buscando…</p>';
    fetch(window.SUPABASE_URL + '/functions/v1/site-admin', { method:'POST', headers:{ 'Content-Type':'application/json', apikey:window.SUPABASE_ANON_KEY, Authorization:'Bearer ' + window.SUPABASE_ANON_KEY }, body:JSON.stringify({ op:'listarProdutos', senha:__senha, busca:box.querySelector('#cl-b').value.trim(), offset:0, limit:8 }) })
      .then(function(r){ return r.json(); }).then(function(r){
        if(r.error) throw new Error(r.error);
        form.achados = r.produtos || [];
        res.innerHTML = form.achados.map(function(p){ return '<button type="button" class="btn btn-sm" style="display:block;width:100%;text-align:left;margin:4px 0" data-cl="escolher" data-id="' + e(p.id) + '">' + e((p.site && p.site.nome) || p.nomeInterno || p.nome) + ' · ' + e(p.codigo || '') + ' · ' + brl(p.precoVenda) + '</button>'; }).join('') || '<p class="dica">Nada encontrado.</p>';
      }).catch(function(er){ res.innerHTML = '<p class="dica">' + e(er.message) + '</p>'; });
  }
  function escolher(id){
    var p = (form.achados || []).filter(function(x){ return x.id === id; })[0]; if(!p) return; form.produto = p;
    var lj = lojas().map(function(l){ return { id:l.id, nome:l.nome, qtd:Number((p.estoquePorLoja || {})[l.id] || 0) }; }).filter(function(l){ return l.qtd > 0; });
    box.querySelector('#cl-res').innerHTML = '<b>' + e((p.site && p.site.nome) || p.nomeInterno || p.nome) + '</b>';
    box.querySelector('#cl-esc').innerHTML = lj.length ? '<div class="grid g3"><div><label class="f">Preço na live (R$)</label><input class="inp" id="cl-epr" inputmode="decimal" value="' + e(String(p.precoVenda || '').replace('.', ',')) + '"></div><div><label class="f">Quantidade</label><input class="inp" id="cl-eq" inputmode="numeric" value="1"></div><div><label class="f">Sai de qual loja</label>' + selLojas('cl-el', lj) + '</div></div>' +
      '<label class="f" style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" id="cl-elib"> Disponibilizar já</label><div class="cl-ac"><button type="button" class="btn btn-accent btn-sm" data-cl="salvar-estoque">Adicionar à live</button></div>' : '<p class="dica">Esta peça está sem estoque nas lojas.</p>';
  }
  function fim(texto){ form = null; if(texto) msg(texto); return carregar(); }
  function clique(ev){
    var t = ev.target.closest('[data-cl]'); if(!t || !box.contains(t)) return;
    var a = t.dataset.cl, l = lives.filter(function(x){ return x.id === aberta; })[0], q = function(id){ var x = box.querySelector('#' + id); return x ? x.value : ''; };
    var erro = function(er){ t.disabled = false; msg(er.message); };
    if(a === 'abrir'){ aberta = t.dataset.id; form = null; return desenhar(); }
    if(a === 'cancelar'){ form = null; return desenhar(); }
    if(a === 'nova-live'){ form = { tipo:'live', live:null }; return desenhar(); }
    if(a === 'editar-live'){ form = { tipo:'live', live:l }; return desenhar(); }
    if(a === 'rapida' || a === 'estoque'){ form = { tipo:a }; return desenhar(); }
    if(a === 'buscar') return buscar();
    if(a === 'escolher') return escolher(t.dataset.id);
    if(a === 'salvar-live'){
      var fl = form.live, d = { id:fl ? fl.id : undefined, titulo:q('cl-t'), plataforma:q('cl-p'), url:q('cl-u') }, nd = iso(q('cl-d'));
      if(nd !== (fl && fl.agendada_para ? new Date(fl.agendada_para).toISOString() : '')) d.agendada_para = nd;
      t.disabled = true; return api('live_salvar', d).then(function(r){ aberta = r.id; return fim('Live salva.'); }).catch(erro);
    }
    if(a === 'salvar-rapida'){
      t.disabled = true; var fi = box.querySelector('#cl-f');
      return foto(fi && fi.files[0]).then(function(fd){ return api('live_item', { live_id:aberta, nome:q('cl-n'), preco_venda:num(q('cl-pr')), quantidade:parseInt(q('cl-q'), 10) || 0, loja_id:q('cl-l'), foto_data:fd, liberado:box.querySelector('#cl-lib').checked }); })
        .then(function(){ return fim('Peça cadastrada.'); }).catch(erro);
    }
    if(a === 'salvar-estoque'){
      t.disabled = true; return api('live_item', { live_id:aberta, produto_id:form.produto.id, preco_venda:num(q('cl-epr')), quantidade:parseInt(q('cl-eq'), 10) || 0, loja_id:q('cl-el'), liberado:box.querySelector('#cl-elib').checked })
        .then(function(){ return fim('Peça adicionada à live.'); }).catch(erro);
    }
    if(a === 'ao_vivo' || a === 'encerrada'){
      if(a === 'encerrada' && !confirm('Encerrar a live? As peças que sobraram voltam ao estoque da loja.')) return;
      if(a === 'ao_vivo' && !confirm('Entrar ao vivo agora? A quantidade das peças sai do estoque das lojas e a página vilaca.app/live abre para as clientes.')) return;
      t.disabled = true; return api('live_status', { id:aberta, status:a }).then(function(){ return fim(a === 'ao_vivo' ? 'Live no ar.' : 'Live encerrada.'); }).catch(erro);
    }
    if(a === 'liberar' || a === 'esconder'){ t.disabled = true; return api('live_liberar', { item_id:t.dataset.item, liberado:a === 'liberar' }).then(function(){ return fim(a === 'liberar' ? 'Peça disponível para as clientes.' : 'Peça guardada.'); }).catch(erro); }
    if(a === 'remover'){ if(!confirm('Tirar esta peça da live?')) return; t.disabled = true; return api('live_item_remover', { item_id:t.dataset.item }).then(function(){ return fim('Peça tirada.'); }).catch(erro); }
  }
  window.CfgLive = { montar:function(el){ if(!el) return; if(box !== el){ box = el; box.addEventListener('click', clique); } box.innerHTML = '<p class="dica">Carregando as lives…</p>'; carregar(); } };
})();
