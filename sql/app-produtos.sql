-- R-314 (13/12): Produtos do App (APP VENDA / APP PROMOÇÃO) — fotos tratadas, foto do Experimentar e régua
create table if not exists public.app_produtos (
  produto_id text primary key,
  nome text not null default '',
  app_venda boolean not null default false,
  app_promocao boolean not null default false,
  preco_promocao numeric,
  fotos jsonb not null default '[]'::jsonb,        -- [{id,url,original,modo:'recortada'|'mantida',regua:{x1,y1,x2,y2,cm}|null,criadoEm}]
  experimentar jsonb,                               -- {url,original,regua} (foto específica, opcional)
  atualizado_em timestamptz not null default now(),
  atualizado_por text
);
alter table public.app_produtos enable row level security;
revoke all on public.app_produtos from anon, authenticated;
