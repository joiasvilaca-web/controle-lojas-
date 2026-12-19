-- R-383 (18/12/2026, a pedido do Felipe): as 3 vendas da Promoção estornadas em 11/12 (EC86V, EC87V, EC88V, loja_ec, cartão R$ 489,37 cada,
-- estorno feito à mão no painel) ganham a saída no Caixa no dia do cancelamento, como a regra nova. Executado em produção em 18/12.
-- Backup antes: bkp_20261218_vendas_estorno_caixa (com RLS). Não havia fechamento de caixa da loja_ec nesses dias.
create table if not exists bkp_20261218_vendas_estorno_caixa as select * from vendas_pdv where id in ('venda_69360eb31cb64','venda_95df0b5f8ebd4','venda_afe977982c6a4');
alter table bkp_20261218_vendas_estorno_caixa enable row level security;
update vendas_pdv set payload = jsonb_set(payload, '{caixaSaidaCancelamento}', to_jsonb(489.37)) || jsonb_build_object('historico', coalesce(payload->'historico','[]'::jsonb) || jsonb_build_array(jsonb_build_object('em', to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'por', 'Sistema (R-383)', 'acao', 'Saída do estorno lançada no Caixa (R$ 489,37), no dia do cancelamento, a pedido do Felipe')))
where id in ('venda_69360eb31cb64','venda_95df0b5f8ebd4','venda_afe977982c6a4') and payload->'cancelamentoDestino'->>'tipo'='estorno_gateway' and coalesce((payload->>'caixaSaidaCancelamento')::numeric,0)=0;
