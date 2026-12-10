/* 29/11 (Felipe, REGRAS.md R-058): Folha de PG › Exportar em Word e Excel (mesmos dados); total bruto = soma das colunas listadas — por loja cadastrada, colunas nesta ordem:
 * nome, extra, salário, dia extra, comissão, DSR, assiduidade, H. extra, prêmio, vale-transporte, total bruto (tudo na mesma linha). */
const vm = require('vm');
module.exports = { casos: [
  { nome: 'Word da folha: blocos por loja, ordem das colunas e totais', bug: '—', rodar: async ({ t, ler }) => {
    const s = ler('lancamentos.html');
    t.ok(/id="exportarFolhaDoc"/.test(s) && /getElementById\('exportarFolhaDoc'\)\.addEventListener\('click', exportarFolhaDoc\)/.test(s), 'botão ligado');
    const i = s.indexOf('const FOLHA_DOC_COLS'), j = s.indexOf('/* ---------- MESES (cards) ---------- */');
    const r2 = n => Math.round(n*100)/100;
    let saida = null, nomeArq = '';
    const ctx = vm.createContext({
      LOJAS: ['MARECHAL','JOAO BERALDO','JARDIM NORTE','REFORMA'], LOJA_LABEL: { MARECHAL:'Marechal', 'JOAO BERALDO':'João Beraldo', 'JARDIM NORTE':'Jardim Norte', REFORMA:'Reforma' },
      LOJA_DA_VENDEDORA: { ANA:'MARECHAL', BIA:'JARDIM NORTE' }, MESES: ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'],
      currentUser: { nome:'FELIPE' }, toast: ()=>{}, r2, fmt: n => (Number(n)||0).toFixed(2), String, Number, Date, setTimeout: ()=>{},
      valFolha: (l,k)=> l.calc[k],
      modeloFolha: ()=>({ linhas: [
        { nome:'ANA', calc:{ extra:1, salario:2000, diaEx:3, comissao:400, dsr:50, assid:60, hextra:70, premio:80, vt:90, bruto:2800 } },
        { nome:'BIA', calc:{ extra:0, salario:1800, diaEx:0, comissao:300, dsr:40, assid:0, hextra:0, premio:0, vt:100, bruto:2300 } },
        { nome:'CAMILA', calc:{ extra:0, salario:3000, diaEx:0, comissao:0, dsr:0, assid:0, hextra:0, premio:0, vt:0, bruto:3000 } } ] }),
      Blob: function(partes){ saida = partes.join(''); }, URL: { createObjectURL: ()=> 'blob:x', revokeObjectURL: ()=>{} },
      document: { getElementById: ()=>({ value:'2026-11' }), createElement: ()=>{ const a = { click(){ nomeArq = a.download; }, remove(){} }; return a; }, body: { appendChild(){} } },
    });
    await vm.runInContext(s.slice(i, j) + '\nexportarFolhaDoc();', ctx);
    t.ok(saida && nomeArq === 'folha-vilaca-2026-11.doc', 'gera o arquivo .doc');
    const cab = (saida.match(/<tr><th[^>]*>Nome<\/th>(.*?)<\/tr>/) || [,''])[1].replace(/<[^>]+>/g, '|').split('|').filter(Boolean);
    t.igual(cab.join(','), 'Extra,Salário,Dia extra,Comissão,DSR,Assiduidade,H. extra,Prêmio,Vale-transporte,Total bruto', 'ordem das colunas');
    const ia = saida.indexOf('>Marechal</h3>'), ib = saida.indexOf('>Jardim Norte</h3>'), ic = saida.indexOf('Sem loja no cadastro');
    t.ok(ia > 0 && ib > ia && ic > ib && saida.indexOf('>ANA<') > ia && saida.indexOf('>ANA<') < ib && saida.indexOf('>BIA<') > ib && saida.indexOf('>CAMILA<') > ic, 'um bloco por loja; quem não tem loja vai no fim');
    t.ok(!/>João Beraldo<\/h3>/.test(saida), 'loja sem ninguém não aparece');
    t.ok(/TODAS AS LOJAS<\/b><\/td>(<td[^>]*><b>[^<]*<\/b><\/td>){9}<td[^>]*><b>7994\.00<\/b>/.test(saida), 'total bruto = soma das colunas listadas (2754 + 2240 + 3000)');
  } },
  { nome: 'Loja de cada pessoa vem do cadastro do DP (ativo vence desligado; apelido e alias)', bug: 'funcionário com loja no DP aparecia sem loja', rodar: async ({ t, ler }) => {
    const s = ler('lancamentos.html');
    const ctx = vm.createContext({});
    vm.runInContext(s.slice(s.indexOf('const BLOCOS_FOLHA'), s.indexOf('async function carregarLojasFuncionarios')) + ';this.f = mapaLojasFuncionarios;', ctx);
    const m = ctx.f([
      { nome:'LARISSA ANTUNES', apelido:'LARISSA JV', loja:'JV JOALHERIA EIRELI EPP', status:'desligado' },
      { nome:'LARYSSA ALVES', apelido:'LARYSSA', loja:'VILAÇA SHOPPING JARDIM NORTE LTDA', status:'ativo' },
      { nome:'SAMUEL SAYMON MARQUES', apelido:'SAYMON', loja:'VILAÇA ECOMMERCE LTDA', status:'ativo' },
      { nome:'SILVANO DUKE', apelido:'SILVANO', loja:'OFICINA', status:'ativo' },
      { nome:'CAMILA FERRAZ', apelido:'CAMILA', loja:'VILACA JOALHERIA E OURIVESARIA LTDA', status:'ativo' },
      { nome:'EDYLENE NASCIMENTO', apelido:'EDYLENE', loja:'VILACA JOALHERIA E OURIVESARIA LTDA', status:'ativo' },
      { nome:'PATRICIA TROVATO', apelido:'PATY', loja:'JV JOALHERIA EIRELI EPP', status:'ativo' },
    ]);
    t.igual([m.LARISSA, m.SAYMON, m.SILVANO, m.CAMILA, m.EDILENE, m.PATRICIA].join(','), 'loja_jn,loja_ec,loja_of,loja_mc,loja_mc,loja_jb');
    t.ok(/await carregarLojasFuncionarios\(\);\n  const m = modeloFolha\(\);/.test(s) && /await carregarLojasFuncionarios\(\);\n    const mes/.test(s), 'Word e Excel leem o DP antes de montar');
  } },
  { nome: 'Excel da folha: mesmos dados do Word (blocos por loja, colunas, total bruto)', bug: 'planilha diferente do Word', rodar: async ({ t, ler }) => {
    const s = ler('lancamentos.html');
    const ini = s.indexOf('async function exportarFolha(){'), fim = s.indexOf('/* ---------- MESES (cards) ---------- */');
    const r2 = n => Math.round(n*100)/100;
    let aoa = null, arq = '';
    const X = { utils: { aoa_to_sheet: a => { aoa = a; return {}; }, encode_cell: ()=> 'A1', book_new: ()=> ({}), book_append_sheet: ()=>{} }, writeFile: (wb, n)=>{ arq = n; } };
    const ctx = vm.createContext({
      LOJAS: ['MARECHAL','JOAO BERALDO','JARDIM NORTE','REFORMA'], LOJA_LABEL: { MARECHAL:'Marechal', 'JOAO BERALDO':'João Beraldo', 'JARDIM NORTE':'Jardim Norte', REFORMA:'Reforma' },
      LOJA_DA_VENDEDORA: { ANA:'MARECHAL' }, MESES: ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'],
      currentUser: { nome:'FELIPE' }, toast: ()=>{}, r2, console, Date, Number, String, Math, Array,
      valFolha: (l,k)=> l.calc[k], carregarXLSX: async ()=> X,
      modeloFolha: ()=>({ linhas: [ { nome:'ANA', calc:{ extra:1, salario:2000, diaEx:3, comissao:400, dsr:50, assid:60, hextra:70, premio:80, vt:90, bruto:9999, vr:500 } } ] }),
      document: { getElementById: id => id==='mes' ? { value:'2026-11' } : { disabled:false } },
    });
    await vm.runInContext(s.slice(ini, fim) + '\nexportarFolha();', ctx);
    t.ok(arq === 'folha-vilaca-2026-11.xlsx' && aoa, 'gera a planilha');
    const txt = JSON.stringify(aoa);
    t.ok(txt.includes('["Marechal"]') && txt.includes('["Nome","Extra","Salário","Dia extra","Comissão","DSR","Assiduidade","H. extra","Prêmio","Vale-transporte","Total bruto"]'), 'bloco da loja e colunas iguais às do Word');
    t.ok(txt.includes('["ANA",1,2000,3,400,50,60,70,80,90,2754]') && txt.includes('["TODAS AS LOJAS",1,2000,3,400,50,60,70,80,90,2754]'), 'linha e total geral, bruto = soma do listado');
    t.ok(!/abas Folha e Regras/.test(s), 'sem a aba Regras');
  } },
] };
