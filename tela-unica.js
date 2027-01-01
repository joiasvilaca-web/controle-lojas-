/* R-413 (30/12, Felipe): TELA ÚNICA DE VENDA + PEDIDO (cartão NOVA VENDA do PDV).
 * É a tela do Pedido com um destino por item. Nada é reimplementado: pagamento, agenda, peso, código e impressão são os do Pedido.
 *   8: Leva hoje · Ajuste · Fabricar (obrigatório)   9: Leva hoje · Ajuste   serviço: vai sozinho para a Fábrica
 *   O AJUSTE vira um item de serviço ligado à peça (ajusteDe), que entra como Oficina no total, no peso e no fechamento.
 *   Nada para a Fábrica = VENDA: segue para a tela de Venda já preenchida. */
(function(){
  'use strict';
  const ATIVA = new URLSearchParams(location.search).get('modo') === 'unica';
  let confirmado = '';   // assinatura dos itens conferidos (mudou item = conferir de novo)
  let ctx = null;        // { holder, redesenhar, cliente(), vendedora(), descricao() }

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const nome = it => String((it && it.produto) || '').trim();
  const eh8 = it => it && it.tipoItem !== 'servico' && /^8/.test(nome(it));
  const eh9 = it => it && it.tipoItem !== 'servico' && /^9/.test(nome(it));
  const cheio = it => !!(it && (it.produtoEstoqueId || nome(it)));
  const ehAjuste = it => !!(it && it.ajusteDe);
  const deVitrine = it => !!(it && (it.destino === 'leva' || it.destino === 'ajuste'));
  const vaiFabrica = it => !!it && (it.tipoItem === 'servico' || it.destino === 'fabricar');
  const lista = itens => (itens || []).filter(it => cheio(it) && !it.devolvido);

  const opcoes = it => eh8(it) ? ['leva', 'ajuste', 'fabricar'] : eh9(it) ? ['leva', 'ajuste'] : [];
  const ROTULO = { leva:['Leva hoje', 'Sai do estoque agora. Pago hoje.'], ajuste:['Ajuste', 'Sai do estoque e vai para a Fábrica. A peça é paga hoje; o ajuste pode ficar para a entrega.'], fabricar:['Fabricar', 'Peça nova: entra na agenda da Fábrica. Pode ficar saldo.'] };

  /* Acerta o destino de cada item (9 já vem em Leva hoje; serviço sempre Fábrica; o que não é 8/9 nem serviço é material da Fábrica)
     e tira o ajuste que ficou sem a peça. */
  function normalizar(itens){
    for(let i = itens.length - 1; i >= 0; i--){
      const a = itens[i];
      if(ehAjuste(a) && !itens.some(p => p.id === a.ajusteDe && p.destino === 'ajuste')) itens.splice(i, 1);
    }
    itens.forEach(it => {
      if(ehAjuste(it) || !cheio(it)) return;
      if(it.tipoItem === 'servico') it.destino = 'fabrica';
      else if(eh9(it)){ if(it.destino !== 'ajuste') it.destino = 'leva'; }
      else if(!eh8(it)) it.destino = 'fabricar';
      else if(!['leva', 'ajuste', 'fabricar'].includes(it.destino)) it.destino = '';
    });
    return itens;
  }
  function definirDestino(itens, peca, destino){
    peca.destino = destino;
    if(deVitrine(peca)){ peca.acessorio = ''; peca.pesoEntrada = ''; peca.pesoAcessorio = ''; peca.pesoMetal = ''; peca.semMetal = true; }
    else { peca.semMetal = false; if(typeof window.pesoMetalDoItem === 'function'){ peca.pesoMetal = window.pesoMetalDoItem(peca) || ''; peca.semMetal = window.semMetalDoItem(peca); } }
    const tem = itens.find(a => a.ajusteDe === peca.id);
    if(destino === 'ajuste' && !tem){
      const novo = { id: 'aj_' + peca.id, ajusteDe: peca.id, destino: 'fabrica', tipoItem: 'servico', avulso: true, produtoEstoqueId: '', produto: ('AJUSTE - ' + nome(peca)).toUpperCase(),
        quantidade: 1, valorUnitario: '', precoOriginal: '', ajusteTipo: 'nenhum', ajusteModo: 'percentual', ajusteQtd: '', ajustePerc: '', ajusteValR: '', observacaoItem: '', semCobranca: '', pesoEntrada: '', fotos: [], _modo: 'ok' };
      if(typeof window.pesoMetalDoItem === 'function') novo.pesoMetal = window.pesoMetalDoItem(novo) || '';
      itens.splice(itens.indexOf(peca) + 1, 0, novo);
    }
    normalizar(itens);
  }

  /* O que impede de continuar ('' = pode). */
  function erro(itens){
    const l = lista(itens);
    if(!l.length) return 'Busque e inclua ao menos um item.';
    if(l.some(it => /REL[OÓ]GIO/i.test(nome(it)) && it.tipoItem === 'servico')) return 'Assistência de relógio: toque em Acompanhar pedidos e lance por lá.';
    for(const it of l){
      if(ehAjuste(it)){
        const p = nome(it).replace(/^AJUSTE - /, '');
        if(!String(it.observacaoItem || '').trim()) return 'Descreva o que fazer no ajuste: ' + p + '.';
        if(!it.semCobranca && !(Number(it.valorUnitario) > 0)) return 'Informe o valor do ajuste, ou marque Cortesia ou Garantia: ' + p + '.';
        if(it.pesoMetal && !(Number(it.pesoEntrada) > 0)) return 'Pese a peça que vai para a Fábrica (ajuste): ' + p + '.';
        continue;
      }
      if(it._modo !== 'ok') return 'Toque em Adicionar para confirmar o item: ' + nome(it) + '.';
      if(opcoes(it).length && !opcoes(it).includes(it.destino)) return 'Escolha Leva hoje, Ajuste ou Fabricar: ' + nome(it) + '.';
      if(it.tipoItem === 'servico' && !String(it.observacaoItem || '').trim()) return 'Descreva o que fazer no serviço (observação do item): ' + nome(it) + '.';
      if(!it.semCobranca && !(Number(it.valorUnitario) > 0)) return 'Informe o valor, ou marque Cortesia ou Garantia: ' + nome(it) + '.';
    }
    return '';
  }
  const assinatura = itens => JSON.stringify(lista(itens).map(it => [it.id, it.destino, it.produto, it.quantidade, it.valorUnitario, it.semCobranca, it.observacaoItem, it.pesoEntrada]));
  const naFabrica = itens => lista(itens).filter(vaiFabrica);
  /* Peças que saem da vitrine hoje: o mínimo que precisa ser pago agora. */
  const minimoHoje = (itens, totalFinal) => {
    const soma = f => lista(itens).filter(f).reduce((a, it) => a + (it.semCobranca ? 0 : (Number(it.valorUnitario) || 0) * (Number(it.quantidade) || 1)), 0);
    const bruto = soma(() => true), vitrine = soma(deVitrine);
    const fator = bruto > 0 && Number(totalFinal) > 0 ? Number(totalFinal) / bruto : 1;   // desconto no total: rateado pelo valor de cada item
    return Math.round(vitrine * fator * 100) / 100;
  };
  /* Nome do tipo que decide a letra da via: só serviço = S; alguma peça = P. */
  const tipoDaLetra = itens => lista(itens).every(it => it.tipoItem === 'servico') ? 'SERVIÇO' : 'FABRICAÇÃO';

  /* ---------- tela ---------- */
  const CSS = `
  .tu-destinos{ display:grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:6px; margin:8px 0 4px; }
  .tu-destinos button{ min-height:36px; border:1px solid var(--line-strong); border-radius:8px; background:transparent; color:inherit; font:inherit; font-size:13px; font-weight:600; cursor:pointer; padding:4px 6px; }
  .tu-destinos button[aria-pressed="true"]{ background:var(--t-primary-strong, #6d1f3c); border-color:var(--t-primary-strong, #6d1f3c); color:#fff; }
  .tu-bloco{ flex-basis:100%; width:100%; grid-column:1 / -1; }
  .tu-dica{ font-size:12.5px; opacity:.75; margin:0 0 6px; }
  .tu-det{ border:1px solid var(--line-strong); border-radius:10px; padding:10px; margin:6px 0; display:grid; gap:8px; }
  .tu-det label{ display:grid; gap:3px; font-size:12.5px; font-weight:600; }
  .tu-det .tu-linha{ display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  .tu-selo{ display:inline-block; font-size:11px; font-weight:700; border:1px solid var(--line-strong); border-radius:999px; padding:2px 9px; margin:4px 0; }
  .tu-falta{ color:var(--danger); font-size:12.5px; font-weight:700; }
  #tuContinuar{ width:100%; margin-top:14px; min-height:44px; }`;

  function iniciar(c){
    if(!ATIVA) return;
    ctx = c; confirmado = '';
    if(!document.getElementById('tuCss')){ const s = document.createElement('style'); s.id = 'tuCss'; s.textContent = CSS; document.head.appendChild(s); }
    const main = c.main;
    const h = main.querySelector('.page-title'); if(h) h.textContent = 'Nova venda';
    const sub = main.querySelector('.page-sub'); if(sub) sub.textContent = 'Busque um item de cada vez. O que for para a Fábrica vira pedido; o resto é venda.';
    if(sub && window.parent !== window && !main.querySelector('#tuAtalhos')){   // R-413: consulta das vias sem os cartões VENDA e PEDIDO
      const at = document.createElement('div'); at.id = 'tuAtalhos'; at.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px';
      [['pdv', 'Consultar vendas'], ['os', 'Acompanhar pedidos']].forEach(([alvo, rotulo]) => {
        const a = document.createElement('button'); a.type = 'button'; a.className = 'btn btn-ghost'; a.dataset.alvo = alvo; a.textContent = rotulo; a.style.minHeight = '40px';
        a.addEventListener('click', () => window.parent.postMessage({ type:'irParaModulo', alvo }, '*'));
        at.appendChild(a);
      });
      sub.insertAdjacentElement('afterend', at);
    }
    const itens = main.querySelector('#itensContainerNova');
    if(itens && !main.querySelector('#tuContinuar')){
      const b = document.createElement('button'); b.type = 'button'; b.id = 'tuContinuar'; b.className = 'btn btn-accent'; b.textContent = 'Continuar';
      b.addEventListener('click', conferir);
      itens.parentNode.insertBefore(b, itens.nextSibling);
    }
    mostrarResto(false);
  }
  /* Agenda, pagamento e salvar só aparecem depois da conferência. */
  function mostrarResto(sim){
    if(!ctx) return;
    const main = ctx.main, b = main.querySelector('#tuContinuar');
    if(b) b.style.display = sim ? 'none' : '';
    const alvos = [];
    const ag = main.querySelector('#f_servico'); if(ag){ const g = ag.closest('.grid-3') || ag.closest('.field'); if(g) alvos.push(g.querySelector('#f_vendedora') ? ag.closest('.field') : g); }
    ['#f_data', '#slotBanner', '#codeArea', '#pagamentoContainerNova', '#btnSalvarRascunho', '#btnSalvarOrdem', '#btnSolicitarPerm', '#btnTenhoCodigo', '#solicitacaoBox'].forEach(s => { const e = main.querySelector(s); if(e) alvos.push(s === '#f_data' ? (e.closest('.field') || e) : e); });
    alvos.forEach(e => { e.classList.toggle('tu-escondido', !sim); });
    if(!document.getElementById('tuCssEsc')){ const s = document.createElement('style'); s.id = 'tuCssEsc'; s.textContent = '.tu-escondido{ display:none !important; }'; document.head.appendChild(s); }
  }

  /* Chamada a cada redesenho dos itens. */
  function decorar(wrap, holder, redesenhar){
    if(!ATIVA || !holder.telaUnica) return;
    normalizar(holder.itens);
    if(confirmado && confirmado !== assinatura(holder.itens)){ confirmado = ''; mostrarResto(false); }
    wrap.querySelectorAll('.item-row[data-idx], .venda-item-compact[data-idx]').forEach(el => {
      const it = holder.itens[Number(el.dataset.idx)];
      if(!it) return;
      if(ehAjuste(it)){ el.style.display = 'none'; let v = el.nextElementSibling; while(v && !v.hasAttribute('data-idx')){ v.style.display = 'none'; v = v.nextElementSibling; } return; }
      if(!cheio(it)) return;
      const bloco = document.createElement('div'); bloco.className = 'tu-bloco'; bloco.dataset.tu = it.id;
      const ops = opcoes(it);
      if(ops.length){
        bloco.innerHTML = `<div class="tu-destinos" role="group" aria-label="O que fazer com esta peça">${ops.map(d => `<button type="button" data-tudest="${d}" aria-pressed="${it.destino === d}">${ROTULO[d][0]}</button>`).join('')}</div>`
          + (it.destino ? `<p class="tu-dica">${ROTULO[it.destino][1]}</p>` : '<p class="tu-falta">Escolha uma opção.</p>');
      } else if(it.tipoItem === 'servico') bloco.innerHTML = '<span class="tu-selo">Fábrica</span>';
      const aj = holder.itens.find(a => a.ajusteDe === it.id);
      if(aj && it.destino === 'ajuste'){
        const d = document.createElement('div'); d.className = 'tu-det'; d.dataset.tuaj = aj.id;
        d.innerHTML = `<label>O que fazer no ajuste *<textarea data-tuf="observacaoItem" rows="2">${esc(aj.observacaoItem)}</textarea></label>
          <div class="tu-linha">
            ${aj.semCobranca ? '' : `<label>Valor do ajuste (R$) *<input type="number" min="0" step="0.01" inputmode="decimal" data-tuf="valorUnitario" value="${esc(aj.valorUnitario)}"></label>`}
            <button type="button" class="btn-ajuste ${aj.semCobranca === 'cortesia' ? 'ativo-semcob' : ''}" data-tusem="cortesia">Cortesia</button>
            <button type="button" class="btn-ajuste ${aj.semCobranca === 'garantia' ? 'ativo-semcob' : ''}" data-tusem="garantia">Garantia</button>
            ${aj.pesoMetal ? `<label>Peso da peça (g) *<input type="number" min="0" step="0.01" inputmode="decimal" data-tuf="pesoEntrada" value="${esc(aj.pesoEntrada)}"></label>` : ''}
          </div>
          ${(j => `<div class="foto-grid" data-itfotogrid="${j}" data-edit="1"></div>
            <input type="file" accept="image/*" multiple data-itfotoin="${j}" style="display:none;"><input type="file" accept="image/*" capture="environment" data-itfotocam="${j}" style="display:none;">
            <div class="tu-linha"><button type="button" class="btn btn-ghost btn-sm" data-itfotobtn="${j}:gal">Anexar foto</button><button type="button" class="btn btn-ghost btn-sm" data-itfotobtn="${j}:cam">Tirar foto</button></div>`)(holder.itens.indexOf(aj))}`;
        d.querySelectorAll('[data-tuf]').forEach(inp => inp.addEventListener('change', () => { aj[inp.dataset.tuf] = inp.value; redesenhar(); }));
        d.querySelectorAll('[data-tusem]').forEach(b => b.addEventListener('click', () => {
          const t = b.dataset.tusem; aj.semCobranca = aj.semCobranca === t ? '' : t; if(aj.semCobranca){ aj.valorCheio = Number(aj.valorUnitario) || 0; aj.valorUnitario = 0; } else aj.valorUnitario = aj.valorCheio || ''; redesenhar(); }));
        bloco.appendChild(d);
      }
      bloco.querySelectorAll('[data-tudest]').forEach(b => b.addEventListener('click', () => { if(it._modo !== 'ok' && it.produtoEstoqueId) it._modo = 'ok'; definirDestino(holder.itens, it, b.dataset.tudest); redesenhar(); }));
      if(el.classList.contains('item-row')){
        if(deVitrine(it)){ const p = el.querySelector('.item-row-peso'); if(p) p.style.display = 'none'; }
        el.appendChild(bloco);
      } else el.parentNode.insertBefore(bloco, el.nextSibling);
    });
  }

  function dialogo(html, aoConfirmar){
    const velho = document.getElementById('tuConfere'); if(velho) velho.remove();
    const d = document.createElement('div'); d.id = 'tuConfere'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-modal', 'true');
    d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;';
    d.innerHTML = `<div style="background:#fff;color:#1d1d1f;border-radius:14px;max-width:440px;width:100%;max-height:85vh;overflow:auto;padding:20px 22px;">${html}
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;"><button type="button" class="btn btn-ghost" id="tuVoltar">Voltar</button><button type="button" class="btn btn-accent" id="tuOk">Confirmar</button></div></div>`;
    document.body.appendChild(d);
    d.querySelector('#tuVoltar').addEventListener('click', () => d.remove());
    d.querySelector('#tuOk').addEventListener('click', () => { d.remove(); aoConfirmar(); });
  }

  function conferir(){
    const itens = ctx.holder.itens;
    normalizar(itens);
    const e = erro(itens);
    if(e){ window.showToast(e); return; }
    const vao = naFabrica(itens);
    const leva8 = lista(itens).filter(it => eh8(it) && it.destino === 'leva');
    const titulo = vao.length ? `Vai para a Fábrica: ${vao.length} ${vao.length === 1 ? 'item' : 'itens'}` : 'Nada vai para a Fábrica';
    dialogo(`<h3 style="margin:0 0 8px;">${titulo}</h3>${vao.length ? '<ul style="margin:0 0 8px;padding-left:18px;">' + vao.map(it => `<li>${esc(nome(it))}</li>`).join('') + '</ul>' : ''}
      ${leva8.length ? `<p style="margin:0;font-weight:700;color:#9a3412;">Atenção: o cliente leva hoje, sem ajuste: ${leva8.map(it => esc(nome(it))).join(', ')}.</p>` : ''}`, () => {
      if(!vao.length){ irParaVenda(); return; }
      confirmado = assinatura(itens);
      mostrarResto(true);
      if(window.__agendaItensMudou) window.__agendaItensMudou();
    });
  }

  /* Via toda de venda direta: entrega para a tela de Venda (mesmas regras de sempre). */
  function irParaVenda(){
    const dados = { itens: lista(ctx.holder.itens).map(it => ({ ...it })), cliente: ctx.cliente() || null, vendedora: ctx.vendedora() || '' };
    if(window.parent !== window) window.parent.postMessage({ type:'irParaModulo', alvo:'pdv', telaUnicaVenda: dados }, '*');
    else { try{ sessionStorage.setItem('tuVenda', JSON.stringify(dados)); }catch(e){} location.href = 'vendas.html'; }
    window.__tuEnviado = dados; confirmado = '';
    if(window.parent !== window) setTimeout(() => window.renderView && window.renderView(), 300);   // volta a tela em branco para a próxima venda
  }

  /* Trava do salvar: sem conferir os itens atuais não grava. */
  function liberado(itens){
    if(!ATIVA) return true;
    const e = erro(itens);
    if(e){ window.showToast(e); return false; }
    if(!confirmado || confirmado !== assinatura(itens)){ window.showToast('Toque em Continuar e confira o que vai para a Fábrica.'); mostrarResto(false); return false; }
    return true;
  }

  window.TelaUnica = { ativa: ATIVA, normalizar, definirDestino, erro, lista, naFabrica, vaiFabrica, deVitrine, minimoHoje, tipoDaLetra, assinatura, iniciar, decorar, conferir, liberado,
    _confirmar(itens){ confirmado = assinatura(itens); } };
})();
