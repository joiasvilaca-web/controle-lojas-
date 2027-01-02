/* 02/01/2027 — R-433: itens de tela do Lote 6 da auditoria (inventário, segunda entrega, cliente da venda, nota fiscal/reabrir caixa, mesclar duplicados). */
const vm = require('vm');
function pega(html, nome) { const i = html.indexOf('function ' + nome + '('); if (i < 0) throw new Error('não achei ' + nome); let d = 0; for (let j = html.indexOf('{', i); j < html.length; j++) { if (html[j] === '{') d++; else if (html[j] === '}') { d--; if (d === 0) return html.slice(i, j + 1); } } }
module.exports = { casos: [
  { nome: 'Cliente da venda: id primeiro; telefone ou nome repetido não escolhe um cadastro qualquer', bug: 'crédito do cancelamento podia ir para homônimo ou para outro cadastro com o mesmo telefone', rodar: async ({ t, ler }) => {
    const h = ler('vendas.html');
    const ctx = { clientes: [
      { id: 'a', nome: 'MARIA SILVA', telefone: '31 99999-0001' }, { id: 'b', nome: 'MARIA SILVA', telefone: '31 98888-0002' },
      { id: 'c', nome: 'JOSE LIMA', telefone: '31 97777-0003' }, { id: 'd', nome: 'ANA LIMA', telefone: '31 97777-0003' }, { id: 'e', nome: 'CARLA DIAS', telefone: '' } ] };
    vm.createContext(ctx); vm.runInContext(pega(h, 'idClienteDaVenda') + '\n' + pega(h, 'encontrarClienteDaVenda'), ctx);
    const f = ctx.encontrarClienteDaVenda;
    t.ok(f({ clienteId: 'b', cliente: 'MARIA SILVA', telefone: '31999990001' }).id === 'b', 'o id gravado na venda vence telefone e nome');
    t.ok(f({ cashback: { clienteId: 'a' }, cliente: 'OUTRO' }).id === 'a', 'sem clienteId, vale o do cashback');
    t.ok(f({ cliente: 'MARIA SILVA', telefone: '(31) 98888-0002' }).id === 'b', 'telefone + nome acha o certo entre homônimos');
    t.ok(f({ cliente: 'MARIA SILVA', telefone: '' }) === null, 'homônimos sem telefone: não escolhe');
    t.ok(f({ cliente: 'PEDRO', telefone: '31977770003' }) === null, 'telefone em dois cadastros e nome diferente: não escolhe');
    t.ok(f({ cliente: 'JOSE LIMA', telefone: '31977770003' }).id === 'c', 'telefone repetido com o nome certo');
    t.ok(f({ cliente: 'CARLA DIAS', telefone: '' }).id === 'e', 'nome único continua achando');
    t.ok(/clienteId: \(window\.__cliSelReserva && window\.__cliSelReserva\.id/.test(h), 'a venda nova guarda o id do cadastro escolhido');
    t.ok(/iguais\.length===1 \? iguais\[0\] : null/.test(h), 'busca no servidor por nome só vale com um único cadastro');
  } },
  { nome: 'Mesclar duplicados: cashback vem junto, não apaga se a gravação falhou, homônimo vai para conferir', bug: 'cashback do cadastro repetido sumia; repetidos eram apagados mesmo com erro ao gravar', rodar: async ({ t, ler }) => {
    const h = ler('index.html');
    const ctx = {}; vm.createContext(ctx);
    vm.runInContext(['onlyDigitsCli', 'tokensNomeCli', 'mesclarGrupo'].map(n => pega(h, n)).join('\n'), ctx);
    const r = ctx.mesclarGrupo([
      { id: '1', nome: 'ANA SOUZA', cpf: '12345678901', criadoEm: 2, cashback: { lotes: [{ id: 'x', saldo: 10 }] } },
      { id: '2', nome: 'ANA SOUZA', criadoEm: 1, credito: 5, cashback: { lotes: [{ id: 'y', saldo: 7 }, { id: 'x', saldo: 10 }] } } ]);
    t.ok(r.manter.id === '1' && r.excluir.join() === '2', 'fica o que tem CPF');
    t.ok(r.manter.cashback.lotes.map(l => l.id).join() === 'x,y', 'lotes de cashback juntados sem repetir');
    t.ok(r.manter.credito === 5, 'crédito continua somando');
    const i = h.indexOf('// 2) só então remove os repetidos'), j = h.indexOf("op:'deleteMany'", i);
    t.ok(i > 0 && j > i && /if\(erros\)\{[^\n]*return; \}/.test(h.slice(i, j)), 'erro ao gravar interrompe antes de apagar');
    t.ok(/xa\.length>=3 && xa\.join\(' '\)===xb\.join\(' '\)/.test(h) && h.includes("motivo:'um sem CPF e sem telefone igual para confirmar'"), 'um com CPF e outro sem, sem telefone igual: só junta com nome completo idêntico');
  } },
  { nome: 'Caixa: nota fiscal grava sobre a via do servidor; reabrir caixa pede a gerência para a vendedora', bug: 'nota registrada com a tela aberta há horas apagava o que foi lançado depois; vendedora recebia erro ao reabrir', rodar: async ({ t, ler }) => {
    const h = ler('caixa.html');
    t.ok(/async function viaDoServidor\(x, r\)\{[\s\S]{0,400}op:'selectOne'/.test(h), 'relê a via');
    t.ok((h.match(/const fresca = await viaDoServidor\(x, r\); if\(!fresca\) return;/g) || []).length === 2, 'nota fiscal e nota de entrada usam a via relida');
    t.ok(!/const copia = \{ \.\.\.r, (emissaoNota|notaEntrada)/.test(h), 'não grava mais a cópia da tela');
    t.ok(/const podeReabrir = !!currentUser && \(currentUser\.nivel==='diretoria' \|\| currentUser\.nivel==='gerente'\)/.test(h) && /if\(podeReabrir\)\{ if\(!confirm\('Reabrir o caixa de '/.test(h), 'reabrir direto só para gerente/diretoria');
    t.ok(!/if\(gestao\)\{ if\(!confirm\('Reabrir/.test(h), 'vendedora passa pela senha da gerência');
  } },
  { nome: 'Inventário ajusta pela diferença da contagem; segunda entrega da via pede código de novo', bug: 'venda depois da contagem era desfeita ou escondia a falta; pedido reaberto saía sem código', rodar: async ({ t, ler }) => {
    const inv = ler('inventario-api.ts');
    t.ok(/let delta = r2\(a\.contado - a\.sistema\);/.test(inv) && !/r2\(a\.contado - atual\)/.test(inv), 'delta = contado − sistema do relatório');
    t.ok(/if \(delta < 0 && atual \+ delta < 0\) delta = r2\(-atual\);/.test(inv), 'não deixa saldo negativo');
    t.ok(/sistema: num\(l\.esperado\)/.test(inv) && /sistema: num\(e\.esperado\)/.test(inv), 'sistema vem do relatório concluído');
    const ts = ler('retirada-terceiro.ts'), js = ler('retirada-terceiro.js'), po = ler('painel-ordens.html');
    const k = ts.indexOf('if (acao === "novaEntrega")'), eq = ts.indexOf('const user = await staff(');
    t.ok(k > eq && eq > 0, 'novaEntrega fica depois da conferência de sessão da equipe');
    t.ok(/aplic !== new Date\(reg\.usado_em\)\.getTime\(\)\) return json\(\{ ok: true, nada: true \}\)/.test(ts), 'só reabre quando a entrega anterior já está gravada no pedido');
    t.ok(/acao:'novaEntrega', aplicadaEm:o\.entregaAnteriorEm/.test(js), 'a janela pede a nova entrega antes de desenhar');
    t.ok(/function entregaAnteriorDe\(ord\)\{ return \(ord && ord\.status!=='entregue' && ord\.retirada && ord\.retirada\.em\)/.test(po) && (po.match(/entregaAnteriorDe\(/g) || []).length >= 3, 'os dois pontos de entrega do pedido informam a entrega anterior');
  } },
] };
