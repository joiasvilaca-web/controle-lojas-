/* fiscal-core.js — MONTADOR DA NOTA FISCAL (03/12, Felipe — REGRAS.md R-159).
 * Pega uma via (Venda ou Pedido) e diz QUAL nota sai, POR QUAL empresa, com quais itens, valores e pagamentos,
 * e o que ainda FALTA para ela poder ser emitida. Não emite nada e não fala com SEFAZ/prefeitura:
 * serve para qualquer emissor que for escolhido depois (o resultado é o "pedido de nota" pronto).
 *
 * Regras (todas em R-158/R-159):
 *  - Mercadoria (joia, relógio…) → NFC-e se a empresa tem NFC-e habilitada e o cliente não é CNPJ; senão NF-e.
 *  - Serviço (categoria SERVIÇO do catálogo, ou item marcado como serviço) → NFS-e. Via com os dois gera DUAS notas.
 *  - Empresa que emite: a escolhida na via (lojaNotaId) → a da forma de pagamento (LINK ECO) → a loja da via.
 *  - Valor da nota = o que o cliente paga de fato (total da via + acréscimo do cartão ainda não somado).
 *    A diferença entre a soma dos itens e esse total é rateada nos itens (desconto ou acréscimo).
 *  - CST/CSOSN vem da EMPRESA (cstVendaPadrao); sem ele, vale o do produto.
 *  - Emite sozinho quando: nota "Sim" + via ativa + via quitada. Antes disso fica "aguardando".
 *  - Compra de ouro no balcão: NF-e de ENTRADA pela loja que comprou, vinculada ao termo (montarEntradaOuro).
 *
 * ATENÇÃO: a função fiscal-api (servidor) usa ESTE arquivo, lido do repositório num commit fixo. Mudou aqui: troque VERSAO (fim do arquivo),
 * a VERSAO_ESPERADA em fiscal-api.ts e publique a função de novo com o commit novo (teste 106 confere).
 */
