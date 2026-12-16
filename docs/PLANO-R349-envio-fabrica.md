# Plano R-349 — Via de pedido não pode ficar parada na loja (16/12, Felipe)

> **Status: IMPLEMENTADO em 16/12 (REGRAS.md R-349, testes 113 e 278).** Suposições usadas: digitar o código continua valendo; uma vendedora pode enviar a via de outra da mesma loja; vermelho depois de 1 dia.

## Problema
A vendedora lança o pedido, não imprime a via da fábrica e a via fica APROVADA na loja, sem ir para a fábrica.

## Como é hoje (conferido no código em 16/12)
- **Ao salvar o pedido** (`posSalvarPedido`, 27/11): o sistema já manda imprimir sozinho a VIA DA FÁBRICA e pergunta se quer a do cliente / caixa. Ele não guarda se a impressão saiu.
- **ENVIAR PARA FÁBRICA** (`abrirEnviarParaFabrica`, regra R-169 de 06/12): abre a lista dos pedidos APROVADOS da loja; a vendedora marca um a um ou bipa; só muda quando aperta ENVIAR.
- **Avisos**: existe o quadro "Pedidos em pendência" na tela de Pedidos (`desenharAvisosOS`) e o grupo "Vias em pendência" em Avisos (`avisos.html` + `avisos-core.js`). Não existe aviso de via parada na loja.

## O que muda

### 1. ENVIAR PARA FÁBRICA sem lista (muda a R-169 só no Enviar; Receber da fábrica fica igual)
- A tela mostra só o campo do leitor (bipar, câmera ou digitar). Sem lista para marcar, sem botão ENVIAR.
- Cada código lido passa na hora de APROVADO para ENVIADO P/ FÁBRICA e aparece embaixo, em um registro do que foi enviado nesta bipagem (via, cliente). Mesmo padrão que a Fábrica já usa (R-190, `abrirBipagemFabrica`).
- Código que não existe, de outra loja, já enviado, ou com liberação pendente (fora do prazo): avisa e não muda nada. As travas atuais continuam (liberação, troca de item on line R-191, peso).
- Botão **Concluir**: fecha e mostra o resumo — "N enviadas" e a lista das vias APROVADAS da loja que **ficaram para trás** (via, cliente, vendedora, há quanto tempo).
- Cada envio grava no histórico da via quem bipou e quando, e grava na loja a data/hora do último envio (`ultimoEnvioFabrica` por loja, na mesma KV do módulo).

### 2. Aviso "Vias que não foram para a fábrica"
Entra no aviso a via APROVADA (não rascunho, não cancelada, sem liberação pendente) que cair em **qualquer** destes casos:
- **a) ficou para trás:** foi lançada antes do último envio da loja para a fábrica e não foi bipada (regra do Felipe: "lançou para a fábrica, já tem que ir todas as vias");
- **b) virou o dia:** lançada em dia anterior e ainda não enviada, mesmo que ninguém tenha bipado nada;
- **c) impressão não confirmada:** a impressão automática da via da fábrica falhou ao salvar (ver item 3).

Onde aparece:
- **Tela de Pedidos:** quadro novo no mesmo lugar do "Pedidos em pendência", com botão Abrir via e Imprimir via da fábrica.
- **Avisos (PAINEL › Avisos e Agenda › Avisos do sistema):** grupo "Vias que não foram para a fábrica".
- **No resumo ao concluir a bipagem** (item 1).

Quem vê: vendedora só as vias dela; gerente e diretoria todas as da loja (diretoria: de todas as lojas). Fábrica não vê.
Some sozinho quando a via é enviada ou cancelada. Fica vermelho depois de 1 dia.
**Nada vai para o cliente** (não é WhatsApp nem e-mail; a regra fixa de disparo não muda).

### 3. Impressão ao salvar
- Continua imprimindo sozinha a via da fábrica (já é assim).
- Passa a gravar na via `viaFabricaImpressaEm` quando a impressão é disparada com sucesso, e também quando alguém imprime a VIA FÁBRICA depois.
- Se a impressão falhar (bloqueio do navegador, erro), a via entra no aviso como "via da fábrica não impressa".
- **Limite:** o navegador não informa se a pessoa cancelou a janela de impressão ou se a impressora estava desligada. O sistema só sabe se o comando de imprimir foi dado.

### 4. Contador no botão ENVIAR PARA FÁBRICA
- Bolinha com o número de vias APROVADAS da loja que precisam ir para a fábrica (as mesmas do envio: sem liberação pendente). Some quando é zero.
- Atualiza ao lançar pedido, ao bipar e no ciclo de atualização que a tela já tem.

## Onde mexe
| Arquivo | O quê |
|---|---|
| `painel-ordens.html` | `abrirEnviarParaFabrica` (nova tela), `desenharAvisosOS` (quadro novo), botão com contador, `posSalvarPedido`/`printOrder` (marca de impressão) |
| `avisos-core.js` + `avisos.html` | regra `viaParadaNaLoja` e o grupo novo |
| `pdv.css` | visual do quadro e da bolinha (claro, escuro, celular) |
| `REGRAS.md` | R-349 nova; nota na R-169 (Enviar passa a ser sem lista) |
| `tests/regressao/113` | caso do Enviar reescrito para a regra nova (o do Receber fica igual) |
| `tests/regressao/274…` | bipagem direta, resumo do que ficou para trás, aviso por perfil, virada do dia, contador |

Sem mudança de banco, sem Edge Function, sem custo. Dados antigos: as vias APROVADAS que já estão paradas hoje entram no aviso pela regra "virou o dia" (nada a migrar).

## Pontos para o Felipe decidir (se quiser mudar)
1. Digitar o código continua permitido além de bipar (hoje é assim). Se quiser só bipar, dá para travar.
2. Vendedora envia via de outra vendedora da mesma loja? Plano: sim (a caixa da loja vai junta), como é hoje.
3. O aviso fica vermelho com 1 dia. Outro prazo?

## Itens novos do Felipe (acrescentar aqui antes de fazer)
- **16/12 — quando o aviso começa:** o aviso "Vias que não foram para a fábrica" começa **logo depois da bipagem, no momento em que a pessoa aperta ENVIAR PARA FÁBRICA (Concluir)**: toda via que **realmente tem que ir** (APROVADA, sem autorização pendente, da loja) e **não foi bipada** nesse envio já entra no aviso na hora — no resumo do envio, na tela de Pedidos e em Avisos. Não espera virar o dia.
- 16/12 — já feito fora deste plano (R-351): a tela de Pedidos se atualiza sozinha a cada 30 s, então o aviso e o contador do botão aparecem também para quem já estava com a tela aberta.
