/* Banco de mentira (em memória) para rodar Edge Functions inteiras no Node: createClient() falso com from().select/insert/update/delete/eq/in/order/limit/range/maybeSingle/single e rpc().
 * Uso: const { carregarFuncao } = require('../lib/fake-supabase'); const f = carregarFuncao('producao-api.ts', tabelas, { rpc:{ nome: fn } }); const r = await f.chamar({ op, params, senha }); */
const fs = require('fs'), path = require('path'), vm = require('vm');
const { stripTypeScriptTypes } = require('node:module');
const RAIZ = path.join(__dirname, '..', '..');
const pegaCol = (linha, col) => {
  if(col.includes('->>')){ const [c, k] = col.split('->>'); const v = linha[c] && linha[c][k]; return v == null ? v : String(v); }
  return linha[col];
};
function criar(tabelas, opts){
  const db = tabelas; let seq = 1000;
  const consulta = (nome) => {
    const st = { acao: 'select', alias: null, filtros: [], linhas: null, ord: null, lim: null, faixa: null, valores: null, retornar: false, unico: null };
    const q = {
      select(c){ if(st.acao === 'insert' || st.acao === 'update') st.retornar = true; if(typeof c === 'string'){ const m = /^(\w+):(.+)$/.exec(c.trim()); if(m) st.alias = [m[1], m[2]]; } return q; },
      insert(v){ st.acao = 'insert'; st.valores = Array.isArray(v) ? v : [v]; return q; },
      update(v){ st.acao = 'update'; st.valores = v; return q; },
      delete(){ st.acao = 'delete'; return q; },
      upsert(v){ st.acao = 'insert'; st.valores = Array.isArray(v) ? v : [v]; return q; },
      eq(c, v){ st.filtros.push(l => String(pegaCol(l, c)) === String(v)); return q; },
      neq(c, v){ st.filtros.push(l => String(pegaCol(l, c)) !== String(v)); return q; },
      like(c, p){ const re = new RegExp('^' + String(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$'); st.filtros.push(l => re.test(String(pegaCol(l, c)))); return q; },
      ilike(c, p){ const re = new RegExp('^' + String(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$', 'i'); st.filtros.push(l => re.test(String(pegaCol(l, c)))); return q; },
      in(c, arr){ st.filtros.push(l => arr.map(String).includes(String(pegaCol(l, c)))); return q; },
      order(c, o){ st.ord = [c, !(o && o.ascending === false)]; return q; },
      limit(n){ st.lim = n; return q; },
      range(a, b){ st.faixa = [a, b]; return q; },
      maybeSingle(){ st.unico = 'maybe'; return q; },
      single(){ st.unico = 'single'; return q; },
      then(ok, erro){ return Promise.resolve().then(() => exec()).then(ok, erro); },
    };
    function exec(){
      const tab = db[nome] || (db[nome] = []);
      const casa = l => st.filtros.every(f => f(l));
      if(st.acao === 'insert'){
        const novas = st.valores.map(v => ({ ...v, id: v.id != null ? v.id : ++seq }));
        if(nome === 'ordens_producao' && novas.some(n => tab.some(t => t.id === n.id))) return { data: null, error: { message: 'duplicate key' } };
        tab.push(...novas); return { data: st.retornar ? novas.map(n => ({ id: n.id })) : null, error: null };
      }
      if(st.acao === 'update'){ tab.filter(casa).forEach(l => Object.assign(l, JSON.parse(JSON.stringify(st.valores)))); return { data: null, error: null }; }
      if(st.acao === 'delete'){ for(let i = tab.length - 1; i >= 0; i--) if(casa(tab[i])) tab.splice(i, 1); return { data: null, error: null }; }
      let r = tab.filter(casa);
      if(st.ord) r = r.slice().sort((a, b) => (String(pegaCol(a, st.ord[0])) < String(pegaCol(b, st.ord[0])) ? -1 : 1) * (st.ord[1] ? 1 : -1));
      if(st.faixa) r = r.slice(st.faixa[0], st.faixa[1] + 1);
      if(st.lim != null) r = r.slice(0, st.lim);
      r = JSON.parse(JSON.stringify(r));
      if(st.alias) r = r.map(l => ({ [st.alias[0]]: pegaCol(l, st.alias[1]) }));
      if(st.unico) return { data: r[0] || null, error: null };
      return { data: r, error: null };
    }
    return q;
  };
  return { from: consulta, rpc: async (nome) => ({ data: opts && opts.rpc && opts.rpc[nome] ? opts.rpc[nome]() : null, error: null }) };
}
/** Carrega uma Edge Function inteira (arquivo .ts) e devolve { chamar(corpo) }. */
function carregarFuncao(arquivo, tabelas, opts){
  let js = stripTypeScriptTypes(fs.readFileSync(path.join(RAIZ, arquivo), 'utf8'));
  js = js.replace(/^import .*$/m, '');
  let handler = null;
  const ctx = vm.createContext({ console, Date, Math, JSON, String, Number, Object, Array, Set, Map, RegExp, Promise, Error, crypto: require('crypto').webcrypto, Response: global.Response, Request: global.Request, fetch: (opts && opts.fetch) || (async () => ({ ok: false, json: async () => ({}) })),
    createClient: () => criar(tabelas, opts), Deno: { env: { get: () => 'x' }, serve: (h) => { handler = h; } } });
  vm.runInContext(js, ctx, { filename: arquivo });
  return { chamar: async (corpo) => {
    const res = await handler({ method: 'POST', json: async () => corpo });
    return { status: res.status, corpo: JSON.parse(await res.text()) };
  } };
}
module.exports = { carregarFuncao, criar };
