# Auditoria — Fase 2 (somente leitura, 13–14/12/2026)

Nada foi alterado em produção nesta fase. Medições feitas contra `vilaca.app` (páginas públicas), `teste.vilaca.app` (telas internas) e o banco de produção (somente consultas).

## 1. Baseline medido (antes)
**Páginas do cliente (produção, navegador real, 1ª visita, sem cache):**

| Rota | 1º byte | Pronta p/ uso (DCL) | Rede parada | Requisições | Peso |
|---|---|---|---|---|---|
| `/` | 409 ms | 694 ms | 1,25 s | 27 | 760 KB |
| `/loja` | 128 ms | 232 ms | 0,9 s | 5 | 42 KB |
| `/promo` | 142 ms | 222 ms | 0,9 s | 4 | 80 KB |
| `/cliente` | 136 ms | 263 ms | 1,1 s | 16 | 77 KB |
| `/conta` | 131 ms | 262 ms | 1,0 s | 9 | 65 KB |
| `/live` | 129 ms | 261 ms | 1,0 s | 4 | 60 KB |
| `/provador` | 117 ms | 298 ms | 1,0 s | 6 | 360 KB |
| `/links` | 131 ms | 247 ms | 1,2 s | 16 | 123 KB |

Leitura: as páginas do cliente já são rápidas (< 0,3 s para ficar utilizável; < 130 KB, exceto `/provador` 360 KB e a raiz `/` 760 KB). **Não há ganho grande a buscar aqui**; o gargalo não é o cliente.
**Telas internas:** todas abrem em ≈1,5 s no teste, mas esse número é limitado por uma espera fixa do robô; para medir de verdade precisa instrumentar (ver plano, F-vel-1). Arquivos grandes: `index.html` 725 KB, `painel-ordens.html` 593 KB, `vendas.html` 442 KB, `atendimento.html` 392 KB, `reforma-admin.html` 364 KB (5,4 MB de HTML no total, 55 telas) — são carregados inteiros mesmo para abrir uma tela.
**Banco (produção):** maiores tabelas: `clientes_cadastro` 51 MB (19.981 clientes), `auditoria_log` 26 MB (30.371 linhas), `produtos_estoque` 18 MB. Rotinas agendadas: 24 jobs; o `atendimento-tick` roda a cada minuto e dois pollers geraram ~128 mil chamadas HTTP (≈4,6–6,3 ms cada — baratas, mas constantes). Consultas "listar tudo" de `produtos_estoque` já identificadas antes (≈70 mil chamadas / ≈3.900 s acumulados) continuam sendo o maior custo de dados real.

## 2. Segurança
| # | Achado | Gravidade | Situação |
|---|---|---|---|
| S1 | 5 funções SECURITY DEFINER abertas ao público | alta | **Corrigido** (R-335), produção e teste |
| S2 | Proteção contra senhas vazadas do Supabase Auth desligada | média | pendente — liga em Auth › Passwords (sem impacto nos usuários do app, que usam login próprio) |
| S3 | 78 de 141 funções com `verify_jwt=false` | informativo | revisadas por amostra: 5 webhooks usam segredo/token, ~45 usam a sessão própria (`sess_…`) no gateway. Sem proteção própria encontrada: `get-order-status`, `promo-marcos`, `online-public`, `site-public`, `vilacinha-cliente` — **são públicas de propósito** (consulta de status pelo link do cliente; `promo-marcos` exige token ≥16 caracteres). As funções `bi4cia-*`, `copiloto-*`, `termo-ouro*`, `ouro-api`, `trocar-usuario`, `treino-export` e outras ~45 não têm código no repositório principal (ficam em outro lugar) — não deu para revisar; **revisar na Fase de segurança** |
| S4 | `get-order-status` devolve nome do cliente, nota e descrição a quem tiver o id da O.S. | baixa | ids são aleatórios (`ord_` + 13 caracteres), então só vale com o link; manter, mas conferir se precisa do nome completo (LGPD) |
| S5 | Extensões `pg_net`, `unaccent`, `pg_trgm`, `fuzzystrmatch` no schema `public` | baixa | mover exige cuidado (funções usam `unaccent`); fazer só com teste |
| S6 | 280 tabelas com RLS ligado sem política | informativo | é o padrão correto (acesso só pelo servidor); nenhuma ação |
| S7 | CSP está só em modo "relatório" | média | passar a "bloqueio" exige varredura das telas (usam `unsafe-inline`/`unsafe-eval`) — fase própria |
| S8 | Backups com dados de senhas (`gestao_config_backup_senhas_*`) | média | apagar na limpeza (lista em `docs/BACKUPS-ANTIGOS-LISTA.md`) |
| S9 | Repositórios: `controle-lojas-` e `Vila-a-Studio` são PÚBLICOS | média | **varredura feita em `controle-lojas-`: nenhuma chave secreta** (só as chaves `anon`, públicas por desenho); `Vila-a-Studio` ainda não varrido |
| S10 | No ambiente de teste: usuários com nome real, tabela de backup sem RLS | baixa | só teste; limpar |

