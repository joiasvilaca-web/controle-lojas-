/* mesclar3.js (02/01/2027, REGRAS.md R-427) — antes de gravar um registro inteiro por cima do servidor, junta o que mudou lá.
   Mesclar3.objeto(local, base, servidor, { uniao:[chaves] }) altera `local` e devolve { vindos:[chaves trazidas do servidor], conflitos:[chaves que os dois mudaram] }.
   base = o registro como esta tela o conhecia (última leitura/gravação). Regra por campo: só o servidor mudou → vale o servidor;
   só a tela mudou → vale a tela; os dois mudaram → lista de objetos com id junta item a item, lista em `uniao` soma as entradas novas,
   e no resto vale a tela (quem está salvando agora), avisando em `conflitos`. */
(function(){
  'use strict';
  function canon(v){
    if(v === undefined) return 'u';
    if(v === null || typeof v !== 'object') return JSON.stringify(v);
    if(Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    return '{' + Object.keys(v).filter(function(k){ return v[k] !== undefined; }).sort().map(function(k){ return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
  }
  function copia(v){ return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function ehObj(v){ return !!v && typeof v === 'object' && !Array.isArray(v); }
  function vazio(v){ return v === null || v === '' || v === false || v === 0 || (Array.isArray(v) && !v.length) || (ehObj(v) && !Object.keys(v).length); }
  function comId(a){ return Array.isArray(a) && a.every(function(x){ return ehObj(x) && x.id !== undefined && x.id !== null && x.id !== ''; }); }
  function porId(a){ var m = new Map(); (a || []).forEach(function(x){ m.set(String(x.id), x); }); return m; }
  function lista(L, S, R, opts, nivel, res, caminho){
    var ms = porId(S), mr = porId(R), out = [], vistos = new Set();
    L.forEach(function(l){
      var id = String(l.id), s = ms.get(id), r = mr.get(id); vistos.add(id);
      if(canon(r) === canon(s)){ out.push(l); return; }                      // o servidor não mexeu neste item
      if(canon(l) === canon(s)){ if(r !== undefined) out.push(copia(r)); return; }   // só o servidor mexeu (ou apagou)
      if(r !== undefined && ehObj(s)) objeto(l, s, r, opts, nivel + 1, res, caminho + '[' + id + '].');
      out.push(l);
    });
    R.forEach(function(r){ var id = String(r.id); if(!vistos.has(id) && !ms.has(id)) out.push(copia(r)); });   // item novo no servidor
    return out;
  }
  function objeto(L, S, R, opts, nivel, res, caminho){
    opts = opts || {}; nivel = nivel || 0; res = res || { vindos: [], conflitos: [] }; caminho = caminho || '';
    if(!ehObj(L) || !ehObj(R)) return res;
    S = ehObj(S) ? S : {};
    var ks = {}; [L, S, R].forEach(function(o){ Object.keys(o).forEach(function(k){ ks[k] = 1; }); });
    Object.keys(ks).forEach(function(k){
      var cl = canon(L[k]), cs = canon(S[k]), cr = canon(R[k]);
      if(cr === cs || cl === cr) return;
      if(cl === cs){
        if(R[k] === undefined){ if(vazio(L[k])) return; delete L[k]; }   // valor-padrão que a tela preenche ao abrir (lista vazia, texto vazio) fica
        else L[k] = copia(R[k]);
        res.vindos.push(caminho + k); return;
      }
      if(Array.isArray(L[k]) && Array.isArray(R[k]) && (L[k].length || R[k].length) && comId(L[k]) && comId(R[k])){ L[k] = lista(L[k], Array.isArray(S[k]) ? S[k] : [], R[k], opts, nivel, res, caminho + k); res.vindos.push(caminho + k); return; }
      if((opts.uniao || []).indexOf(k) >= 0 && Array.isArray(L[k]) && Array.isArray(R[k])){
        var tem = new Set(R[k].map(canon)), base = new Set((Array.isArray(S[k]) ? S[k] : []).map(canon));
        L[k] = R[k].map(copia).concat(L[k].filter(function(x){ var c = canon(x); return !tem.has(c) && !base.has(c); }));
        res.vindos.push(caminho + k); return;
      }
      if(ehObj(L[k]) && ehObj(R[k]) && ehObj(S[k]) && nivel < 2){ objeto(L[k], S[k], R[k], opts, nivel + 1, res, caminho + k + '.'); return; }
      res.conflitos.push(caminho + k);   // os dois mudaram o mesmo campo: vale a tela
    });
    return res;
  }
  window.Mesclar3 = { objeto: function(L, S, R, opts){ return objeto(L, S, R, opts, 0, null, ''); }, canon: canon, copia: copia };
})();
