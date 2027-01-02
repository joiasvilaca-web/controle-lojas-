/* Cupom das vias (impressora de bobina) — um só lugar para Pedido, Venda, Orçamento e Reserva.
 * Cada cupom tem a sua configuração em config.impressao.cupons[tipo] (largura, texto, traço, rodapé,
 * altura total e margens). O que não estiver configurado usa os valores gerais de config.impressao.
 *   Cupom.cfg(config, tipo)                       -> configuração final do cupom
 *   Cupom.html(cfg, titulo, conteudoHtml, codigo) -> documento HTML do cupom
 *   Cupom.imprimir(config, titulo, conteudo, codigo) -> abre a janela e imprime
 *   Cupom.exemplo(tipo, campos)                   -> conteúdo de exemplo (prévia em Configurações)
 */
(function(){
  var ESCALA = { pequena:{ base:12, titulo:14, sub:11 }, media:{ base:14, titulo:17, sub:12.5 }, grande:{ base:16.5, titulo:20, sub:14.5 } };
  var TIPO_POR_TITULO = { 'Venda':'vendas', 'Reserva':'reservas', 'Ordem de Serviço':'os', 'Orçamento':'orcamentos' };
  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  function num(v, d){ var n = Number(v); return isFinite(n) ? n : d; }
  function cfg(config, tipo){
    var g = (config && config.impressao) || {};
    var c = (g.cupons && g.cupons[tipo]) || {};
    function v(k, d){ return c[k]!==undefined && c[k]!=='' ? c[k] : (g[k]!==undefined ? g[k] : d); }
    return {
      larguraBobina: num(v('larguraBobina', 80), 80),
      escalaTexto: v('escalaTexto', 'media'),
      negrito: v('negrito', true) !== false,
      reforcoTraco: !!v('reforcoTraco', false),
      mensagemRodape: String(v('mensagemRodape', '') || ''),
      logo: v('logo', true) !== false,
      alturaMm: Math.max(0, num(c.alturaMm, 0)),
      margemSupMm: 0,   // 01/12 (Felipe): sem sobra de papel em cima e embaixo — a margem salva na configuração (6 mm) não vale mais
      margemInfMm: 0,
    };
  }
  /* Área que a cabeça térmica realmente imprime (bobina 80 mm → 72 mm; 58 mm → 48 mm).
   * Com a largura cheia da bobina o texto era cortado nas bordas (ex.: "liente:" em vez de "Cliente:"). */
  function areaImpressaoMm(larg){ larg = Number(larg)||80; return larg>=80 ? larg-8 : (larg>=58 ? larg-10 : Math.max(30, larg-4)); }
  var LOGO_IMP = 'data:image/png;base64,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';
  /* R-411: endereço do jsbarcode.min.js = a mesma pasta deste cupom.js (vale em qualquer página que o carregue). */
  var JSB_LOCAL = (function(){ try{ var src = (document.currentScript && document.currentScript.src) || ''; return src.replace(/[^\/]*$/, '') + 'jsbarcode.min.js'; }catch(e){ return '/jsbarcode.min.js'; } })();
  function html(c, titulo, conteudoHtml, codigoVia, topoHtml){
    var px = ESCALA[c.escalaTexto] || ESCALA.media;
    var peso = c.negrito ? 700 : 400;
    var reforco = c.reforcoTraco ? 'text-shadow:0.3px 0 0 currentColor, -0.3px 0 0 currentColor;' : '';
    var rodape = (c.mensagemRodape||'').trim();
    var viaCliente = !!TIPO_POR_TITULO[titulo] || /grava[cç][aã]o/i.test(String(titulo||''));   // 07/11: convite para o cliente chamar no WhatsApp de atendimento (conversa iniciada por ele)
    var alturaCss = c.alturaMm > 0 ? 'height:'+c.alturaMm+'mm; overflow:hidden;' : '';
    var codigoHtml = codigoVia ? '<div class="linha"></div><div class="barcode-wrap"><svg id="barcodeSvg"></svg></div><div style="text-align:center; font-weight:900; letter-spacing:.06em; font-size:22px; line-height:1.15; margin-top:4px;">VIA '+esc(codigoVia)+'</div>' : '';
    return '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>'+esc(titulo)+'</title>'
      /* R-411 (29/12): o código de barras vem do próprio site (jsbarcode.min.js); a internet de fora (CDN) fica só de reserva.
         Antes dependia só do CDN: se ele demorasse, a via saía SEM o código de barras. */
      + (codigoVia ? '<script src="'+JSB_LOCAL+'" onerror="var s=document.createElement(\'script\');s.src=\'https://cdn.jsdelivr.net/npm/jsbarcode@3.11.5/dist/JsBarcode.all.min.js\';document.head.appendChild(s);"><\/script>' : '')
      + '<style>@page{ margin:0; } *{ -webkit-print-color-adjust:exact; print-color-adjust:exact; }'
      + 'body{ font-family:"Courier New", monospace; box-sizing:border-box; width:'+areaImpressaoMm(c.larguraBobina)+'mm; margin:0 auto; padding:'+c.margemSupMm+'mm 0 '+c.margemInfMm+'mm; '+alturaCss+' color:#000; font-weight:'+peso+'; font-size:'+px.base+'px; line-height:1.42; -webkit-font-smoothing:none; '+reforco+' }'
      + '.titulo{ font-size:'+px.titulo+'px; font-weight:800; text-align:center; letter-spacing:.02em; } .sub{ font-size:'+px.sub+'px; color:#000; text-align:center; }'
      + 'hr{ border:0; border-top:1px dashed #000; margin:6px 0; } .linha{ border-top:1px dashed #000; margin:6px 0; } .rodape{ text-align:center; margin-top:10px; font-size:'+px.sub+'px; } b{ font-weight:800; }'
      + '.assinatura{ border-top:1px solid #000; margin-top:26px; } .destaque{ font-weight:800; font-size:'+Math.round(px.base*1.25)+'px; }'
      + '.barcode-wrap{ text-align:center; margin-top:6px; } .barcode-wrap svg{ max-width:100%; }'
      + 'html{ margin:0; padding:0; height:auto; background:#fff; } body{ display:flow-root; } body > :first-child{ margin-top:0 !important; } body > :last-child{ margin-bottom:0 !important; }'
      + '@media print{ html{ height:auto !important; } }</style></head><body>'
      + (topoHtml && topoHtml.indexOf('cupom-tarja') >= 0 ? topoHtml : '')   /* R-434: a tarja fica no topo de tudo, acima da logo */
      + (c.logo && !/^via (caixa|f[aá]brica)/i.test(String(titulo||'')) ? '<div style="text-align:center; margin:0 0 4px;"><img src="'+LOGO_IMP+'" alt="Vilaça App" style="width:'+Math.round(areaImpressaoMm(c.larguraBobina)*0.55)+'mm; height:auto;"></div>' : '')
      + (topoHtml && topoHtml.indexOf('cupom-tarja') < 0 ? topoHtml : '') + codigoHtml + conteudoHtml + (rodape ? '<div class="linha"></div><div class="rodape">'+esc(rodape)+'</div>' : '')
      + (viaCliente ? '<div class="linha"></div><div class="rodape" style="margin-top:4px;"><b>Fale com a gente no WhatsApp</b><br>(32) 98830-7617<br>Mande um &quot;oi&quot; para receber novidades.</div>' : '')
      + '</body></html>';
  }

  /* 01/12 (Felipe): topo da VIA FÁBRICA — peso de entrada (já preenchido ao lançar a via), peso de saída (a mão, ao sair),
   * quadro para esboço da peça e quadrado SOBRA. Fica acima do código de barras. */
  function topoFabrica(){
    /* R-406 (29/12, Felipe): só o DESENHO, menor. O peso já sai escrito em cada item da via; saíram o peso à mão, o peso de saída e a SOBRA. */
    var caixa = 'border:1.5px solid #000; border-radius:4px; box-sizing:border-box;';
    var lab = 'font-weight:800; font-size:11px; letter-spacing:.02em; margin:0 0 1px;';
    return '<div style="'+caixa+' min-height:18mm; padding:1mm 1.5mm; margin:0 0 2mm;"><div style="'+lab+'">DESENHO:</div></div>';
  }
  function desenharCodigo(win, codigoVia, depois){
    if(!codigoVia){ setTimeout(depois, 150); return; }
    var tent = 0;
    (function espera(){
      if(win.JsBarcode || tent++ > 50){
        try{ if(win.JsBarcode) win.JsBarcode(win.document.getElementById('barcodeSvg'), codigoVia, { format:'CODE128', width:2, height:42, displayValue:false, margin:0 }); }catch(e){}
        setTimeout(depois, 150);
      } else setTimeout(espera, 120);
    })();
  }
  /* 27/11 (Felipe): imprime direto, sem abrir janela (iframe invisível): clicou, imprimiu. O corte usa a altura EXATA do conteúdo
   * (antes a janela de 700 px forçava ~185 mm de folha, sobrando branco em cima e embaixo). Para o navegador não tratar cupom curto
   * como paisagem (saía "virado"), a página nunca fica mais baixa que larga. Sem o diálogo: abrir o Chrome com --kiosk-printing. */
  function imprimir(config, titulo, conteudoHtml, codigoVia, tipo, topoHtml){
    var c = cfg(config, tipo || TIPO_POR_TITULO[titulo] || 'vendas');
    var f = document.createElement('iframe');
    f.setAttribute('aria-hidden','true'); f.tabIndex = -1;
    f.style.cssText = 'position:fixed;left:-10000px;top:0;width:'+Math.round(c.larguraBobina*3.78)+'px;height:600px;border:0;opacity:0;pointer-events:none;';
    document.body.appendChild(f);
    var w = f.contentWindow;
    if(!w){ if(!imprimir.silencioso) alert('Não foi possível preparar a impressão.'); f.remove(); return false; }
    w.document.open(); w.document.write(html(c, titulo, conteudoHtml, codigoVia, topoHtml)); w.document.close();
    var limpar = function(){ setTimeout(function(){ try{ f.remove(); }catch(e){} }, 1000); };
    desenharCodigo(w, codigoVia, function(){
      try{
        var d = w.document;
        var h = Math.max(d.body.getBoundingClientRect().height, d.body.offsetHeight);
        var mm = c.alturaMm > 0 ? c.alturaMm : Math.max(Math.ceil(h * 25.4 / 96), Number(c.larguraBobina) + 1);   // 01/12: corte na altura exata; cupom curto (Via Caixa) nunca fica mais baixo que a bobina é larga, senão o Chrome imprime VIRADO (paisagem)
        var st = d.createElement('style'); st.textContent = '@page{ size:'+c.larguraBobina+'mm '+mm+'mm; margin:0; } html,body{ height:auto !important; min-height:0 !important; }'; d.head.appendChild(st);
        /* 27/11: o Chrome usa o @page do documento PRINCIPAL ao imprimir um iframe (por isso saía folha grande, com data e endereço no papel).
           Repete a regra aqui, só durante a impressão. */
        var pg = document.createElement('style'); pg.setAttribute('data-cupom-page','1'); pg.textContent = '@page{ size:'+c.larguraBobina+'mm '+mm+'mm; margin:0; }'; document.head.appendChild(pg);
        /* R-411: o módulo roda dentro da tela principal (index). Sem a mesma regra LÁ, o navegador usa a folha padrão dela:
           saía com margem, com a data e o título em cima, o endereço do app embaixo e papel sobrando. */
        var pgTopo = null;
        try{ if(window.top && window.top !== window && window.top.document){ pgTopo = window.top.document.createElement('style'); pgTopo.setAttribute('data-cupom-page','1'); pgTopo.textContent = pg.textContent; window.top.document.head.appendChild(pgTopo); } }catch(e){ pgTopo = null; }
        var tirar = function(){ try{ pg.remove(); }catch(e){} try{ if(pgTopo) pgTopo.remove(); }catch(e){} };
        try{ w.addEventListener('afterprint', function(){ setTimeout(tirar, 500); }); }catch(e){}
        setTimeout(tirar, 120000);
      }catch(e){}
      try{ w.addEventListener('afterprint', limpar); }catch(e){}
      try{ w.focus(); w.print(); }catch(e){ console.error('print', e); }
      setTimeout(function(){ try{ f.remove(); }catch(e){} }, 120000);
    });
    return true;
  }
  /* Prévia dentro de um iframe (Configurações › Impressão › Ver cupom). */
  function previa(iframe, c, titulo, conteudoHtml, codigoVia){
    iframe.srcdoc = html(c, titulo, conteudoHtml, codigoVia);
    iframe.onload = function(){
      var w = iframe.contentWindow;
      desenharCodigo(w, codigoVia, function(){
        try{ iframe.style.height = (Math.max(w.document.body.scrollHeight, w.document.documentElement.scrollHeight) + 8) + 'px'; }catch(e){}
      });
    };
  }
  function exemplo(tipo, campos){
    campos = campos || {};
    var on = function(k){ return campos[k] !== false; };
    var L = [];
    var T = { os:'ORDEM DE SERVIÇO', vendas:'VENDA', orcamentos:'ORÇAMENTO', reservas:'RESERVA' }[tipo] || 'VIA';
    L.push('<div class="titulo">'+T+'</div><div class="sub">REFORMA JOIAS</div><div class="sub">01/11/2026</div><div class="linha"></div>');
    if(on('cliente')) L.push('<div><b>Cliente:</b> MARIA APARECIDA SILVA</div>');
    if(on('telefone')) L.push('<div><b>Telefone:</b> (32) 99999-0000</div>');
    if(tipo==='os' && on('servico')) L.push('<div><b>Serviço:</b> SERVIÇO SEM CRAVAÇÃO</div>');
    if(tipo==='os' && on('descricao')) L.push('<div><b>Descrição:</b> AJUSTE DE ARO E POLIMENTO</div>');
    if(on('vendedora')) L.push('<div><b>Vendedora:</b> CAMILA</div>');
    if(tipo!=='os' && on('itens')){ L.push('<div class="linha"></div><div><b>'+(tipo==='reservas'?'JOIAS RESERVADAS':'ITENS')+'</b></div><div>9 ANEL OURO 18K x1 — R$ 1.250,00</div><div>9 BRINCO PEROLA x1 — R$ 480,00</div>'); }
    if(on('valores')){ L.push('<div class="linha"></div><div>Valor total: R$ 1.730,00</div>'); if(tipo==='vendas'||tipo==='os') L.push('<div>Recebido: R$ 1.730,00</div><div>A receber: R$ 0,00</div>'); }
    if(tipo==='vendas' && on('formaPagamento')) L.push('<div>PIX: R$ 1.730,00</div>');
    if(tipo==='orcamentos' && on('validade')) L.push('<div><b>Validade:</b> 15/11/2026</div>');
    if(tipo==='reservas' && on('prazo')) L.push('<div class="linha"></div><div><b>Reservado até 08/11/2026 14:30</b></div><div style="font-size:11px;">Reserva sem pagamento. Após o prazo, a peça volta para a venda.</div>');
    if(tipo==='os' && on('assinatura')) L.push('<div class="assinatura"></div><div class="sub">Assinatura do cliente</div>');
    return L.join('');
  }
  /* 06/11: padrão para impressora térmica de cupom não fiscal (Elgin e similares, bobina 80 mm).
   * Aplica o mesmo ajuste a TODAS as vias (Pedido, Venda, Orçamento, Reserva, Gravações, Transferências).
   * Margem inferior de 6 mm evita a guilhotina cortar a última linha; a superior fica mínima. */
  var TIPOS_CUPOM = ['os','vendas','orcamentos','reservas','gravacoes','transferencias'];
  function padraoTermico(config, largura){
    config.impressao = config.impressao || {};
    config.impressao.cupons = config.impressao.cupons || {};
    var p = { larguraBobina: largura===58 ? 58 : 80, escalaTexto:'media', negrito:true, reforcoTraco:false, alturaMm:0, margemSupMm:1, margemInfMm:6 };
    config.impressao.larguraBobina = p.larguraBobina; config.impressao.escalaTexto = p.escalaTexto; config.impressao.negrito = p.negrito; config.impressao.reforcoTraco = p.reforcoTraco;
    TIPOS_CUPOM.forEach(function(t){ config.impressao.cupons[t] = Object.assign({}, config.impressao.cupons[t]||{}, p); });
    return p;
  }
  /* Cupom de teste: régua da área imprimível + linhas de texto, para conferir largura, corte e espaços na impressora. */
  function teste(config, tipo){
    var c = cfg(config, tipo || 'vendas'); var area = areaImpressaoMm(c.larguraBobina);
    var agora = new Date().toLocaleString('pt-BR');
    var conteudo = '<div class="titulo">TESTE DE IMPRESSÃO</div><div class="sub">'+esc(agora)+'</div><div class="linha"></div>'
      + '<div style="border:1.5px solid #000; padding:2px 4px; text-align:center; font-weight:800;">◄ borda esquerda e direita ►</div>'
      + '<div style="margin:6px 0 2px; height:7px; background:repeating-linear-gradient(to right,#000 0,#000 1px,transparent 1px,transparent 10mm); border-bottom:1px solid #000;"></div>'
      + '<div class="sub" style="text-align:left;">cada traço = 1 cm · largura total '+area+' mm</div>'
      + '<div><b>Bobina:</b> '+c.larguraBobina+' mm (imprime '+area+' mm)</div>'
      + '<div><b>Texto:</b> '+esc(c.escalaTexto)+' · <b>Margens:</b> '+c.margemSupMm+' mm topo / '+c.margemInfMm+' mm base</div>'
      + '<div class="linha"></div><div>Cliente: MARIA APARECIDA DA SILVA</div><div>Valor total: R$ 1.730,00</div><div>0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZ</div>'
      + '<div class="linha"></div><div class="sub">Confira: as duas bordas inteiras, nenhuma letra cortada e a última linha abaixo, antes do corte.</div>';
    imprimir(config, 'Teste de impressão', conteudo, '', tipo || 'vendas');
  }
  /* R-434: tarja preta com o texto em branco no topo da via. É um desenho (SVG), não cor de fundo: sai na impressão mesmo com "gráficos de plano de fundo" desligado. */
  function tarja(texto){
    var t = String(texto||'').replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; });
    return '<div class="cupom-tarja" style="margin:0 0 6px;"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 50" width="100%" role="img" aria-label="'+t+'" style="display:block;"><rect width="300" height="50" fill="#000"/><text x="150" y="36" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="900" font-size="32" letter-spacing="8" fill="#fff">'+t+'</text></svg></div>';
  }
  window.Cupom = { tarja: tarja, topoFabrica: topoFabrica, cfg: cfg, html: html, imprimir: imprimir, previa: previa, exemplo: exemplo, padraoTermico: padraoTermico, teste: teste, TIPOS: TIPOS_CUPOM, TIPO_POR_TITULO: TIPO_POR_TITULO };
})();
