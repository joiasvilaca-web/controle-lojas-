# Bloco 8 — Painel único dos serviços on line (plano, 12/12, Fable)

Decisões do Felipe (12/12):
- **Lugar:** card **Serviço On Line** do PDV (`reforma-admin.html`). A aba Início vira **Painel** (primeira tela) e o card passa a chamar **On Line**.
- **Alcance:** **fila única + abrir**. Uma lista só com tudo que precisa de ação; cada linha abre a tela que já existe. **Não mexe na Promoção em produção** (`promo-api.ts` intocada).
- **Acesso:** igual hoje — diretoria vê todas as lojas; gerente e vendedora só as suas (mais a loja extra da sessão); nota e etiqueta só gestão.
- Continua valendo: nada no ar (chave `online.painel`), nenhuma mensagem à cliente.

Próximos números: **R-273**, **teste 199**. **Sem SQL neste bloco** (nenhuma tabela ou função nova). Branch `online-bloco1`.

## 1. O que a tela mostra (aba Painel = antiga Início)
Com a chave `painel` **desligada**, a aba Início fica **exatamente como hoje** (nome, colunas, card "Serviço On Line"). Tudo abaixo só aparece com a chave ligada.

1. Topo igual: botões Serviço e Fabricação (lançar).
2. **Contadores** (carregam sozinhos, como os avisos de hoje), em 4 colunas:
   - **Serviços / Fabricações** (já existe, `resumoAvisos`): aguardando orçamento; Correios aprovados sem ciente; falta rastreio/código reverso.
   - **Promoção** (já existe, R-243, só gestão): pago sem conferir/nota; nota sem etiqueta; etiqueta sem postar; alerta da adquirente; duplicidade.
   - **Loja On Line** (novo): alerta da adquirente; aguardando agenda da fábrica; falta anexar nota; falta gerar etiqueta; falta postar; pronto para retirada; e, só informativo, "na fábrica" (não conta como pendência).
   - **Live** (novo, só quando há live ao vivo): "Ao vivo agora — N pagando, N na fila".
3. **Fila única**: a lista **só abre ao tocar** num contador ou em "Ver tudo que espera ação" (regra das listas: nada de lista carregando sozinha). Cada linha: selo de origem (Serviço, Fabricação, Promoção, Loja, Live), nº, cliente, loja, **o que falta**, há quanto tempo, botão **Abrir**. Ordem: alertas primeiro, depois o mais antigo. Filtro por loja (só para quem vê mais de uma) e por origem.
4. **Abrir** leva à tela existente:
   - Serviço/Fabricação → aba Pedidos já filtrada (como hoje).
   - Promoção → aba Promoção com o pedido aberto (`pmCarregar` + abrir pelo id).
   - Loja On Line → aba nova **Loja On Line** (item 2 abaixo) com o pedido em destaque.
   - Live → módulo SITE › Lives (`parent.postMessage irParaModulo`), só para quem tem o SITE.
5. Botão **Atualizar**. Sem atualização automática além da que o Início já faz ao entrar.

## 2. Aba "Loja On Line" (sai do SITE, vem para o card)
- A lista de pedidos on line criada no bloco 7 (`renderPedOn`/`acaoPedOn` em `site.html`, aba "Pedidos on line") **muda para `reforma-admin.html`** como aba **Loja On Line** (só com a chave). No `site.html` a aba some; **Lives continua no SITE**.
- Mesmos botões: Anexar nota, Ver nota, Gerar etiqueta, Marcar postado, Rastrear, Confirmar retirada. Nota e etiqueta aparecem só para gestão; vendedora vê a situação e confirma retirada.
- Lista começa recolhida: mostra só os que esperam ação; "Ver todos" traz os entregues.

