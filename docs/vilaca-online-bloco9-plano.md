# Bloco 9 — Página de links (vilaca.app/cliente) com o On Line (plano, 12/12, Fable)

Decisões do Felipe (12/12):
- **Botões do On Line no topo, em destaque** (Loja On Line e Minha conta), antes do WhatsApp e do Instagram.
- **Live sempre aparece.** Se há live ao vivo: "Ao vivo agora". Se há próxima live programada: mostra a **data e a hora**. Sem nada programado: "Nenhuma live programada".
- **Aviso da live = agenda do celular**: botão "Adicionar à agenda". Nenhuma mensagem sai do sistema; a regra fixa do disparo não muda.
- **Cartão da vendedora** (vilaca.app/apelido) ganha o botão da Loja On Line e **o pedido guarda quem indicou** (só registro e estatística; comissão ele decide depois).
- Continua valendo: tudo atrás da chave `online.ligada`; desligada, `/cliente` e os cartões ficam exatamente como hoje. Promoção em vigor (`promo-api`, card "Promoção relâmpago") **não é tocada**.

Próximos números: **R-274**, **teste 200**, SQL `docs/vilaca-online-bloco9.sql`. Branch `online-bloco1`.

## 1. Banco (docs/vilaca-online-bloco9.sql) — pequeno
- `alter table lives add column if not exists agendada_para timestamptz;` (data/hora programada; `inicio` continua sendo a hora real em que entrou ao vivo).
- `site_pedidos.origem_link` já existe (bloco 4): passa a guardar `cartao:<apelido>` ou `cliente`.
- Sem tabela nova. Estatística usa `links_eventos` que já existe.

## 2. Servidor
### online-public.ts — op nova `vitrine` (pública, leve, sem dado de cliente)
- Desligado (`online.ligada` false) → `{ ligada:false }` e mais nada.
- Ligado → `{ ligada:true, live:{ estado:'ao_vivo'|'programada'|'nenhuma', titulo, quando } }`.
  - `ao_vivo`: live com status `ao_vivo`.
  - `programada`: a live em `rascunho` com `agendada_para` no futuro mais próxima (só título e data; nunca peças nem preços antes da hora).
- Resposta com cache curto (30 s) para não pesar a página.

### online-api.ts — `live_salvar`
- Aceita `agendada_para` (data e hora de Brasília vindas da tela; grava em UTC; aceita vazio para tirar a programação; recusa data no passado).
- `lives_listar` devolve `agendada_para`.

### online-checkout.ts — `opReservar`
- Aceita `indicacao` (texto curto vindo do navegador). Só grava se for `cliente` ou `cartao:<slug>` com slug **existente e ativo** (mesma lista do `cartao-publico`: vendedoras e gerentes ativas). Qualquer outra coisa é ignorada (nunca erro, nunca bloqueia a compra).
- Grava em `site_pedidos.origem_link` de todos os pedidos do grupo, no mesmo update do `conta_id`.
- Na fila da live a indicação vai junto no corpo guardado.

### cartao-publico.ts — estatística (único toque em função já em produção; só lista de chaves)
- `CHAVES_FIXAS` ganha: `loja-on-line`, `minha-conta`, `live`, `live-agenda`. `NOMES_FIXOS` com os rótulos. Nada mais muda.
- **Atenção:** `cartao-publico` está no ar. A mudança é só aceitar 4 chaves novas de clique; publicar no real junto com o resto, quando o Felipe mandar.

### online-api.ts — `ped_listar` / `painel_fila`
- Devolvem `indicacao` (apelido de quem indicou) para aparecer na linha do pedido na aba Loja On Line. Só leitura.

