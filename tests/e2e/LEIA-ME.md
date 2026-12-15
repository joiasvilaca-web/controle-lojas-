# Testes ponta a ponta (E2E)

Rodam num navegador real (Playwright + Chrome) contra o ambiente de TESTE.

```
export ROBO_SENHA='<senha dos usuários ROBO no teste>'   # nunca vai para o repositório
npm i --prefix /tmp/vendor @supabase/supabase-js@2.119.0 jsbarcode@3.11.6 qrcode-generator@1.4.4 pdf-lib@1.17.1 pdfjs-dist@3.11.174 xlsx@0.18.5   # só se o ambiente bloquear CDN
node tests/e2e/run.js          # todos
node tests/e2e/run.js 03       # só os que começam com 03
```
Variáveis: `E2E_BASE` (padrão https://teste.vilaca.app), `VENDOR_DIR` (padrão /tmp/vendor/node_modules).
Trava: recusa rodar se a página não for de teste/treino e o banco não for o de teste; bloqueia e simula chamadas a WhatsApp, pagamento, Correios e IA. O relatório sai em `relatorio*.json` (ignorado no git).

> Caixa: se a E2E rodar em outro dia, feche antes o caixa do dia anterior no teste (ver docs/FASE8-TESTE.md).
