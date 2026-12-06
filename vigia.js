/* 06/12 (Felipe, REGRAS.md R-173) VILACINHA VIGIA — acompanha o preenchimento da via (Pedido novo/edição, Venda, Orçamento).
 * Regras do REGRAS.md checadas na hora (sem custo, sem atraso). Quando algo fere a regra ou parece errado, o Vilacinha aparece
 * na própria tela, explica e mostra o caminho; "Conversar com o Vilacinha" abre o chat (IA) já com a pergunta.
 * Só conversa: não grava nada, não avisa ninguém (decisão do Felipe). As travas do salvar continuam valendo.
 * Uso: Vigia.observar({ tela:'pedido'|'pedido-edicao'|'venda'|'venda-edicao'|'orcamento', raiz, itens, pag, campos:{cliente, telefone, telDDD, telNum, vendedora, status}, original, usuario })
 */
(function(){
  'use strict';
  function num(v){ var n = Number(v); return isFinite(n) ? n : 0; }
  function fm(v){ return 'R$ ' + num(v).toLocaleString('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 }); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function norm(s){ return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim(); }
  function nomeIt(it){ return String(it && (it.produtoNome || it.produto || it.descricao) || 'item').replace(/^\d+\s*-?\s*/, ''); }
  function val(id){ if(!id) return ''; if(typeof id === 'function'){ try{ return String(id() || ''); }catch(e){ return ''; } } var el = document.getElementById(id); return el ? String(el.value || '') : ''; }
  var CLIENTE_GENERICO = /^(CLIENTE|CONSUMIDOR|CONSUMIDOR FINAL|TESTE|SEM NOME|NAO INFORMADO|X+|A+|\.+|-+)$/;
  var CORTESIA_ALTA = 300, DESCONTO_ALTO = 0.6;

  /** Lista do que está errado ou parece errado agora. Cada item: { k, nivel:'erro'|'atencao'|'info', titulo, texto, caminho } */
  function regras(c){
    var out = [], tela = c.tela || '', pedido = /^pedido/.test(tela), venda = /^venda/.test(tela), orc = tela === 'orcamento', edicao = /edicao/.test(tela);
    var itens = ((c.itens && c.itens.itens) || []).filter(function(it){ return it && it._modo === 'ok' && String(it.produto || it.produtoNome || '').trim() && !it.devolvido; });
    itens.forEach(function(it){
      var v = num(it.valorUnitario), nome = nomeIt(it);
      if(!it.semCobranca && !(v > 0)){
        if(pedido) out.push({ k:'zerado:' + it.id, nivel:'erro', titulo:'Item com valor zerado', texto:'"' + nome + '" está sem valor.', caminho:'Se não vai cobrar, toque em CORTESIA ou GARANTIA no item (o valor entra na estatística). Se vai cobrar, digite o valor. Pedido com item zerado não salva.' });
        else out.push({ k:'zerado:' + it.id, nivel:'erro', titulo:'Item sem valor', texto:'"' + nome + '" está sem valor.', caminho: venda ? 'Venda não tem cortesia. Digite o valor do item; se for um serviço sem cobrança, lance como Pedido e marque CORTESIA.' : 'Digite o valor do item para o orçamento sair certo.' });
      }
      var base = num(it.precoOriginal);
      if(!it.semCobranca && base > 0 && v > 0 && v < base * (1 - DESCONTO_ALTO))
        out.push({ k:'desc:' + it.id, nivel:'atencao', titulo:'Desconto muito alto', texto:'"' + nome + '" saiu de ' + fm(base) + ' por ' + fm(v) + ' (' + Math.round((1 - v / base) * 100) + '% a menos).', caminho:'Confira se digitou certo. Desconto acima do normal só com autorização da gerente.' });
      if(it.semCobranca && num(it.valorCheio) >= CORTESIA_ALTA)
        out.push({ k:'cortalta:' + it.id, nivel:'atencao', titulo:(it.semCobranca === 'garantia' ? 'Garantia' : 'Cortesia') + ' em item de valor alto', texto:'"' + nome + '" vale ' + fm(it.valorCheio) + ' e está sem cobrança.', caminho:'Cortesia e garantia são para casos combinados. Confirme com a gerente antes de salvar.' });
    });
    // pagamentos
    var p = c.pag;
    if(p && !orc){
      var pags = (p.pagamentos || []).filter(function(x){ return x && x._modo !== 'editar' && num(x.valor) > 0; });
      var exc = 0;
      if(p._excede != null) exc = num(p._excede);
      else { var soma = 0; try{ soma = (window.CondPag && typeof config !== 'undefined') ? CondPag.somaBase(pags, config) : pags.reduce(function(a, x){ return a + num(x.valor); }, 0); }catch(e){ soma = pags.reduce(function(a, x){ return a + num(x.valor); }, 0); } exc = soma - num(p.valorTotal); }
      if(exc > 0.5 && num(p.valorTotal) > 0) out.push({ k:'excede', nivel:'erro', titulo:'Pagamento maior que o total', texto:'Os pagamentos passam do total em ' + fm(exc) + '.', caminho:'Confira os valores lançados. ' + (pedido ? 'Pedido com pagamento acima do total não salva. ' : '') + 'Se o cliente pagou com ouro a mais, a sobra vira crédito sozinha.' });
      var st = val(c.campos && c.campos.status);
      if(st === 'entregue' && !p.semCobranca){
        var pagos = pags.reduce(function(a, x){ return a + num(x.valorBase != null ? x.valorBase : x.valor); }, 0);
        if(num(p.valorTotal) - pagos > 0.5 && !(p.pagamentos || []).some(function(x){ return x && x.formaId === '__fiado'; }))
          out.push({ k:'entregaSaldo', nivel:'erro', titulo:'Entregar com saldo a pagar', texto:'Falta receber ' + fm(num(p.valorTotal) - pagos) + '.', caminho:'Lance o pagamento antes de marcar ENTREGUE. Peça não sai da loja sem estar paga.' });
      }
    }
    // cliente
    var cli = norm(val(c.campos && c.campos.cliente));
    if(cli && (cli.length < 3 || CLIENTE_GENERICO.test(cli))) out.push({ k:'cliGen', nivel:'atencao', titulo:'Nome do cliente', texto:'"' + cli + '" não identifica o cliente.', caminho:'Use o nome real do cliente. Sem isso não dá para avisar, cobrar nem achar a via depois.' });
    if(pedido && cli.length >= 3){
      var tel = val(c.campos && c.campos.telefone).replace(/\D/g, '');
      if(!tel && c.campos && (c.campos.telDDD || c.campos.telNum)) tel = (val(c.campos.telDDD) + val(c.campos.telNum)).replace(/\D/g, '');
      if(tel.length < 10) out.push({ k:'tel', nivel:'erro', titulo:'Falta o celular do cliente', texto:'O pedido não salva sem o telefone do cliente.', caminho:'Cadastre o celular (DDD + 9 dígitos). É por ele que o cliente recebe a via e o aviso de pronto.' });
    }
    // vendedora diferente de quem está lançando
    var u = c.usuario, vend = norm(val(c.campos && c.campos.vendedora));
    if(u && u.nivel === 'vendedora' && vend && !edicao){
      var meu = norm(u.apelido || u.nome).split(/\s+/)[0];
      if(meu && vend.indexOf(meu) < 0 && norm(u.nome).indexOf(vend.split(/\s+/)[0]) < 0)
        out.push({ k:'vend', nivel:'info', titulo:'Via no nome de outra vendedora', texto:'Você está lançando no nome de ' + vend + '.', caminho:'Se a venda é sua, troque a vendedora: a comissão vai para quem está na via.' });
    }
    // edição: o que mudou em relação ao que já estava gravado
    var o = c.original;
    if(edicao && o){
      var origPags = (o.pagamentos || []).filter(function(x){ return x && num(x.valor) > 0 && x.formaId !== '__fiado'; });
      if(p){
        var agora = (p.pagamentos || []).filter(function(x){ return x && num(x.valor) > 0 && x.formaId !== '__fiado'; });
        var sumO = origPags.reduce(function(a, x){ return a + num(x.valor); }, 0), sumA = agora.reduce(function(a, x){ return a + num(x.valor); }, 0);
        if(sumO - sumA > 0.5) out.push({ k:'tirouPag', nivel:'erro', titulo:'Pagamento já lançado foi retirado', texto:'Saíram ' + fm(sumO - sumA) + ' de pagamentos que já estavam na via.', caminho:'Pagamento recebido não se apaga. Se o cliente pediu o dinheiro de volta, use Cancelar ou Devolver item. Se foi lançado errado, chame a gerente antes de salvar.' });
      }
      var origIt = {}; (o.itens || []).forEach(function(it){ if(it && it.id) origIt[it.id] = it; });
      itens.forEach(function(it){
        var a = origIt[it.id]; if(!a) return;
        var va = num(a.valorUnitario), vn = num(it.valorUnitario);
        if(!a.semCobranca && va > 0 && it.semCobranca) out.push({ k:'zerou:' + it.id, nivel:'erro', titulo:'Item que tinha valor virou ' + (it.semCobranca === 'garantia' ? 'garantia' : 'cortesia'), texto:'"' + nomeIt(it) + '" valia ' + fm(va) + '.', caminho:'Não zere um valor só para a via passar. Cortesia ou garantia depois de lançado só com autorização da gerente — se o cliente pagou, lance o pagamento.' });
        else if(va > 0 && vn > 0 && vn < va - 0.009 && (['entregue', 'pronto'].indexOf(o.status) >= 0 || origPags.length)) out.push({ k:'baixou:' + it.id, nivel:'atencao', titulo:'Valor do item diminuiu', texto:'"' + nomeIt(it) + '" passou de ' + fm(va) + ' para ' + fm(vn) + ' numa via que já ' + (o.status === 'entregue' ? 'foi entregue' : origPags.length ? 'tem pagamento' : 'está pronta') + '.', caminho:'Confira o motivo. Se o valor estava errado, avise a gerente; se o cliente recebeu desconto, ele precisa estar combinado.' });
      });
    }
    return out;
  }

  /* ───────────────────────── balão do Vilacinha (dentro da tela) ───────────────────────── */
  var CSS = '.vg-bal{position:fixed;right:16px;bottom:16px;z-index:99000;max-width:380px;width:calc(100% - 32px);background:var(--surface,#fff);color:var(--ink,#1b1b1b);border:2px solid var(--accent,#7a1f2b);border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.25);padding:12px 14px 10px;font:14px/1.45 system-ui,sans-serif;animation:vgIn .18s ease-out;}'
    + '@keyframes vgIn{from{transform:translateY(10px);opacity:0}to{transform:none;opacity:1}} @media (prefers-reduced-motion:reduce){.vg-bal{animation:none}}'
    + '.vg-bal.erro{border-color:#9b1c1c;} .vg-bal.atencao{border-color:#b7791f;} .vg-top{display:flex;gap:8px;align-items:center;margin-bottom:4px;} .vg-av{width:30px;height:30px;border-radius:50%;background:var(--accent,#7a1f2b);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;flex:0 0 auto;}'
    + '.vg-quem{font-weight:800;} .vg-tit{font-weight:700;margin:2px 0;} .vg-cam{margin-top:6px;padding:6px 8px;border-radius:8px;background:var(--surface-2,#f6f6f6);} .vg-mais{font-size:12.5px;color:var(--ink-faint,#666);margin-top:4px;}'
    + '.vg-acoes{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;} .vg-b{min-height:36px;border-radius:8px;border:1px solid #8a98a5;background:#fff;color:#1b1b1b;font-weight:700;padding:0 12px;cursor:pointer;} .vg-b.pri{background:var(--accent,#7a1f2b);border-color:var(--accent,#7a1f2b);color:#fff;}'
    + '.vg-x{position:absolute;top:6px;right:8px;border:0;background:none;font-size:18px;cursor:pointer;color:inherit;}';
  function css(){ if(document.getElementById('vgCss')) return; var s = document.createElement('style'); s.id = 'vgCss'; s.textContent = CSS; document.head.appendChild(s); }
  function fecharBal(){ var b = document.getElementById('vgBal'); if(b) b.remove(); }
  var PESO = { erro:0, atencao:1, info:2 };

  function mostrar(a, resto){
    css(); fecharBal();
    var b = document.createElement('div'); b.id = 'vgBal'; b.className = 'vg-bal ' + a.nivel; b.setAttribute('role', 'alert');
    b.innerHTML = '<button type="button" class="vg-x" aria-label="Fechar">×</button><div class="vg-top"><span class="vg-av" aria-hidden="true">V</span><span class="vg-quem">Vilacinha</span></div>'
      + '<div class="vg-tit">' + esc(a.titulo) + '</div><div>' + esc(a.texto) + '</div><div class="vg-cam"><b>Caminho:</b> ' + esc(a.caminho) + '</div>'
      + (resto ? '<div class="vg-mais">E mais ' + resto + (resto === 1 ? ' ponto' : ' pontos') + ' para conferir.</div>' : '')
      + '<div class="vg-acoes"><button type="button" class="vg-b pri" data-vg="ok">Entendi</button><button type="button" class="vg-b" data-vg="falar">Conversar com o Vilacinha</button></div>';
    document.body.appendChild(b);
    b.querySelector('.vg-x').onclick = fecharBal;
    b.querySelector('[data-vg="ok"]').onclick = fecharBal;
    b.querySelector('[data-vg="falar"]').onclick = function(){
      fecharBal();
      var pergunta = 'Estou preenchendo uma via no app e você me avisou: "' + a.titulo + ' — ' + a.texto + '". Por que isso é um problema e qual é o jeito certo de fazer? Responda curto, com o passo a passo.';
      try{ if(window.parent && window.parent !== window){ window.parent.postMessage({ type:'vigiaConversar', texto: pergunta }, '*'); return; } }catch(e){}
      try{ if(window.Copiloto && Copiloto.perguntarSobre) Copiloto.perguntarSobre(pergunta); }catch(e){}
    };
    return b;
  }

  var atual = null;
  function observar(ctx){
    if(!ctx || !ctx.raiz) return null;
    if(atual) atual.parar();
    var vistos = {}, timer = null, parado = false;
    function checar(){
      if(parado) return;
      if(!ctx.raiz.isConnected){ parar(); return; }
      var lista; try{ lista = regras(ctx); }catch(e){ console.error('Vigia', e); return; }
      var ativos = {}; lista.forEach(function(a){ ativos[a.k] = 1; });
      Object.keys(vistos).forEach(function(k){ if(!ativos[k]) delete vistos[k]; });   // resolvido: se voltar, avisa de novo
      var novos = lista.filter(function(a){ return !vistos[a.k]; }).sort(function(x, y){ return PESO[x.nivel] - PESO[y.nivel]; });
      if(!novos.length) return;
      novos.forEach(function(a){ vistos[a.k] = 1; });
      mostrar(novos[0], novos.length - 1);
    }
    function agendar(){ clearTimeout(timer); timer = setTimeout(checar, 900); }
    var evs = ['input', 'change', 'click'];
    evs.forEach(function(ev){ document.addEventListener(ev, agendar, true); });
    function parar(){ parado = true; clearTimeout(timer); evs.forEach(function(ev){ document.removeEventListener(ev, agendar, true); }); if(atual && atual.ctx === ctx) atual = null; }
    atual = { ctx:ctx, parar:parar, checar:checar };
    return atual;
  }

  window.Vigia = { observar:observar, regras:regras, fechar:fecharBal };
})();
