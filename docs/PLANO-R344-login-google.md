# PLANO R-344 — Login com Google na conta da cliente (/conta)

Arquitetado em 14/12/2026 (Felipe aprovou as decisões). Executar DEPOIS das pendências já agendadas.
Só a área do cliente. O login da equipe (db-gateway) NÃO muda. Altera a R-270 em dois pontos: a conta deixa de nascer só na compra e deixa de entrar só por código.

## 0. Estado atual (conferido)

- Tela: `conta.html` (rota `/conta`), estilo `cli/conta.css`, script inline. `/cliente` é a vitrine (`home.html`).
- Servidor: `online-conta.ts` (ops `config`, `codigo`, `entrar`, `eu`, `sair`). Sessão própria: `clientes_sessoes` (token só em hash, 30 dias, 5 aparelhos), token no localStorage `vilaca_conta_v1`.
- `clientes_contas`: `id = 'ct_' + CPF`, `cpf unique not null`, `telefone not null`, `email`. Nasce no `online-checkout.ts`.
- REAL: 1 conta, nenhum CPF/e-mail/telefone repetido, chave `online.ligada = true`. TESTE: tabelas existem, 0 contas, `online.ligada = false`.
- Promoção: 81 compradores pagos (39 Gmail); 8 CPFs com dois e-mails. Pedido da promoção NÃO tem `conta_id`.
- `docs/` e `tests/` não são publicados (.vercelignore).

## 1. Decisões fechadas

1. Um botão só "Entrar com o Google" (login = cadastro).
2. Um sistema de sessão só: o Google vira sessão `clientes_sessoes`.
3. OAuth à mão (sem biblioteca do Supabase na tela), PKCE completo e conferência na volta.
4. E-mail do Google igual ao de UMA conta sem Google: vincula direto (com log).
5. Conta já tem OUTRO Google: nunca troca em silêncio; exige código.
6. Mesmo e-mail em 2+ contas: NÃO junta; pede CPF para escolher; código vai ao contato daquela conta.
7. E-mail diferente: vincula uma vez com o código do contato da compra.
8. Sem conta: tela curta CPF + WhatsApp (CPF validado pelos dígitos).
9. Cadastro manual: tela nova (nome, CPF, e-mail, WhatsApp), confirmada por código no e-mail.
10. CPF nunca é prova de identidade. Pedido da promoção só aparece com contato PROVADO (item 4.6).
11. Perdeu e-mail e WhatsApp: resgate só na loja, pela gerência, com histórico.
12. Rotação de token: fica para depois. CSP da `/conta` passa a bloquear.
13. Desvincular Google: na conta, com código.
14. Cores: vinho `#5A1633`, bege `#F1E8D8` (tokens do app), ouro laminado só no botão do fluxo de código, texto `#3A2400`. Botão do Google no padrão do Google (branco, "G").
15. Teste: envio de código simulado só no projeto de TESTE (duas travas), código sempre aleatório.

## 2. Banco (rodar no TESTE; no REAL só na publicação, com o mesmo SQL)

Só acrescenta. Arquivo: `docs/vilaca-online-r344.sql` (seguro rodar de novo).

```sql
alter table clientes_contas add column if not exists google_sub text unique;
alter table clientes_contas add column if not exists google_email text;
alter table clientes_contas add column if not exists google_em timestamptz;
alter table clientes_contas add column if not exists origem text not null default 'compra';   -- compra | google | manual
alter table clientes_contas add column if not exists provas jsonb not null default '[]';      -- [{tipo:'email'|'tel', v, em, via:'google'|'codigo'|'loja'}]
alter table clientes_contas add column if not exists historico jsonb not null default '[]';   -- vínculos, desvínculos, resgates

create table if not exists clientes_pend (            -- etapa intermediária (Google provado, ou cadastro manual esperando código)
  token_hash text primary key, tipo text not null,    -- 'google' | 'manual'
  etapa text not null,                                -- 'novo' | 'escolher' | 'codigo'
  dados jsonb not null default '{}',                  -- google: {sub,email,nome}; manual: {nome,cpf,email,telefone}
  conta_alvo text, tentativas int not null default 0,
  expira_em timestamptz not null, usado boolean not null default false, ip text, created_at timestamptz not null default now());
create table if not exists clientes_google_trocas (   -- comprovante do Google de uso único
  token_hash text primary key, ip text, created_at timestamptz not null default now());
alter table clientes_pend enable row level security;
alter table clientes_google_trocas enable row level security;   -- sem policy: só a função (service role)
```
Só no TESTE: `create table if not exists teste_codigos (contato text, codigo text, created_at timestamptz default now());` com RLS ligada. Essa tabela NUNCA é criada no REAL.