## 3. Servidor — `online-api.ts` (único arquivo de servidor do bloco)
- Hoje tudo exige o módulo SITE (`podeSite`). Passa a aceitar também quem tem o módulo **reforma** (card do PDV) **apenas** nas ops `config`, `painel_fila` e `ped_*`; campanhas e lives continuam só com SITE.
- **Lojas visíveis**: `lojasDe(user, sessão)` = todas para diretoria; para gerente/vendedora, as lojas do usuário + `lojaExtra` da sessão (copiar o critério da `reforma-api.ts` ~linha 126). Aplicar em `ped_listar` e em **todas** as `ped_*` (pedido de outra loja → 403).
- **Gestão** (diretoria/gerente) obrigatória em `ped_nota`, `ped_nota_chave`, `ped_etiqueta`, `ped_postado`. `ped_retirada`, `ped_rastrear`, `ped_nota_url` e `ped_listar`: quem enxerga a loja.
- Op nova **`painel_fila`**: devolve `{ contadores:{alerta, agenda, nota, etiqueta, postar, retirada, fabrica}, itens:[{id, numero, cliente(só 1º nome), loja, cod, texto, desde}], live:{titulo, pagando, fila}|null }` já filtrado por loja; reaproveita `situacaoPed`. `live` só vai para quem tem SITE.
- `ped_listar` ganha `somentePendentes` (padrão true).
- Nenhuma mensagem à cliente; nenhuma chamada nova para fora.

## 4. Shell — `index.html` (mínimo)
- Card do PDV: rótulo **ON LINE** e descrição "Serviço, fabricação, promoção e loja on line num painel só" **somente com a chave ligada**; desligada, continua "SERVIÇO ON LINE". O shell descobre a chave pela mesma rotina do aviso do card (`verificarAvisoReforma`, 1 vez por minuto): chama `online-api config` e guarda.
- Bolinha do card: soma as pendências da Loja On Line (`painel_fila.contadores`, sem "fabrica") ao total que já existe (R-183). Com a chave desligada, igual hoje.
- `reforma-admin.html` avisa o shell pelo `postMessage` que já existe (`reformaResumo`), agora com o total somado.

## 5. Regras antigas tocadas (avisar o Felipe)
- **R-073 / R-183** (card "SERVIÇO ON LINE" e o aviso dele): o nome muda para "ON LINE" e a bolinha soma a Loja On Line — só com a chave ligada.
- **R-243** (coluna Promoção no Início): continua, vira parte do Painel; segue só para gestão.
- **R-202** (aba Pedidos de serviço/fabricação): não muda.
- **R-272** (bloco 7): a aba "Pedidos on line" sai do SITE e vira "Loja On Line" no card; passa a filtrar por loja e a exigir gestão para nota/etiqueta. Atualizar o "Onde" da R-272 e os testes 197/198 (asserções da aba no `site.html`).
- Nomes para a cliente não mudam ("Orçamento On Line" na página de links).

## 6. Teste 199 (`tests/regressao/199-online-painel-unico.test.js`)
1. Servidor: `painel_fila` e `ped_*` aceitam módulo reforma; campanhas/lives não; filtro por loja em todas as `ped_*`; nota/etiqueta/postado só gestão; `promo-api.ts` sem alteração; sem WhatsApp/e-mail no trecho.
2. Tela desligada: Início idêntico (sem coluna Loja On Line, sem aba, sem fila).
3. Tela ligada (navegador de teste com respostas simuladas): 4 colunas de contadores; fila só abre ao tocar; ordem alerta → mais antigo; Abrir leva à aba certa; vendedora não vê botões de nota/etiqueta; nome de cliente não vira HTML.
4. Shell: rótulo ON LINE só com a chave; bolinha soma.
- Ponta a ponta no banco de TESTE: pedido on line pago em duas lojas → vendedora de uma loja só vê o dela; gerente anexa nota; vendedora recebe 403 em `ped_etiqueta`. Limpar e desligar as chaves no fim.

## 7. Depende do Felipe
- Nada novo para colar (sem SQL). Só o merge e a ordem de ligar, como nos outros blocos.
