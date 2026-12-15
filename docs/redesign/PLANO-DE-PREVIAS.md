# Redesign Vilaça App — plano de prévias (branch `redesign-ui`)

Decisão do proprietário (15/12/2026): o redesign completo é feito na branch `redesign-ui`; o resultado é visto **por blocos**, em prévias no ambiente de testes, sem esperar o fim. **Nada vai para produção sem aprovação expressa do proprietário.**

## Papéis
- **ChatGPT:** direção de arte, UI/UX, identidade visual; entrega os arquivos completos de cada fase.
- **Claude:** engenharia e integração — aplica os arquivos na `redesign-ui`, roda testes, confere contrato, publica a prévia e relata o resultado.
- **Proprietário:** aprova cada bloco; só ele autoriza a publicação oficial.

## Onde a prévia aparece
- **`https://teste.vilaca.app`** — domínio amarrado à branch `teste` na Vercel (projeto `vilaca-controle-lojas`). A prévia é publicada empurrando o conteúdo da `redesign-ui` para a `teste` **sem forçar** (só avanço normal).
- **Isolamento do banco:** `supabase-config.js` escolhe o banco pelo endereço. `teste.vilaca.app` usa o banco de **TESTE** (dados anonimizados) e mostra a faixa "TESTE — nada aqui vale para as lojas". Nada na prévia toca o banco de produção.
- **Produção (`vilaca.app`, `www`, `vilac.app`)** e **`treino.vilaca.app`** servem a branch `main`: **não mudam** durante o desenvolvimento.
- Telas do cliente em `teste.vilaca.app` (`/cliente`, `/loja`, `/promo`, `/provador`, `/conta`, `/live`) também usam o banco de teste. `site-vilaca/` e `site-reforma/` são projetos Vercel separados: na prévia aparecem como arquivos estáticos em `/site-vilaca/` e `/site-reforma/` (sem as regras de rota próprias deles).

## Blocos e prévias
| Bloco | Conteúdo | Prévia |
|---|---|---|
| 1 | Fundação visual: `tema.css` + `icones.js` (tokens claro/escuro, componentes base) | P1 — todas as telas internas herdam os tokens |
| 2 | Shell (`index.html`): login, menu, cabeçalho, abas, cartões PDV/ADM, mobile, `SHELL_ICONES` | P2 |
| 3 | PDV: Venda, Pedido, Orçamento, Caixa (+ Consulta de preço, Serviço On Line) | P3 |
| 4 | ADM: fábrica, estoque, transferências, financeiro, horas, inventários etc. | P4 |
| 5 | Gestão e comunicação: Dashboard, Chat, Agenda, Lançamentos, Site, DP, Log, Modelos, Ajuda | P5 |
| 6 | App do cliente: `cli/`, home, loja, promo, provador, conta, cartão, live, links por via | P6 |
| 7 | Sites públicos (`site-vilaca/`, `site-reforma/`) | P7 |
| 8 | Padronização: cores fixas → tokens | P8 |
Cada prévia sai **assim que o bloco estiver integrado e validado** (portão abaixo). Gestão e app do cliente evoluem em prévias separadas.

## Portão de cada bloco (uma tela só conta como concluída se TUDO passar)
1. `python3 -I docs/redesign/verificar-contrato.py` — nenhum `id`, `data-*` ou classe sumiu.
2. `node tests/run.js` — verde. Se algum teste de texto/cor ficar vermelho por mudança visual legítima: **não enfraquecer**; relatar ao proprietário, que decide o ajuste.
3. `node tests/regras.js <arquivos alterados>` e `--checar` — regras tocadas listadas e livro consistente.
4. Capturas antes/depois (desktop e celular, claro e escuro) com `validacao/capturar-*.js` e conferência visual.
5. **Teste funcional**, não só visual: a tela abre, os botões e abas principais respondem, popups abrem/fecham, impressão não mudou, sem erro novo no console.
6. Publicar na `teste`, esperar o deploy ficar **READY** e conferir o endereço.
7. Relatar ao proprietário: o que mudou, resultados dos testes, o que ficou pendente, link da prévia. **Só avançar com a aprovação dele.**

## Regras de segurança
- Nunca empurrar para `main`. Nunca criar deploy de produção. Nunca mexer em banco, Edge Functions, `vercel.json`, `sw.js`, `supabase-config.js`, manifests ou regras de negócio.
- Empurrar para `teste` só em avanço normal (fast-forward); se a `teste` tiver commits de outra conversa, **parar e avisar** em vez de forçar.
- A publicação nos domínios oficiais acontece **só depois da aprovação expressa**, por merge da `redesign-ui` na `main` combinado com o proprietário.

## Como desfazer uma prévia
Para voltar a `teste.vilaca.app` ao estado oficial: reapontar a `teste` para o mesmo commit da `main` (avanço/recuo combinado com o proprietário). A produção não é afetada em nenhum momento.
