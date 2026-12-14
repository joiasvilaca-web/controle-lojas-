# Bloco 10 — Gestão em /gestao; vilaca.app vira a Loja On Line (plano, 12/12, Fable)

Decisões do Felipe (12/12):
- **vilaca.app puro passa a abrir a Loja On Line**; a equipe entra por **vilaca.app/gestao**.
- **Aparelho da equipe** (login salvo ou app instalado) que abrir vilaca.app **vai direto para a gestão**; cliente vê a loja.
- **Chave separada**: a loja pode ir ao ar em /loja primeiro; a raiz só troca quando ele mandar (`site_config` id `online`, campo novo `raiz`, nasce false).
- **Bloco 11 (Tray) ADIADO**: nada da Tray agora (nem domínio, nem endereços antigos, nem produtos, clientes ou pedidos). vilacajoias.com.br continua na Tray. Fica fora do projeto até ele pedir.

Próximos números: **R-275**, **teste 201**. Sem SQL novo (a chave `raiz` é só um campo no payload que já existe; ausente = desligada). Branch `online-bloco1`.

## 1. Como funciona (sem mexer no que já roda)
- O arquivo do sistema continua sendo `index.html`. `/gestao` é um endereço novo que abre o mesmo arquivo (rewrite no `vercel.json`). **`/gestao` funciona sempre, com a chave ligada ou desligada** — pode ser divulgado à equipe antes da troca.
- `/index.html` e os links internos "Voltar para Gestão e Controle" (`href="index.html"`) continuam abrindo o sistema, sempre. Nenhum módulo muda.
- A troca da raiz é decidida **no próprio index.html, antes de desenhar a tela**, só quando o endereço é exatamente `/`:
  1. É aparelho da equipe? → abre o sistema (como hoje). Aparelho da equipe = tem sessão salva (`vilaca_sessao_v2`), **ou** marca `vilaca_equipe` (gravada a cada login; não é apagada ao sair), **ou** app instalado (display-mode standalone), **ou** veio com `?gestao`.
  2. Não é → consulta a chave `raiz` (resposta guardada no aparelho por 10 min para ser instantâneo na próxima). Ligada → `location.replace('/loja')`. Desligada, erro ou sem resposta em 2,5 s → abre o login como hoje (**na dúvida, nunca tranca a equipe fora**).
  - Enquanto consulta (só visitante sem marca, só com endereço `/`), a tela fica em branco na cor da marca — sem piscar o login para a cliente.
- **Sair** do sistema num aparelho da equipe continua mostrando o login (a marca `vilaca_equipe` fica).
- Aparelho novo de funcionária (sem marca): entra por `vilaca.app/gestao` — ou pelo link discreto **"Área da equipe"** no rodapé da loja.

