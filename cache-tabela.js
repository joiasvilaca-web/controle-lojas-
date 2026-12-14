/* R-339 — cache das tabelas grandes (produtos_estoque, clientes_cadastro) no aparelho.
 * A cada abertura de tela o app pergunta ao servidor só "qual a versão da tabela?" (1 consulta leve: nº de linhas +
 * última alteração). Se for a mesma da cópia guardada, usa a cópia; se mudou (venda, entrada, edição, exclusão por
 * qualquer pessoa), baixa tudo de novo como antes. Qualquer falha cai no caminho antigo. A cópia é por login (sessão). */
(function () {
  var BANCO = 'vilaca-cache-v1', LOJA = 'tabelas', VALE_MS = 12 * 3600 * 1000;
  function hash(s) { var h = 5381; s = String(s || ''); for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + s.length; }
  function abrir() {
    return new Promise(function (ok, no) {
      if (!window.indexedDB) return no(new Error('sem indexedDB'));
      var rq = indexedDB.open(BANCO, 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore(LOJA); };
      rq.onsuccess = function () { ok(rq.result); }; rq.onerror = function () { no(rq.error); };
    });
  }
  function ler(chave) { return abrir().then(function (db) { return new Promise(function (ok) { var r = db.transaction(LOJA).objectStore(LOJA).get(chave); r.onsuccess = function () { ok(r.result || null); db.close(); }; r.onerror = function () { ok(null); db.close(); }; }); }).catch(function () { return null; }); }
  function gravar(chave, valor) { return abrir().then(function (db) { return new Promise(function (ok) { var tx = db.transaction(LOJA, 'readwrite'); tx.objectStore(LOJA).put(valor, chave); tx.oncomplete = function () { db.close(); ok(); }; tx.onerror = function () { db.close(); ok(); }; }); }).catch(function () {}); }
  window.VilacaCacheTabela = {
    cobre: function (t) { return t === 'produtos_estoque' || t === 'clientes_cadastro'; },
    /* chamar = gatewayCall; carregar = () => Promise<{ linhas, erro }> (o caminho antigo, página a página) */
    ler: async function (table, token, chamar, carregar) {
      try {
        if (!token) return await carregar();
        var v = await chamar({ op: 'versaoTabela', table: table });
        if (!v || v.error || v.n === undefined || v.n === null) return await carregar();
        var k = table + '|' + hash(token), c = await ler(k);
        if (c && c.n === v.n && c.mx === v.mx && Date.now() - c.t < VALE_MS && Array.isArray(c.linhas)) return { linhas: c.linhas, erro: null, doCache: true };
        var r = await carregar();
        if (r && !r.erro && Array.isArray(r.linhas)) gravar(k, { n: v.n, mx: v.mx, t: Date.now(), linhas: r.linhas });
        return r;
      } catch (e) { return await carregar(); }
    },
  };
})();
