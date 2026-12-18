-- R-380 (18/12/2026): aplicado em produção (wxiokmqnjtgbejgoepch). Não apaga nada.
-- 1) Tabelas de backup bkp_* ficam com RLS ligado (só o servidor, com service_role, lê).
do $$ declare r record; begin
for r in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
         where n.nspname='public' and c.relkind='r' and not c.relrowsecurity and c.relname like 'bkp\_%' loop
  execute format('alter table public.%I enable row level security', r.relname);
end loop; end $$;
-- 2) As 2 políticas antigas de dp_registros (anon, USING true) passam a valer só para service_role (sem efeito prático; anon não tem grant).
alter policy "anon pode ler um registro pelo id (confirmacao de leitura)" on public.dp_registros to service_role;
alter policy "anon pode atualizar um registro pelo id (confirmacao de leitura" on public.dp_registros to service_role;
