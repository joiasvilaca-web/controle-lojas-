-- R-331: variações acompanham qualquer movimento de estoque
alter table public.estoque_reservas add column if not exists variacao text;
CREATE OR REPLACE FUNCTION public.registrar_movimento_estoque(p_produto_id text, p_loja_id text, p_tipo_movimento text, p_quantidade numeric, p_usuario text, p_referencia_id text, p_observacao text)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_payload jsonb; v_saldo_anterior numeric; v_saldo_novo numeric; v_mov_id text;
  v_obs text := p_observacao; v_var text := null; v_arr jsonb; v_novo jsonb := '[]'::jsonb; v_el jsonb; v_q numeric;
  v_achou boolean := false; v_soma numeric := 0; v_tem boolean := false;
begin
  -- R-324: marcador @@VAR:nome@@ no início da observação = movimento dessa variação na loja
  if v_obs is not null and v_obs like '@@VAR:%@@%' then
    v_var := substring(v_obs from '^@@VAR:(.*?)@@');
    v_obs := nullif(regexp_replace(v_obs, '^@@VAR:.*?@@', ''), '');
    if v_obs is null then v_obs := 'Variação: ' || v_var; else v_obs := v_obs || ' · variação: ' || v_var; end if;
  end if;
  select payload into v_payload from produtos_estoque where id = p_produto_id for update;
  if v_payload is null then raise exception 'produto % não encontrado', p_produto_id; end if;
  v_saldo_anterior := coalesce((v_payload->'estoquePorLoja'->>p_loja_id)::numeric, 0);
  v_saldo_novo := v_saldo_anterior + p_quantidade;
  v_payload := jsonb_set(coalesce(v_payload, '{}'::jsonb), array['estoquePorLoja', p_loja_id], to_jsonb(v_saldo_novo), true);
  v_arr := v_payload->'varLoja'->p_loja_id;
  v_tem := v_arr is not null and jsonb_typeof(v_arr) = 'array' and jsonb_array_length(v_arr) > 0;
  if v_var is not null then
    if v_tem then
      for v_el in select * from jsonb_array_elements(v_arr) loop
        if v_el->>'nome' = v_var then
          v_achou := true;
          v_el := jsonb_set(v_el, '{qtd}', to_jsonb(greatest(0, coalesce((v_el->>'qtd')::numeric, 0) + p_quantidade)));
        end if;
        v_novo := v_novo || jsonb_build_array(v_el);
      end loop;
      -- R-331: entrada de uma variação que a loja ainda não tem (ex.: transferência) → cria
      if not v_achou and p_quantidade > 0 then v_novo := v_novo || jsonb_build_array(jsonb_build_object('nome', v_var, 'qtd', p_quantidade)); end if;
      v_payload := jsonb_set(v_payload, array['varLoja', p_loja_id], v_novo, true);
    elsif p_quantidade > 0 and v_saldo_anterior <= 0 then
      -- R-331: loja vazia recebendo uma variação passa a controlar variações
      if v_payload->'varLoja' is null or jsonb_typeof(v_payload->'varLoja') <> 'object' then v_payload := jsonb_set(v_payload, '{varLoja}', '{}'::jsonb, true); end if;
      v_payload := jsonb_set(v_payload, array['varLoja', p_loja_id], jsonb_build_array(jsonb_build_object('nome', v_var, 'qtd', p_quantidade)), true);
    end if;
  elsif v_tem and v_saldo_novo <= 0 then
    -- R-331: sem variação informada e a loja zerou → todas as variações zeram
    for v_el in select * from jsonb_array_elements(v_arr) loop v_novo := v_novo || jsonb_build_array(jsonb_set(v_el, '{qtd}', to_jsonb(0))); end loop;
    v_payload := jsonb_set(v_payload, array['varLoja', p_loja_id], v_novo, true);
  end if;
  -- R-331: a soma das variações tem que bater com o estoque da loja; se não bater, marca para conferir no cadastro
  v_arr := v_payload->'varLoja'->p_loja_id;
  if v_arr is not null and jsonb_typeof(v_arr) = 'array' and jsonb_array_length(v_arr) > 0 then
    select coalesce(sum(coalesce((e->>'qtd')::numeric, 0)), 0) into v_soma from jsonb_array_elements(v_arr) e;
    if v_payload->'varPendente' is null or jsonb_typeof(v_payload->'varPendente') <> 'object' then v_payload := jsonb_set(v_payload, '{varPendente}', '{}'::jsonb, true); end if;
    if v_soma <> greatest(0, v_saldo_novo) then v_payload := jsonb_set(v_payload, array['varPendente', p_loja_id], 'true'::jsonb, true);
    else v_payload := v_payload #- array['varPendente', p_loja_id]; end if;
  end if;
  update produtos_estoque set payload = v_payload where id = p_produto_id;
  v_mov_id := 'mov_' || replace(gen_random_uuid()::text, '-', '');
  insert into estoque_movimentos (id, produto_id, loja_id, tipo_movimento, quantidade, saldo_anterior, saldo_novo, usuario, referencia_id, observacao)
  values (v_mov_id, p_produto_id, p_loja_id, upper(p_tipo_movimento), p_quantidade, v_saldo_anterior, v_saldo_novo, p_usuario, p_referencia_id, v_obs);
  return v_saldo_novo;
end;
$function$;