Limpeza: a função apaga `clientes_pend` e `clientes_google_trocas` com mais de 1 dia a cada chamada de `google` (sem cron novo).

## 3. Chaves de ligar/desligar

`site_config` id `online`: `google: true|false` (botão do Google) e `cadastro: true|false` (cadastro manual). Nascem desligadas no REAL; o código pode ir à produção apagado. `config` devolve `{ whatsapp, google, cadastro }`.

## 4. Servidor — `online-conta.ts` v2

Nada muda nas ops atuais, exceto: `entrar` passa a gravar a prova do contato usado (item 4.6) e a conferência do código vira função compartilhada `conferirCodigo(chave, codigo)` (mesma lógica atômica de hoje).

### 4.1 `google { token, aparelho }` — a ponte
1. Limite: 10 por IP por hora (conta em `clientes_google_trocas`).
2. `admin.auth.getUser(token)`. Exigir: provedor `google` em `app_metadata.provider`, identidade `google` presente, `email_confirmed_at`, `identity_data.email_verified === true`. `sub` = id da identidade Google.
3. Uso único: `insert` do `sha256(token)` em `clientes_google_trocas`; conflito de chave = recusa.
4. Revogar a sessão do Supabase Auth: `admin.auth.admin.signOut(token, 'global')` (falha aqui só registra; não impede).
5. Decidir a conta:

| Situação | Resposta |
|---|---|
| Conta com `google_sub = sub` | atualiza `google_email` se mudou, adiciona prova do e-mail → `{ sessao }` |
| 1 conta com esse e-mail e sem Google | grava `google_sub`, histórico "vínculo automático por e-mail" → `{ sessao }` |
| 1 conta com esse e-mail e OUTRO Google | pend `codigo` com `conta_alvo`; envia código ao contato da conta → `{ pend, etapa:'codigo' }` |
| 2+ contas com esse e-mail | pend `escolher` → `{ pend, etapa:'escolher' }` |
| Nenhuma | pend `novo` → `{ pend, etapa:'novo', nome }` |

Pend vale 15 min, token aleatório devolvido à tela e guardado só em hash. A etapa mora no servidor; a tela nunca informa etapa.

### 4.2 `googleEscolher { pend, cpf }`
Pend em `escolher`. Se o CPF é de uma das contas com aquele e-mail: `conta_alvo`, etapa `codigo`, envia código ao contato dela. Resposta sempre igual ("se os dados conferem, enviamos um código"). Máx. 3 tentativas por pend.

### 4.3 `googleVincular { pend, contato?, canal?, codigo? }`
- Sem `codigo` e pend em `novo`: cliente informou o contato da compra → mesma regra do `codigo` (vai ao contato cadastrado, resposta igual exista ou não); grava `conta_alvo` em silêncio, etapa `codigo`.
- Com `codigo`: `conferirCodigo` no contato da `conta_alvo`. Certo → grava `google_sub`/`google_email`/`google_em`, prova do contato usado, histórico, **apaga as outras sessões da conta**, marca pend usado → `{ sessao }`.

### 4.4 `googleCadastro { pend, cpf, telefone }`
Pend em `novo`. `cpfOk` (dígitos verificadores) e celular com 11 números e 9.
- CPF sem conta: cria `ct_<cpf>` (nome e e-mail do Google, `origem:'google'`, prova do e-mail Google; telefone fica SEM prova) → `{ sessao }`.
- CPF já tem conta: não cria nem junta; `conta_alvo` = essa conta, etapa `codigo`, envia código ao contato dela → `{ etapa:'codigo' }`. Máx. 3 CPFs por pend (limita sondagem de CPF).

### 4.5 Cadastro manual — `cadastro { nome, cpf, email, telefone }` e `cadastroConfirmar { pend, codigo }`
- Valida tudo. Resposta sempre igual ("enviamos um código ao e-mail").
- CPF, e-mail ou telefone já em conta: envia o código normal de entrada ao contato cadastrado DAQUELA conta; ao confirmar, entra nela (não cria outra).
- Senão: código ao e-mail digitado (só e-mail; nenhum WhatsApp novo — a lista de disparos do AGENTS.md não muda). Ao confirmar: cria a conta (`origem:'manual'`, prova do e-mail) → `{ sessao }`.
- Mesmos limites do `codigo` (3 por contato/15 min, 10 por IP/h).

