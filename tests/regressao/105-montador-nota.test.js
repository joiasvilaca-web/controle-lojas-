/* 03/12 (Felipe, REGRAS.md R-159): montador da nota fiscal (fiscal-core.js) — qual nota sai da via e o que falta. */
const vm = require('vm');
function carregar(ler){ const w = {}; w.window = w; vm.runInNewContext(ler('fiscal-core.js'), w); return w.FiscalCore; }
const config = {
  lojas: [
    { id:'loja_jn', nome:'JN', razaoSocial:'VILACA SHOPPING JARDIM NORTE LTDA', cnpj:'62.488.271/0001-95', inscricaoEstadual:'0052916470018', regimeTributario:'simples', estado:'MG', codigoMunicipioIbge:'3136702',
      documentosFiscais:['NFe','NFCe','NFSe'], serieNfe:'1', serieNfce:'1', serieNfse:'1', proxNumeroNfe:'10', proxNumeroNfce:'500', proxNumeroNfse:'7', ambienteFiscal:'homologacao', cstVendaPadrao:'102' },
    { id:'loja_mc', nome:'MC', cnpj:'32.705.607/0001-63', inscricaoEstadual:'0033744980014', regimeTributario:'simples', estado:'MG', codigoMunicipioIbge:'3136702', documentosFiscais:['NFe'], serieNfe:'1', proxNumeroNfe:'3', ambienteFiscal:'homologacao', cstVendaPadrao:'102' },
    { id:'loja_ec', nome:'EC', cnpj:'59.649.200/0001-12', inscricaoEstadual:'0051306420075', regimeTributario:'normal', estado:'MG', codigoMunicipioIbge:'3136702', documentosFiscais:['NFe'], serieNfe:'1', proxNumeroNfe:'1', ambienteFiscal:'homologacao', cstVendaPadrao:'00' },
    { id:'loja_rj', nome:'REFORMA JOIAS', regimeTributario:'normal', documentosFiscais:['NFe'] },
  ],
  formasPagamento: [ { id:'pt_cartao', nome:'CARTÃO', tPag:'03', cartao:true }, { id:'pt_pix', nome:'PIX', tPag:'17' }, { id:'pt_din', nome:'DINHEIRO', tPag:'01' }, { id:'pt_semmeio', nome:'CHEQUE' }, { id:'pt_linkeco', nome:'LINK ECO', tPag:'03', cartao:true, lojaNotaId:'loja_ec' } ],
  tPagInternos: { credito:'21', cashback:'19', fiado:'05' },
  produtosOtica: { categorias: [ { id:'cat_anel', nome:'ANEL' }, { id:'cat_serv', nome:'SERVIÇO' } ] },
};
const produtos = {
  p_ouro: { codigoInterno:'900', categoriaId:'cat_anel', ncm:'71131900', cfopSaida:'5.102', origem:'0', cstCsosn:'102', unidade:'un', cstIbsCbs:'000', cClassTrib:'000001' },
  p_sem:  { categoriaId:'cat_anel', ncm:'', cfopSaida:'', origem:'', cstCsosn:'' },
  p_serv: { categoriaId:'cat_serv', servicoFiscal:{ itemLC116:'14.01', codTribNacional:'140101', nbs:'120022000', cnae:'9529106', issRetido:'nao', exigibilidadeIss:'1' } },
};
const item = (id, nome, vu, q, extra)=> Object.assign({ id:'it'+nome, produto:nome, produtoEstoqueId:id, quantidade:q||1, valorUnitario:vu }, extra||{});
module.exports = { casos: [
  { nome: 'Venda no cartão (caso JV244V): NFC-e com o total pago, acréscimo rateado e pagamento 03', bug: 'nota sair pelo valor à vista quando o cliente pagou no cartão', rodar: async ({ t, ler }) => {
    const F = carregar(ler);
    const via = { codigoVia:'JN1V', lojaId:'loja_jn', emissaoNota:'sim', valorTotal:3556.8, valorAVista:2964, acrescimoCartao:592.8, cliente:'MARIA', itens:[ item('p_ouro','9 PINGENTE',1404), item('p_ouro','9 CORDÃO',1560) ],
      pagamentos:[{ formaId:'pt_cartao', valor:3556.8, noTotal:true, valorBase:3556.8, parcelas:12 }] };
    const m = F.montar(via, { config, produtos });
    t.ok(m.deve === true && m.pronto === true && m.pendencias.length === 0, 'pronta e deve emitir: ' + JSON.stringify(m.pendencias));
    t.ok(m.documentos.length === 1 && m.documentos[0].tipo === 'NFCe' && m.documentos[0].total === 3556.8, 'uma NFC-e de 3.556,80');
    const d = m.documentos[0];
    t.ok(Math.abs(d.itens.reduce((a,x)=>a+x.valor,0) - 3556.8) < 0.001 && d.itens.every(x=> x.acrescimo > 0 && x.desconto === 0), 'itens somam o total; diferença vira acréscimo');
    t.ok(d.itens[0].ncm === '71131900' && d.itens[0].cfop === '5102' && d.itens[0].cstCsosn === '102' && d.itens[0].gtin === 'SEM GTIN' && d.itens[0].unidade === 'UN', 'dados fiscais do item');
    t.ok(d.pagamentos.length === 1 && d.pagamentos[0].tPag === '03' && d.pagamentos[0].valor === 3556.8 && d.serie === '1' && d.numero === '500', 'pagamento 03 e série/número da NFC-e');
    t.ok(m.emitente.cnpj === '62488271000195' && m.emitente.crt === '1' && m.emitente.inscricaoEstadual === '0052916470018', 'emitente');
  } },
  { nome: 'Pedido com sinal: aguarda quitar; cartão ainda não concluído soma o acréscimo', bug: 'emitir nota de pedido só com o sinal pago', rodar: async ({ t, ler }) => {
    const F = carregar(ler);
    const via = { lojaId:'loja_jn', emissaoNota:'sim', valorTotal:1000, itens:[ item('p_ouro','8 ANEL',1000) ], pagamentos:[{ formaId:'pt_pix', valor:300, pessoa:'PJ' }] };
    let m = F.montar(via, { config, produtos });
    t.ok(m.deve === false && /quitar/.test(m.situacao), 'só o sinal: aguardando quitar');
    via.pagamentos.push({ formaId:'pt_cartao', valor:840, valorBase:700, parcelas:3 });
    m = F.montar(via, { config, produtos });
    t.ok(m.deve === true && m.total === 1140 && m.documentos[0].total === 1140 && m.pronto, 'quitada: total 1.000 + 140 do cartão');
    t.ok(m.documentos[0].pagamentos.map(p=>p.tPag+':'+p.valor).join() === '17:300,03:840', 'pagamentos fecham com o total');
    t.ok(F.montar(Object.assign({}, via, { emissaoNota:'nao' }), { config, produtos }).deve === false && F.montar(Object.assign({}, via, { status:'cancelado' }), { config, produtos }).deve === false && F.montar(Object.assign({}, via, { numeroNota:'55' }), { config, produtos }).deve === false, 'nota "Não", cancelada ou já com número não emite');
  } },
  { nome: 'Produto + serviço na mesma via: NFC-e e NFS-e separadas, desconto rateado', bug: 'serviço sair na nota de mercadoria', rodar: async ({ t, ler }) => {
    const F = carregar(ler);
    const via = { lojaId:'loja_jn', emissaoNota:'sim', valorTotal:900, itens:[ item('p_ouro','9 ANEL',800), item('p_serv','1 SERVIÇO OURO SOLDA ANEL',200), item('', 'BRINDE', 0), item('', 'AJUSTE', 0, 1, { tipoItem:'servico' }) ],
      pagamentos:[{ formaId:'pt_din', valor:500 }, { formaId:'__credito', valor:300 }, { formaId:'__cashback', valor:100 }] };
    const m = F.montar(via, { config, produtos, cliente:{ nome:'JOÃO', cpf:'123.456.789-09' } });
    const nfc = m.documentos.find(d=>d.tipo==='NFCe'), nfs = m.documentos.find(d=>d.tipo==='NFSe');
    t.ok(m.documentos.length === 2 && nfc.total === 720 && nfs.total === 180 && nfc.itens[0].desconto === 80 && nfs.itens[0].desconto === 20, 'desconto de 100 rateado 80/20');
    t.ok(nfs.itens[0].codTribNacional === '140101' && nfs.itens[0].itemLC116 === '14.01' && nfs.itens[0].nbs === '120022000' && nfs.pagamentos.length === 0 && nfs.numero === '7', 'NFS-e com o código de serviço e sem grupo de pagamento');
    t.ok(nfc.pagamentos.map(p=>p.tPag).join() === '01,21,19' && Math.abs(nfc.pagamentos.reduce((a,p)=>a+p.valor,0) - 720) < 0.001, 'pagamentos da NFC-e proporcionais, com crédito 21 e cashback 19');
    t.ok(m.pronto && m.destinatario.doc === '12345678909' && m.avisos.some(a=>/BRINDE/.test(a)), 'pronta; item sem cobrança fica fora com aviso');
    const av = F.montar({ lojaId:'loja_jn', emissaoNota:'sim', valorTotal:50, itens:[ item('', 'POLIMENTO', 50, 1, { tipoItem:'servico' }) ], pagamentos:[{ formaId:'pt_din', valor:50 }] }, { config, produtos });
    t.ok(av.documentos[0].tipo === 'NFSe' && av.documentos[0].itens[0].codTribNacional === '140101' && av.pronto, 'serviço avulso usa o padrão único de serviço');
  } },
  { nome: 'O que falta aparece: avulso, produto sem NCM, forma sem meio, empresa sem NFC-e, Reforma, LINK ECO', bug: 'nota montada com dado faltando', rodar: async ({ t, ler }) => {
    const F = carregar(ler);
    let m = F.montar({ lojaId:'loja_jn', emissaoNota:'sim', valorTotal:300, itens:[ item('', 'PEÇA AVULSA', 100), item('p_sem','ANEL SEM NCM',100), item('p_sumiu','SUMIDO',100) ], pagamentos:[{ formaId:'pt_semmeio', valor:300 }] }, { config, produtos });
    const txt = m.pendencias.join(' | ');
    t.ok(!m.pronto && /item avulso/.test(txt) && /sem NCM/.test(txt) && /sem CFOP/.test(txt) && /não encontrado no catálogo/.test(txt) && /sem o meio de pagamento/.test(txt), 'pendências do item e da forma: ' + txt);
    m = F.montar({ lojaId:'loja_mc', emissaoNota:'sim', valorTotal:100, cliente:'ANA', itens:[ item('p_ouro','9 ANEL',100) ], pagamentos:[{ formaId:'pt_din', valor:100 }] }, { config, produtos });
    t.ok(m.documentos[0].tipo === 'NFe' && m.pendencias.some(p=>/CPF ou CNPJ/.test(p)) && m.pendencias.some(p=>/endereço completo/.test(p)) && m.avisos.some(a=>/não tem NFC-e habilitada/.test(a)), 'empresa sem NFC-e: sai NF-e e cobra CPF e endereço');
    m = F.montar({ lojaId:'loja_mc', emissaoNota:'sim', valorTotal:100, itens:[ item('p_ouro','9 ANEL',100) ], pagamentos:[{ formaId:'pt_din', valor:100 }] }, { config, produtos,
      cliente:{ nome:'EMPRESA X', cnpj:'11.222.333/0001-81', endereco:'RUA A', numero:'1', bairro:'CENTRO', cidade:'RIO', estado:'RJ', cep:'20000-000' } });
    t.ok(m.pronto && m.documentos[0].tipo === 'NFe' && m.documentos[0].itens[0].cfop === '6102' && m.destinatario.tipo === 'PJ', 'cliente CNPJ de outro estado: NF-e com CFOP 6102');
    m = F.montar({ lojaId:'loja_rj', emissaoNota:'sim', valorTotal:100, itens:[ item('p_ouro','9 ANEL',100) ], pagamentos:[{ formaId:'pt_din', valor:100 }] }, { config, produtos });
    t.ok(!m.pronto && m.pendencias.some(p=>/não tem CNPJ/.test(p)), 'Reforma Joias (sem CNPJ) não emite');
    m = F.montar({ lojaId:'loja_jn', emissaoNota:'sim', valorTotal:120, itens:[ item('p_ouro','9 ANEL',120) ], pagamentos:[{ formaId:'pt_linkeco', valor:120, noTotal:true, valorBase:120 }] }, { config, produtos });
    t.ok(m.emitente.id === 'loja_ec' && m.emitente.crt === '3' && m.documentos[0].itens[0].cstCsosn === '00', 'LINK ECO: nota pela Ecommerce, com o CST padrão dela');
    t.ok(F.montar({ lojaId:'loja_jn', lojaNotaId:'loja_mc', emissaoNota:'sim', valorTotal:10, itens:[ item('p_ouro','X',10) ], pagamentos:[{ formaId:'pt_din', valor:10 }] }, { config, produtos }).emitente.id === 'loja_mc', 'empresa escolhida na via vence');
    t.ok(/NFC-e R\$ 3556,80 · pronta|pendência/.test(F.resumo(m)) && F.idsProdutos({ itens:[{ produtoEstoqueId:'a' }, { produtoEstoqueId:'a' }, {}] }).join() === 'a', 'resumo e ids de produtos');
    const c = ler('caixa.html');
    t.ok(/<script src="fiscal-core\.js"><\/script>/.test(c) && /data-fiscal="\$\{i\}"/.test(c) && /async function abrirPreviaFiscal\(x\)/.test(c) && /FiscalCore\.montar\(r, \{ config, produtos, cliente/.test(c), 'Caixa: botão Prévia da nota ligado ao montador');
  } },
] };
