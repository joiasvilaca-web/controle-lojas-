-- Vilaça On Line — BLOCO 5 (R-270): conta da cliente (entrada por código, sem senha guardada). Rodar DEPOIS dos blocos 1 e 4. Seguro rodar de novo.
create table if not exists clientes_contas (
  id text primary key,                 -- 'ct_' + CPF
  cliente_id text,                     -- clientes_cadastro.id (quando houver)
  cpf text unique not null, nome text, telefone text not null, email text,
  favoritos jsonb not null default '[]', created_at timestamptz not null default now(), ultimo_acesso timestamptz
);
create index if not exists clientes_contas_tel on clientes_contas (telefone);
create index if not exists clientes_contas_email on clientes_contas (lower(email));
create table if not exists clientes_codigos (
  id bigserial primary key, contato text not null, canal text not null default 'email', codigo_hash text not null,
  expira_em timestamptz not null, tentativas int not null default 0, usado boolean not null default false,
  ip text, created_at timestamptz not null default now()
);
create index if not exists clientes_codigos_contato on clientes_codigos (contato, created_at desc);
create index if not exists clientes_codigos_ip on clientes_codigos (ip, created_at desc);
create table if not exists clientes_sessoes (
  token_hash text primary key, conta_id text not null references clientes_contas(id) on delete cascade,
  expira_em timestamptz not null, aparelho text, ip text, created_at timestamptz not null default now()
);
create index if not exists clientes_sessoes_conta on clientes_sessoes (conta_id);
alter table clientes_contas enable row level security;
alter table clientes_codigos enable row level security;
alter table clientes_sessoes enable row level security;
-- (sem política e sem GRANT: só as funções do servidor leem e gravam)

-- WhatsApp do código (item 8 da regra fixa do disparo): precisa de um modelo de AUTENTICAÇÃO aprovado na Meta, com a chave 'conta_codigo' em meta_modelos.
-- Enquanto não existir/aprovar, o código sai só por e-mail. Depois de aprovado, algo como:
--   insert into meta_modelos (chave, nome_template, categoria, corpo, botao_dinamico, status, local_nome)
--   values ('conta_codigo','vilaca_conta_codigo','AUTHENTICATION','{{1}} é o seu código de verificação.',true,'APPROVED','Conta da cliente') on conflict (chave) do nothing;
