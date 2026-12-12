# Bloco 7 — Agenda da fábrica "E-commerce" + etiqueta / postado / recebido (plano, 12/12, Fable)

Decisões do Felipe (12/12):
- Peça de produção paga entra na fábrica como **Via de Pedido** (ordens_servico), não como Ordem de Produção.
- A vaga fica **na mesma agenda das vias**: tipo de ordem "E-commerce", 1 por dia, **1 vaga por pedido** (não por peça).
- Os **10 dias contam até a fábrica terminar**; o envio vem depois.
- Regras fixas que continuam: nada no ar (chaves `online.ligada`/`painel`), nenhuma mensagem à cliente, etiqueta só com NF-e (R-265).

Próximos números: **R-272**, **teste 198**, SQL `docs/vilaca-online-bloco7.sql`. Branch `online-bloco1`.

## 1. Banco (docs/vilaca-online-bloco7.sql)
- Função `online_criar_via_fabrica(p_id text, p_payload jsonb, p_tipos text[], p_max int, p_dias date[]) returns jsonb`:
  - `pg_advisory_xact_lock` fixo (dois pagamentos ao mesmo tempo não pegam o mesmo dia).
  - Idempotente: se já existe via com `payload->>'onlinePedidoId' = p_payload->>'onlinePedidoId'`, devolve a data/id dela.
  - Percorre `p_dias` (já sem domingo/feriado, calculados no servidor TS) e pega o 1º dia em que a soma de `coalesce((payload->>'vagas')::int,1)` das vias com `serviceTypeId = any(p_tipos)`, `data = dia` e `status in ('aguardando','enviado_fabrica','em_producao','pendencia')` + 1 <= `p_max`.
  - Insere a via com `data` = dia escolhido; devolve `{id, data}`. EXECUTE revogado de public/anon/authenticated.
- Sem tabela nova. `site_pedidos.status` (texto) passa a usar também, para origem `online`: `separado` (etiqueta gerada), `enviado` (postado), `entregue` — mesmos nomes da Promoção.
- pg_cron (comentado no SQL, Felipe cola junto): a cada 30 min chama `online-api` op `cronRastrear` com o token do cron (mesmo padrão do `promo-api cronRastrear`).

## 2. Servidor
### online-checkout.ts — `confirmarPago`
- Se há itens `entrega === "producao"`: chama `agendarFabrica(p)` depois de gravar o pago.
- `agendarFabrica`:
  1. Garante o tipo de ordem em `gestao_config.payload.tiposServico`: id fixo `st_ecommerce`, nome "E-commerce", `prazoMinimoDias: 10`, `maxPorDia: 1`, `soOnline: true`. Cria só se não existir; depois o Felipe muda prazo/vagas em Produto › Tipos de ordem (vale o que estiver lá; se ele puser em grupo, `p_tipos` = ids do grupo).
  2. Data mínima = dia do pagamento (Brasília) + max(prazo do tipo, maior `prazoMinDias` das peças). Lista de dias candidatos: 150 dias, sem domingo, sem feriado nacional (copiar `feriadosDoAno` de painel-ordens.html) e sem `config.feriados`.
  3. Monta a via copiando o formato de `novaOrdem` (painel-ordens.html ~linha 6236): status `aguardando`, cliente/telefone/cpf, `lojaId` do pedido, vendedora e criadoPor "VILAÇA ON LINE", `serviceTypeId`/`serviceTypeName`, `vagas: 1`, um item por peça de produção (produto do cadastro, quantidade, valor), `valorTotal`, pagamento já quitado (mesmo formato do pagamento da venda on line: origem yapay, `pgConfirmado`), `emissaoNota: "sim"`, `onlinePedidoId`, `enderecoEntrega` quando Correios, código da via pela sequência de pedido da loja, histórico "Pedido criado pelo Vilaça On Line #N".
  4. Chama `online_criar_via_fabrica`. Sucesso → grava no pedido `pagamento.viaId`, `pagamento.codigoViaFabrica`, `pagamento.dataFabrica`, `aguardaFabrica: false` + histórico. Falha → fica `aguardaFabrica: true`; `opStatus` e o cron tentam de novo (idempotente).
- Dia cheio, domingo ou feriado: **pula sozinho** para o próximo dia livre, sem pedir liberação da diretoria (a cliente já pagou).
- Peça de produção NÃO vira venda no PDV: a via de Pedido carrega o pagamento e a nota.