### 4.6 Provas e pedidos da promoção — `eu`
- Prova = contato que a pessoa demonstrou controlar: e-mail do Google; contato que recebeu código confirmado (`entrar`, vínculo, cadastro); contato trocado pela loja no resgate.
- `eu` passa a listar também `site_pedidos` com `origem='promo'`, `cliente->>cpf = conta.cpf` **e** (e-mail do pedido ∈ e-mails provados **ou** telefone do pedido ∈ telefones provados). Só exibição (número, peça, status, rastreio, link de acompanhar).
- `promoProvar { sessao }` / `promoProvarConfirmar { sessao, codigo }`: se há pedido da promoção do CPF ainda sem prova, envia código ao contato daquele pedido (resposta igual haja ou não); confirmado, adiciona a prova. Botão na conta: "Não encontrou um pedido?".
- `eu` devolve também `google: true|false`.

### 4.7 `desvincularGoogle { sessao, codigo? }`
Sem código: envia ao contato da conta. Com código certo: limpa `google_sub`/`google_email`, histórico, apaga as outras sessões.

### 4.8 Envio simulado (só TESTE)
`simular = Deno.env.get('CONTA_ENVIO_SIMULADO') === '1' && SUPABASE_URL contém 'mpgkvstzigeaimuynpxc'`. As duas juntas ou envia de verdade. Simulando: gera o código aleatório normal, grava o hash igual, não envia, e grava o código em `teste_codigos` (se a tabela não existir, erro). Nunca existe código fixo.

## 5. Resgate na loja (app da equipe)

- Servidor: ops novas no `online-api.ts` (já valida sessão `sess_`): `contaBuscar { cpf }` e `contaResgatar { contaId, email, telefone, motivo, documentoConferido:true }`. Só diretoria e gerente.
- `contaResgatar`: troca o contato, limpa o Google, zera `provas` (fica só a nova, `via:'loja'`), apaga TODAS as sessões, grava em `historico` quem, quando, motivo e o contato anterior mascarado.
- Tela: card "Conta da cliente — resgate" em Serviço On Line › Configurações (`reforma-admin.html`, R-342): busca por CPF, mostra nome e contato mascarado, formulário com a caixa obrigatória "Conferi o documento com foto".

## 6. Tela — `conta.html`

- Script sai do HTML para `cli/conta.js` (exigência da CSP). Continua só `textContent`.
- Entrada (sem sessão):
  1. Título serifado "Sua conta Vilaça" + uma linha de apoio.
  2. Botão do Google (branco, logo "G", "Entrar com o Google") — só se `config.google`.
  3. Divisor "ou".
  4. "Entrar de outra forma": abre o fluxo atual (contato → código). Botão principal dele em ouro laminado.
  5. "Criar conta" (se `config.cadastro`): cadastro manual.
  6. Rodapé: "Área da equipe" (R-337 mantida).
- Telas novas: CPF + WhatsApp; escolher conta por CPF; "já comprei, vincular"; cadastro manual; na conta logada: selo "Google vinculado" / "Vincular Google" / "Desvincular", e "Não encontrou um pedido?".
- Navegador embutido (Instagram, Facebook, WhatsApp, `wv`): esconde o botão do Google e mostra "Para entrar com o Google, abra no Chrome ou Safari". É experiência, não segurança.
- Layout: celular = coluna única, card sobre o bege, alvos de toque de 52 px. Computador (≥1024) = dois painéis: esquerda vinho com a logo e a frase (≈30%), direita bege com o formulário (máx. 420 px). Tipografia Marcellus (títulos) + Figtree. Sem gradiente decorativo, sem elementos soltos.
- Ouro laminado: `linear-gradient(172deg,#FFF8D6,#FFE28A 22%,#FFFDF0 40%,#F2C84B 60%,#FFE9A0 80%,#E9B93A)`, texto `#3A2400`, brilho interno sutil; respeita `prefers-reduced-motion`.

