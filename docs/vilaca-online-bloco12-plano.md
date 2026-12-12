# Vilaça On Line — bloco 12 (12/12, Felipe): pós-compra, notas e conferência dos Correios

Plano feito no Fable; codar no Sonnet. Regras novas: R-277 a R-281 (testes 203 a 207). Publicar direto na main (Felipe pediu as mudanças).
Origem: compra de teste real, pedido #219 (pago no Pix, venda EC96V).

## Decisões do Felipe
- Pix ou cartão confirmado → a tela vai sozinha para **Minha conta** (/conta), com botão **Acompanhar minha compra**.
- Telefone do cadastro com máscara pronta.
- **Fila única** (Loja On Line + Promoção) para o relatório de notas e para a conferência dos Correios.
- **Etiqueta com DANFE embutido**: programar agora. Com isso o relatório de notas só serve para os pedidos que já têm etiqueta sem DANFE.
- OK da conferência **não dispara nada** à cliente. O "postado" vale quando o **próprio rastreio dos Correios** mostrar o objeto: aí aparece no app e dispara o aviso (**só e-mail**).

## R-277 — depois do pagamento, vai para Minha conta
- `loja-sacola.js` `acompanhar()`: quando todos os pedidos do grupo ficarem `pago` (Pix pelo polling, cartão na resposta), mostrar "Pagamento confirmado!" por ~2 s e `location.href = '/conta?pedido=<numero>'`. Enquanto isso, botão **Acompanhar minha compra** (mesmo destino). Não redirecionar se houver pedido do grupo ainda pendente.
- `conta.html`: abrir já no pedido de `?pedido=` (rolar e destacar). CONFERIR: se a compradora não tiver sessão da conta, o /conta pede o código — nesse caso manter a tela "Seu pedido" (por token) e só oferecer o botão; não deixar a cliente presa numa tela de login logo depois de pagar.
- Não mexe em reserva, fila nem pagamento.

## R-278 — máscara do telefone
- `loja-sacola.js` (`cTel`) e `conta.html` (campo de contato quando for celular): máscara `(00) 00000-0000` ao digitar, aceitando fixo `(00) 0000-0000`; placeholder igual; `maxlength` 15; valor pré-preenchido já mascarado. O servidor continua recebendo e limpando só dígitos (não muda `online-checkout`/`online-conta`).
- No /conta o mesmo campo aceita e-mail: só mascarar quando o texto começar por dígito ou "(".

## R-279 — relatório "Imprimir notas" (fila única)
- Já existe na Promoção: `promo-api.ts` `admNotasFila` / `admNotasImpressas` (R-263) e, no On Line, `ped_nota` / `ped_nota_url` (bucket privado `promo-notas`).
- Novo op de gestão em `online-api.ts`: `postagem_notas` → pedidos `origem in (online, promo)`, com etiqueta gerada (`envio.codigoRastreio`), ainda não postados (`status = separado`), com `pagamento.notaPdf`; devolve nº, cliente, nota, rastreio, mime, URL assinada (30 min), `impressaEm`, e a contagem dos que têm etiqueta mas **sem nota anexada** (aviso na tela).
- Painel On Line (`reforma-admin.html`): botão **Imprimir notas (N)** → junta tudo num arquivo só e abre para imprimir (PDFs unidos com pdf-lib do jsdelivr; foto vira página). Ordem = nº do pedido. Depois de imprimir, pergunta "Saiu tudo certo?" e marca `impressaEm` (filtro "só as não impressas" ligado por padrão).
- Pedido cuja etiqueta já saiu com DANFE (R-280) não entra na fila.

## R-280 — etiqueta com DANFE embutido
- PRIMEIRO conferir como a etiqueta é impressa hoje (não achei chamada de rótulo dos Correios em `online-api.ts`/`promo-api.ts`; `ped_etiqueta` só cria a pré-postagem). Não inventar layout antes disso.
- Alvo: uma folha 100×150 por pedido com a etiqueta dos Correios e, junto, o **DANFE simplificado (etiqueta)**: chave de acesso em código de barras (Code128) e por extenso, nº/série, emitente (razão + CNPJ da loja do pedido), destinatário, valor total, protocolo quando houver.
- Dados: `pagamento.chaveNFe` + `numeroNota` (já gravados por `ped_nota_chave`); o resto sai do pedido e do cadastro da loja. Sem chave → etiqueta sai sem DANFE e o pedido vai para o relatório de notas (R-279).
- Gravar `envio.danfeNaEtiqueta = true` quando sair junto. Vale para On Line e Promoção.
- Se o rótulo oficial dos Correios não permitir bloco extra, imprimir o DANFE simplificado como segunda etiqueta 100×150 logo em seguida, no mesmo arquivo.

## R-281 — conferência de entrega nos Correios
- Tela **Conferência dos Correios** no painel On Line (fila única On Line + Promoção).
- Lê o código da etiqueta pela câmera (`BarcodeDetector`: data_matrix, code_128, qr_code) e também por digitação/leitor USB. Do texto lido, extrair o rastreio (`[A-Z]{2}\d{9}BR`).
- Mostra: **nome da cliente, cada item e quantidade**, nº do pedido, nota. Botão **OK, entregue aos Correios**. Rastreio que não é nosso, repetido ou de pedido cancelado → aviso vermelho, sem marcar.
- OK grava só `envio.entregueCorreios = { em, por }` + histórico. **Não muda o status e não avisa a cliente.** Lista do dia com contador (conferidos / faltando) para bater com o comprovante do balcão.
- "Postado" (`status = enviado`) passa a vir do **rastreio dos Correios** (`atualizarRastreioPed` / `atualizarRastreio`): no primeiro evento, aparece no app e no /conta e sai o aviso por **e-mail** com o link de rastreio (uma vez só; pedido sem e-mail não manda nada).
- Precisa do rastreio automático ligado (pg_cron `online-rastrear` a cada 30 min — SQL para o Felipe colar).

## Regras antigas que mudam (avisar o Felipe antes de publicar)
- **R-272**: `ped_postado` (marcar postado à mão) deixa de ser o caminho normal; fica só como correção da diretoria.
- **R-262**: a conferência de postagem da Promoção passa a ser a mesma tela/fila; conferir se hoje ela muda status ou dispara mensagem e alinhar com a decisão acima.
- **REGRA FIXA DO DISPARO** (AGENTS.md, teste 14): o e-mail de postado é disparo automático novo — registrar na lista de automáticos permitidos, com a data e "Felipe 12/12".

## Ordem de execução
1. R-277 + R-278 (só front da loja; rápido). 2. R-279. 3. R-281. 4. R-280 (depende da conferência do rótulo).
Cada regra com teste próprio; rodar a suíte inteira antes de publicar; stubs das funções alteradas no real no SHA novo.

## Pendências do teste #219
- Etiqueta/rastreio ainda não gerados (é passo do painel: nota → etiqueta). Usar este pedido para validar R-279 a R-281.
- Conferir o preço do "Anel Filigrana Oval" (gravado 6510,00) e o estorno do Pix — decisão e clique do Felipe.
