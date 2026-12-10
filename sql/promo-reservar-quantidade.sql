-- R-239 (10/12/2026): a Promoção aceita de 1 a 5 peças por pedido (frete único). Limite por CPF e "esgotado" passam a contar PEÇAS, e a reserva de estoque guarda a quantidade.
drop function if exists public.promo_reservar(text, text, text, integer, integer, jsonb);
create or replace function public.promo_reservar(p_promo_id text, p_loja_id text, p_cpf text, p_limite_cpf integer, p_minutos integer, p_pedido jsonb, p_qtd integer default 1)
 returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare
  v_promo promocoes%rowtype; v_saldo numeric; v_res_loja numeric; v_usados int; v_cpf int; v_ped site_pedidos%rowtype; v_q int := greatest(coalesce(p_qtd,1),1);
begin
  select * into v_promo from promocoes where id = p_promo_id for update;
  if not found or not v_promo.ativa then return jsonb_build_object('erro','A promoção não está ativa.'); end if;
  if v_promo.fim is not null and v_promo.fim < now() then return jsonb_build_object('erro','A promoção terminou.'); end if;
  update site_pedidos set status = 'expirado', updated_at = now()
   where origem = 'promo' and status in ('reservado','aguardando_pagamento') and (pagamento->>'expiraEm')::timestamptz < now();
  update estoque_reservas r set status = 'liberada', updated_at = now()
   where r.origem_tipo = 'promo' and r.status = 'ativa' and exists (select 1 from site_pedidos s where s.id::text = r.origem_id and s.status = 'expirado');
  select coalesce(sum(greatest(coalesce((itens->0->>'quantidade')::int,1),1)),0) into v_usados from site_pedidos where origem = 'promo' and itens->0->>'promoId' = p_promo_id and status not in ('expirado','cancelado');
  if v_usados >= v_promo.quantidade_total then return jsonb_build_object('erro','Esgotado.'); end if;
  if v_usados + v_q > v_promo.quantidade_total then return jsonb_build_object('erro','Restam só ' || (v_promo.quantidade_total - v_usados) || ' peça(s) na promoção.'); end if;
  if p_limite_cpf > 0 then
    select coalesce(sum(greatest(coalesce((itens->0->>'quantidade')::int,1),1)),0) into v_cpf from site_pedidos where origem = 'promo' and itens->0->>'promoId' = p_promo_id and status not in ('expirado','cancelado') and cliente->>'cpf' = p_cpf;
    if v_cpf + v_q > p_limite_cpf then return jsonb_build_object('erro','O limite é de ' || p_limite_cpf || ' peça(s) por CPF nesta promoção.'); end if;
  end if;
  select coalesce((payload->'estoquePorLoja'->>p_loja_id)::numeric, 0) into v_saldo from produtos_estoque where id = v_promo.produto_id for update;
  select coalesce(sum(quantidade), 0) into v_res_loja from estoque_reservas where produto_id = v_promo.produto_id and loja_id = p_loja_id and status = 'ativa';
  if coalesce(v_saldo,0) - v_res_loja < v_q then return jsonb_build_object('erro', case when v_q > 1 then 'Esta loja não tem ' || v_q || ' peças.' else 'Esta loja não tem mais a peça.' end); end if;
  insert into site_pedidos (grupo, loja_id, status, cliente, itens, subtotal, frete, desconto, total, pagamento, envio, historico, origem)
  values (gen_random_uuid(), p_loja_id, 'reservado', p_pedido->'cliente', p_pedido->'itens', (p_pedido->>'subtotal')::numeric, (p_pedido->>'frete')::numeric, 0, (p_pedido->>'total')::numeric,
          jsonb_build_object('expiraEm', to_char((now() + make_interval(mins => p_minutos)) at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"')), p_pedido->'envio',
          jsonb_build_array(jsonb_build_object('em', now(), 'acao', 'Reservado (' || p_minutos || ' min para pagar)' || case when v_q > 1 then ' — ' || v_q || ' peças' else '' end)), 'promo')
  returning * into v_ped;
  insert into estoque_reservas (produto_id, loja_id, quantidade, origem_tipo, origem_id, status, usuario, observacao)
  values (v_promo.produto_id, p_loja_id, v_q, 'promo', v_ped.id::text, 'ativa', 'PROMOÇÃO ONLINE', 'Reserva da promoção #' || v_ped.numero);
  return jsonb_build_object('ok', true, 'id', v_ped.id, 'numero', v_ped.numero, 'token', v_ped.token, 'expiraEm', v_ped.pagamento->>'expiraEm');
end $function$;
