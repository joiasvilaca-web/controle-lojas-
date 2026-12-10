/* R-220 (10/12, Felipe): aviso de pagamento da Promoção pelo Vilacinha + Agenda com cliente e retorno. */
module.exports = { casos: [
{ nome: 'R-220: Vilacinha avisa pagamento da Promoção (diretoria/gerência)', bug: 'aviso só por WhatsApp de número que ninguém definiu', rodar: async ({ t, ler }) => {
  const c = ler('copiloto.js'), a = ler('agenda-tarefas.ts');
  t.ok(/async function recadosPromo\(/.test(c) && /sis:promo:/.test(c) && /function avisarPromoPago\(|async function avisarPromoPago\(/.test(c), 'recado + balão do sistema');
  t.ok(/op === "avisoPromo"/.test(a) && /ehDiretoria \|\| ehGerente/.test(a) && /eq\("status", "pago"\)/.test(a), 'servidor só devolve a diretoria/gerência e só pedidos pagos');
} },
{ nome: 'R-220: Agenda com cliente, produto e mensagem de retorno', bug: 'não havia como avisar o cliente de algo que ele pediu', rodar: async ({ t, ler }) => {
  const h = ler('agenda.html'), a = ler('agenda-tarefas.ts');
  t.ok(/id="agfCliBusca"/.test(h) && /CadastroRapidoCliente\.montar\(document\.getElementById\('agfCliNovo'\)/.test(h) && /id="agfProdBusca"/.test(h) && /id="agfRetMsg"/.test(h), 'buscar/cadastrar cliente, produto, mensagem');
  t.ok(/enviar-via/.test(h) && /op:'retornoEnviado'/.test(h) && /id="agfRetEnviar"|agfRetEnviar/.test(h), 'envia por clique e grava o envio');
  t.ok(/cadastro-rapido-cliente\.js/.test(h), 'carrega o cadastro rápido');
  t.ok(/"cliente" in t \|\| "produto" in t \|\| "retorno" in t/.test(a) && /clienteOk/.test(a) && /op === "retornoEnviado"/.test(a), 'servidor guarda e não apaga por outras telas');
} },
{ nome: 'R-220: tarefa nova aceita foto/anexo na criação', bug: 'só dava para anexar depois de salvar', rodar: async ({ t, ler }) => {
  const h = ler('agenda.html');
  t.ok(/id="agNvFoto"/.test(h) && /id="agNvInArq"/.test(h) && /nvPend/.test(h), 'botões de foto/arquivo na tarefa nova');
  t.ok(/op:'comentar', id:salvo\.id/.test(h), 'anexos vão como comentário ao salvar');
} },
] };
