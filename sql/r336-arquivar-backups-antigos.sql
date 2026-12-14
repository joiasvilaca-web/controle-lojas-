-- R-336 (14/12): 58 tabelas de backup com mais de 30 dias (corte 13/11/2026) saíram do schema public
-- para arquivo_backups (sem acesso de anon/authenticated). Nada foi apagado.
-- Lista: docs/BACKUPS-ANTIGOS-LISTA.md. Reverter uma: ALTER TABLE arquivo_backups.<tabela> SET SCHEMA public;
-- Apagar de vez (só com ordem do Felipe): DROP TABLE arquivo_backups.<tabela>;
CREATE SCHEMA IF NOT EXISTS arquivo_backups;
REVOKE ALL ON SCHEMA arquivo_backups FROM public, anon, authenticated;
-- (cada tabela: ALTER TABLE public.<tabela> SET SCHEMA arquivo_backups;)
