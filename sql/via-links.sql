-- R-311 (13/12/2026): links da via para fábrica terceirizada. Só as funções do servidor (service_role) leem/gravam.
create table if not exists public.via_links (
  token text primary key,
  os_id text not null,
  criado_por text,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  revogado boolean not null default false
);
create index if not exists via_links_os_idx on public.via_links (os_id);
alter table public.via_links enable row level security;
revoke all on public.via_links from anon, authenticated;
