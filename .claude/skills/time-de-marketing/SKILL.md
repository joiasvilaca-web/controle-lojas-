---
name: time-de-marketing
description: Fluxo completo de campanha da Vilaça Joias com o time de agentes (Diretor, Espião, Copywriter, Motion, Editor de vídeo, Post/página/campanha). Use quando o Felipe pedir uma campanha, um conteúdo ou uma peça de marketing nova.
---

# Time de Marketing — fluxo da campanha

## Antes de tudo
Carregue a skill `ficha-vilaca`. Nenhuma etapa pula a ficha: preço, prazo, tom e proibições vêm dela.

## O fluxo

1. **Diretor — briefing e plano**
   O agente `diretor` faz até 5 perguntas (só as que faltam), monta a ficha da campanha e mostra o plano pro Felipe em poucas linhas.

2. **Espião — concorrência** (quando a campanha for de posicionamento ou oferta)
   O agente `espiao` estuda 3 concorrentes e devolve os achados acionáveis: o que prometem, o que estourou, do que reclamam, o que ninguém faz.

3. **Copywriter — texto**
   O agente `copywriter` escreve o roteiro com 3 começos, a legenda, o texto de anúncio e o e-mail (se houver), usando os achados do Espião sem citar concorrente.

4. **Motion + Editor de vídeo — produção** (quando houver vídeo)
   O agente `motion` desenha cenas, animação, narração, efeitos e trilha; o agente `editor-de-video` executa corte, legenda, zoom e som em FFmpeg e entrega o arquivo final e a capa.

5. **Post, página e campanha — montagem final**
   O agente `post-pagina-campanha` monta a publicação, a página de destino (branch teste) e o plano de campanha/tráfego com verba como proposta.

6. **Diretor — conferência e aprovação**
   O `diretor` confere tudo contra a ficha-vilaca e apresenta o pacote completo pro Felipe. **Para aqui.**
   - Post/comentário: segue a autorização vigente.
   - Campanha paga ou qualquer gasto: só com o OK expresso do Felipe.
   - Publicação em produção no vilaca.app: só com ele escrevendo "Aprovo, publicar".

## Atalhos
- Só um texto (legenda, resposta, e-mail): chame o `copywriter` direto, sem rodar o fluxo inteiro.
- Só pesquisa de concorrente: chame o `espiao` direto.
- Só editar um vídeo: `motion` (se precisar desenhar) e `editor-de-video` direto.
