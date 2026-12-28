/* R-387 (19/12, Felipe): pacote CRM de recompra no PDV/Pedido.
 * 1) pop-up de cadastro incompleto ao escolher o cliente (preenche na tela, sem sair do PDV);
 * 2) bloco "É presente?" (para quem / nome / ocasião / lembrar);
 * 3) bloco de aro por anel/aliança;
 * 4) ao salvar a venda/pedido, grava na ficha do cliente: presenteados[] e medidas (reler + mesclar + upsert; nunca bloqueia a venda).
 * Não mexe em CadastroIncompleto (aviso pós-salvar) nem em mountItens. */
(function(){
  var OCASIOES = [['aniversario','Aniversário',1],['natal','Natal',1],['maes','Dia das Mães',1],['namorados','Dia dos Namorados',1],['pais','Dia dos Pais',1],['casamento','Casamento',1],['bodas','Bodas',1],['outra','Outra',1]];
  var PARA_F = ['Esposa','Namorada','Mãe','Filha','Irmã','Outro'], PARA_M = ['Marido','Namorado','Pai','Filho','Irmão','Outro'];
  var ja = {};            // clientes já mostrados nesta página
  window.__crmPresente = null; window.__crmMedidas = []; window.__crmCortesia = null;
  function dig(s){ return String(s == null ? '' : s).replace(/\D/g, ''); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(m){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]; }); }
  function $(id){ return document.getElementById(id); }
  function telOk(t){ var d = dig(t); if(d.length === 13 && d.slice(0,2) === '55') d = d.slice(2); return d.length === 11 && d.charAt(2) === '9' && Number(d.slice(0,2)) >= 11 ? d : ''; }
  function fmtTel(d){ return '(' + d.slice(0,2) + ') ' + d.slice(2,7) + '-' + d.slice(7); }
  function redes(c){ return Array.isArray(c.redesSociais) ? c.redesSociais.filter(Boolean) : []; }
  function handle(s){ s = String(s || '').trim().replace(/^@+/, '').toLowerCase(); return /^[a-z0-9._]{1,30}$/.test(s) ? s : ''; }

  /* ---------- 1) o que falta ---------- */
  function faltandoMinimo(c){
    c = c || {}; var f = [];
    if(!telOk(c.telefone)) f.push('telefone');
    if(!String(c.email || '').trim() && !c.emailRecusado) f.push('email');
    if(!redes(c).length && !c.instagramRecusado) f.push('instagram');
    if(!(String(c.endereco || '').trim() && String(c.numero || '').trim() && String(c.bairro || '').trim() && String(c.cidade || '').trim())) f.push('endereco');
    if(!c.dataNascimento && c.tipoPessoa !== 'PJ') f.push('nascimento');
    return f;
  }

  function css(){
    if($('crmCss')) return;
    var s = document.createElement('style'); s.id = 'crmCss';
    s.textContent = '.crm-ov{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:99990;display:flex;align-items:center;justify-content:center;padding:12px}' +
      '.crm-box{background:#fff;border-radius:12px;max-width:460px;width:100%;max-height:92vh;overflow:auto;padding:18px;box-shadow:0 10px 40px rgba(0,0,0,.3)}' +
      '.crm-box h3{margin:0 0 4px;font-size:17px}.crm-box p{margin:0 0 10px;color:#666;font-size:13px}' +
      '.crm-f{margin:8px 0}.crm-f label{display:block;font-size:12px;font-weight:600;margin-bottom:2px}' +
      '.crm-f input,.crm-f select{width:100%;padding:8px;border:1px solid #ccc;border-radius:8px;font-size:14px;box-sizing:border-box}' +
      '.crm-row{display:flex;gap:6px}.crm-row>*{flex:1}.crm-nq{font-size:12px;color:#8a5a00;background:none;border:0;text-decoration:underline;cursor:pointer;padding:2px 0}' +
      '.crm-bt{display:flex;gap:8px;margin-top:14px}.crm-bt button{flex:1;padding:10px;border-radius:8px;border:1px solid #bbb;background:#fff;font-size:14px;cursor:pointer}' +
      '.crm-bt .crm-ok{background:#6b1d3a;color:#fff;border-color:#6b1d3a}' +
      '.crm-bloco{border:1px solid #e5d9b8;background:#fffaf0;border-radius:10px;padding:10px 12px;margin-top:12px}.crm-bloco h4{margin:0 0 6px;font-size:14px}' +
      '.crm-chip{display:inline-block;padding:6px 12px;margin:2px 4px 2px 0;border:1px solid #bbb;border-radius:16px;background:#fff;cursor:pointer;font-size:13px}.crm-chip.on{background:#6b1d3a;color:#fff;border-color:#6b1d3a}' +
      '.crm-erro{color:#b00020;font-size:12px;margin-top:4px}';
    document.head.appendChild(s);
  }

  /* ---------- pop-up de cadastro ---------- */
  function popupCadastro(c, gw, depois){
    css(); var falta = faltandoMinimo(c); if(!falta.length) return;
    var ov = document.createElement('div'); ov.className = 'crm-ov';
    var h = '<div class="crm-box"><h3>Cadastro incompleto</h3><p>' + esc(c.nome || 'Cliente') + ' — preencha o que puder e salve, ou feche para continuar a venda.</p>';
    if(falta.indexOf('telefone') >= 0) h += '<div class="crm-f"><label>Celular com DDD</label><input id="crm_tel" inputmode="tel" placeholder="(32) 99999-9999"></div>';
    if(falta.indexOf('email') >= 0) h += '<div class="crm-f"><label>E-mail</label><input id="crm_email" type="email" placeholder="nome@email.com"><button class="crm-nq" data-nq="email">Não quer informar</button></div>';
    if(falta.indexOf('instagram') >= 0) h += '<div class="crm-f"><label>Instagram</label><input id="crm_ig" placeholder="@usuario"><button class="crm-nq" data-nq="ig">Não quer informar</button></div>';
    if(falta.indexOf('nascimento') >= 0) h += '<div class="crm-f"><label>Data de nascimento</label><input id="crm_nasc" type="date"></div>';
    if(falta.indexOf('endereco') >= 0) h += '<div class="crm-f"><label>CEP</label><input id="crm_cep" inputmode="numeric" placeholder="00000-000"></div><div class="crm-f"><label>Rua</label><input id="crm_rua"></div><div class="crm-row"><div class="crm-f"><label>Nº</label><input id="crm_num"></div><div class="crm-f"><label>Bairro</label><input id="crm_bai"></div></div><div class="crm-row"><div class="crm-f"><label>Cidade</label><input id="crm_cid"></div><div class="crm-f" style="max-width:70px"><label>UF</label><input id="crm_uf" maxlength="2"></div></div>';
    h += '<div class="crm-erro" id="crm_err"></div><div class="crm-bt"><button id="crm_fechar">Fechar</button><button class="crm-ok" id="crm_salvar">Salvar e continuar</button></div></div>';
    ov.innerHTML = h; document.body.appendChild(ov);
    var recus = {};
    function fechar(){ ov.remove(); if(depois) depois(); }
    ov.querySelectorAll('.crm-nq').forEach(function(b){ b.onclick = function(){ recus[b.dataset.nq] = 1; var i = b.previousElementSibling; if(i) { i.value = ''; i.disabled = true; } b.textContent = 'Ok, não vai perguntar mais'; b.disabled = true; }; });
    var cep = $('crm_cep');
    if(cep) cep.addEventListener('blur', function(){
      var d = dig(cep.value); if(d.length !== 8) return;
      fetch('https://viacep.com.br/ws/' + d + '/json/').then(function(r){ return r.json(); }).then(function(j){
        if(!j || j.erro) return; if(!$('crm_rua').value) $('crm_rua').value = (j.logradouro || '').toUpperCase(); if(!$('crm_bai').value) $('crm_bai').value = (j.bairro || '').toUpperCase();
        if(!$('crm_cid').value) $('crm_cid').value = (j.localidade || '').toUpperCase(); if(!$('crm_uf').value) $('crm_uf').value = j.uf || '';
      }).catch(function(){});
    });
    $('crm_fechar').onclick = fechar;
    $('crm_salvar').onclick = async function(){
      var err = $('crm_err'); err.textContent = ''; var p = {};
      if($('crm_tel') && $('crm_tel').value.trim()){ var t = telOk($('crm_tel').value); if(!t){ err.textContent = 'Celular inválido: use DDD + 9 dígitos.'; return; } p.telefone = fmtTel(t); }
      if($('crm_email') && $('crm_email').value.trim()){ var e = $('crm_email').value.trim().toLowerCase(); if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)){ err.textContent = 'E-mail inválido.'; return; } p.email = e; }
      if(recus.email) p.emailRecusado = true;
      if($('crm_ig') && $('crm_ig').value.trim()){ var g = handle($('crm_ig').value); if(!g){ err.textContent = 'Instagram inválido (letras, números, ponto e _).'; return; } p.__ig = g; }
      if(recus.ig) p.instagramRecusado = true;
      if($('crm_nasc') && $('crm_nasc').value) p.dataNascimento = $('crm_nasc').value;
      if($('crm_rua')){ ['rua:endereco','num:numero','bai:bairro','cid:cidade','uf:estado','cep:cep'].forEach(function(m){ var a = m.split(':'), el = $('crm_' + a[0]); if(el && el.value.trim()) p[a[1]] = el.value.trim().toUpperCase(); }); }
      if(!Object.keys(p).length){ fechar(); return; }
      this.disabled = true; this.textContent = 'Salvando…';
      try{ await salvarNaFicha(c, gw, function(fresh){ var ig = p.__ig; delete p.__ig; Object.assign(fresh, p); if(ig){ var r = redes(fresh); if(r.indexOf(ig) < 0) r.push(ig); fresh.redesSociais = r; } }); }
      catch(ex){ err.textContent = 'Não consegui salvar agora. Pode continuar a venda e preencher depois.'; this.disabled = false; this.textContent = 'Salvar e continuar'; return; }
      fechar();
    };
  }

  /* relê o cliente, aplica a mudança e grava (upsert troca o payload inteiro) */
  async function salvarNaFicha(c, gw, mutar){
    if(!c || !c.id) throw new Error('sem id');
    var r = await gw({ op: 'selectOne', table: 'clientes_cadastro', params: { column: 'id', value: c.id } });
    var fresh = Object.assign({}, (r && !r.error && r.data && r.data.payload) || c);
    mutar(fresh);
    var up = await gw({ op: 'upsert', table: 'clientes_cadastro', params: { row: { id: c.id, payload: fresh } } });
    if(up && up.error) throw new Error(up.error);
    Object.assign(c, fresh); return fresh;
  }

  function aoEscolher(c, gw){
    window.__crmCliente = c || null; window.__crmPresente = null; window.__crmMedidas = []; window.__crmCortesia = null;
    if(!c || !c.id || ja[c.id]) return; ja[c.id] = 1;
    if(!faltandoMinimo(c).length) return;
    setTimeout(function(){ try{ popupCadastro(c, gw); }catch(e){ console.error('crm popup', e); } }, 250);
  }

  /* ---------- 2) É presente? + 3) aro ---------- */
  function generoItens(itens){
    var f = 0, m = 0;
    (itens || []).forEach(function(it){ var n = String(it.produto || '').toUpperCase(); var g = (it.genero || '').toUpperCase();
      if(g === 'M' || (!g && /MASCULIN|HOMEM/.test(n))) m++; else f++; });
    return m > f ? 'M' : 'F';
  }
  function ehAnel(it){ return it && it.produto && /ANEL|ALIAN[CÇ]A/i.test(String(it.produto) + ' ' + String(it.categoria || '')); }
  function ehAlianca(it){ return /ALIAN[CÇ]A/i.test(String(it.produto || '')); }

  /* R-396: mostrar() opcional (só o Pedido usa). Escondido = não valida nem grava; ao voltar, o que foi preenchido reaparece. */
  var redesenhos = [];
  function atualizar(){ redesenhos = redesenhos.filter(function(r){ return document.body.contains(r.el); }); redesenhos.forEach(function(r){ r.render(); }); }
  function montarBlocos(el, getItens, mostrar){
    css(); if(!el) return; var oculto = !!mostrar && !mostrar(); var st = { modo: '', para: '', nome: '', oc: '', data: '', lembrar: '' };
    window.__crmPresente = null; window.__crmMedidas = [];
    function pres(){
      oculto = !!mostrar && !mostrar(); if(oculto) return '';
      var g = generoItens(getItens()), lista = (g === 'M' ? PARA_M : PARA_F);
      var h = '<div class="crm-bloco"><h4>É presente?</h4>';
      [['propria','Para a própria cliente'],['presente','Presente'],['nao','Não informou']].forEach(function(o){ h += '<span class="crm-chip' + (st.modo === o[0] ? ' on' : '') + '" data-m="' + o[0] + '">' + o[1] + '</span>'; });
      if(st.modo === 'presente'){
        h += '<div class="crm-f"><label>Para quem?</label>'; lista.forEach(function(x){ h += '<span class="crm-chip' + (st.para === x ? ' on' : '') + '" data-p="' + x + '">' + x + '</span>'; }); h += '</div>';
        h += '<div class="crm-f"><label>Nome de quem vai ganhar</label><input id="crm_pnome" value="' + esc(st.nome) + '"></div>';
        h += '<div class="crm-f"><label>Ocasião</label><select id="crm_poc"><option value="">—</option>' + OCASIOES.map(function(o){ return '<option value="' + o[0] + '"' + (st.oc === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>';
        if(st.oc === 'outra' || st.oc === 'aniversario' || st.oc === 'casamento' || st.oc === 'bodas') h += '<div class="crm-f"><label>Data (dia/mês)</label><input id="crm_pdata" type="date" value="' + esc(st.data) + '"></div>';
        h += '<div class="crm-f"><label>Quer ser lembrado no ano que vem? (14 dias antes)</label>';
        [['sim','Sim'],['nao','Não']].forEach(function(o){ h += '<span class="crm-chip' + (st.lembrar === o[0] ? ' on' : '') + '" data-l="' + o[0] + '">' + o[1] + '</span>'; }); h += '</div>';
      }
      return h + '</div>';
    }
    function aro(){
      var itens = (getItens() || []).filter(ehAnel); if(!itens.length){ window.__crmMedidas = []; return ''; }
      var n = itens.some(ehAlianca) ? 2 : 1; while(window.__crmMedidas.length < n) window.__crmMedidas.push({ aro: '', quem: '', nome: '' });
      var h = '<div class="crm-bloco"><h4>Aro / numeração</h4>';
      window.__crmMedidas.forEach(function(m, i){ h += '<div class="crm-row" style="margin-bottom:4px"><input data-a="' + i + '" placeholder="Aro" value="' + esc(m.aro) + '" inputmode="numeric" style="max-width:70px"><input data-q="' + i + '" placeholder="Quem usa (ex.: Esposa)" value="' + esc(m.quem) + '"><input data-n="' + i + '" placeholder="Nome" value="' + esc(m.nome) + '"></div>'; });
      return h + '<button class="crm-nq" id="crm_addp">+ adicionar pessoa</button></div>';
    }
    var ult = '';
    function render(){
      var ativo = document.activeElement && document.activeElement.id; var h = pres() + aro(); if(h === ult) return; ult = h; el.innerHTML = h; sync();
      el.querySelectorAll('[data-m]').forEach(function(b){ b.onclick = function(){ st.modo = b.dataset.m; sync(); ult = ''; render(); }; });
      el.querySelectorAll('[data-p]').forEach(function(b){ b.onclick = function(){ st.para = b.dataset.p; sync(); ult = ''; render(); }; });
      el.querySelectorAll('[data-l]').forEach(function(b){ b.onclick = function(){ st.lembrar = b.dataset.l; sync(); ult = ''; render(); }; });
      var pn = $('crm_pnome'); if(pn) pn.oninput = function(){ st.nome = pn.value; sync(); };
      var po = $('crm_poc'); if(po) po.onchange = function(){ st.oc = po.value; sync(); ult = ''; render(); };
      var pd = $('crm_pdata'); if(pd) pd.onchange = function(){ st.data = pd.value; sync(); };
      el.querySelectorAll('[data-a],[data-q],[data-n]').forEach(function(i){ i.oninput = function(){ var k = i.dataset.a != null ? 'a' : i.dataset.q != null ? 'q' : 'n'; var idx = Number(i.dataset[k]); var f = { a: 'aro', q: 'quem', n: 'nome' }[k]; window.__crmMedidas[idx][f] = i.value; ult = ''; }; });
      var add = $('crm_addp'); if(add) add.onclick = function(){ window.__crmMedidas.push({ aro: '', quem: '', nome: '' }); ult = ''; render(); };
    }
    function sync(){ window.__crmPresente = st.modo && !oculto ? { modo: st.modo, paraQuem: st.para, nome: st.nome, ocasiao: st.oc, data: st.data, lembrar: st.lembrar === 'sim' } : null; }
    redesenhos.push({ el: el, render: render }); render(); var t = setInterval(function(){ if(!document.body.contains(el)){ clearInterval(t); return; } if(!document.activeElement || !el.contains(document.activeElement)) render(); }, 1500);
  }

  /* devolve texto de erro (ou '') — chamar antes de salvar */
  function validar(){
    var p = window.__crmPresente;
    if(p && p.modo === 'presente'){
      if(!p.paraQuem) return 'Presente: diga para quem é.';
      if(p.lembrar && ['aniversario','casamento','bodas','outra'].indexOf(p.ocasiao) >= 0 && !p.data) return 'Presente: informe a data para lembrar no ano que vem.';
      if(p.lembrar && !p.ocasiao) return 'Presente: escolha a ocasião para lembrar.';
    }
    var q = window.__crmCortesia;
    if(q && q.ativo){ if(!q.vendaId) return 'Ajuste cortesia: escolha a venda de origem.'; if(!dig(q.aro)) return 'Ajuste cortesia: informe o novo aro.'; }
    return '';
  }
  function dados(){
    var med = (window.__crmMedidas || []).filter(function(m){ return dig(m.aro); }), q = window.__crmCortesia;
    if(q && q.ativo && q.vendaId && dig(q.aro)) med = med.concat([{ aro: q.aro, quem: q.quem || '', nome: q.nome || '' }]);
    return { presente: window.__crmPresente || null, medidasAro: med, cortesia: (q && q.ativo && q.vendaId) ? { vendaId: q.vendaId, via: q.via || '', aro: String(dig(q.aro)), quem: q.quem || '', nome: q.nome || '' } : null };
  }
  /* Pedido: "é ajuste de medida (cortesia) de uma venda nossa?" — liga ao pedido a venda e SUBSTITUI o aro na ficha (o anterior vai pro histórico) */
  function montarCortesia(el, getCliente, getVendas, mostrar){
    css(); if(!el) return; var q = { ativo: false, vendaId: '', via: '', aro: '', quem: '', nome: '' }; window.__crmCortesia = q; var ult = '';
    function vendasDoCliente(){
      var c = getCliente() || {}, n = String(c.nome || '').trim().toUpperCase(), t = dig(c.telefone).slice(-9);
      return (getVendas() || []).filter(function(v){ if(!v || v.status === 'cancelada') return false; var ok = (n && String(v.cliente || '').trim().toUpperCase() === n) || (t.length === 9 && dig(v.telefone).slice(-9) === t);
        return ok && ((v.medidasAro && v.medidasAro.length) || (v.itens || []).some(ehAnel)); }).sort(function(a, b){ return String(b.data || '').localeCompare(String(a.data || '')); }).slice(0, 15);
    }
    function render(){
      if(mostrar && !mostrar()){ window.__crmCortesia = null; ult = ''; el.innerHTML = ''; return; }
      if(q.vendaId && !vendasDoCliente().some(function(v){ return v.id === q.vendaId; })){ q.vendaId = ''; q.via = ''; q.idx = ''; q.quem = ''; q.nome = ''; q.aro = ''; }   // trocou o cliente
      window.__crmCortesia = q;
      var h = '<div class="crm-bloco"><h4>Ajuste de medida (cortesia)?</h4><span class="crm-chip' + (!q.ativo ? ' on' : '') + '" data-c="0">Não</span><span class="crm-chip' + (q.ativo ? ' on' : '') + '" data-c="1">Sim, de uma venda nossa</span>';
      if(q.ativo){
        var vs = vendasDoCliente();
        if(!vs.length) h += '<p class="crm-erro">Não achei venda de anel/aliança deste cliente. Escolha o cliente primeiro.</p>';
        else { h += '<div class="crm-f"><label>Venda de origem</label><select id="crm_cv"><option value="">— escolha —</option>' + vs.map(function(v){ var it = (v.itens || []).filter(ehAnel).map(function(i){ return i.produto; }).join(', ') || 'medida registrada'; return '<option value="' + esc(v.id) + '"' + (q.vendaId === v.id ? ' selected' : '') + '>' + esc((v.data || '') + ' · ' + (v.codigoVia || v.via || v.id) + ' · ' + it) + '</option>'; }).join('') + '</select></div>';
          var v0 = vs.filter(function(v){ return v.id === q.vendaId; })[0];
          if(v0){ var ps = v0.medidasAro || []; if(ps.length){ h += '<div class="crm-f"><label>De quem é a medida?</label><select id="crm_cq"><option value="">— escolha —</option>' + ps.map(function(m, i){ var r = (m.quem || '') + (m.nome ? ' ' + m.nome : '') + ' (aro ' + m.aro + ')'; return '<option value="' + i + '"' + (q.idx === String(i) ? ' selected' : '') + '>' + esc(r.trim()) + '</option>'; }).join('') + '</select></div>'; }
            else h += '<div class="crm-row"><div class="crm-f"><label>Quem usa</label><input id="crm_cqq" value="' + esc(q.quem) + '"></div><div class="crm-f"><label>Nome</label><input id="crm_cqn" value="' + esc(q.nome) + '"></div></div>';
            h += '<div class="crm-f"><label>Novo aro (substitui o anterior na ficha)</label><input id="crm_cna" inputmode="numeric" value="' + esc(q.aro) + '" style="max-width:100px"></div>'; } }
      }
      h += '</div>'; if(h === ult) return; ult = h; el.innerHTML = h;
      el.querySelectorAll('[data-c]').forEach(function(b){ b.onclick = function(){ q.ativo = b.dataset.c === '1'; if(!q.ativo){ q.vendaId = ''; } ult = ''; render(); }; });
      var cv = $('crm_cv'); if(cv) cv.onchange = function(){ q.vendaId = cv.value; var v = vendasDoCliente().filter(function(x){ return x.id === q.vendaId; })[0]; q.via = v ? (v.codigoVia || v.via || '') : ''; q.idx = ''; q.quem = ''; q.nome = ''; ult = ''; render(); };
      var cq = $('crm_cq'); if(cq) cq.onchange = function(){ var v = vendasDoCliente().filter(function(x){ return x.id === q.vendaId; })[0]; var m = v && v.medidasAro && v.medidasAro[Number(cq.value)]; q.idx = cq.value; q.quem = m ? (m.quem || '') : ''; q.nome = m ? (m.nome || '') : ''; };
      var a = $('crm_cna'); if(a) a.oninput = function(){ q.aro = a.value; };
      var qq = $('crm_cqq'); if(qq) qq.oninput = function(){ q.quem = qq.value; }; var qn = $('crm_cqn'); if(qn) qn.oninput = function(){ q.nome = qn.value; };
    }
    redesenhos.push({ el: el, render: render }); render(); var t = setInterval(function(){ if(!document.body.contains(el)){ clearInterval(t); return; } if(!document.activeElement || !el.contains(document.activeElement)) render(); }, 1500);
  }

  /* ---------- 4) grava na ficha depois de salvar ---------- */
  async function registrar(origem, c, gw){
    try{
      var d = dados(); var cli = c || window.__crmCliente; if(!cli || !cli.id) return;
      var p = d.presente, med = d.medidasAro; if(!(p && p.modo === 'presente') && !med.length) return;
      await salvarNaFicha(cli, gw, function(f){
        var lista = Array.isArray(f.presenteados) ? f.presenteados.slice() : []; var agora = Date.now();
        function achar(nome, para){ var n = String(nome || '').trim().toUpperCase(); return lista.find(function(x){ return (n && String(x.nome || '').toUpperCase() === n) || (!n && para && x.paraQuem === para && !x.nome); }); }
        function pessoa(nome, para){ var x = achar(nome, para); if(!x){ x = { id: 'pr_' + agora.toString(36) + Math.random().toString(36).slice(2, 6), paraQuem: para || '', nome: String(nome || '').trim(), aro: '', datas: [], historicoAro: [] }; lista.push(x); } if(para && !x.paraQuem) x.paraQuem = para; return x; }
        if(p && p.modo === 'presente'){
          var x = pessoa(p.nome, p.paraQuem);
          if(p.ocasiao){ var dt = (x.datas || []).find(function(q){ return q.ocasiao === p.ocasiao; }); var nv = { ocasiao: p.ocasiao, data: p.data || '', lembrar: !!p.lembrar, antecedenciaDias: 14, registradoEm: new Date().toISOString().slice(0, 10), origemVia: (origem && (origem.codigoVia || origem.id)) || '' }; if(dt) Object.assign(dt, nv); else (x.datas = x.datas || []).push(nv); }
          x.atualizadoEm = agora;
        }
        med.forEach(function(m){ var x = pessoa(m.nome, m.quem); var a = String(dig(m.aro)); if(x.aro && x.aro !== a){ (x.historicoAro = x.historicoAro || []).push({ aro: x.aro, ate: agora }); } x.aro = a; x.atualizadoEm = agora; });
        f.presenteados = lista;
        var md = Object.assign({}, f.medidas || {}); med.forEach(function(m){ md[String(m.quem || m.nome || 'cliente').toLowerCase()] = { aro: String(dig(m.aro)), nome: m.nome || '', em: agora }; }); f.medidas = md;
      });
    }catch(e){ console.error('crm registrar (não bloqueia a venda)', e); }
  }

  window.CrmCliente = { faltandoMinimo: faltandoMinimo, popupCadastro: popupCadastro, aoEscolher: aoEscolher, montarBlocos: montarBlocos, montarCortesia: montarCortesia, atualizar: atualizar, validar: validar, dados: dados, registrar: registrar, _telOk: telOk, _handle: handle };
})();
