# Bloco 6 — Live /live (plano, 12/12, Opus)

Decisões do Felipe: aviso da vez na fila SÓ NA TELA (som + abre o Pix; nenhuma mensagem); peça criada na hora = CADASTRO RÁPIDO no estoque da loja escolhida, marcada "live".

## Banco (docs/vilaca-online-bloco6.sql)
- `lives` (id, titulo, plataforma youtube|instagram|tiktok, youtube_id, url, inicio, fim, status rascunho|ao_vivo|encerrada, created_at).
- `fila_compra` (id bigserial, item_id → campanha_itens, grupo uuid do pedido parado, sessao_hash, status aguardando|na_vez|pago|perdeu|saiu, vez_ate, created_at). Índice (item_id, status, id).
- `campanhas.live_id` já existe (bloco 1). RLS sem políticas.
- Funções: `live_entrar_fila(p_item, p_grupo)`; `live_avancar_fila(p_item)` (chamada ao liberar/expirar/pagar: passa o 1º "aguardando" para "na_vez" com vez_ate = now()+5min só se houver peça livre). Tudo com lock na linha de campanha_itens.

## Servidor
- `online-api.ts` (admin, já existe): ops `live_salvar`, `live_status` (rascunho→ao_vivo→encerrada; ao encerrar, campanhas da live terminam e sobra volta ao estoque — padrão já usado), `live_liberar_item` (liberado=true, liberado_em), `live_peca_rapida` (foto + nome + preço + loja + qtd → produto em produtos_estoque com payload.live=true/temporario, + campanha_itens com codigo_curto sequencial), `live_painel` (itens, vendidos, fila por item, "pagando agora").
- `online-public.ts`: op `live` → live ao_vivo (youtube_id/url, título), itens liberados com restam X, "N pessoas pagando", tamanho da fila. Sem dado de cliente.
- `online-checkout.ts`: na `reservar`, se a peça é de live e está esgotada SÓ por reservas ativas (não vendida), em vez de erro devolve `{fila:true, posicao}` e grava fila_compra com o pedido já preenchido (grupo sem reserva). Nova op `fila` {grupo/token} → posição, status; quando "na_vez" o servidor reserva (online_reservar, 5 min) e gera o Pix na hora. Ao expirar/pagar/liberar → `live_avancar_fila`. Quem perdeu a vez (5 min sem pagar) → "perdeu".
- Gate: tudo atrás de `site_config online.ligada` (painel admin atrás de `painel`).

## Telas
- `live.html` + rewrite `/live` em vercel.json: tela dividida — vídeo em cima (iframe youtube-nocookie quando YouTube; Instagram/TikTok = botão "Assistir no Instagram/TikTok"), compra embaixo (cards por código curto "Peça 12", preço, restam X, "1 pessoa pagando", botão Comprar → usa loja-sacola.js com checkout direto de 1 peça). Atualiza a cada 5 s. Fila: "Você é a 2ª da fila", e ao chegar a vez: som + vibração + abre o Pix com contador 5:00. Sem live no ar: "Nenhuma live agora" + "Veja também" (joias da /loja). Desligada: "em breve".
- `site.html` aba "Lives" (admin): criar live (título, link YouTube/Instagram/TikTok), botão Ao vivo/Encerrar, lista de peças (liberar com 1 toque), "Peça rápida" (câmera/foto, nome, preço, loja, quantidade), fila e pagando por peça.

## Regra e teste
- R-271, teste 197 (Playwright + checagens de código): sem live → mensagem; live com YouTube → iframe; peça esgotada por reserva → entra na fila; vez chega → Pix aparece com som (mock); peça rápida cria produto marcado live; nenhum envio de mensagem a cliente no fluxo da fila (checar ausência de whatsapp/gmail em fila).
- Teste no projeto TESTE (mpgkvstzigeaimuynpxc) via pg_net, chamadas sequenciais (não no mesmo statement).
- Entrega: branch online-bloco1, deploy stubs no TESTE, SQL em .txt para o Felipe. Não tocar main.
