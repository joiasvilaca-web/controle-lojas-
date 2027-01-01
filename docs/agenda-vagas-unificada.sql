-- R-420 (01/01/2027, Felipe): Loja On Line na mesma conta de vagas da agenda normal. Rodar antes de publicar o online-checkout.
-- Vagas que uma via ocupa nos tipos informados: `vagasTipo` (Nova venda, R-419) ou, nas vias sem ele, tudo no tipo da via.
create or replace function public.agenda_vagas_via(p jsonb, p_tipos text[])
returns int language sql immutable set search_path = public as $$
  select case when jsonb_typeof(p->'vagasTipo') = 'object' and p->'vagasTipo' <> '{}'::jsonb
    then (select coalesce(sum(case when e.value ~ '^[0-9]{1,4}(\.[0-9]+)?$' then e.value::numeric else 0 end), 0)::int from jsonb_each_text(p->'vagasTipo') e where e.key = any(p_tipos))
    when p->>'serviceTypeId' = any(p_tipos) then coalesce(nullif(case when p->>'vagas' ~ '^[0-9]{1,4}$' then (p->>'vagas')::int end, 0), 1) else 0 end
$$;
revoke all on function public.agenda_vagas_via(jsonb, text[]) from public, anon, authenticated;

create or replace function public.online_criar_via_fabrica(p_id text, p_payload jsonb, p_tipo text, p_max int, p_tipos_grupo text[], p_max_grupo int, p_dias date[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ped text := p_payload->>'onlinePedidoId';
  v_ja record; v_dia date; v_proprio int; v_grupo int; v_pl jsonb;
begin
  if v_ped is null or v_ped = '' then raise exception 'pedido on line obrigatório'; end if;
  perform pg_advisory_xact_lock(hashtext('online_via_fabrica'));
  select id, payload->>'data' as d into v_ja from ordens_servico where payload->>'onlinePedidoId' = v_ped limit 1;
  if found then return jsonb_build_object('id', v_ja.id, 'data', v_ja.d, 'ja', true); end if;
  foreach v_dia in array p_dias loop
    select coalesce(sum(agenda_vagas_via(payload, array[p_tipo])), 0),
           coalesce(sum(agenda_vagas_via(payload, p_tipos_grupo)), 0)
      into v_proprio, v_grupo
      from ordens_servico
     where payload->>'data' = v_dia::text
       and payload->>'status' in ('aguardando','enviado_fabrica','em_producao','pendencia');
    if v_proprio + 1 <= p_max and v_grupo + 1 <= p_max_grupo then
      v_pl := p_payload || jsonb_build_object('data', v_dia::text, 'id', p_id);
      insert into ordens_servico(id, payload) values (p_id, v_pl);
      return jsonb_build_object('id', p_id, 'data', v_dia::text, 'ja', false);
    end if;
  end loop;
  raise exception 'sem data livre nos próximos dias';
end $$;
revoke all on function public.online_criar_via_fabrica(text, jsonb, text, int, text[], int, date[]) from public, anon, authenticated;

