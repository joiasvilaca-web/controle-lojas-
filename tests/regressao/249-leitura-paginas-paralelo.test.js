module.exports = { casos: [
 { nome: 'R-338: leitura de tabela grande pede as páginas seguintes juntas, com o mesmo resultado e na mesma ordem', bug: 'produtos_estoque (≈8.400 linhas) era lido em 9 pedidos em fila a cada abertura de tela.', rodar: async ({ t }) => {
   const fs = require('fs'), path = require('path'); const ler = f => fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8');
   const ext = (src, ini, fim) => { const a = src.indexOf(ini); const b = src.indexOf(fim, a); return src.slice(a, b); };
   const fonte = ext(ler('vendas.html'), 'async function gatewaySelectTudoRede(table){', 'async function gatewaySelectTudo(table){');
   const mk = (total, atraso) => { let chamadas = 0, ativas = 0, pico = 0; const gatewayCall = async p => { chamadas++; ativas++; pico = Math.max(pico, ativas); await new Promise(r => setTimeout(r, atraso)); ativas--;
       const de = p.params.from, n = Math.max(0, Math.min(1000, total - de)); const data = Array.from({ length: n }, (_, i) => ({ id: de + i })); return { data, fim: de + n >= total }; };
     return { gatewayCall, stat: () => ({ chamadas, pico }) }; };
   const rodar = async (total, atraso) => { const m = mk(total, atraso); const f = new Function('gatewayCall', fonte + '; return gatewaySelectTudoRede;')(m.gatewayCall); const t0 = Date.now(); const r = await f('x'); return { r, ms: Date.now() - t0, ...m.stat() }; };
   const g = await rodar(8400, 40);
   t.ok(g.r.data.length === 8400 && g.r.data.every((x, i) => x.id === i), 'devolve as 8.400 linhas, todas, na ordem');
   t.ok(g.ms < 9 * 40 * 0.7, 'mais rápido que 9 pedidos em fila (' + g.ms + ' ms)');
   t.ok(g.chamadas <= 9 + 3, 'no máximo 3 pedidos a mais que o necessário (' + g.chamadas + ')');
   const p = await rodar(300, 20);
   t.ok(p.r.data.length === 300 && p.chamadas === 1, 'tabela pequena continua custando 1 pedido só');
   const e = await rodar(0, 5);
   t.ok(e.r.data.length === 0 && e.chamadas === 1, 'tabela vazia: 1 pedido');
   for (const f of ['index.html', 'orcamentos.html', 'painel-ordens.html', 'marketing.html', 'vendas.html']) t.ok(/R-338/.test(ler(f)) && /_ped\(pagina\)/.test(ler(f)), f + ' usa a leitura em paralelo');
 } },
] };
