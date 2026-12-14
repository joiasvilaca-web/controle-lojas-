
## 7. Medição por tela (14/12, logado, ambiente de teste) — base da Fase 5
Cada tela abre com 13–49 requisições; 7–32 delas são revalidações de JS/CSS (304) e 5–16 são chamadas de dados. No PDV, 9 das chamadas são páginas de `produtos_estoque` **em fila** (1.000 linhas cada). A Fase 5 (R-338) pede as páginas juntas. Não mexi no cache de JS/CSS: deixar JS por mais tempo no navegador faria a equipe rodar código velho logo após cada publicação; só vale com nome de arquivo versionado (fase própria). `gestao_config` é 1 chamada por tela (barata), não vale cache agora.
