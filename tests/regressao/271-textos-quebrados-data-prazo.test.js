/* 16/12 (Felipe, pós Bloco 4): telas não mostram mais "Invalid Date", "undefined dia(s) de prazo" nem "recusa ()" quando o dado falta. */
const H = require('../lib/harness');
module.exports = { casos: [
  { nome: 'Ordem de produção: data ausente/inválida mostra "—", nunca "Invalid Date"', bug: 'new Date(undefined).toLocaleString → Invalid Date na tela', rodar: async ({ browser, t, ler }) => {
    const h = ler('producao.html'); const m = h.match(/const quando = ms => \{[^\n]*\};/); t.ok(m, 'função quando existe');
    const quando = new Function('return (' + m[0].replace(/^const quando = /, '').replace(/;\s*\/\/.*$/, '').replace(/;$/, '') + ')')();
    t.igual(quando(undefined), '—', 'undefined'); t.igual(quando('abc'), '—', 'texto'); t.igual(quando(null), '—', 'null');
    t.ok(/\d{2}\/\d{2}/.test(quando(Date.UTC(2026, 11, 16, 15))), 'data válida continua formatada');
  } },
  { nome: 'Serviço On Line: sem prazo mostra "prazo a definir", nunca "undefined dia(s)"', bug: '${o.prazoDias} sem valor imprimia undefined', rodar: async ({ t, ler }) => {
    const h = ler('reforma-admin.html');
    t.ok(h.includes("o.prazoDias!=null&&o.prazoDias!==''?o.prazoDias+' dia(s) de prazo':'prazo a definir'"), 'texto protegido');
    t.ok(!h.includes('· ${o.prazoDias} dia(s) de prazo'), 'não sobrou o trecho sem proteção');
  } },
  { nome: 'Controle de horas: aviso de recusa sem data não mostra "()"', bug: 'dataHoraBR(undefined) deixava "recusa ()"', rodar: async ({ t, ler }) => {
    const h = ler('controle-horas.html');
    t.ok(h.includes("depois da recusa${a.decididoEm?' ('+dataHoraBR(a.decididoEm)+')':''}."), 'parênteses só com data');
  } },
] };
