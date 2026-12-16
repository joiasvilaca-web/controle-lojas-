# Entrega — Redesign Bloco 4 (ADM) · branch `redesign-ui` · prévia `teste.vilaca.app`

Autorização: Felipe, 16/12/2026 ("AUTORIZADO."), só Bloco 4, só branch `redesign-ui` e ambiente de teste. `main` e produção NÃO foram tocados.

## Commits (ordem; cada um reverte sozinho com `git revert`)
| # | Etapa |
|---|---|
| 86f459c | 0 — base `adm-base.css` + teste-guarda 264 |
| 8ea37e7 | 1c — Código de autorização (visual em `pdv.css`) |
| 95db04a | 1a — Ordem de produção (visual) |
| 7325fce | 1b — Ordem de produção: "Carregando…" (+teste 265) |
| 9810190 | 2 — Controle de horas e Ficha da loja |
| 34f50a1 | 3 — Inventário e Inventário de O.S. |
| 372bd94 | 4a — Gastos e Conciliação (visual) |
| 8d9b529 | 4b — Conciliação: "Carregando conciliação…" (+teste 265) |
| 8518b47 | 5a — O.S. Terceirizada e Produtos do App (visual, 320 px) |
| 7ec89c7 | 5b — O.S. Terceirizada: botões desativados até o init (+teste 265) |
| 999cc4c | 6a — Marketing (visual) |
| cb9345f | 6b — Marketing: "Carregando mala direta…" (+teste 265) |
| 036fb27 | 7 — Fábrica / Kardex (+teste 266) |
| 7d1fde5 | 8 — Transferências (+teste 267, cores de loja preservadas) |
| 73f6653 | **9a — Serviço On Line volta do PDV para o ADM (commit isolado de lógica; R-073 alterada; testes 85/121 ajustados, novo 268)** |
| a1a886c | 9b — Serviço On Line visual (tokens `--t-cat-*`, +teste 269) |

Rollback por tela: remover os dois `<link>` da tela (`adm-base.css` + `adm-<tela>.css`). Rollback do Serviço On Line: `git revert 73f6653`.

## Testes
- Suíte completa `node tests/run.js`: **605/605**. `node tests/regras.js --checar`: Livro OK. Contrato (`verificar-contrato.py`): preservado.
- Novos: 264 (guarda CSS + sem estouro a 320/360/390 px, claro e escuro), 265 (4 correções de carregamento), 266 (Kardex), 267 (cores de loja), 268 (tela: card no ADM e não no PDV; falha no código antigo), 269 (cores de categoria).
- Capturas "depois" de 14 telas × claro/escuro × desktop/celular/320 × rico/carregando/vazio/erro: sem estouro horizontal e sem erro de JavaScript.
- Testes verdes não provam sozinhos a preservação: conferidos também por diff (só CSS novo + 4 trechos de carregamento + mudança aprovada do Serviço On Line em `index.html`), contrato e capturas.

## Mudanças que NÃO são só visual (todas aprovadas)
1. Serviço On Line: PDV → ADM (`index.html`: submódulo, permissão `reforma` em `subCaixaPermitidos`, cartão, selo, atalho antigo, textos; `ajuda-conteudo.js`; `REGRAS.md` R-073).
2. Quatro "Carregando…": Ordem de produção, Conciliação, Marketing (Mala direta), O.S. Terceirizada (botões desativados até o `init`, também liberam no erro).

## Preservado (confirmado)
Regras de negócio, permissões (mesmas chaves), integrações, APIs/contratos, banco, impressão, WhatsApp (testes 14 e os 9 de Marketing verdes), cores fixas das lojas em Transferências, os 4 registros do ponto (entrada, almoço saída, almoço volta, saída), textos em caixa alta.

## Pendências e limitações (sem esconder)
- **Não existe "Café"** no Controle de horas (são 4 registros); mantido assim.
- Cores das lojas em Transferências (mapa fixo) diferem do cadastro (ex.: JN verde no cadastro); evolução a decidir à parte.
- Telas que parecem "vazias" quando a chamada falha (Transferências, Código, Marketing, Ficha, Gastos, Conciliação) e textos "Invalid Date" / "undefined dia(s)" / "recusa ()": só registrados, não corrigidos.
- Fábrica e Controle de horas ficam em "Carregando…" se a resposta vier sem `perm`/`user` (registrado).
- Vendedora enxerga Gastos/Conciliação (regra de 4/11): confirmar com o Felipe.
- Estados não capturáveis aqui: câmera, impressão, etiquetas da Loja On Line, Transferência finalizada.
- Kardex: quantidade positiva em verde/negativa em vermelho por CSS (sem sinal "+" escrito: exigiria mexer no JS).
- Não conferi os perfis vendedora/gerente/oficina em todas as telas ao vivo; o gate responsivo foi por teste 264 + capturas (diretoria).
- Suíte completa rodada em marcos (passos 1, final), não a cada commit; testes por tela a cada commit.
- Serviço On Line no ADM: o aviso (bolinha) do cartão foi reapontado para o grupo ADM; conferido por teste estático e de tela, mas sem dado real de pedidos.
