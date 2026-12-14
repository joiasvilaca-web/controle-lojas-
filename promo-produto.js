/* promo-produto.js — PROMOÇÃO DO PRODUTO (R-213, 10/12/2026, Felipe).
 * O produto guarda `promocao: { modo:'desconto'|'valor', desconto, valorVenda, inicio, fim }` (datas ISO com -03:00, Brasília).
 * Nada do cadastro padrão é alterado: fora da janela (ou sem a promoção) o produto volta sozinho ao desconto/valor do tipo.
 * Usado por Produtos (cadastro), PDV, etiqueta e consulta de preço. O site usa a mesma conta (site-public.ts). */
(function (g) {
  function r2(n) { return Math.round(n * 100) / 100; }
  function ms(v) { var t = Date.parse(v); return isNaN(t) ? null : t; }
  /** Promoção vigente agora? Devolve o objeto `promocao` ou null (agendada, vencida, encerrada ou inexistente). */
  function vigente(p, agora) {
    var pr = p && p.promocao; if (!pr || pr.encerrada) return null;
    var i = ms(pr.inicio), f = ms(pr.fim), now = agora == null ? Date.now() : agora;
    if (i != null && now < i) return null;
    if (f != null && now >= f) return null;
    if (!(Number(pr.valorVenda) > 0) && !(Number(pr.desconto) > 0)) return null;
    return pr;
  }
  /** Promoção marcada mas ainda não começou. */
  function agendada(p, agora) {
    var pr = p && p.promocao; if (!pr || pr.encerrada) return null;
    var i = ms(pr.inicio), now = agora == null ? Date.now() : agora;
    return (i != null && now < i) ? pr : null;
  }
  /** R-316: "Disponível no app" — valor (e nome) próprios, sem regra de vínculo com o fator/tabela. Vale até acabar o estoque ou desligar. */
  function estoqueTotal(p) { var e = p && p.estoquePorLoja; if (!e || typeof e !== 'object') return null; var s = 0; for (var k in e) s += Number(e[k]) || 0; return s; }
  function app(p) {
    var a = p && p.appDisp; if (!a || !a.ativo || !(Number(a.valor) > 0)) return null;
    var est = estoqueTotal(p); if (est != null && est <= 0) return null;
    return a;
  }
  function nomeEfetivo(p) { var a = app(p); return (a && a.nome) ? a.nome : (p && p.nome) || ''; }
  /** Conta final. tabela = valor de tabela; descPadrao = desconto % do tipo (Cadastro › Fator › Venda).
   *  Sem promoção: valorVenda = tabela × (1 − descPadrao), arredondado ao real (igual ao cadastro). */
  function calcular(p, tabela, descPadrao, agora) {
    var t = Number(tabela), pr = vigente(p, agora), dp = Number(descPadrao) || 0, ap = app(p);
    if (ap) {   // R-316: o valor do app vence a promoção por data e o fator (sem regra de vínculo)
      var va = Math.round(Number(ap.valor));
      return { promo: true, app: true, modoApp: ap.modo, tabela: t > 0 ? t : null, desconto: t > 0 ? Math.max(0, r2((1 - va / t) * 100)) : 0, valorVenda: va, fim: null };
    }
    if (!(t > 0)) return { promo: false, tabela: null, desconto: dp, valorVenda: null, fim: null };
    if (pr) {
      if (pr.modo === 'valor' && Number(pr.valorVenda) > 0) {
        var vv = Math.round(Number(pr.valorVenda));
        return { promo: true, tabela: t, desconto: Math.max(0, r2((1 - vv / t) * 100)), valorVenda: vv, fim: pr.fim };
      }
      var d = Math.min(100, Math.max(0, Number(pr.desconto) || 0));
      return { promo: true, tabela: t, desconto: d, valorVenda: Math.round(t * (1 - d / 100)), fim: pr.fim };
    }
    return { promo: false, tabela: t, desconto: dp, valorVenda: Math.round(t * (1 - dp / 100)), fim: null };
  }
  /** "dd/mm/aaaa hh:mm" em Brasília. */
  function fmt(iso) {
    var t = ms(iso); if (t == null) return '';
    var d = new Date(t - 3 * 3600e3), z = function (n) { return String(n).padStart(2, '0'); };
    return z(d.getUTCDate()) + '/' + z(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() + ' ' + z(d.getUTCHours()) + ':' + z(d.getUTCMinutes());
  }
  /** valor de <input type=datetime-local> (hora de Brasília) → ISO com -03:00. */
  function paraIso(local) { return local ? String(local).slice(0, 16) + ':00-03:00' : ''; }
  /** ISO → valor de <input type=datetime-local> (Brasília). */
  function deIso(iso) { var t = ms(iso); return t == null ? '' : new Date(t - 3 * 3600e3).toISOString().slice(0, 16); }
  g.PromoProduto = { app: app, nomeEfetivo: nomeEfetivo, estoqueTotal: estoqueTotal, vigente: vigente, agendada: agendada, calcular: calcular, fmt: fmt, paraIso: paraIso, deIso: deIso };
})(typeof window !== 'undefined' ? window : globalThis);
