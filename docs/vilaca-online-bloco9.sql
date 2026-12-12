-- Vilaça On Line — bloco 9 (R-274): data/hora programada da live.
-- Cole no SQL Editor do Supabase REAL, depois dos SQLs dos blocos 1, 4, 5, 6 e 7.
alter table lives add column if not exists agendada_para timestamptz;
