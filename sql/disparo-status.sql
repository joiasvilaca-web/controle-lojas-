-- R-408 (29/12): retorno de entrega do WhatsApp oficial (Meta) em cada envio.
-- Só acrescenta colunas; não altera nem apaga linha. Rodar uma vez (pode repetir).
alter table public.disparo_envios add column if not exists wamid text;
alter table public.disparo_envios add column if not exists status text;        -- aceita | enviada | entregue | lida | falhou
alter table public.disparo_envios add column if not exists status_em timestamptz;
alter table public.disparo_envios add column if not exists erro text;          -- motivo quando a Meta não entrega
create index if not exists disparo_envios_wamid on public.disparo_envios (wamid) where wamid is not null;
