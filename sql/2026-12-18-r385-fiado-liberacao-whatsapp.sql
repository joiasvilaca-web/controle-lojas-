-- R-385 (18/12, Felipe): pedido de liberação de fiado também no WhatsApp de quem a vendedora escolher.
-- Executado em produção em 18/12. Telefones copiados dos cadastros (Clientes / DP) dentro do banco — não ficam no repositório.
create table if not exists public.autorizacao_aprovadores (user_id text primary key, nome text not null, telefone text not null, ativo boolean not null default true, origem text, criado_em timestamptz not null default now());
alter table public.autorizacao_aprovadores enable row level security;
alter table public.autorizacoes_remotas add column if not exists aprovador_id text, add column if not exists aprovador_nome text, add column if not exists wa_enviado_em timestamptz, add column if not exists wa_erro text;
-- aprovadores: FELIPE (diretoria; telefone do cadastro de cliente dele), CAMILA e LARISSA (gerentes; celular particular no DP)
-- insert into public.autorizacao_aprovadores(user_id,nome,telefone,origem) select '<id do usuário>','<NOME>', regexp_replace(<campo do telefone>,'\D','','g'), '<origem>' ...;
-- modelo "Pedido de liberação de fiado" (fiado_liberacao_v1): 9 variáveis + botões de link Sim/Não para https://vilaca.app/liberar.html?r=s|n&t={{1}}
