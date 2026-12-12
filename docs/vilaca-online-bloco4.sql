-- Vilaça On Line — BLOCO 4 (R-269): sacola e pagamento com várias peças. Rodar DEPOIS do bloco 1. Seguro rodar de novo.
alter table site_pedidos add column if not exists canal text;
alter table site_pedidos add column if not exists conta_id text;
alter table site_pedidos add column if not exists campanha_id text;
alter table site_pedidos add column if not exists origem_link text;
create index if not exists site_pedidos_online_grupo on site_pedidos (grupo) where origem = 'online';

alter table estoque_reservas drop constraint if exists estoque_reservas_origem_tipo_check;
alter table estoque_reservas add constraint estoque_reservas_origem_tipo_check
  check (origem_tipo in ('os','transf','reserva','promo','campanha','online'));

-- Reserva TUDO OU NADA de uma sacola (1 pedido por loja). Qualquer falta desfaz tudo (exception = rollback).
-- p_pedidos: [{loja_id, itens:[{produtoId,nome,preco,precoCheio,quantidade,campanhaItemId,entrega}], subtotal, frete, total, envio}]
create or replace function public.online_reservar(p_grupo uuid, p_cliente jsonb, p_minutos integer, p_pedidos jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare
  ped jsonb; it jsonb; v_ped site_pedidos%rowtype; v_q int; v_saldo numeric; v_res numeric; v_ci campanha_itens%rowtype; v_c campanhas%rowtype;
  v_cpf text := regexp_replace(coalesce(p_cliente->>'cpf',''), '\D', '', 'g'); v_usados int; v_out jsonb := '[]'::jsonb; v_camp text;
  v_exp text := to_char((now() + make_interval(mins => p_minutos)) at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"');
begin
  for ped in select * from jsonb_array_elements(p_pedidos) loop
    v_camp := null;
    insert into site_pedidos (grupo, loja_id, status, cliente, itens, subtotal, frete, desconto, total, pagamento, envio, historico, origem, canal)
    values (p_grupo, ped->>'loja_id', 'reservado', p_cliente, ped->'itens', (ped->>'subtotal')::numeric, (ped->>'frete')::numeric, 0, (ped->>'total')::numeric,
            jsonb_build_object('expiraEm', v_exp), ped->'envio',
            jsonb_build_array(jsonb_build_object('em', now(), 'acao', 'Reservado na sacola on line (' || p_minutos || ' min para pagar)')), 'online', 'loja')
    returning * into v_ped;
    for it in select * from jsonb_array_elements(ped->'itens') loop
      v_q := greatest(coalesce((it->>'quantidade')::int,1),1);
      if coalesce(it->>'campanhaItemId','') <> '' then
        select * into v_ci from campanha_itens where id = it->>'campanhaItemId' for update;
        select * into v_c from campanhas where id = v_ci.campanha_id;
        if v_ci.id is null or not coalesce(v_c.ativa,false) or (v_c.fim is not null and v_c.fim < now()) or not coalesce(v_ci.liberado,false) then raise exception 'ERRO:A campanha desta peça terminou.'; end if;
        if v_ci.quantidade - v_ci.vendidos < v_q then raise exception 'ERRO:Restam só % peça(s) na campanha de "%".', greatest(v_ci.quantidade - v_ci.vendidos,0), v_ci.nome; end if;
        if coalesce(v_ci.limite_cpf,0) > 0 then
          select coalesce(sum(greatest(coalesce((x->>'quantidade')::int,1),1)),0) into v_usados
            from site_pedidos s, jsonb_array_elements(s.itens) x
           where s.origem = 'online' and s.status not in ('expirado','cancelado') and s.id <> v_ped.id and s.cliente->>'cpf' = p_cliente->>'cpf' and x->>'campanhaItemId' = v_ci.id;
          if v_usados + v_q > v_ci.limite_cpf then raise exception 'ERRO:O limite é de % peça(s) por CPF em "%".', v_ci.limite_cpf, v_ci.nome; end if;
        end if;
        update campanha_itens set vendidos = vendidos + v_q where id = v_ci.id;
        -- a peça sai da reserva da campanha e passa para a reserva do pedido (o estoque seguro não muda)
        update estoque_reservas set quantidade = quantidade - v_q, updated_at = now() where id = v_ci.reserva_id and status = 'ativa' and quantidade > v_q;
        if not found then   -- acabou a reserva da campanha (a última peça passa para o pedido): a tabela não aceita quantidade 0
          update estoque_reservas set status = 'liberada', updated_at = now() where id = v_ci.reserva_id and status = 'ativa';
        end if;
        insert into estoque_reservas (produto_id, loja_id, quantidade, origem_tipo, origem_id, status, usuario, observacao)
        values (v_ci.produto_id, ped->>'loja_id', v_q, 'online', v_ped.id::text, 'ativa', 'VILAÇA ON LINE', 'Sacola on line #' || v_ped.numero || ' (campanha)');
        v_camp := v_ci.campanha_id;
      elsif coalesce(it->>'entrega','estoque') = 'estoque' then
        select coalesce((payload->'estoquePorLoja'->>(ped->>'loja_id'))::numeric, 0) into v_saldo from produtos_estoque where id = it->>'produtoId' for update;
        select coalesce(sum(quantidade),0) into v_res from estoque_reservas where produto_id = it->>'produtoId' and loja_id = ped->>'loja_id' and status = 'ativa';
        if coalesce(v_saldo,0) - v_res < v_q then raise exception 'ERRO:A peça "%" acabou de esgotar nesta loja.', it->>'nome'; end if;
        insert into estoque_reservas (produto_id, loja_id, quantidade, origem_tipo, origem_id, status, usuario, observacao)
        values (it->>'produtoId', ped->>'loja_id', v_q, 'online', v_ped.id::text, 'ativa', 'VILAÇA ON LINE', 'Sacola on line #' || v_ped.numero);
      end if;   -- 'producao': feita sob encomenda, não segura estoque
    end loop;
    if v_camp is not null then update site_pedidos set campanha_id = v_camp where id = v_ped.id; end if;
    v_out := v_out || jsonb_build_object('id', v_ped.id, 'numero', v_ped.numero, 'token', v_ped.token, 'loja_id', v_ped.loja_id);
  end loop;
  return jsonb_build_object('ok', true, 'grupo', p_grupo, 'expiraEm', v_exp, 'pedidos', v_out);
end $function$;

-- Solta um pedido on line (expirou/cancelou): libera a reserva, devolve a peça à campanha (se ainda ativa) e muda o status.
create or replace function public.online_liberar(p_pedido uuid, p_status text)
 returns boolean language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_ped site_pedidos%rowtype; it jsonb; v_ci campanha_itens%rowtype; v_c campanhas%rowtype; v_q int;
begin
  select * into v_ped from site_pedidos where id = p_pedido and origem = 'online' and status in ('reservado','aguardando_pagamento') for update;
  if not found then return false; end if;
  for it in select * from jsonb_array_elements(v_ped.itens) loop
    if coalesce(it->>'campanhaItemId','') <> '' then
      v_q := greatest(coalesce((it->>'quantidade')::int,1),1);
      select * into v_ci from campanha_itens where id = it->>'campanhaItemId' for update;
      if v_ci.id is not null then
        update campanha_itens set vendidos = greatest(vendidos - v_q, 0) where id = v_ci.id;
        select * into v_c from campanhas where id = v_ci.campanha_id;
        if coalesce(v_c.ativa,false) then
          update estoque_reservas set quantidade = quantidade + v_q, updated_at = now() where id = v_ci.reserva_id and status = 'ativa';
          if not found then update estoque_reservas set status = 'ativa', quantidade = v_q, updated_at = now() where id = v_ci.reserva_id and status = 'liberada'; end if;
        end if;
      end if;
    end if;
  end loop;
  update estoque_reservas set status = 'liberada', updated_at = now() where origem_tipo = 'online' and origem_id = v_ped.id::text and status = 'ativa';
  update site_pedidos set status = p_status, updated_at = now(),
    historico = historico || jsonb_build_array(jsonb_build_object('em', now(), 'por', 'SISTEMA', 'acao', 'Pedido ' || p_status || ' — peças liberadas')) where id = v_ped.id;
  return true;
end $function$;
