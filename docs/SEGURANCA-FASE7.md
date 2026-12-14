# Fase 7 — segurança (14/12/2026): o que foi checado e o que fica para depois das 22h

## Checado hoje (só leitura, nada alterado)
- **Funções sem JWT (78 de 141):** 29 têm fonte no repositório e todas têm algum controle (sessão, token, segredo ou assinatura).
  49 não têm fonte no repositório. Revisei as de maior risco: `treino-export` (exige chave com hash em tabela — ok),
  `trocar-usuario` (exige sessão válida e não devolve senha/hash — ok), `muse-teste` (**diagnóstico com token fixo no código**
  que lista nomes de segredos e gasta crédito da API da Meta — recomendo APAGAR). As demais 46 (bi4cia-*, copiloto-*, termo-ouro*,
  ouro-api, meta-modelos, google-conectar, avisos-wa, votacao-cores, cashback-aviso, reportar-problema, agenda-anexos…) ficam
  para revisão uma a uma, trazendo a fonte para o repositório antes.
- **Vila-a-Studio (repositório público):** varredura da versão atual sem nenhuma chave/segredo. Histórico não varrido (clone raso).
  Atenção: o `vite.config.ts` injeta a chave Gemini no pacote do navegador se o app for publicado — não publicar com chave real.
- **Gateway:** op nova `versaoTabela` só lê contagem e data (sem dados), exige sessão válida.

## Fica para depois das 22h (mexe em login/sessão/gateway ou tem risco de quebrar tudo)
1. Proteção contra senhas vazadas (Supabase Auth) — é configuração do painel do Supabase, não do código.
2. Mover extensões (`pg_net`, `fuzzystrmatch`, `unaccent`, `pg_trgm`) para fora do schema `public`: funções com `search_path=public`
   e 3 índices trigram em clientes_cadastro dependem delas; exige testar no banco de teste primeiro.
3. CSP em modo ativo (hoje só Report-Only): testar página por página, senão bloqueia scripts legítimos.
4. Trazer a fonte das 49 funções sem arquivo para o repositório e revisar as não-bi4cia.
