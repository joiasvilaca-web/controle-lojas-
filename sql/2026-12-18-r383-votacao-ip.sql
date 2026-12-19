-- R-383 (18/12/2026): votação de cores limitada por rede. Executado em produção em 18/12 (backup antes: bkp_20261218_votacao_cores, com RLS).
create table if not exists bkp_20261218_votacao_cores as select * from votacao_cores;
alter table bkp_20261218_votacao_cores enable row level security;
alter table votacao_cores add column if not exists ip_hash text;