## 3. Velocidade (plano de ganho, ordenado por custo/benefício)
1. **Instrumentar** o tempo real de abertura de cada tela (marca de tempo no `iframe load` + 1ª resposta do gateway) — sem isso não dá para provar ganho.
2. Parar de carregar listas completas (`produtos_estoque`, clientes) ao abrir telas; usar busca/paginação — maior ganho no banco.
3. Cache de `gestao_config` (lido em quase toda função).
4. Dividir os 5 HTML gigantes só quando houver medição que justifique (alto risco: não vale por si só).
5. Cabeçalho de cache para JS/CSS está `max-age=0, must-revalidate` (revalida sempre) — trocar por versão no nome do arquivo + cache longo.
6. Pollers de 1–2 min: avaliar espaçar para 2–5 min onde não houver urgência (atendimento precisa de rapidez; marketing/acompanhamento não).

## 4. Design e acessibilidade
Varredura axe (WCAG A/AA, celular 390 px) nas telas do cliente: `/`, `/promo`, `/conta`, `/provador` **sem violações**; `/loja` e `/live` 1 contraste de cor baixo; `/cliente` e `/links` 1 link sem nome (provavelmente ícone sem texto). São poucas e simples de corrigir. Telas internas ainda não auditadas por axe (precisam de login de robô por tela — fazer junto da fase de design, começando pelas telas do cliente conforme combinado).

## 5. Repositórios
| Repositório | Último push | Visib. | Classificação (proposta) |
|---|---|---|---|
| controle-lojas- | hoje | pública | **vivo** — app principal |
| B.I.-4-CIA | 07/12/2026 | privada | **vivo**, projeto separado (PM) |
| canga-acessor | 14/10/2026 | privada | **vivo/separado** (Minha Agenda) |
| estoque-joalheria-app | 01/04/2026 | privada | provável **legado** |
| STUDIO-NOVO | 04/03/2026 | privada | provável **legado** |
| VILA-A-GEST-O-NOVO | 27/02/2026 | privada | provável **legado** (antecessor do Gestão) |
| JOIAS-EXPERI-NCIA | 17/02/2026 | privada | provável **legado** |
| Vila-a-Studio | 06/01/2026 | pública | provável **legado** — pública, conferir segredos |
| APP-OFICINA | 31/12/2025 | privada | provável **legado** |
| aistudio-repository-template | 12/08/2025 | pública | fork de modelo, **sem uso** |
Não abri o conteúdo dos antigos (só metadados) — a classificação é por data/nome e precisa da sua confirmação. Nenhum legado entra no escopo sem você aprovar.

## 6. Plano de execução proposto (cada fase: branch própria, teste real, relatório antes/depois, sua aprovação)
| Fase | O que | Risco | Reversão |
|---|---|---|---|
| 3 Limpeza | apagar backups >30 dias (lista pronta), tirar botões "Disponível no app" do Cadastro | baixo | backup exportado antes |
| 4 Design cliente | corrigir 4 itens axe + revisão visual das telas do cliente | baixo | branch |
| 5 Velocidade 1 | instrumentar + cache `gestao_config` + cache de assets | médio | branch/rollback Vercel |
| 6 Velocidade 2 | fim do "listar tudo" no estoque/clientes | médio-alto | branch |
| 7 Segurança (após 22h) | senha vazada, revisão das funções sem JWT, CSP em bloqueio | médio | rollback por função |
| 8 Paridade do teste | levar as 49 funções/197 tabelas ao teste para ampliar a cobertura E2E | baixo | só teste |
