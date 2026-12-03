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
    t.ok(it.descricao === '1 Brinco, ouro 18k (750), usado' && it.quantidade === 3.3 && it.unidade === 'G' && it.valorUnitario === 500 && it.ncm === '71131900' && it.cfop === '1101' && it.cstCsosn === '102', 'peça em gramas, NCM de joia de ouro e CFOP de entrada');
    t.ok(m.remetente.nome === 'FULANA DE TAL' && m.remetente.doc === '12345678909' && m.remetente.endereco.cep === '36010302', 'quem vendeu = declarante do termo');
    t.ok(/Termo de declaração de propriedade nº JV240V, aceito em 30\/11\/2026 17:40:31\. SHA-256 5672d57c\. Via JV240V\./.test(d.infoComplementar) && m.termo.numero === 'JV240V' && m.termo.status === 'confirmado', 'termo citado na nota');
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
  { nome: 'Servidor fiscal: desligado por padrão, mesmo miolo do site, não grava na via; regra do número digitado intacta', bug: 'emissão ligar sozinha ou mudar a regra do número da nota', rodar: async ({ t, ler }) => {
    const f = ler('fiscal-api.ts'), core = ler('fiscal-core.js'), c = ler('caixa.html');
    const v = core.match(/VERSAO: '([^']+)'/)[1];
    t.ok(/import \* as CoreMod from "https:\/\/raw\.githubusercontent\.com\/joiasvilaca-web\/controle-lojas-\/[0-9a-f]{40}\/fiscal-core\.js";/.test(f) && f.includes('const VERSAO_ESPERADA = "' + v + '";'), 'a função usa o fiscal-core.js do repositório num commit fixo, e espera a versão atual (' + v + ') — mudou o miolo, republique a função');
    t.ok(/return \{ ativo: v\.ativo === true, emissor: String\(v\.emissor \|\| "nenhum"\) \}/.test(f) && /if \(!est\.ativo\) return json\(\{ ok: false, desligada: true, error: MSG_DESLIGADA \}\)/.test(f), 'só emite com ativo === true');
    t.ok(/nenhum: \{/.test(f) && /Nenhum emissor de nota está ligado ao app/.test(f), 'emissor padrão: nenhum');
    t.ok(!/from\("(vendas_pdv|ordens_servico)"\)\s*\.(update|upsert|insert|delete)/.test(f) && !/from\(tabela\)\s*\.(update|upsert|insert|delete)/.test(f) && !/from\("(clientes_cadastro|produtos_estoque|termos_ouro|gestao_config)"\)\s*\.(update|upsert|insert|delete)/.test(f), 'a função só lê vias, clientes, produtos, termo e config');
    t.ok(/if \(!podeVer\(user, via\)\) return json\(\{ error: "sem acesso a esta loja" \}, 403\)/.test(f) && /doc: p\.doc \? "informado" : ""/.test(f), 'respeita a loja do usuário e não devolve CPF nem endereço');
    t.ok(/op:'previa', tabela: x\.tabela, id: r\.id/.test(c) && /ent = FiscalCore\.montarEntradaOuro\(r, \{ config, cliente \}\)/.test(c) && /Ouro recebido nesta via/.test(c), 'Caixa: prévia pelo servidor, com reserva local, e bloco do ouro');
    t.ok(/data-nota="\$\{i\}"/.test(c) && /const faltaNum = todos\.filter\(x=> x\.reg\.emissaoNota==='sim' && !semPagto\(x\.reg\) && !String\(x\.reg\.numeroNota\|\|''\)\.trim\(\)\);/.test(c.replace(/\/\*[\s\S]*?\*\//g,'')) && /function abrirNotaEntrada\(x, aoSalvar\)/.test(c), 'número da nota (saída e entrada) continua digitado e cobrado no fechamento');
    ['vendas.html','painel-ordens.html','index.html'].forEach(a=> t.ok(!/fiscal-api|FiscalCore/.test(ler(a)), a + ' não chama o fiscal (nada muda na venda e no pedido)'));
  } },
] };