## 2. Arquivos
### vercel.json
- `{ "source": "/gestao", "destination": "/index.html" }` **antes** da regra `/:nome` (senão `/gestao` viraria cartão de vendedora).
### cartao-publico.ts / online-checkout.ts (lista de apelidos)
- `gestao` (e `loja`, `live`, `conta`, `cliente`, `links`, `promo`, `promocao`, `provador`) entram numa lista de **apelidos reservados**: se um dia houver vendedora com esse apelido, o cartão ganha a sigla da loja no fim (regra que já existe para apelido repetido). Só prevenção; hoje ninguém tem.
### online-public.ts
- Op nova `raiz` (pública, leve): devolve só `{ raiz: true|false }` = `online.ligada === true && online.raiz === true`. Respondida **antes** do bloqueio da chave `ligada` (com a loja desligada responde `{ raiz:false }`). A raiz nunca liga sem a loja ligada.
### online-api.ts
- `config`/`config_salvar` (diretoria): passa a ler e gravar `raiz` junto de `ligada` e `painel`; recusa `raiz:true` com `ligada:false`.
### site.html (SITE › Vilaça On Line, onde já ficam as chaves)
- Terceira chave: **"vilaca.app abre a loja"** com o aviso: "A equipe entra por vilaca.app/gestao. Aparelhos que já usam o sistema continuam entrando direto."
### index.html
- Bloco pequeno no topo do `<head>` (antes de qualquer outro script; sem depender de nada): a decisão do item 1. Usa `fetch` direto na função `online-public` com a URL/chave públicas (o `supabase-config.js` é carregado logo acima dele — único script antes).
- No login com sucesso: `localStorage.setItem('vilaca_equipe','1')`.
- Nada mais muda no shell.
### manifest.json
- `start_url: "/gestao"` e `id: "/"` (mantém a identidade do app já instalado; quem instalar daqui em diante abre direto na gestão). App já instalado com início em `/` continua funcionando pela regra do standalone.
### sw.js
- Sobe a versão do cache (`vilaca-gestao-v8`) e trata `/gestao` como o shell (igual `/`). Nunca guarda `/loja`.
### loja.html (e live.html, conta.html)
- Rodapé: link pequeno **"Área da equipe"** → `/gestao`. Só isso.
- `<link rel="canonical" href="https://vilaca.app/loja">` na loja (a raiz redireciona para ela).
### Mensagens e links já enviados
- Todos os links que o sistema manda (`/via.html`, `/acompanhar.html`, `/reforma.html`, `/promo`, `/cliente`) têm caminho próprio e **não passam pela raiz** — nada quebra. Conferir no código (teste) que nenhuma mensagem aponta para `vilaca.app` puro; se houver, trocar por `/gestao`.
- `definir-senha.html`, `cadastro-funcionario.html`, `meus-dados.html`: onde voltam para `/` ou `index.html` depois de concluir, passam a ir para `/gestao`.

## 3. Regras antigas tocadas (avisar o Felipe)
- **Endereço do sistema**: toda regra/ajuda que diz "abra vilaca.app" passa a valer como `vilaca.app/gestao` **quando a chave ligar** (Ajuda e textos internos ganham o endereço novo já agora; os dois funcionam).
- **R-268** (loja em /loja): continua; a raiz só redireciona para ela.
- **Cartão da vendedora (/:apelido)**: apelidos reservados (acima).
- Promoção em vigor (`promo-api`, /promo): intocada. Regra fixa do disparo: intocada.

## 4. Teste 201 (`tests/regressao/201-online-raiz-gestao.test.js`)
1. `vercel.json`: `/gestao` → `/index.html`, antes de `/:nome`; `manifest.json` com `start_url` `/gestao`.
2. Servidor: op `raiz` só devolve verdadeiro com `ligada` e `raiz`; responde mesmo com a loja desligada; `config_salvar` recusa raiz sem loja.
3. Navegador, endereço `/`:
   - chave desligada → login aparece, nenhuma ida para a loja;
   - chave ligada, visitante sem marca → vai para `/loja`, login nunca aparece;
   - chave ligada, com sessão salva → sistema abre; com marca `vilaca_equipe` (deslogado) → login abre; com `?gestao` → login abre;
   - chave ligada mas servidor fora do ar → login abre (não tranca a equipe).
4. Endereço `/gestao` e `/index.html`: sempre o sistema, sem consulta nenhuma.
5. Loja: link "Área da equipe" → `/gestao`.
(O harness abre por `file://`; o teste injeta o caminho `/` simulado por uma variável lida pelo bloco do topo — `window.__CAMINHO_TESTE` — para não depender de servidor.)
- Banco de TESTE: `raiz` ligada/desligada pela op `raiz`; voltar tudo a desligado no fim.

## 5. Depende do Felipe
- Nada para colar (sem SQL).
- Avisar a equipe do endereço novo **vilaca.app/gestao** antes de ligar a chave (pode avisar já: funciona desde a publicação).
- Ligar a chave "vilaca.app abre a loja" só depois da loja no ar e conferida.

## 6. Bloco 11 (Tray) — adiado
Nada a fazer agora. Quando ele retomar: domínio vilacajoias.com.br, endereços antigos, produtos, clientes e pedidos da Tray são decididos do zero.
