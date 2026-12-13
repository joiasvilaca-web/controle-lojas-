# PLANO — nova tela do cliente no vilaca.app (aprovado pelo Felipe em 12/12/2026, 21h40)

> Para o Sonnet executar de uma vez, sem o Felipe presente. Ele autorizou publicar direto na `main`.
> Ler este arquivo inteiro antes de começar. Vale a última palavra do Felipe; o que está aqui já é a última.

## 0. Respostas e autorizações do Felipe (12/12)
- **Publicação:** já valendo para todos assim que publicar (não fica desligada).
  - Mesmo assim, construir uma chave de retorno: `site_config` id `home` › `ligada` (nasce `true`). Com `false`, o cliente volta a ver a tela antiga (`loja.html`). Não desligar; é só o caminho de volta.
- **Autorizado — app instalado pelo cliente abre a loja.** Muda a R-275 só para o cliente: o app da equipe continua abrindo o sistema.
- **Autorizado — aviso de live por notificação no celular** de quem tocar em "Ativar notificações". É a mensagem automática nº 11 da lista do AGENTS.md (acrescentar lá): só para quem ativou, uma por live, só notificação do navegador/app (nunca WhatsApp, nunca e-mail).
- **Autorizado — vilaca.app/cliente e /links (link da bio) passam a abrir a tela nova.**
- **Categoria vazia:** as quatro aparecem; a vazia abre com aviso "Em breve".
- **Google (avaliações) e YouTube (live automática):** construir tudo já funcionando com chave, e criar na configuração o campo onde o Felipe cola cada chave. Sem chave, vale o preenchimento manual. Depois eu ajudo ele a obter as chaves. Nunca digitar chave por ele; nunca pôr chave no repositório.
- **Domínio:** fica vilaca.app.

## 1. Onde está o desenho aprovado
- Artefato: https://claude.ai/artifact/A2VMVdn56yXtB1XF1Dcctt (pranchetas "APP · tela inicial aprovada", "SITE · tela inicial", "Subtela · …").
- Fontes do desenho neste ambiente (podem sumir; copiar o que precisar logo no início):
  - `/home/claude/design/gen2.py` (CSS base, logo, cordão, ícones de traço), `gen3.py` (tela do app, cores oficiais, toque), `gen4.py` (subtelas), `gen5.py` (site).
  - `/home/claude/design/project/*.dc.html` (HTML final de cada prancheta; o `<style>` de `Inicio-App.dc.html` tem todo o CSS já nas cores oficiais).
  - `/home/claude/design/ic2/*.webp` (bolhas em um tom: perfil, orcamento, ofertas-vip, reforma, lojas, pin-mapa, pedido), `/home/claude/design/rend/*.png` (anéis, brincos, pingentes, correntaria), `/home/claude/design/kit/` (kit original do Felipe).
- Imagens finais enviadas a ele: `/home/claude/design/Vilaca - app - tela inicial v11.png`, `Vilaca - site - tela inicial v3.png`, `/home/claude/design/sub/*.png`.

## 2. Identidade (não mudar)
- Bege `#F1E8D8` base · vinho `#5A1633` / `#3A0E21` / `#8A2A55` · ouro laminado (gradiente) no logo, selo e botão premium · **verde-esmeralda `#0B6B4F` é a cor forte**.
- Toque: botão/cartão normal fica **verde inteiro** com texto branco; botão que já é verde fica com **borda verde e centro claro**.
- Letras: Marcellus (títulos) e Figtree (texto). Hospedar os arquivos no próprio site (não depender do Google Fonts).
- Ícones: uma função = um ícone em todo lugar. Bolhas em um tom só. Redes com símbolo genérico até o Felipe mandar os logos oficiais (não desenhar logo de marca).

