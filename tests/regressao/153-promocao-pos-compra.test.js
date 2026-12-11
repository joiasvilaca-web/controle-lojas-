/* R-215 (10/12, Felipe): pós-compra da Promoção — aviso, cadastro, conferência do financeiro com nº da nota, cancelar com estorno, rastreio automático. */
module.exports = { casos: [
  { nome: 'R-215: compra paga avisa o cliente (WhatsApp oficial + e-mail), sincroniza o cadastro por CPF e leva a nota', bug: 'cliente não era avisado nem entrava no cadastro', rodar: async ({ t, ler }) => {
    const f = ler('promo-api.ts');
    t.ok(/notificarCompra\(\{ \.\.\.p, envio \}, codigoVia(, vendaId)?\)/.test(f) && /registro_tabela: (vendaId \? "venda" : )?"promo"/.test(f) && /enviarEmail\(cli\.email/.test(f), 'confirmarPago avisa por WhatsApp e e-mail');
    t.ok(/sincronizarCliente\(cli, env, p\.loja_id\)/.test(f) && /payload->>cpf\.eq/.test(f) && /!so\(r\.payload && r\.payload\.cpf\)/.test(f), 'cadastro: CPF é o principal; parecido só se sem CPF');
    t.ok(/estoqueConsumido: \{ \[it\.produtoId\]: qtd \}/.test(f) && /clienteId: clienteId/.test(f), 'venda do PDV leva estoqueConsumido e clienteId');
  } },
  { nome: 'R-215: financeiro confere com nº da nota, depois embala; cancelar estorna no gateway', bug: 'não havia conferência do financeiro nem cancelamento com estorno', rodar: async ({ t, ler }) => {
    const f = ler('promo-api.ts'), a = ler('reforma-admin.html'), p = ler('promo.html');
    t.ok(/op === "admConferir"/.test(f) && /numeroNota: nota/.test(f) && /status: "conferido"/.test(f), 'admConferir grava a nota na venda e muda para conferido');
    t.ok(/\["conferido", "separado"\]\.includes\(p\.status\)/.test(f), 'etiqueta só depois da conferência');
    t.ok(/op === "admCancelar"/.test(f) && /estornarGateway/.test(f) && /transactions\/cancel/.test(f) && /charges\/" \+ ch\.id \+ "\/refund/.test(f) && /status: "cancelada"/.test(f) && /op !== "admCancelar" &&/.test(f), 'cancelar: estorno Yapay/Vindi, venda cancelada, liberado a qualquer usuário logado');
    t.ok(/data-pmconf/.test(a) && /pmApi\('admCancelar'/.test(a) && /estornadoManual/.test(a), 'tela: Conferir (nº da nota) e Cancelar venda');
    t.ok(/Nota fiscal/.test(p) && /_pt/.test(p), 'cliente vê a nota e a página se atualiza sozinha');
  } },
  { nome: 'R-215: frete não é item separado no PDV — entra no valor da peça', bug: 'venda do PDV saía com item FRETE CORREIOS avulso (a loja não tem produto frete)', rodar: async ({ t, ler }) => {
    const f = ler('promo-api.ts');
    t.ok(/valorUnitario: r2\(num\(it\.preco\) \+ \(i === 0 \? num\(p\.frete\) : 0\)\)/.test(f), 'valor da peça = preço + frete');
    t.ok(!/FRETE CORREIOS "/.test(f), 'sem item de frete avulso');
  } },
  { nome: 'R-215: rastreio automático a cada 30 min', bug: 'cliente só via o rastreio se alguém clicasse em Atualizar', rodar: async ({ t, ler }) => {
    const f = ler('promo-api.ts');
    t.ok(/op === "cronRastrear"/.test(f) && /promo_cron_token/.test(f) && /atualizarRastreio\(p\)/.test(f), 'cronRastrear protegido por token');
  } },
] };
