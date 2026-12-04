/* 04/12 (Felipe, REGRAS.md R-163): "Atrasado" conta pela data real do cliente; a Oficina vê a data 1 dia antes (R-025),
   mas a via que vence hoje não aparece como atrasada para ela. */
const vm = require('vm');
function pedaco(src, ini, fim){ const a = src.indexOf(ini); const b = src.indexOf(fim, a); if(a < 0 || b < 0) throw new Error('trecho não achado: '+ini); return src.slice(a, b + fim.length); }
module.exports = { casos: [
  { nome: 'Via que vence hoje não é atrasada (nem para a Oficina); ontem é atrasada para todos', bug: 'Oficina via como atrasada a via que ainda não venceu', rodar: async ({ t, ler }) => {
    const p = ler('painel-ordens.html');
    const cod = [
      "const STATUS_OCUPA_VAGA = ['aguardando','enviado_fabrica','em_producao','pendencia'];",
      pedaco(p, 'function diaMenosUm(iso){', "return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;\n}"),
      "function ehOficina(){ return !!currentUser && currentUser.nivel==='oficina'; }",
      pedaco(p, 'function dataExibicaoVia(iso){', '}'),
      "function hojeStr(){ return HOJE; }",
      pedaco(p, 'function estaAtrasada(o){', '}'),
    ].join('\n');
    t.ok(p.includes(cod.split('\n')[0]), 'status que contam para atraso: Aprovado, Enviado p/ fábrica, Em produção, Pendência');
    const roda = (nivel) => { const w = { HOJE:'2026-12-04', currentUser:{ nivel } }; vm.runInNewContext(cod + '\nthis.atr = estaAtrasada; this.exib = dataExibicaoVia;', w); return w; };
    ['oficina','diretoria','vendedora'].forEach(n=>{
      const w = roda(n);
      t.ok(w.atr({ status:'em_producao', data:'2026-12-04' }) === false, n+': vence hoje → não atrasada');
      t.ok(w.atr({ status:'pendencia', data:'2026-12-05' }) === false, n+': vence amanhã → não atrasada');
      t.ok(w.atr({ status:'em_producao', data:'2026-12-03' }) === true, n+': venceu ontem → atrasada');
      t.ok(w.atr({ status:'pronto', data:'2026-11-20' }) === false, n+': pronta não conta como atrasada');
    });
    t.ok(roda('oficina').exib('2026-12-04') === '2026-12-03', 'R-025 mantida: Oficina vê a data 1 dia antes');
    t.ok(roda('diretoria').exib('2026-12-04') === '2026-12-04', 'os demais veem a data real');
  } },
] };