## 3. Telas
### links.html (/cliente)
- Depois de montar a página, chama `online-public vitrine`. **Desligado ou erro: não insere nada** (página idêntica à de hoje).
- Ligado: insere **no topo**, nesta ordem (o card "Promoção relâmpago" antigo, se houver, continua acima de tudo como hoje):
  1. **Loja On Line** — "Joias prontas e feitas para você" → `/loja?de=cliente` · chave `loja-on-line`.
  2. **Live** — sempre: 
     - ao vivo: "Ao vivo agora — toque para assistir e comprar" → `/live` (destaque) · chave `live`;
     - programada: "Próxima live: sáb, 20/12 às 19h" + botão pequeno **Adicionar à agenda** · chave `live-agenda`;
     - nenhuma: "Nenhuma live programada" (botão apagado, sem link).
  3. **Minha conta** — "Seus pedidos e acompanhamento" → `/conta` · chave `minha-conta`.
- **Adicionar à agenda**: gera na hora um arquivo `.ics` (evento de 1 h, título da live, link `https://vilaca.app/live`, lembrete 10 min antes) por `Blob` + download; e um link "Google Agenda" (`calendar.google.com/calendar/render?action=TEMPLATE…`). Tudo no navegador: nada é guardado, nenhum número é pedido.
- Mesmo visual dos botões atuais (R-180/R-204: sem cor diferente; toque em verde na barra inteira). DOM só com `textContent`/`esc`.

### cartao.html (vilaca.app/apelido)
- Mesma chamada `vitrine`; ligado → botão **Loja On Line** no topo do cartão → `/loja?de=cartao:<slug>` · chave `loja-on-line` (a estatística do cartão já separa por página).

### loja.html / live.html / loja-sacola.js
- Ao abrir com `?de=...`, guardam em `sessionStorage` (`vilaca_de_v1`) — some ao fechar a aba; não é cookie. `loja-sacola.js` manda `indicacao` no `reservar`.
- `/live` aberto direto pelo link do cartão também carrega a indicação.

### site.html (SITE › Lives)
- Formulário da live ganha **"Programar para"** (data e hora). Lista mostra "programada para dd/mm hh:mm".

### reforma-admin.html (aba Loja On Line)
- Linha do pedido mostra "Indicação: <apelido>" quando houver.

## 4. Regras antigas tocadas (avisar o Felipe)
- **R-176 / R-180** (ordem e visual do `/cliente`): com a chave ligada, Loja On Line, Live e Minha conta entram **acima** do WhatsApp/Instagram. Visual segue as regras atuais.
- **R-184 / R-236** (estatística de links): 4 chaves novas contadas; nada do que já é contado muda.
- **R-211 / R-228** (card Promoção relâmpago): continua como está, no topo.
- **R-271** (live): ganha a data programada; o resto não muda.
- **Regra fixa do disparo:** intacta — o aviso da live é a agenda do próprio celular.
- LGPD: a indicação guarda só o apelido da vendedora no pedido; nada novo sobre a cliente.

## 5. Teste 200 (`tests/regressao/200-online-links.test.js`)
1. Servidor: `vitrine` não devolve nada com a chave desligada; live programada só com título e data; `indicacao` só aceita `cliente` ou `cartao:<slug ativo>` e nunca bloqueia a compra; `agendada_para` recusa passado; chaves novas na estatística; sem WhatsApp/e-mail.
2. `/cliente` desligado (navegador de teste): página idêntica — nenhum botão novo, nenhuma chamada além da `vitrine`.
3. `/cliente` ligado: 3 estados da live (ao vivo, programada com data em Brasília, nenhuma); ordem no topo; clique conta a chave; "Adicionar à agenda" gera `.ics` válido (DTSTART em UTC, link da live) e link do Google; título malicioso não vira HTML.
4. Cartão: botão leva a `/loja?de=cartao:<slug>`; `loja-sacola.js` manda a indicação no `reservar`.
- Ponta a ponta no banco de TESTE: live programada aparece na `vitrine`; pedido reservado com `cartao:<slug real>` grava `origem_link`; com slug inventado grava vazio. Limpar e desligar as chaves no fim.

## 6. Depende do Felipe
- Colar `vilaca-online-bloco9.sql` (1 linha) depois dos outros.
- Nada a trocar no Instagram: o link continua `vilaca.app/cliente`.
