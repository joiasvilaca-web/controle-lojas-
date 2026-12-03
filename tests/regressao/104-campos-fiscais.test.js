/* 02/12 (Felipe, REGRAS.md R-158): campos fiscais que faltavam para emitir nota pelo app. */
module.exports = { casos: [
  { nome: 'Cadastro da loja e formas de pagamento têm os campos da emissão de nota', bug: 'faltavam ambiente, próximo número, CST padrão, CNAEs secundários e meio das formas internas', rodar: async ({ t, ler }) => {
    const s = ler('index.html');
    ['_serieNfse','_ambiente','_cstVenda','_proxNfe','_proxNfce','_proxNfse','_cnaesSec'].forEach(c=> t.ok(s.includes('id="${prefix}'+c+'"'), 'campo na tela da loja: '+c));
    ['serieNfse','ambienteFiscal','cstVendaPadrao','proxNumeroNfe','proxNumeroNfce','proxNumeroNfse','cnaesSecundarios'].forEach(c=> t.ok(new RegExp('\\n\\s+'+c+": document\\.getElementById\\('lj_").test(s), 'grava: '+c));
    t.ok(/filter\(x=>x\.length===7\)/.test(s), 'CNAE secundário só com 7 dígitos');
    t.ok(/Certificado digital A1 e CSC da NFC-e são segredos e não ficam neste cadastro/.test(s), 'certificado e CSC continuam fora do cadastro');
    const m = s.match(/const TPAG_OPCOES = (\[\[[\s\S]*?\]\]);/); t.ok(!!m, 'tabela única de meios de pagamento');
    const cods = eval(m[1]).map(x=>x[0]);
    ['01','03','04','05','17','19','20','21','90','91','99'].forEach(c=> t.ok(cods.includes(c), 'meio '+c));
    const mi = s.match(/const TPAG_INTERNOS = (\[\[[\s\S]*?\]\]);/); const int = Object.fromEntries(eval(mi[1]).map(x=>[x[0], x[2]]));
    t.ok(int.credito==='21' && int.cashback==='19' && int.fiado==='05', 'formas internas: crédito 21, cashback 19, fiado 05');
    t.ok(/config\.tPagInternos = Object\.assign\(\{\}, config\.tPagInternos/.test(s) && s.split('TPAG_OPCOES').length >= 4, 'formas internas salvam e usam a mesma tabela');
    const mapa = s.match(/const porMostrador = \{([^}]*)\}/)[1];
    t.ok(/Ponteiro:'91021110'/.test(mapa) && /Digital:'91021220'/.test(mapa) && /Smart:'85176277'/.test(mapa) && /Misto:'91021900'/.test(mapa) && /return '71131900'/.test(s) && /return '71131100'/.test(s), 'NCM padrão: ouro, prata e relógio por mostrador');
  } },
] };
