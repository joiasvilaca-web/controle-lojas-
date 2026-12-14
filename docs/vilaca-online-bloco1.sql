-- VILAÇA ON LINE — bloco 1 (campanha sobre o produto). Pode rodar mais de uma vez sem estragar nada.
-- Cole em https://supabase.com/dashboard/project/wxiokmqnjtgbejgoepch/sql/new e aperte Run.
-- Nada aqui liga nada: a chave site_config 'online' nasce DESLIGADA (ligada=false, painel=false).

-- 1) Campanha (promoção / live) por cima do produto. O cadastro do produto nunca muda.
create table if not exists campanhas (
  id text primary key,                          -- camp_xxx
  tipo text not null check (tipo in ('promocao','live')),
  nome text not null,
  live_id text,                                 -- bloco 6
  duracao_min int,                              -- tempo ativo digitado no cadastro (vazio = até encerrar à mão)
  inicio timestamptz, fim timestamptz,          -- preenchidos ao ativar
  tolerancia_min int not null default 0,        -- tempo extra depois do fim
  reserva_min int not null default 15,          -- 15 promoção · 5 live
  fila boolean not null default false,          -- live: fila de compra (bloco 6)
  ativa boolean not null default false,
  encerrada_em timestamptz,
  criado_por text,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create table if not exists campanha_itens (
  id text primary key,                          -- ci_xxx
  campanha_id text not null references campanhas(id),
  produto_id text,                              -- null = item avulso criado na live (bloco 6)
  codigo_curto text,
  nome text not null, descricao text, midias jsonb default '[]',
  preco_cheio numeric, preco_venda numeric not null check (preco_venda > 0),
  quantidade int not null check (quantidade > 0), vendidos int not null default 0,
  loja_id text not null,                        -- de qual loja sai
  limite_cpf int default 0,
  liberado boolean not null default true, liberado_em timestamptz,
  reserva_id bigint,                            -- linha em estoque_reservas que segura a quantidade
  ordem int default 0, created_at timestamptz default now()
);
create index if not exists campanha_itens_camp on campanha_itens(campanha_id);
create index if not exists campanha_itens_prod on campanha_itens(produto_id);
create index if not exists campanhas_ativa on campanhas(ativa) where ativa;

-- 2) A reserva de estoque passa a aceitar a origem 'campanha' (só acrescenta um valor; as linhas atuais continuam válidas).
alter table estoque_reservas drop constraint if exists estoque_reservas_origem_tipo_check;
alter table estoque_reservas add constraint estoque_reservas_origem_tipo_check
  check (origem_tipo = any (array['os','transf','reserva','promo','campanha']));

-- 3) Segurança: RLS ligado e sem política (só as funções do servidor leem e gravam).
alter table campanhas enable row level security;
alter table campanha_itens enable row level security;

-- 4) Chave geral, DESLIGADA.
insert into site_config (id, payload) values ('online', '{"ligada": false, "painel": false}'::jsonb) on conflict (id) do nothing;
