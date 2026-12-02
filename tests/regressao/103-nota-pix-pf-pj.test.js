/* 02/12 (Felipe, REGRAS.md R-157): nota do Pix pelo tipo (PF/PJ), não pela configuração da forma PIX. */
const vm = require('vm');
function extrair(src){
  const pega = (nome)=>{ const i = src.indexOf('function '+nome+'('); if(i<0) throw new Error('sem '+nome); let d=0, k=src.indexOf('{', i); for(let j=k;j<src.length;j++){ if(src[j]==='{') d++; else if(src[j]==='}'){ d--; if(d===0) return src.slice(i, j+1); } } };
  return ['nomeForma','formaDoPag','formaEhPixCx','formaExigeNota','temPixPJ','pagouPixOuCartao'].map(pega).join('\n');
}
module.exports = { casos: [
  { nome: 'Pix PF com nota "Não" não gera pendência; Pix loja sim; PIX marcada "nota obrigatória" não vira LINK ECO', bug: 'JN511V (Pix PF, nota não) pedia nota como LINK ECO', rodar: async ({ t, ler }) => {
    const src = ler('caixa.html');
    const ctx = { config: { formasPagamento: [
      { id:'pt_pix', nome:'PIX', exigeNota:true }, { id:'pt_linkeco', nome:'LINK ECO', cartao:true, exigeNota:true, lojaNotaId:'loja_ec' }, { id:'pt_din', nome:'DINHEIRO' }, { id:'pt_cartao', nome:'CARTÃO' } ] } };
    vm.runInNewContext(extrair(src) + '\nthis.f={formaExigeNota,temPixPJ,pagouPixOuCartao};', ctx);
    const { formaExigeNota, temPixPJ, pagouPixOuCartao } = ctx.f;
    const pf = { pagamentos:[{ formaId:'pt_pix', valor:1000, pessoa:'PF' }] };
    const pj = { pagamentos:[{ formaId:'pt_pix', valor:1000, pessoa:'PJ' }] };
    const sem = { pagamentos:[{ formaId:'pt_pix', valor:1000 }] };
    const eco = { pagamentos:[{ formaId:'pt_linkeco', valor:1000 }] };
    t.ok(!pf.pagamentos.some(formaExigeNota) && !pagouPixOuCartao(pf) && !temPixPJ(pf), 'Pix PF: não exige nota nem com a forma PIX marcada');
    t.ok(pj.pagamentos.every(p=>!formaExigeNota(p)) && pagouPixOuCartao(pj) && temPixPJ(pj), 'Pix loja: exige nota pelo tipo');
    t.ok(temPixPJ(sem) && pagouPixOuCartao(sem), 'Pix sem tipo marcado: exige nota');
    t.ok(eco.pagamentos.every(formaExigeNota) && pagouPixOuCartao(eco), 'LINK ECO continua exigindo nota');
    t.ok(pagouPixOuCartao({ pagamentos:[{ formaId:'pt_cartao', valor:50 }] }) && !pagouPixOuCartao({ pagamentos:[{ formaId:'pt_din', valor:50 }] }), 'cartão exige, dinheiro não');
    const semComent = src.replace(/\/\*[\s\S]*?\*\//g,'');
    t.ok(/emissaoNota!=='nao' \|\| \(x\.reg\.pagamentos\|\|\[\]\)\.some\(formaExigeNota\) \|\| temPixPJ\(x\.reg\)/.test(semComent), 'Pix loja com nota "Não" aparece em Emitir nota');
    t.ok(/const faltaNum = todos\.filter\(x=> x\.reg\.emissaoNota==='sim' && !semPagto\(x\.reg\) && !String\(x\.reg\.numeroNota\|\|''\)\.trim\(\)\);/.test(semComent), 'Pix PF com nota Sim cobra número');
  } },
] };