### online-api.ts (admin, atrás de `painel`) — ops novas `ped_*`
- `ped_listar`: pedidos `origem=online` pagos em diante, com situação calculada: aguardando fábrica / em produção (data prevista) / pronto para enviar / etiqueta / postado / recebido; lê o status da via AO VIVO (sem gatilho).
- `ped_nota`: anexa PDF/chave da NF-e (mesmo bucket privado e leitura de chave da Promoção, R-263).
- `ped_etiqueta`: pré-postagem Correios. Travas: só gestão; **só com NF-e anexada (R-265)**; pagamento reconferido ao vivo na adquirente (R-256); peça de produção só com a via em PRONTO/LIBERADO FÁBRICA. Status → `separado`.
- `ped_postado` (marca postado manual) e `ped_rastrear`; `cronRastrear`: objeto postado → `enviado`; entregue → `entregue`.
- `ped_retirada`: vendedora/gerente digita o código de retirada da cliente → `entregue`.
- Ao virar `entregue`: a via ligada passa para ENTREGUE com histórico "Entregue (Correios/retirada) — Vilaça On Line".
- Código dos Correios: **copiar** de promo-api.ts (`gerarEtiqueta` ~l.865, rastreio, `correiosToken`) para dentro do online-api.ts. **Não alterar promo-api.ts** (produção).
- Nenhum WhatsApp/e-mail/fetch para a cliente nessas ops (teste afirma).

### online-conta.ts
- Cada pedido ganha linha do tempo só com datas (sem nome de funcionário): Pago → Em produção (previsão dd/mm) → Pronto → Postado (rastreio) → Recebido; retirada mostra o código.

### acompanhamento-auto.ts
- Via com `onlinePedidoId` fica **fora** dos disparos automáticos (pós-venda, lembretes) até o Felipe mandar. Única mexida em arquivo de produção deste bloco: 1 filtro.

## 3. Telas
- `painel-ordens.html`: (a) via com `onlinePedidoId` mostra selo "ON LINE #N" no quadro, lista e agenda; (b) tipo `soOnline` não aparece na lista de tipos ao criar via à mão. Fluxo da fábrica não muda.
- `site.html`: aba "Pedidos On Line" (só com `ONLINE.painel`): lista por situação, botões Anexar nota, Gerar etiqueta, Marcar postado, Rastrear, Confirmar retirada. No bloco 8 isso vai para o painel único.
- `conta.html`: linha do tempo do pedido.

## 4. Regras antigas tocadas (avisar o Felipe)
- **R-023** (1 produto por via): a via E-commerce leva todas as peças de produção do pedido numa via só, porque a vaga é por pedido. Exceção escrita na R-272; a tela manual continua com 1 produto por via.
- **R-265** (etiqueta só com NF-e): reaproveitada igual.
- **R-194** (agenda de Ordem de Produção): não muda.
- Disparo fixo (AGENTS.md): via On Line fora dos automáticos.

## 5. Teste 198 (`tests/regressao/198-online-fabrica-envio.test.js`)
1. SQL: função com advisory lock, idempotência e EXECUTE revogado.
2. `confirmarPago` chama `agendarFabrica`; tipo `st_ecommerce` 10 dias / 1 por dia; pula domingo/feriado; falha mantém `aguardaFabrica`.
3. `ped_etiqueta` recusa sem NF-e, sem pagamento confirmado e com via fora de PRONTO.
4. Seção `ped_*` sem WhatsApp/e-mail; acompanhamento-auto ignora `onlinePedidoId`.
5. Telas: selo ON LINE, tipo `soOnline` escondido, aba Pedidos On Line, linha do tempo na conta.
- Ponta a ponta no banco de TESTE: pagar pedido com peça de produção → via criada no 1º dia livre ≥ 10 dias; 2º pedido cai no dia seguinte; via PRONTO → etiqueta (Correios em modo teste/sem chamada real) → postado → recebido. Limpar o teste e desligar as chaves no fim.

## 6. Depende do Felipe
- Colar `vilaca-online-bloco7.sql` no Supabase real depois dos blocos 1, 4, 5, 6.
- Contrato/credencial dos Correios das lojas físicas (hoje só a do Ecommerce está testada na Promoção): cada loja posta com o CEP dela; confirmar se usa o mesmo contrato.
