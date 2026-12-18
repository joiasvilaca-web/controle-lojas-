# PLANO — Orçamento On Line com sugestões, conversa e pagamento (17/12/2026)

Pedido do Felipe: no orçamento on-line a loja manda **vários modelos** (cada um com várias fotos e valor),
a cliente **conversa** no próprio card, **escolhe/aprova**, e a loja **gera Pix ou link de pagamento**
puxando um **produto do estoque** equivalente, com o valor combinado.

Princípio: **reaproveitar** o que existe. Nada de tabela nova, nada de custo novo.
- Orçamento: `reforma-api.ts` (tabela `reforma_pedidos`, payload), `reforma.html` (cliente), `reforma-admin.html` (loja).
- Pagamento: `online-checkout.ts` (Yapay Pix/cartão, `online_reservar`, `confirmarPago` → venda no PDV + baixa de estoque).

---

## Etapa 1 — Sugestões da loja (fotos + valor, vários itens)
**Dados** (dentro do payload do pedido, sem tabela nova):
`p.sugestoes = [{ id, itemId?, titulo, descricao, valor, fotos:[...], enviadaEm, por, escolhida }]`
- `itemId` liga a sugestão à peça que a cliente pediu (ex.: "anel" → 5 modelos de anel). Opcional.
- Até 20 sugestões, até 6 fotos cada (mesmo limite/bucket `reforma-fotos` já usado).

**API** (`reforma-api.ts`, ops internas novas):
- `salvarSugestao` (cria/edita, sobe fotos com `subirFotos`), `excluirSugestao` (só se não enviada).
- `enviarSugestoes` — marca enviadas. (18/12, feito na R-375: o status do pedido **não muda** na etapa 1, porque o "orçado" de hoje exige valor por peça e prazo; a mudança de status vem com a escolha, na etapa 3.)
  Envio pode ser **uma por vez** ou **todas de uma vez** (o botão manda as que ainda não foram).

**Tela da loja** (`reforma-admin.html`, no detalhe do pedido): bloco "Sugestões da loja" com
"+ Adicionar modelo" → fotos, título, descrição, valor, "Salvar" / "Enviar à cliente".

**Tela da cliente** (`reforma.html`): bloco "Modelos que separamos para você" — fotos em carrossel, título, valor.

## Etapa 2 — Conversa no card (não instantânea)
**Dados**: `p.conversa = [{ id, de:'cliente'|'loja', por, texto, em }]`, `p.lidoLojaEm`, `p.lidoClienteEm`.
**API**: pública `publicMensagem` (limite: 30 msgs/dia por pedido, 1000 caracteres); interna `responder`, `marcarLido`.
**Telas**: as duas mostram a conversa em ordem; atualiza ao abrir e a cada 30 s com a tela aberta.
**Aviso para a loja**: o `resumo` (card do PDV / tela inicial) ganha "mensagens novas".
**Aviso para a cliente**: SEM disparo automático (custo/regra). A vendedora usa o botão de WhatsApp que já existe se quiser avisar.

## Etapa 3 — Escolha e aprovação
**API pública** `publicEscolher({ sugestoes:[ids] })` → marca `escolhida`, status `aprovado`, evento na linha do tempo.
Continua valendo o aceite por peça de hoje (conserto/serviço) — as duas coisas convivem.

## Etapa 4 — Cobrança: Pix ou link (cartão)
1. **Loja** (interno `liberarPagamento`): em cada sugestão escolhida, busca o **produto no estoque**
   (mesma busca de produto já usada no PDV), escolhe a loja com saldo, confirma o **valor combinado**
   (pode ser diferente do preço de etiqueta). Grava `p.cobranca = { itens:[{sugestaoId, produtoId, lojaId, variacao?, valor}], liberadaEm, por }`.
2. **Cliente** (no mesmo card): botão **"Pagar"** → CPF, e-mail, entrega (retirar na loja ou Correios com frete) →
   **Pix** (QR + copia e cola) ou **cartão**. Por dentro chama o `online-checkout` (op nova `reservarOrcamento`,
   só com token interno) que usa o **mesmo** `online_reservar` + `cobrarPedido`, mas com o **preço vindo do orçamento**
   (não da vitrine). Regras do checkout continuam: retirada só Pix; cartão só Correios.
3. **Pago** → o `confirmarPago` de sempre cria a **venda no PDV** e **baixa o estoque**; o orçamento recebe
   na linha do tempo "Pago — venda XXX" e fica `os_gerada`/entregue conforme o fluxo.
4. **Link**: o link é o próprio link do orçamento que a cliente já tem; a loja ganha "Copiar link de pagamento"
   e o botão de WhatsApp já existente.

**Feito em 18/12 (R-378).** Ajustes na execução: todos os modelos de um pedido saem da **mesma loja** (um pagamento só);
o orçamento **continua Aprovado** depois de pago (a venda segue pela Loja On Line: separar/enviar/retirar) — a linha do tempo
mostra "Pago — venda ECOR…V"; cartão com os mesmos **+20%** da loja on line; a venda nasce em nome de "VILAÇA ON LINE"
(como a sacola), com quem liberou o pagamento no histórico.

---

## Regras que mudam (avisar antes — sempre vale a última palavra do Felipe)
- **R-183 / R-186 / R-191** (Orçamento On Line): entra sugestão, conversa e pagamento on-line.
  Com o pagamento on-line a troca pelo "nome padrão" da R-191 já fica feita (o produto vem do estoque).
- **R-269 / R-330** (checkout): nova origem "orçamento" com preço combinado.
- **R-287** (código da venda): precisa de uma letra para a venda que veio do orçamento.
- Regras novas a partir da **R-375** (a R-368 já foi usada pela segurança). Etapa 1 = R-375.

## Decisões do Felipe — APROVADAS em 17/12 ("sim" aos padrões)
1. De qual estoque pode sair a peça? (**qualquer loja com saldo**; o Pix cai na conta Yapay daquela loja)
2. Quanto tempo a peça fica reservada depois que a cliente clica em Pagar? (**24 horas**; Pix vence junto)
3. Código da venda: (**ECOR123V** — loja + OR de Orçamento + nº + V)
4. Desconto/valor combinado abaixo do preço de etiqueta precisa de senha de gerente? (**sim, abaixo de 10%** não pede; acima pede)

## Testes e publicação
- Teste de regressão novo por etapa em `tests/regressao/` + `node tests/run.js 01` + `node tests/regras.js --checar`.
- Funções `reforma-api` e `online-checkout` publicadas primeiro no Supabase **TESTE** (`mpgkvstzigeaimuynpxc`).
- Branch `teste` primeiro; produção só com aprovação. Nenhum teste dispara WhatsApp ou cobra cartão de verdade.
- Ordem de entrega: Etapa 1 → 2 → 3 → 4 (cada uma testável sozinha no teste).
