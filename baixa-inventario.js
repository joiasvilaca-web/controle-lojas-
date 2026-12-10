/* baixa-inventario.js (09/12, R-210) — vias finalizadas pelo INVENTÁRIO (marca `baixaInventario` no pedido).
   Quem NÃO é diretoria não consegue salvar mudança de status, pagamento ou valor nelas: aparece o aviso "fale com o diretor".
   Diretoria salva; se mudou status ou pagamento, o desconto dado na baixa é desfeito (valores originais voltam) e a marca sai.
   Abrir e ver a via continua livre. Uso: BaixaInventario.checar(payload, usuario) → { ok:true } | { ok:false, msg } (pode alterar o payload da diretoria). */
(function(root){
  'use strict';
  function num(v){ var n = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; }
  function assinatura(pl){
    var pg = Array.isArray(pl.pagamentos) ? pl.pagamentos : [], soma = 0;
    pg.forEach(function(p){ soma += num(p && p.valor); });
    return { status: String(pl.status || ''), nPag: pg.length, somaPag: Math.round(soma * 100) / 100, valorTotal: num(pl.valorTotal), descTotalR: String(pl.descTotalR == null ? '' : pl.descTotalR) };
  }
  /** lista do que mudou em relação à baixa: 'status' | 'pagamento' | 'valor' (vazia = nada mudou) */
  function mudancas(pl){
    var b = pl && pl.baixaInventario; if(!b || !b.assinatura) return [];
    var a = assinatura(pl), s = b.assinatura, m = [];
    if(a.status !== String(s.status || '')) m.push('status');
    if(a.nPag !== Number(s.nPag || 0) || Math.abs(a.somaPag - num(s.somaPag)) > 0.004) m.push('pagamento');
    if(Math.abs(a.valorTotal - num(s.valorTotal)) > 0.004 || a.descTotalR !== String(s.descTotalR == null ? '' : s.descTotalR)) m.push('valor');
    return m;
  }
  var MSG = 'Esta via foi finalizada após o inventário. Só o diretor pode editar status, pagamento ou valor dela. Fale com o Felipe.';
  function checar(pl, usuario){
    var m = mudancas(pl);
    if(!m.length) return { ok: true };
    if(!usuario || usuario.nivel !== 'diretoria') return { ok: false, msg: MSG, mudou: m };
    var b = pl.baixaInventario || {};
    var restaurou = m.indexOf('status') >= 0 || m.indexOf('pagamento') >= 0;
    if(restaurou && b.descAntes){
      ['descTotalTipo', 'descTotalModo', 'descTotalPerc', 'descTotalR'].forEach(function(k){ if(b.descAntes[k] !== undefined) pl[k] = b.descAntes[k]; });
    }
    delete pl.baixaInventario;
    pl.historico = Array.isArray(pl.historico) ? pl.historico : [];
    pl.historico.push({ em: new Date().toISOString(), por: (usuario && usuario.nome) || 'Diretoria', acao: 'Via finalizada no inventário foi editada pela diretoria (' + m.join(', ') + ')' + (restaurou ? '; o desconto da baixa foi desfeito e os valores originais voltaram' : '') });
    return { ok: true, restaurou: restaurou, mudou: m };
  }
  var api = { checar: checar, mudancas: mudancas, assinatura: assinatura, MSG: MSG };
  if(typeof module !== 'undefined' && module.exports) module.exports = api; else root.BaixaInventario = api;
})(typeof window !== 'undefined' ? window : this);
