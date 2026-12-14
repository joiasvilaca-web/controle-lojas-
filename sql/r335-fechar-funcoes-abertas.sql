-- R-335 (13/12): funções SECURITY DEFINER só para o servidor (service_role) + RLS na tabela de backup.
-- Aplicada em produção (wxiokmqnjtgbejgoepch) e no teste. Reversão: GRANT EXECUTE ... TO anon, authenticated.
REVOKE EXECUTE ON FUNCTION public.online_reservar FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.online_reservar TO service_role;
REVOKE EXECUTE ON FUNCTION public.online_liberar FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.online_liberar TO service_role;
REVOKE EXECUTE ON FUNCTION public.promo_reservar FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.promo_reservar TO service_role;
REVOKE EXECUTE ON FUNCTION public.atendimento_agente_gatilho FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.atendimento_agente_gatilho TO service_role;
REVOKE EXECUTE ON FUNCTION public.credito_auditoria_registrar FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credito_auditoria_registrar TO service_role;
ALTER TABLE public.bkp_20261213_site_pedidos_promo ENABLE ROW LEVEL SECURITY;
