-- R-384 (18/12/2026): fiado com autorização remota da gestão (Sim/Não na tela) e cobrança das parcelas pelo WhatsApp oficial.
-- Só cria tabelas novas e uma linha nova em meta_modelos: não altera nem apaga nada que já existe.
create table if not exists autorizacoes_remotas (
  id text primary key,
  acao text not null,                 -- 'fiado'
  loja_id text,
  registro_id text,                   -- venda/pedido (id) a que se refere
  solicitante_id text, solicitante_nome text,
  resumo text, detalhe jsonb,         -- detalhe = plano (valor, forma prevista, parcelas)
  status text not null default 'pendente',   -- pendente | aprovada | recusada | vencida
  respondido_por_id text, respondido_por text, respondido_em timestamptz,
  criado_em timestamptz not null default now(), expira_em timestamptz not null,
  usada_em timestamptz, usada_registro text
);
create index if not exists autorizacoes_remotas_pend on autorizacoes_remotas (status, expira_em);
alter table autorizacoes_remotas enable row level security;
create table if not exists fiado_penduras (
  id text primary key,
  autorizacao_id text, via_tipo text, via_id text, via_codigo text, loja_id text,
  cliente_id text, cliente_nome text, telefone text, fiado_debito_id text,
  vendedora text, vendedora_id text, liberado_por text, liberado_por_id text,
  valor numeric not null, forma_prevista text, parcelas jsonb not null default '[]'::jsonb,   -- [{n, valor, vence:'AAAA-MM-DD'}]
  status text not null default 'ativa',   -- ativa | quitada | cancelada
  ultimo_envio date, criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now()
);
create index if not exists fiado_penduras_status on fiado_penduras (status);
alter table fiado_penduras enable row level security;
insert into meta_modelos (chave, local_nome, descricao, nome_template, categoria, corpo, exemplos, variaveis, status, ordem, extras, botao_dinamico, atualizado_em)
select 'fiado_cobranca', 'Cobrança de fiado (parcela)', 'No dia de cada parcela do saldo pendurado e, sem pagamento, todo dia a partir do 2º dia de atraso (R-384).',
  'fiado_cobranca_v1', 'UTILITY',
  E'Olá, {{1}}.\n\nLembrete da Vilaça Joias: a parcela de {{2}} do seu saldo em aberto tem vencimento em {{3}}. {{4}}\n\nO pagamento pode ser feito em qualquer loja Vilaça. Se você já pagou, desconsidere esta mensagem.',
  '["Maria","R$ 150,00","10/01/2027","Ela vence hoje."]'::jsonb, '["Nome do cliente","Valor da parcela","Data do vencimento","Situação (vence hoje / em atraso)"]'::jsonb,
  'NAO_ENVIADO', 15, '[{"type":"FOOTER","text":"Vilaça Joias"}]'::jsonb, false, now()
where not exists (select 1 from meta_modelos where chave = 'fiado_cobranca');

-- Agendamento diário (já criado em produção em 18/12): 10h07 de Brasília
-- select cron.schedule('fiado-cobranca-diario','7 13 * * *', $$select net.http_post(url:='https://wxiokmqnjtgbejgoepch.supabase.co/functions/v1/fiado-cobranca', headers:=jsonb_build_object('Content-Type','application/json','x-cron-token',(select valor from public.atendimento_segredos where chave='MARKETING_CRON_TOKEN')), body:='{"op":"enviar"}'::jsonb, timeout_milliseconds:=60000)$$);
