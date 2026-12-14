-- R-345 (idempotente): cadastro do terceirizado por link
alter table terceirizados add column if not exists origem text;
create table if not exists terc_cadastro_links (
  token_hash text primary key,
  criado_por text,
  criado_em timestamptz default now(),
  expira_em timestamptz not null,
  usado boolean not null default false,
  usado_em timestamptz,
  terceirizado_id text,
  tentativas int not null default 0
);
alter table terc_cadastro_links enable row level security;
alter table terc_cadastro_links add column if not exists apelido text;
