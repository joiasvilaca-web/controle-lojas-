-- 29/11 (REGRAS.md R-130/R-131): foto diária das configurações + vigia das chaves essenciais.
-- Aplicar no Supabase (projeto wxiokmqnjtgbejgoepch). Cria: tabela config_historico, função config_vigia(), cron config-vigia-diario.
create table if not exists config_historico (
  id bigserial primary key,
  em timestamptz not null default now(),
  payload jsonb not null
);
alter table config_historico enable row level security;
revoke all on config_historico from anon, authenticated, public;

create or replace function config_vigia() returns text
language plpgsql security definer set search_path = public as $$
declare p jsonb; faltam text[] := '{}'; k text; minimo int; ultimo jsonb; mudou text[] := '{}';
  essenciais jsonb := '{"lojas":1,"users":1,"funcionarios":1,"formasPagamento":1,"statusOrcamento":1,"tiposServico":1,"fator":1,"viaSequences":1,"impressao":1,"orcamentoAcoes":1,"posVendaAuto":1,"mensagens":1}';
begin
  select payload into p from gestao_config where id = 'config';
  if p is null then
    insert into problemas_reportados(usuario,nivel,tela,texto,tipo) values('VIGIA','sistema','gestao_config','Configuração principal (gestao_config id=config) não encontrada!','problema');
    return 'sem config';
  end if;
  for k, minimo in select key, value::int from jsonb_each_text(essenciais) loop
    if not (p ? k) then faltam := faltam || (k || ' (sumiu)');
    elsif jsonb_typeof(p->k) = 'array' and jsonb_array_length(p->k) < minimo then faltam := faltam || (k || ' (vazio)');
    elsif jsonb_typeof(p->k) = 'object' and (select count(*) from jsonb_object_keys(p->k)) < minimo then faltam := faltam || (k || ' (vazio)');
    end if;
  end loop;
  insert into config_historico(payload)
  values (jsonb_set(p, '{users}', coalesce((select jsonb_agg(u - 'senha' - 'senhaHash' - 'sessoes') from jsonb_array_elements(p->'users') u), '[]'::jsonb)));
  select payload into ultimo from config_historico order by id desc offset 1 limit 1;
  if ultimo is not null then
    select coalesce(array_agg(e.key), '{}') into mudou from jsonb_each(p) e
     where e.key not in ('users','viaSequences') and (ultimo->e.key) is distinct from e.value;
  end if;
  delete from config_historico where em < now() - interval '90 days';
  if coalesce(array_length(faltam, 1), 0) > 0 then
    insert into problemas_reportados(usuario,nivel,tela,texto,tipo,contexto)
    values('VIGIA','sistema','gestao_config','Configuração essencial vazia ou apagada: ' || array_to_string(faltam, ', ') || '. Restaurar de config_historico.','problema', jsonb_build_object('faltam', to_jsonb(faltam)));
  end if;
  return 'faltam=' || array_to_string(faltam, ',') || ' mudaram=' || array_to_string(mudou, ',');
end $$;
revoke execute on function config_vigia() from public, anon, authenticated;

select cron.schedule('config-vigia-diario', '27 6 * * *', $$select config_vigia()$$);
