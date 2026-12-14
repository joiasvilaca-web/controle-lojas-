# Fluxos críticos — não podem quebrar

Cada fluxo abaixo tem teste ponta a ponta em `tests/e2e/` (rodam só no ambiente de TESTE `teste.vilaca.app`; a trava de segurança recusa rodar fora dele e bloqueia WhatsApp, pagamento, Correios e IA).

| Fluxo | Teste | Status no teste |
|---|---|---|
| Login, sessão, menu por nível (diretoria/gerente/vendedora/oficina), sair | `01-acesso` | completo |
| Todas as telas dos cards abrem sem erro | `02-telas` | completo (achado: `inventario-os.html` no teste) |
| Venda: validações, cliente, item, pagamento, nota, lista | `03-venda` | completo |
| Caixa: conferência do dia | `04` (caixa) | completo |
| Orçamento: validações e salvar | `04` (orçamento) | completo |
| Pedido/O.S.: validações, cliente, item, serviço, vaga | `04` (pedido) | até a porta (gravar falha no teste: funções ausentes) |
| Páginas do cliente: loja, promo, cliente, conta, live, provador, links | `05-paginas-publicas` | abrem sem erro |
| Segurança do banco (R-335) | regressão 246 | completo |

## Ainda não cobertos (precisam das funções que faltam no teste)
Pagamento on line (Mercado Pago/Pix), etiqueta Correios, disparo WhatsApp/SMBOT, emissão fiscal, checkout da loja até a confirmação, estoque/transferências/inventário, app do cliente logado. Hoje o teste não tem 49 das ~80 Edge Functions e ~197 tabelas da produção — a paridade do teste é a primeira pendência para ampliar a cobertura.

## Como rodar
Ver `tests/e2e/LEIA-ME.md`.
