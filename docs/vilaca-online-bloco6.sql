-- Vilaça On Line — BLOCO 6 (R-271): Live (vídeo + compra + fila de 5 min). Rodar DEPOIS dos blocos 1 e 4. Seguro rodar de novo.
-- Nada aqui liga nada: continua tudo atrás da chave site_config 'online'.

create table if not exists lives (
  id text primary key,                          -- live_xxx
  titulo text not null,
  plataforma text not null default 'youtube' check (plataforma in ('youtube','instagram','tiktok')),
  youtube_id text,                              -- só YouTube (vídeo embutido)
  url text,                                     -- link para assistir (Instagram/TikTok/YouTube)
  status text not null default 'rascunho' check (status in ('rascunho','ao_vivo','encerrada')),
  campanha_id text,                             -- campanha (tipo live) que guarda as peças desta live
  inicio timestamptz, fim timestamptz,
  criado_por text,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create index if not exists lives_status on lives(status);

-- Fila de compra da live: a cliente já preencheu tudo e fica parada no "Finalizar" até chegar a vez.
create table if not exists fila_compra (
  id bigserial primary key,
  item_id text not null references campanha_itens(id),
  token text not null unique,                   -- só quem entrou na fila conhece
  status text not null default 'aguardando' check (status in ('aguardando','processando','na_vez','pago','perdeu','saiu')),
  body jsonb not null default '{}'::jsonb,      -- dados do pedido (apagados quando a fila acaba para ela)
  grupo uuid, tokens jsonb,                     -- pedido reservado quando chega a vez
  vez_ate timestamptz, erro text,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create index if not exists fila_item on fila_compra(item_id, status, id);

alter table lives enable row level security;
alter table fila_compra enable row level security;

-- Pega a próxima da fila de uma peça SE houver peça livre. Quem está sendo reservada agora ("processando") já conta como ocupando uma vaga.
create or replace function public.live_pegar_proximo(p_item text) returns bigint
 language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_ci campanha_itens%rowtype; v_c campanhas%rowtype; v_id bigint; v_proc int;
begin
  select * into v_ci from campanha_itens where id = p_item for update;
  if not found then return null; end if;
  select * into v_c from campanhas where id = v_ci.campanha_id;
  if not coalesce(v_c.ativa,false) or not coalesce(v_ci.liberado,false) then return null; end if;
  -- reserva que travou no meio (servidor caiu): volta para a fila depois de 3 min
  update fila_compra set status = 'aguardando', updated_at = now() where item_id = p_item and status = 'processando' and updated_at < now() - interval '3 minutes';
  select count(*) into v_proc from fila_compra where item_id = p_item and status = 'processando';
  if v_ci.quantidade - v_ci.vendidos - v_proc < 1 then return null; end if;
  select id into v_id from fila_compra where item_id = p_item and status = 'aguardando' order by id limit 1 for update skip locked;
  if v_id is null then return null; end if;
  update fila_compra set status = 'processando', updated_at = now() where id = v_id;
  return v_id;
end $function$;

revoke execute on function public.live_pegar_proximo(text) from public, anon, authenticated;

-- CORREÇÃO do bloco 4 (a reserva da campanha não pode ficar com quantidade 0): reaplica as duas funções. Seguro rodar de novo.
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
