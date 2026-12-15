-- R-344: login com Google na conta da cliente. Só acrescenta; seguro rodar de novo.
alter table clientes_contas add column if not exists google_sub text unique;
alter table clientes_contas add column if not exists google_email text;
alter table clientes_contas add column if not exists google_em timestamptz;
alter table clientes_contas add column if not exists origem text not null default 'compra';
alter table clientes_contas add column if not exists provas jsonb not null default '[]';
alter table clientes_contas add column if not exists historico jsonb not null default '[]';
create table if not exists clientes_pend (
  token_hash text primary key, tipo text not null, etapa text not null,
  dados jsonb not null default '{}', conta_alvo text, tentativas int not null default 0,
  expira_em timestamptz not null, usado boolean not null default false, ip text, created_at timestamptz not null default now());
create table if not exists clientes_google_trocas (
  token_hash text primary key, ip text, created_at timestamptz not null default now());
alter table clientes_pend enable row level security;
alter table clientes_google_trocas enable row level security;
