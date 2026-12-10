/* R-210 (09/12, Felipe): via finalizada pelo inventário (marca baixaInventario) só a diretoria edita status/pagamento/valor; os demais veem o aviso "fale com o diretor". Diretoria salva e o desconto da baixa é desfeito. */
const path = require('path');
module.exports = { casos: [
  { nome: 'R-210: quem não é diretoria é barrado ao mudar status, pagamento ou valor de via baixada no inventário', bug: 'via baixada no inventário podia ser mexida por qualquer um e desfazer o acerto', rodar: async ({ t }) => {
    const B = require(path.join(__dirname, '..', '..', 'baixa-inventario.js'));
    const via = () => ({ status: 'entregue', pagamentos: [], valorTotal: 180, descTotalR: '180', descTotalTipo: 'desconto', descTotalModo: 'valor', descTotalPerc: '', historico: [], baixaInventario: { assinatura: { status: 'entregue', nPag: 0, somaPag: 0, valorTotal: 180, descTotalR: '180' }, descAntes: { descTotalTipo: 'nenhum', descTotalModo: 'percentual', descTotalPerc: '', descTotalR: '' } } });
    t.ok(B.checar(via(), { nivel: 'vendedora' }).ok, 'sem mudança: salva (ex.: registro de mensagem enviada)');
    let v = via(); v.status = 'pronto';
    const r1 = B.checar(v, { nivel: 'vendedora' }); t.ok(!r1.ok && /diretor/.test(r1.msg) && /inventário/.test(r1.msg), 'mudar status: barrado com o aviso');
    v = via(); v.pagamentos = [{ valor: 180 }];
    t.ok(!B.checar(v, { nivel: 'gerente' }).ok, 'incluir pagamento: gerente também é barrada');
    v = via(); v.descTotalR = '';
    t.ok(!B.checar(v, { nivel: 'vendedora' }).ok, 'mexer no desconto/valor: barrado');
    t.ok(B.checar({ status: 'pronto', pagamentos: [], valorTotal: 10 }, { nivel: 'vendedora' }).ok, 'via sem a marca: sem trava');
  } },
  { nome: 'R-210: diretoria edita e o desconto da baixa é desfeito; a tela só barra o salvamento', bug: 'valores não voltavam ao editar', rodar: async ({ t, ler }) => {
    const B = require(path.join(__dirname, '..', '..', 'baixa-inventario.js'));
    const v = { status: 'pronto', pagamentos: [], valorTotal: 180, descTotalR: '180', descTotalTipo: 'desconto', descTotalModo: 'valor', descTotalPerc: '', historico: [], baixaInventario: { assinatura: { status: 'entregue', nPag: 0, somaPag: 0, valorTotal: 180, descTotalR: '180' }, descAntes: { descTotalTipo: 'nenhum', descTotalModo: 'percentual', descTotalPerc: '', descTotalR: '' } } };
    const r = B.checar(v, { nivel: 'diretoria', nome: 'FELIPE' });
    t.ok(r.ok && r.restaurou, 'diretoria salva');
    t.ok(v.descTotalR === '' && v.descTotalTipo === 'nenhum' && !v.baixaInventario, 'desconto desfeito e marca removida');
    t.ok(/desconto da baixa foi desfeito/.test(v.historico[v.historico.length - 1].acao), 'fica no histórico');
    const h = ler('vendas.html');
    t.ok(/baixa-inventario\.js/.test(h) && /BaixaInventario\.checar\(body\.params\.row\.payload, currentUser\)/.test(h) && /table === 'ordens_servico'/.test(h), 'vendas.html consulta a trava antes de salvar o pedido');
  } },
] };
