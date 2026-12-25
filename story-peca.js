/* R-393 (Felipe): "Story da peça" — monta no aparelho um PNG 1080×1920 para baixar e postar.
   Preço e parcelas vêm PRONTOS da loja on line (online-public, op "peca"): aqui não se refaz conta nenhuma.
   Sem IA, sem custo, nada é gravado no banco. */
(function(){
  'use strict';
  var L = 1080, A = 1920;
  var COR = { bege:'#F1E8D8', perola:'#FFFDF8', linha:'#E3D5BC', vinho:'#5A1633', vinho2:'#3A0E21', ouro:'#A67A1E', ouroClaro:'#E9C56A', verde:'#0B6B4F', tinta:'#2B1A22', suave:'#6A5560' };
  var SELOS = { '':'Sem selo', ouro:'Ouro 18k', prata:'Prata 925', relogio:'Relógio' };

  var semAcento = function(t){ return String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(); };
  var brl = function(v){ return 'R$ ' + Number(v||0).toLocaleString('pt-BR',{ minimumFractionDigits:2, maximumFractionDigits:2 }); };

  // Selo só quando o cadastro diz o material com clareza; na dúvida, sem selo (a pessoa escolhe).
  function materialSelo(nome, categoria){
    var t = semAcento(nome + ' ' + categoria);
    if (/\brelogios?\b/.test(t)) return 'relogio';
    if (/folhead|banhad|\bbanho\b|semijoia|semi-joia|\baco\b/.test(t)) return '';
    var prata = /\bprata\b|\b925\b/.test(t), ouro = /\bouro\b|\b18 ?k\b/.test(t);
    if (prata && ouro) return '';
    return prata ? 'prata' : (ouro ? 'ouro' : '');
  }
  function fraseSugerida(selo, nome, categoria){
    // O material já aparece no selo: a frase não repete "ouro 18k"/"prata 925".
    if (selo === 'ouro') return /alianca/.test(semAcento(nome + ' ' + categoria)) ? 'O par dos seus sonhos' : 'Feito pra durar pra sempre';
    if (selo === 'prata') return 'Para usar todos os dias';
    if (selo === 'relogio') return 'Presente que marca o tempo';
    return '';
  }
  // Resposta da online-public → o que o story pode mostrar.
  function dadosPreco(r){
    if (r && r.ligada === false) return { aviso:'A loja está desligada agora. O story sai sem preço.' };
    var p = r && r.peca;
    if (!p || p.disponivel === false || !(Number(p.preco) > 0)) return { aviso:'Esta peça não está à venda na loja agora. O story sai sem preço.' };
    var pc = p.parcela && p.parcela.n >= 2 ? { n:p.parcela.n, valor:p.parcela.valor } : null;
    return { preco:Number(p.preco), precoDe: Number(p.precoDe) > Number(p.preco) ? Number(p.precoDe) : null, parcela:pc };
  }
  function textosPreco(d){
    if (!d || !d.preco) return null;
    return { de: d.precoDe ? brl(d.precoDe) : '', avista: brl(d.preco) + ' à vista', parcela: d.parcela ? 'ou ' + d.parcela.n + 'x de ' + brl(d.parcela.valor) : '' };
  }
  // Capa do app; sem capa, a primeira; sem foto do app, a que a loja devolve.
  function fotoDaPeca(fotos, peca){
    var l = (fotos || []).filter(function(f){ return f && f.url; });
    var capa = l.filter(function(f){ return f.capa; })[0] || l[0];
    return capa ? capa.url : ((peca && peca.foto) || '');
  }
  // Quebra em até `max` linhas, diminuindo a letra; na última hipótese corta com reticências.
  function ajustarTexto(medir, texto, largura, max, tam, minimo){
    var palavras = String(texto||'').trim().split(/\s+/).filter(Boolean);
    for (var f = tam; ; f -= 2) {
      var linhas = [], atual = '', estourou = false;
      for (var i = 0; i < palavras.length; i++) {
        var w = palavras[i];
        if (medir(w, f) > largura) { estourou = true; while (w.length > 1 && medir(w + '…', f) > largura) w = w.slice(0, -1); w += '…'; }
        var tenta = atual ? atual + ' ' + w : w;
        if (medir(tenta, f) <= largura) atual = tenta; else { if (atual) linhas.push(atual); atual = w; }
      }
      if (atual) linhas.push(atual);
      if (linhas.length <= max && (!estourou || f <= minimo)) return { linhas:linhas, tam:f };
      if (f <= minimo) {
        var corte = linhas.slice(0, max), u = corte[max-1];
        while (u.length > 1 && medir(u + '…', f) > largura) u = u.slice(0, -1);
        corte[max-1] = u.replace(/…$/,'') + '…';
        return { linhas:corte, tam:f };
      }
    }
  }

  var fontesProntas = null;
  function fontes(){
    if (fontesProntas) return fontesProntas;
    var lista = [['StoryTitulo','marcellus-latin-400-normal','400'],['StoryTexto','figtree-latin-400-normal','400'],['StoryTexto','figtree-latin-600-normal','600'],['StoryTexto','figtree-latin-700-normal','700']];
    fontesProntas = Promise.all(lista.map(function(f){
      return new FontFace(f[0], 'url(/cli/fonts/' + f[1] + '.woff2)', { weight:f[2] }).load().then(function(ff){ document.fonts.add(ff); }).catch(function(){});
    }));
    return fontesProntas;
  }

  // Desenha o story no canvas. `d`: { logo, foto (imagens ou null), frase, nome, selo, preco (textosPreco ou null) }
  function desenhar(cv, d){
    cv.width = L; cv.height = A;
    var c = cv.getContext('2d'), titulo = 'StoryTitulo, Georgia, serif', texto = 'StoryTexto, system-ui, sans-serif';
    var caixa = function(x, y, w, h, r){ c.beginPath(); c.moveTo(x+r, y); c.arcTo(x+w, y, x+w, y+h, r); c.arcTo(x+w, y+h, x, y+h, r); c.arcTo(x, y+h, x, y, r); c.arcTo(x, y, x+w, y, r); c.closePath(); };
    var escrever = function(t, y, fonte, cor){ c.font = fonte; c.fillStyle = cor; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillText(t, L/2, y); };
    var medirCom = function(familia, peso){ return function(t, f){ c.font = peso + ' ' + f + 'px ' + familia; return c.measureText(t).width; }; };

    c.fillStyle = COR.bege; c.fillRect(0, 0, L, A);
    c.fillStyle = COR.vinho; c.fillRect(0, 0, L, 500);
    c.fillStyle = COR.ouroClaro; c.fillRect(0, 500, L, 6);
    if (d.logo) c.drawImage(d.logo, (L-400)/2, 180, 400, 292);
    else escrever('Vilaça Joias', 370, '400 104px ' + titulo, COR.ouroClaro);

    // Blocos de texto medidos de baixo para cima; a foto ocupa o que sobrar (o nome nunca empurra nada para fora).
    var fr = d.frase ? ajustarTexto(medirCom(texto, '600'), d.frase, 900, 2, 40, 30) : null;
    var nm = ajustarTexto(medirCom(titulo, '400'), d.nome, 920, 3, 66, 44);
    var alt = 0;
    if (fr) alt += fr.linhas.length * Math.round(fr.tam * 1.25) + 14;
    alt += nm.linhas.length * Math.round(nm.tam * 1.12) + 10;
    if (d.preco) alt += (d.preco.de ? 46 : 0) + 92 + (d.preco.parcela ? 54 : 0);
    var fimTexto = 1578, topoTexto = fimTexto - alt;

    var fy = 540, fh = Math.max(420, topoTexto - (d.selo ? 56 : 28) - fy), fx = 110, fw = 860;
    c.save(); c.shadowColor = 'rgba(58,14,33,.18)'; c.shadowBlur = 40; c.shadowOffsetY = 14; c.fillStyle = '#FFFFFF'; caixa(fx, fy, fw, fh, 36); c.fill(); c.restore();
    if (d.foto) {
      var iw = d.foto.naturalWidth || d.foto.width, ih = d.foto.naturalHeight || d.foto.height;
      var k = Math.min((fw-40)/iw, (fh-40)/ih), w = iw*k, h = ih*k;   // inteira (contain): não corta nem distorce a joia
      c.drawImage(d.foto, fx + (fw-w)/2, fy + (fh-h)/2, w, h);
    } else escrever('Vilaça Joias', fy + fh/2 + 20, '400 60px ' + titulo, COR.linha);

    // Selo do material: uma plaqueta só, presa na base da foto.
    if (d.selo) {
      c.font = '700 36px ' + texto; var sw = c.measureText(d.selo).width + 76, sy = fy + fh - 36;
      c.fillStyle = COR.vinho; caixa((L-sw)/2, sy, sw, 72, 36); c.fill();
      c.strokeStyle = COR.ouroClaro; c.lineWidth = 3; c.stroke();
      escrever(d.selo, sy + 49, '700 36px ' + texto, COR.ouroClaro);
    }

    var y = topoTexto;
    if (fr) { var lf = Math.round(fr.tam*1.25); fr.linhas.forEach(function(t){ y += lf; escrever(t, y - Math.round(fr.tam*.25), '600 ' + fr.tam + 'px ' + texto, COR.ouro); }); y += 14; }
    var ln = Math.round(nm.tam*1.12);
    nm.linhas.forEach(function(t){ y += ln; escrever(t, y - Math.round(nm.tam*.2), '400 ' + nm.tam + 'px ' + titulo, COR.vinho); });
    y += 10;
    if (d.preco) {
      if (d.preco.de) {
        y += 46; escrever(d.preco.de, y-10, '400 34px ' + texto, COR.suave);
        var dw = c.measureText(d.preco.de).width; c.fillStyle = COR.suave; c.fillRect((L-dw)/2, y-22, dw, 3);
      }
      y += 92; escrever(d.preco.avista, y-16, '700 72px ' + texto, COR.verde);
      if (d.preco.parcela) { y += 54; escrever(d.preco.parcela, y-12, '600 38px ' + texto, COR.tinta); }
    }

    var ch = 'Compre pelo vilaca.app';
    c.font = '700 42px ' + texto; var cw = c.measureText(ch).width + 96;
    c.fillStyle = COR.verde; caixa((L-cw)/2, 1604, cw, 90, 45); c.fill();
    escrever(ch, 1663, '700 42px ' + texto, '#FFFFFF');
  }

  function consultarLoja(id){
    return fetch(window.SUPABASE_URL + '/functions/v1/online-public', { method:'POST', headers:{ 'Content-Type':'application/json', apikey:window.SUPABASE_ANON_KEY, Authorization:'Bearer ' + window.SUPABASE_ANON_KEY }, body: JSON.stringify({ op:'peca', id:id }) })
      .then(function(r){ return r.json().then(function(j){ if (r.status === 404 && j && j.error === 'Peça não encontrada') return {}; if (!r.ok || (j && j.error)) throw new Error('consulta'); return j; }); });
  }

  /* Abre a prévia por cima do editor (não mexe no que está digitado nele).
     o: { id, nome, codigo, fotos, carregarImagem(url)->Promise<Image>, valorNaoSalvo } */
  function abrir(o){
    if (document.getElementById('storyOv')) return;
    var ov = document.createElement('div'); ov.id = 'storyOv';
    ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.6);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:14px;';
    var opts = Object.keys(SELOS).map(function(k){ return '<option value="' + k + '">' + SELOS[k] + '</option>'; }).join('');
    ov.innerHTML = '<div style="background:var(--surface,#fff);color:var(--ink,#1d1d1f);border-radius:14px;width:100%;max-width:420px;padding:14px;margin:auto;">'
      + '<h3 style="margin:0 0 8px;font-size:16px;">Story da peça</h3>'
      + '<div id="stAviso" class="small" style="margin-bottom:8px;color:var(--wait,#8a5a00);font-weight:600;"></div>'
      + '<div id="stCarrega" class="muted small" style="padding:30px 0;text-align:center;">Montando o story…</div>'
      + '<canvas id="stCv" style="display:none;width:100%;max-width:300px;margin:0 auto;border-radius:10px;border:1px solid var(--line,#ddd);"></canvas>'
      + '<div class="field" style="margin-top:10px;"><label for="stFrase">Frase de destaque</label><input id="stFrase" maxlength="60" autocomplete="off"></div>'
      + '<div class="field"><label for="stSelo">Selo do material</label><select id="stSelo">' + opts + '</select></div>'
      + '<label style="display:flex;gap:8px;align-items:center;margin:8px 0;cursor:pointer;"><input type="checkbox" id="stPreco"> Mostrar o preço</label>'
      + '<div class="acoes" style="justify-content:flex-end;margin-top:8px;"><button type="button" class="btn" id="stFechar">Fechar</button><button type="button" class="btn btn-accent" id="stBaixar" disabled>Baixar PNG</button></div></div>';
    document.body.appendChild(ov);
    var $ = function(id){ return ov.querySelector('#' + id); };
    var cv = $('stCv'), aberto = true, frasePropria = false;
    var est = { logo:null, foto:null, nome:o.nome, preco:null };
    var avisos = [];
    var fechar = function(){ aberto = false; ov.remove(); };
    $('stFechar').addEventListener('click', fechar);
    ov.addEventListener('click', function(e){ if (e.target === ov) fechar(); });
    var pintar = function(){
      var selo = $('stSelo').value;
      desenhar(cv, { logo:est.logo, foto:est.foto, nome:est.nome, frase:$('stFrase').value.trim(), selo: selo ? SELOS[selo] : '', preco: $('stPreco').checked ? textosPreco(est.preco) : null });
    };

    var loja = consultarLoja(o.id).then(function(r){
      var d = dadosPreco(r);
      if (d.aviso) avisos.push(d.aviso);
      return { d:d, peca:(r && r.peca) || null };
    }).catch(function(){ avisos.push('Não consegui consultar o preço na loja. O story sai sem preço. Feche e tente de novo.'); return { d:null, peca:null }; });

    loja.then(function(x){
      var peca = x.peca;
      est.preco = x.d && x.d.preco ? x.d : null;
      est.nome = (peca && peca.nome) || o.nome;
      var url = fotoDaPeca(o.fotos, peca);
      var foto = url ? o.carregarImagem(url).catch(function(){ avisos.push('Não consegui carregar a foto da peça. O story sai sem foto.'); return null; }) : Promise.resolve(null);
      if (!url) avisos.push('Esta peça não tem foto. O story sai com o fundo da marca.');
      var logo = new Promise(function(ok){ var im = new Image(); im.onload = function(){ ok(im); }; im.onerror = function(){ ok(null); }; im.src = '/logo-vilaca-original.svg'; });
      return Promise.all([foto, logo, fontes()]).then(function(v){
        if (!aberto) return;
        est.foto = v[0]; est.logo = v[1];
        var cat = (peca && peca.categoria) || '';
        var selo = materialSelo(est.nome + ' ' + o.nome, cat);
        $('stSelo').value = selo;
        if (!frasePropria) $('stFrase').value = fraseSugerida(selo, est.nome, cat);
        $('stPreco').checked = !!est.preco; $('stPreco').disabled = !est.preco;
        if (o.valorNaoSalvo) avisos.push('Há um valor digitado e não salvo: o story usa o valor salvo.');
        $('stAviso').textContent = avisos.join(' ');
        $('stFrase').addEventListener('input', function(){ frasePropria = true; pintar(); });
        $('stSelo').addEventListener('change', function(){ if (!frasePropria) $('stFrase').value = fraseSugerida($('stSelo').value, est.nome, cat); pintar(); });
        $('stPreco').addEventListener('change', pintar);
        pintar();
        $('stCarrega').style.display = 'none'; cv.style.display = 'block'; $('stBaixar').disabled = false;
      });
    }).catch(function(){ if (aberto) $('stCarrega').textContent = 'Não consegui montar o story. Feche e tente de novo.'; });

    $('stBaixar').addEventListener('click', function(){
      cv.toBlob(function(b){
        if (!b) { $('stAviso').textContent = 'Não consegui gerar o PNG neste aparelho.'; return; }
        var a = document.createElement('a'), u = URL.createObjectURL(b);
        a.href = u; a.download = 'story-' + (String(o.codigo || o.id).replace(/[^A-Za-z0-9_-]+/g,'-')) + '.png';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function(){ URL.revokeObjectURL(u); }, 4000);
      }, 'image/png');
    });
  }

  window.StoryPeca = { abrir:abrir, desenhar:desenhar, materialSelo:materialSelo, fraseSugerida:fraseSugerida, dadosPreco:dadosPreco, textosPreco:textosPreco, fotoDaPeca:fotoDaPeca, ajustarTexto:ajustarTexto };
})();
