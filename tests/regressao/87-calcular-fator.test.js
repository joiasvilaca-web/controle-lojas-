/* 01/12 (REGRAS.md R-075): Calcular fator no Orçamento. */
module.exports = { casos: [
  { nome: 'Botão Calcular fator ao lado de Novo orçamento e ponte com a calculadora', bug: 'sem calculadora de fator', rodar: async ({ t, ler }) => {
    const o = ler('orcamentos.html'), r = ler('reforma-admin.html');
    t.ok(/id="btnNovoOrcamento"[^\n]*id="btnCalcFator"/.test(o), 'botão ao lado de Novo orçamento');
    t.ok(/reforma-admin\.html\?modo=fator/.test(o) && /fatorParaOrcamento/.test(o) && /window\.__orcPre/.test(o), 'overlay e prefill');
    t.ok(/MODO_FATOR/.test(r) && /id="cDesc"/.test(r) && /type:'fatorParaOrcamento'/.test(r) && /Transformar em orçamento/.test(r), 'modo fator na calculadora');
    t.ok(/avulso:true/.test(o.slice(o.indexOf('const __pre'))), 'item avulso');
  } },
  { nome: 'Nome 8 e preço: à vista sem centavos, cartão ×1,2 em 12x', bug: 'valor/nome fora do padrão', rodar: async ({ t, ler }) => {
    const r = ler('reforma-admin.html');
    t.ok(/`8 \$\{NOME_MODELO_FATOR/.test(r) && /F\$\{fatorTxt\(f\)\} \$\{nomeMetalCurto/.test(r), 'formato 8 TIPO Fx,x METAL');
    t.ok(/teto\(cheio\*\(1-d\/100\)\)/.test(r) && /teto\(avista\*1\.2\)/.test(r) && /parcelas:12/.test(r), 'regra de preço e cartão');
  } },
  { nome: 'Card do PDV chama SERVIÇO ON LINE (06/12; tela interna: Orçamento de serviço on line)', bug: 'nome confundia com Reforma', rodar: async ({ t, ler }) => {
    const i = ler('index.html');
    t.ok(/titulo:'SERVIÇO ON LINE'/.test(i) && !/titulo:'REFORMA'/.test(i), 'card renomeado');
  } },
] };