## 3. Conteúdo e ordem (igual no app e no site)
1. Topo: logo + "Área do cliente" (boneco).
2. Promoção em destaque (selo, título, preço, botão "Comprar agora" verde, imagem).
3. Redes: WhatsApp, Instagram, TikTok, Facebook (bolas; no app espalhadas até as margens).
4. Compre On Line: Anéis, Brincos, Pingentes, Correntaria (imagem quadrada sem degradê, nome embaixo).
5. YouTube Live + Orçamento On Line.
6. Grupos de ofertas · Nossas lojas · Reforma Joias (este por último).
- **App (até 768):** tudo em uma tela, sem rolagem (`100dvh`). Se a altura útil for menor que ~700 px, a rolagem volta sozinha (não espremer). Sem barra inferior.
- **Site (1024+):** barra no topo com menu, banner largo, redes grandes abaixo da promoção, categorias em vitrine, os cinco botões na mesma linha, rodapé (logo, lojas e horários, atendimento; sem redes no rodapé).
- **Tablet (769–1023):** composição intermediária do site (menu em segunda linha, botões em 3 + 2).
- Links das redes (confirmados): WhatsApp = o que já está em `site_config` id `links`; Instagram `https://www.instagram.com/vilacajoias/`; TikTok `https://www.tiktok.com/@vilacajoias`; Facebook `https://www.facebook.com/vilacajoias/`; canal YouTube `https://www.youtube.com/@vilacajoias`.

## 4. Subtelas (todas com "Tela inicial" no topo; peça e página da loja também com voltar)
- **Categoria:** peças com foto, nome, preço e "Adicionar ao carrinho" (verde). Vazia → "Em breve".
- **Peça aberta:** foto grande, nome, preço, descrição, "Adicionar ao carrinho", "Provador" (ouro, em todas as peças) e "Saiba sua medida" (só se a peça tiver a chave ligada). "Saiba sua medida" é um botão: ao tocar, o vídeo (YouTube `BcWYIMpu4-s`) abre logo abaixo, na própria tela, com "Fechar". Nunca popup.
- **Grupos de ofertas:** texto explicativo + lista dos grupos (dados de `site_config` id `links` › `grupos`).
- **Nossas lojas:** cartão por loja só com horário e nota do Google (sem endereço). Tocar abre a página da loja.
- **Página da loja:** fotos, endereço, horário, "Como chegar" (verde), "Telefone da loja", cinco avaliações do Google e "Ver todas no Google". Jardim Norte se chama "Unidade Shopping Jardim Norte" dentro da página.
- **Reforma Joias:** texto explicativo + botão "Ver no Instagram @reformajoias". Sem "Voltar à tela inicial" embaixo.
- **YouTube Live:** um cartão por vez.
  - Live no ar → vai direto para a live; na tela inicial o ícone ganha aro e ponto vermelhos (`#C8102E`).
  - Live marcada → cartão "Próxima live" com dia e hora + "Adicionar à agenda" + "Ir para o canal no YouTube".
  - Sem live marcada → cartão "Nenhuma live programada" + "Ativar notificações" (verde) + "Ir para o canal no YouTube".
- **Área do cliente:** entrada pelo código que já existe em `/conta` (R-270). Duas abas: "Compras on line" (pedidos da loja e da promoção) e "Serviços na loja" (vias em aberto do telefone confirmado). Manter a regra de 06/12: só o que está em aberto; nunca mostrar o código de retirada.
- **Orçamento On Line:** abre `reforma.html` que já existe (sem tela nova).
- **Provador:** também aparece dentro de produto da promoção, de pedido e de orçamento.

## 5. Etapas de execução
**E0 — Preparação.** `git pull` na `main`; conferir histórico recente; ler `REGRAS.md`, `AGENTS.md` (seções 0, 3, 11, 17), `index.html` (R-275), `loja.html`, `loja-sacola.js`, `links.html`, `live.html`, `conta.html`, `promo.html`, `vercel.json`, `manifest.json`, `sw.js`, e as funções `online-public`, `online-api`, `online-conta`. Copiar as fontes do desenho (item 1) para uma pasta de trabalho.

**E1 — Peças visuais no repositório.** Pasta nova `cli/`: `cli.css` (tokens e componentes do desenho), ícones `.webp`, as quatro imagens de joia, fontes `.woff2`. Nada de segredo. Imagens leves (webp, até ~20 KB os ícones).