(function(root){
  'use strict';
  var TOL = 0.05;
  /* Serviço: o mesmo dado para todos (R-158) — usado quando o item de serviço não vem do catálogo. */
  var SERVICO_PADRAO = { itemLC116:'14.01', codTribNacional:'140101', nbs:'120022000', cnae:'9529106', issRetido:'nao', exigibilidadeIss:'1' };
  var INTERNAS = { '__credito':'credito', '__cashback':'cashback', '__fiado':'fiado' };
  var TPAG_INTERNOS_PADRAO = { credito:'21', cashback:'19', fiado:'05' };
  var NOME_DOC = { NFCe:'NFC-e', NFe:'NF-e', NFSe:'NFS-e' };

  function num(v){ var n = Number(v); return isFinite(n) ? n : 0; }
  function r2(v){ return Math.round(num(v) * 100) / 100; }
  function dig(s){ return String(s == null ? '' : s).replace(/\D/g, ''); }
  function semAcento(s){ return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); }
  function brl(v){ return 'R$ ' + r2(v).toFixed(2).replace('.', ','); }

  function lojaDe(config, id){ return ((config && config.lojas) || []).filter(function(l){ return l.id === id; })[0] || null; }
  function formaDe(config, id){ return ((config && config.formasPagamento) || []).filter(function(f){ return f.id === id; })[0] || null; }
  function categoriaNome(config, id){
    var cats = (config && config.produtosOtica && config.produtosOtica.categorias) || [];
    var c = cats.filter(function(x){ return x.id === id; })[0];
    return semAcento(c ? c.nome : '');
  }
  function temDoc(loja, tipo){ return ((loja && loja.documentosFiscais) || []).some(function(d){ return semAcento(d).replace(/[^a-z]/g, '') === tipo.toLowerCase(); }); }
  function crt(loja){ var r = loja && loja.regimeTributario; return r === 'simples' ? '1' : r === 'simplesExcesso' ? '2' : r === 'normal' ? '3' : r === 'mei' ? '4' : ''; }

  /* ids dos produtos do catálogo usados na via (para a tela buscar só esses). */
  function idsProdutos(via){
    var out = [];
    ((via && via.itens) || []).forEach(function(it){ var id = it && it.produtoEstoqueId; if(id && out.indexOf(id) < 0) out.push(id); });
    return out;
  }
  function viaAtiva(via){ return !/^cancel|^rascunho|^abandon/.test(String((via && via.status) || '')); }
  function pagamentosDe(via){ return ((via && via.pagamentos) || []).filter(function(p){ return p && p.formaId && p.formaId !== '__sem_custo' && num(p.valor) > 0; }); }
  /* quanto do "à vista" cada pagamento quita (igual ao CondPag.base, sem depender dele) */
  function basePag(p){ return p.noTotal ? num(p.valor) : (p.valorBase != null && p.valorBase !== '' ? num(p.valorBase) : num(p.valor)); }
  /* acréscimo do cartão que ainda não entrou no valorTotal (via ainda não concluída) */
  function acrescimoPendente(via){ return r2(pagamentosDe(via).reduce(function(a, p){ return a + (p.noTotal ? 0 : Math.max(0, num(p.valor) - basePag(p))); }, 0)); }
  function totalDaNota(via){ return r2(num(via && via.valorTotal) + acrescimoPendente(via)); }
  function quitada(via){ return r2(pagamentosDe(via).reduce(function(a, p){ return a + basePag(p); }, 0)) >= r2(num(via && via.valorTotal)) - TOL && num(via && via.valorTotal) > 0; }

  function emitente(via, config){
    var id = (via && via.lojaNotaId) || '';
    if(!id){ pagamentosDe(via).some(function(p){ var f = formaDe(config, p.formaId); if(f && f.lojaNotaId){ id = f.lojaNotaId; return true; } return false; }); }
    return lojaDe(config, id || (via && via.lojaId));
  }
  function tPagDe(p, config){
    var k = INTERNAS[p.formaId];
    if(k) return (((config && config.tPagInternos) || {})[k]) || TPAG_INTERNOS_PADRAO[k];
    var f = formaDe(config, p.formaId);
    return (f && f.tPag) || '';
  }
  function nomePag(p, config){
    var k = INTERNAS[p.formaId];
    if(k) return k === 'credito' ? 'CRÉDITO DO CLIENTE' : k === 'cashback' ? 'CASHBACK' : 'FIADO';
    var f = formaDe(config, p.formaId); return (f && f.nome) || p.formaId;
  }
  function destinatario(via, cliente){
    var c = cliente || {}, v = via || {};
    var cnpj = dig(c.cnpj), cpf = dig(c.cpf || v.cpf);
    var doc = cnpj.length === 14 ? cnpj : (cpf.length === 11 ? cpf : (cpf.length === 14 ? cpf : ''));
    return {
      nome: String(c.nome || v.cliente || '').trim(), doc: doc, tipo: doc.length === 14 ? 'PJ' : doc.length === 11 ? 'PF' : '',
      inscricaoEstadual: dig(c.inscricaoEstadual), email: String(c.email || v.email || '').trim(), telefone: dig(c.telefone || v.telefone),
      endereco: { logradouro: String(c.endereco || v.endereco || '').trim(), numero: String(c.numero || v.numero || '').trim(), complemento: String(c.complemento || v.complemento || '').trim(),
        bairro: String(c.bairro || v.bairro || '').trim(), cidade: String(c.cidade || v.cidade || '').trim(), uf: String(c.estado || v.estado || '').trim().toUpperCase().slice(0, 2),
        cep: dig(c.cep || v.cep), codigoMunicipioIbge: dig(c.codigoMunicipioIbge) }
    };
  }
  function enderecoCompleto(e){ return !!(e && e.logradouro && e.numero && e.bairro && e.cidade && e.uf.length === 2 && e.cep.length === 8); }

  /* reparte `total` entre as linhas na proporção do campo `bruto`, sem perder centavo (o resto vai na maior). */
  function ratear(linhas, total){
    var soma = linhas.reduce(function(a, l){ return a + l.bruto; }, 0);
    if(!linhas.length) return;
    if(soma <= 0){ linhas.forEach(function(l){ l.liquido = 0; }); return; }
    var acc = 0, maior = linhas[0];
    linhas.forEach(function(l){ l.liquido = r2(l.bruto * total / soma); acc += l.liquido; if(l.bruto > maior.bruto) maior = l; });
    maior.liquido = r2(maior.liquido + (total - acc));
  }

  /* MONTA. ctx = { config, produtos:{id:payload}, cliente:payload|null, tipo:'venda'|'pedido' } */
  function montar(via, ctx){
    ctx = ctx || {}; via = via || {};
    var config = ctx.config || {}, produtos = ctx.produtos || {};
    var out = { via: via.codigoVia || via.via || '', documentos: [], pendencias: [], avisos: [], deve: false, situacao: '', pronto: false };
    var loja = emitente(via, config);
    var dest = destinatario(via, ctx.cliente);
    var total = totalDaNota(via);
    out.total = total; out.destinatario = dest;
    out.emitente = loja ? { id: loja.id, nome: loja.razaoSocial || loja.nome, cnpj: dig(loja.cnpj), inscricaoEstadual: dig(loja.inscricaoEstadual), inscricaoMunicipal: dig(loja.inscricaoMunicipal),
      crt: crt(loja), uf: String(loja.estado || '').toUpperCase(), codigoMunicipioIbge: dig(loja.codigoMunicipioIbge), ambiente: loja.ambienteFiscal || '' } : null;

    /* --- quando emite --- */
    var pago = pagamentosDe(via).length > 0;
    if(!viaAtiva(via)) out.situacao = 'Via cancelada ou rascunho: não emite nota.';
    else if(via.emissaoNota !== 'sim') out.situacao = 'Via marcada com nota "Não": não emite.';
    else if(String(via.numeroNota || '').trim()) out.situacao = 'Nota já informada (nº ' + String(via.numeroNota).trim() + ').';
    else if(!pago) out.situacao = 'Aguardando pagamento.';
    else if(!quitada(via)) out.situacao = 'Aguardando quitar: a nota sai quando a via estiver toda paga.';
    else { out.deve = true; out.situacao = 'Nota a emitir.'; }

    /* --- empresa --- */
    var pe = [];
    if(!loja) pe.push('Empresa da nota não encontrada no cadastro.');
    else {
      if(loja.interna || dig(loja.cnpj).length !== 14) pe.push((loja.nome || 'A empresa') + ' não tem CNPJ no cadastro: não emite nota fiscal.');
      if(!crt(loja)) pe.push('Empresa sem regime de tributação no cadastro.');
      if(!loja.ambienteFiscal) pe.push('Empresa sem ambiente de emissão (homologação ou produção).');
      if(dig(loja.codigoMunicipioIbge).length !== 7) pe.push('Empresa sem código do município (IBGE).');
    }

    /* --- itens --- */
    var linhas = [];
    (via.itens || []).forEach(function(it, i){
      if(!it) return;
      var qtd = num(it.quantidade), vu = num(it.valorUnitario), bruto = r2(qtd * vu);
      var nome = String(it.produto || it.produtoNome || ('Item ' + (i + 1))).trim();
      var prod = it.produtoEstoqueId ? (produtos[it.produtoEstoqueId] || null) : null;
      var servico = prod ? /^servic/.test(categoriaNome(config, prod.categoriaId)) : (it.tipoItem === 'servico' || /^1\s*-?\s*servi[cç]o/i.test(nome));
      if(bruto <= 0){ if(nome) out.avisos.push('"' + nome + '" está sem cobrança e fica fora da nota.'); return; }
      linhas.push({ it: it, nome: nome, qtd: qtd, vu: vu, bruto: bruto, prod: prod, servico: servico, semCatalogo: !prod, faltouCarregar: !!it.produtoEstoqueId && !prod });
    });
    if(!linhas.length) out.pendencias.push('A via não tem item com valor para a nota.');
    ratear(linhas, total);

    function novoDoc(tipo){
      var d = { tipo: tipo, nome: NOME_DOC[tipo], itens: [], total: 0, pagamentos: [], pendencias: pe.slice(), serie: '', numero: '' };
      if(loja){
        d.serie = String(tipo === 'NFCe' ? (loja.serieNfce || '') : tipo === 'NFe' ? (loja.serieNfe || '') : (loja.serieNfse || ''));
        d.numero = String(tipo === 'NFCe' ? (loja.proxNumeroNfce || '') : tipo === 'NFe' ? (loja.proxNumeroNfe || '') : (loja.proxNumeroNfse || ''));
        if(!temDoc(loja, tipo)) d.pendencias.push(NOME_DOC[tipo] + ' não está em "Documentos fiscais habilitados" desta empresa.');
        if(!d.serie) d.pendencias.push('Falta a série da ' + NOME_DOC[tipo] + ' no cadastro da empresa.');
        if(!d.numero) d.pendencias.push('Falta o próximo número da ' + NOME_DOC[tipo] + ' no cadastro da empresa.');
        if(tipo !== 'NFSe' && dig(loja.inscricaoEstadual).length < 9) d.pendencias.push('Empresa sem inscrição estadual.');
      }
      return d;
    }
    var merc = linhas.filter(function(l){ return !l.servico; }), serv = linhas.filter(function(l){ return l.servico; });

    if(merc.length){
      var modelo = (loja && temDoc(loja, 'NFCe') && dest.tipo !== 'PJ') ? 'NFCe' : 'NFe';
      var d = novoDoc(modelo);
      var foraUF = modelo === 'NFe' && dest.endereco.uf && out.emitente && out.emitente.uf && dest.endereco.uf !== out.emitente.uf;
      if(modelo === 'NFe'){
        if(loja && !temDoc(loja, 'NFCe') && dest.tipo !== 'PJ') out.avisos.push('Esta empresa não tem NFC-e habilitada: a venda sai como NF-e, que exige CPF e endereço do cliente.');
        if(!dest.doc) d.pendencias.push('NF-e exige CPF ou CNPJ do cliente.');
        if(!dest.nome) d.pendencias.push('NF-e exige o nome do cliente.');
        if(!enderecoCompleto(dest.endereco)) d.pendencias.push('NF-e exige o endereço completo do cliente (rua, número, bairro, cidade, UF e CEP).');
      }
      merc.forEach(function(l){
        var p = l.prod || {}, cfop = dig(p.cfopSaida);
        if(foraUF && cfop.length === 4 && cfop[0] === '5') cfop = '6' + cfop.slice(1);
        var cst = dig((loja && loja.cstVendaPadrao) || p.cstCsosn);
        var item = { descricao: l.nome, codigo: String(p.codigoInterno || l.it.produtoEstoqueId || ''), ncm: dig(p.ncm), cfop: cfop, origem: String(p.origem == null || p.origem === '' ? '' : p.origem),
          cstCsosn: cst, unidade: String(p.unidade || 'UN').toUpperCase(), gtin: dig(p.gtin) || 'SEM GTIN', cest: dig(p.cest), cstIbsCbs: String(p.cstIbsCbs || ''), cClassTrib: String(p.cClassTrib || ''),
          quantidade: l.qtd, valorUnitario: l.vu, valorBruto: l.bruto, desconto: r2(Math.max(0, l.bruto - l.liquido)), acrescimo: r2(Math.max(0, l.liquido - l.bruto)), valor: l.liquido };
        d.itens.push(item);
        var q = '"' + l.nome + '": ';
        if(l.faltouCarregar) d.pendencias.push(q + 'produto não encontrado no catálogo.');
        else if(l.semCatalogo) d.pendencias.push(q + 'item avulso, sem dados fiscais. Use um produto do catálogo.');
        else {
          if(item.ncm.length !== 8) d.pendencias.push(q + 'sem NCM.');
          if(item.cfop.length !== 4) d.pendencias.push(q + 'sem CFOP de saída.');
          if(!item.cstCsosn) d.pendencias.push(q + 'sem CST/CSOSN (no produto ou no padrão da empresa).');
          if(item.origem === '') d.pendencias.push(q + 'sem origem da mercadoria.');
        }
      });
      d.total = r2(d.itens.reduce(function(a, x){ return a + x.valor; }, 0));
      /* pagamentos: só a nota de mercadoria leva; se a via tem serviço junto, entra a parte proporcional */
      var pags = pagamentosDe(via).map(function(p){ return { bruto: num(p.valor), p: p }; });
      var somaPag = r2(pags.reduce(function(a, x){ return a + x.bruto; }, 0));
      if(pags.length){
        if(Math.abs(somaPag - total) > TOL){ if(out.deve) d.pendencias.push('Os pagamentos (' + brl(somaPag) + ') não fecham com o total da via (' + brl(total) + ').'); }
        ratear(pags, r2(d.total * (total > 0 ? Math.min(1, somaPag / total) : 0)));
        pags.forEach(function(x){
          var t = tPagDe(x.p, config);
          d.pagamentos.push({ tPag: t, nome: nomePag(x.p, config), valor: x.liquido, parcelas: x.p.parcelas || 1, pix: x.p.pessoa || '' });
          if(!t) d.pendencias.push('Forma "' + nomePag(x.p, config) + '" sem o meio de pagamento da nota (Cadastro › Pagamento).');
        });
      }
      out.documentos.push(d);
    }
    if(serv.length){
      var s = novoDoc('NFSe');
      if(!dest.doc) out.avisos.push('NFS-e sem CPF/CNPJ: sai com tomador não identificado.');
      serv.forEach(function(l){
        var sf = (l.prod && l.prod.servicoFiscal) || {}, cod = dig(sf.codTribNacional), lc = String(sf.itemLC116 || '').trim();
        var padrao = l.semCatalogo && !l.faltouCarregar;
        var item = { descricao: l.nome, codigo: String((l.prod && l.prod.codigoInterno) || l.it.produtoEstoqueId || ''),
          itemLC116: lc || (padrao ? SERVICO_PADRAO.itemLC116 : ''), codTribNacional: cod || (padrao ? SERVICO_PADRAO.codTribNacional : ''), codTribMunicipal: String(sf.codTribMunicipal || ''),
          nbs: dig(sf.nbs) || (padrao ? SERVICO_PADRAO.nbs : ''), cnae: dig(sf.cnae) || (padrao ? SERVICO_PADRAO.cnae : ''), aliquotaIss: sf.aliquotaIss === '' || sf.aliquotaIss == null ? '' : num(sf.aliquotaIss),
          issRetido: sf.issRetido === 'sim' ? 'sim' : 'nao', exigibilidadeIss: String(sf.exigibilidadeIss || '1'),
          quantidade: l.qtd, valorUnitario: l.vu, valorBruto: l.bruto, desconto: r2(Math.max(0, l.bruto - l.liquido)), acrescimo: r2(Math.max(0, l.liquido - l.bruto)), valor: l.liquido };
        s.itens.push(item);
        var q = '"' + l.nome + '": ';
        if(l.faltouCarregar) s.pendencias.push(q + 'serviço não encontrado no catálogo.');
        else { if(item.codTribNacional.length !== 6) s.pendencias.push(q + 'sem código de tributação nacional.'); if(!item.itemLC116) s.pendencias.push(q + 'sem item da LC 116.'); }
      });
      s.total = r2(s.itens.reduce(function(a, x){ return a + x.valor; }, 0));
      out.documentos.push(s);
    }
    out.documentos.forEach(function(d){ d.pendencias = d.pendencias.filter(function(x, i, a){ return a.indexOf(x) === i; }); d.pendencias.forEach(function(x){ if(out.pendencias.indexOf(x) < 0) out.pendencias.push(x); }); });
    if(!out.documentos.length) pe.forEach(function(x){ if(out.pendencias.indexOf(x) < 0) out.pendencias.push(x); });
    out.pronto = out.documentos.length > 0 && out.pendencias.length === 0;
    return out;
  }

  /* ================= OURO: COMPRA DE CLIENTE (PF) E COMPRA DE DTVM (PJ) =================
   * Parâmetros que valem sozinhos, tirados das respostas da SEF-MG (dá para trocar em config.fiscalOuro, sem mexer no código):
   *  - Consulta de Contribuinte nº 127/2019 (compra de joia/ouro de PESSOA FÍSICA): a loja emite NF-e de ENTRADA
   *    (art. 20, I, Parte 1, Anexo V do RICMS/2002), SEM destaque do ICMS, CFOP 1.101 (2.101 se quem vendeu é de outro estado).
   *    A descrição tem de identificar a PEÇA (tipo, teor, estado) — não pode lançar "gramas de ouro". Se quem vende é
   *    contribuinte do ICMS, é ELE quem emite a nota (com ICMS); a loja não emite entrada.
   *  - Consulta de Contribuinte nº 190/2018 (ouro ATIVO FINANCEIRO comprado de instituição autorizada/DTVM): não incide ICMS
   *    (art. 5º, V, do RICMS/2002; Lei 7.766/1989). Quem emite a nota de negociação é a DTVM (IN SRF 49/2001). A consulta aceita documento
   *    interno para levar o ouro ao estoque; o Felipe decidiu (03/12) EMITIR a NF-e de entrada, citando a nota de negociação e a consulta.
   *    O ICMS incide na saída da joia. */
  var OURO_PADRAO = {
    pf:   { consulta:'Consulta de Contribuinte SEF/MG nº 127/2019', base:'art. 20, I, Parte 1, Anexo V do RICMS/2002', natureza:'Compra para industrialização',
            cfopDentro:'1101', cfopFora:'2101', ncm:'71131900', origem:'0', cstCsosn:'102', unidade:'UN', destacaIcms:false, cstIbsCbs:'000', cClassTrib:'000001' },
    /* 03/12 (Felipe): na compra de DTVM ele EMITE a NF-e de entrada e cita a nota de negociação + a consulta nas observações. */
    dtvm: { consulta:'Consulta de Contribuinte SEF/MG nº 190/2018', base:'art. 5º, V, do RICMS/2002 e art. 1º da Lei Federal nº 7.766/1989', natureza:'Compra para industrialização (ouro ativo financeiro)',
            cfopDentro:'1101', cfopFora:'2101', ncm:'71081310', origem:'0', cstCsosn:'400', unidade:'G', emiteNota:true, destacaIcms:false, cstIbsCbs:'000', cClassTrib:'000001' },
    /* sobra de ouro (de conserto ou de via): é ouro, não é joia — vai em gramas. Mesma consulta da pessoa física. */
    sobra: { consulta:'Consulta de Contribuinte SEF/MG nº 127/2019', base:'art. 20, I, Parte 1, Anexo V do RICMS/2002', natureza:'Compra para industrialização',
            cfopDentro:'1101', cfopFora:'2101', ncm:'71129100', origem:'0', cstCsosn:'102', unidade:'G', destacaIcms:false, cstIbsCbs:'000', cClassTrib:'000001' }
  };
  var ENTRADA_OURO = OURO_PADRAO.pf;   // nome antigo, mantido
  function paramOuro(config, qual){ var c = (config && config.fiscalOuro && config.fiscalOuro[qual]) || {}, d = OURO_PADRAO[qual], o = {}; Object.keys(d).forEach(function(k){ o[k] = (c[k] === undefined || c[k] === null || c[k] === '') ? d[k] : c[k]; }); return o; }
  /* Qual regra vale para quem vendeu o ouro: 'pf' (cliente), 'dtvm' (instituição financeira/DTVM) ou 'contribuinte' (outra empresa: ela emite a nota). */
  function regraCompraOuro(vendedor){
    var v = vendedor || {}, doc = dig(v.cnpj || v.cpf || v.doc);
    if(v.dtvm === true || /dtvm|distribuidora de t[ií]tulos|ativo financeiro/i.test(String(v.nome || '') + ' ' + String(v.tipo || ''))) return 'dtvm';
    if(doc.length === 14) return 'contribuinte';
    return 'pf';
  }
  var TIPO_PECA = { ANEL:'Anel', BRINCO:'Brinco', PINGENTE:'Pingente', CORDAO:'Cordão', PULSEIRA:'Pulseira', ALIANCA:'Aliança' };
  function gramasTxt(g){ return String(Math.round(num(g) * 100) / 100).replace('.', ',') + ' g'; }
  function ouroItensDe(via){ return (Array.isArray(via && via.ouroItens) ? via.ouroItens : []).filter(function(o){ return o && num(o.valor) > 0; }); }
  function pagoEmOuro(via, config){ return r2(pagamentosDe(via).reduce(function(a, p){ var f = formaDe(config, p.formaId); return a + (f && /ouro/i.test(f.nome || '') ? num(p.valor) : 0); }, 0)); }

  /* COMPRA DE CLIENTE (PF), vinculada ao TERMO. ctx = { config, termo: linha de termos_ouro | null, cliente } */
  function montarEntradaOuro(via, ctx){
    ctx = ctx || {}; via = via || {};
    var config = ctx.config || {}, itens = ouroItensDe(via), P = paramOuro(config, 'pf');
    var out = { via: via.codigoVia || via.via || '', tem: itens.length > 0, regra: 'pf', documentos: [], pendencias: [], avisos: [], deve: false, situacao: '', pronto: false, total: 0, emitente: null, remetente: null, termo: null };
    if(!itens.length){ out.situacao = 'Via sem pagamento em ouro.'; return out; }
    var t = ctx.termo || null, dados = (t && t.dados) || {}, dec = dados.declarante || {}, cli = ctx.cliente || {};
    var vt = via.ouroTermo || {}, st = String((t && t.status) || vt.status || ''), dispensado = !!vt.dispensado;
    var loja = lojaDe(config, (t && (t.loja_id || t.lojaId)) || via.lojaId);
    out.emitente = loja ? { id: loja.id, nome: loja.razaoSocial || loja.nome, cnpj: dig(loja.cnpj), inscricaoEstadual: dig(loja.inscricaoEstadual), crt: crt(loja), uf: String(loja.estado || '').toUpperCase(), codigoMunicipioIbge: dig(loja.codigoMunicipioIbge), ambiente: loja.ambienteFiscal || '' } : null;
    var ac = (t && t.aceite) || dados.aceite || null;
    out.termo = { numero: String((t && (t.via_codigo || t.viaCodigo)) || vt.viaCodigo || out.via || ''), status: st, dispensado: dispensado, aceitoEm: ac ? [ac.data, ac.hora].filter(Boolean).join(' ') : '', conferidoPor: ac ? String(ac.conferidoPor || '') : '', hash: String((t && (t.hash_termo || t.hash)) || '') };
    var rem = out.remetente = { nome: String(dec.nome || cli.nome || via.cliente || '').trim(), doc: dig(dec.cpf || cli.cpf || via.cpf), telefone: dig(dec.fone || cli.telefone || via.telefone), email: String(dec.email || cli.email || '').trim(),
      endereco: { logradouro: String(dec.endereco || cli.endereco || '').trim(), numero: String(dec.numero || cli.numero || '').trim(), complemento: String(dec.complemento || cli.complemento || '').trim(), bairro: String(dec.bairro || cli.bairro || '').trim(),
        cidade: String(dec.cidade || cli.cidade || '').trim(), uf: String(dec.uf || cli.estado || '').trim().toUpperCase().slice(0, 2), cep: dig(dec.cep || cli.cep), codigoMunicipioIbge: dig(cli.codigoMunicipioIbge) } };
    var foraUF = !!(rem.endereco.uf && out.emitente && out.emitente.uf && rem.endereco.uf !== out.emitente.uf);
    var cfop = dig(foraUF ? P.cfopFora : P.cfopDentro);

    var ne = via.notaEntrada || {};
    if(!viaAtiva(via)) out.situacao = 'Via cancelada ou rascunho: não emite nota de entrada.';
    else if(String(ne.numero || '').trim()) out.situacao = 'Nota de entrada já informada (nº ' + String(ne.numero).trim() + ').';
    else if(st !== 'confirmado' && !dispensado) out.situacao = 'Aguardando o cliente confirmar o termo do ouro.';
    else { out.deve = true; out.situacao = 'Nota de entrada a emitir.'; }

    var d = { tipo: 'NFeEntrada', nome: 'NF-e de entrada', natureza: P.natureza, consulta: P.consulta, destacaIcms: P.destacaIcms === true, itens: [], total: 0, pagamentos: [], pendencias: [], serie: '', numero: '' };
    if(!loja) d.pendencias.push('Empresa da nota não encontrada no cadastro.');
    else {
      d.serie = String(loja.serieNfe || ''); d.numero = String(loja.proxNumeroNfe || '');
      if(loja.interna || dig(loja.cnpj).length !== 14) d.pendencias.push((loja.nome || 'A empresa') + ' não tem CNPJ no cadastro: não emite nota fiscal.');
      if(!crt(loja)) d.pendencias.push('Empresa sem regime de tributação no cadastro.');
      if(!loja.ambienteFiscal) d.pendencias.push('Empresa sem ambiente de emissão (homologação ou produção).');
      if(dig(loja.codigoMunicipioIbge).length !== 7) d.pendencias.push('Empresa sem código do município (IBGE).');
      if(!temDoc(loja, 'NFe')) d.pendencias.push('NF-e não está em "Documentos fiscais habilitados" desta empresa.');
      if(!d.serie) d.pendencias.push('Falta a série da NF-e no cadastro da empresa.');
      if(!d.numero) d.pendencias.push('Falta o próximo número da NF-e no cadastro da empresa.');
      if(dig(loja.inscricaoEstadual).length < 9) d.pendencias.push('Empresa sem inscrição estadual.');
    }
    if(dispensado) out.avisos.push('Termo dispensado nesta via (' + (vt.dispensado.motivo || ('liberada por ' + (vt.dispensado.por || 'diretoria'))) + ').');
    else if(!t && st !== 'confirmado') d.pendencias.push('Termo do ouro não encontrado para esta via.');
    else if(st !== 'confirmado') d.pendencias.push('Termo do ouro ainda não confirmado pelo cliente.');
    if(!rem.nome) d.pendencias.push('Falta o nome de quem vendeu o ouro.');
    if(rem.doc.length === 14){ d.pendencias.push('Quem vendeu é empresa (CNPJ): pela ' + P.consulta + ', contribuinte do ICMS emite a própria nota. A loja não emite entrada.'); }
    else if(rem.doc.length !== 11) d.pendencias.push('Falta o CPF de quem vendeu o ouro.');
    if(!enderecoCompleto(rem.endereco)) d.pendencias.push('Falta o endereço completo de quem vendeu o ouro (rua, número, bairro, cidade, UF e CEP).');

    var descTermo = Array.isArray(dados.itens) ? dados.itens : [];
    itens.forEach(function(o, i){
      var g = num(o.gramas), valor = r2(o.valor);
      var bruta = String((descTermo[i] && descTermo[i].descricao) || '').trim();
      var mq = bruta.match(/^(\d+)\s+(.+)$/), qtd = mq ? Math.max(1, parseInt(mq[1], 10)) : 1;
      /* a peça identificada (tipo, teor, estado) + o peso; nunca "gramas de ouro" (Consulta 127/2019) */
      var base = mq ? mq[2] : (bruta || ((TIPO_PECA[String(o.tipo || '').toUpperCase()] || 'Joia') + ', ouro ' + (o.teor ? String(o.teor).replace(/\D/g, '') + 'k' : '') + (o.pedra ? ', com pedra' : '') + ', usado'));
      var nome = base.charAt(0).toUpperCase() + base.slice(1) + (g > 0 ? ', ' + gramasTxt(g) : '');
      d.itens.push({ descricao: nome, codigo: String(o.produtoId || o.nome || ''), teor: String(o.teor || ''), gramas: g, quantidade: qtd, unidade: P.unidade,
        valorUnitario: Math.round(valor / qtd * 10000) / 10000, valorBruto: valor, desconto: 0, acrescimo: 0, valor: valor,
        ncm: dig(P.ncm), cfop: cfop, origem: String(P.origem), cstCsosn: dig(P.cstCsosn), gtin: 'SEM GTIN', cstIbsCbs: P.cstIbsCbs, cClassTrib: P.cClassTrib });
      if(g <= 0) d.pendencias.push('"' + nome + '": sem o peso em gramas.');
    });
    d.total = out.total = r2(d.itens.reduce(function(a, x){ return a + x.valor; }, 0));
    var po = pagoEmOuro(via, config);
    if(po > 0 && Math.abs(po - d.total) > TOL) d.pendencias.push('As peças de ouro (' + brl(d.total) + ') não fecham com o pagamento em ouro (' + brl(po) + ').');
    d.infoComplementar = 'Nota fiscal de entrada emitida nos termos do ' + P.base + (P.destacaIcms === true ? '' : ', sem destaque do ICMS') + '. ' + P.consulta + '. Compra de joia usada de pessoa física para industrialização.'
      + ' Termo de declaração de propriedade nº ' + (out.termo.numero || '—') + (out.termo.aceitoEm ? ', aceito em ' + out.termo.aceitoEm : '') + (out.termo.hash ? '. SHA-256 ' + out.termo.hash : '') + '. Via ' + (out.via || '—') + '.';
    out.documentos.push(d);
    out.pendencias = d.pendencias.slice();
    out.pronto = out.pendencias.length === 0;
    return out;
  }

  function pendenciasEmpresaNFe(loja){
    var pe = [];
    if(!loja){ pe.push('Empresa da nota não encontrada no cadastro.'); return pe; }
    if(loja.interna || dig(loja.cnpj).length !== 14) pe.push((loja.nome || 'A empresa') + ' não tem CNPJ no cadastro: não emite nota fiscal.');
    if(!crt(loja)) pe.push('Empresa sem regime de tributação no cadastro.');
    if(!loja.ambienteFiscal) pe.push('Empresa sem ambiente de emissão (homologação ou produção).');
    if(dig(loja.codigoMunicipioIbge).length !== 7) pe.push('Empresa sem código do município (IBGE).');
    if(!temDoc(loja, 'NFe')) pe.push('NF-e não está em "Documentos fiscais habilitados" desta empresa.');
    if(!String(loja.serieNfe || '')) pe.push('Falta a série da NF-e no cadastro da empresa.');
    if(!String(loja.proxNumeroNfe || '')) pe.push('Falta o próximo número da NF-e no cadastro da empresa.');
    if(dig(loja.inscricaoEstadual).length < 9) pe.push('Empresa sem inscrição estadual.');
    return pe;
  }
  /* COMPRA DE OURO LANÇADA À PARTE (fora do pagamento da via): cliente pessoa física, DTVM ou sobra.
   * compra = { tipo:'pf'|'dtvm'|'sobra', lojaId, notaNumero, viaCodigo, servico,
   *            vendedor:{ nome, cpf|cnpj, inscricaoEstadual, endereco, numero, complemento, bairro, cidade, estado|uf, cep },
   *            itens:[{ descricao, tipo, teor, pedra, quantidade, gramas, valor }], notaNegociacao:{ numero, data } }
   * Sempre NF-e de ENTRADA emitida pela loja, sem destaque do ICMS, com a consulta da SEF-MG nas observações. */
  function montarCompraOuro(compra, ctx){
    ctx = ctx || {}; compra = compra || {};
    var config = ctx.config || {}, tipo = compra.tipo === 'dtvm' || compra.tipo === 'sobra' ? compra.tipo : 'pf', P = paramOuro(config, tipo);
    var loja = lojaDe(config, compra.lojaId), v = compra.vendedor || {}, nn = compra.notaNegociacao || {};
    var out = { regra: tipo, tem: true, documentos: [], pendencias: [], avisos: [], deve: false, situacao: '', pronto: false, total: 0, termo: null,
      emitente: loja ? { id: loja.id, nome: loja.razaoSocial || loja.nome, cnpj: dig(loja.cnpj), inscricaoEstadual: dig(loja.inscricaoEstadual), crt: crt(loja), uf: String(loja.estado || '').toUpperCase(), codigoMunicipioIbge: dig(loja.codigoMunicipioIbge), ambiente: loja.ambienteFiscal || '' } : null };
    var doc = dig(v.cnpj || v.cpf || v.doc);
    var rem = out.remetente = { nome: String(v.nome || v.empresa || '').trim(), doc: doc, tipo: doc.length === 14 ? 'PJ' : doc.length === 11 ? 'PF' : '', inscricaoEstadual: dig(v.inscricaoEstadual), telefone: dig(v.telefone), email: String(v.email || '').trim(),
      endereco: { logradouro: String(v.endereco || '').trim(), numero: String(v.numero || '').trim(), complemento: String(v.complemento || '').trim(), bairro: String(v.bairro || '').trim(), cidade: String(v.cidade || '').trim(),
        uf: String(v.estado || v.uf || '').trim().toUpperCase().slice(0, 2), cep: dig(v.cep), codigoMunicipioIbge: dig(v.codigoMunicipioIbge) } };
    var foraUF = !!(rem.endereco.uf && out.emitente && out.emitente.uf && rem.endereco.uf !== out.emitente.uf), cfop = dig(foraUF ? P.cfopFora : P.cfopDentro);
    if(String(compra.notaNumero || '').trim()) out.situacao = 'Nota de entrada já informada (nº ' + String(compra.notaNumero).trim() + ').';
    else { out.deve = true; out.situacao = 'Nota de entrada a emitir.'; }

    var d = { tipo: 'NFeEntrada', nome: 'NF-e de entrada', natureza: P.natureza, consulta: P.consulta, destacaIcms: P.destacaIcms === true, itens: [], total: 0, pagamentos: [], pendencias: pendenciasEmpresaNFe(loja),
      serie: String((loja && loja.serieNfe) || ''), numero: String((loja && loja.proxNumeroNfe) || '') };
    if(!rem.nome) d.pendencias.push('Falta o nome de quem vendeu o ouro.');
    if(tipo === 'dtvm'){
      if(doc.length !== 14) d.pendencias.push('Falta o CNPJ da DTVM (Cadastro › Fornecedores).');
      if(!String(nn.numero || '').trim()) d.pendencias.push('Falta o número da nota de negociação do ouro emitida pela DTVM.');
      if(!String(nn.data || '').trim()) d.pendencias.push('Falta a data da nota de negociação do ouro.');
    } else {
      if(doc.length === 14) d.pendencias.push('Quem vendeu é empresa (CNPJ): pela ' + P.consulta + ', contribuinte do ICMS emite a própria nota. Se for DTVM, marque DTVM.');
      else if(doc.length !== 11) d.pendencias.push('Falta o CPF de quem vendeu o ouro.');
      if(tipo === 'pf') out.avisos.push('Compra lançada à parte: não tem termo de declaração de propriedade vinculado.');
    }
    if(!enderecoCompleto(rem.endereco)) d.pendencias.push('Falta o endereço completo de quem vendeu o ouro (rua, número, bairro, cidade, UF e CEP).');

    var itens = (Array.isArray(compra.itens) ? compra.itens : []).filter(function(o){ return o && (num(o.valor) > 0 || num(o.gramas) > 0); });
    if(!itens.length) d.pendencias.push('Lance pelo menos um item com peso e valor.');
    itens.forEach(function(o, i){
      var g = num(o.gramas), valor = r2(o.valor), teor = String(o.teor || '').replace(/\D/g, ''), nome, qtd, un;
      if(tipo === 'pf'){
        /* a PEÇA identificada (Consulta 127/2019), o peso vai na descrição */
        var base = String(o.descricao || '').trim() || ((TIPO_PECA[String(o.tipo || '').toUpperCase()] || 'Joia') + ', ouro ' + (teor ? teor + 'k' : '') + (o.pedra ? ', com pedra' : '') + ', usado');
        nome = base.charAt(0).toUpperCase() + base.slice(1) + (g > 0 ? ', ' + gramasTxt(g) : ''); qtd = Math.max(1, Math.round(num(o.quantidade)) || 1); un = 'UN';
      } else if(tipo === 'dtvm'){
        nome = (String(o.descricao || '').trim() || ('Ouro ativo financeiro, teor ' + (teor ? teor + 'k' : '24k'))) + (g > 0 ? ', ' + gramasTxt(g) : ''); qtd = g > 0 ? g : 1; un = g > 0 ? 'G' : 'UN';
      } else {
        nome = (String(o.descricao || '').trim() || ('Sobra de ouro ' + (teor ? teor + 'k' : ''))).trim() + (g > 0 ? ', ' + gramasTxt(g) : ''); qtd = g > 0 ? g : 1; un = g > 0 ? 'G' : 'UN';
      }
      d.itens.push({ descricao: nome, codigo: String(o.produtoId || ''), teor: teor, gramas: g, quantidade: qtd, unidade: un, valorUnitario: Math.round(valor / qtd * 10000) / 10000, valorBruto: valor, desconto: 0, acrescimo: 0, valor: valor,
        ncm: dig(P.ncm), cfop: cfop, origem: String(P.origem), cstCsosn: dig(P.cstCsosn), gtin: 'SEM GTIN', cstIbsCbs: P.cstIbsCbs, cClassTrib: P.cClassTrib });
      if(g <= 0) d.pendencias.push('"' + nome + '": sem o peso em gramas.');
      if(valor <= 0) d.pendencias.push('"' + nome + '": sem valor.');
    });
    d.total = out.total = r2(d.itens.reduce(function(a, x){ return a + x.valor; }, 0));
    var ref = (compra.viaCodigo ? ' Via ' + String(compra.viaCodigo).trim() + '.' : '');
    if(tipo === 'dtvm') d.infoComplementar = 'Ouro adquirido como ativo financeiro de instituição autorizada, com não incidência do ICMS (' + P.base + '). ' + P.consulta + '.'
      + ' Nota de negociação nº ' + (String(nn.numero || '').trim() || '—') + (nn.data ? ', de ' + nn.data : '') + ', emitida por ' + (rem.nome || '—') + (doc ? ', CNPJ ' + doc : '') + '.';
    else d.infoComplementar = 'Nota fiscal de entrada emitida nos termos do ' + P.base + ', sem destaque do ICMS. ' + P.consulta + '.'
      + (tipo === 'sobra' ? ' Compra de sobra de ouro de pessoa física para industrialização' + (compra.servico ? ', após a conclusão do serviço' : '') + '.' : ' Compra de joia usada de pessoa física para industrialização.') + ref;
    out.documentos.push(d); out.pendencias = d.pendencias.slice(); out.pronto = out.pendencias.length === 0;
    return out;
  }

  /* resumo curto, para lista: "NFC-e R$ 100,00 + NFS-e R$ 50,00 · 2 pendências" */
  function resumo(m){
    if(!m) return '';
    var docs = (m.documentos || []).map(function(d){ return d.nome + ' ' + brl(d.total); }).join(' + ');
    return (docs || 'sem nota') + (m.pendencias.length ? ' · ' + m.pendencias.length + (m.pendencias.length === 1 ? ' pendência' : ' pendências') : ' · pronta');
  }

  var api = { montar: montar, resumo: resumo, idsProdutos: idsProdutos, totalDaNota: totalDaNota, quitada: quitada, emitente: emitente, tPagDe: tPagDe, destinatario: destinatario, SERVICO_PADRAO: SERVICO_PADRAO,
    montarEntradaOuro: montarEntradaOuro, ENTRADA_OURO: ENTRADA_OURO,
    montarCompraOuro: montarCompraOuro, regraCompraOuro: regraCompraOuro, OURO_PADRAO: OURO_PADRAO, paramOuro: paramOuro, VERSAO: '2026-12-03d' };
  root.FiscalCore = api;
  if(typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
