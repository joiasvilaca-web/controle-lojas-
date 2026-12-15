# Fase 8 — paridade do banco de teste (14/12/2026)

Só o banco de TESTE (`mpgkvstzigeaimuynpxc`) foi mexido. Nada em produção.

## O que entrou no teste
- 45 tabelas que existiam só em produção (estrutura, SEM dados): copiloto_*, notas_fiscais, fiscal_kv, termos_ouro,
  promocoes, reforma_config/estimativas, marketing_fila/disparo_estado, meta_modelos/tarifas, credito_auditoria,
  inventario_vias_*, links_eventos, lixeira_registros, config_historico, problemas_reportados, usuarios_removidos etc.
  Todas com RLS ligado (sem política: só o gateway/service_role acessa, igual à produção). Colunas `id bigint` viraram identity.
- RLS ligado em `bkp_20261213_gestao_config_terc` (estava sem).
- Função `buscar_clientes_norm` (só service_role).
- Funções no teste, fonte fixada no commit 58166aeb: `producao-api`, `buscar-clientes`, `pendencias-api`, `inventario-vias`.
  NÃO levadas de propósito (falariam com WhatsApp/Correios/Gmail/IA): atendimento-*, disparo-*, enviar-via, reforma-api, copiloto, fiscal-api etc.
- Triggers `trg_versao_*` (R-339) e db-gateway v71.

## Resultado da E2E (212 checagens)
Antes: 4 falhas (inventario-os sem função). Agora: 0 falhas.

## Pegadinha para quem rodar a E2E em outro dia
A venda do robô fica no caixa do dia. No dia seguinte o app bloqueia nova via até fechar o caixa anterior
("Feche esse caixa antes de lançar uma via nova") — regra correta, não é defeito. Antes de rodar, feche o caixa
pendente do teste (ou grave `caixa_fech:<loja>:<dia>` = `{"fechado":true}` em `painel_ordens_kv` NO BANCO DE TESTE).

## Ainda fora do teste (decisão consciente)
Tabelas bi4cia_*, atendimento_*, crm_*, marketplace_*, bkp_* e as funções SQL de extensões (trigram etc.).