**E2 — Cadastro único da tela.** Linha `site_config` id `home` (DML; sem DDL). Estrutura sugerida:
`ligada`, `topo`, `promo{ligada,selo,titulo,preco,botao,link,imagem}`, `redes[{nome,link,ligada}]`, `categorias[{id,nome,imagem,ligada,ordem}]`, `botoes{live,orcamento,grupos,lojas,reforma}{ligado,titulo,descricao}`, `live{aoVivo,linkAoVivo,proxima,canal}`, `grupos{texto}`, `lojas{<id>{nomePublico,endereco,horario,telefone,maps,fotos[],avaliacoes[],nota,total,placeId}}`, `reforma{texto,instagram}`, `rodape{atendimento[]}`.
- Semear com o que já existe em `site_config` ids `links` e `online` e com os textos aprovados (promoção do cordão: "NATAL · ATÉ 40% OFF À VISTA", "Cordão baiano com pingente de coração", "R$ 399 à vista ou 12x R$ 39,90", link `/promo`).
- Antes de alterar qualquer linha existente de `site_config`: copiar o payload atual para uma linha `bkp_20261212_<id>`.
- Leitura pública: op nova `home` em `online-public` (só campos públicos; nunca chave). Gravação: ops novas em `online-api` (só diretoria, com validação e histórico de quem mudou).
- **Chaves do Google:** guardar fora do `site_config` público, em tabela que só o service_role lê (usar a `atendimento_segredos`, chaves `GOOGLE_PLACES_KEY` e `YOUTUBE_API_KEY`). A tela de configuração só mostra "chave cadastrada: sim/não" e um campo para colar; a função nunca devolve a chave.

**E3 — Tela inicial `home.html`.** Um HTML, duas caras por largura (media queries reais, não container queries). Lê o cadastro (E2) com cópia local para abrir rápido; se a leitura falhar, mostra a última cópia; se não houver, mostra o esqueleto com os botões fixos. Bloco desligado na configuração some sem deixar buraco. Acessível (foco visível, alvo de toque ≥ 44 px, textos reais).

**E4 — Subtelas.** Preferir uma página só com navegação interna por endereço (`/?t=categoria&c=aneis`, etc.) ou páginas separadas — escolher o que reaproveitar melhor `loja.html`/`loja-sacola.js` (carrinho e checkout NÃO mudam de regra). Reaproveitar `conta.html` (login por código) na Área do cliente e `live.html` no que servir.

**E5 — Chave "Saiba sua medida" no cadastro rápido.** Campo no produto (`site.mostrarMedida`), ligado por padrão quando a categoria for anel ou aliança; chave visível no cadastro rápido da peça e no módulo do site. Retroagir: produtos já cadastrados como anel/aliança passam a ter a chave ligada (com cópia antes).

**E6 — Área de configuração dentro do On Line.** Aba nova "Configuração do site" no painel On Line da gestão (onde ficam Promoção/Loja On Line; hoje `reforma-admin.html` › Serviço On Line — conferir). Só diretoria. Seções: Geral (ligar tela nova), Promoção em destaque, Redes, Compre On Line (categorias), Botões, YouTube Live, Grupos, Lojas (horário, telefone, fotos, avaliações, link do Google), Reforma Joias, Rodapé, Chaves do Google, App do cliente. Cada seção salva sozinha, com aviso de salvo e botão "Ver como ficou". Upload de foto pelo mesmo caminho que a loja já usa. Nenhuma lista carrega sozinha ao abrir (regra do AGENTS).

**E7 — Endereços.**
- `vilaca.app` (raiz, `raiz=true`): cliente abre `home.html` no lugar de `loja.html`. A lógica da equipe (R-275) continua igual.
- `/cliente` e `/links` → tela nova (autorizado). Manter `links.html` no repositório. A estatística de cliques (`links_cliques`, pedido de 07/12) passa a contar os toques da tela nova por botão.
- `/loja`, `/promo`, `/promocao`, `/live`, `/conta`, `/provador`, `/gestao`, `/<nome>` continuam funcionando.
- **App do cliente (PWA):** `manifest-cliente.json` (nome "Vilaça Joias", ícone do app, `start_url` `/?app=cliente`, tela cheia) ligado só nas páginas do cliente. R-275 passa a tratar `?app=cliente` como cliente; app instalado sem essa marca continua sendo equipe. Conferir que o `sw.js` não quebra nenhum dos dois.

