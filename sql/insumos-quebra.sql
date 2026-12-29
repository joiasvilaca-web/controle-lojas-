-- R-406 (29/12): o tipo QUEBRA (quebra padrão, perda definitiva) passa a ser aceito nos lançamentos de insumos.
-- Só amplia a lista de tipos; não apaga nem altera nenhuma linha. Rodar uma vez em cada banco (teste e produção).
alter table public.insumos_movimentos drop constraint if exists insumos_movimentos_tipo_check;
alter table public.insumos_movimentos add constraint insumos_movimentos_tipo_check
  check (tipo = any (array['COMPRA','ENVIO','ENVIO_FELIPE','RETORNO','CONSUMO','PERDA','AJUSTE','ESTORNO','PECA_ENTRADA','PECA_SAIDA','QUEBRA']));
