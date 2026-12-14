/* R-284 (12/12, Felipe): folha única, DANFE simplificado na NT 2020.004, XML da nota e botão Reimprimir. */
module.exports = { casos: [
{ nome: 'R-284: servidor lê o XML da nota (protocolo, IE, UF, data) e só aceita a mesma chave', bug: 'DANFE sem protocolo/IE ou XML de outra nota', rodar: async ({ t, ler }) => {
  const a = ler('online-api.ts'); const i = a.indexOf('function dadosXmlNFe'); const f = a.slice(i, a.indexOf('async function etiquetaPdf'));
  const ts = f.replace(/: \{ ok: boolean; erro\?: string; chave\?: string; d\?: any \}/, '').replace(/\(re: RegExp, t = xml\)/, '(re, t = xml)').replace('(xml: string)', '(xml)').replace('(iso: string)', '(iso)');
  const { dadosXmlNFe, dmyIso } = new Function(ts + '; return { dadosXmlNFe, dmyIso };')();
  const ch = '31261259649200000112550010000009211167956439';
  const xml = '<nfeProc><NFe><infNFe Id="NFe' + ch + '"><ide><dhEmi>2026-12-12T11:20:00-03:00</dhEmi><tpNF>1</tpNF></ide><emit><CNPJ>59649200000112</CNPJ><xNome>VILACA ECOMMERCE LTDA</xNome><enderEmit><UF>MG</UF></enderEmit><IE>1234567890123</IE></emit></infNFe></NFe><protNFe><infProt><chNFe>' + ch + '</chNFe><dhRecbto>2026-12-12T11:25:00-03:00</dhRecbto><nProt>131260000000001</nProt></infProt></protNFe></nfeProc>';
  const r = dadosXmlNFe(xml); t.ok(r.ok && r.chave === ch && r.d.protocolo === '131260000000001' && r.d.ie === '1234567890123' && r.d.uf === 'MG' && r.d.cnpj === '59649200000112' && r.d.tpNF === '1', 'extrai chave, protocolo, IE, UF, CNPJ, operação');
  t.igual(dmyIso(r.d.dhEmi), '12/12/2026 11:20', 'data em dia/mês/ano');
  t.ok(!dadosXmlNFe(xml.replace(/<nProt>\d+<\/nProt>/, '')).ok, 'XML sem protocolo é recusado');
  t.ok(/pg\.chaveNFe && pg\.chaveNFe !== x\.chave/.test(a) && /ped_nota_xml"\]/.test(a), 'só a mesma chave; só gestão');
} },
{ nome: 'R-284: folha única na norma e botão Reimprimir na tela', bug: 'etiqueta em duas folhas / DANFE fora da norma', rodar: async ({ t, ler }) => {
  const h = ler('reforma-admin.html'); const f = h.slice(h.indexOf('async function olImprimirEtiqueta'), h.indexOf('function olArquivoB64'));
  t.ok(/doc\.addPage\(\[W, H\]\)/.test(f) && /embedPdf\(src, \[0\]\)/.test(f) && !/addPage\(\)/.test(f), 'uma página só, etiqueta dos Correios embutida');
  for (const c of ['DANFE SIMPLIFICADO', 'CHAVE DE ACESSO', 'INSCRICAO ESTADUAL', 'OPERACAO', 'DATA DE EMISSAO', 'PROTOCOLO DE AUTORIZACAO DE USO', 'DESTINATARIO']) t.ok(f.includes(c), 'campo ' + c);
  t.ok(!/Valor total|VALOR/.test(f), 'sem valor');
  t.ok(/Reimprimir etiqueta \+ DANFE/.test(h) && /danfeNaEtiqueta/.test(h) && /data-po="xml"/.test(h) && /ped_nota_xml/.test(h) && /olN_x/.test(h), 'botão Reimprimir e anexar XML');
  const a = ler('online-api.ts'); t.ok(/danfeNaEtiqueta: !!env\.danfeNaEtiqueta/.test(a), 'a lista informa quem já imprimiu');
} } ] };
