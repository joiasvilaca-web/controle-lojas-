/* 03/12 (Felipe, REGRAS.md R-160): nota de entrada do ouro vinculada ao termo + servidor fiscal desligado por padrão. */
const vm = require('vm');
function carregar(ler){ const w = {}; w.window = w; vm.runInNewContext(ler('fiscal-core.js'), w); return w.FiscalCore; }
const config = {
  lojas: [ { id:'loja_jb', nome:'JV', razaoSocial:'JV JOALHERIA LTDA', cnpj:'36.091.303/0001-04', inscricaoEstadual:'0036493880033', regimeTributario:'simples', estado:'MG', codigoMunicipioIbge:'3136702',
      documentosFiscais:['NFe'], serieNfe:'1', proxNumeroNfe:'1717', ambienteFiscal:'homologacao', cstVendaPadrao:'102' },
    { id:'loja_mc', nome:'MC', cnpj:'32.705.607/0001-63', inscricaoEstadual:'0033744980014', regimeTributario:'simples', estado:'MG', codigoMunicipioIbge:'3136702', documentosFiscais:['NFe'], ambienteFiscal:'homologacao' } ],
  formasPagamento: [ { id:'pt_ouro', nome:'OURO - TROCA', tPag:'99' }, { id:'pt_cartao', nome:'CARTÃO', tPag:'03', cartao:true } ],
};
const termo = { via_codigo:'JV240V', loja_id:'loja_jb', status:'confirmado', hash_termo:'5672d57c', aceite:{ data:'30/11/2026', hora:'17:40:31', conferidoPor:'GISLAYNE' },
  dados:{ itens:[{ descricao:'1 Brinco, ouro 18k (750), usado', gramas:3.3, valor:1650 }], declarante:{ nome:'FULANA DE TAL', cpf:'12345678909', fone:'32999990000', endereco:'RUA A', numero:'640', bairro:'CENTRO', cidade:'JUIZ DE FORA', uf:'MG', cep:'36010-302' } } };
const via = ()=>({ codigoVia:'JV240V', lojaId:'loja_jb', emissaoNota:'sim', valorTotal:5000, cliente:'FULANA', ouroTermo:{ status:'confirmado', viaCodigo:'JV240V' },
  ouroItens:[{ nome:'18 K BRINCO F3,3', teor:'18', tipo:'BRINCO', gramas:3.3, valor:1650 }], pagamentos:[{ formaId:'pt_ouro', valor:1650 }, { formaId:'pt_cartao', valor:3350, noTotal:true, valorBase:3350 }] });
