/* 29/11 (Felipe, REGRAS.md R-058): Folha de PG › Exportar em Word — por loja cadastrada, colunas nesta ordem:
 * nome, extra, salário, dia extra, comissão, DSR, assiduidade, H. extra, prêmio, vale-transporte, total bruto (tudo na mesma linha). */
const vm = require('vm');
module.exports = { casos: [
  { nome: 'Word da folha: blocos por loja, ordem das colunas e totais', bug: '—', rodar: async ({ t, ler }) => {
    const s = ler('lancamentos.html');
    t.ok(/id="exportarFolhaDoc"/.test(s) && /getElementById\('exportarFolhaDoc'\)\.addEventListener\('click', exportarFolhaDoc\)/.test(s), 'botão ligado');
    const i = s.indexOf('const FOLHA_DOC_COLS'), j = s.indexOf('/* ---------- MESES (cards) ---------- */');
    let saida = null, nomeArq = '';
    const ctx = vm.createContext({
      LOJAS: ['MARECHAL','JOAO BERALDO','JARDIM NORTE','REFORMA'], LOJA_LABEL: { MARECHAL:'Marechal', 'JOAO BERALDO':'João Beraldo', 'JARDIM NORTE':'Jardim Norte', REFORMA:'Reforma' },
      LOJA_DA_VENDEDORA: { ANA:'MARECHAL', BIA:'JARDIM NORTE' }, MESES: ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'],
      currentUser: { nome:'FELIPE' }, toast: ()=>{}, fmt: n => (Number(n)||0).toFixed(2), String, Number, Date, setTimeout: ()=>{},
      valFolha: (l,k)=> l.calc[k],
      modeloFolha: ()=>({ linhas: [
        { nome:'ANA', calc:{ extra:1, salario:2000, diaEx:3, comissao:400, dsr:50, assid:60, hextra:70, premio:80, vt:90, bruto:2800 } },
        { nome:'BIA', calc:{ extra:0, salario:1800, diaEx:0, comissao:300, dsr:40, assid:0, hextra:0, premio:0, vt:100, bruto:2300 } },
        { nome:'CAMILA', calc:{ extra:0, salario:3000, diaEx:0, comissao:0, dsr:0, assid:0, hextra:0, premio:0, vt:0, bruto:3000 } } ] }),
      Blob: function(partes){ saida = partes.join(''); }, URL: { createObjectURL: ()=> 'blob:x', revokeObjectURL: ()=>{} },
      document: { getElementById: ()=>({ value:'2026-11' }), createElement: ()=>{ const a = { click(){ nomeArq = a.download; }, remove(){} }; return a; }, body: { appendChild(){} } },
    });
    vm.runInContext(s.slice(i, j) + '\nexportarFolhaDoc();', ctx);
    t.ok(saida && nomeArq === 'folha-vilaca-2026-11.doc', 'gera o arquivo .doc');
    const cab = (saida.match(/<tr><th[^>]*>Nome<\/th>(.*?)<\/tr>/) || [,''])[1].replace(/<[^>]+>/g, '|').split('|').filter(Boolean);
    t.igual(cab.join(','), 'Extra,Salário,Dia extra,Comissão,DSR,Assiduidade,H. extra,Prêmio,Vale-transporte,Total bruto', 'ordem das colunas');
    const ia = saida.indexOf('>Marechal</h3>'), ib = saida.indexOf('>Jardim Norte</h3>'), ic = saida.indexOf('Sem loja fixa');
    t.ok(ia > 0 && ib > ia && ic > ib && saida.indexOf('>ANA<') > ia && saida.indexOf('>ANA<') < ib && saida.indexOf('>BIA<') > ib && saida.indexOf('>CAMILA<') > ic, 'um bloco por loja; quem não tem loja vai no fim');
    t.ok(!/>João Beraldo<\/h3>/.test(saida), 'loja sem ninguém não aparece');
    t.ok(/TODAS AS LOJAS<\/b><\/td>(<td[^>]*><b>[^<]*<\/b><\/td>){9}<td[^>]*><b>8100\.00<\/b>/.test(saida), 'total geral do bruto');
  } },
] };
