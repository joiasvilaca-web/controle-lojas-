-- R-312 (13/12/2026): O.S. TERCEIRIZADA — cadastro de terceirizados, lotes de vias enviadas a eles, itens do lote, pagamentos e links.
-- Só as funções do servidor (service_role) leem/gravam; nada é público.
create table if not exists public.terceirizados (
  id text primary key,
  nome text not null,
  telefone text,
  cep text, rua text, numero text, complemento text, bairro text, cidade text, uf text,
  pix text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  criado_por text
);
create table if not exists public.terc_lotes (
  id text primary key,
  codigo text,
  terceirizado_id text not null,
  status text not null default 'aberto',          -- aberto | despachado | recebido
  criado_em timestamptz not null default now(),
  criado_por text,
  despachado_em timestamptz,
  despachado_por text,
  entrega text,                                    -- correios | maos (parte 4)
  peso_g numeric, seguro numeric, etiqueta jsonb,  -- parte 4: etiqueta dos Correios
  terc_status text not null default 'aberto',      -- lado do terceirizado: aberto | despachado
  terc_despachado_em timestamptz,
  terc_entrega text,                               -- correios (código reverso) | maos
  terc_reverso jsonb
);
create index if not exists terc_lotes_terc_idx on public.terc_lotes (terceirizado_id, status);
create table if not exists public.terc_itens (
  id text primary key,
  lote_id text not null,
  os_id text not null,                             -- id da via (ordens_servico) ou da ordem de produção (op_…)
  codigo text,
  tipo_via text not null default 'via',            -- via | op
  retorno boolean not null default false,
  texto text,
  fotos jsonb not null default '[]'::jsonb,
  obs_id text,                                     -- observação criada na via
  status_antes text,
  status text not null default 'enviado',          -- enviado | pronto | recebido
  valor numeric,                                   -- cobrado pelo terceirizado (parte 2)
  info_terc text,                                  -- informação interna que ele acrescenta (parte 2)
  pronto_em timestamptz,
  recebido_em timestamptz, recebido_por text,
  pago boolean not null default false,             -- parte 3
  pagamento_id text,
  criado_em timestamptz not null default now(),
  criado_por text
);
create index if not exists terc_itens_lote_idx on public.terc_itens (lote_id);
create index if not exists terc_itens_os_idx on public.terc_itens (os_id);
create table if not exists public.terc_pagamentos (
  id text primary key,
  terceirizado_id text not null,
  valor numeric not null,
  itens jsonb not null default '[]'::jsonb,
  pago_em timestamptz not null default now(),
  pago_por text,
  gasto_id text
);
create table if not exists public.terc_links (
  token text primary key,
  terceirizado_id text not null,
  lote_id text,
  criado_em timestamptz not null default now(),
  revogado boolean not null default false
);
create index if not exists terc_links_terc_idx on public.terc_links (terceirizado_id);
alter table public.terceirizados enable row level security;
alter table public.terc_lotes enable row level security;
alter table public.terc_itens enable row level security;
alter table public.terc_pagamentos enable row level security;
alter table public.terc_links enable row level security;
revoke all on public.terceirizados, public.terc_lotes, public.terc_itens, public.terc_pagamentos, public.terc_links from anon, authenticated;

-- R-312 (parte 2): apelido e CPF do terceirizado; limite de tentativas no "Ver meus dados"; observação da informação acrescentada por ele.
alter table public.terceirizados add column if not exists apelido text, add column if not exists cpf text;
alter table public.terc_links add column if not exists tentativas int not null default 0, add column if not exists bloqueado_ate timestamptz;
alter table public.terc_itens add column if not exists info_obs_id text;

-- 16/12: chaves que faltavam (sem elas o embed terc_lotes!inner do PostgREST falha e a lista de pagamentos vinha vazia)
do $$ begin
  if not exists (select 1 from pg_constraint where conname='terc_itens_lote_fk') then alter table public.terc_itens add constraint terc_itens_lote_fk foreign key (lote_id) references public.terc_lotes(id); end if;
  if not exists (select 1 from pg_constraint where conname='terc_lotes_terc_fk') then alter table public.terc_lotes add constraint terc_lotes_terc_fk foreign key (terceirizado_id) references public.terceirizados(id); end if;
end $$;