module.exports = { casos: [
  { nome: 'Ouro no balcão: NF-e de entrada pela loja do termo, peça em gramas, termo citado', bug: 'nota de entrada sem vínculo com o termo', rodar: async ({ t, ler }) => {
    const F = carregar(ler);
    const m = F.montarEntradaOuro(via(), { config, termo });
    t.ok(m.tem && m.deve && m.pronto && m.pendencias.length === 0, 'pronta: ' + JSON.stringify(m.pendencias));
    const d = m.documentos[0], it = d.itens[0];
    t.ok(d.tipo === 'NFeEntrada' && d.total === 1650 && d.serie === '1' && d.numero === '1717' && m.emitente.cnpj === '36091303000104', 'NF-e de entrada de 1.650 pela JV');
    t.ok(it.descricao === 'Brinco, ouro 18k (750), usado, 3,3 g' && it.quantidade === 1 && it.unidade === 'UN' && it.valorUnitario === 1650 && it.gramas === 3.3, 'Consulta 127/2019: a nota descreve a PEÇA (não "gramas de ouro"); o peso vai na descrição');
    t.ok(it.ncm === '71131900' && it.cfop === '1101' && it.cstCsosn === '102' && d.destacaIcms === false && d.natureza === 'Compra para industrialização', 'NCM de joia de ouro, CFOP 1.101, sem destaque de ICMS');
    t.ok(m.remetente.nome === 'FULANA DE TAL' && m.remetente.doc === '12345678909' && m.remetente.endereco.cep === '36010302', 'quem vendeu = declarante do termo');
    t.ok(/Termo de declaração de propriedade nº JV240V, aceito em 30\/11\/2026 17:40:31\. SHA-256 5672d57c\. Via JV240V\./.test(d.infoComplementar) && m.termo.numero === 'JV240V' && m.termo.status === 'confirmado', 'termo citado na nota');
    t.ok(/art\. 20, I, Parte 1, Anexo V do RICMS\/2002, sem destaque do ICMS\. Consulta de Contribuinte SEF\/MG nº 127\/2019\./.test(d.infoComplementar) && d.consulta === 'Consulta de Contribuinte SEF/MG nº 127/2019', 'número da consulta nas observações da nota');
    const semTermoDesc = F.montarEntradaOuro(Object.assign(via(), { ouroItens:[{ nome:'18 K CORDÃO F2,2', teor:'18', tipo:'CORDAO', gramas:2.2, valor:1650 }] }), { config, termo: Object.assign({}, termo, { dados: Object.assign({}, termo.dados, { itens: [] }) }) });
    t.ok(semTermoDesc.documentos[0].itens[0].descricao === 'Cordão, ouro 18k, usado, 2,2 g', 'sem descrição no termo: monta pela peça (tipo, teor, estado, peso)');
    const fora = F.montarEntradaOuro(via(), { config, termo: Object.assign({}, termo, { dados: Object.assign({}, termo.dados, { declarante: Object.assign({}, termo.dados.declarante, { uf:'RJ', cidade:'RIO DE JANEIRO' }) }) }) });
    t.ok(fora.documentos[0].itens[0].cfop === '2101', 'quem vendeu é de outro estado: CFOP 2.101');
    const pj = F.montarEntradaOuro(via(), { config, termo: Object.assign({}, termo, { dados: Object.assign({}, termo.dados, { declarante: Object.assign({}, termo.dados.declarante, { cpf:'11222333000181' }) }) }) });
    t.ok(pj.pendencias.some(p=>/contribuinte do ICMS emite a própria nota/.test(p)), 'vendedor com CNPJ: a loja não emite entrada (127/2019)');
    const troca = F.montarEntradaOuro(via(), { config: Object.assign({}, config, { fiscalOuro:{ pf:{ cfopDentro:'1102', consulta:'Consulta X' } } }), termo });
    t.ok(troca.documentos[0].itens[0].cfop === '1102' && troca.documentos[0].consulta === 'Consulta X' && troca.documentos[0].itens[0].ncm === '71131900', 'parâmetros valem sozinhos e podem ser trocados em config.fiscalOuro');
    t.ok(F.montarEntradaOuro({ lojaId:'loja_jb', itens:[], pagamentos:[] }, { config }).tem === false, 'via sem ouro não tem nota de entrada');
  } },
  { nome: 'Ouro: termo pendente, dispensado, já com número, valores que não fecham e via cancelada', bug: 'emitir entrada sem termo confirmado', rodar: async ({ t, ler }) => {
    const F = carregar(ler);
    let v = via(); v.ouroTermo = { status:'enviado', viaCodigo:'JV240V' };
    let m = F.montarEntradaOuro(v, { config, termo: Object.assign({}, termo, { status:'enviado' }) });
    t.ok(!m.deve && /confirmar o termo/.test(m.situacao) && m.pendencias.some(p=>/ainda não confirmado/.test(p)), 'termo não confirmado: não emite');
    m = F.montarEntradaOuro(Object.assign(via(), { ouroTermo:{} }), { config, termo:null });
    t.ok(!m.deve && m.pendencias.some(p=>/Termo do ouro não encontrado/.test(p)) && m.pendencias.some(p=>/CPF de quem vendeu/.test(p)), 'sem termo: pendência e falta CPF');
    v = via(); v.ouroTermo = { viaCodigo:'JV240V', dispensado:{ motivo:'anterior ao termo' } };
    m = F.montarEntradaOuro(v, { config, termo:null, cliente:{ nome:'FULANA', cpf:'123.456.789-09', endereco:'RUA A', numero:'1', bairro:'B', cidade:'JF', estado:'MG', cep:'36000-000' } });
    t.ok(m.deve && m.pronto && m.avisos.some(a=>/Termo dispensado/.test(a)) && m.remetente.doc === '12345678909', 'termo dispensado (R-154): emite com o cadastro do cliente');
    m = F.montarEntradaOuro(Object.assign(via(), { notaEntrada:{ numero:'1716' } }), { config, termo });
    t.ok(!m.deve && /já informada \(nº 1716\)/.test(m.situacao), 'número já digitado à mão: não emite de novo');
    v = via(); v.pagamentos[0].valor = 1700;
    t.ok(F.montarEntradaOuro(v, { config, termo }).pendencias.some(p=>/não fecham com o pagamento em ouro/.test(p)), 'peças x pagamento em ouro');
    t.ok(F.montarEntradaOuro(Object.assign(via(), { status:'cancelada' }), { config, termo }).deve === false, 'via cancelada não emite');
    m = F.montarEntradaOuro(Object.assign(via(), { lojaId:'loja_mc' }), { config, termo: Object.assign({}, termo, { loja_id:'loja_mc' }) });
    t.ok(m.pendencias.some(p=>/série da NF-e/.test(p)) && m.pendencias.some(p=>/próximo número da NF-e/.test(p)), 'empresa sem série/número: pendência');
    const s = F.montar(via(), { config, produtos:{} });
    t.ok(s.total === 5000, 'a nota de saída continua pelo total da via (o ouro é pagamento)');
  } },
  { nome: 'Compra de ouro à parte: DTVM (NF-e de entrada com a nota de negociação e a Consulta 190/2018), cliente e sobra', bug: 'nota de entrada da DTVM sem a nota de negociação; sobra lançada como joia', rodar: async ({ t, ler }) => {
    const F = carregar(ler);
    t.ok(F.regraCompraOuro({ cpf:'123.456.789-09' }) === 'pf' && F.regraCompraOuro({ nome:'OURO X DTVM LTDA', cnpj:'11.222.333/0001-81' }) === 'dtvm' && F.regraCompraOuro({ cnpj:'11.222.333/0001-81', dtvm:true }) === 'dtvm' && F.regraCompraOuro({ nome:'JOALHERIA Y', cnpj:'11.222.333/0001-81' }) === 'contribuinte', 'regra por quem vendeu: cliente, DTVM ou empresa comum');
    const dtvm = { nome:'OURO X DTVM LTDA', cnpj:'11.222.333/0001-81', endereco:'AV PAULISTA', numero:'1000', bairro:'BELA VISTA', cidade:'SÃO PAULO', estado:'SP', cep:'01310-100' };
    let m = F.montarCompraOuro({ tipo:'dtvm', lojaId:'loja_jb', vendedor: dtvm, itens:[{ teor:'24', gramas:50, valor:25000 }], notaNegociacao:{ numero:'998877', data:'01/12/2026' } }, { config });
    let d = m.documentos[0];
    t.ok(m.regra === 'dtvm' && m.deve && m.pronto && d.tipo === 'NFeEntrada' && d.total === 25000 && d.destacaIcms === false, 'DTVM: NF-e de entrada, sem ICMS (decisão do Felipe em 03/12): ' + JSON.stringify(m.pendencias));
    t.ok(d.itens[0].descricao === 'Ouro ativo financeiro, teor 24k, 50 g' && d.itens[0].quantidade === 50 && d.itens[0].unidade === 'G' && d.itens[0].valorUnitario === 500 && d.itens[0].cfop === '2101' && d.itens[0].ncm === '71081310', 'ouro em gramas; DTVM de outro estado sai com CFOP 2.101');
    t.ok(/não incidência do ICMS \(art\. 5º, V, do RICMS\/2002 e art\. 1º da Lei Federal nº 7\.766\/1989\)\. Consulta de Contribuinte SEF\/MG nº 190\/2018\. Nota de negociação nº 998877, de 01\/12\/2026, emitida por OURO X DTVM LTDA, CNPJ 11222333000181\./.test(d.infoComplementar), 'observações: consulta 190/2018 + nota de negociação');
    m = F.montarCompraOuro({ tipo:'dtvm', lojaId:'loja_jb', vendedor:{ nome:'' }, itens:[] }, { config });
    t.ok(!m.pronto && ['CNPJ da DTVM','número da nota de negociação','data da nota de negociação','endereço completo','pelo menos um item'].every(x=> m.pendencias.some(p=> p.includes(x))), 'DTVM: o que falta aparece');
    const cli = { nome:'FULANO', cpf:'123.456.789-09', endereco:'RUA A', numero:'1', bairro:'B', cidade:'JUIZ DE FORA', estado:'MG', cep:'36000-000' };
    m = F.montarCompraOuro({ tipo:'pf', lojaId:'loja_jb', vendedor: cli, itens:[{ tipo:'ANEL', teor:'18', gramas:4, valor:2000 }] }, { config }); d = m.documentos[0];
    t.ok(m.pronto && d.itens[0].descricao === 'Anel, ouro 18k, usado, 4 g' && d.itens[0].unidade === 'UN' && d.itens[0].quantidade === 1 && d.itens[0].cfop === '1101' && d.itens[0].ncm === '71131900' && /Consulta de Contribuinte SEF\/MG nº 127\/2019/.test(d.infoComplementar) && m.avisos.some(a=>/não tem termo/.test(a)), 'cliente: peça identificada, 127/2019, aviso de que não tem termo');
    m = F.montarCompraOuro({ tipo:'sobra', lojaId:'loja_jb', viaCodigo:'JV10P', servico:true, vendedor: cli, itens:[{ teor:'18', gramas:1.25, valor:625 }] }, { config }); d = m.documentos[0];
    t.ok(m.pronto && d.itens[0].descricao === 'Sobra de ouro 18k, 1,25 g' && d.itens[0].unidade === 'G' && d.itens[0].quantidade === 1.25 && d.itens[0].valorUnitario === 500 && d.itens[0].ncm === '71129100' && /sobra de ouro de pessoa física para industrialização, após a conclusão do serviço\. Via JV10P\./.test(d.infoComplementar), 'sobra: em gramas, citando a via e o serviço');
    t.ok(F.montarCompraOuro({ tipo:'pf', lojaId:'loja_jb', vendedor: Object.assign({}, cli, { cpf:'', cnpj:'11.222.333/0001-81' }), itens:[{ tipo:'ANEL', teor:'18', gramas:4, valor:2000 }] }, { config }).pendencias.some(p=>/Se for DTVM, marque DTVM/.test(p)), 'empresa lançada como cliente: orienta marcar DTVM');
    t.ok(/Nota de entrada já informada \(nº 77\)/.test(F.montarCompraOuro({ tipo:'pf', lojaId:'loja_jb', notaNumero:'77', vendedor: cli, itens:[{ tipo:'ANEL', teor:'18', gramas:4, valor:2000 }] }, { config }).situacao), 'número já digitado: não emite de novo');
    const ix = ler('index.html');
    t.ok(/id="fn_cnpj"/.test(ix) && /id="fn_ie"/.test(ix) && /id="fn_dtvm"/.test(ix) && /dtvm: document\.getElementById\('fn_dtvm'\)\.checked/.test(ix) && /cnpj: document\.getElementById\('fn_cnpj'\)\.value\.trim\(\)/.test(ix), 'Cadastro › Fornecedores: CNPJ, IE e marca DTVM');
  } },
  { nome: 'Servidor fiscal: desligado por padrão, mesmo miolo do site, não grava na via; regra do número digitado intacta', bug: 'emissão ligar sozinha ou mudar a regra do número da nota', rodar: async ({ t, ler }) => {
    const f = ler('fiscal-api.ts'), core = ler('fiscal-core.js'), c = ler('caixa.html');
    const v = core.match(/VERSAO: '([^']+)'/)[1];
    t.ok(!/^import .*fiscal-core/m.test(f) && /const Fiscal = \(globalThis as any\)\.FiscalCore;/.test(f) && f.includes('const VERSAO_ESPERADA = "' + v + '";'), 'a função usa o MESMO fiscal-core.js do site (carregado antes dela, de um commit fixo) e espera a versão atual (' + v + ') — mudou o miolo, republique a função');
    t.ok(/return \{ ativo: v\.ativo === true, emissor: String\(v\.emissor \|\| "nenhum"\) \}/.test(f) && /if \(!est\.ativo\) return json\(\{ ok: false, desligada: true, error: MSG_DESLIGADA \}\)/.test(f), 'só emite com ativo === true');
    t.ok(/nenhum: \{/.test(f) && /Nenhum emissor de nota está ligado ao app/.test(f), 'emissor padrão: nenhum');
    t.ok(!/from\("(vendas_pdv|ordens_servico)"\)\s*\.(update|upsert|insert|delete)/.test(f) && !/from\(tabela\)\s*\.(update|upsert|insert|delete)/.test(f) && !/from\("(clientes_cadastro|produtos_estoque|termos_ouro|gestao_config)"\)\s*\.(update|upsert|insert|delete)/.test(f), 'a função só lê vias, clientes, produtos, termo e config');
    t.ok(/if \(!podeVer\(user, via\)\) return json\(\{ error: "sem acesso a esta loja" \}, 403\)/.test(f) && /doc: p\.doc \? "informado" : ""/.test(f), 'respeita a loja do usuário e não devolve CPF nem endereço');
    t.ok(/op:'previa', tabela: x\.tabela, id: r\.id/.test(c) && /ent = FiscalCore\.montarEntradaOuro\(r, \{ config, cliente \}\)/.test(c) && /Ouro recebido nesta via/.test(c), 'Caixa: prévia pelo servidor, com reserva local, e bloco do ouro');
    t.ok(/data-nota="\$\{i\}"/.test(c) && /const faltaNum = todos\.filter\(x=> x\.reg\.emissaoNota==='sim' && !semPagto\(x\.reg\) && !String\(x\.reg\.numeroNota\|\|''\)\.trim\(\)\);/.test(c.replace(/\/\*[\s\S]*?\*\//g,'')) && /function abrirNotaEntrada\(x, aoSalvar\)/.test(c), 'número da nota (saída e entrada) continua digitado e cobrado no fechamento');
    ['vendas.html','painel-ordens.html','index.html'].forEach(a=> t.ok(!/fiscal-api|FiscalCore/.test(ler(a)), a + ' não chama o fiscal (nada muda na venda e no pedido)'));
  } },
] };
