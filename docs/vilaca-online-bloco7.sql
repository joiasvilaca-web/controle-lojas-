-- Vilaça On Line, bloco 7 (R-272): agenda da fábrica "E-commerce" + envio. Rodar DEPOIS dos blocos 1, 4, 5 e 6.
-- Sem tabela nova. Uma função que cria a via de Pedido na 1ª data livre (sem deixar dois pagamentos pegarem o mesmo dia),
-- o balde privado das notas e o token interno que liga o online-api ao online-checkout / ao pg_cron.

-- 1) cria a via E-commerce no 1º dia livre. Idempotente: se o pedido on line já tem via, devolve a mesma.
--    Regra: no máximo p_max do tipo E-commerce por dia (1) E o dia ainda tem vaga no grupo da agenda (p_grupo_max, soma de todos os tipos do grupo).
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
    select coalesce(sum(coalesce((payload->>'vagas')::int, 1)) filter (where payload->>'serviceTypeId' = p_tipo), 0),
           coalesce(sum(coalesce((payload->>'vagas')::int, 1)) filter (where payload->>'serviceTypeId' = any(p_tipos_grupo)), 0)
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

-- 1b) garante o tipo de ordem "E-commerce" no cadastro (Produto › Tipos de ordem), sem sobrescrever a configuração inteira
create or replace function public.online_garantir_tipo_ecommerce(p_grupo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_tipo jsonb;
begin
  update gestao_config
     set payload = jsonb_set(payload, '{tiposServico}',
         coalesce(payload->'tiposServico', '[]'::jsonb) ||
         jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id','st_ecommerce','nome','E-COMMERCE','prazoMinimoDias',10,'maxPorDia',1,'grupoId', nullif(p_grupo,''),'soOnline',true))))
   where id = 'config'
     and not exists (select 1 from jsonb_array_elements(coalesce(payload->'tiposServico','[]'::jsonb)) e where e->>'id' = 'st_ecommerce');
  select e into v_tipo from gestao_config g, jsonb_array_elements(coalesce(g.payload->'tiposServico','[]'::jsonb)) e where g.id='config' and e->>'id'='st_ecommerce';
  return v_tipo;
end $$;
revoke all on function public.online_garantir_tipo_ecommerce(text) from public, anon, authenticated;

-- 2) balde privado das notas fiscais (o da Promoção já existe; aqui só garante)
insert into storage.buckets (id, name, public) values ('promo-notas', 'promo-notas', false) on conflict (id) do nothing;

-- 3) token interno (só no banco; nunca no repositório) para o pg_cron e para o online-api chamar o online-checkout
insert into site_segredos (chave, valor) values ('online_cron_token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
  on conflict (chave) do nothing;

-- 4) (opcional, Felipe cola depois de ligar) rotina a cada 30 min: rastreio dos Correios + novas tentativas da agenda da fábrica.
-- Troque <PROJETO> pelo id do projeto e <TOKEN> pelo valor de: select valor from site_segredos where chave='online_cron_token';
-- select cron.schedule('online-rastrear', '*/30 * * * *', $$ select net.http_post(url:='https://<PROJETO>.supabase.co/functions/v1/online-api', headers:='{"Content-Type":"application/json","x-cron-token":"<TOKEN>"}'::jsonb, body:='{"op":"cronRastrear"}'::jsonb) $$);