**E8 — Live.**
- Estado: `live.aoVivo`, `live.proxima` (data/hora de Brasília), `live.canal`. Manual na configuração.
- Automático (só se houver `YOUTUBE_API_KEY`): função consulta o canal e atualiza `aoVivo`/`proxima`. Agendamento por pg_cron: se o conector negar, entregar o SQL em `.txt` para o Felipe e deixar o manual funcionando.
- Notificação (autorizada): Web Push. Par de chaves VAPID gerado no servidor e guardado em `atendimento_segredos` (nunca no repositório). Tabela de inscrições: se precisar de DDL e o conector negar, entregar `.txt` e deixar o botão "Ativar notificações" levando ao canal do YouTube até a tabela existir. Envio: uma notificação quando a live for marcada e uma quando entrar no ar, por live, só para inscritos. **Não disparar nenhuma notificação de teste para cliente.**

**E9 — Avaliações do Google.** Com `GOOGLE_PLACES_KEY` e `placeId` da loja: função busca nota, total e até cinco avaliações e guarda no cadastro (atualização no máximo 1x/dia). Sem chave: valem as cinco avaliações digitadas na configuração; sem nada, mostra só a nota e "Ver todas no Google".

**E10 — Regras e testes.** Próximos livres: **R-293** e teste **218**. Uma regra por comportamento, no formato do livro (inserir com `sed -i '322i …'`), e um teste em `tests/regressao/` para cada uma. Regras mínimas: tela única com duas caras; app sem rolagem; ordem dos blocos; cadastro único e configuração só da diretoria; chave nunca sai da função; toque verde; "Saiba sua medida" só com chave e abrindo embaixo; lojas sem endereço no cartão; live um cartão por vez e aro vermelho; notificação de live (item 11); app do cliente × app da equipe (R-275 atualizada); `/cliente` → tela nova; categoria vazia "Em breve"; chave de retorno `home.ligada`. Atualizar `AGENTS.md` (item 11 da lista de disparos) e acrescentar linha no fim de `docs/HISTORICO.md`. `node tests/regras.js --checar` = "Livro OK"; `node tests/run.js` verde (timeout 590).

**E11 — Publicação.** Ordem: dados (linha `home`), funções, tela. Commit na `main` com as linhas de autoria do projeto. Funções publicadas como stub importando do GitHub pelo SHA do commit (`verify_jwt:false` nas públicas). Conferir o deploy da Vercel (READY) e, por pg_net, que `https://vilaca.app/home.html` responde 200. Repetir funções e dados no banco de TESTE (`mpgkvstzigeaimuynpxc`) quando fizer sentido.

**E12 — Relatório para o Felipe (curto, em português, com links diretos).** O que entrou no ar; o que ficou desligado ou manual e por quê; arquivos `.txt` de SQL, se houver; lista do que depende dele (fotos das joias e das lojas, telefone de cada loja, logos oficiais das redes, chaves do Google com passo a passo, textos que são redação minha: Live "Lives com peças e ofertas", Orçamento "Conserto e reforma de joias", texto da Reforma Joias, "Endereços, horários e avaliações").

## 6. Limites (valem a execução inteira)
- Nenhuma mensagem a cliente (WhatsApp, e-mail, notificação) durante o trabalho ou em teste.
- Não tocar em nada da Tray. Não ligar o carrinho abandonado. Não mexer em pagamento, checkout, estoque, promoção em andamento, etiquetas.
- Sem DDL pelo conector do banco real (é negado): entregar `.txt`. Sem apagar dados. Cópia antes de alterar dado existente.
- Repositório é público: nenhum segredo, chave ou senha. Nunca digitar credencial pelo Felipe.
- Sem custo novo (nenhum serviço pago).
- Parar aquele item, terminar o resto e relatar quando: teste vermelho sem conserto; precisar de credencial; precisar de DDL; a mudança exigir alterar regra ativa não listada no item 0.
- Se a tela nova der erro em produção depois de publicada e não houver conserto rápido: pôr `home.ligada=false` (volta a tela antiga) e relatar.
