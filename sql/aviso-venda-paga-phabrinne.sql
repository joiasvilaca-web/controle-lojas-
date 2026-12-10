-- R-235 (10/12/2026, Felipe): venda da Promoção PAGA (confirmada pela intermediadora) → WhatsApp para a Phabrinne (32 98809-9370), modelo aprovado "campanha_vilaca".
create or replace function public.promo_aviso_venda_paga() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare pg jsonb := coalesce(new.pagamento,'{}'::jsonb); v numeric; forma text; ent text; txt text;
begin
  if new.origem is distinct from 'promo' or new.status is distinct from 'pago' or old.status = 'pago' then return new; end if;
  v := coalesce(nullif(pg->>'totalCobrado','')::numeric, new.total);
  forma := case when pg->>'metodo' = 'cartao' then 'cartão em ' || coalesce(pg->>'parcelas','1') || 'x' when pg->>'metodo' = 'pix' then 'Pix' else coalesce(pg->>'metodo','') end;
  ent := case when new.envio->>'tipo' = 'correios' then 'Correios ' || coalesce(new.envio->>'servico','') else 'retirada na loja' end;
  txt := 'Olá, Phabrinne!' || E'\n\n' || 'VENDEU! Pedido nº ' || new.numero || ' da Promoção, pago e confirmado pela intermediadora (' || coalesce(pg->>'gateway','') || '). '
      || coalesce(new.itens->0->>'nome','') || ' — R$ ' || replace(replace(replace(to_char(v,'FM999G999G990D00'),',','#'),'.',','),'#','.') || ' no ' || forma || '. '
      || 'Cliente: ' || coalesce(new.cliente->>'nome','') || '. Entrega: ' || ent || '.';
  insert into marketing_fila (tipo, campanha, cliente_nome, telefone, texto, loja_id, status, criado_por, registro_tabela, registro_id)
  values ('campanha', 'aviso_venda_promo', 'PHABRINNE', '5532988099370', txt, new.loja_id, 'cloud_fila', 'SISTEMA', 'promo_aviso', new.id);
  return new;
exception when others then
  return new;   -- aviso nunca trava a venda
end $$;
drop trigger if exists trg_promo_aviso_venda_paga on public.site_pedidos;
create trigger trg_promo_aviso_venda_paga after update of status on public.site_pedidos
for each row execute function public.promo_aviso_venda_paga();
