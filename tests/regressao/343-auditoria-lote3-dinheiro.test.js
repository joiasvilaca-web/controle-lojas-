/* 01/01/2027 (Felipe, REGRAS.md R-426): Lote 3 da auditoria — dinheiro e relatórios. */
const vm = require('vm');
module.exports = { casos: [
  { nome: 'Caixa: devolução de item em dinheiro sai da gaveta; em crédito não mexe no dinheiro; pedido desconta da venda', bug: 'devolução em dinheiro sumia do fechamento, a de crédito derrubava o saldo e a do pedido não descontava da comissão', rodar: async ({ t, ler }) => {
    const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(ler('caixa-calc.js'), ctx);
    const C = ctx.window.CaixaCalc || ctx.CaixaCalc; t.ok(!!C, 'CaixaCalc carregou');
    const formas = [{ id: 'f_din', nome: 'Dinheiro' }];
    const venda = (trocas) => ({ id: 'v1', lojaId: 'l1', codigoVia: 'T1V', data: '2027-01-01', status: 'ativa', pagamentos: [{ formaId: 'f_din', valor: 300, data: '2027-01-01' }], trocas });
    const dev = (forma, dif, tipoMov) => ({ id: 't1', tipoMov: tipoMov || 'devolucao', diferenca: dif, formaDiferenca: forma, data: '2027-01-02', itemAntigoDescricao: '1x ANEL' });
    let m = C.movimentos({ vendas: [venda([dev('f_din', -100)])], ordens: [], gastos: [], formas, lojas: [] }, '2027-01-02', '2027-01-02', 'l1');
    t.ok(m.saidas.length === 1 && m.saidas[0].valor === 100 && m.saidas[0].tipo === 'Devolução de item' && m.saidas[0].forma === 'DINHEIRO', 'devolução em dinheiro aparece nas saídas do dia');
    m = C.movimentos({ vendas: [venda([dev('__credito', -100)])], ordens: [], gastos: [], formas, lojas: [] }, '2027-01-02', '2027-01-02', 'l1');
    t.ok(m.saidas.length === 0 && m.entradas.length === 0, 'devolução que virou crédito não mexe na gaveta');
    m = C.movimentos({ vendas: [venda([dev('f_din', 50, 'troca')])], ordens: [], gastos: [], formas, lojas: [] }, '2027-01-02', '2027-01-02', 'l1');
    t.ok(m.entradas.length === 1 && m.entradas[0].valor === 50 && m.entradas[0].tipo === 'Troca (diferença)', 'diferença de troca paga em dinheiro entra');
    const os = { id: 'o1', lojaId: 'l1', codigoVia: 'T1P', status: 'entregue', criadoEm: '2027-01-01', pagamentos: [{ formaId: 'f_din', valor: 300, data: '2027-01-01' }], trocas: [dev('__credito', -120)] };
    const mv = C.movimentosVenda({ vendas: [], ordens: [os], gastos: [], formas, lojas: [] }, '2027-01-01', '2027-01-31', 'l1');
    t.ok(Math.abs(mv.totEntradas - 300) < 0.01 && Math.abs(mv.totSaidas - 120) < 0.01, 'devolução de item do pedido desconta da venda (Dashboard)');
    const l = ler('lancamentos-api.ts');
    t.ok(/else if \(!cancelada\) \{\s*for \(const t of \(o\.trocas \|\| \[\]\)\)/.test(l) && /somar\(o, "devolucao", dt, Math\.abs\(dif\), "os"\)/.test(l), 'Lançamentos/comissão: pedido desconta a devolução de item');
    t.ok(/\['__credito','__fiado','__cashback','__sem_custo'\]\.includes\(t\.formaDiferenca\) \? 0/.test(ler('caixa.html')), 'saldo do período ignora diferença em crédito/fiado');
  } },
  { nome: 'Venda: envio atrasado lança os efeitos; edição e troca com um clique só; ouro que fica na loja; desconto na devolução', bug: 'venda enviada depois ficava sem estoque/crédito; clique duplo; sobra do ouro sumia; devolução pelo preço cheio', rodar: async ({ t, ler }) => {
    const v = ler('vendas.html'), ss = ler('salvar-seguro.js'), po = ler('painel-ordens.html');
    t.ok(/EfeitosPend\.guardar\(venda\.id, _ctxEf\);[^\n]*\n\s*const ok = await vendaSalvar\(venda\);/.test(v), 'os efeitos são guardados antes de enviar');
    t.ok(/if\(EfeitosPend\.tirar\(venda\.id\)\) await efeitosDaVendaNova\(venda, _ctxEf, clienteCadastro\);/.test(v), 'no envio normal rodam uma vez só');
    t.ok(/if\(EfeitosPend\.naFila\(id\)\) continue;/.test(v) && /window\.SalvarSeguroEnviado = \(\)=>\{ processarEfeitosPendentes\(\); \};/.test(v) && /typeof window\.SalvarSeguroEnviado === 'function'/.test(ss), 'ao subir pela faixa, a tela lança o que ficou pendente');
    const i = v.indexOf('async function efeitosDaVendaNova('), f = v.slice(i, v.indexOf('let __efeitosRodando', i));
    t.ok(/cashbackProcessar\(venda/.test(f) && /salvarUmCliente\(clienteCadastro\)/.test(f) && /aplicarConsumosEstoque\(reservas, lojaEstoque, venda\.id\)/.test(f) && /registrarOuroDaVia\(venda\)/.test(f), 'efeitos: cashback, crédito/fiado, estoque e ouro');
    t.ok(/getElementById\('ed_salvar'\)\.addEventListener\('click', travarCliqueDuplo\(/.test(v) && !/delete __b\.dataset\.salvando; \}, 2500\)/.test(v), 'edição travada até terminar (sem o prazo de 2,5 s)');
    t.ok(/_tp - _tv > _sobraAnt \+ 0\.009/.test(v), 'edição não aceita pagamento maior que o total');
    t.ok(/getElementById\('tr_confirmar'\)\.addEventListener\('click', travarCliqueDuplo\(/.test(v), 'troca com um clique só');
    t.ok(v.indexOf("_autFiadoTroca = await pedirAutorizacaoFiado(") > 0 && v.indexOf("_autFiadoTroca = await pedirAutorizacaoFiado(") < v.indexOf('// Devolve estoque do item antigo (mesma loja)'), 'fiado na troca pede autorização antes de mexer no estoque');
    for (const [nome, src] of [['venda', v], ['pedido', po]]) {
      t.ok(/creditoGerado > 0 && !\(opts && opts\.ouroFica\)/.test(src) && /if\(!_ouroFica && !\(dest && dest\.plano && dest\.plano\.manterOuro\)\) await estornarOuroDaVia\(/.test(src), nome + ': ouro que fica na loja mantém a sobra do cliente e não sai do estoque');
    }
    t.ok(/qtdDev\(\)\*Number\(it\.valorUnitario\|\|0\)\*fatorDescVenda\*100/.test(v), 'devolução de item leva o desconto da venda');
  } },
  { nome: 'Gastos: dia local, data do pagamento preservada, erro não vira sucesso', bug: 'depois das 21h caía no dia seguinte; editar conta paga mudava o pagamento; dizia que salvou com erro', rodar: async ({ t, ler }) => {
    const g = ler('gastos.html');
    t.ok(!/const hoje = \(\)=>new Date\(\)\.toISOString\(\)\.slice\(0,10\);/.test(g) && /const hoje = \(\)=>\{ const d=new Date\(\); return d\.getFullYear\(\)/.test(g), 'hoje() no fuso do aparelho');
    t.ok(/base\.dataPagamento=\(isEdit && g && g\.pago && g\.dataPagamento\) \? g\.dataPagamento : hoje\(\)/.test(g), 'editar conta paga mantém o dia do pagamento');
    t.ok(/if\(_rE && _rE\.error\)/.test(g) && /if\(_rN && _rN\.error\)/.test(g) && /if\(_rS && _rS\.error\)\{ Object\.assign\(g,_antes\); \}/.test(g), 'com erro não mostra sucesso nem muda a tela');
  } },
] };
