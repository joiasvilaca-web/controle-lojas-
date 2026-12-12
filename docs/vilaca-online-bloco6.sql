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