### OAuth à mão (PKCE)
1. Clique: `verifier` = 32 bytes aleatórios (base64url) em `sessionStorage`; `challenge` = SHA-256 base64url; `nonce` aleatório em `sessionStorage`.
2. Ir para `SUPABASE_URL/auth/v1/authorize?provider=google&redirect_to=<APP_URL>/conta&code_challenge=…&code_challenge_method=s256&scopes=email%20profile`.
3. Volta com `?code=`: se não há `verifier` guardado, recusa. `POST /auth/v1/token?grant_type=pkce { auth_code, code_verifier }` → token.
4. `history.replaceState` limpa a URL; apaga `verifier`/`nonce`; chama `google { token }` (corpo do POST); descarta o token. Nada do Supabase Auth fica guardado.
5. Volta com `?error=`: mensagem simples e as outras formas de entrar.
- Conferir na execução se o Supabase preserva um parâmetro próprio no `redirect_to` (para o `nonce`); se não preservar, a amarração é o PKCE (código de outro navegador não troca sem o `verifier`).

## 7. CSP da /conta (passa a bloquear)

Entrada própria no `vercel.json` para `/conta` e `/conta.html`:
`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https:; connect-src 'self' https://*.supabase.co; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`.
Antes: conferir o que `cli/vilacinha.js` chama e como a Vercel junta dois cabeçalhos iguais (testar na `teste`). Se quebrar algo, corrige antes de publicar; nunca afrouxar para `unsafe-inline` em script.

## 8. Supabase Auth e Google Cloud (Felipe faz, com passo a passo)

- Um cliente OAuth por projeto. Redirect no Google: só `https://<ref>.supabase.co/auth/v1/callback`.
- Supabase TESTE: Site URL e Redirect URLs = só `https://teste.vilaca.app/conta`. REAL: só `https://vilaca.app/conta`. Sem curinga.
- Desligar no Auth: cadastro por e-mail/senha e todo provedor que não seja Google.
- Client Secret digitado pelo Felipe no painel. Nunca no chat, código ou GitHub.
- Tela de consentimento publicada no de produção; escopos só e-mail e perfil.

## 9. Testes

- Regressão nova: `255-conta-google-servidor` (uso único do comprovante, e-mail verificado, outro Google exige código, 2+ contas não junta, CPF validado, promo só com prova, simulação com duas travas e sem código fixo, sessões derrubadas no vínculo) e `256-conta-google-tela` (botão Google no padrão, ouro só no botão do código, PKCE, URL limpa, sem biblioteca, script externo, aviso de navegador embutido).
- Atualizar sem enfraquecer: 196 (R-270), 223 (R-304), 248 (R-337); 202 não muda.
- Playwright nos fluxos sem Google contra o TESTE (código simulado lido de `teste_codigos`): entrar com código, cadastro manual, CPF+WhatsApp (simulando o retorno do servidor do Google com usuário de teste do Supabase), vínculo com e-mail diferente, 2 contas com mesmo e-mail, resgate. Se o sandbox não alcançar o Supabase, exercitar as ops pelo banco de TESTE (pg_net) e a tela com servidor simulado, como o teste 196.
- Felipe testa o Google na mão em `teste.vilaca.app/conta`.
- Antes de publicar: `node tests/run.js` verde e `node tests/regras.js`.

## 10. Ordem de execução

1. Baixar a `teste` atual e conferir o histórico (AGENTS.md). Trabalhar na branch `teste`.
2. SQL no TESTE; ligar `online.ligada`, `google`, `cadastro` no TESTE; segredo `CONTA_ENVIO_SIMULADO=1` só no TESTE.
3. `online-conta` v2 e `online-api` (resgate) no TESTE.
4. `cli/conta.js`, `conta.html`, `cli/conta.css`, card de resgate, CSP.
5. Testes de regressão + Playwright; prints (celular e computador).
6. Entregar ao Felipe: o que foi feito, prints, resultado por fluxo. Ele testa o Google.
7. Só com o ok dele: backup, SQL no REAL, funções no REAL (servidor antes da tela), merge `teste` → `main`, chaves `google`/`cadastro` ligadas por último. R-344 no REGRAS.md, linha no HISTORICO.

## 11. Riscos conhecidos

- E-mail da compra é digitado sem verificação: quem comprou com o e-mail de outra pessoa expõe o pedido a ela. Já é assim com o código por e-mail; o Google não piora. Vínculos automáticos ficam no histórico.
- `googleCadastro` revela se um CPF já tem conta (muda a etapa). Limitado a 3 CPFs por pend e 10 pends por IP/h.
- Token de sessão no localStorage: protegido pela CSP que bloqueia e por não haver script de terceiros. Cookie HttpOnly fica para fase 2 (exige as funções sob o domínio vilaca.app).
