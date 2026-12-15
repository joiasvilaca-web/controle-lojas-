# Entrega — Fase 3 (PDV)

Branch `redesign-ui`, prévia única em `https://teste.vilaca.app` (banco de TESTE). Nada em `main` nem em produção.

## Commits (um por tela)
1. `53a5c4f` Consulta de preço + `pdv.css` compartilhado
2. `7d0e913` Resumo do caixa + padrão de modal (folha inferior no celular, rodapé visível)
3. `8e40d9f` Orçamento + "Carregando orçamentos…" visível
4. `6fbaf1b` Venda (+ `?modo=reserva` e `?modo=cancelamento`, só visual)
5. `cc46538` Pedido (+ "Carregando pedidos…")

## Como foi feito
- Um arquivo novo, `pdv.css`, ligado depois do `<style>` de cada tela; toda regra começa com `html[data-ds]`, sem cor fixa e sem `!important` em `display` (teste 262 trava isso).
- Única mudança de JS: mostrar `#view-app` antes do `await loadAll()` no Orçamento, na Venda e no Pedido. Antes as telas abriam em branco até tudo carregar (teste 263).
- Nenhum contrato mudou: `docs/redesign/verificar-contrato.py` → "contrato preservado".
- Impressão, cupons e vias não foram tocados.

## Decisões aplicadas
- D4 (champagne do ouro): aplicado nos blocos que só existem com ouro (`#pagOuroItens`, `#pagNotaEntrada` → `.ne-box`). **Limitação:** a linha de pagamento em edição com OURO escolhido fica neutra, porque o ouro é reconhecido pelo NOME da forma (JS), não por algo que o CSS enxergue.
- D6: Serviço On Line (`reforma-admin.html`) fica para o Bloco 4.
- D7: status `rascunho` neutro tracejado.
- D8: 320 px sem rolagem lateral; toques de 44 px e campos de 16 px.
- Pedido: barra de ações do novo pedido fica visível no fim da tela (CSS `position:sticky`); se a caixa de solicitação de permissão abrir, a barra volta ao lugar normal. No celular ela ocupa duas linhas (4–5 botões).

## Verificação
- `node tests/run.js`: 594/594. `node tests/regras.js --checar`: Livro OK.
- 4 perfis (diretoria, gerente, vendedora, oficina) × 5 telas + reserva e cancelamento × 320/390/1300 px no servidor falso: sem estouro, sem erro de JS.
- Capturas antes/depois, claro/escuro, desktop/celular.

## Não verificável com dados de teste (D5) — conferir na prévia
Fechar caixa habilitado, caixa fechado e reabertura, código de autorização, leitor de código, janela real de impressão. Na agenda, "NaN vagas" é artefato da configuração falsa.
