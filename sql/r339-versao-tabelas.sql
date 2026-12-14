-- R-339 (14/12): "versão" confiável das tabelas grandes — updated_at passa a acompanhar TODA alteração
-- (inclusive as feitas por funções de estoque que mexem só no payload). O app usa (nº de linhas, maior updated_at)
-- para decidir se reaproveita a cópia local da lista. Reverter: DROP TRIGGER trg_versao_<tabela> ON <tabela>;
CREATE OR REPLACE FUNCTION public.trg_versao_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_versao_produtos_estoque ON public.produtos_estoque;
CREATE TRIGGER trg_versao_produtos_estoque BEFORE UPDATE ON public.produtos_estoque
  FOR EACH ROW EXECUTE FUNCTION public.trg_versao_updated_at();
DROP TRIGGER IF EXISTS trg_versao_clientes_cadastro ON public.clientes_cadastro;
CREATE TRIGGER trg_versao_clientes_cadastro BEFORE UPDATE ON public.clientes_cadastro
  FOR EACH ROW EXECUTE FUNCTION public.trg_versao_updated_at();
-- INSERT: updated_at já nasce com now() (default da coluna); DELETE muda a contagem.
